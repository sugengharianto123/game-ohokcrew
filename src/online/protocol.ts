import type { GameState, Phase, Player, ProofState, RoundOutcome, RoundResult } from '../game/types'
import { ROUNDS_PER_GAME } from '../logic/deck'
import type { Card } from '../logic/deck'
import type { Operator } from '../logic/solver'

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const ROOM_CODE_LENGTH = 5
export const MAX_NAME_LENGTH = 16
export const MAX_ROOM_PLAYERS = 8
export const MIN_ROOM_PLAYERS = 2

const ROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{5}$/

export function normalizePlayerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

export function validatePlayerName(name: string, existingNames: readonly string[]): string | null {
  const normalized = normalizePlayerName(name)
  if (normalized.length === 0) return 'Tulis nama dulu, ya.'
  if (normalized.length > MAX_NAME_LENGTH) return `Nama maksimal ${MAX_NAME_LENGTH} karakter.`
  if (
    existingNames.some(
      (existing) => existing.toLocaleLowerCase('id-ID') === normalized.toLocaleLowerCase('id-ID'),
    )
  ) {
    return 'Nama itu sudah ada di daftar.'
  }
  return null
}

export function isValidRoomCode(code: string): boolean {
  return ROOM_CODE_REGEX.test(code)
}

export function generateRoomCode(random: () => number = Math.random): string {
  let code = ''
  for (let i = 0; i < ROOM_CODE_LENGTH; i += 1) {
    const raw = Math.floor(random() * ROOM_CODE_ALPHABET.length)
    const idx = Math.min(ROOM_CODE_ALPHABET.length - 1, Math.max(0, raw))
    code += ROOM_CODE_ALPHABET[idx]
  }
  return code
}

export interface RoomMemberView {
  readonly memberId: string
  readonly name: string
  readonly seatPlayerId: string | null
  readonly connected: boolean
}

/** Versi GameState yang aman dikirim ke client (tanpa kartu masa depan & tanpa bocoran solusi). */
export interface ClientGameState {
  readonly phase: Phase
  readonly players: readonly Player[]
  readonly roundIndex: number
  readonly totalRounds: number
  /** Hanya terisi di fase thinking & proof. Null di setup/result/standings. */
  readonly currentCards: readonly Card[] | null
  /** True hanya jika ronde berjalan tidak punya solusi. */
  readonly unsolvable: boolean
  readonly pressOrder: readonly string[]
  readonly proof: ProofState | null
  readonly outcomes: readonly RoundOutcome[]
  /** Hanya terisi di fase result (di sinilah `solution` boleh tampil). */
  readonly lastResult: RoundResult | null
}

export interface RoomSnapshot {
  readonly roomCode: string
  readonly hostMemberId: string | null
  readonly members: readonly RoomMemberView[]
  readonly game: ClientGameState
  readonly serverNow: number
}

export function sanitizeGameState(state: GameState): ClientGameState {
  const isActiveRound = state.phase === 'thinking' || state.phase === 'proof'
  const currentDeal = isActiveRound ? state.remainingRounds[0] : undefined

  return {
    phase: state.phase,
    players: state.players,
    roundIndex: state.roundIndex,
    totalRounds: ROUNDS_PER_GAME,
    currentCards: currentDeal !== undefined ? currentDeal.cards : null,
    unsolvable: currentDeal !== undefined ? currentDeal.solution === null : false,
    pressOrder: state.pressOrder,
    proof: state.proof,
    outcomes: state.outcomes,
    lastResult: state.phase === 'result' ? state.lastResult : null,
  }
}

export type ClientMessage =
  | { type: 'hello'; name: string; token?: string }
  | { type: 'start_game' }
  | { type: 'buzz' }
  | { type: 'finish_thinking' }
  | { type: 'surrender_all' }
  | { type: 'skip_round' }
  | { type: 'start_proof' }
  | { type: 'tap_card'; cardId: string }
  | { type: 'select_operator'; operator: Operator }
  | { type: 'undo' }
  | { type: 'reset_proof' }
  | { type: 'surrender_proof' }
  | { type: 'next_prover' }
  | { type: 'next_round' }
  | { type: 'play_again' }
  | { type: 'back_to_lobby' }
  | { type: 'leave_room' }

export type OnlineErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'INVALID_NAME'
  | 'UNAUTHORIZED'
  | 'NOT_HOST'
  | 'NOT_YOUR_TURN'
  | 'INVALID_MESSAGE'

export type ServerMessage =
  | { type: 'welcome'; memberId: string; token: string; snapshot: RoomSnapshot }
  | { type: 'room_state'; snapshot: RoomSnapshot }
  | { type: 'error'; code: OnlineErrorCode; message: string }
