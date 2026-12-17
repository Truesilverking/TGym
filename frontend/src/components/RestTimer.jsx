import { useEffect } from 'react'
import { useShallow } from 'zustand/react/shallow'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { useLang, t } from '../lib/i18n.js'
import { Button } from './ui.jsx'

const clock = sec => Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0')

// One bar, two meanings: the rest countdown between sets, and the work countdown during a
// timed set (issue #16). They are mutually exclusive by construction — startWork() stops any
// running rest — so the bar can never have to show both, and a work set gets its own colour
// plus a "Done" that logs the time actually held.
export default function RestTimer() {
  const { timer, work, addRest, stopRest, finishWorkEarly, stopWork } = useUI(
    useShallow(s => ({ timer: s.timer, work: s.work, addRest: s.addRest, stopRest: s.stopRest, finishWorkEarly: s.finishWorkEarly, stopWork: s.stopWork }))
  )
  useStore(useShallow(s => [s.S.exerciseNameMode, s.S.exerciseAliases]))
  useLang()
  const on = work || timer
  // The bar is fixed above the tab bar and floats over whatever is beneath it — during a
  // rest that was the next set's row. Extra bottom padding lets the page scroll clear.
  useEffect(() => {
    document.body.classList.toggle('resting', !!on)
    return () => document.body.classList.remove('resting')
  }, [!!on])
  if (!on) return null
  const pct = (on.left / on.total) * 100
  const workLabel = work?.getLabel?.() ?? work?.label

  if (work) return (
    <div id="timer" className="working">
      <div className="t">{clock(work.left)}</div>
      <div className="grow">
        {workLabel && <div className="lbl">{workLabel}</div>}
        <div className="bar"><i style={{ width: pct + '%' }} /></div>
      </div>
      <Button size="sm" onClick={stopWork}>{t('Cancel')}</Button>
      <Button size="sm" variant="primary" icon="check" onClick={finishWorkEarly}>{t('Done')}</Button>
    </div>
  )
  // Compact clock and touch-sized controls share a row; progress stays underneath.
  return (
    <div id="timer" className="rest">
      <div className="head">
        <div><div className="lbl">{t('Rest')}</div><div className="t" aria-label={t('Rest')+': '+clock(timer.left)}>{clock(timer.left)}</div></div>
      </div>
      <div className="acts">
        <Button size="sm" icon="minus" onClick={() => addRest(-15)}>15s</Button>
        <Button size="sm" icon="plus" onClick={() => addRest(15)}>15s</Button>
        <Button size="sm" variant="primary" className="skip" onClick={stopRest}>{t('Skip')}</Button>
      </div>
      <div className="bar"><i style={{ width: pct + '%' }} /></div>
    </div>
  )
}
