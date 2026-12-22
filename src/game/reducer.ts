import { CARDS_PER_ROUND, ROUNDS_PER_GAME } from '../logic/deck'
import { equalsInteger } from '../logic/fraction'
import { roundDelta } from '../logic/score'
import { TARGET } from '../logic/solver'
import type { Operator } from '../logic/solver'
import { PROOF_TIME_MS, cardToProofCard, mergeProofCards } from './proof'
import type {
  CompleteReason,
  GameState,
  Player,
  ProofCard,
  ProofState,
  RoundDeal,
  RoundOutcome,
  RoundResult,
} from './types'

export type GameAction =
  | { type: 'START_GAME'; names: string[]; rounds: RoundDeal[] }
  | { type: 'PRESS_PLAYER'; playerId: string }
  | { type: 'CANCEL_LAST_PRESS' }
  | { type: 'FINISH_THINKING' }
  | { type: 'SURRENDER_ALL' }
  | { type: 'SKIP_ROUND' }
  | { type: 'START_PROOF'; now: number }
  | { type: 'TAP_CARD'; cardId: string }
  | { type: 'SELECT_OPERATOR'; operator: Operator }
  | { type: 'UNDO' }
  | { type: 'RESET_PROOF' }
  | { type: 'SURRENDER_PROOF' }
  | { type: 'TIMEOUT'; now: number }
  | { type: 'NEXT_PROVER' }
  | { type: 'NEXT_ROUND' }
  | { type: 'PLAY_AGAIN'; rounds: RoundDeal[] }
  | { type: 'BACK_TO_SETUP' }

export const MIN_PLAYERS = 2
export const MAX_PLAYERS = 8

export function createInitialState(): GameState {
  return {
    phase: 'setup',
    players: [],
    remainingRounds: [],
    roundIndex: 0,
    pressOrder: [],
    proof: null,
    outcomes: [],
    lastResult: null,
  }
}

export function areValidRounds(rounds: readonly RoundDeal[]): boolean {
  return (
    rounds.length === ROUNDS_PER_GAME &&
    rounds.every((round) => round.cards.length === CARDS_PER_ROUND)
  )
}

function createProofState(
  queue: readonly string[],
  index: number,
  initialCards: readonly ProofCard[],
): ProofState {
  return {
    queue,
    index,
    status: 'ready',
    initialCards,
    cards: initialCards,
    history: [],
    selectedCardId: null,
    pendingOp: null,
    deadline: null,
    mergeSeq: 0,
    error: null,
    result: null,
  }
}

function beginProof(state: GameState): GameState {
  const deal = state.remainingRounds[0]
  if (deal === undefined) return state
  const initialCards = deal.cards.map(cardToProofCard)
  const queue = [...state.pressOrder].reverse()
  return {
    ...state,
    phase: 'proof',
    proof: createProofState(queue, 0, initialCards),
    outcomes: [],
  }
}

/** Catat hasil pembuktian pemain saat ini: poin, total, dan status. */
function completeProof(state: GameState, result: 'correct' | 'wrong', reason: CompleteReason): GameState {
  const proof = state.proof
  if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state

  const playerId = proof.queue[proof.index]
  if (playerId === undefined) return state
  if (state.outcomes.some((outcome) => outcome.playerId === playerId)) return state

  const orderIndex = state.pressOrder.indexOf(playerId)
  if (orderIndex < 0) return state
  const pressOrder = orderIndex + 1
  const delta = roundDelta(state.players.length, pressOrder, result)

  const players = state.players.map((player) =>
    player.id === playerId ? { ...player, score: player.score + delta } : player,
  )
  const outcome: RoundOutcome = { playerId, pressOrder, result, delta }
  const nextProof: ProofState = {
    ...proof,
    status: result,
    deadline: null,
    selectedCardId: null,
    pendingOp: null,
    error: null,
    result: { result, delta, reason },
  }

  return {
    ...state,
    players,
    outcomes: [...state.outcomes, outcome],
    proof: nextProof,
  }
}

function skippedOutcomes(players: readonly Player[]): RoundOutcome[] {
  return players.map((player) => ({
    playerId: player.id,
    pressOrder: null,
    result: 'skipped',
    delta: 0,
  }))
}

function finalizeRound(state: GameState): GameState {
  const deal = state.remainingRounds[0]
  if (state.phase !== 'proof' || deal === undefined) return state

  const completed = new Set(state.outcomes.map((outcome) => outcome.playerId))
  const skipped = skippedOutcomes(state.players.filter((player) => !completed.has(player.id)))
  const outcomes = [...state.outcomes, ...skipped].sort((a, b) => {
    if (a.pressOrder === null && b.pressOrder === null) return 0
    if (a.pressOrder === null) return 1
    if (b.pressOrder === null) return -1
    return a.pressOrder - b.pressOrder
  })

  const lastResult: RoundResult = {
    roundNumber: state.roundIndex + 1,
    cards: deal.cards,
    solution: deal.solution,
    outcomes,
  }

  return {
    ...state,
    phase: 'result',
    // Ronde yang baru selesai dibuang dari sisa ronde; kartunya hanya ada di lastResult.
    remainingRounds: state.remainingRounds.slice(1),
    pressOrder: [],
    proof: null,
    outcomes,
    lastResult,
  }
}

/**
 * Lewati ronde yang tidak punya solusi: semua pemain mendapat 0 poin.
 * Poin yang sempat diberikan di ronde ini (mis. salah karena menyerah) dikembalikan dulu.
 */
function skipUnsolvableRound(state: GameState): GameState {
  const deal = state.remainingRounds[0]
  if (deal === undefined || deal.solution !== null) return state
  if (state.phase !== 'thinking' && state.phase !== 'proof') return state

  const awarded = new Map<string, number>()
  for (const outcome of state.outcomes) {
    awarded.set(outcome.playerId, (awarded.get(outcome.playerId) ?? 0) + outcome.delta)
  }
  const players = state.players.map((player) => {
    const delta = awarded.get(player.id) ?? 0
    return delta === 0 ? player : { ...player, score: player.score - delta }
  })
  const outcomes = skippedOutcomes(state.players)

  return {
    ...state,
    phase: 'result',
    players,
    remainingRounds: state.remainingRounds.slice(1),
    pressOrder: [],
    proof: null,
    outcomes,
    lastResult: {
      roundNumber: state.roundIndex + 1,
      cards: deal.cards,
      solution: deal.solution,
      outcomes,
    },
  }
}

export function gameReducer(state: GameState, action: GameAction): GameState {
  switch (action.type) {
    case 'START_GAME': {
      if (state.phase !== 'setup') return state
      const names = action.names.map((name) => name.trim()).filter((name) => name.length > 0)
      if (names.length < MIN_PLAYERS || names.length > MAX_PLAYERS) return state
      if (!areValidRounds(action.rounds)) return state

      const players: Player[] = names.map((name, index) => ({
        id: `p${index + 1}`,
        name,
        score: 0,
      }))
      return {
        ...createInitialState(),
        phase: 'thinking',
        players,
        remainingRounds: action.rounds,
      }
    }

    case 'PRESS_PLAYER': {
      if (state.phase !== 'thinking') return state
      if (!state.players.some((player) => player.id === action.playerId)) return state
      if (state.pressOrder.includes(action.playerId)) return state

      const pressOrder = [...state.pressOrder, action.playerId]
      const nextState: GameState = { ...state, pressOrder }
      // Tahap selesai otomatis saat tinggal 1 orang belum menekan.
      if (pressOrder.length >= state.players.length - 1) {
        return beginProof(nextState)
      }
      return nextState
    }

    case 'CANCEL_LAST_PRESS': {
      if (state.phase !== 'thinking' || state.pressOrder.length === 0) return state
      return { ...state, pressOrder: state.pressOrder.slice(0, -1) }
    }

    case 'FINISH_THINKING': {
      if (state.phase !== 'thinking' || state.pressOrder.length === 0) return state
      return beginProof(state)
    }

    case 'SURRENDER_ALL': {
      if (state.phase !== 'thinking' || state.pressOrder.length !== 0) return state
      const deal = state.remainingRounds[0]
      if (deal === undefined) return state
      const outcomes = skippedOutcomes(state.players)
      return {
        ...state,
        phase: 'result',
        remainingRounds: state.remainingRounds.slice(1),
        pressOrder: [],
        proof: null,
        outcomes,
        lastResult: {
          roundNumber: state.roundIndex + 1,
          cards: deal.cards,
          solution: deal.solution,
          outcomes,
        },
      }
    }

    case 'SKIP_ROUND': {
      return skipUnsolvableRound(state)
    }

    case 'START_PROOF': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'ready') return state
      return {
        ...state,
        proof: {
          ...proof,
          status: 'active',
          deadline: action.now + PROOF_TIME_MS,
          error: null,
        },
      }
    }

    case 'TAP_CARD': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state

      const tapped = proof.cards.find((card) => card.id === action.cardId)
      if (tapped === undefined) return state

      const selected = proof.selectedCardId
        ? proof.cards.find((card) => card.id === proof.selectedCardId)
        : undefined

      if (selected === undefined) {
        return {
          ...state,
          proof: { ...proof, selectedCardId: tapped.id, pendingOp: null, error: null },
        }
      }

      if (selected.id === tapped.id) {
        return {
          ...state,
          proof: { ...proof, selectedCardId: null, pendingOp: null, error: null },
        }
      }

      if (proof.pendingOp === null) {
        return {
          ...state,
          proof: { ...proof, selectedCardId: tapped.id, error: null },
        }
      }

      const merged = mergeProofCards(selected, tapped, proof.pendingOp, `lebur-${proof.mergeSeq}`)
      if (merged === null) {
        return {
          ...state,
          proof: {
            ...proof,
            error: 'Tidak bisa membagi dengan nol. Pilih operator lain atau kartu lain.',
          },
        }
      }

      const firstIndex = Math.min(
        proof.cards.findIndex((card) => card.id === selected.id),
        proof.cards.findIndex((card) => card.id === tapped.id),
      )
      const remaining = proof.cards.filter(
        (card) => card.id !== selected.id && card.id !== tapped.id,
      )
      const cards: ProofCard[] = [
        ...remaining.slice(0, firstIndex),
        merged,
        ...remaining.slice(firstIndex),
      ]
      const history = [...proof.history, proof.cards]

      const nextProof: ProofState = {
        ...proof,
        cards,
        history,
        selectedCardId: null,
        pendingOp: null,
        mergeSeq: proof.mergeSeq + 1,
        error: null,
      }
      const nextState: GameState = { ...state, proof: nextProof }

      if (cards.length === 1) {
        const onlyCard = cards[0] as ProofCard
        if (equalsInteger(onlyCard.value, TARGET)) {
          return completeProof(nextState, 'correct', 'solved')
        }
      }
      return nextState
    }

    case 'SELECT_OPERATOR': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state
      if (proof.selectedCardId === null) return state
      const pendingOp = proof.pendingOp === action.operator ? null : action.operator
      return { ...state, proof: { ...proof, pendingOp, error: null } }
    }

    case 'UNDO': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state
      const previous = proof.history[proof.history.length - 1]
      if (previous === undefined) return state
      return {
        ...state,
        proof: {
          ...proof,
          cards: previous,
          history: proof.history.slice(0, -1),
          mergeSeq: Math.max(0, proof.mergeSeq - 1),
          selectedCardId: null,
          pendingOp: null,
          error: null,
        },
      }
    }

    case 'RESET_PROOF': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state
      return {
        ...state,
        proof: {
          ...proof,
          cards: proof.initialCards,
          history: [],
          mergeSeq: 0,
          selectedCardId: null,
          pendingOp: null,
          error: null,
        },
      }
    }

    case 'SURRENDER_PROOF': {
      return completeProof(state, 'wrong', 'surrender')
    }

    case 'TIMEOUT': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null || proof.status !== 'active') return state
      if (proof.deadline === null || action.now < proof.deadline) return state
      return completeProof(state, 'wrong', 'timeout')
    }

    case 'NEXT_PROVER': {
      const proof = state.proof
      if (state.phase !== 'proof' || proof === null) return state
      if (proof.status !== 'correct' && proof.status !== 'wrong') return state

      const nextIndex = proof.index + 1
      if (nextIndex < proof.queue.length) {
        return {
          ...state,
          proof: createProofState(proof.queue, nextIndex, proof.initialCards),
        }
      }
      return finalizeRound(state)
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'result') return state
      if (state.roundIndex >= ROUNDS_PER_GAME - 1) {
        return {
          ...state,
          phase: 'standings',
          remainingRounds: [],
          pressOrder: [],
          proof: null,
          outcomes: [],
          lastResult: null,
        }
      }
      return {
        ...state,
        phase: 'thinking',
        roundIndex: state.roundIndex + 1,
        pressOrder: [],
        proof: null,
        outcomes: [],
        lastResult: null,
      }
    }

    case 'PLAY_AGAIN': {
      if (state.phase !== 'standings') return state
      if (!areValidRounds(action.rounds)) return state
      return {
        ...createInitialState(),
        phase: 'thinking',
        players: state.players.map((player) => ({ ...player, score: 0 })),
        remainingRounds: action.rounds,
      }
    }

    case 'BACK_TO_SETUP': {
      if (state.phase !== 'standings') return state
      return createInitialState()
    }
  }
}
