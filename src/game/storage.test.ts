import { describe, expect, it } from 'vitest'
import { dealRounds } from '../logic/deck'
import { solveCards } from '../logic/solver'
import { PROOF_TIME_MS } from './proof'
import { createInitialState, gameReducer } from './reducer'
import {
  LEGACY_STORAGE_KEY,
  STORAGE_KEY,
  STORAGE_VERSION,
  loadGame,
  saveGame,
} from './storage'
import type { GameState, RoundDeal } from './types'

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>()

  get length(): number {
    return this.values.size
  }

  clear(): void {
    this.values.clear()
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }

  setItem(key: string, value: string): void {
    this.values.set(key, value)
  }
}

function seededRandom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return state / 0x100000000
  }
}

function makeRounds(): RoundDeal[] {
  return dealRounds(seededRandom(99)).map((cards) => ({
    cards,
    solution: solveCards(cards),
  }))
}

function startWith(rounds: RoundDeal[], names: readonly string[] = ['Ani', 'Budi', 'Citra']): GameState {
  return gameReducer(createInitialState(), {
    type: 'START_GAME',
    names: [...names],
    rounds,
  })
}

function playingState(): GameState {
  let state = startWith(makeRounds())
  state = gameReducer(state, { type: 'PRESS_PLAYER', playerId: 'p1' })
  state = gameReducer(state, { type: 'PRESS_PLAYER', playerId: 'p3' })
  state = gameReducer(state, { type: 'FINISH_THINKING' })
  state = gameReducer(state, { type: 'START_PROOF', now: 1_000 })
  return state
}

/** Bentuk state lama (v1): seluruh 13 ronde disimpan di `rounds`. */
function legacyStateFrom(state: GameState, fullRounds: readonly RoundDeal[]): Record<string, unknown> {
  const { remainingRounds: _remaining, ...rest } = state
  return { ...rest, rounds: fullRounds }
}

describe('penyimpanan localStorage', () => {
  it('menyimpan dan memulihkan permainan yang sedang berjalan, termasuk timer', () => {
    const storage = new MemoryStorage()
    const state = playingState()
    saveGame(state, storage)

    expect(storage.getItem(STORAGE_KEY)).not.toBeNull()
    const loaded = loadGame(storage)
    expect(loaded).toEqual(state)
    expect(loaded?.proof?.deadline).toBe(1_000 + PROOF_TIME_MS)
    expect(loaded?.phase).toBe('proof')
  })

  it('menghapus simpanan saat kembali ke tahap setup', () => {
    const storage = new MemoryStorage()
    saveGame(playingState(), storage)
    storage.setItem(LEGACY_STORAGE_KEY, '{}')
    saveGame(createInitialState(), storage)
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
    expect(storage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    expect(loadGame(storage)).toBeNull()
  })

  it('mengabaikan data rusak, versi salah, atau state tidak valid', () => {
    const storage = new MemoryStorage()

    storage.setItem(STORAGE_KEY, '{bukan json')
    expect(loadGame(storage)).toBeNull()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()

    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION + 1, state: playingState() }))
    expect(loadGame(storage)).toBeNull()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()

    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state: { phase: 'thinking' } }))
    expect(loadGame(storage)).toBeNull()

    const broken = { ...playingState(), remainingRounds: [] }
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state: broken }))
    expect(loadGame(storage)).toBeNull()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('menolak simpanan dengan kartu duplikat atau kartu ronde selesai yang masih tersisa', () => {
    const storage = new MemoryStorage()
    const state = playingState()
    const first = state.remainingRounds[0]
    const second = state.remainingRounds[1]
    if (first === undefined || second === undefined) throw new Error('ronde tidak lengkap')

    const duplicated = {
      ...state,
      remainingRounds: [
        { ...first, cards: [second.cards[0], ...first.cards.slice(1)] },
        ...state.remainingRounds.slice(1),
      ],
    }
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state: duplicated }))
    expect(loadGame(storage)).toBeNull()

    let resultState = startWith(makeRounds())
    resultState = gameReducer(resultState, { type: 'SURRENDER_ALL' })
    const nextDeal = resultState.remainingRounds[0]
    if (nextDeal === undefined || resultState.lastResult === null) throw new Error('hasil tidak ada')
    const overlapping = {
      ...resultState,
      remainingRounds: [
        { ...nextDeal, cards: [resultState.lastResult.cards[0], ...nextDeal.cards.slice(1)] },
        ...resultState.remainingRounds.slice(1),
      ],
    }
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: STORAGE_VERSION, state: overlapping }))
    expect(loadGame(storage)).toBeNull()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('tidak menyimpan lagi kartu ronde yang sudah selesai setelah menekan Lanjut', () => {
    const storage = new MemoryStorage()
    const rounds = makeRounds()
    const round1Ids = rounds[0]?.cards.map((card) => card.id) ?? []
    const round2Ids = rounds[1]?.cards.map((card) => card.id) ?? []

    let state = startWith(rounds)
    state = gameReducer(state, { type: 'SURRENDER_ALL' })
    expect(state.phase).toBe('result')
    // Saat layar hasil, kartu ronde terakhir masih tampil lewat lastResult (untuk ditampilkan).
    saveGame(state, storage)
    expect(state.remainingRounds).toHaveLength(12)
    const resultRaw = storage.getItem(STORAGE_KEY) ?? ''
    expect(resultRaw).toContain(`"id":"${round1Ids[0] ?? ''}"`)

    state = gameReducer(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('thinking')
    expect(state.lastResult).toBeNull()
    saveGame(state, storage)

    const raw = storage.getItem(STORAGE_KEY) ?? ''
    const parsed = JSON.parse(raw) as { version: number; state: GameState }
    expect(parsed.version).toBe(STORAGE_VERSION)
    expect(parsed.state.remainingRounds).toHaveLength(12)
    expect(parsed.state.remainingRounds[0]?.cards.map((card) => card.id)).toEqual(round2Ids)

    // Kartu ronde 1 sudah tidak ada lagi di data tersimpan.
    for (const id of round1Ids) {
      expect(raw).not.toContain(`"id":"${id}"`)
    }

    const storedIds = parsed.state.remainingRounds.flatMap((deal) =>
      deal.cards.map((card) => card.id),
    )
    expect(storedIds).toHaveLength(48)
    expect(new Set(storedIds).size).toBe(48)
    for (const id of round1Ids) expect(storedIds).not.toContain(id)

    expect(loadGame(storage)).toEqual(state)
  })

  it('migrasi simpanan lama v1: ronde yang sudah lewat dibuang, ronde berjalan & sisa tetap ada', () => {
    const storage = new MemoryStorage()
    const rounds = makeRounds()

    let current = startWith(rounds)
    current = gameReducer(current, { type: 'SURRENDER_ALL' })
    current = gameReducer(current, { type: 'NEXT_ROUND' })
    expect(current.phase).toBe('thinking')
    expect(current.roundIndex).toBe(1)

    storage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ version: 1, state: legacyStateFrom(current, rounds) }),
    )

    const loaded = loadGame(storage)
    expect(loaded).toEqual(current)
    expect(loaded?.remainingRounds).toHaveLength(12)
    expect(loaded?.remainingRounds[0]?.cards).toEqual(rounds[1]?.cards)
    expect(storage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) ?? '{}') as { version: number; state: GameState }
    expect(saved.version).toBe(STORAGE_VERSION)
    expect(saved.state.remainingRounds).toHaveLength(12)
    const round1Ids = rounds[0]?.cards.map((card) => card.id) ?? []
    for (const id of round1Ids) {
      expect(storage.getItem(STORAGE_KEY)).not.toContain(`"id":"${id}"`)
    }
  })

  it('migrasi simpanan lama v1 pada layar hasil mempertahankan lastResult tanpa menduplikasi kartu', () => {
    const storage = new MemoryStorage()
    const rounds = makeRounds()
    const current = gameReducer(startWith(rounds), { type: 'SURRENDER_ALL' })

    storage.setItem(
      LEGACY_STORAGE_KEY,
      JSON.stringify({ version: 1, state: legacyStateFrom(current, rounds) }),
    )

    const loaded = loadGame(storage)
    expect(loaded).toEqual(current)
    expect(loaded?.phase).toBe('result')
    expect(loaded?.lastResult?.roundNumber).toBe(1)
    expect(loaded?.remainingRounds).toHaveLength(12)
    expect(loaded?.remainingRounds[0]?.cards).toEqual(rounds[1]?.cards)
  })

  it('menolak dan menghapus simpanan lama v1 yang rusak', () => {
    const storage = new MemoryStorage()
    storage.setItem(LEGACY_STORAGE_KEY, JSON.stringify({ version: 1, state: { phase: 'thinking' } }))
    expect(loadGame(storage)).toBeNull()
    expect(storage.getItem(LEGACY_STORAGE_KEY)).toBeNull()
    expect(storage.getItem(STORAGE_KEY)).toBeNull()
  })

  it('aman saat localStorage tidak tersedia', () => {
    const state = playingState()
    expect(() => saveGame(state, null)).not.toThrow()
    expect(loadGame(null)).toBeNull()
  })
})
