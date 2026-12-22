export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs'

export interface Card {
  readonly id: string
  readonly suit: Suit
  /** 1 = As, 11 = J, 12 = Q, 13 = K */
  readonly rank: number
  readonly value: number
}

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs']

export const RANKS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
}

export const ROUNDS_PER_GAME = 13
export const CARDS_PER_ROUND = 4

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds'
}

export function cardValue(rank: number): number {
  if (rank === 1) return 11
  if (rank >= 11) return 10
  return rank
}

export function rankLabel(rank: number): string {
  if (rank === 1) return 'A'
  if (rank === 11) return 'J'
  if (rank === 12) return 'Q'
  if (rank === 13) return 'K'
  return String(rank)
}

/** 52 kartu remi tanpa joker, unik berdasarkan id. */
export function createDeck(): Card[] {
  const deck: Card[] = []
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        suit,
        rank,
        value: cardValue(rank),
      })
    }
  }
  return deck
}

/** Fisher-Yates dengan sumber acak yang bisa diganti untuk test. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const result = items.slice()
  for (let i = result.length - 1; i > 0; i -= 1) {
    const raw = Math.floor(random() * (i + 1))
    const j = Math.min(i, Math.max(0, raw))
    const temp = result[i] as T
    result[i] = result[j] as T
    result[j] = temp
  }
  return result
}

/** Kocok 52 kartu lalu bagi menjadi 13 ronde berisi 4 kartu. */
export function dealRounds(random: () => number = Math.random): Card[][] {
  const shuffled = shuffle(createDeck(), random)
  const rounds: Card[][] = []
  for (let round = 0; round < ROUNDS_PER_GAME; round += 1) {
    const start = round * CARDS_PER_ROUND
    rounds.push(shuffled.slice(start, start + CARDS_PER_ROUND))
  }
  return rounds
}
