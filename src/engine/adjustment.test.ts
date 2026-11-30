import { describe, expect, it } from 'vitest'
import { analyseTargetAdjustments } from './adjustment'
import { DEFAULT_CONFIG, cloneConfig } from './config'

const cfg = DEFAULT_CONFIG

describe('target adjustment analysis', () => {
  it('finds target 112 / 167 NE for a reported 149.10% against target 113', () => {
    const r = analyseTargetAdjustments({ originalTarget: 113, reportedAttainmentPct: 149.1, reportedDecimals: 2 }, cfg)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const row = r.rows.find((x) => x.adjustment === -1)!
    expect(row.adjustedTarget).toBe(112)
    expect(row.actualNe).toBe(167)
    expect(row.recalculatedPct).toBeCloseTo(149.107142857, 6)
    expect(row.status).toBe('truncated')
    expect(r.matches.some((m) => m.adjustment === -1)).toBe(true)
    // Rounding method in settings is "round", so truncation is not the configured method.
    expect(row.matchesConfiguredRounding).toBe(false)
  })

  it('reports an exact match for the original target when figures reconcile', () => {
    const r = analyseTargetAdjustments({ originalTarget: 74, reportedAttainmentPct: 150, reportedDecimals: 2 }, cfg)
    if (!r.ok) throw new Error()
    expect(r.original?.status).toBe('exact')
    expect(r.original?.actualNe).toBe(111)
    expect(r.notes[0]).toMatch(/already reconciles/)
  })

  it('honours the configured rounding method', () => {
    const c = cloneConfig(cfg)
    c.roundingMethod = 'floor'
    const r = analyseTargetAdjustments({ originalTarget: 113, reportedAttainmentPct: 149.1, reportedDecimals: 2 }, c)
    if (!r.ok) throw new Error()
    expect(r.rows.find((x) => x.adjustment === -1)?.matchesConfiguredRounding).toBe(true)
  })

  it('uses a known actual NE when supplied', () => {
    const r = analyseTargetAdjustments({ originalTarget: 113, reportedAttainmentPct: 149.1, knownActualNe: 167 }, cfg)
    if (!r.ok) throw new Error()
    expect(r.rows.every((x) => x.actualNe === 167)).toBe(true)
    expect(r.rows.find((x) => x.adjustment === 0)?.status).toBe('inconsistent')
  })

  it('tests the full ±range and skips non-positive targets', () => {
    const r = analyseTargetAdjustments({ originalTarget: 3, reportedAttainmentPct: 100, range: 5 }, cfg)
    if (!r.ok) throw new Error()
    expect(r.rows.map((x) => x.adjustedTarget)).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('validates inputs', () => {
    expect(analyseTargetAdjustments({ originalTarget: 0, reportedAttainmentPct: 100 }, cfg).ok).toBe(false)
    expect(analyseTargetAdjustments({ originalTarget: 10, reportedAttainmentPct: -1 }, cfg).ok).toBe(false)
  })
})
