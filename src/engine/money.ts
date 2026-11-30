import type { RoundingMethod } from './config'

/** Rounds a dollar amount to whole cents, avoiding binary floating-point drift. */
export function roundCents(value: number): number {
  if (!Number.isFinite(value)) return 0
  const scaled = Number((value * 100).toFixed(6))
  return Math.round(scaled) / 100
}

/** Rounds to `decimals` places using the requested method, with drift protection. */
export function roundTo(value: number, decimals: number, method: RoundingMethod = 'round'): number {
  if (!Number.isFinite(value)) return 0
  const factor = 10 ** decimals
  const scaled = Number((value * factor).toFixed(8))
  let result: number
  switch (method) {
    case 'floor':
      result = Math.floor(scaled)
      break
    case 'ceil':
      result = Math.ceil(scaled)
      break
    default:
      result = Math.round(scaled)
  }
  return result / factor
}

export function approxEqual(a: number, b: number, tolerance: number): boolean {
  return Math.abs(a - b) <= tolerance + 1e-9
}

const audFormatter = new Intl.NumberFormat('en-AU', {
  style: 'currency',
  currency: 'AUD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function formatAUD(value: number): string {
  if (!Number.isFinite(value)) return '—'
  return audFormatter.format(roundCents(value))
}

export function formatPct(value: number | null | undefined, method: RoundingMethod = 'round', decimals = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—'
  return `${roundTo(value, decimals, method).toFixed(decimals)}%`
}

export function formatSigned(value: number, formatter: (v: number) => string): string {
  if (value > 0) return `+${formatter(value)}`
  return formatter(value)
}

/** Number of decimal places typed by the user, used by the target adjustment analysis. */
export function decimalsIn(text: string): number {
  const match = /\.(\d+)$/.exec(text.trim())
  return match ? match[1].length : 0
}
