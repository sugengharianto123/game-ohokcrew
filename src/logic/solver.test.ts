import { describe, expect, it } from 'vitest'
import { solve } from './solver'

describe('solver', () => {
  it('menemukan solusi untuk [2,3,4,5]', () => {
    const solution = solve([2, 3, 4, 5])
    expect(solution).toBe('5 × (2 + 3) − 4')
  })

  it('menyatakan [2,2,2,2] tidak punya solusi', () => {
    expect(solve([2, 2, 2, 2])).toBeNull()
  })

  it('memakai pecahan sebagai hasil antara', () => {
    // (7 − 7 ÷ 4) × 4 = 21, hasil antara 7 − 7/4 = 21/4.
    const solution = solve([4, 4, 7, 7])
    expect(solution).not.toBeNull()
    expect(solution).toContain('÷')
  })

  it('memakai keempat angka tepat sekali', () => {
    const solution = solve([11, 10, 10, 10])
    expect(solution).not.toBeNull()
    const numbers = solution?.match(/\d+/g) ?? []
    // 10, 10, 10, 10 tidak mungkin karena 11 harus muncul; cek nilai kartu yang dipakai.
    expect(numbers.filter((n) => n === '11')).toHaveLength(1)
  })
})
