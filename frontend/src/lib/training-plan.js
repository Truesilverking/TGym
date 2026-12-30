import { dailyPlan } from './daily-plan.js'
import { isTrainingPaused, pausedDaysBetween, calendarDateForTrainingDay, dayNumber } from './training-pause.js'
import { trackingStart, statisticsState, isUntracked } from './training-history.js'
import { isoOf, todayISO } from './format.js'
import { isWarmupRow, modeForSet } from './workout-model.js'
import { recalculatePendingWarmups } from './warmup.js'
import { STREAK_CONFIG, streakMilestonesThrough } from './streak-milestones.js'

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const atNoon = iso => new Date(iso + 'T12:00:00')
/** Activity days advance the streak; only missed scheduled days break it. */
export function trainingStreak(S, now = new Date()) {
  S = statisticsState(S, isoOf(now))
  const safe = { ...S, routines: S.routines || [], workouts: S.workouts || [], week: S.week || {}, dayPlan: S.dayPlan || {} }
  const endIso = isoOf(now)
  const startIso = trackingStart(safe, endIso)
  const todayPlan = dailyPlan(safe, endIso)
  const rows = []
  for (let i = Math.max(0, dayNumber(endIso) - dayNumber(startIso)); i >= 0; i--) {
    const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i)
    const iso = isoOf(d)
    if (iso < startIso) continue
    const plan = iso === endIso ? todayPlan : dailyPlan(safe,iso)
    const routineId = plan.items[0]?.id
    if (!routineId) {
      if (plan.active) rows.push({ iso, status: 'completed', planned: false })
      continue
    }
    const completed = plan.active
    // Today is still available to complete. It must not erase yesterday's streak at noon.
    const status = completed ? 'completed' : iso === endIso ? 'pending' : 'missed'
    rows.push({ iso, routineId, status, planned: true })
  }
  const { current, best } = streakOfRows(rows)
  const completed = rows.filter(r => r.status === 'completed')
  const lastCompleted = completed.at(-1)?.iso || null
  const lastMissed = rows.filter(r => r.status === 'missed').at(-1)?.iso || null
  const active = current > 0
  const todayStatus = endIso < startIso ? 'untracked' : todayPlan.active ? 'completed'
    : isTrainingPaused(safe, endIso) ? 'paused' : todayPlan.total ? 'pending' : 'rest'
  // Today's plan and the surviving run are separate: rest or pause cannot relight
  // an interrupted run, while an unfinished today cannot break an existing one.
  const state = active ? todayStatus === 'completed' ? 'active' : todayStatus
    : lastCompleted && lastMissed > lastCompleted ? 'interrupted' : 'inactive'
  const deadline = new Date(now)
  deadline.setHours(24, 0, 0, 0)
  const reachedMilestones = streakMilestonesThrough(current)
  const nextMilestoneWeeks = reachedMilestones.length
    ? reachedMilestones.at(-1).weeks * STREAK_CONFIG.milestoneMultiplier : STREAK_CONFIG.firstMilestoneWeeks
  const nextMilestone = nextMilestoneWeeks * STREAK_CONFIG.daysPerWeek
  return {
    current, best, rows, date: endIso, state, active, todayStatus,
    pendingUntil: todayStatus === 'pending' ? +deadline : null,
    lastCompleted, lastMissed,
    milestones: [...reachedMilestones.map(m => m.days), nextMilestone],
    nextMilestone, nextMilestoneWeeks,
  }
}

// Shared by Home and historical exports; pending days never break a streak.
export function streakOfRows(rows) {
  let current = 0, best = 0, run = 0
  rows.forEach(r => {
    if (r.status === 'completed') { run++; best = Math.max(best, run) }
    else if (r.status === 'missed') run = 0
  })
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    if (r.status === 'pending') continue
    if (r.status !== 'completed') break
    current++
  }
  return { current, best }
}

export function streakTier(value) {
  const n = Math.max(0, Number(value) || 0)
  if (n >= 100) return 'legend'
  if (n >= 50) return 'purple'
  if (n >= 30) return 'blue'
  if (n >= 14) return 'redgold'
  if (n >= 7) return 'orange'
  return 'yellow'
}

// A predictable recovery week: six normal weeks, then one week with a clear
// reduction in both load and volume. All values remain editable in Settings.
export const defaultDeload = () => ({ on: false, notifications: true, normalWeeks: 6, deloadWeeks: 1, loadPct: 80, setPct: 60, targetRir: 4, startDate: todayISO() })

function mondayOf(iso) {
  const d = atNoon(iso), shift = (d.getDay() + 6) % 7
  d.setDate(d.getDate() - shift)
  return d
}

export function deloadStatus(S, iso = todayISO()) {
  const c = { ...defaultDeload(), ...(S.deload || {}) }
  if (!c.on || !c.startDate) return { active: false, daysUntil: null, config: c }
  const start = mondayOf(c.startDate), day = atNoon(iso)
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(day.getTime())) return { active: false, daysUntil: null, config: c }
  const anchor = dayNumber(isoOf(start)), today = dayNumber(iso)
  const elapsed = today - anchor - pausedDaysBetween(S, isoOf(start), iso)
  const normal = clamp(Math.round(c.normalWeeks) || 6, 1, 24)
  const deload = clamp(Math.round(c.deloadWeeks) || 1, 1, 4)
  const cycle = normal + deload
  const weeks = Math.floor(elapsed / 7), phase = weeks < 0 ? weeks : weeks % cycle
  const paused = isTrainingPaused(S, iso)
  const active = !paused && phase >= normal
  const cycleStart = anchor + (weeks < 0 ? 0 : Math.floor(weeks / cycle) * cycle * 7)
  const currentStartDay = cycleStart + normal * 7
  const nextStartDay = phase >= normal ? currentStartDay + cycle * 7 : currentStartDay
  const convert = n => calendarDateForTrainingDay(S, n, anchor)
  const nextStart = paused ? null : convert(nextStartDay)
  const periodStart = active ? convert(currentStartDay) : nextStart
  const periodEnd = paused ? null : convert((active ? currentStartDay : nextStartDay) + deload * 7 - 1)
  return { active, paused, week:phase+1, cycle,
    daysUntil:paused || !nextStart ? null : active ? 0 : Math.max(0,dayNumber(nextStart)-today),
    nextStart, start:periodStart, end:periodEnd, config:c }

}

// Past sessions retain their recorded status even if the user changes the cycle.
export function calendarDeload(S, iso) {
  if (isUntracked(S,iso)) return false
  const workouts = (S.workouts || []).filter(w => w.d === iso)
  return workouts.length ? workouts.some(w => w.deload) : deloadStatus(S, iso).active
}

const snap = (value, step) => Math.max(step || 0, Math.round(value / (step || 1)) * (step || 1))
const copyRow = row => ({ ...row, done: false })

/** Shape the work block after automatic progression has picked the session's top weight. */
export function applyTrainingPlan(rows, cfg, step = 2.5, deload = null) {
  let warm = rows.filter(isWarmupRow)
  let work = rows.filter(s => !isWarmupRow(s))
  if (!work.length) return rows
  if (cfg.setScheme === 'topback') {
    // The athlete chooses the number in the routine editor. The high guard only protects
    // against a corrupt imported file accidentally allocating an unbounded array.
    const topN = clamp(Math.round(cfg.topSets) || 1, 1, 99)
    const backN = clamp(Math.round(cfg.backoffSets) || 2, 1, 99)
    const topSeed = work[0]
    const topWeight = Number(topSeed.w ?? cfg.weight) || 0
    const backWeight = backoffWeightFor(topWeight, cfg, step)
    const topReps = Math.max(1, Math.round(cfg.topRepsMax || cfg.reps || topSeed.r || 1))
    const backReps = backoffRepsFor(topReps, cfg)
    work = [
      ...Array.from({ length: topN }, () => ({ ...copyRow(topSeed), w: topWeight, r: topReps, role: 'top' })),
      ...Array.from({ length: backN }, () => ({ ...copyRow(topSeed), w: backWeight, r: backReps, role: 'backoff' })),
    ]
  }
  if (deload?.active) {
    const c = deload.config
    const pct = clamp(Number(c.setPct) || 60, 20, 100) / 100
    const loadPct = clamp(Number(c.loadPct) || 90, 50, 100) / 100
    // Preserve both groups in a Top + Back-off prescription. Reducing a four-set 2+2 plan by
    // simply slicing it could leave two Top sets and no Back-off work at all.
    if (cfg.setScheme === 'topback') {
      const top = work.filter(s => s.role === 'top')
      const backoff = work.filter(s => s.role === 'backoff')
      const keep = group => group.slice(0, Math.max(1, Math.round(group.length * pct)))
      work = [...keep(top), ...keep(backoff)]
    } else {
      work = work.slice(0, Math.max(1, Math.round(work.length * pct)))
    }
    // Weighted work lowers the load. Timed and cardio work has no weight column, so lower
    // its duration by the same intensity percentage; keep speed/technique unchanged.
    const reduce = s => ({
      ...s,
      w: s.w > 0 ? snap(s.w * loadPct, step) : s.w,
      sec: s.sec > 0 ? Math.max(1, Math.round(s.sec * loadPct)) : s.sec,
      min: s.min > 0 ? Math.max(0.1, Math.round(s.min * loadPct * 10) / 10) : s.min,
      deload: true,
    })
    work = work.map(reduce)
    if (warm.length) {
      warm = recalculatePendingWarmups([...warm, ...work], {
        step,
        mode: work[0]?.sec != null ? 'time' : 'reps',
        side: !!work[0]?.side,
        force: true,
      }).slice(0, warm.length).map(row => ({ ...row, deload: true }))
    }
  } else if (warm.length) {
    warm = recalculatePendingWarmups([...warm, ...work], {
      step,
      mode: work[0]?.sec != null ? 'time' : 'reps',
      side: !!work[0]?.side,
      force: true,
    }).slice(0, warm.length)
  }
  return [...warm, ...work].map(row => seedPlannedRir(row, cfg))
}

/** A session-only target for a scheduled deload. The saved routine remains untouched. */
export function deloadTargetFor(cfg, deload) {
  cfg = withBackoffRepTargets(cfg)
  if (!deload?.active) return { ...cfg }
  const rir = clamp(Number(deload.config?.targetRir) || 4, 0, 10)
  const target = { ...cfg, deload: true, targetRir: rir, targetRirMin: rir, targetRirMax: rir }
  // Advanced intensifiers deliberately raise effort and fatigue, so they are omitted for the
  // deload session while remaining configured in the routine for the following week.
  delete target.intensifier
  if (target.setScheme === 'topback') {
    target.topRir = rir; target.backoffRir = rir
    target.topRirMin = rir; target.topRirMax = rir
    target.backoffRirMin = rir; target.backoffRirMax = rir
  }
  return target
}

export function repBounds(cfg, role = null) {
  const range = (low, high) => {
    const max = Math.max(1, Math.round(Number(high) || 1))
    const min = Math.min(max, Math.max(1, Math.round(Number(low) || max)))
    return { min, max }
  }
  if (role === 'top') {
    const max = cfg.topRepsMax || cfg.reps
    return range(cfg.repRange === false ? max : cfg.topRepsMin || cfg.repsMin, max)
  }
  if (role === 'backoff') {
    if (cfg.autoBackoffReps !== false && cfg.setScheme === 'topback') {
      const top = repBounds(cfg, 'top'), offset = backoffRepOffsetFor(cfg)
      return { min: top.min + offset, max: top.max + offset }
    }
    return range(cfg.backoffRepsMin || cfg.repsMin, cfg.backoffRepsMax || cfg.reps)
  }
  return range(cfg.repRange === false ? cfg.reps : cfg.repsMin, cfg.reps)
}

// Legacy unilateral configurations store totals across both sides.
export function backoffRepOffsetFor(cfg = {}) {
  const factor = cfg.side && !cfg.repsPerSide ? 2 : 1
  if (cfg.backoffRepsMode === 'same') return 0
  if (cfg.backoffRepsMode === 'increased') return 2 * factor
  // Old editors persisted zero or inferred an offset from stale range fields.
  // Without a mode snapshot retain the legacy default/explicit offsets. Independent ranges use autoBackoffReps:false.
  if (Number.isFinite(Number(cfg.backoffRepOffset)) && Number(cfg.backoffRepOffset) > 0) return clamp(Math.round(Number(cfg.backoffRepOffset) / factor), 1, 5) * factor
  return 2 * factor
}

// Materialize the same range used by the UI in new routine/session snapshots.
// Completed history and manually logged row values are never rewritten here.
export function withBackoffRepTargets(cfg = {}) {
  if (cfg.setScheme !== 'topback' || cfg.autoBackoffReps === false) return { ...cfg }
  const { min, max } = repBounds(cfg, 'backoff')
  return { ...cfg, backoffRepOffset: backoffRepOffsetFor(cfg), backoffRepsMin: min, backoffRepsMax: max }
}

export function backoffWeightFor(value, cfg = {}, step = 2.5) {
  if (value == null || !Number.isFinite(Number(value))) return null
  const top = Math.max(0, Number(value))
  const increment = Number(step) > 0 && Number.isFinite(Number(step)) ? Number(step) : 2.5
  const raw = top * (1 - clamp(Number(cfg.backoffPct) || 10, 1, 50) / 100)
  let rounded = Math.min(Math.round(raw / increment), Math.floor(top / increment))
  // Prevent rounding from collapsing Back-off weight back onto the Top weight.
  if (top >= increment && rounded * increment >= top) {
    rounded = Math.max(0, Math.ceil(top / increment) - 1)
  }
  return Math.round(rounded * increment * 1000) / 1000
}

export function backoffRepsFor(value, cfg = {}) {
  const bounds = repBounds(cfg, 'backoff')
  if (cfg.autoBackoffReps === false) return Math.max(bounds.min, bounds.max)
  const derived = Math.max(0, Math.round(Number(value) || 0)) + backoffRepOffsetFor(cfg)
  const hasTarget = [cfg.topRepsMax, cfg.reps].some(v => Number(v) > 0)
  return hasTarget ? clamp(derived, Math.min(bounds.min, bounds.max), Math.max(bounds.min, bounds.max)) : derived
}

export const repRangeEnabled = cfg => cfg?.repRange === true || (cfg?.repRange !== false && Number(cfg?.repsMin) > 0 && Number(cfg?.repsMin) < Number(cfg?.reps))

export const strictRepsFor = (S, cfg) => cfg.strictReps == null ? !!S.strictReps : !!cfg.strictReps
export function clampReps(S, cfg, set, value) {
  const n = Math.max(0, Math.round(Number(value) || 0))
  if (isWarmupRow(set)) return n
  if (!strictRepsFor(S, cfg) || cfg.amrap || set?.amrap || ![cfg.reps, cfg.topRepsMax, cfg.backoffRepsMax].some(v => Number(v) > 0)) return n
  const b = repBounds(cfg, set?.role)
  return clamp(n, b.min, b.max)
}

const rirHalf = value => Math.round(clamp(Number(value), 0, 10) * 2) / 2
export const targetRirRangeFor = (cfg = {}, role = null) => {
  const prefix = role === 'top' ? 'top' : role === 'backoff' ? 'backoff' : 'target'
  const legacy = cfg[`${prefix}Rir`] ?? (role ? cfg.targetRir : undefined)
  let min = cfg[`${prefix}RirMin`], max = cfg[`${prefix}RirMax`]
  if (min == null && max == null && role) {
    if (cfg[`${prefix}Rir`] != null && cfg[`${prefix}Rir`] !== '') min = max = cfg[`${prefix}Rir`]
    else { min = cfg.targetRirMin; max = cfg.targetRirMax }
  }
  if (min == null && max == null && legacy != null && legacy !== '') min = max = legacy
  if (min == null && max == null) return null
  if (![min ?? max, max ?? min].every(v => v !== '' && Number.isFinite(Number(v)))) return null
  min = rirHalf(min ?? max); max = rirHalf(max ?? min)
  if (min > max) max = min
  return { min, max }
}

// Kept for old callers and third-party imports. A scalar target is the upper edge of the range.
export const targetRirFor = (cfg, role) => targetRirRangeFor(cfg, role)?.max ?? null

// Called only when constructing NEW sets. The actual lives in row.rir; the immutable
// prescription remains in entry.target. Never reseed an existing active/history record.
export function seedPlannedRir(row, cfg) {
  if (isWarmupRow(row) || modeForSet(row, cfg) !== 'reps') return row
  const initial = targetRirRangeFor(cfg, row.role)?.min
  return initial == null ? row : { ...row, rir: initial }
}

/** Simple, auditable advice. The athlete supplies RIR; TGym only compares it to the target. */
export function rirAdvice(sets, cfg) {
  const rated = (sets || []).filter(s => s.done && !isWarmupRow(s) && s.rir != null && s.rir !== '' && Number.isFinite(Number(s.rir)) && Number(s.rir) >= 0 && Number(s.rir) <= 10 && targetRirRangeFor(cfg, s.role))
  if (!rated.length) return { kind: 'missing', delta: null, count: 0 }
  const timestamped = rated.filter(s => s.doneAt != null && Number.isFinite(Number(s.doneAt)))
  const last = timestamped.length
    ? timestamped.reduce((latest, row) => Number(row.doneAt) >= Number(latest.doneAt) ? row : latest)
    : rated.at(-1)
  const range = targetRirRangeFor(cfg, last.role)
  const actual = Number(last.rir)
  const delta = actual > range.max ? actual - range.max : actual < range.min ? actual - range.min : 0
  if (actual > range.max) return { kind: 'increase', delta, count: rated.length }
  if (actual < range.min) return { kind: 'reduce', delta, count: rated.length }
  return { kind: 'maintain', delta, count: rated.length }
}

// Unmarked legacy mode/offset fields are profile snapshots, not per-exercise choices.
// An additive override marker distinguishes deliberate exceptions without reinterpreting
// existing routines or stopping inherited active targets from following Settings changes.
export function withBackoffRepsMode(cfg = {}, S = {}) {
  if (cfg.setScheme !== 'topback' || cfg.autoBackoffReps === false) return { ...cfg }
  if (cfg.backoffRepsOverride === true) return withBackoffRepTargets(cfg)
  return withBackoffRepTargets({ ...cfg, backoffRepsMode: S.backoffRepsMode === 'same' ? 'same' : 'increased' })
}

export function refreshActiveBackoffReps(active, S) {
  if (!active) return active
  for (const entry of active.entries || []) {
    const cfg = entry.target || {}
    if (cfg.setScheme !== 'topback' || cfg.autoBackoffReps === false) continue
    entry.target = withBackoffRepsMode(cfg, S)
    let top = null
    for (const row of entry.sets || []) {
      if (isWarmupRow(row)) { top = null; continue }
      if (row.role === 'top') top = row
      else if (row.role === 'backoff' && !row.done && !row.leftDone && !row.rightDone && !row.manualFields?.r && top) {
        row.r = backoffRepsFor(top.r, entry.target)
      } else if (row.role !== 'backoff') top = null
    }
  }
  return active
}
