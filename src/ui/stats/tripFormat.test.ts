import { describe, expect, it } from 'vitest'
import { formatDuration, formatKm, formatLiters } from './tripFormat'

describe('trip format', () => {
  it('formats distances and volumes', () => {
    expect(formatKm(1234)).toBe('1.2 km')
    expect(formatKm(123_456)).toBe('123 km')
    expect(formatLiters(12.34)).toBe('12.3 L')
  })

  it('formats durations', () => {
    expect(formatDuration(65)).toBe('1 min 05 s')
    expect(formatDuration(3 * 3600 + 7 * 60)).toBe('3 h 07')
  })
})
