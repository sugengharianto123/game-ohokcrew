import type { Card } from '../logic/deck'
import { fraction } from '../logic/fraction'
import { combineProofNodes, createProofNode } from '../logic/solver'
import type { Operator, ProofNode } from '../logic/solver'
import type { ProofCard } from './types'

export const PROOF_TIME_MS = 30_000

/** Ubah kartu remi menjadi kartu pembuktian dengan nilai pecahan bilangan bulat. */
export function cardToProofCard(card: Card): ProofCard {
  const node = createProofNode(fraction(card.value), String(card.value))
  return {
    id: `asli-${card.id}`,
    value: node.value,
    expr: node.expr,
    precedence: node.precedence,
    original: card,
  }
}

export function proofNode(card: ProofCard): ProofNode {
  return {
    value: card.value,
    expr: card.expr,
    precedence: card.precedence,
  }
}

/** Korektor: lebur dua kartu dengan operator. Null berarti pembagian dengan nol. */
export function mergeProofCards(
  left: ProofCard,
  right: ProofCard,
  operator: Operator,
  id: string,
): ProofCard | null {
  const node = combineProofNodes(proofNode(left), proofNode(right), operator)
  if (node === null) return null
  return {
    id,
    value: node.value,
    expr: node.expr,
    precedence: node.precedence,
  }
}
