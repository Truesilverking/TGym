import { useEffect, useRef, useId } from 'react'
import { useUI } from '../store/useUI.js'
import Icon from './Icon.jsx'
import { t } from '../lib/i18n.js'

// One bottom sheet (or centered dialog) with swipe-to-dismiss.
function Sheet({ sheet, active }) {
  const { closeSheet } = useUI()
  const ref = useRef(null)
  const panel = useRef(null)
  const titleId = useId()
  const opener = useRef(null)
  const backdropPress = useRef(null)
  // A long hold can open a sheet before the initiating contact ends. Its
  // compatibility mouse click may then land on this new backdrop. Only a
  // pointer gesture that started here can dismiss it; mousedown cannot arm it.
  useEffect(() => {
    const reset = () => { backdropPress.current = null }
    const release = event => {
      const press = backdropPress.current
      if (press && event.pointerId === press.id && event.isPrimary !== false && event.target === press.target) press.released = true
      else reset()
    }
    const multi = event => { if (event.touches?.length > 1) reset() }
    const hidden = () => { if (document.hidden) reset() }
    window.addEventListener('pointerdown', reset, true)
    window.addEventListener('pointerup', release, true)
    window.addEventListener('pointercancel', reset, true)
    window.addEventListener('blur', reset)
    document.addEventListener('touchstart', multi, true)
    document.addEventListener('visibilitychange', hidden)
    return () => {
      window.removeEventListener('pointerdown', reset, true)
      window.removeEventListener('pointerup', release, true)
      window.removeEventListener('pointercancel', reset, true)
      window.removeEventListener('blur', reset)
      document.removeEventListener('touchstart', multi, true)
      document.removeEventListener('visibilitychange', hidden)
    }
  }, [])
  useEffect(() => { backdropPress.current = null }, [active, sheet.locked])
  const backdropDown = event => {
    if (active && !sheet.locked && event.button === 0 && event.isPrimary !== false && event.target === event.currentTarget) {
      backdropPress.current = { id: event.pointerId, target: event.currentTarget, released: false }
    }
  }
  const backdropClick = event => {
    const press = backdropPress.current
    backdropPress.current = null
    if (active && !sheet.locked && (event.detail === 0 || (press?.target === event.currentTarget && press.released))) closeSheet(sheet.id)
  }
  useEffect(() => {
    if (!active || !panel.current) return
    const el = panel.current
    opener.current ||= document.activeElement
    const previous = opener.current
    const heading = el.querySelector('h1,h2,h3')
    if (heading) { heading.id ||= titleId; el.setAttribute('aria-labelledby', heading.id) }
    if (!el.contains(document.activeElement)) el.focus()
    const trap = e => {
      if (e.key !== 'Tab') return
      const controls = [...el.querySelectorAll('button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')]
        .filter(node => node.getClientRects().length && !node.closest('[hidden],[inert]'))
      const first = controls[0], last = controls.at(-1)
      if (!first) { e.preventDefault(); el.focus(); return }
      if (e.shiftKey && (document.activeElement === first || document.activeElement === el)) { e.preventDefault(); last.focus() }
      else if (!e.shiftKey && (document.activeElement === last || document.activeElement === el)) { e.preventDefault(); first.focus() }
    }
    el.addEventListener('keydown', trap)
    return () => { el.removeEventListener('keydown', trap); queueMicrotask(() => { if (previous?.isConnected && !previous.closest?.('[inert]')) previous.focus?.() }) }
  }, [active, titleId])
  const drag = useRef({ startY: null, delta: 0 })
  const ownsGesture = target => target?.closest?.('button,a,input,select,textarea,label,summary,[role="button"],[contenteditable="true"],[data-nodrag]')

  const onTouchStart = e => {
    const el = ref.current
    // a gesture that begins on a slider (or opted-out control) belongs to that control,
    // not to the sheet's swipe-to-dismiss — so it keeps working while you drag
    if (ownsGesture(e.target)) {
      drag.current = { startY: null, delta: 0 }
      return
    }
    drag.current = { startY: el.scrollTop <= 0 ? e.touches[0].clientY : null, delta: 0 }
  }
  const onTouchMove = e => {
    const el = ref.current, d = drag.current
    if (d.startY === null) return
    d.delta = e.touches[0].clientY - d.startY
    if (d.delta > 8 && el.scrollTop <= 0) {
      e.preventDefault()
      el.style.transition = 'none'
      el.style.transform = `translateY(${d.delta}px)`
    } else { d.delta = 0; el.style.transform = '' }
  }
  const onTouchEnd = () => {
    const el = ref.current, d = drag.current
    if (d.startY === null) return
    el.style.transition = 'transform .2s'
    if (d.delta > 90 && !sheet.locked) { el.style.transform = 'translateY(110%)'; setTimeout(() => closeSheet(sheet.id), 180) }
    else el.style.transform = ''
    d.startY = null
  }
  const onTouchCancel = () => {
    drag.current = {startY:null,delta:0}
    if(ref.current){ref.current.style.transition='';ref.current.style.transform=''}
  }
  // Mouse drag (desktop testing / trackpads): same swipe-to-dismiss behaviour.
  const onMouseDown = e => {
    if (e.button !== 0) return
    if (ownsGesture(e.target)) {
      drag.current = { startY: null, delta: 0 }
      return
    }
    const el = ref.current
    drag.current = { startY: el.scrollTop <= 0 ? e.clientY : null, delta: 0 }
  }
  const onMouseMove = e => {
    const el = ref.current, d = drag.current
    if (d.startY === null) return
    d.delta = e.clientY - d.startY
    if (d.delta > 8 && el.scrollTop <= 0) {
      e.preventDefault()
      el.style.transition = 'none'
      el.style.transform = `translateY(${d.delta}px)`
    } else { d.delta = 0; el.style.transform = '' }
  }
  const onMouseUp = () => onTouchEnd()

  // non-passive touchmove so preventDefault works (bottom sheets only; centered dialogs have no ref)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      el.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  const close = () => closeSheet(sheet.id)
  const toolbar = <div className="sheet-tools">
    {sheet.kind !== 'center' && <div className="grab" aria-hidden="true" />}
    {!sheet.locked && <button type="button" className="iconbtn sheet-close" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button>}
  </div>
  // Full-screen photo viewer: its own black stage, no card, no swipe-to-dismiss
  // (the gestures belong to pinch, pan and double-tap zoom). Back and Escape still close it.
  if (sheet.kind === 'photo') {
    return (
      <div inert={!active} aria-hidden={!active || undefined}>
        <div className="photo-viewer-host" ref={panel} role="dialog" aria-label="TGym" aria-modal={active || undefined} tabIndex={-1}>{sheet.render(close)}</div>
      </div>
    )
  }
  if (sheet.kind === 'center') {
    return (
      <div inert={!active} aria-hidden={!active || undefined}>
        <div className="mback" onPointerDown={backdropDown} onClick={backdropClick} />
        <div className="center" ref={panel} role="dialog" aria-label="TGym" aria-modal={active || undefined} tabIndex={-1}>{toolbar}{sheet.render(close)}</div>
      </div>
    )
  }
  return (
    <div inert={!active} aria-hidden={!active || undefined}>
      <div className="mback" onPointerDown={backdropDown} onClick={backdropClick} />
      <div className="sheet" role="dialog" aria-label="TGym" aria-modal={active || undefined} tabIndex={-1} ref={el => { ref.current = el; panel.current = el }} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
        {toolbar}
        {sheet.render(close)}
      </div>
    </div>
  )
}

export default function Modals() {
  const sheets = useUI(s => s.sheets)
  const closeSheet = useUI(s => s.closeSheet)
  const prevLen = useRef(0)
  const pendingRewind = useRef(null)
  const historyObserver = useRef(null)
  const entrySequence = useRef(0)
  const historyOwner = useRef(null)
  historyOwner.current ||= `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  const pushedEntries = useRef(0)
  const sheetEntries = useRef([])

  const stopObservingHistory = () => {
    const observer = historyObserver.current
    if (!observer) return
    for (const method of ['pushState','replaceState']) {
      if (history[method] === observer[method]) history[method] = observer.original[method]
    }
    historyObserver.current = null
  }
  const rewindClosedEntries = entries => {
    const current = pendingRewind.current
    if (current) {
      entries.forEach(entry => current.closed.set(entry.id,entry))
      return // The first traversal will also skip these newly closed entries.
    }
    const pending = {closed:new Map(entries.map(entry => [entry.id,entry])),changes:[]}
    pendingRewind.current = pending
    const observer = {original:{pushState:history.pushState,replaceState:history.replaceState}}
    for (const method of ['pushState','replaceState']) {
      observer[method] = function(...args) {
        const result = observer.original[method].apply(this,args)
        // Observe only successful writes, using the browser's cloned state and
        // resolved URL. Navigation and a newly opened sheet stay immediate.
        pendingRewind.current?.changes.push({method,state:history.state,url:location.href})
        return result
      }
      history[method] = observer[method]
    }
    historyObserver.current = observer
    try { history.go(-entries.length) }
    catch {
      pendingRewind.current = null; stopObservingHistory()
      pushedEntries.current += entries.length // Unspent entries remain counted.
    }
  }

  // Every opened sheet gets a history entry so Android back dismisses it instead of
  // leaving the page (issue #63). Keep the pushed-entry count and each active sheet's
  // live-entry status explicit: sheet count cannot tell whether popstate already spent
  // an entry (especially for a locked sheet) or whether several sheets opened at once.
  useEffect(() => {
    const prev = prevLen.current
    prevLen.current = sheets.length
    if (sheets.length > prev) {
      for (let i = prev; i < sheets.length; i++) {
        const order = ++entrySequence.current, id = `${historyOwner.current}:${order}`
        sheetEntries.current.push({ id, order, openedAt: location.href, live: true })
        // Preserve the router index/key; replacing them made subsequent page
        // pushes carry idx:null and broke Back after a sheet was opened.
        history.pushState({ ...history.state, openGymSheet: true, openGymSheetId:id }, '')
        pushedEntries.current++
      }
    } else if (sheets.length < prev) {
      const closedEntries = sheetEntries.current.splice(sheets.length, prev - sheets.length)
      const rewind = closedEntries.filter(entry =>
        entry.live && !(typeof entry.openedAt === 'string' && location.href !== entry.openedAt))
      if (rewind.length > 0) {
        pushedEntries.current = Math.max(0, pushedEntries.current - rewind.length)
        rewindClosedEntries(rewind)
      }
      // Entries skipped because the app moved on remain in pushedEntries as deliberate
      // leaks until a later popstate consumes them with no corresponding active sheet.
    }
  }, [sheets.length])

  useEffect(() => {
    const onPop = event => {
      const pending = pendingRewind.current
      if (pending) {
        // history.go is asynchronous. Another close may have retired the entry
        // we reached, or a new push may have shifted the browser's target.
        if (pending.closed.has(history.state?.openGymSheetId)) {
          event.stopImmediatePropagation()
          try { history.go(-1) }
          catch {
            const reached = pending.closed.get(history.state.openGymSheetId)
            pushedEntries.current += [...pending.closed.values()].filter(entry => entry.order <= reached.order).length
            pendingRewind.current = null; stopObservingHistory()
          }
          return
        }
        pendingRewind.current = null
        stopObservingHistory()
        // Reapply intervening successful writes before React Router's bubble
        // listener reads location/history.state. Replay push as push, retaining
        // the real previous page; replacing that page would corrupt Back.
        for (const change of pending.changes) {
          if (!pending.closed.has(change.state?.openGymSheetId)) history[change.method](change.state,'',change.url)
        }
        return
      }
      if (pushedEntries.current <= 0) return
      pushedEntries.current--
      // The browser has already spent one pushed entry. Mark the latest live active
      // sheet entry spent even when the sheet is locked; with no active entry this is a
      // moved-on leak, which is still accounted for by the counter decrement above.
      for (let i = sheetEntries.current.length - 1; i >= 0; i--) {
        if (sheetEntries.current[i].live) {
          sheetEntries.current[i].live = false
          break
        }
      }
      const currentSheets = useUI.getState().sheets
      const top = currentSheets[currentSheets.length - 1]
      if (top && !top.locked) closeSheet(top.id)
    }
    window.addEventListener('popstate', onPop, true)
    return () => {
      window.removeEventListener('popstate', onPop, true)
      pendingRewind.current = null; stopObservingHistory()
    }
  }, [closeSheet])

  // lock the page behind any open sheet (iOS-safe)
  useEffect(() => {
    if (!sheets.length) return
    const onKey = e => { if (e.key === 'Escape') { const top = useUI.getState().sheets[useUI.getState().sheets.length - 1]; if (top && !top.locked) useUI.getState().closeSheet(top.id) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheets.length])
  useEffect(() => {
    if (!sheets.length) return
    const behind = [...document.querySelectorAll('#app, #tabbar, #timer')].map(el => [el, el.hasAttribute('inert')])
    behind.forEach(([el]) => el.setAttribute('inert', ''))
    const y = window.scrollY || 0
    const b = document.body.style
    b.position = 'fixed'; b.top = -y + 'px'; b.left = '0'; b.right = '0'; b.width = '100%'
    return () => {
      behind.forEach(([el, wasInert]) => { if (!wasInert) el.removeAttribute('inert') })
      b.position = b.top = b.left = b.right = b.width = ''
      window.scrollTo(0, y)
    }
  }, [sheets.length > 0])

  if (!sheets.length) return null
  return (
    <div id="modal-root" className="open">
      {sheets.map((s, i) => <Sheet key={s.id} sheet={s} active={i === sheets.length - 1} />)}
    </div>
  )
}
