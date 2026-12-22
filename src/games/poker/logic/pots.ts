import type { HandScore } from './evaluator'
import type { PokerPotPayout, PokerResolvedPot } from '../types'

export interface PotContribution {
  readonly playerId: string
  readonly committed: number
  readonly folded: boolean
}

export interface SidePot {
  readonly amount: number
  readonly eligiblePlayerIds: readonly string[]
}

export interface DistributePotsResult {
  readonly pots: readonly PokerResolvedPot[]
  readonly refunds: readonly PokerPotPayout[]
  readonly payouts: readonly PokerPotPayout[]
  readonly totalPot: number
}

export interface DistributePotsOptions {
  readonly dealerPlayerId: string
  /** Urutan kursi searah jarum jam (indeks 0..n-1). */
  readonly seatOrder: readonly string[]
  /** Skor tangan untuk showdown. Kosongkan/undefined untuk menang karena fold. */
  readonly scores?: ReadonlyMap<string, HandScore> | null
  /** Paksa pemenang (mis. semua lawan fold). */
  readonly forcedWinnerId?: string | null
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index])
}

/**
 * Memecah kontribusi pemain (termasuk dead money dari yang fold) menjadi main pot
 * dan side pots. Pot berurutan dengan daftar eligible identik digabung.
 */
export function buildSidePots(players: readonly PotContribution[]): SidePot[] {
  const levels = [
    ...new Set(players.filter((player) => player.committed > 0).map((player) => player.committed)),
  ].sort((a, b) => a - b)

  const pots: SidePot[] = []
  let previous = 0
  for (const level of levels) {
    const slice = level - previous
    const contributors = players.filter((player) => player.committed >= level)
    const amount = slice * contributors.length
    const eligiblePlayerIds = players
      .filter((player) => !player.folded && player.committed >= level)
      .map((player) => player.playerId)
    if (amount > 0) {
      const last = pots[pots.length - 1]
      if (last !== undefined && sameIds(last.eligiblePlayerIds, eligiblePlayerIds)) {
        pots[pots.length - 1] = {
          amount: last.amount + amount,
          eligiblePlayerIds: last.eligiblePlayerIds,
        }
      } else {
        pots.push({ amount, eligiblePlayerIds })
      }
    }
    previous = level
  }
  return pots
}

function addPayout(list: PokerPotPayout[], playerId: string, amount: number): void {
  if (amount <= 0) return
  const index = list.findIndex((item) => item.playerId === playerId)
  if (index < 0) {
    list.push({ playerId, amount })
  } else {
    const existing = list[index] as PokerPotPayout
    list[index] = { playerId, amount: existing.amount + amount }
  }
}

/**
 * Mengembalikan kelebihan taruhan yang tidak disamai (uncalled bet), lalu membagi
 * setiap pot ke pemenangnya. Odd chip diberikan ke pemenang yang paling dekat
 * searah jarum jam di sebelah kiri Dealer Button.
 */
export function distributePots(
  players: readonly PotContribution[],
  options: DistributePotsOptions,
): DistributePotsResult {
  const working: Array<{ playerId: string; committed: number; folded: boolean }> = players.map(
    (player) => ({ ...player }),
  )
  const refunds: PokerPotPayout[] = []

  const withChips = working.filter((player) => player.committed > 0)
  if (withChips.length > 0) {
    const highest = Math.max(...withChips.map((player) => player.committed))
    const topContributors = withChips.filter((player) => player.committed === highest)
    if (topContributors.length === 1) {
      const top = topContributors[0] as PotContribution
      // Kelebihan taruhan hanya bisa dikembalikan ke pemain yang masih bertahan;
      // chip pemain fold tetap menjadi dead money untuk pot.
      if (!top.folded) {
        const secondHighest = withChips
          .filter((player) => player.playerId !== top.playerId)
          .reduce((max, player) => Math.max(max, player.committed), 0)
        const excess = highest - secondHighest
        if (excess > 0) {
          const mutableTop = working.find((player) => player.playerId === top.playerId)
          if (mutableTop !== undefined) {
            mutableTop.committed -= excess
          }
          refunds.push({ playerId: top.playerId, amount: excess })
        }
      }
    }
  }

  const rawPots = buildSidePots(working)
  const seatCount = options.seatOrder.length
  const dealerSeat = options.seatOrder.indexOf(options.dealerPlayerId)

  const oddChipOrder = (winnerIds: readonly string[]): string[] => {
    if (seatCount === 0 || dealerSeat < 0) return winnerIds.slice()
    return winnerIds.slice().sort((a, b) => {
      const seatA = options.seatOrder.indexOf(a)
      const seatB = options.seatOrder.indexOf(b)
      const distanceA = (seatA - dealerSeat - 1 + seatCount * 2) % seatCount
      const distanceB = (seatB - dealerSeat - 1 + seatCount * 2) % seatCount
      return distanceA - distanceB
    })
  }

  const pots: PokerResolvedPot[] = []
  const payouts: PokerPotPayout[] = []

  let deadTop = 0
  for (let potIndex = 0; potIndex < rawPots.length; potIndex += 1) {
    const pot = rawPots[potIndex] as SidePot
    if (pot.amount <= 0) continue
    const eligible = pot.eligiblePlayerIds
    if (eligible.length === 0) {
      // Sisa dead money di atas kontribusi pemain tersisa digabung ke pot terakhir
      // yang masih diperebutkan (mis. big blind all-in lebih kecil dari small blind).
      deadTop += pot.amount
      continue
    }

    let winnerIds: string[]
    if (eligible.length === 1) {
      winnerIds = [eligible[0] as string]
    } else if (options.forcedWinnerId != null && eligible.includes(options.forcedWinnerId)) {
      winnerIds = [options.forcedWinnerId]
    } else if (options.scores != null) {
      let bestScore: HandScore | null = null
      let tied: string[] = []
      for (const playerId of eligible) {
        const score = options.scores.get(playerId)
        if (score === undefined) continue
        if (bestScore === null) {
          bestScore = score
          tied = [playerId]
        } else {
          const comparison = compareScore(score, bestScore)
          if (comparison > 0) {
            bestScore = score
            tied = [playerId]
          } else if (comparison === 0) {
            tied.push(playerId)
          }
        }
      }
      winnerIds = tied.length > 0 ? tied : eligible.slice()
    } else {
      winnerIds = eligible.slice()
    }

    const orderedWinners = oddChipOrder(winnerIds)
    const share = Math.floor(pot.amount / orderedWinners.length)
    const remainder = pot.amount % orderedWinners.length
    const winnerPayouts: PokerPotPayout[] = []
    orderedWinners.forEach((playerId, index) => {
      const amount = share + (index < remainder ? 1 : 0)
      winnerPayouts.push({ playerId, amount })
    })
    // Jangan mutasi objek pot dari iterasi sebelumnya; gabungkan deadTop ke pot terakhir.
    const resolvedPayouts = winnerPayouts
    pots.push({
      amount: pot.amount,
      eligiblePlayerIds: eligible,
      winnerIds: orderedWinners,
      payouts: resolvedPayouts,
    })
  }

  if (deadTop > 0 && pots.length > 0) {
    const lastIndex = pots.length - 1
    const last = pots[lastIndex] as PokerResolvedPot
    const extraShare = Math.floor(deadTop / last.winnerIds.length)
    const extraRemainder = deadTop % last.winnerIds.length
    const extraPayouts: PokerPotPayout[] = last.winnerIds.map((playerId, index) => ({
      playerId,
      amount: extraShare + (index < extraRemainder ? 1 : 0),
    }))
    const mergedPayouts = last.payouts.map((item) => ({ ...item }))
    for (const extra of extraPayouts) {
      addPayout(mergedPayouts, extra.playerId, extra.amount)
    }
    pots[lastIndex] = {
      ...last,
      amount: last.amount + deadTop,
      payouts: mergedPayouts,
    }
  }

  for (const pot of pots) {
    for (const payout of pot.payouts) {
      addPayout(payouts, payout.playerId, payout.amount)
    }
  }

  for (const refund of refunds) {
    addPayout(payouts, refund.playerId, refund.amount)
  }

  return {
    pots,
    refunds,
    payouts,
    totalPot: pots.reduce((sum, pot) => sum + pot.amount, 0),
  }
}

function compareScore(a: HandScore, b: HandScore): number {
  if (a.category !== b.category) return a.category > b.category ? 1 : -1
  const length = Math.max(a.tiebreak.length, b.tiebreak.length)
  for (let i = 0; i < length; i += 1) {
    const av = a.tiebreak[i] ?? 0
    const bv = b.tiebreak[i] ?? 0
    if (av !== bv) return av > bv ? 1 : -1
  }
  return 0
}
