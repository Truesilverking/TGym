// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { filteredHistory, historyCsv } from './History.jsx'

describe('history export', () => {
  it('includes workout times and duration alongside set data', () => {
    const start = new Date(2026, 7, 31, 18, 15).getTime()
    const csv = historyCsv({
      unit: 'kg', exerciseAliases: {},
      workouts: [{ d: '2026-08-31', start, end: start + 75 * 60000, name: 'Upper', entries: [{ id: '0025', sets: [{ done: true, w: 80, r: 8 }] }] }],
    })
    expect(csv).toContain('Workout duration (min)')
    expect(csv).toContain('Set duration (s)')
    expect(csv).toContain('"75"')
    expect(csv).toContain('"Upper"')
  })

  it('does not mutate an entry with no sets', () => {
    const entry = { id: '0025', sets: [] }
    historyCsv({ unit: 'kg', exerciseAliases: {}, workouts: [{ d: '2026-08-31', name: 'Upper', entries: [entry] }] })
    expect(entry.sets).toEqual([])
  })

  it('exports only logged identities and retains session units and completion status', () => {
    const workout = { id: 'one', unit: 'lb', name: 'Lift', start: 100000, end: 160000, entries: [{ id: '0025', sets: [{ done: true, w: 80, r: 8 }, { done: false, w: 80, r: 8 }] }] }
    const csv = historyCsv({ unit: 'kg', workouts: [workout, workout, { ...workout, id: 'cancelled', cancelled: true }] })
    expect(csv.split('\r\n')).toHaveLength(3)
    expect(csv).toContain('"Completed"')
    expect(csv).toContain('"lb"')
    expect(csv).not.toContain('"kg"')
    expect(csv).toContain('"Completed"')
    expect(csv).toContain('"Pending"')
  })

  it('exports the authoritative row, entry and session load units without changing the saved values', () => {
    const state={unit:'kg',workouts:[{id:'mixed',unit:'kg',entries:[{id:'0025',unit:'lb',sets:[{done:true,w:80,r:10},{done:true,unit:'kg',w:20,r:8},{done:true,unit:'unsupported',w:30,r:6}]}]}]}
    const before=structuredClone(state),rows=historyCsv(state).split('\r\n').slice(1).map(line=>line.split(','))
    expect(rows.map(row=>[row[8],row[9]])).toEqual([['"80"','"lb"'],['"20"','"kg"'],['"30"','"lb"']])
    expect(state).toEqual(before)
  })

  it('treats user-entered spreadsheet formulas as text, without changing the saved values', () => {
    const state = { unit: 'kg', exerciseAliases: { '0025': '+SUM(1,1)' }, workouts: [{ name: '=1+1', note: '@SUM(1,1)', entries: [{ id: '0025', sets: [] }] }] }
    const csv = historyCsv(state)
    expect(csv).toContain('"\'=1+1"')
    expect(csv).toContain('"\'+SUM(1,1)"')
    expect(csv).toContain('"\'@SUM(1,1)"')
    expect(state.workouts[0].name).toBe('=1+1')
  })
})

it.each([{side:true,reps:16}, {side:true,repsPerSide:true,reps:8}])('exports the same 8-per-side count for %j without rewriting history', target => {
 const state={unit:'kg',workouts:[{name:'Test',entries:[{id:'0025',target,sets:[{r:target.reps,w:20,done:true}]}]}]}
 const before=structuredClone(state),lines=historyCsv(state).split('\r\n'),cells=lines[1].split(',')
 expect(cells[10]).toBe('"8"');expect(cells.at(-1)).toBe('"8"');expect(state).toEqual(before)
})

it('filters history and CSV by routineId including freestyle sessions', () => {
 const state = {
  unit: 'kg',
  workouts: [
   { id: '1', d: '2026-10-01', name: 'Push', routineId: 'r-push', entries: [] },
   { id: '2', d: '2026-10-02', name: 'Freestyle', routineId: null, entries: [] },
  ],
 }
 expect(filteredHistory(state, { routineId: 'r-push' }).map(w => w.id)).toEqual(['1'])
 expect(filteredHistory(state, { routineId: '__freestyle__' }).map(w => w.id)).toEqual(['2'])
})
