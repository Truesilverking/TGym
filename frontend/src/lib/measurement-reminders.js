import { isoOf, todayISO } from './format.js'
import { MEASURE_FIELDS, measurementValue } from './stats-insights.js'
import {
  addDaysISO,
  DAILY_HORIZON_DAYS,
  followUpHours,
  hhmm,
  localAt,
  persistentTimes,
  quietWindow,
  shiftOutOfQuiet,
  SNOOZE_LATER_MS,
  validReminderDate,
  validReminderTime,
} from './reminder-schedule.js'

export { validReminderTime, validReminderDate }
export const REMINDER_METRICS = [['weight', 'Weight'], ['bodySize', 'Body Size'], ['bodyMeasurements', 'Body measurements']]
export const reminderCategory = metric => REMINDER_METRICS.some(([key]) => key === metric) ? metric : 'bodyMeasurements'
// Read old backups without mutating them. Preserve legacy entries for portability,
// but schedule only one joint circumference reminder (the earliest legacy cycle).
export function reminderConfig(S, metric, today = todayISO()) {
  const items = S.measurementReminders?.items || {}
  if (items[metric]) return items[metric]
  if (metric === 'bodyMeasurements') {
    const legacy = MEASURE_FIELDS.map(([key]) => items[key]).filter(c => c?.enabled)
    legacy.sort((a, b) => addReminderInterval(a.anchorDate || today, a).localeCompare(addReminderInterval(b.anchorDate || today, b)))
    if (legacy.length) return { ...legacy[0], id: 'measurement:bodyMeasurements' }
  }
  return { enabled: false, intervalValue: metric === 'bodyMeasurements' ? 2 : 1, intervalUnit: metric === 'bodySize' ? 'months' : 'weeks' }
}
export function reminderTime(S, metric) {
  const config = reminderConfig(S, metric)
  if (validReminderTime(config?.time)) return config.time
  return validReminderTime(S.measurementReminders?.time) ? S.measurementReminders.time : '08:00'
}
const validDate = validReminderDate
export function measurementReminderValidation(S) {
  const settings = S.measurementReminders || {}
  if (settings.time != null && !validReminderTime(settings.time)) return {valid:false, reason:'Enter a valid time'}
  const enabled = REMINDER_METRICS.map(([metric]) => reminderConfig(S, metric)).filter(config => config?.enabled)
  if (!enabled.length) return {valid:false, reason:'Choose at least one measurement'}
  for (const config of enabled) {
    if (config.time != null && !validReminderTime(config.time)) return {valid:false, reason:'Enter a valid time'}
    if (config.overrideAt != null && !validReminderTime(config.overrideAt)) return {valid:false, reason:'Enter a valid time'}
    const unit = config.intervalUnit ?? 'weeks', value = Number(config.intervalValue ?? 1)
    if (!['days','weeks','months'].includes(unit) || !Number.isInteger(value) || value < 1 || value > ({days:365,weeks:52,months:12}[unit])) return {valid:false, reason:'Enter a valid frequency'}
    if ((config.anchorDate != null && !validDate(config.anchorDate)) || (config.overrideUntil != null && !validDate(config.overrideUntil))) return {valid:false, reason:'Enter a valid date'}
  }
  return {valid:true, reason:null}
}
export function reminderInterval(config = {}) {
  const unit = ['days', 'weeks', 'months'].includes(config.intervalUnit) ? config.intervalUnit : 'weeks'
  const limit = { days: 365, weeks: 52, months: 12 }[unit]
  return { unit, value: Math.min(limit, Math.max(1, Math.round(Number(config.intervalValue) || 1))) }
}
export function addReminderInterval(date, config) {
  const { unit, value } = reminderInterval(config)
  const d = new Date(date + 'T12:00:00')
  if (unit === 'months') {
    const day = d.getDate(); d.setDate(1); d.setMonth(d.getMonth() + value)
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()))
  } else d.setDate(d.getDate() + value * (unit === 'weeks' ? 7 : 1))
  return isoOf(d)
}
export function measurementDates(S, metric) {
  if (metric === 'bodySize') return Number(S.heightCm) > 0 && validDate(S.heightRecordedAt) ? [S.heightRecordedAt] : []
  const rows = metric === 'weight' ? S.bodyweight : S.measurements
  return [...new Set((rows || []).filter(row => validDate(row.d) && (metric === 'weight' ? Number(row.w) > 0 : metric === 'bodyMeasurements' ? MEASURE_FIELDS.some(([key]) => measurementValue(row, key) > 0) : measurementValue(row, metric) > 0)).map(row => row.d))].sort()
}
export function measurementReminders(S, today = todayISO(), now = null) {
  return REMINDER_METRICS.flatMap(([metric, label]) => {
    const config = reminderConfig(S, metric, today)
    if (!config?.enabled) return []
    const dates = measurementDates(S, metric)
    const last = dates.at(-1) || null
    const base = last || (validDate(config.anchorDate) ? config.anchorDate : today)
    const hasOverride = config.overrideBase === base && validDate(config.overrideUntil)
    // Snooze/skip belongs to this measurement cycle only; an early new entry replaces it.
    const due = hasOverride ? config.overrideUntil : addReminderInterval(base, config)
    const time = hasOverride && validReminderTime(config.overrideAt) ? config.overrideAt : reminderTime(S, metric)
    let status = due < today ? 'Overdue' : due === today ? 'Due today' : 'Upcoming'
    let snoozedUntil = null
    if (now && Number.isFinite(+now) && hasOverride && due <= today) {
      const target = localAt(due, time)
      if (target > now) {
        status = 'Snoozed'
        snoozedUntil = target
      }
    }
    return [{
      id: `measurement:${metric}`,
      metric,
      label,
      last,
      due,
      base,
      config,
      time,
      status,
      ...(snoozedUntil ? { snoozedUntil } : {}),
    }]
  })
}
export function measurementEventsOn(S, date) {
  return measurementReminders(S).flatMap(reminder => {
    if (measurementDates(S, reminder.metric).includes(date)) return [{ ...reminder, status: 'Completed' }]
    return reminder.due === date ? [reminder] : []
  })
}
export function snoozeMeasurement(S, metric, action, now = new Date()) {
  if (!['later', 'tomorrow', 'skip'].includes(action) || !Number.isFinite(+now)) return false
  metric = reminderCategory(metric)
  const today = isoOf(now)
  const reminder = measurementReminders(S, today, now).find(r => r.metric === metric)
  if (!reminder) return false
  const hasOverride = reminder.config.overrideBase === reminder.base && validDate(reminder.config.overrideUntil)
  if (reminder.due > today && !hasOverride) return false
  S.measurementReminders ||= { time: '08:00', notifications: false, items: {} }
  S.measurementReminders.items ||= {}
  const config = S.measurementReminders.items[metric] = { ...reminder.config }
  config.overrideBase = reminder.base
  if (action === 'later') {
    const at = shiftOutOfQuiet(new Date(+now + SNOOZE_LATER_MS), quietWindow(S))
    config.overrideUntil = isoOf(at)
    config.overrideAt = hhmm(at)
  } else if (action === 'tomorrow') {
    config.overrideUntil = addDaysISO(today, 1)
    config.overrideAt = null
  } else {
    config.overrideUntil = addReminderInterval(reminder.due > today ? reminder.due : today, config)
    config.overrideAt = null
  }
  return true
}
export function postponeMeasurement(S, metric, skip = false, today = todayISO()) {
  metric = reminderCategory(metric)
  const reminder = measurementReminders(S, today).find(r => r.metric === metric)
  if (!reminder) return
  S.measurementReminders ||= { time: '08:00', notifications: false, items: {} }
  S.measurementReminders.items ||= {}
  const config = S.measurementReminders.items[metric] = { ...reminder.config }
  config.overrideBase = reminder.base
  config.overrideAt = null
  config.overrideUntil = skip ? addReminderInterval(reminder.due > today ? reminder.due : today, config) : addReminderInterval(today, { intervalValue: 1, intervalUnit: 'days' })
}
// 64 IDs covering 2000..2063 (includes all legacy per-metric IDs 2000..2013 so upgrades cancel them).
export const MEASUREMENT_NOTIFICATION_IDS = Array.from({length: 64}, (_, i) => 2000 + i)
export function measurementNotificationCandidates(S, now = new Date()) {
  if (!S.measurementReminders?.notifications || !measurementReminderValidation(S).valid || !Number.isFinite(+now)) return []
  const today = isoOf(now)
  const horizonEnd = addDaysISO(today, DAILY_HORIZON_DAYS)
  const quiet = quietWindow(S)
  const hours = followUpHours(S)
  const grouped = new Map()
  for (const reminder of measurementReminders(S, today, now)) {
    const dailyTime = reminderTime(S, reminder.metric)
    const firstBase = shiftOutOfQuiet(localAt(reminder.due, reminder.time), quiet)
    const times = reminder.due > horizonEnd
      ? (firstBase > now ? [firstBase] : [])
      : persistentTimes({ firstDate: reminder.due, firstTime: reminder.time, dailyTime, now, quiet, hours })
    for (const at of times) {
      const followUp = +at !== +firstBase
      const key = +at
      if (!grouped.has(key)) grouped.set(key, { at, metrics: [], labels: [], followUp })
      const group = grouped.get(key)
      group.metrics.push(reminder.metric)
      group.labels.push(reminder.label)
      group.followUp = group.followUp || followUp
    }
  }
  return [...grouped.values()].sort((a, b) => +a.at - +b.at)
}
export function measurementNotificationPlan(S, now = new Date()) {
  return measurementNotificationCandidates(S, now)
    .slice(0, MEASUREMENT_NOTIFICATION_IDS.length)
    .map((group, i) => ({ ...group, id: MEASUREMENT_NOTIFICATION_IDS[i] }))
}
