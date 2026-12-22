import { dealSolvableRounds } from '../logic/solvableDeals'
import { solveCards } from '../logic/solver'
import type { RoundDeal } from './types'

/**
 * Kocok 52 kartu, bagi 13 ronde yang semuanya dijamin punya solusi 21,
 * lalu simpan satu contoh solusi untuk tiap ronde.
 */
export function createRoundDeals(random: () => number = Math.random): RoundDeal[] {
  return dealSolvableRounds(random).map((cards) => ({
    cards,
    solution: solveCards(cards),
  }))
}
