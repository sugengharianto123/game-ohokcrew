import { CARDS_PER_ROUND, ROUNDS_PER_GAME, createDeck, shuffle } from './deck'
import type { Card } from './deck'
import { solveCards } from './solver'

/**
 * Pembagian nilai kanonik dari seluruh 52 kartu yang dijamin setiap ronde punya solusi 21.
 * Dipakai sebagai jaring pengaman bila perbaikan acak tidak berhasil.
 */
export const FALLBACK_ROUND_VALUES: readonly (readonly number[])[] = [
  [10, 10, 10, 10],
  [10, 10, 10, 10],
  [10, 10, 10, 10],
  [10, 10, 10, 10],
  [11, 11, 11, 11],
  [2, 2, 2, 7],
  [2, 3, 3, 3],
  [3, 4, 4, 5],
  [4, 4, 5, 5],
  [5, 6, 7, 8],
  [6, 7, 7, 8],
  [6, 8, 9, 9],
  [6, 8, 9, 9],
]

const MAX_ATTEMPTS = 40
const MAX_SWAPS = 300
const SWAP_TRIES = 48
const SIDEWAYS_CHANCE = 0.08

function randomIndex(length: number, random: () => number): number {
  const raw = Math.floor(random() * length)
  return Math.min(length - 1, Math.max(0, raw))
}

function isSolvable(cards: readonly Card[]): boolean {
  return solveCards(cards) !== null
}

/** Susun 13 ronde dari partisi kanonik lalu acak urutan ronde dan kartu di dalamnya. */
function fallbackRounds(random: () => number): Card[][] {
  const remaining = createDeck()
  const groups: Card[][] = []

  for (const values of FALLBACK_ROUND_VALUES) {
    if (values.length !== CARDS_PER_ROUND) {
      throw new Error('Partisi cadangan harus berisi 4 kartu per ronde')
    }
    const group: Card[] = []
    for (const value of values) {
      const index = remaining.findIndex((card) => card.value === value)
      if (index < 0) throw new Error(`Kartu bernilai ${value} tidak tersedia`)
      group.push(remaining.splice(index, 1)[0] as Card)
    }
    groups.push(shuffle(group, random))
  }

  return shuffle(groups, random)
}

/**
 * Bagi 52 kartu menjadi 13 ronde yang semuanya pasti punya solusi 21.
 *
 * Mulai dari kocokan Fisher-Yates biasa, lalu ronde yang belum punya solusi diperbaiki
 * dengan menukar kartu antar ronde sampai semua ronde punya solusi. Jika batas percobaan
 * habis, dipakai partisi kanonik yang sudah teruji, jadi hasilnya selalu 13 ronde solvable
 * dengan 52 kartu unik.
 */
export function dealSolvableRounds(random: () => number = Math.random): Card[][] {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const shuffled = shuffle(createDeck(), random)
    const groups: Card[][] = []
    for (let round = 0; round < ROUNDS_PER_GAME; round += 1) {
      const start = round * CARDS_PER_ROUND
      groups.push(shuffled.slice(start, start + CARDS_PER_ROUND))
    }

    const bad = new Set<number>()
    for (let round = 0; round < groups.length; round += 1) {
      if (!isSolvable(groups[round] as Card[])) bad.add(round)
    }

    let steps = 0
    while (bad.size > 0 && steps < MAX_SWAPS) {
      steps += 1
      const badRounds = [...bad]
      const gi = badRounds[randomIndex(badRounds.length, random)] as number

      for (let tries = 0; tries < SWAP_TRIES; tries += 1) {
        const badOthers = badRounds.filter((round) => round !== gi)
        let gj: number
        if (badOthers.length > 0 && random() < 0.5) {
          gj = badOthers[randomIndex(badOthers.length, random)] as number
        } else {
          gj = randomIndex(groups.length, random)
          if (gj === gi) gj = (gi + 1 + randomIndex(groups.length - 1, random)) % groups.length
        }

        const groupA = groups[gi] as Card[]
        const groupB = groups[gj] as Card[]
        const indexA = randomIndex(groupA.length, random)
        const indexB = randomIndex(groupB.length, random)
        const cardA = groupA[indexA] as Card
        const cardB = groupB[indexB] as Card
        // Menukar kartu bernilai sama tidak mengubah solvabilitas.
        if (cardA.value === cardB.value) continue

        const nextA = groupA.slice()
        const nextB = groupB.slice()
        nextA[indexA] = cardB
        nextB[indexB] = cardA

        const okA = isSolvable(nextA)
        const okB = isSolvable(nextB)
        const before = (bad.has(gi) ? 1 : 0) + (bad.has(gj) ? 1 : 0)
        const after = (okA ? 0 : 1) + (okB ? 0 : 1)
        const sideways = after === before && random() < SIDEWAYS_CHANCE
        if (after > before || (after === before && !sideways)) continue

        groups[gi] = nextA
        groups[gj] = nextB
        if (okA) bad.delete(gi)
        else bad.add(gi)
        if (okB) bad.delete(gj)
        else bad.add(gj)
        break
      }
    }

    if (bad.size === 0) return groups
  }

  return fallbackRounds(random)
}
