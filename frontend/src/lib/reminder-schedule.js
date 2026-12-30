import { isoOf } from './format.js'

export const FOLLOW_UP_DEFAULT_HOURS = 3
export const FOLLOW_UP_OPTIONS = [2, 3, 4]
export const FOLLOW_UPS_PER_DAY = 3
export const DAILY_HORIZON_DAYS = 7
export const PERSISTENT_BUDGET = 48
export const SNOOZE_LATER_MS = 2 * 60 * 60 * 1000
const DEDUPE_MS = 30 * 60 * 1000

export const validReminderTime = value => /^([01]\d|2[0-3]):[0-5]\d$/.test(value || '')
export const validReminderDate = value => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const date = new Date(value + 'T12:00:00')
  return Number.isFinite(+date) && isoOf(date) === value
}

export const hhmm = date => `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
export const localAt = (iso, time) => new Date(`${iso}T${time}:00`)
export function addDaysISO(iso, days) {
  const date = new Date(`${iso}T12:00:00`)
  date.setDate(date.getDate() + days)
  return isoOf(date)
}

export function followUpHours(S) {
  const value = Number(S?.measurementReminders?.followUpHours)
  return FOLLOW_UP_OPTIONS.includes(value) ? value : FOLLOW_UP_DEFAULT_HOURS
}

export function quietWindow(S) {
  const r = S?.reminder || {}
  return {
    on: !!r.quietOn,
    start: validReminderTime(r.quietStart) ? r.quietStart : '22:00',
    end: validReminderTime(r.quietEnd) ? r.quietEnd : '07:00',
  }
}

export function isQuiet(date, q) {
  if (!q?.on || !Number.isFinite(+date)) return false
  const start = validReminderTime(q.start) ? q.start : '22:00'
  const end = validReminderTime(q.end) ? q.end : '07:00'
  if (start === end) return false
  const time = hhmm(date)
  return start < end ? time >= start && time < end : time >= start || time < end
}

export function shiftOutOfQuiet(date, q) {
  const shifted = new Date(+date)
  if (!isQuiet(shifted, q)) return shifted
  const start = validReminderTime(q.start) ? q.start : '22:00'
  const end = validReminderTime(q.end) ? q.end : '07:00'
  if (start > end && hhmm(shifted) >= start) shifted.setDate(shifted.getDate() + 1)
  const [h, m] = end.split(':').map(Number)
  shifted.setHours(h, m, 0, 0)
  return shifted
}

export function persistentTimes({
  firstDate,
  firstTime,
  dailyTime,
  now = new Date(),
  quiet = { on: false, start: '22:00', end: '07:00' },
  hours = FOLLOW_UP_DEFAULT_HOURS,
  untilDate = null,
}) {
  if (!Number.isFinite(+now) || !validReminderDate(firstDate) || !validReminderTime(firstTime) || !validReminderTime(dailyTime)) return []
  const intervalHours = FOLLOW_UP_OPTIONS.includes(Number(hours)) ? Number(hours) : FOLLOW_UP_DEFAULT_HOURS
  const today = isoOf(now)
  const horizonEnd = addDaysISO(today, DAILY_HORIZON_DAYS)
  const raw = []

  // Day 0: shifted base notice plus same-day follow-ups outside quiet hours.
  const base = shiftOutOfQuiet(localAt(firstDate, firstTime), quiet)
  const baseDay = isoOf(base)
  if (!untilDate || baseDay < untilDate) raw.push(base)
  for (let k = 1; k <= FOLLOW_UPS_PER_DAY; k++) {
    const candidate = new Date(+base + k * intervalHours * 3600000)
    if (isoOf(candidate) !== baseDay) break
    if (untilDate && isoOf(candidate) >= untilDate) break
    if (!isQuiet(candidate, quiet)) raw.push(candidate)
  }

  // Subsequent overdue/daily notices: once per day up to today + DAILY_HORIZON_DAYS.
  const nextAfterFirst = addDaysISO(firstDate, 1)
  let day = nextAfterFirst > today ? nextAfterFirst : today
  while (day <= horizonEnd && (!untilDate || day < untilDate)) {
    const daily = shiftOutOfQuiet(localAt(day, dailyTime), quiet)
    if (!untilDate || isoOf(daily) < untilDate) raw.push(daily)
    day = addDaysISO(day, 1)
  }

  const future = raw.filter(date => date > now).sort((a, b) => +a - +b)
  const deduped = []
  for (const date of future) {
    if (!deduped.length || +date - +deduped.at(-1) >= DEDUPE_MS) deduped.push(date)
  }
  return deduped
}
