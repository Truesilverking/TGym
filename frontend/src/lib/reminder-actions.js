import { snoozeMeasurement } from './measurement-reminders.js'
import { completeCustomReminder, snoozeCustomReminder } from './custom-reminders.js'

export function applyReminderAction(S, extra, actionId, now = new Date()) {
  if (!extra || typeof extra !== 'object') return { changed: false, open: null, toast: null }
  const action = actionId && actionId !== 'tap' ? actionId : 'tap'

  if (extra.type === 'measurement') {
    const metrics = Array.isArray(extra.metrics) && extra.metrics.length ? extra.metrics : ['weight']
    if (['later', 'tomorrow', 'skip'].includes(action)) {
      let changed = false
      for (const metric of metrics) {
        if (snoozeMeasurement(S, metric, action, now)) changed = true
      }
      return {
        changed,
        open: null,
        toast: changed ? (action === 'skip' ? 'Reminder skipped' : 'Reminder postponed') : null,
      }
    }
    return { changed: false, open: { kind: 'measurement', metric: metrics[0] }, toast: null }
  }

  if (extra.type === 'custom') {
    const occ = extra.occurrence || null
    if (action === 'done') {
      const changed = completeCustomReminder(S, extra.id, now, occ)
      return { changed, open: null, toast: changed ? 'Reminder completed' : null }
    }
    if (action === 'later' || action === 'tomorrow') {
      const changed = snoozeCustomReminder(S, extra.id, action, now, occ)
      return { changed, open: null, toast: changed ? 'Reminder postponed' : null }
    }
    return { changed: false, open: { kind: 'custom', link: extra.link || null }, toast: null }
  }

  return { changed: false, open: null, toast: null }
}
