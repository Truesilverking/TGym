// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Home from './Home.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from '../components/ui.jsx'

vi.mock('../lib/sound.js', () => ({ playAppSound: vi.fn(), vibrate: vi.fn() }))
vi.mock('../lib/api.js', async original => ({ ...await original(), api: vi.fn(async () => ({})), setRemoteAuth: vi.fn() }))
vi.mock('../lib/web-state.js', () => ({ loadWebState: async () => null, saveWebState: async () => true }))
vi.mock('../lib/i18n.js', async original => ({ ...await original(), t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => values[index]) }))

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-14T10:00:00'))
  localStorage.clear()
  useUI.setState({ timer: null, work: null, sheets: [] })
  bindUI(useUI)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

it('replaces duplicate body weight summary tile with weekly sessions and highlights active session', () => {
  const S = {
    ...structuredClone(DEF),
    lang: 'en',
    hasCompletedOnboarding: true,
    hasCompletedAppTour: true,
    routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025' }] }],
    week: { 1: ['r1'], 3: ['r1'], 5: ['r1'] },
    bodyweight: [{ d: '2026-10-14', w: 80 }],
    workouts: [
      { id: 'w1', d: '2026-10-12', name: 'Push', routineId: 'r1', start: 1, end: 2, entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ done: true, w: 60, r: 8 }] }] },
    ],
    active: { id: 'a1', d: '2026-10-14', name: 'Push', routineId: 'r1', start: Date.now(), entries: [] },
  }
  useStore.setState({ S, user: null })

  act(() => root.render(<MemoryRouter><Home /></MemoryRouter>))

  const grid = host.querySelector('.metric-grid')
  expect(grid).toBeTruthy()
  expect(grid.textContent).toContain('of 3 this week')
  expect(grid.textContent).not.toContain('Body Weight')
  expect(host.querySelector('.bodyweight-chart-card').textContent).toContain('80kg')
  expect(host.querySelector('.today-row.home-next-workout.is-active')).toBeTruthy()
})

it('uses symmetric centered header structure for Training title and date', () => {
  const S = { ...structuredClone(DEF), lang: 'en', hasCompletedOnboarding: true, hasCompletedAppTour: true }
  useStore.setState({ S, user: null })
  act(() => root.render(<MemoryRouter><Home /></MemoryRouter>))
  const header = host.querySelector('#training-top')
  expect(header.classList.contains('hdr-centered')).toBe(true)
  expect(header.classList.contains('training-header')).toBe(true)
  expect(header.querySelector('.hdr-center h1')?.textContent).toBe('Training')
  expect(header.querySelector('.training-date')).toBeTruthy()
})
