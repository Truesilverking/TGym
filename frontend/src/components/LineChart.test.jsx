// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import LineChart from './LineChart.jsx'
import { fmtDate, isoOf } from '../lib/format.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

const point = (year, month, day, y) => ({
  d: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
  t: new Date(year, month - 1, day, 12).getTime(),
  y
})

const firstPoints = [
  { t: Date.UTC(2026, 0, 1), y: 80, d: '2026-01-01' },
  { t: Date.UTC(2026, 0, 15), y: 82, d: '2026-01-15' },
]
const nextPoints = [
  { t: Date.UTC(2026, 1, 1), y: 78, d: '2026-02-01' },
  { t: Date.UTC(2026, 1, 15), y: 79, d: '2026-02-15' },
]

function renderChart(points) {
  act(() => root.render(<LineChart points={points} axes={false} unit="kg" />))
}

function hoverAt(clientX) {
  act(() => {
    container.querySelector('.chart-i').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX }))
  })
  return container.querySelector('.ctip').textContent
}

describe('LineChart hover date', () => {
  it('keeps distinct whole-unit axes for a weight range smaller than one unit', () => {
    const points = [point(2026, 1, 15, 70.1), point(2026, 2, 15, 70.4)]
    act(() => root.render(<LineChart points={points} unit="kg"/>))
    const labels = [...container.querySelectorAll('svg text[text-anchor="end"]')].map(node => node.textContent)
    expect(labels).toEqual(['70', '71'])
    expect(points.map(p => p.y)).toEqual([70.1, 70.4])
  })
  it('shows whole weight units while retaining fractional points and other metric precision', () => {
    const first = point(2026, 1, 15, 70.25)
    const last = point(2026, 2, 15, 70.75)
    act(() => root.render(<LineChart points={[first,last]} unit="kg" goal={72.25}/>))
    expect(hoverAt(0)).toBe(`${fmtDate(first.d, true)} · 70 kg`)
    expect(hoverAt(340)).toBe(`${fmtDate(last.d, true)} · 71 kg`)
    const labels = [...container.querySelectorAll('svg text[text-anchor="end"]')].map(node => node.textContent)
    expect(labels.every(label => /^\d+$/.test(label))).toBe(true)
    expect(first.y).toBe(70.25)
    expect(last.y).toBe(70.75)
    act(() => root.render(<LineChart points={[first,last]} unit="km"/>))
    expect(hoverAt(0)).toBe(`${fmtDate(first.d, true)} · 70.3 km`)
  })

  it('uses a display formatter for effort without altering numeric chart points', () => {
    const first = point(2026, 1, 15, 0)
    act(() => root.render(<LineChart points={[first, point(2026, 2, 15, 2)]} unit="RIR" formatValue={v => v === 0 ? 'Failure' : `RIR ${v}`} />))
    expect(hoverAt(0)).toBe(`${fmtDate(first.d, true)} · Failure`)
    expect(hoverAt(340)).toBe(`${fmtDate('2026-02-15', true)} · RIR 2`)
    expect(first.y).toBe(0)
  })

  it('keeps same-year points in the compact format', () => {
    const first = point(2026, 1, 15, 70)
    renderChart([first, point(2026, 2, 15, 71)])

    expect(hoverAt(0)).toBe(`${fmtDate(first.d, true)} · 70 kg`)
  })

  it('includes the calendar year at a short cross-year boundary', () => {
    const first = point(2025, 11, 30, 70)
    const last = point(2026, 2, 1, 71)
    renderChart([first, last])

    expect(hoverAt(0)).toBe(`${fmtDate(first.d, true, true)} · 70 kg`)
    expect(hoverAt(340)).toBe(`${fmtDate(last.d, true, true)} · 71 kg`)
  })

  it('keeps a single point compact', () => {
    const only = point(2026, 7, 4, 70)
    renderChart([only])

    expect(hoverAt(170)).toBe(`${fmtDate(only.d, true)} · 70 kg`)
  })

  it('uses timestamp-only points when deciding whether to show the year', () => {
    const first = point(2025, 12, 31, 70)
    const last = point(2026, 1, 1, 71)
    const timestampOnly = [{ t: first.t, y: first.y }, { t: last.t, y: last.y }]
    renderChart(timestampOnly)

    const lastIso = isoOf(new Date(last.t))
    expect(hoverAt(340)).toBe(`${fmtDate(lastIso, true, true)} · 71 kg`)
  })
})

describe('LineChart hover state', () => {
  it('clears the tooltip and hover markers when points are replaced, then allows hovering again', () => {
    renderChart(firstPoints)
    hoverAt(170)

    expect(container.querySelector('.ctip')).toBeTruthy()
    expect(container.querySelector('.cvl')).toBeTruthy()
    expect(container.querySelector('.chl')).toBeTruthy()

    renderChart(nextPoints)

    expect(container.querySelector('.ctip')).toBeNull()
    expect(container.querySelector('.cvl')).toBeNull()
    expect(container.querySelector('.chl')).toBeNull()

    hoverAt(170)
    expect(container.querySelector('.ctip')).toBeTruthy()
    expect(container.querySelector('.cvl')).toBeTruthy()
  })

  it('renders an optional trend overlay polyline without changing axes or points', () => {
    const trend = [
      { t: firstPoints[0].t, y: 80.5, d: firstPoints[0].d },
      { t: firstPoints[1].t, y: 81.5, d: firstPoints[1].d },
    ]
    act(() => root.render(<LineChart points={firstPoints} trendPoints={trend} unit="kg" />))
    const poly = container.querySelector('svg polyline.chart-trend')
    expect(poly).toBeTruthy()
    expect(poly.getAttribute('stroke-dasharray')).toBe('5 4')
  })

  it('omits area polygon for single-point charts and keeps top goal label unclipped', () => {
    act(() => root.render(<LineChart points={[firstPoints[0]]} unit="kg" />))
    expect(container.querySelector('svg polygon')).toBeNull()

    act(() => root.render(<LineChart points={firstPoints} unit="kg" goal={90} />))
    const polygon = container.querySelector('svg polygon')
    expect(polygon).toBeTruthy()
    // Multi-point area starts at first point X (40), not left edge
    expect(polygon.getAttribute('points').startsWith('40.0,')).toBe(true)
    const goalText = [...container.querySelectorAll('svg text')].find(t => t.textContent === '90')
    expect(goalText).toBeTruthy()
    expect(Number(goalText.getAttribute('y'))).toBeGreaterThanOrEqual(14)
  })
})
