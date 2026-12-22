import { useCallback, useEffect, useRef, useState } from 'react'
import {
  isValidPokerRoomCode,
  normalizePokerName,
} from './protocol'
import type {
  PokerClientMessage,
  PokerErrorCode,
  PokerRoomSnapshot,
  PokerServerMessage,
} from './protocol'
import {
  clearPokerSession,
  hasPokerGameParam,
  loadPokerSession,
  readPokerRoomCodeFromUrl,
  savePokerSession,
  setPokerRoomInUrl,
} from './session'

export type PokerOnlineStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error'

const API_BASE = ((import.meta.env.VITE_ONLINE_API_URL as string | undefined) ?? '').replace(
  /\/+$/,
  '',
)

export const isPokerOnlineConfigured = API_BASE.length > 0

const PING_INTERVAL_MS = 25_000
const RECONNECT_DELAYS_MS = [500, 1000, 2000, 4000, 8000, 8000]

const FATAL_ERROR_CODES = new Set<PokerErrorCode>([
  'ROOM_NOT_FOUND',
  'ROOM_EXPIRED',
  'ROOM_FULL',
  'GAME_ALREADY_STARTED',
  'INVALID_NAME',
])

function toWsUrl(roomCode: string): string {
  const wsBase = API_BASE.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://')
  return `${wsBase}/api/poker/rooms/${roomCode}/ws`
}

export interface UsePokerRoomResult {
  status: PokerOnlineStatus
  error: string | null
  snapshot: PokerRoomSnapshot | null
  selfMemberId: string | null
  isHost: boolean
  clockOffsetMs: number
  createRoom: (name: string) => Promise<void>
  joinRoom: (roomCode: string, name: string) => Promise<void>
  send: (msg: Exclude<PokerClientMessage, { type: 'hello' }>) => void
  leaveRoom: () => void
  clearError: () => void
}

export function usePokerRoom(): UsePokerRoomResult {
  const [status, setStatus] = useState<PokerOnlineStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [snapshot, setSnapshot] = useState<PokerRoomSnapshot | null>(null)
  const [selfMemberId, setSelfMemberId] = useState<string | null>(null)
  const [clockOffsetMs, setClockOffsetMs] = useState(0)

  const wsRef = useRef<WebSocket | null>(null)
  const pingTimerRef = useRef<number | null>(null)
  const reconnectTimerRef = useRef<number | null>(null)
  const reconnectAttemptRef = useRef(0)
  const intentionalCloseRef = useRef(false)
  const fatalErrorRef = useRef(false)
  const activeParamsRef = useRef<{ roomCode: string; name: string; token?: string } | null>(null)
  const connectWsRef = useRef<
    ((params: { roomCode: string; name: string; token?: string }, isReconnect: boolean) => void) | null
  >(null)

  const clearTimers = useCallback(() => {
    if (pingTimerRef.current !== null) {
      window.clearInterval(pingTimerRef.current)
      pingTimerRef.current = null
    }
    if (reconnectTimerRef.current !== null) {
      window.clearTimeout(reconnectTimerRef.current)
      reconnectTimerRef.current = null
    }
  }, [])

  const closeSocket = useCallback(() => {
    clearTimers()
    const current = wsRef.current
    wsRef.current = null
    if (current !== null) {
      current.onopen = null
      current.onmessage = null
      current.onerror = null
      current.onclose = null
      try {
        current.close(1000, 'Client closed')
      } catch {
        // Abaikan.
      }
    }
  }, [clearTimers])

  const connectWs = useCallback(
    (params: { roomCode: string; name: string; token?: string }, isReconnect: boolean) => {
      closeSocket()
      activeParamsRef.current = params
      intentionalCloseRef.current = false
      fatalErrorRef.current = false
      setStatus(isReconnect ? 'reconnecting' : 'connecting')
      if (!isReconnect) setError(null)

      const ws = new WebSocket(toWsUrl(params.roomCode))
      wsRef.current = ws

      ws.onopen = () => {
        reconnectAttemptRef.current = 0
        const hello: PokerClientMessage =
          params.token !== undefined
            ? { type: 'hello', name: params.name, token: params.token }
            : { type: 'hello', name: params.name }
        ws.send(JSON.stringify(hello))

        pingTimerRef.current = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) ws.send('ping')
        }, PING_INTERVAL_MS)
      }

      ws.onmessage = (event) => {
        if (event.data === 'pong') return
        if (typeof event.data !== 'string') return

        let message: PokerServerMessage
        try {
          message = JSON.parse(event.data) as PokerServerMessage
        } catch {
          return
        }

        if (message.type === 'welcome') {
          setClockOffsetMs(message.snapshot.serverNow - Date.now())
          setSelfMemberId(message.memberId)
          setSnapshot(message.snapshot)
          setStatus('connected')
          setError(null)
          const session = {
            roomCode: message.snapshot.roomCode,
            memberId: message.memberId,
            token: message.token,
            name: params.name,
          }
          activeParamsRef.current = {
            roomCode: session.roomCode,
            name: session.name,
            token: session.token,
          }
          savePokerSession(session)
          setPokerRoomInUrl(session.roomCode)
          return
        }

        if (message.type === 'room_state') {
          setClockOffsetMs(message.snapshot.serverNow - Date.now())
          setSnapshot(message.snapshot)
          setStatus('connected')
          return
        }

        if (message.type === 'error') {
          setError(message.message)
          if (FATAL_ERROR_CODES.has(message.code)) {
            fatalErrorRef.current = true
            clearPokerSession()
            setStatus('error')
            if (message.code === 'ROOM_NOT_FOUND' || message.code === 'ROOM_EXPIRED') {
              setSnapshot(null)
              setSelfMemberId(null)
              setPokerRoomInUrl(null)
            }
          }
        }
      }

      ws.onclose = () => {
        clearTimers()
        wsRef.current = null
        if (intentionalCloseRef.current || fatalErrorRef.current) return

        const currentParams = activeParamsRef.current
        const attempt = reconnectAttemptRef.current
        const delay = RECONNECT_DELAYS_MS[attempt]
        if (currentParams === null || delay === undefined) {
          setStatus('error')
          setError('Koneksi terputus. Silakan coba gabung ulang.')
          return
        }

        reconnectAttemptRef.current = attempt + 1
        setStatus('reconnecting')
        reconnectTimerRef.current = window.setTimeout(() => {
          connectWsRef.current?.(currentParams, true)
        }, delay)
      }

      ws.onerror = () => {
        // Biarkan onclose menangani reconnect atau error akhir.
      }
    },
    [clearTimers, closeSocket],
  )

  useEffect(() => {
    connectWsRef.current = connectWs
  }, [connectWs])

  const createRoom = useCallback(
    async (rawName: string) => {
      if (!isPokerOnlineConfigured) {
        setError('Mode online belum dikonfigurasi pada build ini.')
        setStatus('error')
        return
      }
      const name = normalizePokerName(rawName)
      setStatus('connecting')
      setError(null)
      try {
        const response = await fetch(`${API_BASE}/api/poker/rooms`, { method: 'POST' })
        if (!response.ok) {
          throw new Error('Gagal membuat meja.')
        }
        const data = (await response.json()) as { roomCode?: string }
        if (typeof data.roomCode !== 'string' || !isValidPokerRoomCode(data.roomCode)) {
          throw new Error('Kode meja tidak valid.')
        }
        setPokerRoomInUrl(data.roomCode)
        connectWs({ roomCode: data.roomCode, name }, false)
      } catch {
        setStatus('error')
        setError('Tidak dapat terhubung ke server online. Coba lagi nanti.')
      }
    },
    [connectWs],
  )

  const joinRoom = useCallback(
    async (rawCode: string, rawName: string) => {
      if (!isPokerOnlineConfigured) {
        setError('Mode online belum dikonfigurasi pada build ini.')
        setStatus('error')
        return
      }
      const roomCode = rawCode.trim().toUpperCase()
      if (!isValidPokerRoomCode(roomCode)) {
        setError('Kode meja harus 5 karakter (tanpa 0, O, 1, I).')
        setStatus('error')
        return
      }
      const name = normalizePokerName(rawName)
      const saved = loadPokerSession()
      const token = saved !== null && saved.roomCode === roomCode ? saved.token : undefined
      setPokerRoomInUrl(roomCode)
      connectWs({ roomCode, name, ...(token !== undefined ? { token } : {}) }, false)
    },
    [connectWs],
  )

  const send = useCallback((msg: Exclude<PokerClientMessage, { type: 'hello' }>) => {
    const ws = wsRef.current
    if (ws !== null && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg))
    }
  }, [])

  const leaveRoom = useCallback(() => {
    intentionalCloseRef.current = true
    const ws = wsRef.current
    if (ws !== null && ws.readyState === WebSocket.OPEN) {
      try {
        ws.send(JSON.stringify({ type: 'leave_room' } satisfies PokerClientMessage))
      } catch {
        // Abaikan.
      }
    }
    closeSocket()
    clearPokerSession()
    setPokerRoomInUrl(null)
    activeParamsRef.current = null
    setSnapshot(null)
    setSelfMemberId(null)
    setStatus('idle')
    setError(null)
  }, [closeSocket])

  const clearError = useCallback(() => {
    setError(null)
    if (status === 'error') setStatus('idle')
  }, [status])

  // Auto-reconnect saat refresh dengan ?game=poker&room=KODE dan sesi tersimpan.
  useEffect(() => {
    if (!isPokerOnlineConfigured) return
    if (!hasPokerGameParam()) return
    const urlCode = readPokerRoomCodeFromUrl()
    const saved = loadPokerSession()
    if (urlCode !== null && saved !== null && saved.roomCode === urlCode) {
      connectWs({ roomCode: saved.roomCode, name: saved.name, token: saved.token }, true)
    }
    return () => {
      intentionalCloseRef.current = true
      closeSocket()
    }
  }, [closeSocket, connectWs])

  useEffect(() => {
    const retryIfNeeded = () => {
      if (
        document.visibilityState === 'visible' &&
        navigator.onLine &&
        !intentionalCloseRef.current &&
        !fatalErrorRef.current &&
        wsRef.current === null &&
        activeParamsRef.current !== null
      ) {
        reconnectAttemptRef.current = 0
        connectWs(activeParamsRef.current, true)
      }
    }
    document.addEventListener('visibilitychange', retryIfNeeded)
    window.addEventListener('online', retryIfNeeded)
    return () => {
      document.removeEventListener('visibilitychange', retryIfNeeded)
      window.removeEventListener('online', retryIfNeeded)
    }
  }, [connectWs])

  const isHost =
    snapshot !== null && selfMemberId !== null && snapshot.hostMemberId === selfMemberId

  return {
    status,
    error,
    snapshot,
    selfMemberId,
    isHost,
    clockOffsetMs,
    createRoom,
    joinRoom,
    send,
    leaveRoom,
    clearError,
  }
}
