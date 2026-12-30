// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ProfileRow } from './LocalProfile.jsx'
import { useUI } from '../store/useUI.js'
import { setLang } from '../lib/i18n.js'

const viewer = vi.hoisted(() => ({ open: vi.fn() }))
vi.mock('./PhotoViewer.jsx', () => ({ openPhotoViewer: viewer.open }))
vi.mock('../sheets.jsx', () => ({ bwSheet: vi.fn(), heightSheet: vi.fn(), goalSheet: vi.fn(), measurementsSheet: vi.fn() }))

const photo = 'data:image/jpeg;base64,eA=='
let host, root, openSheet
beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  viewer.open.mockClear()
  await setLang('en')
  openSheet = vi.fn()
  useUI.setState({ openSheet })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove() })
const render = async props => act(async () => root.render(<ProfileRow name="Alvin" subtitle="Name, photo and personal data" {...props} />))
const tap = async el => { expect(el).toBeTruthy(); await act(async () => el.dispatchEvent(new MouseEvent('click', { bubbles: true }))) }

it('opens the full photo viewer from the thumbnail without opening the profile', async () => {
  await render({ photo })
  await tap(host.querySelector('button[aria-label="View photo"]'))
  expect(viewer.open).toHaveBeenCalledWith(photo, 'Alvin')
  expect(openSheet).not.toHaveBeenCalled()
})

it('still opens the profile from the rest of the row, with no nested buttons', async () => {
  await render({ photo })
  expect(host.querySelectorAll('button button').length).toBe(0)
  await tap(host.querySelector('.profile-row-main'))
  expect(openSheet).toHaveBeenCalledTimes(1)
  expect(viewer.open).not.toHaveBeenCalled()
})

it('keeps the original profile row when there is no photo', async () => {
  await render({ photo: '' })
  expect(host.querySelector('button[aria-label="View photo"]')).toBeNull()
  await tap(host.querySelector('button'))
  expect(openSheet).toHaveBeenCalledTimes(1)
  expect(host.textContent).toContain('Alvin')
})
