import {
  cycleOtcFor,
  findBracket,
  individualOtcFor,
  isFiniteNumber,
  teamOtcFor,
  type AcceleratorBracket,
  type CommissionConfig,
  type Cycle,
} from './config'
import { roundCents } from './money'

export interface ForwardInput {
  cycle: Cycle
  primaryTarget: number
  secondaryTarget?: number | null
  primaryActual: number
  secondaryActual?: number | null
  /** Whole-number adjustment applied to the combined target (may be negative). */
  targetAdjustment?: number | null
  /** Team attainment in percent; null or undefined means unknown. */
  teamAttainmentPct?: number | null
  /** Total bonus and discretionary payments in AUD (not subject to accelerators). */
  additionalPayments?: number | null
}

export interface IndividualCalc {
  attainmentPct: number
  bracket: AcceleratorBracket
  acceleratorPct: number
  /** Before any payout cap. */
  uncapped: number
  commission: number
  capApplied: boolean
  capAmount: number | null
}

export interface TeamCalc {
  attainmentPct: number
  /** Attainment after applying the cap (percent). */
  appliedAttainmentPct: number
  eligible: boolean
  commission: number
}

export interface TeamRange {
  min: number
  max: number
  /** Team attainment that produces `max` (the cap). */
  maxAttainmentPct: number
  defaultAttainmentPct: number
  defaultEstimate: number
}

export interface ForwardSuccess {
  ok: true
  cycle: Cycle
  cycleOtc: number
  individualOtc: number
  teamOtc: number
  combinedTarget: number
  targetAdjustment: number
  adjustedTarget: number
  combinedActual: number
  /** Enrolments above (positive) or below (negative) the adjusted target. */
  varianceNe: number
  individual: IndividualCalc
  teamKnown: boolean
  team: TeamCalc
  /** Present only when team attainment is unknown. */
  teamRange: TeamRange | null
  standardCommission: number
  additionalPayments: number
  totalGross: number
  /** Present only when team attainment is unknown. */
  totalRange: { min: number; max: number } | null
  warnings: string[]
}

export interface CalcFailure {
  ok: false
  errors: string[]
}

export type ForwardResult = ForwardSuccess | CalcFailure

/** Individual commission for a given attainment, under the configured model. */
export function calcIndividual(attainmentPct: number, config: CommissionConfig, cycle: Cycle): IndividualCalc {
  const individualOtc = individualOtcFor(config, cycle)
  const bracket = findBracket(attainmentPct, config.brackets)
  const acceleratorPct = bracket.multiplierPct
  let uncapped: number
  if (config.individualModel === 'direct') {
    uncapped = (individualOtc * acceleratorPct) / 100
  } else {
    uncapped = ((individualOtc * Math.max(attainmentPct, 0)) / 100) * (acceleratorPct / 100)
  }
  uncapped = roundCents(uncapped)
  const capAmount = config.individualCapPct === null ? null : roundCents((individualOtc * config.individualCapPct) / 100)
  const capApplied = capAmount !== null && uncapped > capAmount
  const commission = capApplied && capAmount !== null ? capAmount : uncapped
  return { attainmentPct, bracket, acceleratorPct, uncapped, commission, capApplied, capAmount }
}

/** Team commission for a given team attainment. */
export function calcTeam(teamAttainmentPct: number, config: CommissionConfig, cycle: Cycle): TeamCalc {
  const teamOtc = teamOtcFor(config, cycle)
  const eligible = teamAttainmentPct > config.teamThresholdPct
  const appliedAttainmentPct = Math.min(Math.max(teamAttainmentPct, 0), config.teamCapPct)
  const commission = eligible ? roundCents((teamOtc * appliedAttainmentPct) / 100) : 0
  return { attainmentPct: teamAttainmentPct, appliedAttainmentPct, eligible, commission }
}

/** Maximum achievable team commission for the cycle. */
export function maxTeamCommission(config: CommissionConfig, cycle: Cycle): number {
  return roundCents((teamOtcFor(config, cycle) * config.teamCapPct) / 100)
}

/** Team commission earned at exactly the eligibility threshold (not payable; the boundary). */
export function thresholdTeamCommission(config: CommissionConfig, cycle: Cycle): number {
  return roundCents((teamOtcFor(config, cycle) * config.teamThresholdPct) / 100)
}

function num(value: number | null | undefined): number {
  return isFiniteNumber(value) ? value : 0
}

export function validateForwardInput(input: ForwardInput): string[] {
  const errors: string[] = []
  const optionalNonNegative: Array<[string, number | null | undefined]> = [
    ['Primary intake target', input.primaryTarget],
    ['Secondary intake target', input.secondaryTarget],
    ['Primary intake actual NE', input.primaryActual],
    ['Secondary intake actual NE', input.secondaryActual],
  ]
  for (const [label, value] of optionalNonNegative) {
    if (value === null || value === undefined) continue
    if (!isFiniteNumber(value)) errors.push(`${label} must be a number.`)
    else if (value < 0) errors.push(`${label} cannot be negative.`)
  }
  if (input.targetAdjustment !== null && input.targetAdjustment !== undefined && !isFiniteNumber(input.targetAdjustment)) {
    errors.push('Target adjustment must be a whole number.')
  }
  if (input.teamAttainmentPct !== null && input.teamAttainmentPct !== undefined) {
    if (!isFiniteNumber(input.teamAttainmentPct)) errors.push('Team attainment must be a number.')
    else if (input.teamAttainmentPct < 0) errors.push('Team attainment cannot be negative.')
    else if (input.teamAttainmentPct > 1000) errors.push('Team attainment above 1000% is not a valid percentage.')
  }
  if (input.additionalPayments !== null && input.additionalPayments !== undefined && !isFiniteNumber(input.additionalPayments)) {
    errors.push('Additional payments must be a number.')
  }
  const adjustedTarget = num(input.primaryTarget) + num(input.secondaryTarget) + num(input.targetAdjustment)
  if (adjustedTarget <= 0 && errors.length === 0) {
    errors.push('The adjusted enrolment target must be greater than zero.')
  }
  return errors
}

export function calculateForward(input: ForwardInput, config: CommissionConfig): ForwardResult {
  const errors = validateForwardInput(input)
  if (errors.length) return { ok: false, errors }

  const warnings: string[] = []
  const cycle = input.cycle
  const cycleOtc = cycleOtcFor(config, cycle)
  const individualOtc = individualOtcFor(config, cycle)
  const teamOtc = teamOtcFor(config, cycle)

  const combinedTarget = num(input.primaryTarget) + num(input.secondaryTarget)
  const targetAdjustment = num(input.targetAdjustment)
  const adjustedTarget = combinedTarget + targetAdjustment
  const combinedActual = num(input.primaryActual) + num(input.secondaryActual)
  const attainmentPct = (combinedActual / adjustedTarget) * 100
  const varianceNe = combinedActual - adjustedTarget

  const individual = calcIndividual(attainmentPct, config, cycle)
  if (individual.capApplied) warnings.push('Individual payout cap applied.')

  const teamKnown = isFiniteNumber(input.teamAttainmentPct)
  const teamAttainmentPct = teamKnown ? (input.teamAttainmentPct as number) : config.defaultTeamAttainmentPct
  const team = calcTeam(teamAttainmentPct, config, cycle)
  if (teamKnown && !team.eligible) {
    warnings.push(`Team attainment does not exceed the ${config.teamThresholdPct}% eligibility threshold, so no team commission is payable.`)
  }
  if (teamKnown && team.attainmentPct > config.teamCapPct) {
    warnings.push(`Team attainment is capped at ${config.teamCapPct}% for commission purposes.`)
  }

  const additionalPayments = roundCents(num(input.additionalPayments))

  let teamRange: TeamRange | null = null
  let totalRange: { min: number; max: number } | null = null
  if (!teamKnown) {
    const max = maxTeamCommission(config, cycle)
    teamRange = {
      min: 0,
      max,
      maxAttainmentPct: config.teamCapPct,
      defaultAttainmentPct: config.defaultTeamAttainmentPct,
      defaultEstimate: team.commission,
    }
    totalRange = {
      min: roundCents(individual.commission + additionalPayments),
      max: roundCents(individual.commission + max + additionalPayments),
    }
  }

  const standardCommission = roundCents(individual.commission + team.commission)
  const totalGross = roundCents(standardCommission + additionalPayments)

  return {
    ok: true,
    cycle,
    cycleOtc,
    individualOtc,
    teamOtc,
    combinedTarget,
    targetAdjustment,
    adjustedTarget,
    combinedActual,
    varianceNe,
    individual,
    teamKnown,
    team,
    teamRange,
    standardCommission,
    additionalPayments,
    totalGross,
    totalRange,
    warnings,
  }
}
