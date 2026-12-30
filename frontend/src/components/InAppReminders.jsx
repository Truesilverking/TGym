import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { useLocalNow } from '../lib/use-local-now.js'
import { isoOf, fmtDate } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { MOBILE, syncReminder } from '../lib/mobile.js'
import { inAppReminderItems, inAppReminderMode, dismissInAppReminder } from '../lib/in-app-reminders.js'
import { snoozeMeasurement } from '../lib/measurement-reminders.js'
import { completeCustomReminder, skipCustomReminder, snoozeCustomReminder } from '../lib/custom-reminders.js'
import { workoutReminderDateLabel } from '../lib/workout-reminder-label.js'
import { measurementRemindersSheet } from '../sheets.jsx'
import { openReminderLink } from './reminder-links.js'
import { ScheduleEditor } from './DailyPlan.jsx'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import './InAppReminders.css'

export function InAppReminderSettings() {
  const S = useStore(s => s.S), update = useStore(s => s.update)
  return (
    <div className="inapp-reminder-settings">
      <label>
        {t('In-app reminders')}
        <select className="field" value={inAppReminderMode(S)} onChange={e => update(s => { s.inAppReminderMode = e.target.value })}>
          {[['both', 'Same day and day before'], ['today', 'Same day only'], ['previous', 'Day before only'], ['off', 'Off']].map(([value, label]) => (
            <option key={value} value={value}>{t(label)}</option>
          ))}
        </select>
      </label>
      <p>{t('Shown in TGym even when device notifications are off. Applies to workout, measurement, custom and deload reminders.')}</p>
    </div>
  )
}

export default function InAppReminders() {
  const S = useStore(s => s.S), update = useStore(s => s.update), now = useLocalNow(), nav = useNavigate()
  const toast = useUI(s => s.toast)
  const today = isoOf(now), items = inAppReminderItems(S, today, now)
  if (!items.length) return null

  const runAction = (mut, message) => {
    let changed = false
    update(s => { changed = !!mut(s) })
    if (changed) {
      if (MOBILE) void syncReminder(useStore.getState().S)
      if (message) toast(t(message))
    }
  }

  const open = item => {
    if (item.kind === 'measurement') measurementRemindersSheet(item.metric)
    else if (item.kind === 'custom') openReminderLink(item.link, nav)
    else if (item.kind === 'workout') useUI.getState().openSheet(close => <ScheduleEditor iso={item.date} close={close} />)
    else nav('/settings')
  }

  const statusText = item => {
    if (item.kind === 'workout') return workoutReminderDateLabel(S, item.date, today)
    if (item.overdue) return t('Overdue') + ' · ' + fmtDate(item.date, true)
    return t(item.today ? 'Due today' : 'Tomorrow') + ' · ' + fmtDate(item.date, true)
  }

  return (
    <section className="card inapp-reminders" aria-label={t('In-app reminders')}>
      <h2><Icon name="bell" />{t('Reminders')}</h2>
      <ul>
        {items.map(item => (
          <li key={item.id} className={item.actionable ? 'inapp-reminder-actionable' : ''}>
            <div className="inapp-reminder-row">
              <button className="inapp-reminder-open" onClick={() => open(item)}>
                <strong>{item.kind === 'custom' ? item.title : t(item.kind === 'measurement' ? item.label : item.kind === 'deload' ? 'Deload week' : 'Workout reminder')}</strong>
                <span>{statusText(item)}{item.names ? ' · ' + item.names.join(', ') : ''}{item.note ? ' · ' + item.note : ''}</span>
              </button>
              {!item.actionable && (
                <button className="iconbtn" aria-label={t('Dismiss reminder')} onClick={() => update(s => dismissInAppReminder(s, item.id))}>
                  <Icon name="xmark" />
                </button>
              )}
            </div>
            {item.actionable && item.kind === 'measurement' && (
              <div className="inapp-reminder-actions">
                <Button size="sm" onClick={() => runAction(s => snoozeMeasurement(s, item.metric, 'later', new Date()), 'Reminder postponed')}>{t('Later (+2 h)')}</Button>
                <Button size="sm" onClick={() => runAction(s => snoozeMeasurement(s, item.metric, 'tomorrow', new Date()), 'Reminder postponed')}>{t('Tomorrow')}</Button>
                <Button size="sm" onClick={() => runAction(s => snoozeMeasurement(s, item.metric, 'skip', new Date()), 'Reminder skipped')}>{t('Skip')}</Button>
              </div>
            )}
            {item.actionable && item.kind === 'custom' && (
              <div className="inapp-reminder-actions">
                <Button size="sm" variant="primary" onClick={() => runAction(s => completeCustomReminder(s, item.reminderId, new Date(), item.occurrence), 'Reminder completed')}>{t('Done')}</Button>
                <Button size="sm" onClick={() => runAction(s => snoozeCustomReminder(s, item.reminderId, 'later', new Date(), item.occurrence), 'Reminder postponed')}>{t('Later (+2 h)')}</Button>
                <Button size="sm" onClick={() => runAction(s => snoozeCustomReminder(s, item.reminderId, 'tomorrow', new Date(), item.occurrence), 'Reminder postponed')}>{t('Tomorrow')}</Button>
                <Button size="sm" onClick={() => runAction(s => skipCustomReminder(s, item.reminderId, new Date(), item.occurrence), 'Reminder skipped')}>{t('Skip')}</Button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
