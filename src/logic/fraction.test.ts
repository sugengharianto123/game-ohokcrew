import { describe, expect, it } from 'vitest'
import { add, divide, equals, equalsInteger, fraction, fractionToString, multiply, subtract } from './fraction'

describe('fraction', () => {
  it('menyederhanakan pecahan dan memindahkan tanda ke pembilang', () => {
    expect(fraction(6, 4)).toEqual({ n: 3, d: 2 })
    expect(fraction(3, -6)).toEqual({ n: -1, d: 2 })
    expect(fraction(0, 5)).toEqual({ n: 0, d: 1 })
    expect(fractionToString(fraction(7))).toBe('7')
    expect(fractionToString(fraction(3, 2))).toBe('3/2')
  })

  it('melakukan operasi hitung secara eksak tanpa float', () => {
    expect(add(fraction(1, 3), fraction(1, 6))).toEqual({ n: 1, d: 2 })
    expect(subtract(fraction(1, 3), fraction(1, 6))).toEqual({ n: 1, d: 6 })
    expect(multiply(fraction(2, 3), fraction(3, 4))).toEqual({ n: 1, d: 2 })
    expect(divide(fraction(1, 2), fraction(3, 4))).toEqual({ n: 2, d: 3 })

    // 0.1 + 0.2 !== 0.3 di float, tetapi 1/10 + 2/10 tepat 3/10.
    expect(add(fraction(1, 10), fraction(2, 10))).toEqual(fraction(3, 10))
    expect(equals(add(fraction(1, 10), fraction(2, 10)), fraction(3, 10))).toBe(true)
    expect(equalsInteger(fraction(42, 2), 21)).toBe(true)
  })

  it('menolak pembagian dengan nol dan penyebut nol', () => {
    expect(divide(fraction(5), fraction(0))).toBeNull()
    expect(() => fraction(1, 0)).toThrow(RangeError)
    expect(() => fraction(1.5, 2)).toThrow(TypeError)
  })
})
