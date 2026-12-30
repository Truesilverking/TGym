// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ReturnToTrainingModal from './ReturnToTrainingModal.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { setLang } from '../lib/i18n.js'
import { recommendedReturnPlan } from '../lib/return-to-training.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T12:00:00Z'))
  localStorage.clear()
  await setLang('en')
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({
    user: null,
    S: {
      ...structuredClone(DEF),
      lang: 'en',
      routines: [{ id: 'r1', name: 'Upper A', ex: [{ id: '0025', sets: 3, reps: 8, weight: 100 }] }],
    },
  })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
})

it('applies customizable ramp-in plan without modifying saved routines', () => {
  const beforeRoutines = structuredClone(useStore.getState().S.routines)
  const onContinue = vi.fn()
  const status = { active: false, promptDue: true, daysOff: 18, lastWorkoutDate: '2026-12-03', recommended: recommendedReturnPlan(18) }
  act(() => root.render(<ReturnToTrainingModal status={status} onContinue={onContinue} />))

  expect(host.textContent).toContain('18 days since your last workout')
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Apply ramp-in')).click())
  expect(useStore.getState().S.returnToTraining).toMatchObject({ status: 'active', episodeKey: '2026-12-03', daysOff: 18, weeks: 1 })
  expect(useStore.getState().S.routines).toEqual(beforeRoutines)
  expect(onContinue).toHaveBeenCalledTimes(1)
})

it('records declined preference so the user keeps their normal routine', () => {
  const onContinue = vi.fn()
  const status = { active: false, promptDue: true, daysOff: 12, lastWorkoutDate: '2026-12-09', recommended: recommendedReturnPlan(12) }
  act(() => root.render(<ReturnToTrainingModal status={status} onContinue={onContinue} />))
  act(() => [...host.querySelectorAll('button')].find(b => b.textContent.includes('Keep normal routine')).click())
  expect(useStore.getState().S.returnToTraining).toMatchObject({ status: 'declined', episodeKey: '2026-12-09' })
  expect(onContinue).toHaveBeenCalledTimes(1)
})
