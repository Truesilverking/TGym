import { useId, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { t, dateLocale } from '../lib/i18n.js'
import { todayISO, fmtDate } from '../lib/format.js'
import {
  REMINDER_METRICS,
  reminderCategory,
  reminderConfig,
  reminderTime,
  measurementDates,
  measurementReminders,
  reminderInterval,
  snoozeMeasurement,
} from '../lib/measurement-reminders.js'
import { FOLLOW_UP_OPTIONS, followUpHours, validReminderTime } from '../lib/reminder-schedule.js'
import { validMeasurementDate } from '../lib/body-records.js'
import Icon from './Icon.jsx'
import { MOBILE } from '../lib/mobile.js'
import { Button, Row, NumberField, Switch } from './ui.jsx'
import ReminderPanel, { ReminderStatus, useReminderActions } from './ReminderPanel.jsx'
import ReminderTimeField from './ReminderTimeField.jsx'

export default function MeasurementReminders({ initialMetric = 'weight', onRecord, settingsOnly = false }) {
  const S = useStore(s => s.S)
  const toast = useUI(s => s.toast)
  const [metric, setMetric] = useState(reminderCategory(initialMetric)), [date, setDate] = useState(todayISO())
  const editorId = useId()
  const { commit, busy, error } = useReminderActions('measurement')
  const now = new Date(), today = isoNow(now)
  const validDate = validMeasurementDate(date, today), dates = measurementDates(S, metric)
  const config = reminderConfig(S, metric, today), interval = reminderInterval(config)
  const reminders = measurementReminders(S, today, now), current = reminders.find(r => r.metric === metric)
  const label = t(REMINDER_METRICS.find(([key]) => key === metric)?.[1] || 'Measurement')
  const useGeneralTime = config.time == null
  const generalTime = S.measurementReminders?.time ?? '08:00'
  const patch = (changes, category = metric) => commit(s => {
    s.measurementReminders ||= { time: '08:00', notifications: false, items: {} }
    s.measurementReminders.items ||= {}
    s.measurementReminders.items[category] = { anchorDate: todayISO(), ...reminderConfig(s, category), id: `measurement:${category}`, ...changes }
  })
  const handleSnooze = async (action, msg) => {
    let changed = false
    await commit(s => { changed = snoozeMeasurement(s, metric, action, new Date()) })
    if (changed) toast(t(msg))
  }
  const preset = interval.unit === 'weeks' && [1, 2].includes(interval.value) ? String(interval.value) : interval.unit === 'months' && interval.value === 1 ? 'month' : 'custom'
  const choosePreset = value => patch(value === 'custom' ? { intervalUnit: 'days', intervalValue: 30, overrideUntil: null, overrideAt: null } : { intervalUnit: value === 'month' ? 'months' : 'weeks', intervalValue: value === 'month' ? 1 : Number(value), overrideUntil: null, overrideAt: null })
  const showActions = !!current && (current.due <= today || current.status === 'Snoozed' || (current.config.overrideBase === current.base && !!current.config.overrideUntil))
  const snoozedText = current?.snoozedUntil
    ? current.snoozedUntil.toLocaleString(dateLocale(), { weekday: 'short', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    : (current?.config.overrideBase === current?.base && current?.config.overrideUntil && current.due > today ? fmtDate(current.due, true) : null)

  return (
    <ReminderPanel title={t('Measurement reminders')} icon="scale" description={t('Optional tracking reminders. They never affect your training streak.')}>
      <div className="measurement-reminder-categories" role="group" aria-label={t('Measurement')}>
        {REMINDER_METRICS.map(([key, title]) => {
          const enabled = !!reminderConfig(S, key).enabled, next = reminders.find(r => r.metric === key)
          return (
            <div key={key} className={'reminder-metric-toggle' + (metric === key ? ' selected' : '')}>
              <button type="button" className="measurement-reminder-choice" aria-label={t(title)} aria-pressed={metric === key} aria-controls={editorId} onClick={() => setMetric(key)}>
                <span>{t(title)}</span>
                {enabled && next && <small>{t('Next: {0}', fmtDate(next.due, true)) + (next.status === 'Upcoming' ? '' : ' · ' + t(next.status))}</small>}
                <Icon name="pencil" />
              </button>
              <Switch aria-label={t('Measurement reminder') + ' · ' + t(title)} checked={enabled} disabled={busy} onChange={value => patch({ enabled: value }, key)} />
            </div>
          )
        })}
      </div>
      <div className="reminder-fields" id={editorId} aria-label={t('Measurement reminder') + ' · ' + label}>
        <label className="field-label">
          {t('Frequency')}
          <select aria-label={t('Measurement reminder')} className="field" value={preset} onChange={e => choosePreset(e.target.value)}>
            {[['1', 'Every week'], ['2', 'Every 2 weeks'], ['month', 'Monthly'], ['custom', 'Custom']].map(([value, title]) => (
              <option key={value} value={value}>{t(title)}</option>
            ))}
          </select>
        </label>
        {preset === 'custom' && (
          <div className="measurement-reminder-interval">
            <label className="field-label">
              {t('Repeat every')}
              <NumberField className="field" aria-label={t('Repeat every')} value={interval.value} decimal={false} validation={{ min: 1, max: { days: 365, weeks: 52, months: 12 }[interval.unit], step: 1 }} retainInvalid onChange={intervalValue => patch({ intervalValue, overrideUntil: null, overrideAt: null })} />
            </label>
            <label className="field-label">
              {t('Interval unit')}
              <select aria-label={t('Interval unit')} className="field" value={interval.unit} onChange={e => patch({ intervalUnit: e.target.value, intervalValue: Math.min(interval.value, { days: 365, weeks: 52, months: 12 }[e.target.value]), overrideUntil: null, overrideAt: null })}>
                {[['days', 'Days'], ['weeks', 'Weeks'], ['months', 'Months']].map(([key, title]) => (
                  <option key={key} value={key}>{t(title)}</option>
                ))}
              </select>
            </label>
          </div>
        )}
        <ReminderTimeField label={t('General reminder time')} value={generalTime} showZone onChange={value => commit(s => { s.measurementReminders = { items: {}, ...s.measurementReminders, time: value } })} />
        <label className="field-label">
          {t('Repeat pending reminders every')}
          <select aria-label={t('Repeat pending reminders every')} className="field" value={String(followUpHours(S))} onChange={e => commit(s => { s.measurementReminders = { time: '08:00', items: {}, ...s.measurementReminders, followUpHours: Number(e.target.value) } })}>
            {FOLLOW_UP_OPTIONS.map(h => (
              <option key={h} value={String(h)}>{t('Every {0} h', h)}</option>
            ))}
          </select>
        </label>
        <div className="reminder-metric-time">
          <div className="reminder-inline-toggle">
            <span>{t('Use general time')}</span>
            <Switch aria-label={t('Use general time') + ' · ' + label} checked={useGeneralTime} disabled={busy} onChange={checked => patch({ time: checked ? null : (validReminderTime(generalTime) ? generalTime : '08:00') })} />
          </div>
          {!useGeneralTime && (
            <ReminderTimeField label={t('Custom time') + ' · ' + label} value={config.time ?? reminderTime(S, metric)} onChange={value => patch({ time: value })} />
          )}
        </div>
      </div>
      {snoozedText && <p className="small muted">{t('Snoozed until {0}', snoozedText)}</p>}
      {showActions && (
        <div className="measurement-reminder-actions">
          <Button size="sm" onClick={() => handleSnooze('later', 'Reminder postponed')}>{t('Later (+2 h)')}</Button>
          <Button size="sm" onClick={() => handleSnooze('tomorrow', 'Reminder postponed')}>{t('Remind me tomorrow')}</Button>
          <Button size="sm" onClick={() => handleSnooze('skip', 'Reminder skipped')}>{t('Skip this reminder')}</Button>
        </div>
      )}
      {MOBILE && (
        <Row icon="bell" title={t('Measurement notifications')} subtitle={t('Uses each measurement time, or the general time when not customized.')}>
          <Switch checked={!!S.measurementReminders?.notifications} disabled={busy} onChange={enabled => commit(s => { s.measurementReminders = { time: '08:00', items: {}, ...s.measurementReminders, notifications: enabled } }, enabled)} />
        </Row>
      )}
      <ReminderStatus kind="measurement" enabled={MOBILE ? !!S.measurementReminders?.notifications : !!config.enabled} error={error} onRetry={() => commit(() => {}, true)} />
      {config.enabled && S.measurementReminders?.notifications && (
        <p className="small muted">{t('Pending reminders repeat until you record the data or postpone them.')}</p>
      )}
      {!settingsOnly && (
        <section className="measurement-reminder-record">
          <h4>{t('Record measurement')}</h4>
          <p className="small muted">{dates.length ? t('Last recorded') + ' · ' + fmtDate(dates.at(-1), true) : t('No data yet')}</p>
          <label className="field-label">{t('Date')}<input type="date" aria-label={t('Date')} className="field" value={date} max={today} onChange={e => setDate(e.target.value)} /></label>
          {!validDate && <p role="alert" className="small">{t('Check the date and highlighted values.')}</p>}
          <Button variant="primary" disabled={!validDate} onClick={() => onRecord?.(metric, date)}>{t('Record measurement')}</Button>
        </section>
      )}
    </ReminderPanel>
  )
}

function isoNow(now) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}
