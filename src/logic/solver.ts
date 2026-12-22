import type { Card } from './deck'
import type { Fraction } from './fraction'
import { divide, equalsInteger, fraction, multiply, subtract, add } from './fraction'

export type Operator = '+' | '-' | '*' | '/'

export const OPERATORS: readonly Operator[] = ['+', '-', '*', '/']

export const OPERATOR_SYMBOL: Record<Operator, string> = {
  '+': '+',
  '-': '−',
  '*': '×',
  '/': '÷',
}

export const OPERATOR_PRECEDENCE: Record<Operator, number> = {
  '+': 1,
  '-': 1,
  '*': 2,
  '/': 2,
}

export const LEAF_PRECEDENCE = 3

export const TARGET = 21

export interface ProofNode {
  readonly value: Fraction
  readonly expr: string
  readonly precedence: number
}

/** Terapkan operator secara eksak. Mengembalikan null untuk pembagian dengan nol. */
export function applyOperator(a: Fraction, b: Fraction, op: Operator): Fraction | null {
  switch (op) {
    case '+':
      return add(a, b)
    case '-':
      return subtract(a, b)
    case '*':
      return multiply(a, b)
    case '/':
      return divide(a, b)
  }
}

function needsParens(child: ProofNode, parentPrecedence: number, isRight: boolean, op: Operator): boolean {
  if (child.precedence < parentPrecedence) return true
  if (isRight && child.precedence === parentPrecedence && (op === '-' || op === '/')) {
    return true
  }
  return false
}

/** Gabungkan dua node pembuktian menjadi satu node baru dengan ekspresi yang rapi. */
export function combineProofNodes(left: ProofNode, right: ProofNode, op: Operator): ProofNode | null {
  const value = applyOperator(left.value, right.value, op)
  if (value === null) return null
  const precedence = OPERATOR_PRECEDENCE[op]
  const leftText = needsParens(left, precedence, false, op) ? `(${left.expr})` : left.expr
  const rightText = needsParens(right, precedence, true, op) ? `(${right.expr})` : right.expr
  return {
    value,
    expr: `${leftText} ${OPERATOR_SYMBOL[op]} ${rightText}`,
    precedence,
  }
}

export function createProofNode(value: Fraction, expr: string, precedence = LEAF_PRECEDENCE): ProofNode {
  return { value, expr, precedence }
}

function search(nodes: readonly ProofNode[]): ProofNode | null {
  if (nodes.length === 1) {
    const only = nodes[0] as ProofNode
    return equalsInteger(only.value, TARGET) ? only : null
  }

  for (let i = 0; i < nodes.length; i += 1) {
    for (let j = 0; j < nodes.length; j += 1) {
      if (i === j) continue
      const left = nodes[i] as ProofNode
      const right = nodes[j] as ProofNode
      for (const op of OPERATORS) {
        const merged = combineProofNodes(left, right, op)
        if (merged === null) continue
        const next: ProofNode[] = []
        for (let k = 0; k < nodes.length; k += 1) {
          if (k !== i && k !== j) next.push(nodes[k] as ProofNode)
        }
        next.push(merged)
        const found = search(next)
        if (found !== null) return found
      }
    }
  }
  return null
}

/**
 * Cari satu ekspresi yang memakai semua nilai kartu sekali dan menghasilkan 21.
 * Rekursif, mencoba semua pasangan & operator dengan pecahan bilangan bulat.
 */
export function solve(values: readonly number[]): string | null {
  if (values.length === 0) return null
  const nodes: ProofNode[] = values.map((value) => createProofNode(fraction(value), String(value)))
  const found = search(nodes)
  return found === null ? null : found.expr
}

export function solveCards(cards: readonly Card[]): string | null {
  return solve(cards.map((card) => card.value))
}
