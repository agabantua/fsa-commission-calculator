import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, cloneConfig, findBracket, type CommissionConfig } from './config'
import { calcTeam, calculateForward, maxTeamCommission } from './forward'

const cfg = DEFAULT_CONFIG

function forward(overrides: Partial<Parameters<typeof calculateForward>[0]>, config: CommissionConfig = cfg) {
  const result = calculateForward(
    { cycle: 1, primaryTarget: 100, primaryActual: 100, ...overrides },
    config,
  )
  if (!result.ok) throw new Error(result.errors.join('; '))
  return result
}

describe('Scenario 2 — forward calculation', () => {
  it('target 100, actual 150, team 100% → $26,000', () => {
    const r = forward({ primaryTarget: 100, primaryActual: 150, teamAttainmentPct: 100 })
    expect(r.individual.attainmentPct).toBeCloseTo(150, 9)
    expect(r.individual.acceleratorPct).toBe(200)
    expect(r.individual.commission).toBe(24000)
    expect(r.team.commission).toBe(2000)
    expect(r.standardCommission).toBe(26000)
    expect(r.totalGross).toBe(26000)
    expect(r.varianceNe).toBe(50)
  })
})

describe('Scenario 3 — accelerator boundaries (unrounded attainment)', () => {
  const cases: Array<[number, number]> = [
    [79.99, 0],
    [80, 50],
    [89.99, 50],
    [90, 75],
    [99.99, 75],
    [100, 100],
    [104.99, 100],
    [105, 110],
    [114.99, 110],
    [115, 120],
    [124.99, 120],
    [125, 130],
    [134.99, 130],
    [135, 140],
    [149.99, 140],
    [150, 200],
    [300, 200],
  ]
  for (const [att, mult] of cases) {
    it(`${att}% → ${mult}%`, () => {
      expect(findBracket(att, cfg.brackets).multiplierPct).toBe(mult)
    })
  }

  it('uses unrounded attainment: 14999/10000 is 149.99%, not 150%', () => {
    const r = forward({ primaryTarget: 10000, primaryActual: 14999, teamAttainmentPct: 100 })
    expect(r.individual.acceleratorPct).toBe(140)
    const r2 = forward({ primaryTarget: 10000, primaryActual: 15000, teamAttainmentPct: 100 })
    expect(r2.individual.acceleratorPct).toBe(200)
  })

  it('74 target: 110 NE is 148.65% (140%), 111 NE is 150% (200%)', () => {
    expect(forward({ primaryTarget: 74, primaryActual: 110 }).individual.acceleratorPct).toBe(140)
    expect(forward({ primaryTarget: 74, primaryActual: 111 }).individual.acceleratorPct).toBe(200)
  })

  it('negative or zero attainment earns nothing', () => {
    expect(forward({ primaryActual: 0 }).individual.commission).toBe(0)
  })
})

describe('team commission', () => {
  it('pays nothing at or below the 80% threshold', () => {
    expect(calcTeam(80, cfg, 1).commission).toBe(0)
    expect(calcTeam(79.99, cfg, 1).commission).toBe(0)
    expect(calcTeam(0, cfg, 1).commission).toBe(0)
  })
  it('pays proportionally above the threshold', () => {
    expect(calcTeam(80.01, cfg, 1).commission).toBe(1600.2)
    expect(calcTeam(100, cfg, 1).commission).toBe(2000)
    expect(calcTeam(80.423, cfg, 1).commission).toBe(1608.46)
  })
  it('caps at 120% → $2,400', () => {
    expect(calcTeam(120, cfg, 1).commission).toBe(2400)
    expect(calcTeam(150, cfg, 1).commission).toBe(2400)
    expect(calcTeam(150, cfg, 1).appliedAttainmentPct).toBe(120)
    expect(maxTeamCommission(cfg, 1)).toBe(2400)
  })
  it('respects a configurable threshold', () => {
    const c = cloneConfig(cfg)
    c.teamThresholdPct = 90
    expect(calcTeam(85, c, 1).commission).toBe(0)
    expect(calcTeam(90.01, c, 1).commission).toBe(1800.2)
  })
})

describe('forward calculator — unknown team attainment', () => {
  it('reports a range and the default assumption', () => {
    const r = forward({ primaryTarget: 100, primaryActual: 150 })
    expect(r.teamKnown).toBe(false)
    expect(r.teamRange).toEqual({ min: 0, max: 2400, maxAttainmentPct: 120, defaultAttainmentPct: 100, defaultEstimate: 2000 })
    expect(r.totalRange).toEqual({ min: 24000, max: 26400 })
    expect(r.totalGross).toBe(26000)
  })
})

describe('forward calculator — intakes, adjustments and additional payments', () => {
  it('combines primary and secondary intake figures', () => {
    const r = forward({ primaryTarget: 60, secondaryTarget: 40, primaryActual: 90, secondaryActual: 60, teamAttainmentPct: 100 })
    expect(r.combinedTarget).toBe(100)
    expect(r.combinedActual).toBe(150)
    expect(r.individual.commission).toBe(24000)
  })
  it('applies a target adjustment', () => {
    const r = forward({ primaryTarget: 113, primaryActual: 167, targetAdjustment: -1, teamAttainmentPct: 100 })
    expect(r.adjustedTarget).toBe(112)
    expect(r.individual.attainmentPct).toBeCloseTo(149.107142857, 6)
    expect(r.individual.acceleratorPct).toBe(140)
  })
  it('adds additional payments without accelerators', () => {
    const r = forward({ primaryTarget: 100, primaryActual: 150, teamAttainmentPct: 100, additionalPayments: 500 })
    expect(r.standardCommission).toBe(26000)
    expect(r.additionalPayments).toBe(500)
    expect(r.totalGross).toBe(26500)
    expect(r.individual.attainmentPct).toBe(150)
  })
  it('allows negative additional payments (retrospective adjustments)', () => {
    const r = forward({ primaryTarget: 100, primaryActual: 150, teamAttainmentPct: 100, additionalPayments: -250.5 })
    expect(r.totalGross).toBe(25749.5)
  })
})

describe('forward calculator — calculation models and cap', () => {
  it('direct model pays accelerator × individual OTC', () => {
    const c = cloneConfig(cfg)
    c.individualModel = 'direct'
    const r = forward({ primaryTarget: 100, primaryActual: 150, teamAttainmentPct: 100 }, c)
    expect(r.individual.commission).toBe(16000)
    expect(r.totalGross).toBe(18000)
    const r2 = forward({ primaryTarget: 100, primaryActual: 85, teamAttainmentPct: 100 }, c)
    expect(r2.individual.commission).toBe(4000)
  })
  it('applies an individual payout cap', () => {
    const c = cloneConfig(cfg)
    c.individualCapPct = 200
    const r = forward({ primaryTarget: 100, primaryActual: 150, teamAttainmentPct: 100 }, c)
    expect(r.individual.uncapped).toBe(24000)
    expect(r.individual.commission).toBe(16000)
    expect(r.individual.capApplied).toBe(true)
    expect(r.warnings).toContain('Individual payout cap applied.')
  })
  it('uses per-cycle OTC allocations', () => {
    const c = cloneConfig(cfg)
    c.cycleOtc = [8000, 10000, 12000]
    expect(forward({ cycle: 3, primaryTarget: 100, primaryActual: 100, teamAttainmentPct: 100 }, c).individual.commission).toBe(9600)
    expect(forward({ cycle: 1, primaryTarget: 100, primaryActual: 100, teamAttainmentPct: 100 }, c).team.commission).toBe(1600)
  })
})

describe('forward calculator — validation', () => {
  it('rejects a zero target', () => {
    const r = calculateForward({ cycle: 1, primaryTarget: 0, primaryActual: 10 }, cfg)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]).toMatch(/greater than zero/)
  })
  it('rejects an adjustment that zeroes the target', () => {
    const r = calculateForward({ cycle: 1, primaryTarget: 5, primaryActual: 10, targetAdjustment: -5 }, cfg)
    expect(r.ok).toBe(false)
  })
  it('rejects negative enrolments and invalid percentages', () => {
    expect(calculateForward({ cycle: 1, primaryTarget: 100, primaryActual: -1 }, cfg).ok).toBe(false)
    expect(calculateForward({ cycle: 1, primaryTarget: 100, primaryActual: 10, teamAttainmentPct: -5 }, cfg).ok).toBe(false)
    expect(calculateForward({ cycle: 1, primaryTarget: 100, primaryActual: 10, teamAttainmentPct: Number.NaN }, cfg).ok).toBe(false)
    expect(calculateForward({ cycle: 1, primaryTarget: 100, primaryActual: 10, teamAttainmentPct: 5000 }, cfg).ok).toBe(false)
  })
})
