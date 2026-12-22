import { ROUNDS_PER_GAME, SUITS, cardValue } from '../logic/deck'
import type { Card } from '../logic/deck'
import type { Fraction } from '../logic/fraction'
import { OPERATORS } from '../logic/solver'
import type { Operator } from '../logic/solver'
import { MAX_PLAYERS, MIN_PLAYERS } from './reducer'
import type {
  GameState,
  Phase,
  Player,
  ProofCard,
  ProofResultInfo,
  ProofState,
  ProofStatus,
  RoundDeal,
  RoundOutcome,
  RoundResult,
} from './types'

export const STORAGE_KEY = 'kejar-21:game:v2'
export const LEGACY_STORAGE_KEY = 'kejar-21:game:v1'
export const STORAGE_VERSION = 2

const LEGACY_STORAGE_VERSION = 1

const PHASES: readonly Phase[] = ['setup', 'thinking', 'proof', 'result', 'standings']
const PROOF_STATUSES: readonly ProofStatus[] = ['ready', 'active', 'correct', 'wrong']
const RESULTS = ['correct', 'wrong', 'skipped'] as const
const COMPLETE_REASONS = ['solved', 'surrender', 'timeout'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function isCard(value: unknown): value is Card {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    typeof value.suit === 'string' &&
    (SUITS as readonly string[]).includes(value.suit) &&
    isInteger(value.rank) &&
    value.rank >= 1 &&
    value.rank <= 13 &&
    value.value === cardValue(value.rank)
  )
}

function isFraction(value: unknown): value is Fraction {
  return isRecord(value) && isInteger(value.n) && isInteger(value.d) && value.d > 0
}

function isProofCard(value: unknown): value is ProofCard {
  if (!isRecord(value)) return false
  return (
    typeof value.id === 'string' &&
    isFraction(value.value) &&
    typeof value.expr === 'string' &&
    isInteger(value.precedence) &&
    (value.original === undefined || isCard(value.original))
  )
}

function isOperator(value: unknown): value is Operator {
  return typeof value === 'string' && (OPERATORS as readonly string[]).includes(value)
}

function isPlayer(value: unknown): value is Player {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.score === 'number' &&
    Number.isFinite(value.score)
  )
}

function isRoundDeal(value: unknown): value is RoundDeal {
  return (
    isRecord(value) &&
    Array.isArray(value.cards) &&
    value.cards.length === 4 &&
    value.cards.every(isCard) &&
    (value.solution === null || typeof value.solution === 'string')
  )
}

function isRoundOutcome(value: unknown): value is RoundOutcome {
  return (
    isRecord(value) &&
    typeof value.playerId === 'string' &&
    (value.pressOrder === null || (isInteger(value.pressOrder) && value.pressOrder >= 1)) &&
    typeof value.result === 'string' &&
    (RESULTS as readonly string[]).includes(value.result) &&
    typeof value.delta === 'number' &&
    Number.isFinite(value.delta)
  )
}

function isProofResultInfo(value: unknown): value is ProofResultInfo {
  return (
    isRecord(value) &&
    (value.result === 'correct' || value.result === 'wrong') &&
    typeof value.delta === 'number' &&
    typeof value.reason === 'string' &&
    (COMPLETE_REASONS as readonly string[]).includes(value.reason)
  )
}

function isProofState(value: unknown): value is ProofState {
  if (!isRecord(value)) return false
  if (!Array.isArray(value.queue) || value.queue.length === 0) return false
  if (!value.queue.every((id): id is string => typeof id === 'string')) return false
  if (!isInteger(value.index) || value.index < 0 || value.index >= value.queue.length) return false
  if (typeof value.status !== 'string' || !(PROOF_STATUSES as readonly string[]).includes(value.status)) {
    return false
  }
  if (!Array.isArray(value.initialCards) || value.initialCards.length !== 4) return false
  if (!value.initialCards.every(isProofCard)) return false
  if (!Array.isArray(value.cards) || value.cards.length < 1 || value.cards.length > 4) return false
  if (!value.cards.every(isProofCard)) return false
  if (!Array.isArray(value.history) || !value.history.every((snapshot) => Array.isArray(snapshot) && snapshot.every(isProofCard))) {
    return false
  }
  if (value.selectedCardId !== null && typeof value.selectedCardId !== 'string') return false
  if (value.pendingOp !== null && !isOperator(value.pendingOp)) return false
  if (value.deadline !== null && !(typeof value.deadline === 'number' && Number.isFinite(value.deadline))) {
    return false
  }
  if (!isInteger(value.mergeSeq) || value.mergeSeq < 0) return false
  if (value.error !== null && typeof value.error !== 'string') return false
  if (value.result !== null && !isProofResultInfo(value.result)) return false
  return true
}

function isRoundResult(value: unknown): value is RoundResult {
  return (
    isRecord(value) &&
    isInteger(value.roundNumber) &&
    value.roundNumber >= 1 &&
    value.roundNumber <= ROUNDS_PER_GAME &&
    Array.isArray(value.cards) &&
    value.cards.length === 4 &&
    value.cards.every(isCard) &&
    (value.solution === null || typeof value.solution === 'string') &&
    Array.isArray(value.outcomes) &&
    value.outcomes.every(isRoundOutcome)
  )
}

/**
 * Validasi bentuk state tersimpan. `remainingRounds` hanya berisi ronde yang belum selesai
 * (ronde berjalan + ronde berikutnya), tanpa kartu duplikat dan tanpa kartu ronde selesai.
 */
export function isGameState(value: unknown): value is GameState {
  if (!isRecord(value)) return false
  if (typeof value.phase !== 'string' || !(PHASES as readonly string[]).includes(value.phase)) {
    return false
  }
  if (!Array.isArray(value.players) || value.players.length > MAX_PLAYERS) return false
  if (!value.players.every(isPlayer)) return false
  if (!Array.isArray(value.remainingRounds) || !value.remainingRounds.every(isRoundDeal)) {
    return false
  }
  if (!isInteger(value.roundIndex) || value.roundIndex < 0 || value.roundIndex >= ROUNDS_PER_GAME) {
    return false
  }
  if (
    !Array.isArray(value.pressOrder) ||
    !value.pressOrder.every((id): id is string => typeof id === 'string')
  ) {
    return false
  }
  if (value.proof !== null && !isProofState(value.proof)) return false
  if (!Array.isArray(value.outcomes) || !value.outcomes.every(isRoundOutcome)) return false
  if (value.lastResult !== null && !isRoundResult(value.lastResult)) return false

  const phase = value.phase as Phase
  const roundIndex = value.roundIndex
  const remainingRounds = value.remainingRounds as readonly RoundDeal[]
  const lastResult = value.lastResult as RoundResult | null
  const pressOrder = value.pressOrder as readonly string[]
  const outcomes = value.outcomes as readonly RoundOutcome[]

  // Kartu di sisa ronde harus unik: kartu yang sudah keluar tidak boleh ikut tersimpan.
  const seen = new Set<string>()
  for (const deal of remainingRounds) {
    for (const card of deal.cards) {
      if (seen.has(card.id)) return false
      seen.add(card.id)
    }
  }

  if (phase === 'setup') {
    return (
      value.players.length === 0 &&
      remainingRounds.length === 0 &&
      roundIndex === 0 &&
      pressOrder.length === 0 &&
      value.proof === null &&
      outcomes.length === 0 &&
      lastResult === null
    )
  }

  const playerCount = value.players.length
  if (playerCount < MIN_PLAYERS || playerCount > MAX_PLAYERS) return false

  if (phase === 'thinking') {
    return (
      value.proof === null &&
      lastResult === null &&
      outcomes.length === 0 &&
      remainingRounds.length === ROUNDS_PER_GAME - roundIndex
    )
  }

  if (phase === 'proof') {
    return (
      value.proof !== null &&
      lastResult === null &&
      remainingRounds.length === ROUNDS_PER_GAME - roundIndex
    )
  }

  if (phase === 'result') {
    if (value.proof !== null || lastResult === null) return false
    if (lastResult.roundNumber !== roundIndex + 1) return false
    if (remainingRounds.length !== ROUNDS_PER_GAME - roundIndex - 1) return false
    // Kartu ronde yang baru selesai hanya boleh ada di lastResult.
    for (const card of lastResult.cards) {
      if (seen.has(card.id)) return false
    }
    return true
  }

  // standings: tidak ada kartu ronde yang tersisa.
  return (
    roundIndex === ROUNDS_PER_GAME - 1 &&
    remainingRounds.length === 0 &&
    value.proof === null &&
    lastResult === null &&
    outcomes.length === 0 &&
    pressOrder.length === 0
  )
}

/**
 * Migrasi simpanan versi lama (v1): dulu semua 13 ronde disimpan di `rounds`.
 * Buang ronde yang sudah lewat dan ubah menjadi `remainingRounds`.
 */
function migrateLegacyGameState(value: unknown): GameState | null {
  if (!isRecord(value) || !Array.isArray(value.rounds)) return null
  if (!value.rounds.every(isRoundDeal)) return null

  const { rounds, ...rest } = value
  const roundIndex = rest.roundIndex
  const phase = rest.phase
  if (!isInteger(roundIndex) || roundIndex < 0 || roundIndex >= ROUNDS_PER_GAME) return null

  const legacyRounds = rounds as readonly RoundDeal[]
  let remainingRounds: readonly RoundDeal[] = []
  if (phase === 'thinking' || phase === 'proof') {
    remainingRounds = legacyRounds.slice(roundIndex)
  } else if (phase === 'result') {
    remainingRounds = legacyRounds.slice(roundIndex + 1)
  }

  const migrated: unknown = { ...rest, remainingRounds }
  return isGameState(migrated) ? migrated : null
}

function defaultStorage(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null
  } catch {
    return null
  }
}

export function saveGame(state: GameState, storage: Storage | null = defaultStorage()): void {
  if (storage === null) return
  try {
    if (state.phase === 'setup') {
      storage.removeItem(STORAGE_KEY)
      storage.removeItem(LEGACY_STORAGE_KEY)
      return
    }
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state }))
    storage.removeItem(LEGACY_STORAGE_KEY)
  } catch {
    // Penyimpanan penuh atau diblokir browser: game tetap jalan di memori.
  }
}

export function loadGame(storage: Storage | null = defaultStorage()): GameState | null {
  if (storage === null) return null
  try {
    const raw = storage.getItem(STORAGE_KEY)
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw)
      if (isRecord(parsed) && parsed.version === STORAGE_VERSION && isGameState(parsed.state)) {
        return parsed.state
      }
      storage.removeItem(STORAGE_KEY)
      return null
    }

    const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY)
    if (legacyRaw === null) return null
    const legacyParsed: unknown = JSON.parse(legacyRaw)
    const migrated =
      isRecord(legacyParsed) && legacyParsed.version === LEGACY_STORAGE_VERSION
        ? migrateLegacyGameState(legacyParsed.state)
        : null
    storage.removeItem(LEGACY_STORAGE_KEY)
    if (migrated === null) return null
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state: migrated }))
    return migrated
  } catch {
    try {
      storage.removeItem(STORAGE_KEY)
      storage.removeItem(LEGACY_STORAGE_KEY)
    } catch {
      // abaikan
    }
    return null
  }
}
