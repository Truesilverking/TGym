import { useEffect, useRef, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import Icon from './Icon.jsx'
import './PhotoViewer.css'

export const MAX_SCALE = 5
export const DOUBLE_TAP_SCALE = 2.5
const DOUBLE_TAP_MS = 320, DOUBLE_TAP_DISTANCE = 32, MOVE_THRESHOLD = 6

const clamp = (value, min, max) => Math.min(max, Math.max(min, value))

// The photo as drawn at scale 1: "contain" inside the viewer, enlarged to fill it.
export function fitPhoto({ naturalWidth, naturalHeight, containerWidth, containerHeight }) {
  if (!(naturalWidth > 0) || !(naturalHeight > 0) || !(containerWidth > 0) || !(containerHeight > 0)) return { width: containerWidth || 0, height: containerHeight || 0 }
  const k = Math.min(containerWidth / naturalWidth, containerHeight / naturalHeight)
  return { width: naturalWidth * k, height: naturalHeight * k }
}

// Keep the zoomed photo covering the viewer: it can be dragged only while it is
// larger than the viewer along that axis. At scale 1 it is always centered.
export function constrainView(view, { width, height, containerWidth, containerHeight }) {
  const scale = clamp(Number.isFinite(view.scale) ? view.scale : 1, 1, MAX_SCALE)
  if (scale <= 1) return { scale: 1, x: 0, y: 0 }
  const limitX = Math.max(0, (width * scale - containerWidth) / 2)
  const limitY = Math.max(0, (height * scale - containerHeight) / 2)
  return { scale, x: clamp(Number.isFinite(view.x) ? view.x : 0, -limitX, limitX), y: clamp(Number.isFinite(view.y) ? view.y : 0, -limitY, limitY) }
}

// Change the scale while keeping the point (px, py), measured from the viewer
// center, fixed on screen. This is what makes pinch and double tap "focus".
export function zoomAround(view, nextScale, px, py) {
  const scale = clamp(nextScale, 1, MAX_SCALE), ratio = scale / view.scale
  return { scale, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio }
}

// The viewer is a large window over a dimmed page, not the whole screen: it
// takes the photo's own proportions inside a share of the available space.
export function cardSize({ naturalWidth, naturalHeight, shellWidth, shellHeight }) {
  const maxWidth = Math.min(shellWidth * 0.92, 520), maxHeight = Math.min(shellHeight * 0.78, 640)
  const nw = naturalWidth > 0 ? naturalWidth : 1, nh = naturalHeight > 0 ? naturalHeight : 1
  const k = Math.min(maxWidth / nw, maxHeight / nh)
  return { width: Math.max(1, Math.round(nw * k)), height: Math.max(1, Math.round(nh * k)) }
}

export default function PhotoViewer({ src, label, close }) {
  const shell = useRef(null), backdropPress = useRef(false)
  const stage = useRef(null), img = useRef(null)
  const [card, setCard] = useState(null)
  const view = useRef({ scale: 1, x: 0, y: 0 }), pointers = useRef(new Map()), gesture = useRef(null), lastTap = useRef(null)
  const [zoomed, setZoomed] = useState(false)
  const [failed, setFailed] = useState(false)

  const metrics = () => {
    const box = stage.current, el = img.current
    if (!box || !el) return null
    const containerWidth = box.clientWidth, containerHeight = box.clientHeight
    return { containerWidth, containerHeight, ...fitPhoto({ naturalWidth: el.naturalWidth, naturalHeight: el.naturalHeight, containerWidth, containerHeight }) }
  }
  const layout = () => {
    const host = shell.current, el = img.current
    if (!host || !host.clientWidth || !host.clientHeight) return
    setCard(cardSize({ naturalWidth: el?.naturalWidth, naturalHeight: el?.naturalHeight, shellWidth: host.clientWidth, shellHeight: host.clientHeight }))
  }
  const apply = (next, { animate = false } = {}) => {
    const size = metrics(), el = img.current
    if (!size || !el) return
    const v = view.current = constrainView(next, size)
    el.style.transition = animate ? 'transform .22s cubic-bezier(.2,.75,.25,1)' : 'none'
    el.style.transform = `translate3d(${v.x}px,${v.y}px,0) scale(${v.scale})`
    setZoomed(v.scale > 1.001)
  }
  const fromCenter = (clientX, clientY) => {
    const r = stage.current.getBoundingClientRect()
    return { x: clientX - (r.left + r.width / 2), y: clientY - (r.top + r.height / 2) }
  }
  const toggleZoom = (point = { x: 0, y: 0 }) => {
    if (view.current.scale > 1.001) apply({ scale: 1, x: 0, y: 0 }, { animate: true })
    else apply(zoomAround(view.current, DOUBLE_TAP_SCALE, point.x, point.y), { animate: true })
  }
  const insidePhoto = point => {
    const size = metrics()
    return !!size && Math.abs(point.x) <= size.width / 2 && Math.abs(point.y) <= size.height / 2
  }

  const startPan = (pointer, moved) => {
    gesture.current = { type: 'pan', startX: pointer.x, startY: pointer.y, view: { ...view.current }, moved, start: performance.now() }
  }
  const down = event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    stage.current.setPointerCapture?.(event.pointerId)
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointers.current.size === 1) startPan({ x: event.clientX, y: event.clientY }, false)
    else if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      gesture.current = { type: 'pinch', distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), view: { ...view.current }, mid: fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2) }
      lastTap.current = null
    }
  }
  const move = event => {
    if (!pointers.current.has(event.pointerId)) return
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const g = gesture.current
    if (!g) return
    if (g.type === 'pinch' && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()]
      const distance = Math.hypot(a.x - b.x, a.y - b.y), mid = fromCenter((a.x + b.x) / 2, (a.y + b.y) / 2)
      const base = zoomAround(g.view, g.view.scale * distance / g.distance, g.mid.x, g.mid.y)
      apply({ ...base, x: base.x + mid.x - g.mid.x, y: base.y + mid.y - g.mid.y })
    } else if (g.type === 'pan') {
      const dx = event.clientX - g.startX, dy = event.clientY - g.startY
      if (Math.hypot(dx, dy) > MOVE_THRESHOLD) g.moved = true
      if (g.view.scale > 1.001) apply({ ...g.view, x: g.view.x + dx, y: g.view.y + dy })
    }
  }
  const up = (event, cancelled = false) => {
    if (!pointers.current.has(event.pointerId)) return
    const g = gesture.current
    pointers.current.delete(event.pointerId)
    stage.current.releasePointerCapture?.(event.pointerId)
    if (g?.type === 'pinch') {
      if (view.current.scale < 1.05) apply({ scale: 1, x: 0, y: 0 }, { animate: true })
      const remaining = [...pointers.current.values()][0]
      if (remaining) startPan(remaining, true); else gesture.current = null
      return
    }
    if (pointers.current.size) return
    gesture.current = null
    if (cancelled || !g || g.moved) { lastTap.current = null; return }
    const point = fromCenter(event.clientX, event.clientY), now = performance.now(), previous = lastTap.current
    if (previous && now - previous.time < DOUBLE_TAP_MS && Math.hypot(point.x - previous.x, point.y - previous.y) < DOUBLE_TAP_DISTANCE) {
      lastTap.current = null; toggleZoom(point)
    } else {
      lastTap.current = { time: now, x: point.x, y: point.y }
      // A single tap beside the photo (not on it) dismisses the viewer, like a backdrop.
      if (view.current.scale <= 1.001 && !insidePhoto(point)) close()
    }
  }

  useEffect(() => {
    const box = stage.current
    if (!box) return
    const wheel = event => {
      event.preventDefault()
      const point = fromCenter(event.clientX, event.clientY)
      const factor = Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0025))
      apply(zoomAround(view.current, view.current.scale * factor, point.x, point.y))
    }
    box.addEventListener('wheel', wheel, { passive: false })
    const resize = () => { layout(); apply(view.current) }
    layout()
    window.addEventListener('resize', resize)
    const key = event => {
      if (event.key === '+' || event.key === '=') { event.preventDefault(); apply(zoomAround(view.current, view.current.scale * 1.5, 0, 0), { animate: true }) }
      else if (event.key === '-' || event.key === '_') { event.preventDefault(); apply(zoomAround(view.current, view.current.scale / 1.5, 0, 0), { animate: true }) }
      else if (event.key === '0') { event.preventDefault(); apply({ scale: 1, x: 0, y: 0 }, { animate: true }) }
    }
    window.addEventListener('keydown', key)
    return () => { box.removeEventListener('wheel', wheel); window.removeEventListener('resize', resize); window.removeEventListener('keydown', key) }
  }, [])

  // The card size changes after layout; keep the zoom limits in step with it.
  useEffect(() => { apply(view.current) }, [card])

  // Only a press that began on the dimmed page may dismiss it, never the tail of a touch that opened the viewer.
  return <div ref={shell} className="photo-viewer" data-testid="photo-viewer"
    onPointerDown={event => { backdropPress.current = event.target === event.currentTarget }}
    onClick={event => { const armed = backdropPress.current; backdropPress.current = false; if (armed && event.target === event.currentTarget) close() }}>
    <div className="photo-viewer-card" style={card ? { width: card.width, height: card.height } : undefined}>
    <div className="photo-viewer-bar">
      <h2 className="photo-viewer-title">{label}</h2>
      {!failed && <button type="button" className="iconbtn photo-viewer-btn" aria-pressed={zoomed} aria-label={t(zoomed ? 'Zoom out' : 'Zoom in')} onClick={() => toggleZoom()}><Icon name={zoomed ? 'minus' : 'plus'} /></button>}
      <button type="button" className="iconbtn photo-viewer-btn" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>
    </div>
    <div ref={stage} className="photo-viewer-stage" data-zoomed={zoomed ? 'true' : 'false'}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={event => up(event, true)} onLostPointerCapture={event => up(event, true)}>
      <div className="photo-viewer-frame">
        {failed ? <p className="photo-viewer-error" role="alert">{t('The image could not be read. Try another photo.')}</p>
          : <img ref={img} className="photo-viewer-img" src={src} alt={label} draggable="false" onLoad={() => { layout(); apply(view.current) }} onError={() => setFailed(true)} />}
      </div>
    </div>
    </div>
  </div>
}

export const openPhotoViewer = (src, label = t('Profile photo')) => useUI.getState().openSheet(close => <PhotoViewer src={src} label={label} close={close} />, { kind: 'photo' })
