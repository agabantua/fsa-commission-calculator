import { individualOtcFor, isFiniteNumber, teamOtcFor, type CommissionConfig, type Cycle } from './config'
import {
  calcIndividual,
  calcTeam,
  calculateForward,
  maxTeamCommission,
  thresholdTeamCommission,
  type CalcFailure,
  type ForwardSuccess,
} from './forward'
import { approxEqual, roundCents, roundTo } from './money'

export interface ReverseInput {
  cycle: Cycle
  /** Reported gross payment in AUD. */
  grossPayment: number
  primaryTarget: number
  secondaryTarget?: number | null
  targetAdjustment?: number | null
  /** Known team attainment in percent; null or undefined means unknown. */
  teamAttainmentPct?: number | null
  /** Known individual attainment in percent; narrows the candidate search. */
  individualAttainmentPct?: number | null
  /** Known bonus and discretionary payments in AUD. */
  additionalPayments?: number | null
  /** False when the user has not supplied additional payments (assumed $0). */
  additionalPaymentsKnown?: boolean
}

export type TeamStatus =
  /** Team commission reconciles to zero: attainment at or below the threshold (or unknown). */
  | 'none'
  /** Team commission implies attainment above the threshold and within the cap. */
  | 'eligible'
  /** Known team attainment supplied; the team commission is fixed. */
  | 'known'
  /** Implied team commission is positive but corresponds to attainment at or below the threshold. */
  | 'below-threshold'
  /** Implied team commission exceeds the maximum payable at the cap. */
  | 'above-cap'
  /** Individual commission alone exceeds the adjusted payment. */
  | 'negative'

export interface ReverseCandidate {
  neMin: number
  neMax: number
  attainmentMinPct: number
  attainmentMaxPct: number
  acceleratorPct: number
  individualCommission: number
  /** The team commission required to reconcile (or the known team commission). */
  impliedTeamCommission: number
  impliedTeamAttainmentPct: number | null
  teamStatus: TeamStatus
  additionalPayments: number
  reconstructedTotal: number
  /** reconstructedTotal − grossPayment. */
  difference: number
  exact: boolean
}

export interface ReverseSuccess {
  ok: true
  mode: 'team-known' | 'team-unknown'
  cycle: Cycle
  cycleOtc: number
  individualOtc: number
  teamOtc: number
  grossPayment: number
  additionalPayments: number
  additionalPaymentsKnown: boolean
  adjustedCommission: number
  combinedTarget: number
  targetAdjustment: number
  adjustedTarget: number
  knownTeamAttainmentPct: number | null
  knownIndividualAttainmentPct: number | null
  /** All candidates that reconcile within tolerance. */
  candidates: ReverseCandidate[]
  /** Nearest scenarios when nothing reconciles. */
  nearest: ReverseCandidate[]
  best: ReverseCandidate | null
  unique: boolean
  /** Forward recalculation of the best candidate (team-known mode only). */
  verification: ForwardSuccess | null
  notes: string[]
  warnings: string[]
}

export type ReverseResult = ReverseSuccess | CalcFailure

function num(value: number | null | undefined): number {
  return isFiniteNumber(value) ? value : 0
}

export function validateReverseInput(input: ReverseInput): string[] {
  const errors: string[] = []
  if (!isFiniteNumber(input.grossPayment)) errors.push('Commission payment amount must be a number.')
  else if (input.grossPayment < 0) errors.push('Commission payment amount cannot be negative.')
  for (const [label, value] of [
    ['Primary intake target', input.primaryTarget],
    ['Secondary intake target', input.secondaryTarget],
  ] as Array<[string, number | null | undefined]>) {
    if (value === null || value === undefined) continue
    if (!isFiniteNumber(value)) errors.push(`${label} must be a number.`)
    else if (value < 0) errors.push(`${label} cannot be negative.`)
  }
  if (input.targetAdjustment !== null && input.targetAdjustment !== undefined && !isFiniteNumber(input.targetAdjustment)) {
    errors.push('Target adjustment must be a whole number.')
  }
  for (const [label, value] of [
    ['Team attainment', input.teamAttainmentPct],
    ['Individual attainment', input.individualAttainmentPct],
  ] as Array<[string, number | null | undefined]>) {
    if (value === null || value === undefined) continue
    if (!isFiniteNumber(value)) errors.push(`${label} must be a number.`)
    else if (value < 0) errors.push(`${label} cannot be negative.`)
    else if (value > 1000) errors.push(`${label} above 1000% is not a valid percentage.`)
  }
  if (input.additionalPayments !== null && input.additionalPayments !== undefined && !isFiniteNumber(input.additionalPayments)) {
    errors.push('Additional payments must be a number.')
  }
  const adjustedTarget = num(input.primaryTarget) + num(input.secondaryTarget) + num(input.targetAdjustment)
  if (adjustedTarget <= 0 && errors.length === 0) errors.push('The adjusted enrolment target must be greater than zero.')
  return errors
}

interface RawCandidate {
  ne: number
  attainmentPct: number
  acceleratorPct: number
  individualCommission: number
  impliedTeamCommission: number
  impliedTeamAttainmentPct: number | null
  teamStatus: TeamStatus
  reconstructedTotal: number
  difference: number
  exact: boolean
}

/** Upper bound for the enrolment search. */
function searchCeiling(adjustedTarget: number, adjustedCommission: number, config: CommissionConfig, cycle: Cycle): number {
  const base = Math.ceil(adjustedTarget * 3) + 5
  if (config.individualModel !== 'multiplier') return Math.max(base, 20)
  const topBracket = config.brackets.reduce((top, b) => (b.multiplierPct > top.multiplierPct ? b : top), config.brackets[0])
  const individualOtc = individualOtcFor(config, cycle)
  const perNe = (individualOtc / adjustedTarget) * (topBracket.multiplierPct / 100)
  if (perNe <= 0) return Math.max(base, 20)
  const needed = Math.ceil((adjustedCommission + 1) / perNe) + 1
  return Math.max(base, Math.min(needed, 100000), 20)
}

/** Groups consecutive enrolment counts with identical outcomes into a single row. */
function groupCandidates(raw: RawCandidate[], additionalPayments: number, tolerance: number): ReverseCandidate[] {
  const groups: ReverseCandidate[] = []
  for (const c of raw) {
    const last = groups[groups.length - 1]
    if (
      last &&
      last.neMax === c.ne - 1 &&
      last.teamStatus === c.teamStatus &&
      last.acceleratorPct === c.acceleratorPct &&
      approxEqual(last.individualCommission, c.individualCommission, tolerance) &&
      approxEqual(last.impliedTeamCommission, c.impliedTeamCommission, tolerance)
    ) {
      last.neMax = c.ne
      last.attainmentMaxPct = c.attainmentPct
      continue
    }
    groups.push({
      neMin: c.ne,
      neMax: c.ne,
      attainmentMinPct: c.attainmentPct,
      attainmentMaxPct: c.attainmentPct,
      acceleratorPct: c.acceleratorPct,
      individualCommission: c.individualCommission,
      impliedTeamCommission: c.impliedTeamCommission,
      impliedTeamAttainmentPct: c.impliedTeamAttainmentPct,
      teamStatus: c.teamStatus,
      additionalPayments,
      reconstructedTotal: c.reconstructedTotal,
      difference: c.difference,
      exact: c.exact,
    })
  }
  return groups
}

export function calculateReverse(input: ReverseInput, config: CommissionConfig): ReverseResult {
  const errors = validateReverseInput(input)
  if (errors.length) return { ok: false, errors }

  const notes: string[] = []
  const warnings: string[] = []
  const cycle = input.cycle
  const individualOtc = individualOtcFor(config, cycle)
  const teamOtc = teamOtcFor(config, cycle)
  const cycleOtc = individualOtc + teamOtc
  const tolerance = config.tolerance

  const grossPayment = roundCents(input.grossPayment)
  const additionalPayments = roundCents(num(input.additionalPayments))
  const additionalPaymentsKnown = input.additionalPaymentsKnown ?? additionalPayments !== 0
  const adjustedCommission = roundCents(grossPayment - additionalPayments)
  if (adjustedCommission < 0) {
    return { ok: false, errors: ['Bonus and discretionary payments exceed the reported gross payment, so no standard commission remains to reverse-engineer.'] }
  }
  if (!additionalPaymentsKnown) {
    notes.push('Additional payments are unknown, so the reverse calculation assumes $0 in bonus and discretionary payments. If bonuses were paid, the estimated enrolment result is overstated.')
  }

  const combinedTarget = num(input.primaryTarget) + num(input.secondaryTarget)
  const targetAdjustment = num(input.targetAdjustment)
  const adjustedTarget = combinedTarget + targetAdjustment
  if (targetAdjustment !== 0) {
    notes.push(`A target adjustment of ${targetAdjustment > 0 ? '+' : ''}${targetAdjustment} has been applied as an assumption. The adjusted target is ${adjustedTarget}.`)
  }

  const teamKnown = isFiniteNumber(input.teamAttainmentPct)
  const knownTeamAttainmentPct = teamKnown ? (input.teamAttainmentPct as number) : null
  const knownIndividualAttainmentPct = isFiniteNumber(input.individualAttainmentPct) ? input.individualAttainmentPct : null

  const ceiling = searchCeiling(adjustedTarget, adjustedCommission, config, cycle)
  let neValues: number[] = []
  for (let ne = 0; ne <= ceiling; ne += 1) neValues.push(ne)

  if (knownIndividualAttainmentPct !== null) {
    const statedRounded = roundTo(knownIndividualAttainmentPct, 2)
    const matching = neValues.filter((ne) => roundTo((ne / adjustedTarget) * 100, 2) === statedRounded)
    if (matching.length) {
      neValues = matching
      notes.push(`Candidates restricted to enrolment counts whose attainment rounds to the stated ${statedRounded.toFixed(2)}%.`)
    } else {
      const nearestNe = Math.round((knownIndividualAttainmentPct / 100) * adjustedTarget)
      neValues = [nearestNe]
      warnings.push(`No whole-number enrolment count produces exactly ${statedRounded.toFixed(2)}% of ${adjustedTarget}. The nearest count (${nearestNe}) has been used; consider the target adjustment analysis.`)
    }
  }

  const maxTeam = maxTeamCommission(config, cycle)
  const thresholdTeam = thresholdTeamCommission(config, cycle)
  const knownTeam = teamKnown ? calcTeam(knownTeamAttainmentPct as number, config, cycle) : null
  if (knownTeam && !knownTeam.eligible) {
    notes.push(`Known team attainment of ${knownTeam.attainmentPct}% does not exceed the ${config.teamThresholdPct}% threshold, so team commission is $0.`)
  }

  const raw: RawCandidate[] = []
  for (const ne of neValues) {
    const attainmentPct = (ne / adjustedTarget) * 100
    const individual = calcIndividual(attainmentPct, config, cycle)
    const base: Omit<RawCandidate, 'impliedTeamCommission' | 'impliedTeamAttainmentPct' | 'teamStatus' | 'reconstructedTotal' | 'difference' | 'exact'> = {
      ne,
      attainmentPct,
      acceleratorPct: individual.acceleratorPct,
      individualCommission: individual.commission,
    }

    if (knownTeam) {
      const reconstructedTotal = roundCents(individual.commission + knownTeam.commission + additionalPayments)
      const difference = roundCents(reconstructedTotal - grossPayment)
      raw.push({
        ...base,
        impliedTeamCommission: knownTeam.commission,
        impliedTeamAttainmentPct: knownTeam.attainmentPct,
        teamStatus: 'known',
        reconstructedTotal,
        difference,
        exact: Math.abs(difference) <= tolerance + 1e-9,
      })
      continue
    }

    const impliedTeam = roundCents(adjustedCommission - individual.commission)
    let teamStatus: TeamStatus
    let impliedTeamAttainmentPct: number | null = null
    let feasibleTeam: number
    if (Math.abs(impliedTeam) <= tolerance + 1e-9) {
      teamStatus = 'none'
      feasibleTeam = 0
    } else if (impliedTeam < 0) {
      teamStatus = 'negative'
      feasibleTeam = 0
    } else if (impliedTeam <= thresholdTeam + 1e-9) {
      teamStatus = 'below-threshold'
      // Nearest payable team commission: nothing, or just above the threshold.
      const justAbove = roundCents(thresholdTeam + 0.01)
      feasibleTeam = impliedTeam - 0 <= justAbove - impliedTeam ? 0 : justAbove
      impliedTeamAttainmentPct = (impliedTeam / teamOtc) * 100
    } else if (impliedTeam > maxTeam + tolerance + 1e-9) {
      teamStatus = 'above-cap'
      feasibleTeam = maxTeam
      impliedTeamAttainmentPct = (impliedTeam / teamOtc) * 100
    } else {
      teamStatus = 'eligible'
      feasibleTeam = Math.min(impliedTeam, maxTeam)
      impliedTeamAttainmentPct = (impliedTeam / teamOtc) * 100
    }
    const exact = teamStatus === 'none' || teamStatus === 'eligible'
    const reconstructedTotal = roundCents(individual.commission + feasibleTeam + additionalPayments)
    const difference = roundCents(reconstructedTotal - grossPayment)
    raw.push({
      ...base,
      impliedTeamCommission: exact ? impliedTeam : feasibleTeam,
      impliedTeamAttainmentPct: exact ? impliedTeamAttainmentPct : feasibleTeam > 0 ? (feasibleTeam / teamOtc) * 100 : null,
      teamStatus,
      reconstructedTotal,
      difference,
      exact,
    })
  }

  const exactRaw = raw.filter((c) => c.exact)
  const candidates = groupCandidates(exactRaw, additionalPayments, tolerance)

  let nearest: ReverseCandidate[] = []
  if (candidates.length === 0) {
    const sorted = [...raw].sort((a, b) => Math.abs(a.difference) - Math.abs(b.difference) || a.ne - b.ne)
    const picked: RawCandidate[] = []
    for (const c of sorted) {
      if (picked.some((p) => approxEqual(p.difference, c.difference, tolerance) && p.acceleratorPct === c.acceleratorPct && p.teamStatus === c.teamStatus)) continue
      picked.push(c)
      if (picked.length >= 5) break
    }
    nearest = groupCandidates(picked.sort((a, b) => a.ne - b.ne), additionalPayments, tolerance)
    warnings.push('No whole-number enrolment count reconciles exactly with the reported payment under the current settings. The nearest valid scenarios are shown; the discrepancy may reflect a target adjustment, an unreported bonus, or a different calculation model.')
  }

  const unique = candidates.length === 1 && candidates[0].neMin === candidates[0].neMax
  const best = unique ? candidates[0] : null

  let verification: ForwardSuccess | null = null
  if (best && teamKnown) {
    const fwd = calculateForward(
      {
        cycle,
        primaryTarget: adjustedTarget,
        primaryActual: best.neMin,
        teamAttainmentPct: knownTeamAttainmentPct,
        additionalPayments,
      },
      config,
    )
    if (fwd.ok) verification = fwd
  }

  if (candidates.length > 1) {
    notes.push('More than one enrolment outcome reconciles with the reported payment. Supplying team attainment or individual attainment will narrow the result.')
  }

  return {
    ok: true,
    mode: teamKnown ? 'team-known' : 'team-unknown',
    cycle,
    cycleOtc,
    individualOtc,
    teamOtc,
    grossPayment,
    additionalPayments,
    additionalPaymentsKnown,
    adjustedCommission,
    combinedTarget,
    targetAdjustment,
    adjustedTarget,
    knownTeamAttainmentPct,
    knownIndividualAttainmentPct,
    candidates,
    nearest,
    best,
    unique,
    verification,
    notes,
    warnings,
  }
}
