import { describe, expect, it } from 'vitest'
import { rankPlayers, roundDelta } from './score'

describe('perhitungan skor', () => {
  it('benar: N dikurangi urutan menekan (4 pemain = 3, 2, 1)', () => {
    expect(roundDelta(4, 1, 'correct')).toBe(3)
    expect(roundDelta(4, 2, 'correct')).toBe(2)
    expect(roundDelta(4, 3, 'correct')).toBe(1)
    expect(roundDelta(2, 1, 'correct')).toBe(1)
    expect(roundDelta(8, 1, 'correct')).toBe(7)
    expect(roundDelta(8, 7, 'correct')).toBe(1)
  })

  it('salah = -1, tidak menekan = 0', () => {
    expect(roundDelta(4, 1, 'wrong')).toBe(-1)
    expect(roundDelta(4, null, 'skipped')).toBe(0)
    expect(roundDelta(2, 1, 'wrong')).toBe(-1)
  })

  it('menolak pemain benar tanpa urutan menekan yang sah', () => {
    expect(() => roundDelta(4, null, 'correct')).toThrow(RangeError)
    expect(() => roundDelta(4, 4, 'correct')).toThrow(RangeError)
  })

  it('menghitung satu ronde lengkap untuk 4 pemain', () => {
    // Urutan menekan: A(1) benar, B(2) salah, C(3) benar; D tidak menekan.
    const deltas = {
      A: roundDelta(4, 1, 'correct'),
      B: roundDelta(4, 2, 'wrong'),
      C: roundDelta(4, 3, 'correct'),
      D: roundDelta(4, null, 'skipped'),
    }
    expect(deltas).toEqual({ A: 3, B: -1, C: 1, D: 0 })
    expect(Object.values(deltas).reduce((sum, value) => sum + value, 0)).toBe(3)
  })

  it('memberi peringkat sama untuk poin sama', () => {
    const players = [
      { id: 'a', score: 8 },
      { id: 'b', score: 10 },
      { id: 'c', score: 8 },
      { id: 'd', score: 5 },
    ]
    const ranked = rankPlayers(players)
    expect(ranked.map((entry) => [entry.player.id, entry.rank])).toEqual([
      ['b', 1],
      ['a', 2],
      ['c', 2],
      ['d', 4],
    ])
  })

  it('semua poin sama berarti semua peringkat 1', () => {
    const ranked = rankPlayers([
      { id: 'a', score: 0 },
      { id: 'b', score: 0 },
    ])
    expect(ranked.map((entry) => entry.rank)).toEqual([1, 1])
  })
})
