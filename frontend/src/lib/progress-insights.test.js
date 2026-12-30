// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { buildProgressInsights } from './progress-insights.js'

const makeState = (extra = {}) => ({
  unit: 'lb',
  lang: 'en',
  trainingStartDate: '2026-10-01',
  routines: [{ id: 'r1', name: 'Upper A', ex: [{ id: '0025' }, { id: '0027' }, { id: '0033' }] }],
  week: { 1: ['r1'] },
  bodyweight: [
    { d: '2026-10-01', w: 185, t: 1000 },
    { d: '2026-12-01', w: 180, t: 2000 },
  ],
  measurements: [],
  inbody: [],
  nutrition: {},
  exWeights: {},
  exerciseAliases: {},
  customEx: [],
  dayOverrides: {},
  daySkipped: {},
  restDays: [],
  trainingPauses: [],
  deload: null,
  returnToTraining: null,
  workouts: [
    {
      id: 'w1', d: '2026-10-05', start: new Date('2026-10-05T10:00:00').getTime(), end: new Date('2026-10-05T11:00:00').getTime(),
      routineId: 'r1', name: 'Upper A', unit: 'lb',
      entries: [
        { id: '0025', target: { mode: 'reps' }, sets: [{ w: 150, r: 6, rir: 2, done: true }] },
        { id: '0027', target: { mode: 'reps' }, sets: [{ w: 100, r: 8, rir: 2, done: true }] },
        { id: '0033', target: { mode: 'reps' }, sets: [{ w: 60, r: 10, rir: 2, done: true }] },
      ],
    },
    {
      id: 'w2', d: '2026-11-02', start: new Date('2026-11-02T10:00:00').getTime(), end: new Date('2026-11-02T11:05:00').getTime(),
      routineId: 'r1', name: 'Upper A', unit: 'lb',
      entries: [
        { id: '0025', target: { mode: 'reps' }, sets: [{ w: 160, r: 6, rir: 2, done: true }] },
        { id: '0027', target: { mode: 'reps' }, sets: [{ w: 90, r: 8, rir: 2, done: true }] },
        { id: '0033', target: { mode: 'reps' }, sets: [{ w: 60, r: 10, rir: 2, done: true }] },
      ],
    },
    {
      id: 'w3', d: '2026-12-01', start: new Date('2026-12-01T10:00:00').getTime(), end: new Date('2026-12-01T10:55:00').getTime(),
      routineId: 'r1', name: 'Upper A', unit: 'lb',
      entries: [
        { id: '0025', target: { mode: 'reps' }, sets: [{ w: 170, r: 6, rir: 2, done: true }] },
        { id: '0027', target: { mode: 'reps' }, sets: [{ w: 85, r: 8, rir: 2, done: true }] },
        { id: '0033', target: { mode: 'reps' }, sets: [{ w: 60, r: 10, rir: 2, done: true }] },
      ],
    },
  ],
  ...extra,
})

describe('buildProgressInsights', () => {
  it('separates improved, regressed, and stalled exercises with explanations', () => {
    const data = buildProgressInsights(makeState(), { period: 'all', now: new Date('2026-12-21T12:00:00') })
    expect(data.error).toBeNull()
    expect(data.improved.map(e => e.id)).toContain('0025')
    expect(data.regressed.map(e => e.id)).toContain('0027')
    expect(data.stalled.map(e => e.id)).toContain('0033')
    expect(data.kpiSummary.workouts).toBe(3)
    expect(data.bodySummary.weightMetric.delta).toBe(-5)
    expect(data.muscleAnalysis.length).toBeGreaterThan(0)
  })

  it('includes nutrition summary when logs exist and separates 1-session lifts as insufficient', () => {
    const state = makeState({
      nutrition: {
        goals: { calories: 2500, protein: 180, carbs: 250, fat: 70, water: 3000 },
        logs: {
          '2026-12-01': { items: [{ id: 'f1', calories: 2400, protein: 170, carbs: 240, fat: 65 }], water: 2800 },
        },
        customFoods: [],
      },
      workouts: [
        ...makeState().workouts,
        {
          id: 'w4', d: '2026-12-05', start: new Date('2026-12-05T10:00:00').getTime(), end: new Date('2026-12-05T10:30:00').getTime(),
          routineId: 'r1', name: 'Upper A', unit: 'lb',
          entries: [{ id: '0042', target: { mode: 'reps' }, sets: [{ w: 50, r: 10, done: true }] }],
        },
      ],
    })
    const data = buildProgressInsights(state, { period: 'all', now: new Date('2026-12-21T12:00:00') })
    expect(data.insufficient.map(e => e.id)).toContain('0042')
    expect(data.nutrition.daysLogged).toBe(1)
    expect(data.nutrition.avgCalories).toBe(2400)
    expect(data.nutrition.proteinAdherence).toBe(94)
  })
})
