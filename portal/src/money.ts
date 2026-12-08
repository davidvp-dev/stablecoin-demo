import { formatUnits } from 'viem'

import { EURD_DECIMALS } from './config'

/**
 * What the user types, in euros, to integer cents: "12" → 1200, "12.5" → 1250,
 * "12,34" → 1234. Works on the text, never on a float, so 0.1 + 0.2 issues
 * can't change an amount. Null if it isn't a positive amount with at most two
 * decimals (thousands separators are not accepted).
 */
export function parseEurosToCents(input: string): number | null {
  const match = input.trim().match(/^(\d{1,9})(?:[.,](\d{1,2}))?$/)
  if (!match) {
    return null
  }
  const cents = Number(match[1]) * 100 + Number((match[2] ?? '').padEnd(2, '0'))
  return cents > 0 ? cents : null
}

const euros = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  useGrouping: 'always',
} as unknown as Intl.NumberFormatOptions)
// 'always': es-ES alone doesn't group four-digit numbers (1250, not 1.250). The cast is
// only because the ES2020 typings predate the string values of useGrouping.
const integers = new Intl.NumberFormat('es-ES', { useGrouping: 'always' } as unknown as Intl.NumberFormatOptions)

/** 125000 → "1.250,00 €". Dividing by 100 is only for display, and exact up to 2^53. */
export function formatCents(cents: number): string {
  return euros.format(cents / 100)
}

/** Raw token units (6 decimals) → "1250.5", without rounding. */
export function formatEurd(units: bigint): string {
  return formatUnits(units, EURD_DECIMALS)
}

/**
 * Raw token units → "1.250,50" for display: grouped thousands, at least two
 * decimals, and the extra ones only when they aren't zero. Done on the bigint,
 * so a large balance never loses digits.
 */
export function formatEurdAmount(units: bigint): string {
  const scale = 10n ** BigInt(EURD_DECIMALS)
  const whole = units / scale
  const fraction = (units % scale).toString().padStart(EURD_DECIMALS, '0').replace(/0+$/, '').padEnd(2, '0')
  return `${integers.format(whole)},${fraction}`
}
