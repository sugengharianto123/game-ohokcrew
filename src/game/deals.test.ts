import { describe, expect, it } from 'vitest'
import { createDeck } from '../logic/deck'
import { solveCards } from '../logic/solver'
import { createRoundDeals } from './deals'
import { createInitialState, gameReducer } from './reducer'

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

describe('createRoundDeals', () => {
  it('membuat 13 ronde yang semuanya punya solusi 21 dengan 52 kartu unik', () => {
    const deckIds = createDeck()
      .map((card) => card.id)
      .sort()

    for (let seed = 1; seed <= 10; seed += 1) {
      const rounds = createRoundDeals(seededRandom(seed))
      expect(rounds).toHaveLength(13)

      const ids: string[] = []
      for (const deal of rounds) {
        expect(deal.cards).toHaveLength(4)
        expect(deal.solution).not.toBeNull()
        expect(deal.solution).toBe(solveCards(deal.cards))
        for (const card of deal.cards) ids.push(card.id)
      }
      expect(ids).toHaveLength(52)
      expect(ids.slice().sort()).toEqual(deckIds)
    }
  })

  it('bisa dipakai START_GAME dan PLAY_AGAIN dengan ronde yang selalu solvable', () => {
    const rounds = createRoundDeals(seededRandom(7))
    let state = gameReducer(createInitialState(), {
      type: 'START_GAME',
      names: ['Ani', 'Budi'],
      rounds,
    })
    expect(state.phase).toBe('thinking')
    expect(state.remainingRounds).toHaveLength(13)

    for (let round = 1; round <= 13; round += 1) {
      state = gameReducer(state, { type: 'SURRENDER_ALL' })
      expect(state.phase).toBe('result')
      expect(state.lastResult?.solution).not.toBeNull()
      state = gameReducer(state, { type: 'NEXT_ROUND' })
    }
    expect(state.phase).toBe('standings')

    const again = createRoundDeals(seededRandom(99))
    state = gameReducer(state, { type: 'PLAY_AGAIN', rounds: again })
    expect(state.phase).toBe('thinking')
    expect(state.roundIndex).toBe(0)
    expect(state.players.every((player) => player.score === 0)).toBe(true)
    expect(state.remainingRounds).toHaveLength(13)
    expect(state.remainingRounds.every((deal) => deal.solution !== null)).toBe(true)
  })
})
