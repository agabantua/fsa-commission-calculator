import { isFiniteNumber, type CommissionConfig } from './config'
import { roundTo } from './money'

export interface AdjustmentInput {
  originalTarget: number
  /** Attainment as reported, in percent. */
  reportedAttainmentPct: number
  /** Decimal places present in the reported figure (drives the rounding comparison). */
  reportedDecimals?: number
  /** Known actual enrolments, if any; otherwise the most plausible count is inferred. */
  knownActualNe?: number | null
  /** Maximum adjustment to test in each direction (default 5). */
  range?: number
}

export type MatchStatus = 'exact' | 'rounded' | 'truncated' | 'ceiling' | 'inconsistent'

export interface AdjustmentRow {
  adjustment: number
  adjustedTarget: number
  actualNe: number
  recalculatedPct: number
  /** recalculatedPct − reportedAttainmentPct. */
  differencePct: number
  status: MatchStatus
  /** True when the figures match under the rounding method chosen in settings. */
  matchesConfiguredRounding: boolean
}

export interface AdjustmentSuccess {
  ok: true
  rows: AdjustmentRow[]
  /** Rows that match exactly or under a plausible rounding method. */
  matches: AdjustmentRow[]
  /** The row with no adjustment, for reference. */
  original: AdjustmentRow | null
  notes: string[]
}

export type AdjustmentResult = AdjustmentSuccess | { ok: false; errors: string[] }

const STATUS_RANK: Record<MatchStatus, number> = { exact: 0, rounded: 1, truncated: 2, ceiling: 3, inconsistent: 4 }

export const STATUS_LABELS: Record<MatchStatus, string> = {
  exact: 'Exact match',
  rounded: 'Matches when rounded',
  truncated: 'Matches when truncated',
  ceiling: 'Matches when rounded up',
  inconsistent: 'Inconsistent',
}

function classify(recalculatedPct: number, reportedPct: number, decimals: number): MatchStatus {
  if (Math.abs(recalculatedPct - reportedPct) < 1e-9) return 'exact'
  const reported = roundTo(reportedPct, decimals)
  if (roundTo(recalculatedPct, decimals, 'round') === reported) return 'rounded'
  if (roundTo(recalculatedPct, decimals, 'floor') === reported) return 'truncated'
  if (roundTo(recalculatedPct, decimals, 'ceil') === reported) return 'ceiling'
  return 'inconsistent'
}

function methodMatches(status: MatchStatus, config: CommissionConfig): boolean {
  if (status === 'exact') return true
  if (config.roundingMethod === 'round') return status === 'rounded'
  if (config.roundingMethod === 'floor') return status === 'truncated'
  return status === 'ceiling'
}

export function analyseTargetAdjustments(input: AdjustmentInput, config: CommissionConfig): AdjustmentResult {
  const errors: string[] = []
  if (!isFiniteNumber(input.originalTarget) || input.originalTarget <= 0) errors.push('Original target must be greater than zero.')
  if (!isFiniteNumber(input.reportedAttainmentPct) || input.reportedAttainmentPct < 0) errors.push('Reported attainment must be a non-negative percentage.')
  if (input.knownActualNe !== null && input.knownActualNe !== undefined && (!isFiniteNumber(input.knownActualNe) || input.knownActualNe < 0)) {
    errors.push('Actual enrolments must be a non-negative whole number.')
  }
  if (errors.length) return { ok: false, errors }

  const range = Math.max(0, Math.min(Math.floor(input.range ?? 5), 50))
  const decimals = Math.max(0, Math.min(input.reportedDecimals ?? 2, 6))
  const reported = input.reportedAttainmentPct
  const rows: AdjustmentRow[] = []
  const notes: string[] = []

  for (let adjustment = -range; adjustment <= range; adjustment += 1) {
    const adjustedTarget = input.originalTarget + adjustment
    if (adjustedTarget <= 0) continue
    let neCandidates: number[]
    if (isFiniteNumber(input.knownActualNe)) {
      neCandidates = [Math.round(input.knownActualNe)]
    } else {
      const centre = Math.round((reported / 100) * adjustedTarget)
      neCandidates = [centre - 1, centre, centre + 1].filter((n) => n >= 0)
    }
    let bestRow: AdjustmentRow | null = null
    for (const actualNe of neCandidates) {
      const recalculatedPct = (actualNe / adjustedTarget) * 100
      const status = classify(recalculatedPct, reported, decimals)
      const row: AdjustmentRow = {
        adjustment,
        adjustedTarget,
        actualNe,
        recalculatedPct,
        differencePct: recalculatedPct - reported,
        status,
        matchesConfiguredRounding: methodMatches(status, config),
      }
      if (
        !bestRow ||
        STATUS_RANK[row.status] < STATUS_RANK[bestRow.status] ||
        (STATUS_RANK[row.status] === STATUS_RANK[bestRow.status] && Math.abs(row.differencePct) < Math.abs(bestRow.differencePct))
      ) {
        bestRow = row
      }
    }
    if (bestRow) rows.push(bestRow)
  }

  const matches = rows.filter((r) => r.status !== 'inconsistent')
  const original = rows.find((r) => r.adjustment === 0) ?? null
  if (original && original.status !== 'inconsistent') {
    notes.push('The original target already reconciles with the reported attainment; no adjustment is required.')
  } else if (matches.length) {
    notes.push('One or more target adjustments reconcile the reported attainment. Any adjustment applied is an assumption and should be confirmed before use.')
  } else {
    notes.push(`No target adjustment within ±${range} reconciles the reported attainment with a whole-number enrolment count.`)
  }

  return { ok: true, rows, matches, original, notes }
}
