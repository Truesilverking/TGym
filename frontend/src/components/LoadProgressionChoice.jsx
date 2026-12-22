import { useId, useLayoutEffect, useRef } from 'react'
import { t } from '../lib/i18n.js'
import { fmtWeight } from '../lib/format.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import './LoadProgressionChoice.css'

export default function LoadProgressionChoice({ progression, unit, topBack, exerciseName, disabled, onChoose }) {
  const titleId = useId()
  const dialogRef = useRef(null)
  const pending = progression?.status === 'pending'

  useLayoutEffect(() => {
    const node = dialogRef.current
    if (!node || !pending) return
    const open = () => {
      try {
        if (typeof node.showModal === 'function') {
          if (!node.open) node.showModal()
        } else {
          node.setAttribute('open', '')
        }
      } catch {
        node.setAttribute('open', '')
      }
    }
    open()
    return () => {
      try {
        if (typeof node.close === 'function' && node.open) node.close()
        else node.removeAttribute('open')
      } catch {
        node.removeAttribute('open')
      }
    }
  }, [pending])

  if (!pending) return null

  return (
    <dialog
      ref={dialogRef}
      className="load-progression-dialog"
      aria-labelledby={titleId}
      {...{ closedby: 'none' }}
      onCancel={e => { e.preventDefault() }}
    >
      <section className="load-progression-choice" aria-label={t('Weight increase')}>
        <div className="load-progression-question">
          <Icon name="arrowUp" />
          <h2 id={titleId}>{t('Ready to increase the weight?')}</h2>
        </div>
        {(exerciseName || topBack) && (
          <div className="load-progression-meta">
            {exerciseName && <span className="load-progression-ex">{exerciseName}</span>}
            {topBack && <span className="tag">Top + Back-off</span>}
          </div>
        )}
        <div className="load-progression-values">
          <span>{t('Current weight')}<b>{fmtWeight(progression.previousWeight)} <small>{unit}</small></b></span>
          <Icon name="chevronRight" />
          <span>{t('Proposed weight')}<b>{fmtWeight(progression.nextWeight)} <small>{unit}</small></b></span>
        </div>
        <div className="load-progression-actions">
          <Button size="sm" data-load-choice="decline" disabled={disabled} onClick={() => onChoose(false)}>{t('Keep current weight')}</Button>
          <Button size="sm" data-load-choice="accept" variant="primary" icon="arrowUp" disabled={disabled} onClick={() => onChoose(true)}>{t('Yes, increase')}</Button>
        </div>
      </section>
    </dialog>
  )
}
