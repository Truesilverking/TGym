import { describe, expect, it } from 'vitest'
import {
  addBodyWeightSample,
  deleteBodyWeightDay,
  deleteBodyWeightSample,
  recalculateDayWeight,
  sortBodyWeightRows,
  updateBodyWeightDay,
} from './bodyweight-history.js'

describe('bodyweight-history CRUD helpers', () => {
  it('sorts rows chronologically and filters invalid values', () => {
    const sorted = sortBodyWeightRows([
      { d: '2026-12-03', w: 80.5, t: 200 },
      { d: '2026-12-01', w: 0, t: 100 },
      { d: '2026-12-01', w: 81.2, t: 100 },
      null,
      { d: '', w: 79 },
    ])
    expect(sorted.map(r => r.d)).toEqual(['2026-12-01', '2026-12-03'])
  })

  it('adds readings and averages multiple weigh-ins on the same day', () => {
    let rows = addBodyWeightSample([], { id: 's1', date: '2026-12-01', weight: 80, t: 1 })
    rows = addBodyWeightSample(rows, { id: 's2', date: '2026-12-01', weight: 82, t: 2 })
    expect(rows).toHaveLength(1)
    expect(rows[0].w).toBe(81)
    expect(rows[0].samples).toHaveLength(2)
  })

  it('updates a whole day directly without averaging with the old wrong weight', () => {
    const base = [{ d: '2026-12-01', w: 180, t: 1, samples: [{ id: 'a', w: 180, t: 1 }] }]
    const updated = updateBodyWeightDay(base, { originalDate: '2026-12-01', date: '2026-12-01', weight: 175.4, t: 2 })
    expect(updated[0].w).toBe(175.4)
    expect(updated[0].samples).toHaveLength(1)
    expect(updated[0].samples[0].w).toBe(175.4)
    expect(base[0].w).toBe(180)
  })

  it('moves a day entry to a new date and merges cleanly if target date already has readings', () => {
    const base = [
      { d: '2026-12-01', w: 80, t: 1, samples: [{ id: 'a', w: 80, t: 1 }] },
      { d: '2026-12-02', w: 82, t: 2, samples: [{ id: 'b', w: 82, t: 2 }] },
    ]
    const moved = updateBodyWeightDay(base, { originalDate: '2026-12-01', date: '2026-12-03', weight: 79.5, t: 3 })
    expect(moved.map(r => [r.d, r.w])).toEqual([['2026-12-02', 82], ['2026-12-03', 79.5]])

    const merged = updateBodyWeightDay(base, { originalDate: '2026-12-01', date: '2026-12-02', weight: 80, t: 4 })
    expect(merged).toHaveLength(1)
    expect(merged[0].d).toBe('2026-12-02')
    expect(merged[0].w).toBe(81)
  })

  it('edits and deletes individual samples while recalculating the day average', () => {
    const base = [{
      d: '2026-12-01', w: 81, t: 1,
      samples: [{ id: 's1', w: 80, t: 1 }, { id: 's2', w: 82, t: 2 }],
    }]
    const edited = updateBodyWeightDay(base, { originalDate: '2026-12-01', date: '2026-12-01', weight: 84, sampleId: 's2', t: 3 })
    expect(edited[0].w).toBe(82)
    expect(edited[0].samples.find(s => s.id === 's2').w).toBe(84)

    const removedOne = deleteBodyWeightSample(edited, '2026-12-01', 's1')
    expect(removedOne[0].w).toBe(84)
    expect(removedOne[0].samples).toHaveLength(1)

    const removedLast = deleteBodyWeightSample(removedOne, '2026-12-01', 's2')
    expect(removedLast).toEqual([])
  })

  it('moves a single sample to another date without deleting remaining readings', () => {
    const base = [{
      d: '2026-12-01', w: 81, t: 1,
      samples: [{ id: 's1', w: 80, t: 1 }, { id: 's2', w: 82, t: 2 }],
    }]
    const moved = updateBodyWeightDay(base, { originalDate: '2026-12-01', date: '2026-12-02', weight: 82.5, sampleId: 's2', t: 3 })
    expect(moved.map(r => [r.d, r.w])).toEqual([['2026-12-01', 80], ['2026-12-02', 82.5]])
  })

  it('deletes an entire day cleanly', () => {
    const base = [
      { d: '2026-12-01', w: 80, t: 1 },
      { d: '2026-12-02', w: 81, t: 2 },
    ]
    expect(deleteBodyWeightDay(base, '2026-12-01').map(r => r.d)).toEqual(['2026-12-02'])
    expect(recalculateDayWeight([], 75.24)).toBe(75.2)
  })
})
