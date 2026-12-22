import { describe, expect, it } from 'vitest'
import { formatDelta, formatScore } from './format'

describe('format skor', () => {
  it('memakai minus tipografis untuk bilangan negatif', () => {
    expect(formatScore(0)).toBe('0')
    expect(formatScore(7)).toBe('7')
    expect(formatScore(-1)).toBe('−1')
  })

  it('memberi tanda plus hanya untuk selisih positif', () => {
    expect(formatDelta(3)).toBe('+3')
    expect(formatDelta(0)).toBe('0')
    expect(formatDelta(-1)).toBe('−1')
  })
})
