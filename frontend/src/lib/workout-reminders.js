import { dailyPlan } from './daily-plan.js'
import { isTrainingPaused, openTrainingPause } from './training-pause.js'
import { isoOf } from './format.js'
import { deloadStatus } from './training-plan.js'
import { localAt, quietWindow, shiftOutOfQuiet, validReminderTime } from './reminder-schedule.js'

export const DELOAD_NOTIFICATION_IDS = [3200, 3201]
export function deloadNotificationPlan(S, now = new Date()) {
  if (openTrainingPause(S) || isTrainingPaused(S, isoOf(now)) || !S.deload?.on || S.deload?.notifications === false) return []
  const status = deloadStatus(S, isoOf(now))
  if (!status.nextStart) return []
  const start = status.active ? status.start : status.nextStart
  const quiet = quietWindow(S)
  return [1, 0].flatMap((lead, index) => {
    const base = localAt(start, timeOf(S.reminder?.time, '08:00'))
    base.setDate(base.getDate() - lead)
    const at = shiftOutOfQuiet(base, quiet)
    return at > now && !isTrainingPaused(S, isoOf(at)) ? [{id:DELOAD_NOTIFICATION_IDS[index], at, start, end:status.end}] : []
  }).filter((notice,index,all) => all.findIndex(n => +n.at === +notice.at) === index)
}

export const WORKOUT_NOTIFICATION_IDS = [100, 101, 102, 103, 104, 105, 106]
const timeOf = (value, fallback) => validReminderTime(value) ? value : fallback
export function workoutReminderValidation(S) {
  const settings = S.reminder || {}
  const times = [settings.time, settings.nextTime, ...Object.values(settings.dayTimes || {}), ...(settings.quietOn ? [settings.quietStart, settings.quietEnd] : [])]
  if (times.some(time => time != null && !validReminderTime(time))) return {valid:false, reason:'Enter a valid time'}
  const ids = new Set((S.routines || []).map(routine => routine.id))
  const scheduled = [...Object.values(S.week || {}), ...Object.values(S.dayPlan || {})].flat().some(id => ids.has(id))
  if (!scheduled) return {valid:false, reason:'Add a workout to your schedule'}
  return {valid:true, reason:null}
}
export function workoutNotificationPlan(state, now = new Date()) {
  if (!Number.isFinite(+now) || isTrainingPaused(state, isoOf(now)) || !state.reminder?.on || !workoutReminderValidation(state).valid) return []
  const S = {week:{},dayPlan:{},routines:[],workouts:[],...state}
  const today = isoOf(now), settings = S.reminder, quiet = quietWindow(S)
  const pending = date => {
    const plan = dailyPlan(S,date), routine = plan.pending[0]?.routine
    return routine ? {...routine,remaining:plan.pending.length} : null
  }
  const atTime = (date, time, maxDate, exclusive = false) => {
    const at = shiftOutOfQuiet(localAt(date, time), quiet)
    const atISO = isoOf(at)
    if (exclusive ? atISO >= maxDate : atISO > maxDate) return null
    return at > now ? at : null
  }
  const notices = [], routine = pending(today)
  const at = atTime(today, timeOf(settings.dayTimes?.[now.getDay()] || settings.time, '08:00'), today, false)
  if (routine && at) notices.push({id:100,kind:'today',routineId:routine.id,name:routine.name,remaining:routine.remaining,date:today,at})
  const day = new Date(`${today}T12:00:00`)
  let nextMatch = null
  for (let offset=1;offset<=366;offset++) {
    day.setDate(day.getDate()+1)
    const date = isoOf(day), next = pending(date)
    if (next) { nextMatch = {offset, date, next}; break }
  }
  if (nextMatch) {
    const nextAt = atTime(today, timeOf(settings.nextTime, '19:00'), nextMatch.date, true)
    if (nextAt) notices.push({id:101,kind:nextMatch.offset===1?'tomorrow':'next',routineId:nextMatch.next.id,name:nextMatch.next.name,remaining:nextMatch.next.remaining,date:nextMatch.date,at:nextAt})
  }
  return notices
}
