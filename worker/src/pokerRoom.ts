import { DurableObject } from 'cloudflare:workers'
import {
  advancePokerRunout,
  applyPokerAction,
  applyPokerTimeout,
  createPokerLobby,
  getPokerStartError,
  PokerEngineError,
  startNextHand,
  startPokerGame,
  syncLobbyPlayers,
  updatePokerSettings,
} from '../../src/games/poker/logic/engine'
import type { PokerState } from '../../src/games/poker/types'
import {
  MAX_POKER_ROOM_PLAYERS,
  generatePokerRoomCode,
  isValidPokerAction,
  isValidPokerRoomCode,
  normalizePokerName,
  parsePokerSettings,
  sanitizePokerStateForMember,
  validatePokerName,
} from '../../src/games/poker/online/protocol'
import type {
  PokerErrorCode,
  PokerMemberView,
  PokerRoomSnapshot,
  PokerServerMessage,
} from '../../src/games/poker/online/protocol'
import { isBettingPhase } from '../../src/games/poker/types'
import type { Env } from './index'

const ROOM_TTL_MS = 2 * 60 * 60 * 1000
const MAX_MESSAGE_BYTES = 4096
const MAX_ALARM_ITERATIONS = 24

interface PokerMember {
  id: string
  name: string
  token: string
  joinedAt: number
}

interface StoredPokerRoom {
  roomCode: string
  hostMemberId: string | null
  members: PokerMember[]
  game: PokerState
  lastActivityAt: number
}

interface SocketAttachment {
  memberId: string | null
}

function sendJson(ws: WebSocket, message: PokerServerMessage): void {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    // Abaikan socket yang sudah tertutup.
  }
}

function sendError(ws: WebSocket, code: PokerErrorCode, message: string): void {
  sendJson(ws, { type: 'error', code, message })
}

function safeClose(ws: WebSocket, code = 1000, reason = 'Closed'): void {
  try {
    const safeCode = code === 1005 || code === 1006 ? 1000 : code
    ws.close(safeCode, reason)
  } catch {
    // Abaikan error saat menutup socket yang sudah tidak aktif.
  }
}

function getAttachment(ws: WebSocket): SocketAttachment {
  try {
    const value = ws.deserializeAttachment() as SocketAttachment | null
    if (value !== null && typeof value === 'object' && 'memberId' in value) {
      return { memberId: typeof value.memberId === 'string' ? value.memberId : null }
    }
  } catch {
    // Abaikan jika attachment belum di-set.
  }
  return { memberId: null }
}

function mapEngineError(error: unknown): { code: PokerErrorCode; message: string } {
  if (error instanceof PokerEngineError) {
    switch (error.code) {
      case 'NOT_YOUR_TURN':
        return { code: 'NOT_YOUR_TURN', message: error.message }
      case 'INVALID_PHASE':
        return { code: 'INVALID_PHASE', message: error.message }
      case 'INVALID_SETTINGS':
        return { code: 'INVALID_SETTINGS', message: error.message }
      case 'NOT_ENOUGH_PLAYERS':
        return { code: 'INVALID_ACTION', message: error.message }
      case 'INVALID_ACTION':
      default:
        return { code: 'INVALID_ACTION', message: error.message }
    }
  }
  return { code: 'INTERNAL_ERROR', message: 'Terjadi kesalahan di server.' }
}

export class PokerRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS poker_room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL
      )
    `)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private loadRoom(): StoredPokerRoom | null {
    const rows = this.ctx.storage.sql
      .exec('SELECT json FROM poker_room_state WHERE id = 1')
      .toArray()
    const row = rows[0]
    if (row === undefined || typeof row.json !== 'string') return null
    try {
      return JSON.parse(row.json) as StoredPokerRoom
    } catch {
      return null
    }
  }

  private saveRoom(room: StoredPokerRoom): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO poker_room_state (id, json) VALUES (1, ?)',
      JSON.stringify(room),
    )
  }

  private getConnectedMemberIds(): Set<string> {
    const connected = new Set<string>()
    for (const socket of this.ctx.getWebSockets()) {
      const att = getAttachment(socket)
      if (att.memberId !== null) connected.add(att.memberId)
    }
    return connected
  }

  private buildSnapshot(room: StoredPokerRoom, viewerMemberId: string): PokerRoomSnapshot {
    const connectedIds = this.getConnectedMemberIds()
    const members: PokerMemberView[] = room.members.map((member) => ({
      memberId: member.id,
      name: member.name,
      connected: connectedIds.has(member.id),
    }))
    return {
      roomCode: room.roomCode,
      hostMemberId: room.hostMemberId,
      members,
      game: sanitizePokerStateForMember(room.game, viewerMemberId),
      serverNow: Date.now(),
    }
  }

  /** Broadcast unicast: setiap socket mendapat snapshot yang disanitasi untuk dirinya sendiri. */
  private broadcastState(room: StoredPokerRoom): void {
    for (const socket of this.ctx.getWebSockets()) {
      const att = getAttachment(socket)
      if (att.memberId === null) continue
      if (!room.members.some((member) => member.id === att.memberId)) continue
      const snapshot = this.buildSnapshot(room, att.memberId)
      sendJson(socket, { type: 'room_state', snapshot })
    }
  }

  private async syncAlarm(room: StoredPokerRoom): Promise<void> {
    const game = room.game
    const times: number[] = [room.lastActivityAt + ROOM_TTL_MS]
    if (isBettingPhase(game.phase) && game.turnDeadline !== null) {
      times.push(game.turnDeadline)
    }
    if (game.runoutStepAt !== null) times.push(game.runoutStepAt)
    if (game.autoNextHandAt !== null) times.push(game.autoNextHandAt)
    const next = Math.min(...times)
    await this.ctx.storage.setAlarm(next)
  }

  private migrateHostIfNeeded(room: StoredPokerRoom): boolean {
    const connectedIds = this.getConnectedMemberIds()
    const hostIsMember =
      room.hostMemberId !== null &&
      room.members.some((member) => member.id === room.hostMemberId)
    if (hostIsMember && room.hostMemberId !== null && connectedIds.has(room.hostMemberId)) {
      return false
    }
    const onlineCandidates = room.members
      .filter((member) => connectedIds.has(member.id))
      .sort((a, b) => a.joinedAt - b.joinedAt)
    if (onlineCandidates[0] !== undefined) {
      if (onlineCandidates[0].id === room.hostMemberId) return false
      room.hostMemberId = onlineCandidates[0].id
      return true
    }
    // Tidak ada yang online: pertahankan host lama bila masih anggota,
    // atau pilih anggota tersisa agar meja tidak kehilangan host.
    if (hostIsMember) return false
    const fallback = room.members.slice().sort((a, b) => a.joinedAt - b.joinedAt)
    const nextHostId = fallback[0]?.id ?? null
    if (nextHostId === room.hostMemberId) return false
    room.hostMemberId = nextHostId
    return true
  }

  private syncLobby(room: StoredPokerRoom): void {
    if (room.game.phase !== 'lobby') return
    room.game = syncLobbyPlayers(
      room.game,
      room.members.map((member) => ({ id: member.id, name: member.name })),
    )
  }

  private memberFromSocket(ws: WebSocket, room: StoredPokerRoom): PokerMember | null {
    const att = getAttachment(ws)
    if (att.memberId === null) return null
    return room.members.find((member) => member.id === att.memberId) ?? null
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'POST' && url.pathname === '/init') {
      const body = (await request.json().catch(() => null)) as { roomCode?: unknown } | null
      const roomCode = typeof body?.roomCode === 'string' ? body.roomCode.toUpperCase() : ''
      if (!isValidPokerRoomCode(roomCode)) {
        return new Response('Invalid room code', { status: 400 })
      }

      const existing = this.loadRoom()
      const now = Date.now()
      if (existing !== null && now < existing.lastActivityAt + ROOM_TTL_MS) {
        return new Response('Already exists', { status: 409 })
      }

      const room: StoredPokerRoom = {
        roomCode,
        hostMemberId: null,
        members: [],
        game: createPokerLobby(),
        lastActivityAt: now,
      }
      this.saveRoom(room)
      await this.syncAlarm(room)
      return new Response('Created', { status: 201 })
    }

    const pair = new WebSocketPair()
    const client = pair[0]
    const server = pair[1]
    this.ctx.acceptWebSocket(server)
    server.serializeAttachment({ memberId: null } satisfies SocketAttachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message !== 'string') {
      sendError(ws, 'INVALID_MESSAGE', 'Format pesan tidak didukung.')
      return
    }
    if (message === 'ping') {
      try {
        ws.send('pong')
      } catch {
        // Abaikan.
      }
      return
    }
    if (message.length > MAX_MESSAGE_BYTES) {
      sendError(ws, 'INVALID_MESSAGE', 'Ukuran pesan terlalu besar.')
      return
    }

    let raw: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(message)
      if (
        typeof parsed !== 'object' ||
        parsed === null ||
        !('type' in parsed) ||
        typeof parsed.type !== 'string'
      ) {
        sendError(ws, 'INVALID_MESSAGE', 'Format pesan tidak valid.')
        return
      }
      raw = parsed as Record<string, unknown>
    } catch {
      sendError(ws, 'INVALID_MESSAGE', 'Pesan JSON tidak valid.')
      return
    }

    const room = this.loadRoom()
    const now = Date.now()
    if (room === null) {
      sendError(ws, 'ROOM_NOT_FOUND', 'Room tidak ditemukan.')
      safeClose(ws, 4004, 'Room not found')
      return
    }
    if (now >= room.lastActivityAt + ROOM_TTL_MS) {
      sendError(ws, 'ROOM_EXPIRED', 'Room sudah kedaluwarsa.')
      safeClose(ws, 4004, 'Room expired')
      await this.ctx.storage.deleteAll()
      return
    }

    if (raw.type === 'hello') {
      await this.handleHello(ws, room, raw, now)
      return
    }

    const member = this.memberFromSocket(ws, room)
    if (member === null) {
      sendError(ws, 'UNAUTHORIZED', 'Silakan masuk ke meja terlebih dahulu.')
      return
    }
    const isHost = room.hostMemberId === member.id

    switch (raw.type) {
      case 'update_settings': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa mengubah pengaturan.')
          return
        }
        if (room.game.phase !== 'lobby') {
          sendError(ws, 'INVALID_PHASE', 'Pengaturan hanya bisa diubah di lobi.')
          return
        }
        const settings = parsePokerSettings(raw.settings)
        if (settings === null) {
          sendError(ws, 'INVALID_SETTINGS', 'Pengaturan meja tidak valid.')
          return
        }
        try {
          room.game = updatePokerSettings(room.game, settings)
        } catch (error) {
          const mapped = mapEngineError(error)
          sendError(ws, mapped.code, mapped.message)
          return
        }
        await this.commitRoom(room, now)
        return
      }

      case 'start_game': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa memulai permainan.')
          return
        }
        if (room.game.phase !== 'lobby') {
          sendError(ws, 'INVALID_PHASE', 'Permainan sudah dimulai.')
          return
        }
        const startError = getPokerStartError(room.game.settings, room.members.length)
        if (startError !== null) {
          sendError(ws, 'INVALID_SETTINGS', startError)
          return
        }
        try {
          room.game = startPokerGame(room.game, now)
        } catch (error) {
          const mapped = mapEngineError(error)
          sendError(ws, mapped.code, mapped.message)
          return
        }
        await this.commitRoom(room, now)
        return
      }

      case 'action': {
        if (!isValidPokerAction(raw.action)) {
          sendError(ws, 'INVALID_ACTION', 'Aksi taruhan tidak valid.')
          return
        }
        try {
          room.game = applyPokerAction(room.game, member.id, raw.action, now)
        } catch (error) {
          const mapped = mapEngineError(error)
          sendError(ws, mapped.code, mapped.message)
          return
        }
        await this.commitRoom(room, now)
        return
      }

      case 'next_hand': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa lanjut ke hand berikutnya.')
          return
        }
        if (room.game.phase !== 'showdown' && room.game.phase !== 'hand_over') {
          sendError(ws, 'INVALID_PHASE', 'Belum bisa memulai hand berikutnya.')
          return
        }
        try {
          room.game = startNextHand(room.game, now)
        } catch (error) {
          const mapped = mapEngineError(error)
          sendError(ws, mapped.code, mapped.message)
          return
        }
        await this.commitRoom(room, now)
        return
      }

      case 'play_again': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa memulai permainan lagi.')
          return
        }
        if (room.game.phase !== 'game_over') {
          sendError(ws, 'INVALID_PHASE', 'Permainan belum selesai.')
          return
        }
        const lobby = createPokerLobby(
          room.game.settings,
          room.members.map((item) => ({ id: item.id, name: item.name })),
        )
        try {
          room.game = startPokerGame(lobby, now)
        } catch (error) {
          const mapped = mapEngineError(error)
          sendError(ws, mapped.code, mapped.message)
          return
        }
        await this.commitRoom(room, now)
        return
      }

      case 'back_to_lobby': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa mengakhiri meja.')
          return
        }
        room.game = createPokerLobby(
          room.game.settings,
          room.members.map((item) => ({ id: item.id, name: item.name })),
        )
        await this.commitRoom(room, now)
        return
      }

      case 'leave_room': {
        if (room.game.phase === 'lobby' || room.game.phase === 'game_over') {
          room.members = room.members.filter((item) => item.id !== member.id)
          if (room.game.phase === 'lobby') this.syncLobby(room)
        }
        ws.serializeAttachment({ memberId: null } satisfies SocketAttachment)
        safeClose(ws, 1000, 'Left room')
        this.migrateHostIfNeeded(room)
        if (room.members.length === 0) {
          room.hostMemberId = null
          room.game = createPokerLobby(room.game.settings)
        }
        await this.commitRoom(room, now)
        return
      }

      default: {
        sendError(ws, 'INVALID_MESSAGE', 'Aksi tidak dikenal.')
        return
      }
    }
  }

  private async commitRoom(room: StoredPokerRoom, now: number): Promise<void> {
    room.lastActivityAt = now
    this.saveRoom(room)
    await this.syncAlarm(room)
    this.broadcastState(room)
  }

  private async handleHello(
    ws: WebSocket,
    room: StoredPokerRoom,
    raw: Record<string, unknown>,
    now: number,
  ): Promise<void> {
    const token = typeof raw.token === 'string' && raw.token.length > 0 ? raw.token : null
    if (token !== null) {
      const existing = room.members.find((member) => member.token === token)
      if (existing !== undefined) {
        for (const other of this.ctx.getWebSockets()) {
          if (other !== ws && getAttachment(other).memberId === existing.id) {
            other.serializeAttachment({ memberId: null } satisfies SocketAttachment)
            safeClose(other, 4000, 'Replaced by new session')
          }
        }
        ws.serializeAttachment({ memberId: existing.id } satisfies SocketAttachment)
        this.migrateHostIfNeeded(room)
        room.lastActivityAt = now
        this.saveRoom(room)
        await this.syncAlarm(room)
        sendJson(ws, {
          type: 'welcome',
          memberId: existing.id,
          token: existing.token,
          snapshot: this.buildSnapshot(room, existing.id),
        })
        this.broadcastState(room)
        return
      }
    }

    if (room.game.phase !== 'lobby') {
      sendError(ws, 'GAME_ALREADY_STARTED', 'Permainan sudah dimulai.')
      safeClose(ws, 4003, 'Game already started')
      return
    }
    if (room.members.length >= MAX_POKER_ROOM_PLAYERS) {
      sendError(ws, 'ROOM_FULL', `Meja sudah penuh (maksimal ${MAX_POKER_ROOM_PLAYERS} pemain).`)
      safeClose(ws, 4003, 'Room full')
      return
    }

    const name = normalizePokerName(typeof raw.name === 'string' ? raw.name : '')
    const nameError = validatePokerName(
      name,
      room.members.map((member) => member.name),
    )
    if (nameError !== null) {
      sendError(ws, 'INVALID_NAME', nameError)
      safeClose(ws, 4003, 'Invalid name')
      return
    }

    const member: PokerMember = {
      id: crypto.randomUUID(),
      name,
      token: crypto.randomUUID(),
      joinedAt: now,
    }
    room.members.push(member)
    ws.serializeAttachment({ memberId: member.id } satisfies SocketAttachment)
    if (room.hostMemberId === null) room.hostMemberId = member.id
    this.migrateHostIfNeeded(room)
    this.syncLobby(room)
    room.lastActivityAt = now
    this.saveRoom(room)
    await this.syncAlarm(room)
    sendJson(ws, {
      type: 'welcome',
      memberId: member.id,
      token: member.token,
      snapshot: this.buildSnapshot(room, member.id),
    })
    this.broadcastState(room)
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const att = getAttachment(ws)
    ws.serializeAttachment({ memberId: null } satisfies SocketAttachment)
    safeClose(ws, code, reason)
    if (att.memberId === null) return
    const room = this.loadRoom()
    if (room === null) return
    const migrated = this.migrateHostIfNeeded(room)
    if (migrated) this.saveRoom(room)
    this.broadcastState(room)
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    ws.serializeAttachment({ memberId: null } satisfies SocketAttachment)
    safeClose(ws, 1011, 'WebSocket error')
  }

  async alarm(): Promise<void> {
    const room = this.loadRoom()
    if (room === null) return
    const now = Date.now()

    if (now >= room.lastActivityAt + ROOM_TTL_MS) {
      for (const socket of this.ctx.getWebSockets()) {
        safeClose(socket, 1000, 'Room expired')
      }
      await this.ctx.storage.deleteAll()
      return
    }

    let changed = false
    for (let i = 0; i < MAX_ALARM_ITERATIONS; i += 1) {
      const game = room.game
      let next: PokerState = game
      if (game.runoutStepAt !== null && now >= game.runoutStepAt) {
        next = advancePokerRunout(game, now)
      } else if (
        isBettingPhase(game.phase) &&
        game.turnDeadline !== null &&
        now >= game.turnDeadline
      ) {
        next = applyPokerTimeout(game, now)
      } else if (
        game.autoNextHandAt !== null &&
        now >= game.autoNextHandAt &&
        (game.phase === 'showdown' || game.phase === 'hand_over')
      ) {
        next = startNextHand(game, now)
      } else {
        break
      }
      if (next === game) break
      room.game = next
      changed = true
    }

    if (changed) {
      this.saveRoom(room)
      this.broadcastState(room)
    }
    await this.syncAlarm(room)
  }
}

export function createPokerRoomCode(): string {
  return generatePokerRoomCode()
}
