import { isValidPokerRoomCode } from './protocol'

export const POKER_ONLINE_SESSION_KEY = 'ohok-poker:online:v1'

export interface PokerSession {
  readonly roomCode: string
  readonly memberId: string
  readonly token: string
  readonly name: string
}

function getSessionStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage : null
  } catch {
    return null
  }
}

export function savePokerSession(session: PokerSession): void {
  const storage = getSessionStorage()
  if (storage === null) return
  try {
    storage.setItem(POKER_ONLINE_SESSION_KEY, JSON.stringify(session))
  } catch {
    // Abaikan jika sessionStorage diblokir.
  }
}

export function loadPokerSession(): PokerSession | null {
  const storage = getSessionStorage()
  if (storage === null) return null
  try {
    const raw = storage.getItem(POKER_ONLINE_SESSION_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<PokerSession> | null
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      typeof parsed.roomCode !== 'string' ||
      !isValidPokerRoomCode(parsed.roomCode) ||
      typeof parsed.memberId !== 'string' ||
      typeof parsed.token !== 'string' ||
      typeof parsed.name !== 'string'
    ) {
      storage.removeItem(POKER_ONLINE_SESSION_KEY)
      return null
    }
    return {
      roomCode: parsed.roomCode,
      memberId: parsed.memberId,
      token: parsed.token,
      name: parsed.name,
    }
  } catch {
    return null
  }
}

export function clearPokerSession(): void {
  const storage = getSessionStorage()
  if (storage === null) return
  try {
    storage.removeItem(POKER_ONLINE_SESSION_KEY)
  } catch {
    // Abaikan.
  }
}

export function readPokerRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = new URLSearchParams(window.location.search).get('room')
    if (raw === null) return null
    const normalized = raw.trim().toUpperCase()
    return isValidPokerRoomCode(normalized) ? normalized : null
  } catch {
    return null
  }
}

export function hasPokerGameParam(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return new URLSearchParams(window.location.search).get('game')?.toLowerCase() === 'poker'
  } catch {
    return false
  }
}

export function setPokerRoomInUrl(roomCode: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (roomCode === null) {
      url.searchParams.delete('room')
      url.searchParams.delete('game')
    } else {
      url.searchParams.set('game', 'poker')
      url.searchParams.set('room', roomCode)
    }
    window.history.replaceState(null, '', url.toString())
  } catch {
    // Abaikan.
  }
}

export function buildPokerInviteUrl(roomCode: string): string {
  if (typeof window === 'undefined') {
    return `?game=poker&room=${roomCode}`
  }
  try {
    const url = new URL(window.location.href)
    url.search = ''
    url.searchParams.set('game', 'poker')
    url.searchParams.set('room', roomCode)
    return url.toString()
  } catch {
    return `?game=poker&room=${roomCode}`
  }
}
