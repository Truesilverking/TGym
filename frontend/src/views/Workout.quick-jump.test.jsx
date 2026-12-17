// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Workout from './Workout.jsx'
import Modals from '../components/Modals.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from '../components/ui.jsx'

vi.mock('../lib/sound.js', () => ({ playAppSound: vi.fn(), vibrate: vi.fn() }))
vi.mock('../lib/api.js', async original => ({ ...await original(), api: vi.fn(async () => ({})), setRemoteAuth: vi.fn() }))
vi.mock('../lib/web-state.js', () => ({ loadWebState: async () => null, saveWebState: async () => true }))
vi.mock('../lib/spotifree-sync.js', async original => ({ ...await original(), launchSpotifree: vi.fn() }))
vi.mock('../lib/i18n.js', async original => ({ ...await original(), t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => values[index]) }))

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useUI.setState({ timer: null, work: null, sheets: [] })
  bindUI(useUI)
  const S = {
    ...structuredClone(DEF),
    lang: 'en',
    hasCompletedOnboarding: true,
    hasCompletedAppTour: true,
    active: {
      id: 'w-jump',
      d: '2026-10-14',
      name: 'Upper',
      start: Date.now(),
      cur: 0,
      entries: [
        { id: '0025', target: { mode: 'reps', repsMin: 6, reps: 10 }, sets: [{ w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }] },
        { id: '0027', target: { mode: 'reps', reps: 10 }, sets: [{ w: 40, r: 10, done: false }] },
      ],
    },
  }
  useStore.setState({ S, user: null })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  vi.restoreAllMocks()
})

it('jumps directly to another exercise from the exercise indicator sheet', () => {
  act(() => root.render(<MemoryRouter><Workout /><Modals /></MemoryRouter>))
  const jumpBtn = host.querySelector('.workout-exercise-jump')
  expect(jumpBtn.textContent).toContain('Exercise 1 / 2')

  act(() => jumpBtn.click())
  expect(host.textContent).toContain('Workout exercises')
  const secondItem = [...host.querySelectorAll('.sheet .item')][1]
  expect(secondItem).toBeTruthy()
  act(() => secondItem.click())

  expect(useStore.getState().S.active.cur).toBe(1)
  expect(host.querySelector('.workout-exercise-jump').textContent).toContain('Exercise 2 / 2')
})

it('opens Hands-free mode, adjusts load/reps, and completes the current set', () => {
  act(() => root.render(<MemoryRouter><Workout /><Modals /></MemoryRouter>))
  const hfBtn = host.querySelector('[aria-label="Hands-free mode"]')
  expect(hfBtn).toBeTruthy()
  act(() => hfBtn.click())

  expect(host.textContent).toContain('Hands-free mode')
  act(() => host.querySelector('[aria-label="Increase load"]').click())
  act(() => host.querySelector('[aria-label="Increase reps"]').click())

  const s0 = useStore.getState().S.active.entries[0].sets[0]
  expect(s0.w).toBe(62.5)
  expect(s0.r).toBe(9)

  const completeBtn = [...host.querySelectorAll('button')].find(b => b.textContent.includes('Complete set'))
  act(() => completeBtn.click())
  expect(useStore.getState().S.active.entries[0].sets[0].done).toBe(true)

  // Opening a sheet auto-closes Hands-free mode so dialogs stay unobstructed
  act(() => useUI.getState().openSheet(() => <div>Sheet content</div>))
  expect(host.textContent).not.toContain('Hands-free mode')
})
