import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG, cloneConfig, describeBracket, validateConfig } from './config'
import { decimalsIn, formatAUD, formatPct, roundCents, roundTo } from './money'

describe('config validation', () => {
  it('accepts the defaults', () => {
    expect(validateConfig(DEFAULT_CONFIG)).toEqual([])
  })
  it('flags weightings that do not sum to 100%', () => {
    const c = cloneConfig(DEFAULT_CONFIG)
    c.individualWeightPct = 70
    expect(validateConfig(c)).toContain('Individual and team weightings must add up to 100%.')
  })
  it('flags gaps between brackets', () => {
    const c = cloneConfig(DEFAULT_CONFIG)
    c.brackets[1].maxPct = 89
    expect(validateConfig(c).some((e) => /ends at 89%/.test(e))).toBe(true)
  })
  it('flags a cap at or below the threshold', () => {
    const c = cloneConfig(DEFAULT_CONFIG)
    c.teamCapPct = 80
    expect(validateConfig(c)).toContain('Team attainment cap must be above the eligibility threshold.')
  })
  it('describes brackets', () => {
    expect(describeBracket(DEFAULT_CONFIG.brackets[0])).toBe('Below 80%')
    expect(describeBracket(DEFAULT_CONFIG.brackets[1])).toBe('80% – 89.99%')
    expect(describeBracket(DEFAULT_CONFIG.brackets[8])).toBe('150% and above')
  })
})

describe('money helpers', () => {
  it('rounds to cents without floating-point drift', () => {
    expect(roundCents(1.005)).toBe(1.01)
    expect(roundCents(0.1 + 0.2)).toBe(0.3)
    expect(roundCents(1608.4600000000003)).toBe(1608.46)
  })
  it('rounds percentages with the chosen method', () => {
    expect(roundTo(149.107142857, 2, 'round')).toBe(149.11)
    expect(roundTo(149.107142857, 2, 'floor')).toBe(149.1)
    expect(roundTo(149.101, 2, 'ceil')).toBe(149.11)
  })
  it('formats AUD and percentages', () => {
    expect(formatAUD(24000)).toBe('$24,000.00')
    expect(formatPct(80.423)).toBe('80.42%')
    expect(formatPct(null)).toBe('—')
  })
  it('counts decimals typed by the user', () => {
    expect(decimalsIn('149.10')).toBe(2)
    expect(decimalsIn('150')).toBe(0)
  })
})
