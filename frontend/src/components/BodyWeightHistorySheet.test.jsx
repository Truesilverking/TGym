// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import BodyWeightHistorySheet from './BodyWeightHistorySheet.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { setLang } from '../lib/i18n.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true
let host, root

beforeEach(async () => {
  localStorage.clear()
  await setLang('en')
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.setState({
    user: null,
    S: {
      ...structuredClone(DEF),
      unit: 'lb',
      lang: 'en',
      bodyweight: [
        { d: '2026-12-01', w: 180, t: 1000, samples: [{ id: 's1', w: 180, t: 1000 }] },
        { d: '2026-12-05', w: 178, t: 2000, samples: [{ id: 's2', w: 177, t: 2000 }, { id: 's3', w: 179, t: 3000 }] },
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
  vi.restoreAllMocks()
})

it('renders summary, full history newest-first, and routes add/edit/delete callbacks', async () => {
  const onAdd = vi.fn()
  const onEdit = vi.fn()
  const onConfirm = vi.fn(({ onConfirm: ok }) => ok())
  act(() => root.render(<BodyWeightHistorySheet onAdd={onAdd} onEdit={onEdit} onConfirm={onConfirm} deltaColor={() => 'var(--acc)'} />))

  expect(host.textContent).toContain('2 entries recorded')
  const items = host.querySelectorAll('.bw-history-item')
  expect(items).toHaveLength(2)
  expect(items[0].textContent).toContain('178')
  expect(items[0].textContent).toContain('2 readings')
  expect(items[1].textContent).toContain('180')

  act(() => host.querySelector('.bw-history-head button').click())
  expect(onAdd).toHaveBeenCalledTimes(1)

  act(() => items[0].querySelector('[aria-label="Edit"]').click())
  expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ d: '2026-12-05', w: 178 }))

  await act(async () => items[1].querySelector('[aria-label="Delete"]').click())
  expect(onConfirm).toHaveBeenCalledTimes(1)
  expect(useStore.getState().S.bodyweight.map(r => r.d)).toEqual(['2026-12-05'])
})

it('deletes an individual sample from a multi-reading day and recalculates average', async () => {
  const onConfirm = vi.fn(({ onConfirm: ok }) => ok())
  act(() => root.render(<BodyWeightHistorySheet onAdd={vi.fn()} onEdit={vi.fn()} onConfirm={onConfirm} />))
  const sampleDelete = host.querySelector('.bw-history-samples [aria-label="Delete"]')
  await act(async () => sampleDelete.click())
  const day = useStore.getState().S.bodyweight.find(r => r.d === '2026-12-05')
  expect(day.samples).toHaveLength(1)
  expect(day.w).toBe(179)
})
