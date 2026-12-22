// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import ProgressInsights from './ProgressInsights.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { setLang } from '../lib/i18n.js'

vi.mock('../lib/sound.js', () => ({ playAppSound: vi.fn(), vibrate: vi.fn() }))
vi.mock('../lib/api.js', () => ({ api: vi.fn(async () => ({})), setRemoteAuth: vi.fn() }))
globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root

beforeEach(async () => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-21T12:00:00'))
  localStorage.clear()
  await setLang('en')
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({
    user: null,
    S: {
      ...structuredClone(DEF),
      unit: 'lb',
      lang: 'en',
      trainingStartDate: '2026-10-01',
      routines: [{ id: 'r1', name: 'Upper A', ex: [{ id: '0025' }, { id: '0027' }] }],
      week: { 1: ['r1'] },
      bodyweight: [{ d: '2026-10-10', w: 185 }, { d: '2026-12-10', w: 180 }],
      workouts: [
        {
          id: 'w1', d: '2026-10-15', start: new Date('2026-10-15T10:00:00').getTime(), end: new Date('2026-10-15T10:50:00').getTime(),
          routineId: 'r1', name: 'Upper A', unit: 'lb',
          entries: [
            { id: '0025', target: { mode: 'reps' }, sets: [{ w: 150, r: 8, rir: 2, done: true }] },
            { id: '0027', target: { mode: 'reps' }, sets: [{ w: 100, r: 8, rir: 2, done: true }] },
          ],
        },
        {
          id: 'w2', d: '2026-12-10', start: new Date('2026-12-10T10:00:00').getTime(), end: new Date('2026-12-10T10:55:00').getTime(),
          routineId: 'r1', name: 'Upper A', unit: 'lb',
          entries: [
            { id: '0025', target: { mode: 'reps' }, sets: [{ w: 165, r: 8, rir: 2, done: true }] },
            { id: '0027', target: { mode: 'reps' }, sets: [{ w: 90, r: 8, rir: 2, done: true }] },
          ],
        },
      ],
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
  vi.restoreAllMocks()
})

it('renders Progress Analysis with improved, needs-attention, muscle landmarks, and body summary', () => {
  act(() => root.render(<MemoryRouter><ProgressInsights /></MemoryRouter>))
  expect(host.textContent).toContain('Progress Analysis')
  expect(host.textContent).toContain('What you improved')
  expect(host.textContent).toContain('Needs attention')
  expect(host.textContent).toContain('Muscles, volume & effort')
  expect(host.textContent).toContain('Body & composition')
  expect(host.textContent).toContain('Routines & consistency')
  expect(host.textContent).toContain('Nutrition & activities')
  expect(host.querySelectorAll('.pi-ex-card.pi-tone-good').length).toBeGreaterThanOrEqual(1)
  expect(host.querySelectorAll('.pi-ex-card.pi-tone-bad').length).toBeGreaterThanOrEqual(1)
})

it('filters visible sections when clicking filter tabs', () => {
  act(() => root.render(<MemoryRouter><ProgressInsights /></MemoryRouter>))
  const bodyBtn = [...host.querySelectorAll('.pi-filter-tabs button')].find(b => b.textContent === 'Body')
  act(() => bodyBtn.click())
  expect(host.querySelector('#pi-body-title')).toBeTruthy()
  expect(host.querySelector('#pi-improved-title')).toBeNull()
})
