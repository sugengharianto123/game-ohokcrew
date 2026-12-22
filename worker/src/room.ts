import { DurableObject } from 'cloudflare:workers'
import { createRoundDeals } from '../../src/game/deals'
import { createInitialState, gameReducer, MAX_PLAYERS, MIN_PLAYERS } from '../../src/game/reducer'
import type { GameState } from '../../src/game/types'
import {
  isValidRoomCode,
  normalizePlayerName,
  sanitizeGameState,
  validatePlayerName,
} from '../../src/online/protocol'
import type {
  ClientMessage,
  OnlineErrorCode,
  RoomMemberView,
  RoomSnapshot,
  ServerMessage,
} from '../../src/online/protocol'
import type { Env } from './index'

const ROOM_TTL_MS = 2 * 60 * 60 * 1000
const MAX_MESSAGE_BYTES = 4096

interface RoomMember {
  id: string
  name: string
  token: string
  joinedAt: number
  seatPlayerId: string | null
}

interface StoredRoom {
  roomCode: string
  hostMemberId: string | null
  members: RoomMember[]
  game: GameState
  lastActivityAt: number
}

interface SocketAttachment {
  memberId: string | null
}

function sendJson(ws: WebSocket, message: ServerMessage): void {
  try {
    ws.send(JSON.stringify(message))
  } catch {
    // Abaikan jika socket sudah tertutup.
  }
}

function sendError(ws: WebSocket, code: OnlineErrorCode, message: string): void {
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
    if (value !== null && typeof value === 'object' && ('memberId' in value)) {
      return { memberId: typeof value.memberId === 'string' ? value.memberId : null }
    }
  } catch {
    // Abaikan jika attachment belum di-set.
  }
  return { memberId: null }
}

export class GameRoomDO extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS room_state (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        json TEXT NOT NULL
      )
    `)
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  private loadRoom(): StoredRoom | null {
    const rows = this.ctx.storage.sql
      .exec('SELECT json FROM room_state WHERE id = 1')
      .toArray()
    const row = rows[0]
    if (row === undefined || typeof row.json !== 'string') return null
    try {
      return JSON.parse(row.json) as StoredRoom
    } catch {
      return null
    }
  }

  private saveRoom(room: StoredRoom): void {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO room_state (id, json) VALUES (1, ?)',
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

  private buildSnapshot(room: StoredRoom): RoomSnapshot {
    const connectedIds = this.getConnectedMemberIds()
    const members: RoomMemberView[] = room.members.map((member) => ({
      memberId: member.id,
      name: member.name,
      seatPlayerId: member.seatPlayerId,
      connected: connectedIds.has(member.id),
    }))
    return {
      roomCode: room.roomCode,
      hostMemberId: room.hostMemberId,
      members,
      game: sanitizeGameState(room.game),
      serverNow: Date.now(),
    }
  }

  private broadcastState(room: StoredRoom): void {
    const payload = JSON.stringify({
      type: 'room_state',
      snapshot: this.buildSnapshot(room),
    } satisfies ServerMessage)
    for (const socket of this.ctx.getWebSockets()) {
      try {
        socket.send(payload)
      } catch {
        // Abaikan socket yang gagal kirim.
      }
    }
  }

  private async syncAlarm(room: StoredRoom): Promise<void> {
    const proof = room.game.proof
    if (room.game.phase === 'proof' && proof !== null && proof.status === 'active' && proof.deadline !== null) {
      await this.ctx.storage.setAlarm(proof.deadline)
      return
    }
    await this.ctx.storage.setAlarm(room.lastActivityAt + ROOM_TTL_MS)
  }

  private migrateHostIfNeeded(room: StoredRoom): boolean {
    const connectedIds = this.getConnectedMemberIds()
    if (room.hostMemberId !== null && connectedIds.has(room.hostMemberId)) {
      return false
    }
    const candidates = room.members
      .filter((member) => connectedIds.has(member.id))
      .sort((a, b) => a.joinedAt - b.joinedAt)
    const nextHostId = candidates[0]?.id ?? room.hostMemberId
    if (nextHostId === room.hostMemberId) return false
    room.hostMemberId = nextHostId
    return true
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url)

    if (request.method === 'POST' && url.pathname === '/init') {
      const body = (await request.json().catch(() => null)) as { roomCode?: unknown } | null
      const roomCode = typeof body?.roomCode === 'string' ? body.roomCode.toUpperCase() : ''
      if (!isValidRoomCode(roomCode)) {
        return new Response('Invalid room code', { status: 400 })
      }

      const existing = this.loadRoom()
      const now = Date.now()
      if (existing !== null && now < existing.lastActivityAt + ROOM_TTL_MS) {
        return new Response('Already exists', { status: 409 })
      }

      const room: StoredRoom = {
        roomCode,
        hostMemberId: null,
        members: [],
        game: createInitialState(),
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
    if (message.length > MAX_MESSAGE_BYTES) {
      sendError(ws, 'INVALID_MESSAGE', 'Ukuran pesan terlalu besar.')
      return
    }

    let parsed: ClientMessage
    try {
      const raw: unknown = JSON.parse(message)
      if (typeof raw !== 'object' || raw === null || !('type' in raw) || typeof raw.type !== 'string') {
        sendError(ws, 'INVALID_MESSAGE', 'Format pesan tidak valid.')
        return
      }
      parsed = raw as ClientMessage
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

    if (parsed.type === 'hello') {
      await this.handleHello(ws, room, parsed, now)
      return
    }

    const att = getAttachment(ws)
    if (att.memberId === null) {
      sendError(ws, 'UNAUTHORIZED', 'Silakan masuk ke room terlebih dahulu.')
      return
    }
    const member = room.members.find((m) => m.id === att.memberId)
    if (member === undefined) {
      sendError(ws, 'UNAUTHORIZED', 'Sesi pemain tidak ditemukan.')
      return
    }

    const isHost = room.hostMemberId === member.id
    const activeProverId =
      room.game.phase === 'proof' && room.game.proof !== null
        ? room.game.proof.queue[room.game.proof.index]
        : undefined
    const isMyTurn = activeProverId !== undefined && member.seatPlayerId === activeProverId

    let nextGame: GameState = room.game

    switch (parsed.type) {
      case 'leave_room': {
        if (room.game.phase === 'setup') {
          room.members = room.members.filter((m) => m.id !== member.id)
        }
        ws.serializeAttachment({ memberId: null } satisfies SocketAttachment)
        safeClose(ws, 1000, 'Left room')
        room.lastActivityAt = now
        this.migrateHostIfNeeded(room)
        if (room.members.length === 0) {
          room.hostMemberId = null
        }
        this.saveRoom(room)
        await this.syncAlarm(room)
        this.broadcastState(room)
        return
      }

      case 'start_game': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa memulai permainan.')
          return
        }
        if (room.game.phase !== 'setup') return
        if (room.members.length < MIN_PLAYERS || room.members.length > MAX_PLAYERS) return
        nextGame = gameReducer(room.game, {
          type: 'START_GAME',
          names: room.members.map((m) => m.name),
          rounds: createRoundDeals(),
        })
        if (nextGame.phase === 'thinking') {
          room.members = room.members.map((m, idx) => ({
            ...m,
            seatPlayerId: nextGame.players[idx]?.id ?? null,
          }))
        }
        break
      }

      case 'buzz': {
        if (member.seatPlayerId === null) return
        nextGame = gameReducer(room.game, { type: 'PRESS_PLAYER', playerId: member.seatPlayerId })
        break
      }

      case 'finish_thinking': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa menyudahi tahap mikir.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'FINISH_THINKING' })
        break
      }

      case 'surrender_all': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa memilih semua nyerah.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'SURRENDER_ALL' })
        break
      }

      case 'skip_round': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa melewati ronde.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'SKIP_ROUND' })
        break
      }

      case 'start_proof': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'START_PROOF', now })
        break
      }

      case 'tap_card': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        if (typeof parsed.cardId !== 'string') {
          sendError(ws, 'INVALID_MESSAGE', 'ID kartu tidak valid.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'TAP_CARD', cardId: parsed.cardId })
        break
      }

      case 'select_operator': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'SELECT_OPERATOR', operator: parsed.operator })
        break
      }

      case 'undo': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'UNDO' })
        break
      }

      case 'reset_proof': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'RESET_PROOF' })
        break
      }

      case 'surrender_proof': {
        if (!isMyTurn) {
          sendError(ws, 'NOT_YOUR_TURN', 'Bukan giliran kamu.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'SURRENDER_PROOF' })
        break
      }

      case 'next_prover': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa melanjutkan giliran.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'NEXT_PROVER' })
        break
      }

      case 'next_round': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa melanjutkan ronde.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'NEXT_ROUND' })
        break
      }

      case 'play_again': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa memulai permainan lagi.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'PLAY_AGAIN', rounds: createRoundDeals() })
        break
      }

      case 'back_to_lobby': {
        if (!isHost) {
          sendError(ws, 'NOT_HOST', 'Hanya host yang bisa kembali ke lobi.')
          return
        }
        nextGame = gameReducer(room.game, { type: 'BACK_TO_SETUP' })
        if (nextGame.phase === 'setup') {
          room.members = room.members.map((m) => ({ ...m, seatPlayerId: null }))
        }
        break
      }

      default: {
        sendError(ws, 'INVALID_MESSAGE', 'Aksi tidak dikenal.')
        return
      }
    }

    if (nextGame !== room.game) {
      room.game = nextGame
      room.lastActivityAt = now
      this.saveRoom(room)
      await this.syncAlarm(room)
      this.broadcastState(room)
    }
  }

  private async handleHello(
    ws: WebSocket,
    room: StoredRoom,
    message: Extract<ClientMessage, { type: 'hello' }>,
    now: number,
  ): Promise<void> {
    if (typeof message.token === 'string' && message.token.length > 0) {
      const existing = room.members.find((m) => m.token === message.token)
      if (existing !== undefined) {
        // Tutup socket lama milik member yang sama (misal duplikat tab / reconnect).
        for (const other of this.ctx.getWebSockets()) {
          if (other !== ws && getAttachment(other).memberId === existing.id) {
            other.serializeAttachment({ memberId: null } satisfies SocketAttachment)
            safeClose(other, 4000, 'Replaced by new session')
          }
        }
        ws.serializeAttachment({ memberId: existing.id } satisfies SocketAttachment)
        if (room.hostMemberId === null) {
          room.hostMemberId = existing.id
        }
        room.lastActivityAt = now
        this.saveRoom(room)
        await this.syncAlarm(room)
        sendJson(ws, {
          type: 'welcome',
          memberId: existing.id,
          token: existing.token,
          snapshot: this.buildSnapshot(room),
        })
        this.broadcastState(room)
        return
      }
    }

    if (room.game.phase !== 'setup') {
      sendError(ws, 'GAME_ALREADY_STARTED', 'Permainan sudah dimulai.')
      safeClose(ws, 4003, 'Game already started')
      return
    }
    if (room.members.length >= MAX_PLAYERS) {
      sendError(ws, 'ROOM_FULL', `Room sudah penuh (maksimal ${MAX_PLAYERS} pemain).`)
      safeClose(ws, 4003, 'Room full')
      return
    }

    const name = normalizePlayerName(typeof message.name === 'string' ? message.name : '')
    const nameError = validatePlayerName(
      name,
      room.members.map((m) => m.name),
    )
    if (nameError !== null) {
      sendError(ws, 'INVALID_NAME', nameError)
      safeClose(ws, 4003, 'Invalid name')
      return
    }

    const member: RoomMember = {
      id: crypto.randomUUID(),
      name,
      token: crypto.randomUUID(),
      joinedAt: now,
      seatPlayerId: null,
    }
    room.members.push(member)
    if (room.hostMemberId === null) {
      room.hostMemberId = member.id
    }
    room.lastActivityAt = now
    ws.serializeAttachment({ memberId: member.id } satisfies SocketAttachment)
    this.saveRoom(room)
    await this.syncAlarm(room)

    sendJson(ws, {
      type: 'welcome',
      memberId: member.id,
      token: member.token,
      snapshot: this.buildSnapshot(room),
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
    if (migrated) {
      this.saveRoom(room)
    }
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
    const proof = room.game.proof
    if (
      room.game.phase === 'proof' &&
      proof !== null &&
      proof.status === 'active' &&
      proof.deadline !== null &&
      now >= proof.deadline
    ) {
      const nextGame = gameReducer(room.game, { type: 'TIMEOUT', now })
      if (nextGame !== room.game) {
        room.game = nextGame
        room.lastActivityAt = now
        this.saveRoom(room)
        this.broadcastState(room)
      }
      await this.syncAlarm(room)
      return
    }

    if (now >= room.lastActivityAt + ROOM_TTL_MS) {
      for (const socket of this.ctx.getWebSockets()) {
        safeClose(socket, 1000, 'Room expired')
      }
      await this.ctx.storage.deleteAll()
      return
    }

    await this.syncAlarm(room)
  }
}
