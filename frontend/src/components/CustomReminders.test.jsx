// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, afterEach, it, expect, vi } from 'vitest'
import CustomReminders, { CustomReminderEditor } from './CustomReminders.jsx'
import { DEF, useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { _setLangState } from '../lib/i18n-core.js'

const reminderStatus = {}
vi.mock('../lib/mobile.js', () => ({
  MOBILE: false,
  syncReminder: vi.fn().mockResolvedValue(true),
  getReminderStatus: () => reminderStatus,
  subscribeReminderStatus: () => () => {},
}))

let host, root
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-09-10T10:00:00'))
  localStorage.clear()
  _setLangState('en', {})
  useStore.setState({ S: { ...structuredClone(DEF), lang: 'en', customReminders: [] }, user: null })
  useUI.setState({ sheets: [] })
  host = document.createElement('div')
  document.body.append(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  _setLangState('en', {})
})

it('rejects empty title, creates a valid reminder, toggles and deletes it', async () => {
  const close = vi.fn()
  act(() => root.render(<CustomReminderEditor close={close} />))

  // Empty title fails validation and does not persist or close.
  await act(async () => {
    host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  expect(host.querySelector('[role=alert]').textContent).toBe('Enter a reminder title')
  expect(close).not.toHaveBeenCalled()
  expect(useStore.getState().S.customReminders).toEqual([])

  // Enter valid title and save.
  const titleInput = host.querySelector('input[type=text]')
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(titleInput, 'Creatine')
    titleInput.dispatchEvent(new Event('input', { bubbles: true }))
    titleInput.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await act(async () => {
    host.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
  expect(close).toHaveBeenCalledTimes(1)
  expect(useStore.getState().S.customReminders).toHaveLength(1)
  const saved = useStore.getState().S.customReminders[0]
  expect(saved.title).toBe('Creatine')

  // Render list, toggle off, edit, and delete.
  act(() => root.render(<CustomReminders />))
  expect(host.textContent).toContain('Creatine')
  await act(async () => {
    host.querySelector('[role=switch]').click()
  })
  expect(useStore.getState().S.customReminders[0].enabled).toBe(false)

  // Open edit sheet.
  act(() => {
    host.querySelector('[aria-label="Edit reminder · Creatine"]').click()
  })
  expect(useUI.getState().sheets).toHaveLength(1)

  // Two-step inline delete.
  await act(async () => {
    host.querySelector('[aria-label="Delete reminder · Creatine"]').click()
  })
  await act(async () => {
    [...host.querySelectorAll('button')].find(b => b.textContent === 'Delete').click()
  })
  expect(useStore.getState().S.customReminders).toEqual([])
})
