import { isoOf, todayISO } from './format.js'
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

export const CUSTOM_LINKS = [
  ['weight', 'Weight'],
  ['measurements', 'Body measurements'],
  ['body', 'Body & photos'],
  ['nutrition', 'Nutrition'],
  ['routine', 'Routine'],
]
export const CUSTOM_NOTIFICATION_IDS = Array.from({ length: 64 }, (_, i) => 4000 + i)
export const CUSTOM_MAX = 30
const REPEAT_TYPES = ['once', 'daily', 'weekdays', 'interval']
const INTERVAL_LIMITS = { days: 365, weeks: 52, months: 12 }
const VALID_LINKS = new Set(CUSTOM_LINKS.map(([key]) => key))
const MAX_TITLE = 80
const MAX_NOTE = 300
const SEARCH_DAYS = 400

const genId = () => {
  if (globalThis.crypto?.randomUUID) return `custom:${globalThis.crypto.randomUUID()}`
  return `custom:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function newCustomReminder(today = todayISO()) {
  const ts = Date.now()
  return {
    id: genId(),
    title: '',
    note: '',
    time: '09:00',
    repeat: { type: 'daily' },
    startDate: validReminderDate(today) ? today : todayISO(),
    link: null,
    mode: 'confirm',
    enabled: true,
    doneThrough: null,
    snooze: null,
    createdAt: ts,
    updatedAt: ts,
  }
}

export function validateCustomReminder(r) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return { valid: false, reason: 'Check your reminder settings.' }
  const title = typeof r.title === 'string' ? r.title.trim() : ''
  if (!title) return { valid: false, reason: 'Enter a reminder title' }
  if (title.length > MAX_TITLE) return { valid: false, reason: 'Title is too long' }
  if (r.note != null && (typeof r.note !== 'string' || r.note.length > MAX_NOTE)) return { valid: false, reason: 'Note is too long' }
  if (!validReminderTime(r.time)) return { valid: false, reason: 'Enter a valid time' }
  if (r.link != null && !VALID_LINKS.has(r.link)) return { valid: false, reason: 'Choose a valid section' }
  if (!['confirm', 'notify'].includes(r.mode)) return { valid: false, reason: 'Check your reminder settings.' }
  const repeat = r.repeat
  if (!repeat || typeof repeat !== 'object' || !REPEAT_TYPES.includes(repeat.type)) return { valid: false, reason: 'Enter a valid frequency' }
  if (repeat.type === 'once') {
    if (!validReminderDate(repeat.date)) return { valid: false, reason: 'Enter a valid date' }
  } else if (repeat.type === 'weekdays') {
    if (!Array.isArray(repeat.days) || !repeat.days.length || repeat.days.some(d => !Number.isInteger(d) || d < 0 || d > 6)) {
      return { valid: false, reason: 'Choose at least one day' }
    }
  } else if (repeat.type === 'interval') {
    const unit = repeat.unit
    const value = Number(repeat.value)
    if (!Object.hasOwn(INTERVAL_LIMITS, unit) || !Number.isInteger(value) || value < 1 || value > INTERVAL_LIMITS[unit]) {
      return { valid: false, reason: 'Enter a valid frequency' }
    }
    if (!validReminderDate(r.startDate)) return { valid: false, reason: 'Enter a valid date' }
  } else if (r.startDate != null && !validReminderDate(r.startDate)) {
    return { valid: false, reason: 'Enter a valid date' }
  }
  return { valid: true, reason: null }
}

function addMonthsClamped(sy, sm, sd, offsetMonths) {
  const total = sm + offsetMonths
  const y = sy + Math.floor(total / 12)
  const m = ((total % 12) + 12) % 12
  const maxDay = new Date(y, m + 1, 0).getDate()
  return isoOf(new Date(y, m, Math.min(sd, maxDay), 12, 0, 0))
}

function diffDays(fromISO, toISO) {
  return Math.round((localAt(toISO, '12:00') - localAt(fromISO, '12:00')) / 86400000)
}

export function occurrencesBetween(r, fromISO, toISO) {
  if (!r || !validReminderDate(fromISO) || !validReminderDate(toISO) || fromISO > toISO) return []
  const repeat = r.repeat || {}
  const start = validReminderDate(r.startDate) ? r.startDate : null

  if (repeat.type === 'once') {
    if (!validReminderDate(repeat.date)) return []
    return repeat.date >= fromISO && repeat.date <= toISO ? [repeat.date] : []
  }

  const effectiveFrom = start && start > fromISO ? start : fromISO
  if (effectiveFrom > toISO) return []

  if (repeat.type === 'daily') {
    const out = []
    let d = effectiveFrom
    while (d <= toISO) { out.push(d); d = addDaysISO(d, 1) }
    return out
  }

  if (repeat.type === 'weekdays') {
    if (!Array.isArray(repeat.days) || !repeat.days.length) return []
    const allowed = new Set(repeat.days)
    const out = []
    let d = effectiveFrom
    while (d <= toISO) {
      if (allowed.has(localAt(d, '12:00').getDay())) out.push(d)
      d = addDaysISO(d, 1)
    }
    return out
  }

  if (repeat.type === 'interval') {
    const unit = repeat.unit
    const value = Number(repeat.value)
    if (!start || !Object.hasOwn(INTERVAL_LIMITS, unit) || !Number.isInteger(value) || value < 1 || value > INTERVAL_LIMITS[unit]) return []
    const out = []
    if (unit === 'months') {
      const [sy, sm1, sd] = start.split('-').map(Number)
      const sm = sm1 - 1
      const [fy, fm1] = effectiveFrom.split('-').map(Number)
      const fm = fm1 - 1
      const monthDelta = (fy - sy) * 12 + (fm - sm)
      let n = monthDelta > 0 ? Math.max(0, Math.floor(monthDelta / value) - 1) : 0
      for (let i = 0; i < 2000; i++, n++) {
        const occ = addMonthsClamped(sy, sm, sd, n * value)
        if (occ > toISO) break
        if (occ >= fromISO) out.push(occ)
      }
      return out
    }
    const step = value * (unit === 'weeks' ? 7 : 1)
    const delta = diffDays(start, effectiveFrom)
    let n = delta > 0 ? Math.floor(delta / step) : 0
    for (let i = 0; i < 5000; i++, n++) {
      const occ = addDaysISO(start, n * step)
      if (occ > toISO) break
      if (occ >= fromISO) out.push(occ)
    }
    return out
  }

  return []
}

export function latestOccurrenceOnOrBefore(r, iso) {
  if (!r || !validReminderDate(iso)) return null
  if (r.repeat?.type === 'once') {
    return validReminderDate(r.repeat.date) && r.repeat.date <= iso ? r.repeat.date : null
  }
  const windowStart = addDaysISO(iso, -SEARCH_DAYS)
  const from = validReminderDate(r.startDate) && r.startDate > windowStart ? r.startDate : windowStart
  if (from > iso) return null
  const occs = occurrencesBetween(r, from, iso)
  return occs.length ? occs.at(-1) : null
}

export function nextOccurrenceAfter(r, iso) {
  if (!r || !validReminderDate(iso)) return null
  if (r.repeat?.type === 'once') {
    return validReminderDate(r.repeat.date) && r.repeat.date > iso ? r.repeat.date : null
  }
  const from = addDaysISO(iso, 1)
  const to = addDaysISO(iso, SEARCH_DAYS)
  const occs = occurrencesBetween(r, from, to)
  return occs.length ? occs[0] : null
}

function parseSnoozeUntil(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null
  const datePart = value.slice(0, 10)
  const timePart = value.slice(11, 16)
  if (!validReminderDate(datePart) || !validReminderTime(timePart)) return null
  const date = localAt(datePart, timePart)
  return Number.isFinite(+date) ? date : null
}

export function customReminderState(r, now = new Date()) {
  if (!r?.enabled || !validateCustomReminder(r).valid || !Number.isFinite(+now)) {
    return { status: 'disabled', occurrence: null, nextOccurrence: null, snoozedUntil: null }
  }
  const today = isoOf(now)
  const latest = latestOccurrenceOnOrBefore(r, today)
  const next = nextOccurrenceAfter(r, today)

  if (r.mode === 'notify') {
    if (latest === today) {
      return {
        status: localAt(today, r.time) > now ? 'upcoming' : 'done',
        occurrence: today,
        nextOccurrence: next,
        snoozedUntil: null,
      }
    }
    if (next) return { status: 'upcoming', occurrence: next, nextOccurrence: next, snoozedUntil: null }
    return { status: 'ended', occurrence: latest, nextOccurrence: null, snoozedUntil: null }
  }

  // confirm mode: missed occurrences collapse into the most recent occurrence <= today.
  const isPending = !!latest && (!validReminderDate(r.doneThrough) || latest > r.doneThrough)
  if (isPending) {
    if (r.snooze && r.snooze.occurrence === latest) {
      const until = parseSnoozeUntil(r.snooze.until)
      if (until && until > now) {
        return { status: 'snoozed', occurrence: latest, nextOccurrence: next, snoozedUntil: until }
      }
    }
    return { status: 'pending', occurrence: latest, nextOccurrence: next, snoozedUntil: null }
  }

  if (next) return { status: 'upcoming', occurrence: next, nextOccurrence: next, snoozedUntil: null }
  if (r.repeat.type === 'once' && validReminderDate(r.doneThrough) && r.doneThrough >= r.repeat.date) {
    return { status: 'done', occurrence: latest, nextOccurrence: null, snoozedUntil: null }
  }
  return { status: 'ended', occurrence: latest, nextOccurrence: null, snoozedUntil: null }
}

function findPendingCustom(S, id, now, expectedOccurrence = null) {
  if (!Array.isArray(S?.customReminders) || !Number.isFinite(+now)) return null
  const reminder = S.customReminders.find(item => item?.id === id)
  if (!reminder || reminder.mode !== 'confirm') return null
  const st = customReminderState(reminder, now)
  if (!['pending', 'snoozed'].includes(st.status) || !st.occurrence) return null
  if (expectedOccurrence && st.occurrence !== expectedOccurrence) return null
  return { reminder, state: st }
}

export function completeCustomReminder(S, id, now = new Date(), occurrence = null) {
  const found = findPendingCustom(S, id, now, occurrence)
  if (!found) return false
  found.reminder.doneThrough = found.state.occurrence
  found.reminder.snooze = null
  found.reminder.updatedAt = +now
  return true
}

export function skipCustomReminder(S, id, now = new Date(), occurrence = null) {
  return completeCustomReminder(S, id, now, occurrence)
}

export function snoozeCustomReminder(S, id, action, now = new Date(), occurrence = null) {
  if (!['later', 'tomorrow'].includes(action)) return false
  const found = findPendingCustom(S, id, now, occurrence)
  if (!found) return false
  const quiet = quietWindow(S)
  const target = action === 'later'
    ? shiftOutOfQuiet(new Date(+now + SNOOZE_LATER_MS), quiet)
    : shiftOutOfQuiet(localAt(addDaysISO(isoOf(now), 1), found.reminder.time), quiet)
  found.reminder.snooze = {
    occurrence: found.state.occurrence,
    until: `${isoOf(target)}T${hhmm(target)}`,
  }
  found.reminder.updatedAt = +now
  return true
}

export function customRemindersValidation(S) {
  const enabled = (Array.isArray(S?.customReminders) ? S.customReminders : []).filter(r => r?.enabled)
  if (!enabled.length) return { valid: false, reason: 'Check your reminder settings.' }
  return enabled.some(r => validateCustomReminder(r).valid)
    ? { valid: true, reason: null }
    : { valid: false, reason: 'Check your reminder settings.' }
}

export function customNotificationCandidates(S, now = new Date()) {
  if (!Number.isFinite(+now)) return []
  const list = Array.isArray(S?.customReminders) ? S.customReminders : []
  const today = isoOf(now)
  const horizonEnd = addDaysISO(today, DAILY_HORIZON_DAYS)
  const quiet = quietWindow(S)
  const hours = followUpHours(S)
  const out = []

  for (const r of list) {
    if (!r?.enabled || !validateCustomReminder(r).valid) continue
    const title = r.title.trim()
    const note = (r.note || '').trim()
    const link = r.link || null

    if (r.mode === 'notify') {
      const occs = occurrencesBetween(r, today, addDaysISO(today, 30)).slice(0, 10)
      for (const occ of occs) {
        const at = shiftOutOfQuiet(localAt(occ, r.time), quiet)
        if (at > now) out.push({ at, id: r.id, occurrence: occ, title, note, link, mode: 'notify', followUp: false })
      }
      continue
    }

    const st = customReminderState(r, now)
    if (st.status === 'pending' || st.status === 'snoozed') {
      const isSnoozed = st.status === 'snoozed' && st.snoozedUntil
      const firstDate = isSnoozed ? isoOf(st.snoozedUntil) : st.occurrence
      const firstTime = isSnoozed ? hhmm(st.snoozedUntil) : r.time
      const firstBase = shiftOutOfQuiet(localAt(firstDate, firstTime), quiet)
      const times = persistentTimes({
        firstDate,
        firstTime,
        dailyTime: r.time,
        now,
        quiet,
        hours,
        untilDate: st.nextOccurrence || null,
      })
      for (const at of times) {
        out.push({ at, id: r.id, occurrence: st.occurrence, title, note, link, mode: 'confirm', followUp: +at !== +firstBase })
      }
    }

    if (st.nextOccurrence) {
      const nextDate = st.nextOccurrence
      const nextBase = shiftOutOfQuiet(localAt(nextDate, r.time), quiet)
      if (nextDate <= horizonEnd) {
        const nextEnd = nextOccurrenceAfter(r, nextDate)
        const times = persistentTimes({
          firstDate: nextDate,
          firstTime: r.time,
          dailyTime: r.time,
          now,
          quiet,
          hours,
          untilDate: nextEnd || null,
        })
        for (const at of times) {
          out.push({ at, id: r.id, occurrence: nextDate, title, note, link, mode: 'confirm', followUp: +at !== +nextBase })
        }
      } else if (nextBase > now) {
        out.push({ at: nextBase, id: r.id, occurrence: nextDate, title, note, link, mode: 'confirm', followUp: false })
      }
    }
  }

  return out.sort((a, b) => +a.at - +b.at || a.id.localeCompare(b.id))
}
