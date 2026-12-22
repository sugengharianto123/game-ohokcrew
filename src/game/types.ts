import type { Card } from '../logic/deck'
import type { Fraction } from '../logic/fraction'
import type { ProofResult } from '../logic/score'
import type { Operator } from '../logic/solver'

export type Phase = 'setup' | 'thinking' | 'proof' | 'result' | 'standings'

export type ProofStatus = 'ready' | 'active' | 'correct' | 'wrong'

export type CompleteReason = 'solved' | 'surrender' | 'timeout'

export interface Player {
  readonly id: string
  readonly name: string
  readonly score: number
}

export interface RoundDeal {
  readonly cards: readonly Card[]
  readonly solution: string | null
}

/** Kartu yang tampil di meja pembuktian; bisa kartu asli atau hasil peleburan. */
export interface ProofCard {
  readonly id: string
  readonly value: Fraction
  readonly expr: string
  readonly precedence: number
  readonly original?: Card
}

export interface ProofResultInfo {
  readonly result: 'correct' | 'wrong'
  readonly delta: number
  readonly reason: CompleteReason
}

export interface ProofState {
  readonly queue: readonly string[]
  readonly index: number
  readonly status: ProofStatus
  readonly initialCards: readonly ProofCard[]
  readonly cards: readonly ProofCard[]
  readonly history: readonly (readonly ProofCard[])[]
  readonly selectedCardId: string | null
  readonly pendingOp: Operator | null
  readonly deadline: number | null
  readonly mergeSeq: number
  readonly error: string | null
  readonly result: ProofResultInfo | null
}

export interface RoundOutcome {
  readonly playerId: string
  readonly pressOrder: number | null
  readonly result: ProofResult
  readonly delta: number
}

export interface RoundResult {
  readonly roundNumber: number
  readonly cards: readonly Card[]
  readonly solution: string | null
  readonly outcomes: readonly RoundOutcome[]
}

export interface GameState {
  readonly phase: Phase
  readonly players: readonly Player[]
  /**
   * Ronde yang belum selesai. Saat mikir/pembuktian, ronde berjalan ada di indeks 0
   * diikuti ronde berikutnya. Ronde yang sudah selesai langsung dibuang (tidak ikut
   * tersimpan); saat fase hasil, ronde terakhir hanya ada di `lastResult`.
   */
  readonly remainingRounds: readonly RoundDeal[]
  readonly roundIndex: number
  readonly pressOrder: readonly string[]
  readonly proof: ProofState | null
  readonly outcomes: readonly RoundOutcome[]
  readonly lastResult: RoundResult | null
}
