import { describe, expect, it } from 'vitest'

import { formatCents, formatEurd, formatEurdAmount, parseEurosToCents } from './money'

describe('parseEurosToCents', () => {
  it('reads whole euros and one or two decimals, with dot or comma', () => {
    expect(parseEurosToCents('12')).toBe(1200)
    expect(parseEurosToCents('12.5')).toBe(1250)
    expect(parseEurosToCents('12,34')).toBe(1234)
    expect(parseEurosToCents(' 250 ')).toBe(25000)
    expect(parseEurosToCents('0.01')).toBe(1)
  })

  it('keeps amounts that a float would get wrong', () => {
    // 0.29 * 100 = 28.999999999999996 in floating point
    expect(parseEurosToCents('0.29')).toBe(29)
    expect(parseEurosToCents('10000.00')).toBe(1_000_000)
  })

  it('rejects anything else', () => {
    for (const bad of ['', '0', '0.00', '-5', '1.234', '1.000,50', 'abc', '1e3', '12.']) {
      expect(parseEurosToCents(bad), bad).toBeNull()
    }
  })
})

describe('formatting', () => {
  it('formats cents as euros and units as EURD', () => {
    // \s also matches the non-breaking space Intl puts before the € sign
    expect(formatCents(12_345_600).replace(/\s/g, ' ')).toBe('123.456,00 €')
    expect(formatCents(1234).replace(/\s/g, ' ')).toBe('12,34 €')
    expect(formatEurd(250_000_000n)).toBe('250')
    expect(formatEurd(12_345_678n)).toBe('12.345678')
  })
})

describe('formatEurdAmount', () => {
  it('groups thousands and keeps at least two decimals, without rounding', () => {
    expect(formatEurdAmount(0n)).toBe('0,00')
    expect(formatEurdAmount(250_000_000n)).toBe('250,00')
    expect(formatEurdAmount(1_250_500_000n)).toBe('1.250,50')
    expect(formatEurdAmount(1n)).toBe('0,000001')
    expect(formatEurdAmount(123_456_789_000_000_000n)).toBe('123.456.789.000,00')
  })
})
