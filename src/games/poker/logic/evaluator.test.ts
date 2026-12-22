import { describe, expect, it } from 'vitest'
import type { Card, Suit } from '../../../logic/deck'
import {
  compareHandScores,
  evaluate5Cards,
  evaluate7Cards,
  pokerRankValue,
} from './evaluator'

function card(rank: number, suit: Suit): Card {
  return { id: `${suit}-${rank}`, suit, rank, value: 0 }
}

function hand(specs: readonly (readonly [number, Suit])[]): Card[] {
  return specs.map(([rank, suit]) => card(rank, suit))
}

describe('poker evaluator', () => {
  it('pokerRankValue: As = 14, J/Q/K = 11/12/13', () => {
    expect(pokerRankValue(1)).toBe(14)
    expect(pokerRankValue(11)).toBe(11)
    expect(pokerRankValue(12)).toBe(12)
    expect(pokerRankValue(13)).toBe(13)
  })

  it('mengenali semua 10 ranking tangan', () => {
    const royal = evaluate5Cards(hand([[1, 'spades'], [13, 'spades'], [12, 'spades'], [11, 'spades'], [10, 'spades']]))
    expect(royal.category).toBe(9)
    expect(royal.label).toBe('Royal Flush')

    const straightFlush = evaluate5Cards(hand([[9, 'hearts'], [8, 'hearts'], [7, 'hearts'], [6, 'hearts'], [5, 'hearts']]))
    expect(straightFlush.category).toBe(8)
    expect(straightFlush.tiebreak).toEqual([9])

    const quads = evaluate5Cards(hand([[7, 'spades'], [7, 'hearts'], [7, 'diamonds'], [7, 'clubs'], [13, 'spades']]))
    expect(quads.category).toBe(7)
    expect(quads.tiebreak).toEqual([7, 13])

    const fullHouse = evaluate5Cards(hand([[7, 'spades'], [7, 'hearts'], [7, 'diamonds'], [4, 'clubs'], [4, 'spades']]))
    expect(fullHouse.category).toBe(6)
    expect(fullHouse.tiebreak).toEqual([7, 4])

    const flush = evaluate5Cards(hand([[1, 'clubs'], [12, 'clubs'], [9, 'clubs'], [6, 'clubs'], [3, 'clubs']]))
    expect(flush.category).toBe(5)
    expect(flush.tiebreak).toEqual([14, 12, 9, 6, 3])

    const straight = evaluate5Cards(hand([[9, 'spades'], [8, 'hearts'], [7, 'diamonds'], [6, 'clubs'], [5, 'spades']]))
    expect(straight.category).toBe(4)
    expect(straight.tiebreak).toEqual([9])

    const trips = evaluate5Cards(hand([[7, 'spades'], [7, 'hearts'], [7, 'diamonds'], [13, 'clubs'], [4, 'spades']]))
    expect(trips.category).toBe(3)
    expect(trips.tiebreak).toEqual([7, 13, 4])

    const twoPair = evaluate5Cards(hand([[13, 'spades'], [13, 'hearts'], [5, 'diamonds'], [5, 'clubs'], [1, 'spades']]))
    expect(twoPair.category).toBe(2)
    expect(twoPair.tiebreak).toEqual([13, 5, 14])

    const onePair = evaluate5Cards(hand([[9, 'spades'], [9, 'hearts'], [13, 'diamonds'], [6, 'clubs'], [2, 'spades']]))
    expect(onePair.category).toBe(1)
    expect(onePair.tiebreak).toEqual([9, 13, 6, 2])

    const highCard = evaluate5Cards(hand([[1, 'spades'], [12, 'hearts'], [9, 'diamonds'], [6, 'clubs'], [3, 'spades']]))
    expect(highCard.category).toBe(0)
    expect(highCard.tiebreak).toEqual([14, 12, 9, 6, 3])
  })

  it('mengenali Wheel A-2-3-4-5 sebagai straight high 5 (dan straight flush wheel)', () => {
    const wheel = evaluate5Cards(hand([[1, 'spades'], [2, 'hearts'], [3, 'diamonds'], [4, 'clubs'], [5, 'spades']]))
    expect(wheel.category).toBe(4)
    expect(wheel.tiebreak).toEqual([5])

    const wheelFlush = evaluate5Cards(hand([[1, 'spades'], [2, 'spades'], [3, 'spades'], [4, 'spades'], [5, 'spades']]))
    expect(wheelFlush.category).toBe(8)
    expect(wheelFlush.tiebreak).toEqual([5])
    expect(compareHandScores(wheelFlush, wheel)).toBeGreaterThan(0)
  })

  it('tidak salah menganggap A-2-3-4-6 sebagai straight', () => {
    const notStraight = evaluate5Cards(hand([[1, 'spades'], [2, 'hearts'], [3, 'diamonds'], [4, 'clubs'], [6, 'spades']]))
    expect(notStraight.category).toBe(0)
  })

  it('membandingkan kicker dengan benar dan mendeteksi seri', () => {
    const pairAcesKickerK = evaluate5Cards(hand([[1, 'spades'], [1, 'hearts'], [13, 'diamonds'], [6, 'clubs'], [2, 'spades']]))
    const pairAcesKickerQ = evaluate5Cards(hand([[1, 'diamonds'], [1, 'clubs'], [12, 'diamonds'], [6, 'hearts'], [2, 'clubs']]))
    expect(compareHandScores(pairAcesKickerK, pairAcesKickerQ)).toBe(1)
    expect(compareHandScores(pairAcesKickerQ, pairAcesKickerK)).toBe(-1)
    expect(compareHandScores(pairAcesKickerK, pairAcesKickerK)).toBe(0)

    const boardTieA = evaluate5Cards(hand([[13, 'spades'], [13, 'hearts'], [9, 'diamonds'], [9, 'clubs'], [1, 'spades']]))
    const boardTieB = evaluate5Cards(hand([[13, 'diamonds'], [13, 'clubs'], [9, 'hearts'], [9, 'spades'], [1, 'hearts']]))
    expect(compareHandScores(boardTieA, boardTieB)).toBe(0)
  })

  it('evaluate7Cards memilih kombinasi 5 terbaik dari 21 kombinasi', () => {
    const seven = hand([
      [1, 'spades'],
      [13, 'spades'],
      [12, 'spades'],
      [11, 'spades'],
      [10, 'spades'],
      [2, 'hearts'],
      [7, 'clubs'],
    ])
    const score = evaluate7Cards(seven)
    expect(score.category).toBe(9)
    expect(score.label).toBe('Royal Flush')
    expect(score.bestFive).toHaveLength(5)

    const fullHouseSeven = hand([
      [8, 'spades'],
      [8, 'hearts'],
      [8, 'diamonds'],
      [1, 'clubs'],
      [1, 'spades'],
      [13, 'hearts'],
      [2, 'clubs'],
    ])
    expect(evaluate7Cards(fullHouseSeven).category).toBe(6)
    expect(evaluate7Cards(fullHouseSeven).tiebreak).toEqual([8, 14])
  })
})
