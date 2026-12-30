import { describe, expect, it } from 'vitest'
import { duplicateRoutine, orderedRoutines } from './routine-order.js'

describe('duplicateRoutine', () => {
  it('duplicates a routine immediately after source without altering week, dayPlan, or workouts', () => {
    const state = {
      routines: [
        { id: 'r1', name: 'Push', emoji: 'arm', ex: [{ id: '0025', sets: 3, reps: 8 }], guideSlots: [{ id: 'g1', label: 'Slot' }] },
        { id: 'r2', name: 'Pull', emoji: 'pullup', ex: [] },
      ],
      routineOrder: ['r2', 'r1'],
      week: { 1: ['r1'] },
      dayPlan: { '2026-10-14': ['r1'] },
      workouts: [{ id: 'w1', routineId: 'r1', entries: [] }],
    }

    const firstCopy = duplicateRoutine(state, 'r1', name => `${name} (Copia)`)
    expect(firstCopy).toBeTruthy()
    expect(firstCopy.id).not.toBe('r1')
    expect(firstCopy.name).toBe('Push (Copia)')
    expect(firstCopy.ex).toEqual(state.routines[0].ex)
    expect(firstCopy.ex).not.toBe(state.routines[0].ex)
    expect(firstCopy.guideSlots[0].id).not.toBe('g1')
    expect(orderedRoutines(state).map(r => r.name)).toEqual(['Pull', 'Push', 'Push (Copia)'])

    const secondCopy = duplicateRoutine(state, 'r1', name => `${name} (Copia)`)
    expect(secondCopy.name).toBe('Push (Copia) 2')

    expect(state.week).toEqual({ 1: ['r1'] })
    expect(state.dayPlan).toEqual({ '2026-10-14': ['r1'] })
    expect(state.workouts).toEqual([{ id: 'w1', routineId: 'r1', entries: [] }])
  })
})
