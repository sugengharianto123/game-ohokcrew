import type { Card } from '../../logic/deck'

export const MIN_POKER_PLAYERS = 2
export const MAX_POKER_PLAYERS = 9
export const POKER_TOTAL_CHIPS_MIN = 1_000
export const POKER_TOTAL_CHIPS_MAX = 10_000_000
export const POKER_TURN_OPTIONS = [15, 20, 30, 45, 60] as const
export const RUNOUT_STEP_MS = 1_200
export const AUTO_NEXT_HAND_DELAY_MS = 8_000

export type PokerPhase =
  | 'lobby'
  | 'preflop'
  | 'flop'
  | 'turn'
  | 'river'
  | 'showdown'
  | 'hand_over'
  | 'game_over'

export interface PokerSettings {
  readonly totalChips: number
  readonly smallBlind: number
  readonly bigBlind: number
  readonly turnSeconds: number
}

export const DEFAULT_POKER_SETTINGS: PokerSettings = {
  totalChips: 20_000,
  smallBlind: 100,
  bigBlind: 200,
  turnSeconds: 30,
}

export type PokerAction =
  | { type: 'fold' }
  | { type: 'check' }
  | { type: 'call' }
  | { type: 'bet'; amount: number }
  | { type: 'raise'; amount: number }
  | { type: 'all_in' }

export interface PokerPlayerState {
  readonly id: string
  readonly name: string
  readonly chips: number
  readonly holeCards: readonly Card[]
  readonly inHand: boolean
  readonly folded: boolean
  readonly allIn: boolean
  /** Total chip yang sudah masuk pot pada hand ini. */
  readonly committed: number
  /** Total taruhan pada street berjalan. */
  readonly streetBet: number
  readonly actedThisStreet: boolean
  readonly actedAtRaiseSeq: number
}

export interface PokerPotPayout {
  readonly playerId: string
  readonly amount: number
}

export interface PokerResolvedPot {
  readonly amount: number
  readonly eligiblePlayerIds: readonly string[]
  readonly winnerIds: readonly string[]
  readonly payouts: readonly PokerPotPayout[]
}

export interface PokerHandEvaluation {
  readonly playerId: string
  readonly label: string
  readonly category: number
}

export interface PokerHandResult {
  readonly handNumber: number
  readonly reason: 'showdown' | 'fold'
  readonly communityCards: readonly Card[]
  readonly totalPot: number
  readonly pots: readonly PokerResolvedPot[]
  readonly payouts: readonly PokerPotPayout[]
  readonly refunds: readonly PokerPotPayout[]
  readonly hands: readonly PokerHandEvaluation[]
  readonly winnerIds: readonly string[]
}

export interface PokerState {
  readonly phase: PokerPhase
  readonly settings: PokerSettings
  readonly players: readonly PokerPlayerState[]
  readonly dealerIndex: number
  readonly handNumber: number
  readonly smallBlind: number
  readonly bigBlind: number
  readonly deck: readonly Card[]
  readonly burnCards: readonly Card[]
  readonly communityCards: readonly Card[]
  readonly currentBet: number
  readonly lastFullRaiseSize: number
  readonly raiseSeq: number
  readonly lastFullRaiseSeq: number
  readonly actorIndex: number
  readonly turnDeadline: number | null
  readonly runoutStepAt: number | null
  readonly autoNextHandAt: number | null
  readonly handResult: PokerHandResult | null
}

export interface PokerLegalActions {
  readonly isTurn: boolean
  readonly canFold: boolean
  readonly canCheck: boolean
  readonly canCall: boolean
  readonly canBet: boolean
  readonly canRaise: boolean
  readonly canAllIn: boolean
  readonly toCall: number
  readonly minBetOrRaiseTo: number | null
  readonly maxBetOrRaiseTo: number
  readonly isAllInOnly: boolean
}

export const NO_LEGAL_ACTIONS: PokerLegalActions = {
  isTurn: false,
  canFold: false,
  canCheck: false,
  canCall: false,
  canBet: false,
  canRaise: false,
  canAllIn: false,
  toCall: 0,
  minBetOrRaiseTo: null,
  maxBetOrRaiseTo: 0,
  isAllInOnly: false,
}

export function isBettingPhase(phase: PokerPhase): boolean {
  return (
    phase === 'preflop' || phase === 'flop' || phase === 'turn' || phase === 'river'
  )
}
