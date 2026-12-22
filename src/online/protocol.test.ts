import { describe, expect, it } from 'vitest'
import { createRoundDeals } from '../game/deals'
import { createInitialState, gameReducer } from '../game/reducer'
import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
  generateRoomCode,
  isValidRoomCode,
  normalizePlayerName,
  sanitizeGameState,
  validatePlayerName,
} from './protocol'

describe('protocol utilities', () => {
  it('generateRoomCode selalu menghasilkan 5 karakter dari alfabet aman', () => {
    for (let i = 0; i < 50; i += 1) {
      const code = generateRoomCode()
      expect(code).toHaveLength(ROOM_CODE_LENGTH)
      expect(isValidRoomCode(code)).toBe(true)
      for (const ch of code) {
        expect(ROOM_CODE_ALPHABET).toContain(ch)
      }
    }
  })

  it('isValidRoomCode menolak karakter ambigu, huruf kecil, dan panjang salah', () => {
    expect(isValidRoomCode('ABCDE')).toBe(true)
    expect(isValidRoomCode('K7M4P')).toBe(true)
    expect(isValidRoomCode('AB0DE')).toBe(false)
    expect(isValidRoomCode('ABODE')).toBe(false)
    expect(isValidRoomCode('AB1DE')).toBe(false)
    expect(isValidRoomCode('ABIDE')).toBe(false)
    expect(isValidRoomCode('abcde')).toBe(false)
    expect(isValidRoomCode('ABCD')).toBe(false)
    expect(isValidRoomCode('ABCDEF')).toBe(false)
  })

  it('normalizePlayerName merapikan spasi berlebih', () => {
    expect(normalizePlayerName('   Budi   Santoso  ')).toBe('Budi Santoso')
  })

  it('validatePlayerName menolak nama kosong, terlalu panjang, dan duplikat', () => {
    expect(validatePlayerName('   ', [])).toBe('Tulis nama dulu, ya.')
    expect(validatePlayerName('A'.repeat(17), [])).toBe('Nama maksimal 16 karakter.')
    expect(validatePlayerName('ani', ['Ani', 'Budi'])).toBe('Nama itu sudah ada di daftar.')
    expect(validatePlayerName('Cici', ['Ani', 'Budi'])).toBeNull()
  })
})

describe('sanitizeGameState', () => {
  it('setup: currentCards dan lastResult null, tidak ada remainingRounds', () => {
    const state = createInitialState()
    const sanitized = sanitizeGameState(state)
    expect(sanitized.phase).toBe('setup')
    expect(sanitized.currentCards).toBeNull()
    expect(sanitized.lastResult).toBeNull()
    expect(sanitized.unsolvable).toBe(false)
    expect('remainingRounds' in sanitized).toBe(false)
  })

  it('thinking: hanya mengirim 4 kartu ronde aktif tanpa solution dan tanpa ronde masa depan', () => {
    const rounds = createRoundDeals()
    const state = gameReducer(createInitialState(), {
      type: 'START_GAME',
      names: ['Ani', 'Budi'],
      rounds,
    })
    const sanitized = sanitizeGameState(state)

    expect(sanitized.phase).toBe('thinking')
    expect(sanitized.currentCards).toEqual(rounds[0]?.cards)
    expect(sanitized.unsolvable).toBe(false)
    expect(sanitized.lastResult).toBeNull()
    expect('remainingRounds' in sanitized).toBe(false)
    expect('solution' in sanitized).toBe(false)
  })

  it('proof: tidak membocorkan solution maupun remainingRounds', () => {
    const rounds = createRoundDeals()
    let state = gameReducer(createInitialState(), {
      type: 'START_GAME',
      names: ['Ani', 'Budi'],
      rounds,
    })
    state = gameReducer(state, { type: 'PRESS_PLAYER', playerId: 'p1' })
    const sanitized = sanitizeGameState(state)

    expect(sanitized.phase).toBe('proof')
    expect(sanitized.currentCards).toEqual(rounds[0]?.cards)
    expect(sanitized.lastResult).toBeNull()
    expect('remainingRounds' in sanitized).toBe(false)
    expect('solution' in sanitized).toBe(false)
  })

  it('result: currentCards null dan lastResult menyertakan solution', () => {
    const rounds = createRoundDeals()
    let state = gameReducer(createInitialState(), {
      type: 'START_GAME',
      names: ['Ani', 'Budi'],
      rounds,
    })
    state = gameReducer(state, { type: 'SURRENDER_ALL' })
    const sanitized = sanitizeGameState(state)

    expect(sanitized.phase).toBe('result')
    expect(sanitized.currentCards).toBeNull()
    expect(sanitized.lastResult).not.toBeNull()
    expect(sanitized.lastResult?.solution).toBe(rounds[0]?.solution)
    expect('remainingRounds' in sanitized).toBe(false)
  })
})
