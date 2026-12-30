import { MEASUREMENT_NOTIFICATION_IDS, measurementNotificationCandidates } from './measurement-reminders.js'
import { CUSTOM_NOTIFICATION_IDS, customNotificationCandidates } from './custom-reminders.js'
import { PERSISTENT_BUDGET } from './reminder-schedule.js'

export function allocatePersistentNotices(S, now = new Date()) {
  const measurementRaw = measurementNotificationCandidates(S, now).map(item => ({ kind: 'measurement', item }))
  const customRaw = customNotificationCandidates(S, now).map(item => ({ kind: 'custom', item }))

  const selected = [...measurementRaw, ...customRaw]
    .sort((a, b) => +a.item.at - +b.item.at || a.kind.localeCompare(b.kind))
    .slice(0, PERSISTENT_BUDGET)

  const measurement = selected
    .filter(entry => entry.kind === 'measurement')
    .map((entry, index) => ({ ...entry.item, id: MEASUREMENT_NOTIFICATION_IDS[index] }))

  const custom = selected
    .filter(entry => entry.kind === 'custom')
    .map((entry, index) => ({ ...entry.item, reminderId: entry.item.id, id: CUSTOM_NOTIFICATION_IDS[index] }))

  return { measurement, custom }
}
