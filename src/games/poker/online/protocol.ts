import type { Card } from '../../../logic/deck'
import type {
  PokerAction,
  PokerHandResult,
  PokerLegalActions,
  PokerPhase,
  PokerSettings,
  PokerState,
} from '../types'
import { getLegalActions, validatePokerSettings } from '../logic/engine'

export const POKER_ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
export const POKER_ROOM_CODE_LENGTH = 5
export const MAX_POKER_NAME_LENGTH = 16
export const MIN_POKER_ROOM_PLAYERS = 2
export const MAX_POKER_ROOM_PLAYERS = 9

const POKER_ROOM_CODE_REGEX = /^[A-HJ-NP-Z2-9]{5}$/

export type PokerErrorCode =
  | 'ROOM_NOT_FOUND'
  | 'ROOM_EXPIRED'
  | 'ROOM_FULL'
  | 'GAME_ALREADY_STARTED'
  | 'INVALID_NAME'
  | 'UNAUTHORIZED'
  | 'NOT_HOST'
  | 'NOT_YOUR_TURN'
  | 'INVALID_MESSAGE'
  | 'INVALID_SETTINGS'
  | 'INVALID_ACTION'
  | 'INVALID_PHASE'
  | 'INTERNAL_ERROR'

export type PokerClientMessage =
  | { type: 'hello'; name: string; token?: string }
  | { type: 'update_settings'; settings: PokerSettings }
  | { type: 'start_game' }
  | { type: 'action'; action: PokerAction }
  | { type: 'next_hand' }
  | { type: 'play_again' }
  | { type: 'back_to_lobby' }
  | { type: 'leave_room' }

export interface PokerMemberView {
  readonly memberId: string
  readonly name: string
  readonly connected: boolean
}

export interface ClientPokerPlayer {
  readonly id: string
  readonly name: string
  readonly chips: number
  readonly holeCards: readonly Card[] | null
  readonly hasCards: boolean
  readonly inHand: boolean
  readonly folded: boolean
  readonly allIn: boolean
  readonly committed: number
  readonly streetBet: number
}

export interface ClientPokerState {
  readonly phase: PokerPhase
  readonly settings: PokerSettings
  readonly players: readonly ClientPokerPlayer[]
  readonly dealerIndex: number
  readonly handNumber: number
  readonly smallBlind: number
  readonly bigBlind: number
  readonly communityCards: readonly Card[]
  readonly currentBet: number
  readonly actorIndex: number
  readonly turnDeadline: number | null
  readonly runoutStepAt: number | null
  readonly autoNextHandAt: number | null
  readonly handResult: PokerHandResult | null
  readonly legalActions: PokerLegalActions
}

export interface PokerRoomSnapshot {
  readonly roomCode: string
  readonly hostMemberId: string | null
  readonly members: readonly PokerMemberView[]
  readonly game: ClientPokerState
  readonly serverNow: number
}

export type PokerServerMessage =
  | { type: 'welcome'; memberId: string; token: string; snapshot: PokerRoomSnapshot }
  | { type: 'room_state'; snapshot: PokerRoomSnapshot }
  | { type: 'error'; code: PokerErrorCode; message: string }

export function normalizePokerName(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ')
}

export function validatePokerName(name: string, existingNames: readonly string[]): string | null {
  const normalized = normalizePokerName(name)
  if (normalized.length === 0) return 'Tulis nama dulu, ya.'
  if (normalized.length > MAX_POKER_NAME_LENGTH) {
    return `Nama maksimal ${MAX_POKER_NAME_LENGTH} karakter.`
  }
  if (
    existingNames.some(
      (existing) => existing.toLocaleLowerCase('id-ID') === normalized.toLocaleLowerCase('id-ID'),
    )
  ) {
    return 'Nama itu sudah ada di meja.'
  }
  return null
}

export function isValidPokerRoomCode(code: string): boolean {
  return POKER_ROOM_CODE_REGEX.test(code)
}

export function generatePokerRoomCode(random: () => number = Math.random): string {
  let code = ''
  for (let i = 0; i < POKER_ROOM_CODE_LENGTH; i += 1) {
    const raw = Math.floor(random() * POKER_ROOM_CODE_ALPHABET.length)
    const index = Math.min(POKER_ROOM_CODE_ALPHABET.length - 1, Math.max(0, raw))
    code += POKER_ROOM_CODE_ALPHABET[index]
  }
  return code
}

export function parsePokerSettings(raw: unknown): PokerSettings | null {
  if (typeof raw !== 'object' || raw === null) return null
  const value = raw as Record<string, unknown>
  const totalChips = value.totalChips
  const smallBlind = value.smallBlind
  const bigBlind = value.bigBlind
  const turnSeconds = value.turnSeconds
  if (
    typeof totalChips !== 'number' ||
    typeof smallBlind !== 'number' ||
    typeof bigBlind !== 'number' ||
    typeof turnSeconds !== 'number'
  ) {
    return null
  }
  const settings: PokerSettings = { totalChips, smallBlind, bigBlind, turnSeconds }
  if (validatePokerSettings(settings) !== null) return null
  return settings
}

export function isValidPokerAction(raw: unknown): raw is PokerAction {
  if (typeof raw !== 'object' || raw === null) return false
  const value = raw as Record<string, unknown>
  if (typeof value.type !== 'string') return false
  switch (value.type) {
    case 'fold':
    case 'check':
    case 'call':
    case 'all_in':
      return true
    case 'bet':
    case 'raise':
      return (
        typeof value.amount === 'number' &&
        Number.isFinite(value.amount) &&
        Number.isInteger(value.amount) &&
        value.amount >= 0
      )
    default:
      return false
  }
}

/** Snapshot khusus satu pemain: kartu lawan, deck, dan burnCards tidak pernah ikut. */
export function sanitizePokerStateForMember(
  state: PokerState,
  viewerMemberId: string,
): ClientPokerState {
  const isShowdown = state.phase === 'showdown'
  const players: ClientPokerPlayer[] = state.players.map((player) => {
    const isSelf = player.id === viewerMemberId
    const reveal = isSelf || (isShowdown && player.inHand && !player.folded)
    const shouldSendCards = reveal && player.holeCards.length > 0
    return {
      id: player.id,
      name: player.name,
      chips: player.chips,
      holeCards: shouldSendCards
        ? player.holeCards.map((card) => ({ ...card }))
        : null,
      hasCards: player.inHand && !player.folded,
      inHand: player.inHand,
      folded: player.folded,
      allIn: player.allIn,
      committed: player.committed,
      streetBet: player.streetBet,
    }
  })
  return {
    phase: state.phase,
    settings: { ...state.settings },
    players,
    dealerIndex: state.dealerIndex,
    handNumber: state.handNumber,
    smallBlind: state.smallBlind,
    bigBlind: state.bigBlind,
    communityCards: state.communityCards.map((card) => ({ ...card })),
    currentBet: state.currentBet,
    actorIndex: state.actorIndex,
    turnDeadline: state.turnDeadline,
    runoutStepAt: state.runoutStepAt,
    autoNextHandAt: state.autoNextHandAt,
    handResult: state.handResult === null ? null : { ...state.handResult },
    legalActions: getLegalActions(state, viewerMemberId),
  }
}
