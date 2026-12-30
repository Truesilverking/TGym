import { todayISO } from './format.js'
import { addDaysISO } from './reminder-schedule.js'
import { measurementReminders } from './measurement-reminders.js'
import { customReminderState } from './custom-reminders.js'
import { dailyPlan } from './daily-plan.js'
import { isTrainingPaused, openTrainingPause } from './training-pause.js'
import { deloadStatus } from './training-plan.js'

export const IN_APP_REMINDER_MODES = ['both', 'today', 'previous', 'off']
export function inAppReminderMode(S) { return IN_APP_REMINDER_MODES.includes(S?.inAppReminderMode) ? S.inAppReminderMode : 'both' }

export function inAppReminderItems(S, today = todayISO(), now = new Date()) {
  const mode = inAppReminderMode(S)
  if (mode === 'off') return []
  const tomorrow = addDaysISO(today, 1)
  const dates = mode === 'today' ? [today] : mode === 'previous' ? [tomorrow] : [today, tomorrow]
  const hidden = new Set(Array.isArray(S.inAppReminderDismissed) ? S.inAppReminderDismissed : [])
  const items = []
  const add = item => { if (!hidden.has(item.id)) items.push(item) }

  for (const reminder of measurementReminders(S, today, now)) {
    if (reminder.due <= today) {
      if (reminder.status !== 'Snoozed') {
        items.push({
          id: `measurement:${reminder.metric}`,
          kind: 'measurement',
          metric: reminder.metric,
          label: reminder.label,
          date: reminder.due,
          today: reminder.due === today,
          overdue: reminder.due < today,
          actionable: true,
        })
      }
    } else if (dates.includes(reminder.due)) {
      add({
        id: `measurement:${reminder.metric}:${reminder.due}:${today}`,
        kind: 'measurement',
        metric: reminder.metric,
        label: reminder.label,
        date: reminder.due,
        today: false,
        overdue: false,
        actionable: false,
      })
    }
  }

  for (const custom of Array.isArray(S.customReminders) ? S.customReminders : []) {
    const st = customReminderState(custom, now)
    if (st.status === 'disabled' || st.status === 'ended') continue
    const base = {
      kind: 'custom',
      reminderId: custom.id,
      title: custom.title.trim(),
      note: (custom.note || '').trim(),
      link: custom.link || null,
      mode: custom.mode,
    }
    if (custom.mode === 'confirm') {
      if (st.status === 'pending' && st.occurrence) {
        items.push({
          ...base,
          id: `custom:${custom.id}:${st.occurrence}`,
          occurrence: st.occurrence,
          date: st.occurrence,
          today: st.occurrence === today,
          overdue: st.occurrence < today,
          actionable: true,
        })
      } else if (st.nextOccurrence && dates.includes(st.nextOccurrence)) {
        add({
          ...base,
          id: `custom:${custom.id}:${st.nextOccurrence}:${today}`,
          occurrence: st.nextOccurrence,
          date: st.nextOccurrence,
          today: false,
          overdue: false,
          actionable: false,
        })
      }
    } else if (st.occurrence && dates.includes(st.occurrence)) {
      add({
        ...base,
        id: `custom:${custom.id}:${st.occurrence}`,
        occurrence: st.occurrence,
        date: st.occurrence,
        today: st.occurrence === today,
        overdue: false,
        actionable: false,
      })
    }
  }

  for (const date of dates) {
    if (S.reminder?.on && !isTrainingPaused(S, date)) {
      const pending = dailyPlan(S, date).pending
      if (pending.length) add({ id: `workout:${date}:${today}`, kind: 'workout', date, today: date === today, names: pending.map(item => item.routine.name) })
    }
  }
  if (S.deload?.on && !openTrainingPause(S)) {
    const status = deloadStatus(S, today), start = status.active ? status.start : status.nextStart
    if (start && dates.includes(start) && !isTrainingPaused(S, start)) add({ id: `deload:${start}:${today}`, kind: 'deload', date: start, today: start === today })
  }

  return items.sort((a, b) => Number(!!b.actionable) - Number(!!a.actionable) || a.date.localeCompare(b.date) || a.id.localeCompare(b.id))
}

export function dismissInAppReminder(S, id) {
  const ids = Array.isArray(S.inAppReminderDismissed) ? S.inAppReminderDismissed : []
  S.inAppReminderDismissed = [...new Set([...ids, id])].slice(-200)
}
