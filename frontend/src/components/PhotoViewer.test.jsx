// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import PhotoViewer, { constrainView, fitPhoto, zoomAround, cardSize, MAX_SCALE, DOUBLE_TAP_SCALE } from './PhotoViewer.jsx'
import LocalProfile from './LocalProfile.jsx'
import Modals from './Modals.jsx'
import { useStore, DEF } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { setLang } from '../lib/i18n.js'

vi.mock('../lib/demo.js', () => ({ STANDALONE: true, DEMO: false, DEMO_SEEDED: 'test' }))
vi.mock('../lib/web-state.js', () => ({ loadWebState: async () => null, saveWebState: async () => true }))
vi.mock('../sheets.jsx', () => ({ bwSheet: vi.fn(), heightSheet: vi.fn(), goalSheet: vi.fn(), measurementsSheet: vi.fn() }))

const photo = 'data:image/jpeg;base64,eA=='
let host, root

it('sizes the viewer as a window with the photo proportions, never the whole screen', () => {
  const phone = { shellWidth: 390, shellHeight: 844 }
  const square = cardSize({ naturalWidth: 512, naturalHeight: 512, ...phone })
  expect(square.width).toBeLessThan(390); expect(square.height).toBeLessThan(844 * 0.8); expect(square.width).toBe(square.height)
  const portrait = cardSize({ naturalWidth: 300, naturalHeight: 400, ...phone })
  expect(portrait.height / portrait.width).toBeCloseTo(4 / 3, 1); expect(portrait.height).toBeLessThanOrEqual(844 * 0.78)
  const desktop = cardSize({ naturalWidth: 512, naturalHeight: 512, shellWidth: 1600, shellHeight: 1000 })
  expect(desktop.width).toBeLessThanOrEqual(520)
  expect(cardSize({ naturalWidth: 0, naturalHeight: 0, ...phone }).width).toBeGreaterThan(0)
})

it('fits the photo to the viewer and enlarges small images to fill it', () => {
  expect(fitPhoto({ naturalWidth: 512, naturalHeight: 512, containerWidth: 400, containerHeight: 800 })).toEqual({ width: 400, height: 400 })
  expect(fitPhoto({ naturalWidth: 200, naturalHeight: 400, containerWidth: 400, containerHeight: 400 })).toEqual({ width: 200, height: 400 })
  expect(fitPhoto({ naturalWidth: 0, naturalHeight: 0, containerWidth: 400, containerHeight: 800 })).toEqual({ width: 400, height: 800 })
})

it('zooms around a focus point and keeps that point fixed on screen', () => {
  const view = zoomAround({ scale: 1, x: 0, y: 0 }, 2, 100, -50)
  expect(view).toEqual({ scale: 2, x: -100, y: 50 })
  // The content point under the finger lands on the same screen position before and after.
  const before = { scale: 1.5, x: 30, y: -20 }, after = zoomAround(before, 3, 80, 60)
  const content = { x: (80 - before.x) / before.scale, y: (60 - before.y) / before.scale }
  expect(content.x * after.scale + after.x).toBeCloseTo(80)
  expect(content.y * after.scale + after.y).toBeCloseTo(60)
  expect(zoomAround({ scale: 1, x: 0, y: 0 }, 99, 0, 0).scale).toBe(MAX_SCALE)
  expect(zoomAround({ scale: 2, x: 5, y: 5 }, 0.1, 0, 0).scale).toBe(1)
})

it('never lets the zoomed photo be dragged past its own edges', () => {
  const size = { width: 400, height: 400, containerWidth: 400, containerHeight: 800 }
  expect(constrainView({ scale: 1, x: 90, y: 90 }, size)).toEqual({ scale: 1, x: 0, y: 0 })
  expect(constrainView({ scale: 2, x: 999, y: 999 }, size)).toEqual({ scale: 2, x: 200, y: 0 })
  expect(constrainView({ scale: 2, x: -999, y: -999 }, size)).toEqual({ scale: 2, x: -200, y: -0 })
  expect(constrainView({ scale: 50, x: NaN, y: NaN }, size).scale).toBe(MAX_SCALE)
})

const mountViewer = async (close = vi.fn()) => {
  await act(async () => root.render(<PhotoViewer src={photo} label="Alvin" close={close} />))
  const img = host.querySelector('img')
  await act(async () => { img.dispatchEvent(new Event('load')) })
  return { close, img, stage: host.querySelector('.photo-viewer-stage') }
}
const pointer = (target, type, x = 200, y = 400, id = 1) => {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 })
  Object.defineProperty(event, 'pointerId', { value: id })
  return act(async () => { target.dispatchEvent(event) })
}
const tap = async (target, x, y) => { await pointer(target, 'pointerdown', x, y); await pointer(target, 'pointerup', x, y) }

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  await setLang('en')
  Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, get: () => 400 })
  Object.defineProperty(HTMLElement.prototype, 'clientHeight', { configurable: true, get: () => 800 })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalWidth', { configurable: true, get: () => 512 })
  Object.defineProperty(HTMLImageElement.prototype, 'naturalHeight', { configurable: true, get: () => 512 })
  Element.prototype.getBoundingClientRect = () => ({ left: 0, top: 0, width: 400, height: 800, right: 400, bottom: 800, x: 0, y: 0 })
  useUI.setState({ sheets: [], toastMsg: '' })
  host = document.createElement('div'); document.body.append(host); root = createRoot(host)
})
afterEach(async () => { await act(async () => root.unmount()); host.remove(); useUI.setState({ sheets: [] }) })

it('double tap zooms in on the tapped spot and a second double tap restores it', async () => {
  const { stage, img } = await mountViewer()
  expect(stage.dataset.zoomed).toBe('false')
  await tap(stage, 200, 400); await tap(stage, 200, 400)
  expect(stage.dataset.zoomed).toBe('true')
  expect(img.style.transform).toContain(`scale(${DOUBLE_TAP_SCALE})`)
  await tap(stage, 200, 400); await tap(stage, 200, 400)
  expect(stage.dataset.zoomed).toBe('false')
  expect(img.style.transform).toContain('scale(1)')
})

it('zoom button, keyboard and wheel change the zoom; dragging pans only while zoomed', async () => {
  const { stage, img } = await mountViewer()
  const zoomButton = () => host.querySelector('[aria-pressed]')
  expect(zoomButton().getAttribute('aria-label')).toBe('Zoom in')
  await act(async () => zoomButton().click())
  expect(zoomButton().getAttribute('aria-label')).toBe('Zoom out')
  await pointer(stage, 'pointerdown', 200, 400); await pointer(stage, 'pointermove', 140, 400); await pointer(stage, 'pointerup', 140, 400)
  expect(img.style.transform).toContain('translate3d(-60px,0px,0)')
  await act(async () => zoomButton().click())
  expect(img.style.transform).toContain('translate3d(0px,0px,0) scale(1)')
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '+' })) })
  expect(stage.dataset.zoomed).toBe('true')
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: '0' })) })
  expect(stage.dataset.zoomed).toBe('false')
  await act(async () => { stage.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: -200, clientX: 200, clientY: 400 })) })
  expect(stage.dataset.zoomed).toBe('true')
})

it('closes from the close button, the dimmed page around it or a tap beside the photo, but not from a tap on it', async () => {
  const { close, stage } = await mountViewer()
  await tap(stage, 200, 400); expect(close).not.toHaveBeenCalled() // on the photo
  await act(async () => host.querySelector('[aria-label="Close"]').click()); expect(close).toHaveBeenCalledTimes(1)
  const shell = host.querySelector('.photo-viewer')
  await act(async () => shell.click()); expect(close).toHaveBeenCalledTimes(1) // a click with no press on the page does not dismiss
  await pointer(shell, 'pointerdown', 5, 5); await act(async () => shell.click()); expect(close).toHaveBeenCalledTimes(2)
  await new Promise(resolve => setTimeout(resolve, 340))
  await tap(stage, 200, 20); expect(close).toHaveBeenCalledTimes(3) // letterbox area above the square photo
})

it('opens full screen from the profile photo, stacks above the profile and closes on Escape', async () => {
  useStore.setState({ S: { ...structuredClone(DEF), profile: { name: 'Alvin', photo } }, user: null, ready: true, storageError: null })
  await act(async () => root.render(<><LocalProfile close={vi.fn()} /><Modals /></>))
  expect(host.querySelector('.photo-viewer')).toBeNull()
  const avatar = host.querySelector('button.profile-avatar')
  expect(avatar.getAttribute('aria-label')).toBe('View photo')
  await act(async () => avatar.click())
  const viewer = host.querySelector('.photo-viewer')
  expect(viewer).toBeTruthy()
  expect(viewer.querySelector('img').getAttribute('src')).toBe(photo)
  expect(viewer.querySelector('h2').textContent).toBe('Alvin')
  expect(useUI.getState().sheets.at(-1).kind).toBe('photo')
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })) })
  expect(host.querySelector('.photo-viewer')).toBeNull()
  expect(useStore.getState().S.profile).toEqual({ name: 'Alvin', photo }) // viewing never edits the profile
})

it('shows no viewer button when the profile has no photo', async () => {
  useStore.setState({ S: { ...structuredClone(DEF), profile: { name: 'Alvin', photo: null } }, user: null, ready: true, storageError: null })
  await act(async () => root.render(<LocalProfile close={vi.fn()} />))
  expect(host.querySelector('button.profile-avatar')).toBeNull()
  expect(host.querySelector('.profile-avatar')).toBeTruthy()
})
