import { describe, expect, it } from 'vitest'
import { CARDS_PER_ROUND, ROUNDS_PER_GAME, cardValue, createDeck, dealRounds, rankLabel, shuffle } from './deck'

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

describe('dek 52 kartu', () => {
  it('berisi 52 kartu unik dengan nilai remi yang benar', () => {
    const deck = createDeck()
    expect(deck).toHaveLength(52)
    expect(new Set(deck.map((card) => card.id)).size).toBe(52)

    expect(cardValue(1)).toBe(11)
    expect(cardValue(10)).toBe(10)
    expect(cardValue(11)).toBe(10)
    expect(cardValue(12)).toBe(10)
    expect(cardValue(13)).toBe(10)

    for (const card of deck) {
      expect(card.value).toBe(cardValue(card.rank))
    }
    expect(rankLabel(1)).toBe('A')
    expect(rankLabel(11)).toBe('J')
    expect(rankLabel(12)).toBe('Q')
    expect(rankLabel(13)).toBe('K')
  })

  it('13 ronde berisi 52 kartu tanpa duplikat', () => {
    const rounds = dealRounds(seededRandom(21))
    expect(rounds).toHaveLength(ROUNDS_PER_GAME)
    expect(rounds.every((round) => round.length === CARDS_PER_ROUND)).toBe(true)

    const flat = rounds.flat()
    expect(flat).toHaveLength(52)
    expect(new Set(flat.map((card) => card.id)).size).toBe(52)
    expect(new Set(flat.map((card) => `${card.suit}-${card.rank}`)).size).toBe(52)
  })

  it('shuffle memakai Fisher-Yates tanpa mengubah array asli', () => {
    const original = [1, 2, 3, 4, 5]
    const shuffled = shuffle(original, seededRandom(7))
    expect(original).toEqual([1, 2, 3, 4, 5])
    expect([...shuffled].sort((a, b) => a - b)).toEqual(original)
    expect(shuffled).not.toEqual(original)
    expect(shuffle(original, () => 0)).toEqual([2, 3, 4, 5, 1])
  })
})
