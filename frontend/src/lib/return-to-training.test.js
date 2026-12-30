import { describe, expect, it } from 'vitest'
import {
  applyReturnPlanToSets,
  buildReturnPlanState,
  daysSinceLastWorkout,
  recommendedReturnPlan,
  returnTargetFor,
  returnToTrainingStatus,
} from './return-to-training.js'

const baseState = (daysAgo = 15, extra = {}) => {
  const today = new Date('2026-12-21T12:00:00Z')
  const last = new Date(today.getTime() - daysAgo * 86400000).toISOString().slice(0, 10)
  return {
    routines: [{ id: 'r1', name: 'Upper A', ex: [{ id: '0025', sets: 3, reps: 8, weight: 100 }] }],
    week: { 1: ['r1'], 3: ['r1'] },
    trainingPauses: [],
    workouts: [{
      id: 'w-last',
      d: last,
      start: 1,
      end: 60000,
      entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 100, r: 8, done: true }] }],
    }],
    active: null,
    returnToTraining: null,
    ...extra,
  }
}

describe('return-to-training engine', () => {
  it('does not prompt under 10 days off or when paused', () => {
    expect(returnToTrainingStatus(baseState(9), '2026-12-21').promptDue).toBe(false)
    const paused = baseState(20, { trainingPauses: [{ id: 'p1', start: '2026-12-10', end: null }] })
    expect(returnToTrainingStatus(paused, '2026-12-21').promptDue).toBe(false)
  })

  it('computes accurate layoff tiers and prompts at >= 10 days', () => {
    expect(daysSinceLastWorkout(baseState(12), '2026-12-21')?.daysOff).toBe(12)
    expect(returnToTrainingStatus(baseState(12), '2026-12-21')).toMatchObject({ active: false, promptDue: true, daysOff: 12 })
    expect(recommendedReturnPlan(10)).toMatchObject({ tier: 'short', weeks: 1 })
    expect(recommendedReturnPlan(20)).toMatchObject({ tier: 'moderate', weeks: 1 })
    expect(recommendedReturnPlan(35)).toMatchObject({ tier: 'extended', weeks: 2 })
    expect(recommendedReturnPlan(70)).toMatchObject({ tier: 'long', weeks: 2 })
  })

  it('tracks accepted 2-week ramp-in across week 1 and week 2 and stops prompting after decline', () => {
    const s = baseState(35)
    const rec = recommendedReturnPlan(35)
    const accepted = buildReturnPlanState({
      episodeKey: s.workouts[0].d,
      daysOff: 35,
      startDate: '2026-12-21',
      weeks: rec.weeks,
      setMode: rec.week1.setMode,
      loadPct: rec.week1.loadPct,
      repDelta: rec.week1.repDelta,
      targetRir: rec.week1.targetRir,
      customWeek2: rec.week2,
    })
    const activeState = { ...s, returnToTraining: accepted }
    expect(returnToTrainingStatus(activeState, '2026-12-22')).toMatchObject({ active: true, week: 1, totalWeeks: 2, config: { loadPct: 75 } })
    expect(returnToTrainingStatus(activeState, '2026-12-29')).toMatchObject({ active: true, week: 2, totalWeeks: 2, config: { loadPct: 88 } })
    expect(returnToTrainingStatus(activeState, '2027-01-05').active).toBe(false)

    const declined = { ...s, returnToTraining: { status: 'declined', episodeKey: s.workouts[0].d, decidedAt: 1 } }
    expect(returnToTrainingStatus(declined, '2026-12-21')).toMatchObject({ active: false, promptDue: false })
  })

  it('reduces working sets, load, reps and omits intensifiers without mutating saved routine config', () => {
    const cfg = {
      id: '0025', setScheme: 'topback', topSets: 1, backoffSets: 2,
      reps: 6, topRepsMax: 6, backoffRepsMax: 8, targetRirMin: 1, targetRirMax: 2,
      intensifier: { type: 'dropset', count: 1, pct: 20 },
    }
    const before = structuredClone(cfg)
    const status = { active: true, week: 1, totalWeeks: 1, config: { setMode: 'minus1', setPct: 80, loadPct: 90, repDelta: -1, targetRir: 3, disableIntensifiers: true } }
    const target = returnTargetFor(cfg, status)
    expect(target.intensifier).toBeUndefined()
    expect(target.topRirMin).toBe(3)
    expect(cfg).toEqual(before)

    const rows = [
      { w: 50, r: 8, phase: 'warmup', warmup: true, done: false },
      { w: 100, r: 6, role: 'top', done: false },
      { w: 90, r: 8, role: 'backoff', done: false },
      { w: 90, r: 8, role: 'backoff', done: false },
    ]
    const out = applyReturnPlanToSets(rows, cfg, 2.5, status)
    const work = out.filter(r => !r.warmup)
    expect(work).toHaveLength(2) // preserves 1 top + 1 backoff
    expect(work[0]).toMatchObject({ role: 'top', w: 90, r: 5, returnRamp: true, rir: 3 })
    expect(work[1]).toMatchObject({ role: 'backoff', w: 80, r: 7, returnRamp: true, rir: 3 })
  })

  it('never drops a straight-set exercise below 1 working set', () => {
    const status = { active: true, week: 1, totalWeeks: 1, config: { setMode: 'pct50', setPct: 50, loadPct: 75, repDelta: -2, targetRir: 4 } }
    const out = applyReturnPlanToSets([{ w: 60, r: 10, done: false }], { id: '0025' }, 2.5, status)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ w: 45, r: 8, returnRamp: true, rir: 4 })
  })
})
