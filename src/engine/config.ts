/**
 * Commission configuration: types, defaults and validation.
 *
 * Conventions used throughout the engine:
 *  - All percentage quantities are expressed in percent units (80 means 80%).
 *  - All money quantities are AUD dollars as JavaScript numbers; results are
 *    rounded to cents at the boundary with `roundCents`.
 */

export type Cycle = 1 | 2 | 3

export interface AcceleratorBracket {
  /** Inclusive lower bound of individual attainment (percent). */
  minPct: number
  /** Exclusive upper bound (percent), or null for "and above". */
  maxPct: number | null
  /** Accelerator applied in this bracket (percent, e.g. 200 = 200%). */
  multiplierPct: number
}

/**
 * - `multiplier`: Individual commission = Individual OTC × attainment × accelerator
 *   (provisional working model, not confirmed by Finance).
 * - `direct`: Individual commission = Individual OTC × accelerator
 *   (accelerator sets the payout percentage directly).
 */
export type IndividualModel = 'multiplier' | 'direct'

export type RoundingMethod = 'round' | 'floor' | 'ceil'

export interface CommissionConfig {
  /** Annual On Target Commission in AUD. */
  annualOtc: number
  /** OTC allocated to each of the three cycles, in AUD. */
  cycleOtc: [number, number, number]
  /** Share of cycle OTC attributable to individual NE performance (percent). */
  individualWeightPct: number
  /** Share of cycle OTC attributable to team NE performance (percent). */
  teamWeightPct: number
  /** Accelerator brackets, ordered by minPct ascending. */
  brackets: AcceleratorBracket[]
  individualModel: IndividualModel
  /**
   * Hard cap on the individual payout, as a percentage of the individual OTC
   * component (e.g. 200 caps the payout at 2 × individual OTC). null = no cap.
   */
  individualCapPct: number | null
  /** Team attainment must strictly exceed this to earn team commission (percent). */
  teamThresholdPct: number
  /** Team attainment is capped at this value for commission purposes (percent). */
  teamCapPct: number
  /** Assumed team attainment when it is not supplied (percent). */
  defaultTeamAttainmentPct: number
  /** Rounding method used when presenting percentages. */
  roundingMethod: RoundingMethod
  /** Dollar tolerance used when reconciling reverse calculations. */
  tolerance: number
}

export const CYCLE_LABELS: Record<Cycle, string> = {
  1: 'Cycle 1 (January – April)',
  2: 'Cycle 2 (May – August)',
  3: 'Cycle 3 (September – December)',
}

export const DEFAULT_BRACKETS: AcceleratorBracket[] = [
  { minPct: 0, maxPct: 80, multiplierPct: 0 },
  { minPct: 80, maxPct: 90, multiplierPct: 50 },
  { minPct: 90, maxPct: 100, multiplierPct: 75 },
  { minPct: 100, maxPct: 105, multiplierPct: 100 },
  { minPct: 105, maxPct: 115, multiplierPct: 110 },
  { minPct: 115, maxPct: 125, multiplierPct: 120 },
  { minPct: 125, maxPct: 135, multiplierPct: 130 },
  { minPct: 135, maxPct: 150, multiplierPct: 140 },
  { minPct: 150, maxPct: null, multiplierPct: 200 },
]

export const DEFAULT_CONFIG: CommissionConfig = {
  annualOtc: 30000,
  cycleOtc: [10000, 10000, 10000],
  individualWeightPct: 80,
  teamWeightPct: 20,
  brackets: DEFAULT_BRACKETS,
  individualModel: 'multiplier',
  individualCapPct: null,
  teamThresholdPct: 80,
  teamCapPct: 120,
  defaultTeamAttainmentPct: 100,
  roundingMethod: 'round',
  tolerance: 0.01,
}

export function cloneConfig(config: CommissionConfig): CommissionConfig {
  return {
    ...config,
    cycleOtc: [...config.cycleOtc] as [number, number, number],
    brackets: config.brackets.map((b) => ({ ...b })),
  }
}

export function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/** Returns a list of human-readable problems; empty when the config is usable. */
export function validateConfig(config: CommissionConfig): string[] {
  const errors: string[] = []
  if (!isFiniteNumber(config.annualOtc) || config.annualOtc < 0) {
    errors.push('Annual OTC must be a non-negative number.')
  }
  if (!Array.isArray(config.cycleOtc) || config.cycleOtc.length !== 3) {
    errors.push('Exactly three cycle OTC allocations are required.')
  } else {
    config.cycleOtc.forEach((v, i) => {
      if (!isFiniteNumber(v) || v < 0) errors.push(`Cycle ${i + 1} OTC must be a non-negative number.`)
    })
  }
  if (!isFiniteNumber(config.individualWeightPct) || config.individualWeightPct < 0) {
    errors.push('Individual weighting must be a non-negative percentage.')
  }
  if (!isFiniteNumber(config.teamWeightPct) || config.teamWeightPct < 0) {
    errors.push('Team weighting must be a non-negative percentage.')
  }
  if (
    isFiniteNumber(config.individualWeightPct) &&
    isFiniteNumber(config.teamWeightPct) &&
    Math.abs(config.individualWeightPct + config.teamWeightPct - 100) > 1e-9
  ) {
    errors.push('Individual and team weightings must add up to 100%.')
  }
  if (!Array.isArray(config.brackets) || config.brackets.length === 0) {
    errors.push('At least one accelerator bracket is required.')
  } else {
    const sorted = [...config.brackets].sort((a, b) => a.minPct - b.minPct)
    sorted.forEach((b, i) => {
      if (!isFiniteNumber(b.minPct) || b.minPct < 0) errors.push(`Bracket ${i + 1}: lower bound must be a non-negative percentage.`)
      if (b.maxPct !== null && (!isFiniteNumber(b.maxPct) || b.maxPct <= b.minPct)) {
        errors.push(`Bracket ${i + 1}: upper bound must be greater than its lower bound.`)
      }
      if (!isFiniteNumber(b.multiplierPct) || b.multiplierPct < 0) errors.push(`Bracket ${i + 1}: accelerator must be a non-negative percentage.`)
      const next = sorted[i + 1]
      if (next && b.maxPct !== null && Math.abs(b.maxPct - next.minPct) > 1e-9) {
        errors.push(`Bracket ${i + 1} ends at ${b.maxPct}% but bracket ${i + 2} starts at ${next.minPct}%.`)
      }
      if (next && b.maxPct === null) errors.push(`Bracket ${i + 1} is open-ended but is not the last bracket.`)
    })
  }
  if (config.individualCapPct !== null && (!isFiniteNumber(config.individualCapPct) || config.individualCapPct < 0)) {
    errors.push('Individual payout cap must be a non-negative percentage or left blank.')
  }
  if (!isFiniteNumber(config.teamThresholdPct) || config.teamThresholdPct < 0) {
    errors.push('Team eligibility threshold must be a non-negative percentage.')
  }
  if (!isFiniteNumber(config.teamCapPct) || config.teamCapPct <= 0) {
    errors.push('Team attainment cap must be a positive percentage.')
  }
  if (isFiniteNumber(config.teamThresholdPct) && isFiniteNumber(config.teamCapPct) && config.teamCapPct <= config.teamThresholdPct) {
    errors.push('Team attainment cap must be above the eligibility threshold.')
  }
  if (!isFiniteNumber(config.defaultTeamAttainmentPct) || config.defaultTeamAttainmentPct < 0) {
    errors.push('Default team attainment must be a non-negative percentage.')
  }
  if (!isFiniteNumber(config.tolerance) || config.tolerance < 0) {
    errors.push('Calculation tolerance must be a non-negative dollar amount.')
  }
  return errors
}

/** Finds the accelerator bracket that applies to an unrounded attainment percentage. */
export function findBracket(attainmentPct: number, brackets: AcceleratorBracket[]): AcceleratorBracket {
  const value = Number.isFinite(attainmentPct) && attainmentPct > 0 ? attainmentPct : 0
  const sorted = [...brackets].sort((a, b) => a.minPct - b.minPct)
  for (const b of sorted) {
    if (value >= b.minPct && (b.maxPct === null || value < b.maxPct)) return b
  }
  // Attainment below the first bracket earns nothing.
  return { minPct: 0, maxPct: sorted[0]?.minPct ?? null, multiplierPct: 0 }
}

export function cycleOtcFor(config: CommissionConfig, cycle: Cycle): number {
  return config.cycleOtc[cycle - 1] ?? 0
}

export function individualOtcFor(config: CommissionConfig, cycle: Cycle): number {
  return (cycleOtcFor(config, cycle) * config.individualWeightPct) / 100
}

export function teamOtcFor(config: CommissionConfig, cycle: Cycle): number {
  return (cycleOtcFor(config, cycle) * config.teamWeightPct) / 100
}

export function describeBracket(b: AcceleratorBracket): string {
  if (b.maxPct === null) return `${b.minPct}% and above`
  if (b.minPct === 0) return `Below ${b.maxPct}%`
  return `${b.minPct}% – ${(b.maxPct - 0.01).toFixed(2)}%`
}
