import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { todayISO } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { buildReturnPlanState, returnToTrainingStatus } from '../lib/return-to-training.js'
import Icon from './Icon.jsx'
import { Button, Segmented } from './ui.jsx'
import './ReturnToTrainingModal.css'

const SET_MODE_OPTIONS = [
  { value: 'none', label: 'Keep sets' },
  { value: 'minus1', label: '−1 set' },
  { value: 'pct65', label: '65%' },
  { value: 'pct50', label: '50%' },
]

const LOAD_OPTIONS = [
  { value: 100, label: '100%' },
  { value: 90, label: '90%' },
  { value: 85, label: '85%' },
  { value: 75, label: '75%' },
  { value: 70, label: '70%' },
]

const REP_OPTIONS = [
  { value: 0, label: '0' },
  { value: -1, label: '−1' },
  { value: -2, label: '−2' },
]

export function ReturnToTrainingSummary({ config, weeks }) {
  const setLabel = config.setMode === 'none'
    ? t('Same sets')
    : config.setMode === 'minus1'
      ? t('−1 working set')
      : `${config.setPct || 65}% ${t('sets')}`
  return (
    <div className="rtt-pills">
      <span className="tag acc">{setLabel}</span>
      <span className="tag">{config.loadPct}% {t('load')}</span>
      {config.repDelta < 0 && <span className="tag">{t('{0} reps', config.repDelta)}</span>}
      <span className="tag">RIR {config.targetRir}</span>
      {weeks && <span className="tag">{weeks === 1 ? t('1 week') : t('{0} weeks', weeks)}</span>}
    </div>
  )
}

export default function ReturnToTrainingModal({ status: providedStatus, onContinue, onClose }) {
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const today = todayISO()
  const status = providedStatus || returnToTrainingStatus(S, today)
  const isEditing = !!status?.active
  const baseRec = status?.active
    ? { weeks: status.totalWeeks, week1: status.config }
    : (status?.recommended || { weeks: 1, week1: { setMode: 'minus1', setPct: 80, loadPct: 90, repDelta: -1, targetRir: 3 } })

  const [customize, setCustomize] = useState(isEditing)
  const [setMode, setSetMode] = useState(baseRec.week1.setMode)
  const [loadPct, setLoadPct] = useState(baseRec.week1.loadPct)
  const [repDelta, setRepDelta] = useState(baseRec.week1.repDelta)
  const [weeks, setWeeks] = useState(baseRec.weeks)

  const episodeKey = status?.plan?.episodeKey || status?.lastWorkoutDate || today
  const daysOff = status?.plan?.daysOff ?? status?.daysOff ?? 0
  const previewConfig = {
    setMode,
    setPct: setMode === 'pct50' ? 50 : setMode === 'pct65' ? 65 : setMode === 'none' ? 100 : 80,
    loadPct,
    repDelta,
    targetRir: baseRec.week1.targetRir ?? 3,
  }

  const accept = () => {
    const useRecommendedWeek2 = weeks === 2 && !isEditing && baseRec.week2 && setMode === baseRec.week1.setMode && loadPct === baseRec.week1.loadPct
    const plan = buildReturnPlanState({
      episodeKey,
      daysOff,
      startDate: status?.plan?.startDate || today,
      weeks,
      setMode,
      loadPct,
      repDelta,
      targetRir: baseRec.week1.targetRir ?? 3,
      disableIntensifiers: true,
      customWeek2: useRecommendedWeek2 ? baseRec.week2 : null,
    })
    update(s => { s.returnToTraining = plan })
    useUI.getState().toast(t('Return-to-training ramp-in active'))
    onClose?.()
    onContinue?.()
  }

  const decline = () => {
    update(s => {
      s.returnToTraining = {
        status: 'declined',
        episodeKey,
        daysOff,
        decidedAt: Date.now(),
      }
    })
    onClose?.()
    onContinue?.()
  }

  return (
    <div className="rtt-modal">
      <div className="rtt-badge"><Icon name="sparkles" /><span>{t('{0} days since your last workout', daysOff)}</span></div>
      <h3>{t(isEditing ? 'Adjust return-to-training plan' : 'Welcome back — ease back in?')}</h3>
      <p className="muted small rtt-copy">
        {t('After a break, temporarily trimming volume and load reduces heavy soreness while keeping your saved weekly routines intact.')}
      </p>

      <ReturnToTrainingSummary config={previewConfig} weeks={weeks} />

      <button type="button" className="rtt-toggle" aria-expanded={customize} onClick={() => setCustomize(v => !v)}>
        <span>{t('Customize')}</span>
        <Icon name={customize ? 'chevronUp' : 'chevronDown'} />
      </button>

      {customize && (
        <div className="rtt-controls">
          <label>
            <span className="small muted">{t('Working sets')}</span>
            <Segmented value={setMode} onChange={setSetMode} options={SET_MODE_OPTIONS.map(o => ({ value: o.value, label: t(o.label) }))} />
          </label>
          <label>
            <span className="small muted">{t('Load')}</span>
            <Segmented value={loadPct} onChange={setLoadPct} options={LOAD_OPTIONS} />
          </label>
          <div className="rtt-row">
            <label>
              <span className="small muted">{t('Rep adjustment')}</span>
              <Segmented value={repDelta} onChange={setRepDelta} options={REP_OPTIONS} />
            </label>
            <label>
              <span className="small muted">{t('Duration')}</span>
              <Segmented value={weeks} onChange={setWeeks} options={[{ value: 1, label: t('1 week') }, { value: 2, label: t('{0} weeks', 2) }]} />
            </label>
          </div>
        </div>
      )}

      <div className="rtt-actions">
        <Button variant="primary" icon="check" onClick={accept}>{t(isEditing ? 'Save adjustment' : 'Apply ramp-in')}</Button>
        <Button variant="ghost" className="dim" onClick={decline}>{t(isEditing ? 'End ramp-in' : 'Keep normal routine')}</Button>
      </div>
    </div>
  )
}
