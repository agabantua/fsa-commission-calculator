import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, cloneConfig } from './config'
import { calculateReverse } from './reverse'

const cfg = DEFAULT_CONFIG

function reverse(overrides: Partial<Parameters<typeof calculateReverse>[0]>, config = cfg) {
  const r = calculateReverse({ cycle: 1, grossPayment: 0, primaryTarget: 100, ...overrides }, config)
  if (!r.ok) throw new Error(r.errors.join('; '))
  return r
}

describe('Scenario 1 — reverse calculation, team attainment unknown', () => {
  it('target 74, $25,608.46 → 111 NE, 150%, 200%, implied team 80.423%', () => {
    const r = reverse({ grossPayment: 25608.46, primaryTarget: 74 })
    expect(r.mode).toBe('team-unknown')
    expect(r.unique).toBe(true)
    expect(r.best).not.toBeNull()
    const b = r.best!
    expect(b.neMin).toBe(111)
    expect(b.attainmentMinPct).toBeCloseTo(150, 9)
    expect(b.acceleratorPct).toBe(200)
    expect(b.individualCommission).toBe(24000)
    expect(b.impliedTeamCommission).toBe(1608.46)
    expect(b.impliedTeamAttainmentPct).toBeCloseTo(80.423, 6)
    expect(b.reconstructedTotal).toBe(25608.46)
    expect(b.difference).toBe(0)
    expect(b.teamStatus).toBe('eligible')
    expect(r.candidates).toHaveLength(1)
    expect(r.nearest).toHaveLength(0)
  })

  it('does not assume an accelerator before verifying the bracket', () => {
    // 110 NE is 148.65% (140%): $16,648.65 individual; implied team would exceed the cap.
    const r = reverse({ grossPayment: 25608.46, primaryTarget: 74 })
    expect(r.candidates.every((c) => c.neMin !== 110)).toBe(true)
  })
})

describe('reverse calculation — team attainment known', () => {
  it('reconciles Scenario 2 in reverse and verifies with the forward calculator', () => {
    const r = reverse({ grossPayment: 26000, primaryTarget: 100, teamAttainmentPct: 100 })
    expect(r.mode).toBe('team-known')
    expect(r.unique).toBe(true)
    expect(r.best?.neMin).toBe(150)
    expect(r.best?.impliedTeamCommission).toBe(2000)
    expect(r.best?.teamStatus).toBe('known')
    expect(r.verification?.totalGross).toBe(26000)
    expect(r.verification?.individual.commission).toBe(24000)
  })

  it('deducts additional payments before reverse-engineering', () => {
    const r = reverse({ grossPayment: 26500, primaryTarget: 100, teamAttainmentPct: 100, additionalPayments: 500 })
    expect(r.adjustedCommission).toBe(26000)
    expect(r.best?.neMin).toBe(150)
    expect(r.best?.reconstructedTotal).toBe(26500)
    expect(r.best?.difference).toBe(0)
  })

  it('reports nearest scenarios and flags the discrepancy when nothing reconciles', () => {
    const r = reverse({ grossPayment: 25000, primaryTarget: 100, teamAttainmentPct: 100 })
    expect(r.candidates).toHaveLength(0)
    expect(r.best).toBeNull()
    expect(r.nearest.length).toBeGreaterThan(0)
    expect(r.warnings.some((w) => /does not reconcile|reconciles exactly/.test(w))).toBe(true)
    const closest = [...r.nearest].sort((a, b) => Math.abs(a.difference) - Math.abs(b.difference))[0]
    expect(closest.difference).not.toBe(0)
  })

  it('treats team attainment at or below the threshold as $0 team commission', () => {
    const r = reverse({ grossPayment: 24000, primaryTarget: 100, teamAttainmentPct: 80 })
    expect(r.best?.neMin).toBe(150)
    expect(r.best?.impliedTeamCommission).toBe(0)
  })
})

describe('reverse calculation — team attainment unknown', () => {
  it('rejects implied team commission above the cap', () => {
    // 150 NE → $24,000 individual; $27,000 would require $3,000 team (> $2,400 cap).
    const r = reverse({ grossPayment: 27000, primaryTarget: 100 })
    expect(r.candidates.every((c) => c.neMin !== 150)).toBe(true)
  })

  it('rejects implied team commission at or below the threshold amount', () => {
    // 150 NE → $24,000; $25,600 would require exactly $1,600 (80%), not payable.
    const r = reverse({ grossPayment: 25600, primaryTarget: 100 })
    expect(r.candidates.find((c) => c.neMin === 150)).toBeUndefined()
    const r2 = reverse({ grossPayment: 25600.01, primaryTarget: 100 })
    expect(r2.candidates.find((c) => c.neMin === 150)?.teamStatus).toBe('eligible')
  })

  it('accepts a payment that reconciles with no team commission', () => {
    const r = reverse({ grossPayment: 24000, primaryTarget: 100 })
    const c150 = r.candidates.find((c) => c.neMin === 150)
    expect(c150?.teamStatus).toBe('none')
    expect(c150?.impliedTeamCommission).toBe(0)
  })

  it('presents multiple candidates when more than one outcome reconciles', () => {
    // $11,000: 110 NE → 8000×1.10×1.10 = $9,680 + $1,320 team? (below threshold → invalid)
    // Construct a case with two valid answers: 100 NE → $8,000 + $2,000 (100%);
    // 90 NE → 8000 × 0.9 × 0.75 = $5,400, needs $4,600 (> cap, invalid).
    // 101 NE → 8000 × 1.01 × 1 = $8,080 + $1,920 (96%) valid. So $10,000 has ≥ 2 candidates.
    const r = reverse({ grossPayment: 10000, primaryTarget: 100 })
    expect(r.candidates.length).toBeGreaterThan(1)
    expect(r.unique).toBe(false)
    expect(r.best).toBeNull()
    expect(r.candidates.map((c) => c.neMin)).toContain(100)
    expect(r.candidates.map((c) => c.neMin)).toContain(101)
    expect(r.notes.some((n) => /More than one/.test(n))).toBe(true)
  })

  it('narrows candidates with a known individual attainment', () => {
    const r = reverse({ grossPayment: 10000, primaryTarget: 100, individualAttainmentPct: 101 })
    expect(r.candidates).toHaveLength(1)
    expect(r.best?.neMin).toBe(101)
  })

  it('groups consecutive enrolment counts with identical outcomes', () => {
    const c = cloneConfig(cfg)
    c.individualModel = 'direct'
    // Direct model: every NE at or above 150% pays $16,000; $18,000 implies $2,000 team.
    const r = reverse({ grossPayment: 18000, primaryTarget: 100 }, c)
    const top = r.candidates.find((g) => g.acceleratorPct === 200)
    expect(top).toBeDefined()
    expect(top!.neMin).toBe(150)
    expect(top!.neMax).toBeGreaterThan(150)
    expect(r.unique).toBe(false)
  })

  it('notes the $0 additional payment assumption when unknown', () => {
    const r = reverse({ grossPayment: 25608.46, primaryTarget: 74, additionalPaymentsKnown: false })
    expect(r.notes.some((n) => /assumes \$0/.test(n))).toBe(true)
    const known = reverse({ grossPayment: 25608.46, primaryTarget: 74, additionalPayments: 0, additionalPaymentsKnown: true })
    expect(known.notes.some((n) => /assumes \$0/.test(n))).toBe(false)
  })
})

describe('reverse calculation — validation', () => {
  it('rejects negative payments and zero targets', () => {
    expect(calculateReverse({ cycle: 1, grossPayment: -1, primaryTarget: 100 }, cfg).ok).toBe(false)
    expect(calculateReverse({ cycle: 1, grossPayment: 100, primaryTarget: 0 }, cfg).ok).toBe(false)
    expect(calculateReverse({ cycle: 1, grossPayment: Number.NaN, primaryTarget: 100 }, cfg).ok).toBe(false)
  })
  it('rejects bonuses larger than the gross payment', () => {
    const r = calculateReverse({ cycle: 1, grossPayment: 100, primaryTarget: 100, additionalPayments: 200 }, cfg)
    expect(r.ok).toBe(false)
  })
  it('handles a $0 payment (all low-attainment counts reconcile)', () => {
    const r = reverse({ grossPayment: 0, primaryTarget: 100 })
    expect(r.candidates).toHaveLength(1)
    expect(r.candidates[0].neMin).toBe(0)
    expect(r.candidates[0].neMax).toBe(79)
    expect(r.candidates[0].acceleratorPct).toBe(0)
  })
})
