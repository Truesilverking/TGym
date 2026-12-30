import { useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, dateLocale } from '../lib/i18n.js'
import { DAYS, DAYN, fmtDate, todayISO } from '../lib/format.js'
import {
  CUSTOM_LINKS,
  CUSTOM_MAX,
  customReminderState,
  newCustomReminder,
  validateCustomReminder,
} from '../lib/custom-reminders.js'
import ReminderPanel, { ReminderStatus, useReminderActions } from './ReminderPanel.jsx'
import ReminderTimeField from './ReminderTimeField.jsx'
import { Button, NumberField, Switch } from './ui.jsx'
import Icon from './Icon.jsx'
import './CustomReminders.css'

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0]
const UNIT_MAX = { days: 365, weeks: 52, months: 12 }

function repeatSummary(r) {
  const rep = r.repeat || {}
  if (rep.type === 'once') return rep.date ? `${t('Once')} · ${fmtDate(rep.date, true)}` : t('Once')
  if (rep.type === 'daily') return t('Daily')
  if (rep.type === 'weekdays') {
    const days = DAY_ORDER.filter(d => (rep.days || []).includes(d)).map(d => t(DAYS[d]))
    return days.join(', ') || t('Specific days')
  }
  if (rep.type === 'interval') {
    const unitLabel = rep.unit === 'days' ? t('Days') : rep.unit === 'months' ? t('Months') : t('Weeks')
    return `${t('Every {0}', rep.value || 1)} ${unitLabel.toLowerCase()}`
  }
  return ''
}

function statusSummary(r, now) {
  const st = customReminderState(r, now)
  if (st.status === 'disabled') return t('Off')
  if (st.status === 'pending') return t('Pending')
  if (st.status === 'snoozed' && st.snoozedUntil) {
    return t('Snoozed until {0}', st.snoozedUntil.toLocaleString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }))
  }
  if (st.status === 'upcoming' && st.occurrence) return t('Next: {0}', fmtDate(st.occurrence, true))
  if (st.status === 'done') return t('Done')
  return ''
}

export function CustomReminderEditor({ initial = null, close }) {
  const { commit, busy } = useReminderActions('custom')
  const [draft, setDraft] = useState(() => initial ? structuredClone(initial) : newCustomReminder(todayISO()))
  const [submitted, setSubmitted] = useState(false)
  const validation = validateCustomReminder(draft)
  const set = changes => setDraft(prev => ({ ...prev, ...changes }))
  const setRepeat = type => {
    if (type === 'once') set({ repeat: { type: 'once', date: draft.repeat?.date || draft.startDate || todayISO() } })
    else if (type === 'daily') set({ repeat: { type: 'daily' } })
    else if (type === 'weekdays') set({ repeat: { type: 'weekdays', days: draft.repeat?.days?.length ? draft.repeat.days : [1, 3, 5] } })
    else set({ repeat: { type: 'interval', value: draft.repeat?.value || 2, unit: draft.repeat?.unit || 'weeks' }, startDate: draft.startDate || todayISO() })
  }
  const toggleDay = day => {
    const current = Array.isArray(draft.repeat?.days) ? draft.repeat.days : []
    const next = current.includes(day) ? current.filter(d => d !== day) : [...current, day]
    set({ repeat: { type: 'weekdays', days: next } })
  }
  const save = async e => {
    e?.preventDefault()
    setSubmitted(true)
    if (!validation.valid) return
    const now = Date.now()
    const clean = {
      ...draft,
      title: draft.title.trim(),
      note: (draft.note || '').trim(),
      updatedAt: now,
    }
    const ok = await commit(s => {
      s.customReminders = Array.isArray(s.customReminders) ? [...s.customReminders] : []
      const idx = s.customReminders.findIndex(item => item?.id === clean.id)
      if (idx >= 0) s.customReminders[idx] = clean
      else s.customReminders.push(clean)
    }, !!clean.enabled)
    if (ok) close?.()
  }

  return (
    <form className="custom-reminder-editor" onSubmit={save}>
      <h3>{t(initial ? 'Edit reminder' : 'Add reminder')}</h3>
      <label className="field-label">
        {t('Title')}
        <input className="field" type="text" maxLength={80} value={draft.title} onChange={e => set({ title: e.target.value })} placeholder={t('e.g. Creatine, progress check…')} />
      </label>
      <label className="field-label">
        {t('Note')}
        <textarea className="field" rows={2} maxLength={300} value={draft.note || ''} onChange={e => set({ note: e.target.value })} placeholder={t('Optional description')} />
      </label>
      <ReminderTimeField label={t('Reminder time')} value={draft.time} showZone onChange={value => set({ time: value })} />
      <label className="field-label">
        {t('Frequency')}
        <select className="field" value={draft.repeat?.type || 'daily'} onChange={e => setRepeat(e.target.value)}>
          <option value="once">{t('Once')}</option>
          <option value="daily">{t('Daily')}</option>
          <option value="weekdays">{t('Specific days')}</option>
          <option value="interval">{t('Every X')}</option>
        </select>
      </label>
      {draft.repeat?.type === 'once' && (
        <label className="field-label">
          {t('Date')}
          <input className="field" type="date" value={draft.repeat.date || ''} onChange={e => set({ repeat: { type: 'once', date: e.target.value } })} />
        </label>
      )}
      {draft.repeat?.type === 'weekdays' && (
        <div className="custom-reminder-weekdays" role="group" aria-label={t('Specific days')}>
          {DAY_ORDER.map(day => {
            const active = (draft.repeat.days || []).includes(day)
            return (
              <button key={day} type="button" className={'custom-day-chip' + (active ? ' active' : '')} aria-pressed={active} aria-label={t(DAYN[day])} onClick={() => toggleDay(day)}>
                {t(DAYS[day])}
              </button>
            )
          })}
        </div>
      )}
      {draft.repeat?.type === 'interval' && (
        <div className="custom-reminder-interval">
          <label className="field-label">
            {t('Repeat every')}
            <NumberField className="field" aria-label={t('Repeat every')} value={draft.repeat.value || 1} decimal={false} validation={{ min: 1, max: UNIT_MAX[draft.repeat.unit || 'weeks'], step: 1 }} retainInvalid onChange={value => set({ repeat: { ...draft.repeat, value } })} />
          </label>
          <label className="field-label">
            {t('Interval unit')}
            <select className="field" value={draft.repeat.unit || 'weeks'} onChange={e => set({ repeat: { ...draft.repeat, unit: e.target.value, value: Math.min(Number(draft.repeat.value) || 1, UNIT_MAX[e.target.value]) } })}>
              <option value="days">{t('Days')}</option>
              <option value="weeks">{t('Weeks')}</option>
              <option value="months">{t('Months')}</option>
            </select>
          </label>
          <label className="field-label">
            {t('Start date')}
            <input className="field" type="date" value={draft.startDate || ''} onChange={e => set({ startDate: e.target.value })} />
          </label>
        </div>
      )}
      <label className="field-label">
        {t('Open section')}
        <select className="field" value={draft.link || ''} onChange={e => set({ link: e.target.value || null })}>
          <option value="">{t('None')}</option>
          {CUSTOM_LINKS.map(([key, label]) => (
            <option key={key} value={key}>{t(label)}</option>
          ))}
        </select>
      </label>
      <label className="field-label">
        {t('Behavior')}
        <select className="field" value={draft.mode} onChange={e => set({ mode: e.target.value })}>
          <option value="confirm">{t('Requires confirmation')}</option>
          <option value="notify">{t('Notify only')}</option>
        </select>
      </label>
      {submitted && !validation.valid && (
        <p className="reminder-feedback warning" role="alert">{t(validation.reason)}</p>
      )}
      <div className="custom-reminder-editor-actions">
        <Button type="button" onClick={() => close?.()}>{t('Cancel')}</Button>
        <Button type="submit" variant="primary" disabled={busy}>{t('Save')}</Button>
      </div>
    </form>
  )
}

export default function CustomReminders() {
  const S = useStore(s => s.S)
  const list = Array.isArray(S.customReminders) ? S.customReminders : []
  const { commit, busy, error } = useReminderActions('custom')
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const anyEnabled = list.some(item => item?.enabled)
  const now = new Date()

  const openEditor = (item = null) => {
    useUI.getState().openSheet(close => <CustomReminderEditor initial={item} close={close} />)
  }
  const toggleEnabled = (id, enabled) => commit(s => {
    s.customReminders = (s.customReminders || []).map(item => item.id === id ? { ...item, enabled, updatedAt: Date.now() } : item)
  }, enabled)
  const remove = async id => {
    setConfirmDeleteId(null)
    await commit(s => {
      s.customReminders = (s.customReminders || []).filter(item => item.id !== id)
    }, false)
  }

  return (
    <ReminderPanel title={t('Custom reminders')} icon="bell" description={t('Create flexible reminders with optional links to TGym sections.')}>
      {!list.length && <p className="small muted">{t('No custom reminders yet.')}</p>}
      {!!list.length && (
        <ul className="custom-reminder-list">
          {list.map(item => (
            <li key={item.id} className="custom-reminder-item">
              <div className="custom-reminder-info">
                <strong>{item.title}</strong>
                <span>{repeatSummary(item)} · {item.time} · {statusSummary(item, now)}</span>
              </div>
              <div className="custom-reminder-controls">
                <Switch aria-label={t('Enable reminder') + ' · ' + item.title} checked={!!item.enabled} disabled={busy} onChange={v => toggleEnabled(item.id, v)} />
                <button type="button" className="iconbtn" aria-label={t('Edit reminder') + ' · ' + item.title} onClick={() => openEditor(item)}>
                  <Icon name="pencil" />
                </button>
                {confirmDeleteId === item.id ? (
                  <>
                    <Button size="sm" variant="danger" onClick={() => remove(item.id)}>{t('Delete')}</Button>
                    <Button size="sm" onClick={() => setConfirmDeleteId(null)}>{t('Cancel')}</Button>
                  </>
                ) : (
                  <button type="button" className="iconbtn" aria-label={t('Delete reminder') + ' · ' + item.title} onClick={() => setConfirmDeleteId(item.id)}>
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <div className="custom-reminder-add">
        <Button disabled={list.length >= CUSTOM_MAX} onClick={() => openEditor(null)}>
          <Icon name="plus" />{t('Add reminder')}
        </Button>
      </div>
      <ReminderStatus kind="custom" enabled={anyEnabled} error={error} onRetry={() => commit(() => {}, true)} />
    </ReminderPanel>
  )
}
