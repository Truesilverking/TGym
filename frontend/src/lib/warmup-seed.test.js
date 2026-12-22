import { describe, expect, it } from 'vitest'
import { buildSets, rerampWarmups } from './history.js'
import { buildSessionExercise } from './session-prescription.js'
import { recalculatePendingWarmups } from './warmup.js'

// A session that logged warm-ups, the way finish-workout persists it: warm-up rows and work
// rows in one `sets` array, all done.
const S = {
  workouts: [{
    d: '2026-08-24',
    entries: [{
      id: 'bench',
      target: { id: 'bench', sets: 3, reps: 5, weight: 100 },
      sets: [
        { w: 50, r: 5, done: true, phase: 'warmup', warmup: true },
        { w: 75, r: 5, done: true, phase: 'warmup', warmup: true },
        { w: 100, r: 5, done: true },
        { w: 100, r: 5, done: true },
        { w: 100, r: 5, done: true },
      ],
    }],
  }],
  exWeights: {},   // no confirmed working weight for this exercise
  routines: [],
}

describe('seeding the next session from one that had warm-ups', () => {
  it('does not seed the work sets from the warm-up rows', () => {
    const cfg = { id: 'bench', sets: 3, reps: 5, weight: 100 }
    const rows = buildSets(S, cfg)
    const work = rows.filter(r => r.phase !== 'warmup')
    expect(work.map(r => r.w)).toEqual([100, 100, 100])
  })

  it('freestyle reproducing last time also skips the warm-ups', () => {
    const cfg = { id: 'bench', sets: 3, reps: 5, weight: 100 }
    const rows = buildSets(S, cfg, { preferLast: true })
    const work = rows.filter(r => r.phase !== 'warmup')
    expect(work.map(r => r.w)).toEqual([100, 100, 100])
  })
})

describe('automatic warm-ups on exercise start', () => {
  it('recomputes fresh warm-ups from Top/first working set even after manually edited previous warm-ups', () => {
    const cfg = {
      id: '0025', mode: 'reps', sets: 3, setScheme: 'topback', topSets: 1, backoffSets: 2,
      reps: 6, topRepsMax: 6, backoffPct: 10, warmupSets: 2, loadingStep: 5, prog: 'off', weight: 150,
    }
    const state = {
      unit: 'lb',
      exWeights: { '0025': { w: 150, d: '2026-12-20' } },
      routines: [],
      workouts: [{
        d: '2026-12-20',
        entries: [{
          id: '0025',
          target: cfg,
          sets: [
            { w: 150, r: 6, done: true, phase: 'warmup', warmup: true, manualFields: { w: true, r: true } },
            { w: 150, r: 6, done: true, phase: 'warmup', warmup: true, manualFields: { w: true, r: true } },
            { w: 150, r: 6, role: 'top', done: true },
            { w: 135, r: 8, role: 'backoff', done: true },
            { w: 135, r: 8, role: 'backoff', done: true },
          ],
        }],
      }],
    }
    const entry = buildSessionExercise(state, cfg, null, { deload: { active: false }, returnRamp: { active: false } })
    const warm = entry.sets.filter(r => r.phase === 'warmup')
    expect(warm.map(r => r.w)).toEqual([60, 105])
    expect(warm.every(r => !r.manualFields)).toBe(true)
  })

  it('auto-computes warm-ups against finalized deload and return-to-training working loads', () => {
    const cfg = {
      id: '0025', mode: 'reps', sets: 3, setScheme: 'topback', topSets: 1, backoffSets: 2,
      reps: 8, topRepsMax: 8, backoffPct: 10, warmupSets: 2, loadingStep: 5, prog: 'off', weight: 150,
    }
    const baseState = { unit: 'lb', exWeights: {}, routines: [], workouts: [] }
    const deload = { active: true, config: { setPct: 60, loadPct: 80, targetRir: 4 } }
    const deloadEntry = buildSessionExercise(baseState, cfg, null, { deload, returnRamp: { active: false } })
    expect(deloadEntry.sets.filter(r => r.role === 'top')[0].w).toBe(120)
    expect(deloadEntry.sets.filter(r => r.phase === 'warmup').map(r => r.w)).toEqual([45, 80])

    const returnRamp = { active: true, week: 1, totalWeeks: 1, config: { setMode: 'minus1', loadPct: 90, repDelta: 0, targetRir: 3 } }
    const returnEntry = buildSessionExercise(baseState, cfg, null, { deload: { active: false }, returnRamp })
    expect(returnEntry.sets.filter(r => r.role === 'top')[0].w).toBe(135)
    expect(returnEntry.sets.filter(r => r.phase === 'warmup').map(r => r.w)).toEqual([50, 90])
  })

  it('still preserves in-session manual warm-up edits when the Top set changes afterward', () => {
    const rows = [
      { w: 75, r: 5, done: false, phase: 'warmup', warmup: true, manualFields: { w: true } },
      { w: 160, r: 6, done: false, role: 'top' },
      { w: 145, r: 8, done: false, role: 'backoff' },
    ]
    const updated = rerampWarmups(rows, 5)
    expect(updated[0].w).toBe(75)
    expect(updated[0].manualFields).toEqual({ w: true })
    const forced = recalculatePendingWarmups(rows, { step: 5, force: true })
    expect(forced[0].w).toBe(80)
    expect(forced[0].manualFields).toBeUndefined()
  })
})
