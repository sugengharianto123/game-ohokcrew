import { isValidRoomCode } from './protocol'

export const ONLINE_SESSION_KEY = 'kejar-21:online:v1'

export interface OnlineSession {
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

export function saveOnlineSession(session: OnlineSession): void {
  const storage = getSessionStorage()
  if (storage === null) return
  try {
    storage.setItem(ONLINE_SESSION_KEY, JSON.stringify(session))
  } catch {
    // Abaikan jika sessionStorage diblokir.
  }
}

export function loadOnlineSession(): OnlineSession | null {
  const storage = getSessionStorage()
  if (storage === null) return null
  try {
    const raw = storage.getItem(ONLINE_SESSION_KEY)
    if (raw === null) return null
    const parsed = JSON.parse(raw) as Partial<OnlineSession> | null
    if (
      parsed === null ||
      typeof parsed !== 'object' ||
      typeof parsed.roomCode !== 'string' ||
      !isValidRoomCode(parsed.roomCode) ||
      typeof parsed.memberId !== 'string' ||
      typeof parsed.token !== 'string' ||
      typeof parsed.name !== 'string'
    ) {
      storage.removeItem(ONLINE_SESSION_KEY)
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

export function clearOnlineSession(): void {
  const storage = getSessionStorage()
  if (storage === null) return
  try {
    storage.removeItem(ONLINE_SESSION_KEY)
  } catch {
    // Abaikan.
  }
}

export function readRoomCodeFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const raw = new URLSearchParams(window.location.search).get('room')
    if (raw === null) return null
    const normalized = raw.trim().toUpperCase()
    return isValidRoomCode(normalized) ? normalized : null
  } catch {
    return null
  }
}

export function setRoomCodeInUrl(roomCode: string | null): void {
  if (typeof window === 'undefined') return
  try {
    const url = new URL(window.location.href)
    if (roomCode === null) {
      url.searchParams.delete('room')
    } else {
      url.searchParams.set('room', roomCode)
    }
    window.history.replaceState(null, '', url.toString())
  } catch {
    // Abaikan.
  }
}
