import { describe, expect, it } from 'vitest'
import { weightMovingAverage, weeklyWeightRate } from './weight-trend.js'

const day = n => Date.UTC(2026, 9, 1) + n * 86400000

describe('weightMovingAverage', () => {
  it('returns empty for fewer than 2 valid points and never mutates input', () => {
    expect(weightMovingAverage([])).toEqual([])
    expect(weightMovingAverage([{ t: day(0), y: 80, d: '2026-10-01' }])).toEqual([])
    const input = [
      { t: day(2), y: 82, d: '2026-10-03' },
      { t: day(0), y: 80, d: '2026-10-01' },
    ]
    const copy = structuredClone(input)
    const out = weightMovingAverage(input, 7)
    expect(input).toEqual(copy)
    expect(out.map(p => p.y)).toEqual([80, 81])
  })

  it('averages only points within the trailing 7-day window', () => {
    const pts = [
      { t: day(0), y: 80, d: '2026-10-01' },
      { t: day(3), y: 82, d: '2026-10-04' },
      { t: day(7), y: 84, d: '2026-10-08' },
    ]
    const out = weightMovingAverage(pts, 7)
    expect(out[0].y).toBe(80)
    expect(out[1].y).toBe(81)
    // day(7) includes day(3) and day(7), excludes day(0) because 7 - 6 = day(1)
    expect(out[2].y).toBe(83)
  })
})

describe('weeklyWeightRate', () => {
  it('returns null when span is under 6.5 days or fewer than 2 points', () => {
    expect(weeklyWeightRate([{ t: day(0), y: 80 }])).toBeNull()
    expect(weeklyWeightRate([{ t: day(0), y: 80 }, { t: day(5), y: 79 }])).toBeNull()
  })

  it('computes OLS weekly rate in units/week over the recent 28-day window', () => {
    const pts = [
      { t: day(0), y: 80 },
      { t: day(7), y: 79.5 },
      { t: day(14), y: 79 },
      { t: day(21), y: 78.5 },
    ]
    expect(weeklyWeightRate(pts)).toBe(-0.5)
  })
})
