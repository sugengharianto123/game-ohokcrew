import { describe, expect, it } from 'vitest'
import { SUITS } from '../logic/deck'
import type { Card } from '../logic/deck'
import { solveCards } from '../logic/solver'
import { PROOF_TIME_MS } from './proof'
import { createInitialState, gameReducer } from './reducer'
import type { GameAction } from './reducer'
import type { GameState, RoundDeal } from './types'

const NAMES_4 = ['Ani', 'Budi', 'Citra', 'Dewi']

function testCard(value: number, copy: number): Card {
  const suit = SUITS[copy % SUITS.length] ?? 'spades'
  const rank = value === 11 ? 1 : value
  return {
    id: `uji-${value}-${copy}`,
    suit,
    rank,
    value,
  }
}

/** 13 ronde; ronde yang tidak disebut memakai [2,3,4,5]. */
function roundsFrom(sets: readonly (readonly number[])[] = []): RoundDeal[] {
  const rounds: RoundDeal[] = []
  for (let round = 0; round < 13; round += 1) {
    const values = sets[round] ?? [2, 3, 4, 5]
    const cards = values.map((value, index) => testCard(value, round * 4 + index))
    rounds.push({ cards, solution: solveCards(cards) })
  }
  return rounds
}

function startGame(names: readonly string[] = NAMES_4, rounds: RoundDeal[] = roundsFrom()): GameState {
  return gameReducer(createInitialState(), { type: 'START_GAME', names: [...names], rounds })
}

function press(state: GameState, playerId: string): GameState {
  return gameReducer(state, { type: 'PRESS_PLAYER', playerId })
}

function act(state: GameState, action: GameAction): GameState {
  return gameReducer(state, action)
}

function proofCardId(state: GameState, value: number): string {
  const card = state.proof?.cards.find((item) => item.original?.value === value && item.value.d === 1 && item.value.n === value)
  if (card === undefined) throw new Error(`Kartu ${value} tidak ditemukan`)
  return card.id
}

/** Urutan [2,3,4,5]: (2 + 3) × 5 − 4 = 21. */
function solveWith2345(state: GameState): GameState {
  let next = state
  next = act(next, { type: 'TAP_CARD', cardId: proofCardId(next, 2) })
  next = act(next, { type: 'SELECT_OPERATOR', operator: '+' })
  next = act(next, { type: 'TAP_CARD', cardId: proofCardId(next, 3) })
  next = act(next, { type: 'TAP_CARD', cardId: 'lebur-0' })
  next = act(next, { type: 'SELECT_OPERATOR', operator: '*' })
  next = act(next, { type: 'TAP_CARD', cardId: proofCardId(next, 5) })
  next = act(next, { type: 'TAP_CARD', cardId: 'lebur-1' })
  next = act(next, { type: 'SELECT_OPERATOR', operator: '-' })
  next = act(next, { type: 'TAP_CARD', cardId: proofCardId(next, 4) })
  return next
}

describe('reducer: mulai permainan', () => {
  it('memulai dengan 2-8 pemain, skor 0, dan 13 ronde', () => {
    const state = startGame()
    expect(state.phase).toBe('thinking')
    expect(state.players.map((player) => player.name)).toEqual(NAMES_4)
    expect(state.players.every((player) => player.score === 0)).toBe(true)
    expect(state.remainingRounds).toHaveLength(13)
    expect(state.roundIndex).toBe(0)
  })

  it('menolak jumlah pemain di luar 2-8 atau ronde tidak lengkap', () => {
    const rounds = roundsFrom()
    expect(gameReducer(createInitialState(), { type: 'START_GAME', names: ['Solo'], rounds })).toEqual(
      createInitialState(),
    )
    expect(
      gameReducer(createInitialState(), {
        type: 'START_GAME',
        names: ['A', 'B'],
        rounds: rounds.slice(0, 12),
      }),
    ).toEqual(createInitialState())
  })
})

describe('reducer: tahap mikir', () => {
  it('mencatat urutan, bisa batal, dan selesai otomatis saat tinggal 1 orang', () => {
    let state = startGame()
    state = press(state, 'p1')
    state = press(state, 'p2')
    expect(state.pressOrder).toEqual(['p1', 'p2'])
    expect(state.phase).toBe('thinking')

    state = act(state, { type: 'PRESS_PLAYER', playerId: 'p1' })
    expect(state.pressOrder).toEqual(['p1', 'p2'])

    state = act(state, { type: 'CANCEL_LAST_PRESS' })
    expect(state.pressOrder).toEqual(['p1'])

    state = press(state, 'p3')
    expect(state.phase).toBe('thinking')
    expect(state.pressOrder).toEqual(['p1', 'p3'])

    state = press(state, 'p2')
    expect(state.phase).toBe('proof')
    expect(state.proof?.queue).toEqual(['p2', 'p3', 'p1'])
    expect(state.proof?.index).toBe(0)
    expect(state.proof?.status).toBe('ready')
    expect(state.proof?.cards).toHaveLength(4)
  })

  it('"Sudahi mikir" hanya berlaku jika sudah ada yang menekan', () => {
    let state = startGame()
    state = act(state, { type: 'FINISH_THINKING' })
    expect(state.phase).toBe('thinking')

    state = press(state, 'p2')
    state = act(state, { type: 'FINISH_THINKING' })
    expect(state.phase).toBe('proof')
    expect(state.proof?.queue).toEqual(['p2'])
  })

  it('"Semua nyerah" memberi 0 ke semua pemain dan langsung ke hasil', () => {
    let state = startGame(['Ani', 'Budi', 'Citra'])
    state = act(state, { type: 'SURRENDER_ALL' })
    expect(state.phase).toBe('result')
    expect(state.lastResult?.outcomes).toEqual([
      { playerId: 'p1', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p2', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p3', pressOrder: null, result: 'skipped', delta: 0 },
    ])
    expect(state.players.every((player) => player.score === 0)).toBe(true)
    expect(state.lastResult?.solution).not.toBeNull()

    state = act(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('thinking')
    expect(state.roundIndex).toBe(1)
    expect(state.pressOrder).toEqual([])
  })

  it('tidak bisa semua nyerah jika sudah ada yang menekan', () => {
    let state = startGame()
    state = press(state, 'p1')
    const next = act(state, { type: 'SURRENDER_ALL' })
    expect(next).toBe(state)
  })
})

describe('reducer: pembuktian & skor', () => {
  it('memulai timer 30 detik hanya setelah Mulai dan memakai ulang 4 kartu awal', () => {
    let state = startGame()
    state = press(state, 'p1')
    state = press(state, 'p2')
    state = press(state, 'p3')
    const now = 1_000
    state = act(state, { type: 'START_PROOF', now })
    expect(state.proof?.status).toBe('active')
    expect(state.proof?.deadline).toBe(now + PROOF_TIME_MS)

    // Timer tidak bisa diulang saat sudah aktif.
    state = act(state, { type: 'START_PROOF', now: 5_000 })
    expect(state.proof?.deadline).toBe(now + PROOF_TIME_MS)

    state = act(state, { type: 'SURRENDER_PROOF' })
    expect(state.proof?.status).toBe('wrong')
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.proof?.status).toBe('ready')
    expect(state.proof?.cards).toHaveLength(4)
    expect(state.proof?.cards.every((card) => card.original !== undefined)).toBe(true)
    expect(state.proof?.deadline).toBeNull()
  })

  it('menolak pembagian dengan nol tanpa mengubah kartu', () => {
    let state = startGame(['Ani', 'Budi'], roundsFrom([[2, 2, 3, 4]]))
    state = press(state, 'p1')
    state = act(state, { type: 'START_PROOF', now: 1_000 })

    const twoIds = state.proof?.cards
      .filter((card) => card.original?.value === 2)
      .map((card) => card.id)
    expect(twoIds).toHaveLength(2)
    state = act(state, { type: 'TAP_CARD', cardId: twoIds?.[0] ?? '' })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '-' })
    state = act(state, { type: 'TAP_CARD', cardId: twoIds?.[1] ?? '' })
    expect(state.proof?.cards).toHaveLength(3)
    expect(state.proof?.cards[0]?.value).toEqual({ n: 0, d: 1 })

    const before = state.proof
    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 3) })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '/' })
    state = act(state, { type: 'TAP_CARD', cardId: 'lebur-0' })

    expect(state.proof?.error).toContain('nol')
    expect(state.proof?.cards).toEqual(before?.cards)
    expect(state.proof?.mergeSeq).toBe(before?.mergeSeq)
    expect(state.proof?.history).toHaveLength(before?.history.length ?? 0)
    expect(state.proof?.status).toBe('active')

    // 0 ÷ 3 tetap boleh.
    let other = startGame(['Ani', 'Budi'], roundsFrom([[2, 2, 3, 4]]))
    other = press(other, 'p1')
    other = act(other, { type: 'START_PROOF', now: 1_000 })
    const otherTwos = other.proof?.cards
      .filter((card) => card.original?.value === 2)
      .map((card) => card.id)
    other = act(other, { type: 'TAP_CARD', cardId: otherTwos?.[0] ?? '' })
    other = act(other, { type: 'SELECT_OPERATOR', operator: '-' })
    other = act(other, { type: 'TAP_CARD', cardId: otherTwos?.[1] ?? '' })
    other = act(other, { type: 'TAP_CARD', cardId: 'lebur-0' })
    other = act(other, { type: 'SELECT_OPERATOR', operator: '/' })
    other = act(other, { type: 'TAP_CARD', cardId: proofCardId(other, 3) })
    expect(other.proof?.cards.find((card) => card.id === 'lebur-1')?.value).toEqual({ n: 0, d: 1 })
    expect(other.proof?.error).toBeNull()
  })

  it('korektor memakai pecahan eksak: (7 − 7 ÷ 4) × 4 = 21', () => {
    let state = startGame(['Ani', 'Budi'], roundsFrom([[7, 4, 7, 4]]))
    state = press(state, 'p1')
    state = act(state, { type: 'START_PROOF', now: 1_000 })

    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 7) })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '/' })
    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 4) })
    expect(state.proof?.cards.find((card) => card.id === 'lebur-0')?.value).toEqual({ n: 7, d: 4 })

    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 7) })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '-' })
    state = act(state, { type: 'TAP_CARD', cardId: 'lebur-0' })
    expect(state.proof?.cards.find((card) => card.id === 'lebur-1')?.value).toEqual({ n: 21, d: 4 })

    state = act(state, { type: 'TAP_CARD', cardId: 'lebur-1' })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '*' })
    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 4) })

    expect(state.proof?.status).toBe('correct')
    expect(state.proof?.cards[0]?.value).toEqual({ n: 21, d: 1 })
    expect(state.proof?.cards[0]?.expr).toBe('(7 − 7 ÷ 4) × 4')
    expect(state.players.find((player) => player.id === 'p1')?.score).toBe(1)
  })

  it('Undo, Ulang, dan penguncian setelah selesai', () => {
    let state = startGame(['Ani', 'Budi'])
    state = press(state, 'p1')
    state = act(state, { type: 'START_PROOF', now: 1_000 })
    const initialIds = state.proof?.cards.map((card) => card.id)

    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 5) })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '*' })
    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 2) })
    expect(state.proof?.cards).toHaveLength(3)
    expect(state.proof?.history).toHaveLength(1)

    state = act(state, { type: 'UNDO' })
    expect(state.proof?.cards.map((card) => card.id)).toEqual(initialIds)
    expect(state.proof?.history).toHaveLength(0)
    expect(state.proof?.cards.every((card) => card.original !== undefined)).toBe(true)
    expect(state.proof?.deadline).toBe(1_000 + PROOF_TIME_MS)

    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 5) })
    state = act(state, { type: 'SELECT_OPERATOR', operator: '*' })
    state = act(state, { type: 'TAP_CARD', cardId: proofCardId(state, 2) })
    state = act(state, { type: 'RESET_PROOF' })
    expect(state.proof?.cards.map((card) => card.id)).toEqual(initialIds)
    expect(state.proof?.deadline).toBe(1_000 + PROOF_TIME_MS)

    state = solveWith2345(state)
    expect(state.proof?.status).toBe('correct')
    expect(state.players[0]?.score).toBe(1)

    // Tidak bisa di-undo, di-reset, atau dihitung dua kali setelah benar.
    const solvedState = state
    state = act(state, { type: 'UNDO' })
    state = act(state, { type: 'RESET_PROOF' })
    state = act(state, { type: 'SURRENDER_PROOF' })
    state = act(state, { type: 'TIMEOUT', now: 999_999 })
    expect(state).toBe(solvedState)
    expect(state.players[0]?.score).toBe(1)
    expect(state.outcomes).toHaveLength(1)
  })

  it('menghitung poin tiap pemain: benar sesuai urutan, salah -1, tidak menekan 0', () => {
    let state = startGame()
    state = press(state, 'p1')
    state = press(state, 'p2')
    state = press(state, 'p3')
    expect(state.proof?.queue).toEqual(['p3', 'p2', 'p1'])

    // Giliran 1: p3 (urutan menekan 3) benar -> 4 - 3 = 1.
    state = act(state, { type: 'START_PROOF', now: 1_000 })
    state = solveWith2345(state)
    expect(state.players.find((player) => player.id === 'p3')?.score).toBe(1)
    expect(state.proof?.result).toEqual({ result: 'correct', delta: 1, reason: 'solved' })
    expect(state.pressOrder).toEqual(['p1', 'p2', 'p3'])

    // Giliran 2: p2 (urutan 2) salah karena waktu habis -> -1.
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.proof?.queue[state.proof.index]).toBe('p2')
    state = act(state, { type: 'START_PROOF', now: 10_000 })
    const unchanged = act(state, { type: 'TIMEOUT', now: 10_000 + PROOF_TIME_MS - 1 })
    expect(unchanged).toBe(state)
    state = act(state, { type: 'TIMEOUT', now: 10_000 + PROOF_TIME_MS })
    expect(state.proof?.status).toBe('wrong')
    expect(state.proof?.result).toEqual({ result: 'wrong', delta: -1, reason: 'timeout' })
    expect(state.players.find((player) => player.id === 'p2')?.score).toBe(-1)

    // Giliran 3: p1 (urutan 1) benar -> 4 - 1 = 3.
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.proof?.queue[state.proof.index]).toBe('p1')
    state = act(state, { type: 'START_PROOF', now: 50_000 })
    state = solveWith2345(state)
    expect(state.players.find((player) => player.id === 'p1')?.score).toBe(3)

    // Selesai semua pembuktian -> HASIL; p4 (tidak menekan) dapat 0.
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.phase).toBe('result')
    expect(state.proof).toBeNull()
    expect(state.lastResult?.roundNumber).toBe(1)
    expect(state.lastResult?.solution).not.toBeNull()
    expect(state.lastResult?.outcomes).toEqual([
      { playerId: 'p1', pressOrder: 1, result: 'correct', delta: 3 },
      { playerId: 'p2', pressOrder: 2, result: 'wrong', delta: -1 },
      { playerId: 'p3', pressOrder: 3, result: 'correct', delta: 1 },
      { playerId: 'p4', pressOrder: null, result: 'skipped', delta: 0 },
    ])
    expect(state.players.map((player) => [player.id, player.score])).toEqual([
      ['p1', 3],
      ['p2', -1],
      ['p3', 1],
      ['p4', 0],
    ])

    // Ronde berikutnya hanya mulai setelah Lanjut.
    const resultState = state
    expect(act(state, { type: 'PRESS_PLAYER', playerId: 'p1' })).toBe(resultState)
    expect(act(state, { type: 'START_PROOF', now: 0 })).toBe(resultState)

    state = act(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('thinking')
    expect(state.roundIndex).toBe(1)
    expect(state.pressOrder).toEqual([])
    expect(state.outcomes).toEqual([])
    expect(state.lastResult).toBeNull()
    expect(state.players.map((player) => player.score)).toEqual([3, -1, 1, 0])
  })

  it('menyerah = salah (-1) dan pemain tanpa giliran tetap 0', () => {
    let state = startGame(['Ani', 'Budi', 'Citra'])
    state = press(state, 'p2')
    state = act(state, { type: 'FINISH_THINKING' })
    state = act(state, { type: 'START_PROOF', now: 1_000 })
    state = act(state, { type: 'SURRENDER_PROOF' })
    expect(state.proof?.result).toEqual({ result: 'wrong', delta: -1, reason: 'surrender' })

    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.phase).toBe('result')
    expect(state.lastResult?.outcomes).toEqual([
      { playerId: 'p2', pressOrder: 1, result: 'wrong', delta: -1 },
      { playerId: 'p1', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p3', pressOrder: null, result: 'skipped', delta: 0 },
    ])
  })
})

describe('reducer: akhir permainan', () => {
  it('ronde ke-13 menuju klasemen, Main Lagi mengocok ulang dan mereset poin', () => {
    let state = startGame(['Ani', 'Budi'])
    // Ronde 1: Ani menekan lebih dulu, benar -> 2 - 1 = 1 poin.
    state = press(state, 'p1')
    state = act(state, { type: 'START_PROOF', now: 1_000 })
    state = solveWith2345(state)
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.phase).toBe('result')
    state = act(state, { type: 'NEXT_ROUND' })

    // Ronde 2-13: semua nyerah.
    for (let round = 2; round <= 13; round += 1) {
      expect(state.phase).toBe('thinking')
      expect(state.roundIndex).toBe(round - 1)
      state = act(state, { type: 'SURRENDER_ALL' })
      expect(state.phase).toBe('result')
      expect(state.lastResult?.roundNumber).toBe(round)
      state = act(state, { type: 'NEXT_ROUND' })
    }

    expect(state.phase).toBe('standings')
    expect(state.players.map((player) => [player.name, player.score])).toEqual([
      ['Ani', 1],
      ['Budi', 0],
    ])

    const freshRounds = roundsFrom([[11, 10, 10, 10]])
    state = act(state, { type: 'PLAY_AGAIN', rounds: freshRounds })
    expect(state.phase).toBe('thinking')
    expect(state.roundIndex).toBe(0)
    expect(state.players.map((player) => player.name)).toEqual(['Ani', 'Budi'])
    expect(state.players.every((player) => player.score === 0)).toBe(true)
    expect(state.remainingRounds).toHaveLength(13)
    expect(state.remainingRounds[0]?.cards.map((card) => card.value)).toEqual([11, 10, 10, 10])
    expect(state.remainingRounds[0]?.solution).not.toBeNull()
    expect(state.lastResult).toBeNull()
  })
})

describe('reducer: ronde tanpa solusi', () => {
  it('SKIP_ROUND dari tahap mikir memberi 0 ke semua pemain dan langsung ke hasil', () => {
    let state = startGame(['Ani', 'Budi', 'Citra'], roundsFrom([[2, 2, 2, 2]]))
    expect(state.remainingRounds).toHaveLength(13)
    expect(state.remainingRounds[0]?.solution).toBeNull()
    state = press(state, 'p1')
    expect(state.phase).toBe('thinking')

    state = act(state, { type: 'SKIP_ROUND' })
    expect(state.phase).toBe('result')
    expect(state.proof).toBeNull()
    expect(state.pressOrder).toEqual([])
    expect(state.players.every((player) => player.score === 0)).toBe(true)
    expect(state.lastResult?.roundNumber).toBe(1)
    expect(state.lastResult?.solution).toBeNull()
    expect(state.lastResult?.outcomes).toEqual([
      { playerId: 'p1', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p2', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p3', pressOrder: null, result: 'skipped', delta: 0 },
    ])

    // Hasil sudah tampil: tidak bisa di-skip dua kali; Lanjut membuka ronde berikutnya.
    const resultState = state
    expect(act(state, { type: 'SKIP_ROUND' })).toBe(resultState)
    state = act(state, { type: 'NEXT_ROUND' })
    expect(state.phase).toBe('thinking')
    expect(state.roundIndex).toBe(1)
    expect(state.pressOrder).toEqual([])
  })

  it('tidak berlaku untuk ronde yang punya solusi', () => {
    const state = startGame()
    expect(state.remainingRounds[0]?.solution).not.toBeNull()
    expect(act(state, { type: 'SKIP_ROUND' })).toBe(state)
  })

  it('dari tahap pembuktian mengembalikan poin salah yang sempat didapat lalu semua 0', () => {
    let state = startGame(['Ani', 'Budi', 'Citra'], roundsFrom([[2, 2, 2, 2], [2, 3, 4, 5]]))
    state = press(state, 'p1')
    state = press(state, 'p2')
    expect(state.phase).toBe('proof')
    expect(state.proof?.queue).toEqual(['p2', 'p1'])

    state = act(state, { type: 'START_PROOF', now: 1_000 })
    state = act(state, { type: 'SURRENDER_PROOF' })
    expect(state.players.find((player) => player.id === 'p2')?.score).toBe(-1)
    expect(state.outcomes).toHaveLength(1)

    state = act(state, { type: 'SKIP_ROUND' })
    expect(state.phase).toBe('result')
    expect(state.proof).toBeNull()
    expect(state.players.map((player) => [player.id, player.score])).toEqual([
      ['p1', 0],
      ['p2', 0],
      ['p3', 0],
    ])
    expect(state.outcomes).toEqual([
      { playerId: 'p1', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p2', pressOrder: null, result: 'skipped', delta: 0 },
      { playerId: 'p3', pressOrder: null, result: 'skipped', delta: 0 },
    ])
    expect(state.lastResult?.solution).toBeNull()

    state = act(state, { type: 'NEXT_ROUND' })
    expect(state.remainingRounds).toHaveLength(12)
    expect(state.remainingRounds[0]?.solution).not.toBeNull()
    expect(state.players.every((player) => player.score === 0)).toBe(true)
  })
})

describe('reducer: kartu yang sudah keluar tidak disimpan lagi', () => {
  it('ronde selesai langsung dibuang dari remainingRounds; kartunya hanya ada di lastResult', () => {
    const rounds = roundsFrom([
      [2, 3, 4, 5],
      [10, 10, 10, 10],
    ])
    const round1Ids = rounds[0]?.cards.map((card) => card.id) ?? []
    const round2Ids = rounds[1]?.cards.map((card) => card.id) ?? []

    let state = startGame(['Ani', 'Budi'], rounds)
    expect(state.remainingRounds).toHaveLength(13)
    expect(state.remainingRounds[0]?.cards.map((card) => card.id)).toEqual(round1Ids)
    expect(state.remainingRounds[1]?.cards.map((card) => card.id)).toEqual(round2Ids)

    state = press(state, 'p1')
    state = act(state, { type: 'START_PROOF', now: 1_000 })
    state = solveWith2345(state)
    state = act(state, { type: 'NEXT_PROVER' })
    expect(state.phase).toBe('result')
    expect(state.remainingRounds).toHaveLength(12)
    expect(state.remainingRounds[0]?.cards.map((card) => card.id)).toEqual(round2Ids)
    expect(state.lastResult?.cards.map((card) => card.id)).toEqual(round1Ids)

    const idsInResult = state.remainingRounds.flatMap((deal) =>
      deal.cards.map((card) => card.id),
    )
    for (const id of round1Ids) expect(idsInResult).not.toContain(id)

    state = act(state, { type: 'NEXT_ROUND' })
    expect(state.remainingRounds).toHaveLength(12)
    expect(state.lastResult).toBeNull()
    expect(state.remainingRounds[0]?.cards.map((card) => card.id)).toEqual(round2Ids)
    const idsAfterNext = state.remainingRounds.flatMap((deal) =>
      deal.cards.map((card) => card.id),
    )
    for (const id of round1Ids) expect(idsAfterNext).not.toContain(id)
  })

  it('setiap ronde hanya memakai kartu baru; ronde terpakai tidak pernah muncul lagi', () => {
    let state = startGame(['Ani', 'Budi'])
    const seen = new Set<string>()

    for (let round = 0; round < 13; round += 1) {
      expect(state.phase).toBe('thinking')
      expect(state.remainingRounds).toHaveLength(13 - round)

      const current = state.remainingRounds[0]
      expect(current).toBeDefined()
      for (const deal of state.remainingRounds) {
        for (const card of deal.cards) {
          expect(seen.has(card.id), `kartu ${card.id} muncul lagi di ronde ${round + 1}`).toBe(
            false,
          )
        }
      }

      const currentIds = (current?.cards ?? []).map((card) => card.id)
      state = act(state, { type: 'SURRENDER_ALL' })
      expect(state.phase).toBe('result')
      expect(state.remainingRounds).toHaveLength(12 - round)
      expect(state.lastResult?.cards.map((card) => card.id)).toEqual(currentIds)
      for (const id of currentIds) seen.add(id)

      state = act(state, { type: 'NEXT_ROUND' })
    }

    expect(state.phase).toBe('standings')
    expect(state.remainingRounds).toEqual([])
    expect(state.lastResult).toBeNull()
    expect(state.outcomes).toEqual([])
    expect(state.pressOrder).toEqual([])
    expect(seen.size).toBe(52)
  })

  it('semua pemain nyerah / ronde tanpa solusi juga membuang kartu rondenya', () => {
    let state = startGame(['Ani', 'Budi', 'Citra'], roundsFrom([[2, 2, 2, 2]]))
    const round1Ids = state.remainingRounds[0]?.cards.map((card) => card.id) ?? []
    state = act(state, { type: 'SKIP_ROUND' })
    expect(state.phase).toBe('result')
    expect(state.remainingRounds).toHaveLength(12)
    expect(state.lastResult?.cards.map((card) => card.id)).toEqual(round1Ids)
    const ids = state.remainingRounds.flatMap((deal) => deal.cards.map((card) => card.id))
    for (const id of round1Ids) expect(ids).not.toContain(id)
  })
})
