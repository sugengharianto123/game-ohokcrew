export type ProofResult = 'correct' | 'wrong' | 'skipped'

/**
 * Poin ronde seorang pemain.
 * - Benar: jumlah pemain - urutan menekan (1-based).
 * - Salah: -1.
 * - Tidak menekan / menyerah bersama: 0.
 */
export function roundDelta(playerCount: number, pressOrder: number | null, result: ProofResult): number {
  if (result === 'correct') {
    if (pressOrder === null || pressOrder < 1 || pressOrder >= playerCount) {
      throw new RangeError('Urutan menekan tidak valid untuk pemain yang benar')
    }
    return playerCount - pressOrder
  }
  if (result === 'wrong') return -1
  return 0
}

export interface Ranked<T> {
  readonly player: T
  readonly rank: number
}

/**
 * Urutkan pemain dari poin tertinggi. Poin sama mendapat peringkat sama
 * (competition ranking: 1, 2, 2, 4).
 */
export function rankPlayers<T extends { score: number }>(players: readonly T[]): Ranked<T>[] {
  const sorted = players
    .map((player, index) => ({ player, index }))
    .sort((a, b) => b.player.score - a.player.score || a.index - b.index)

  let previousScore: number | null = null
  let previousRank = 0

  return sorted.map(({ player }, index) => {
    const rank = previousScore !== null && player.score === previousScore ? previousRank : index + 1
    previousScore = player.score
    previousRank = rank
    return { player, rank }
  })
}
