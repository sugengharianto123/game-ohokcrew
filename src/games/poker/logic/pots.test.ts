import { describe, expect, it } from 'vitest'
import type { HandScore } from './evaluator'
import { buildSidePots, distributePots } from './pots'
import type { PotContribution } from './pots'

function p(
  playerId: string,
  committed: number,
  folded = false,
): PotContribution {
  return { playerId, committed, folded }
}

function score(category: number, tiebreak: number[]): HandScore {
  return { category, tiebreak, label: 'Test', bestFive: [] }
}

describe('pots', () => {
  it('buildSidePots memasukkan dead money dari pemain fold ke pot', () => {
    const pots = buildSidePots([p('a', 100), p('b', 100), p('c', 100, true)])
    expect(pots).toEqual([
      {
        amount: 300,
        eligiblePlayerIds: ['a', 'b'],
      },
    ])
  })

  it('buildSidePots memecah multi-way all-in menjadi main pot + beberapa side pot', () => {
    const pots = buildSidePots([
      p('a', 100),
      p('b', 300),
      p('c', 500),
      p('d', 200, true),
    ])
    expect(pots).toEqual([
      { amount: 400, eligiblePlayerIds: ['a', 'b', 'c'] },
      { amount: 500, eligiblePlayerIds: ['b', 'c'] },
      { amount: 200, eligiblePlayerIds: ['c'] },
    ])
  })

  it('distributePots mengembalikan uncalled bet lalu membagikan pot', () => {
    const result = distributePots([p('a', 100), p('b', 300)], {
      dealerPlayerId: 'a',
      seatOrder: ['a', 'b'],
      forcedWinnerId: 'a',
    })
    expect(result.refunds).toEqual([{ playerId: 'b', amount: 200 }])
    expect(result.totalPot).toBe(200)
    expect(result.pots).toHaveLength(1)
    expect(result.pots[0]?.amount).toBe(200)
    expect(result.payouts).toEqual(
      expect.arrayContaining([
        { playerId: 'a', amount: 200 },
        { playerId: 'b', amount: 200 },
      ]),
    )
  })

  it('menang karena fold: chip pemain fold di atas all-in lawan tetap jadi dead money', () => {
    // SB posted 100 lalu fold; BB all-in hanya 50.
    const result = distributePots([p('sb', 100, true), p('bb', 50)], {
      dealerPlayerId: 'sb',
      seatOrder: ['sb', 'bb'],
      forcedWinnerId: 'bb',
    })
    expect(result.refunds).toEqual([])
    expect(result.totalPot).toBe(150)
    expect(result.payouts).toEqual([{ playerId: 'bb', amount: 150 }])
  })

  it('membagi side pot ke pemenang yang berbeda di tiap pot', () => {
    const scores = new Map<string, HandScore>([
      ['a', score(3, [7])],
      ['b', score(1, [14, 13, 10, 9])],
      ['c', score(0, [14, 13, 12, 11, 9])],
    ])
    const result = distributePots([p('a', 100), p('b', 300), p('c', 300)], {
      dealerPlayerId: 'a',
      seatOrder: ['a', 'b', 'c'],
      scores,
    })
    expect(result.totalPot).toBe(700)
    expect(result.pots).toHaveLength(2)
    expect(result.pots[0]?.amount).toBe(300)
    expect(result.pots[0]?.winnerIds).toEqual(['a'])
    expect(result.pots[1]?.amount).toBe(400)
    expect(result.pots[1]?.winnerIds).toEqual(['b'])
    expect(result.payouts).toEqual([
      { playerId: 'a', amount: 300 },
      { playerId: 'b', amount: 400 },
    ])
  })

  it('odd chip diberikan ke pemenang terdekat searah jarum jam di kiri dealer', () => {
    const tie = score(0, [14, 13, 12, 11, 9])
    const scores = new Map<string, HandScore>([
      ['a', score(0, [10])],
      ['b', tie],
      ['c', tie],
    ])
    const result = distributePots([p('a', 101), p('b', 101), p('c', 101)], {
      dealerPlayerId: 'a',
      seatOrder: ['a', 'b', 'c'],
      scores,
    })
    expect(result.pots[0]?.amount).toBe(303)
    expect(result.pots[0]?.payouts).toEqual([
      { playerId: 'b', amount: 152 },
      { playerId: 'c', amount: 151 },
    ])
  })

  it('odd chip menghormati dealer yang bukan kursi pertama', () => {
    const tie = score(0, [14, 13, 12, 11, 9])
    const scores = new Map<string, HandScore>([
      ['a', tie],
      ['b', tie],
      ['c', score(0, [10])],
      ['d', tie],
    ])
    // Dealer c; kiri dealer = d, lalu a, lalu b.
    const result = distributePots(
      [p('a', 51), p('b', 51), p('d', 51), p('c', 51)],
      {
        dealerPlayerId: 'c',
        seatOrder: ['a', 'b', 'c', 'd'],
        scores,
      },
    )
    expect(result.pots[0]?.amount).toBe(204)
    expect(result.pots[0]?.winnerIds).toEqual(['d', 'a', 'b'])
    expect(result.pots[0]?.payouts).toEqual([
      { playerId: 'd', amount: 68 },
      { playerId: 'a', amount: 68 },
      { playerId: 'b', amount: 68 },
    ])
  })

  it('tiga pemenang seri dengan pot 100: sisa 1 chip ke kiri dealer', () => {
    const tie = score(0, [14, 13, 12, 11, 9])
    const scores = new Map<string, HandScore>([
      ['a', tie],
      ['b', tie],
      ['c', tie],
      ['d', score(0, [10])],
    ])
    const result = distributePots(
      [p('a', 25), p('b', 25), p('c', 25), p('d', 25)],
      {
        dealerPlayerId: 'a',
        seatOrder: ['a', 'b', 'c', 'd'],
        scores,
      },
    )
    expect(result.pots[0]?.amount).toBe(100)
    expect(result.pots[0]?.payouts).toEqual([
      { playerId: 'b', amount: 34 },
      { playerId: 'c', amount: 33 },
      { playerId: 'a', amount: 33 },
    ])
  })
})
