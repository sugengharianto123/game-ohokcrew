import { describe, expect, it } from 'vitest'
import { createDeck } from './deck'
import type { Card } from './deck'
import { FALLBACK_ROUND_VALUES, dealSolvableRounds } from './solvableDeals'
import { solve, solveCards } from './solver'

/** PRNG deterministik (mulberry32) untuk test. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function deckValueCounts(): Map<number, number> {
  const counts = new Map<number, number>()
  for (const card of createDeck()) counts.set(card.value, (counts.get(card.value) ?? 0) + 1)
  return counts
}

function valueCounts(cards: readonly Card[]): Map<number, number> {
  const counts = new Map<number, number>()
  for (const card of cards) counts.set(card.value, (counts.get(card.value) ?? 0) + 1)
  return counts
}

describe('partisi cadangan', () => {
  it('berisi 13 ronde, 52 kartu sesuai dek, dan semuanya punya solusi 21', () => {
    expect(FALLBACK_ROUND_VALUES).toHaveLength(13)
    const flat = FALLBACK_ROUND_VALUES.flat()
    expect(flat).toHaveLength(52)
    for (const values of FALLBACK_ROUND_VALUES) {
      expect(values).toHaveLength(4)
      expect(solve(values)).not.toBeNull()
    }

    const counts = new Map<number, number>()
    for (const value of flat) counts.set(value, (counts.get(value) ?? 0) + 1)
    expect(counts).toEqual(deckValueCounts())
  })
})

describe('dealSolvableRounds', () => {
  it('selalu menghasilkan 13 ronde berisi 4 kartu unik yang mencakup seluruh 52 kartu', () => {
    const deckIds = createDeck()
      .map((card) => card.id)
      .sort()

    for (let seed = 1; seed <= 30; seed += 1) {
      const rounds = dealSolvableRounds(seededRandom(seed))
      expect(rounds).toHaveLength(13)
      const cards = rounds.flat()
      expect(cards).toHaveLength(52)
      expect(
        cards
          .map((card) => card.id)
          .sort(),
      ).toEqual(deckIds)
      for (const round of rounds) expect(round).toHaveLength(4)
    }
  })

  it('setiap ronde dari banyak seed acak selalu punya solusi 21', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const rounds = dealSolvableRounds(seededRandom(seed * 7919))
      for (const cards of rounds) {
        const solution = solveCards(cards)
        expect(solution, `seed ${seed}: ${cards.map((card) => card.value).join(',')}`).not.toBeNull()
      }
    }
  })

  it('memakai seluruh nilai kartu remi dengan benar (As 11, J/Q/K 10)', () => {
    const rounds = dealSolvableRounds(seededRandom(42))
    const counts = valueCounts(rounds.flat())
    expect(counts).toEqual(deckValueCounts())
    expect(counts.get(11)).toBe(4)
    expect(counts.get(10)).toBe(16)
  })

  it('acak: seed berbeda menghasilkan susunan berbeda', () => {
    const first = dealSolvableRounds(seededRandom(1))
      .flat()
      .map((card) => card.id)
      .join('|')
    const second = dealSolvableRounds(seededRandom(2))
      .flat()
      .map((card) => card.id)
      .join('|')
    expect(first).not.toBe(second)
  })
})
