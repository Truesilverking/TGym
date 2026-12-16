// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import History from './History.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { bindUI } from '../components/ui.jsx'

vi.mock('../lib/i18n.js', async original => ({ ...await original(), t: (key, ...values) => key.replace(/\{(\d+)\}/g, (_, index) => values[index]) }))

let host, root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [] })
  bindUI(useUI)
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.restoreAllMocks()
})

it('paginates long workout history and filters by routine chip', () => {
  const workouts = Array.from({ length: 35 }, (_, i) => ({
    id: `w-${i}`,
    d: `2026-10-${String((i % 28) + 1).padStart(2, '0')}`,
    name: i % 2 === 0 ? 'Push' : 'Pull',
    routineId: i % 2 === 0 ? 'r-push' : 'r-pull',
    start: i + 1,
    end: i + 2,
    entries: [{ id: '0025', target: { mode: 'reps' }, sets: [{ w: 50, r: 8, done: true }] }],
  }))
  useStore.setState({
    S: {
      ...structuredClone(DEF),
      lang: 'en',
      routines: [{ id: 'r-push', name: 'Push', ex: [] }, { id: 'r-pull', name: 'Pull', ex: [] }],
      workouts,
    },
    user: null,
  })

  act(() => root.render(<MemoryRouter><History /></MemoryRouter>))
  expect(host.querySelectorAll('.list .item')).toHaveLength(30)
  const showMore = [...host.querySelectorAll('button')].find(b => b.textContent.trim() === 'Show more')
  expect(showMore).toBeTruthy()
  act(() => showMore.click())
  expect(host.querySelectorAll('.list .item')).toHaveLength(35)

  const pushChip = [...host.querySelectorAll('.chips .chip')].find(b => b.textContent.trim() === 'Push')
  expect(pushChip).toBeTruthy()
  act(() => pushChip.click())
  expect(host.querySelectorAll('.list .item')).toHaveLength(18)
})
