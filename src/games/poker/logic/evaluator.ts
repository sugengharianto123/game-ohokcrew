import type { Card } from '../../../logic/deck'

export const HAND_CATEGORY_NAMES: readonly string[] = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
]

export interface HandScore {
  /** 0 (High Card) sampai 9 (Royal Flush). */
  readonly category: number
  readonly tiebreak: readonly number[]
  readonly label: string
  readonly bestFive: readonly Card[]
}

/** Nilai rank khusus poker: As = 14, J/Q/K = 11/12/13. */
export function pokerRankValue(rank: number): number {
  return rank === 1 ? 14 : rank
}

function detectStraight(ranksDesc: readonly number[]): number | null {
  if (ranksDesc.length !== 5) return null
  const unique = new Set(ranksDesc)
  if (unique.size !== 5) return null
  let consecutive = true
  for (let i = 0; i < 4; i += 1) {
    if ((ranksDesc[i] as number) - (ranksDesc[i + 1] as number) !== 1) {
      consecutive = false
      break
    }
  }
  if (consecutive) return ranksDesc[0] as number
  // Wheel A-2-3-4-5: As dihitung 1, high card = 5.
  if (
    ranksDesc[0] === 14 &&
    ranksDesc[1] === 5 &&
    ranksDesc[2] === 4 &&
    ranksDesc[3] === 3 &&
    ranksDesc[4] === 2
  ) {
    return 5
  }
  return null
}

function scoreFromCategory(
  category: number,
  tiebreak: readonly number[],
  cards: readonly Card[],
): HandScore {
  return {
    category,
    tiebreak,
    label: HAND_CATEGORY_NAMES[category] ?? 'High Card',
    bestFive: cards,
  }
}

export function evaluate5Cards(cards: readonly Card[]): HandScore {
  if (cards.length !== 5) {
    throw new Error('evaluate5Cards membutuhkan tepat 5 kartu.')
  }
  const sorted = cards.slice()
  const ranksDesc = sorted
    .map((card) => pokerRankValue(card.rank))
    .sort((a, b) => b - a)
  const suit = sorted[0]?.suit
  const isFlush = sorted.every((card) => card.suit === suit)
  const straightHigh = detectStraight(ranksDesc)

  if (isFlush && straightHigh !== null) {
    if (straightHigh === 14) {
      return scoreFromCategory(9, [14], sorted)
    }
    return scoreFromCategory(8, [straightHigh], sorted)
  }

  const counts = new Map<number, number>()
  for (const rank of ranksDesc) {
    counts.set(rank, (counts.get(rank) ?? 0) + 1)
  }
  const groups = [...counts.entries()]
    .map(([rank, count]) => ({ rank, count }))
    .sort((a, b) => (b.count !== a.count ? b.count - a.count : b.rank - a.rank))

  const quads = groups.find((group) => group.count === 4)
  if (quads !== undefined) {
    const kicker = groups.find((group) => group.count === 1)?.rank ?? 0
    return scoreFromCategory(7, [quads.rank, kicker], sorted)
  }

  const trips = groups.find((group) => group.count === 3)
  const pair = groups.find((group) => group.count === 2)
  if (trips !== undefined && pair !== undefined) {
    return scoreFromCategory(6, [trips.rank, pair.rank], sorted)
  }

  if (isFlush) {
    return scoreFromCategory(5, ranksDesc, sorted)
  }

  if (straightHigh !== null) {
    return scoreFromCategory(4, [straightHigh], sorted)
  }

  if (trips !== undefined) {
    const kickers = groups
      .filter((group) => group.count === 1)
      .map((group) => group.rank)
      .sort((a, b) => b - a)
    return scoreFromCategory(3, [trips.rank, ...kickers], sorted)
  }

  const pairs = groups
    .filter((group) => group.count === 2)
    .map((group) => group.rank)
    .sort((a, b) => b - a)
  if (pairs.length >= 2) {
    const kicker = groups.find((group) => group.count === 1)?.rank ?? 0
    return scoreFromCategory(2, [pairs[0] as number, pairs[1] as number, kicker], sorted)
  }
  if (pairs.length === 1) {
    const kickers = groups
      .filter((group) => group.count === 1)
      .map((group) => group.rank)
      .sort((a, b) => b - a)
    return scoreFromCategory(1, [pairs[0] as number, ...kickers], sorted)
  }

  return scoreFromCategory(0, ranksDesc, sorted)
}

export function compareHandScores(a: HandScore, b: HandScore): number {
  if (a.category !== b.category) return a.category > b.category ? 1 : -1
  const length = Math.max(a.tiebreak.length, b.tiebreak.length)
  for (let i = 0; i < length; i += 1) {
    const av = a.tiebreak[i] ?? 0
    const bv = b.tiebreak[i] ?? 0
    if (av !== bv) return av > bv ? 1 : -1
  }
  return 0
}

function choose5(cards: readonly Card[], start: number, chosen: Card[], out: Card[][]): void {
  if (chosen.length === 5) {
    out.push(chosen.slice())
    return
  }
  const needed = 5 - chosen.length
  for (let i = start; i <= cards.length - needed; i += 1) {
    chosen.push(cards[i] as Card)
    choose5(cards, i + 1, chosen, out)
    chosen.pop()
  }
}

export function evaluate7Cards(cards: readonly Card[]): HandScore {
  if (cards.length === 5) return evaluate5Cards(cards)
  if (cards.length < 5 || cards.length > 7) {
    throw new Error('Evaluator membutuhkan 5 sampai 7 kartu.')
  }
  const combinations: Card[][] = []
  choose5(cards, 0, [], combinations)
  let best: HandScore | null = null
  for (const combo of combinations) {
    const score = evaluate5Cards(combo)
    if (best === null || compareHandScores(score, best) > 0) {
      best = score
    }
  }
  return best as HandScore
}
