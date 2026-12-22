// Evidence-based return-to-training (re-acclimation) logic grounded in
// docs/TRAINING-SCIENCE-KB.md (Schoenfeld, Helms, Fleck & Kraemer, Kenney/Wilmore/Costill).
// Never mutates saved routines: adjustments apply only to generated sessions after explicit user consent.

import { loggedWorkouts } from './daily-plan.js'
import { hasWorkoutActivity } from './session-activity.js'
import { dayISO, dayNumber, isTrainingPaused } from './training-pause.js'
import { todayISO } from './format.js'
import { isWarmupRow } from './workout-model.js'
import { recalculatePendingWarmups } from './warmup.js'
import { seedPlannedRir } from './training-plan.js'

export const RETURN_MIN_DAYS = 10

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const snap = (value, step) => {
  const inc = Number(step) > 0 && Number.isFinite(Number(step)) ? Number(step) : 2.5
  return Math.max(inc, Math.round(value / inc) * inc)
}

export function daysSinceLastWorkout(S, iso = todayISO()) {
  const today = dayNumber(iso)
  if (!Number.isFinite(today)) return null
  const dates = loggedWorkouts(S)
    .filter(hasWorkoutActivity)
    .map(w => w.d)
    .filter(d => Number.isFinite(dayNumber(d)) && d <= iso)
    .sort()
  if (!dates.length) return null
  const lastWorkoutDate = dates.at(-1)
  const daysOff = Math.max(0, today - dayNumber(lastWorkoutDate))
  return { daysOff, lastWorkoutDate }
}

export function hasWeeklyRoutines(S) {
  return Array.isArray(S?.routines) && S.routines.length > 0
}

export function recommendedReturnPlan(daysOff) {
  const days = Math.max(0, Math.round(Number(daysOff) || 0))
  if (days >= 56) {
    return {
      tier: 'long',
      weeks: 2,
      week1: { setMode: 'pct50', setPct: 50, loadPct: 70, repDelta: -2, targetRir: 4, disableIntensifiers: true },
      week2: { setMode: 'minus1', setPct: 80, loadPct: 85, repDelta: -1, targetRir: 3, disableIntensifiers: true },
    }
  }
  if (days >= 28) {
    return {
      tier: 'extended',
      weeks: 2,
      week1: { setMode: 'pct50', setPct: 50, loadPct: 75, repDelta: -2, targetRir: 4, disableIntensifiers: true },
      week2: { setMode: 'minus1', setPct: 80, loadPct: 88, repDelta: -1, targetRir: 2.5, disableIntensifiers: true },
    }
  }
  if (days >= 14) {
    return {
      tier: 'moderate',
      weeks: 1,
      week1: { setMode: 'pct65', setPct: 65, loadPct: 85, repDelta: -2, targetRir: 3, disableIntensifiers: true },
      week2: null,
    }
  }
  return {
    tier: 'short',
    weeks: 1,
    week1: { setMode: 'minus1', setPct: 80, loadPct: 90, repDelta: -1, targetRir: 3, disableIntensifiers: true },
    week2: null,
  }
}

export function buildReturnPlanState({ episodeKey, daysOff, startDate = todayISO(), weeks = 1, setMode = 'minus1', loadPct = 90, repDelta = -1, targetRir = 3, disableIntensifiers = true, customWeek2 = null } = {}) {
  const safeWeeks = clamp(Math.round(Number(weeks) || 1), 1, 2)
  const startDay = dayNumber(startDate)
  const endDate = dayISO(startDay + safeWeeks * 7 - 1)
  const setPct = setMode === 'pct50' ? 50 : setMode === 'pct65' ? 65 : setMode === 'none' ? 100 : 80
  const week1 = {
    setMode,
    setPct,
    loadPct: clamp(Math.round(Number(loadPct) || 100), 50, 100),
    repDelta: clamp(Math.round(Number(repDelta) || 0), -4, 0),
    targetRir: clamp(Number(targetRir) || 3, 0, 6),
    disableIntensifiers: disableIntensifiers !== false,
  }
  const week2 = safeWeeks === 2
    ? (customWeek2 || {
      setMode: setMode === 'none' ? 'none' : 'minus1',
      setPct: setMode === 'none' ? 100 : 80,
      loadPct: Math.min(95, Math.max(week1.loadPct, week1.loadPct + 10)),
      repDelta: week1.repDelta < 0 ? Math.min(0, week1.repDelta + 1) : 0,
      targetRir: Math.max(2, week1.targetRir - 1),
      disableIntensifiers: disableIntensifiers !== false,
    })
    : null
  return {
    status: 'active',
    episodeKey,
    daysOff: Math.max(0, Math.round(Number(daysOff) || 0)),
    startDate,
    endDate,
    weeks: safeWeeks,
    config: { week1, ...(week2 ? { week2 } : {}) },
    decidedAt: Date.now(),
  }
}

export function returnToTrainingStatus(S, iso = todayISO()) {
  const saved = S?.returnToTraining
  const today = dayNumber(iso)
  if (!Number.isFinite(today)) return { active: false, promptDue: false }

  if (saved?.status === 'active' && Number.isFinite(dayNumber(saved.startDate)) && Number.isFinite(dayNumber(saved.endDate))) {
    if (iso >= saved.startDate && iso <= saved.endDate) {
      const elapsed = today - dayNumber(saved.startDate)
      const totalWeeks = clamp(Math.round(Number(saved.weeks) || 1), 1, 2)
      const week = clamp(Math.floor(elapsed / 7) + 1, 1, totalWeeks)
      const config = (week === 2 && saved.config?.week2) ? saved.config.week2 : (saved.config?.week1 || recommendedReturnPlan(saved.daysOff).week1)
      const daysRemaining = Math.max(1, dayNumber(saved.endDate) - today + 1)
      return { active: true, promptDue: false, week, totalWeeks, config, daysRemaining, plan: saved }
    }
  }

  if (isTrainingPaused(S, iso) || S?.active || !hasWeeklyRoutines(S)) {
    return { active: false, promptDue: false }
  }
  const gap = daysSinceLastWorkout(S, iso)
  if (!gap || gap.daysOff < RETURN_MIN_DAYS) {
    return { active: false, promptDue: false }
  }
  if (saved?.episodeKey === gap.lastWorkoutDate) {
    return { active: false, promptDue: false }
  }
  return {
    active: false,
    promptDue: true,
    daysOff: gap.daysOff,
    lastWorkoutDate: gap.lastWorkoutDate,
    recommended: recommendedReturnPlan(gap.daysOff),
  }
}

export function returnTargetFor(cfg, returnStatus) {
  if (!returnStatus?.active) return { ...cfg }
  const c = returnStatus.config || {}
  const target = { ...cfg, returnRamp: true }
  if (c.disableIntensifiers !== false) delete target.intensifier
  if (Number.isFinite(Number(c.targetRir))) {
    const rir = clamp(Number(c.targetRir), 0, 10)
    target.targetRir = rir
    target.targetRirMin = rir
    target.targetRirMax = rir
    if (target.setScheme === 'topback') {
      target.topRir = rir
      target.backoffRir = rir
      target.topRirMin = rir
      target.topRirMax = rir
      target.backoffRirMin = rir
      target.backoffRirMax = rir
    }
  }
  return target
}

function reduceGroup(rows, setMode, setPct) {
  if (!rows.length || setMode === 'none') return rows
  if (setMode === 'minus1') {
    const target = rows.length >= 3 ? rows.length - 1 : Math.max(1, rows.length)
    return rows.slice(0, target)
  }
  const pct = clamp(Number(setPct) || 65, 25, 100) / 100
  const target = Math.max(1, Math.min(rows.length, Math.round(rows.length * pct)))
  return rows.slice(0, target)
}

export function applyReturnPlanToSets(rows, cfg, step = 2.5, returnStatus = null) {
  if (!returnStatus?.active) return rows
  const c = returnStatus.config || {}
  const warm = rows.filter(isWarmupRow)
  let work = rows.filter(s => !isWarmupRow(s))
  if (!work.length) return rows

  const setMode = c.setMode || 'minus1'
  const setPct = c.setPct ?? 80
  if (setMode !== 'none') {
    if (cfg?.setScheme === 'topback') {
      const top = work.filter(s => s.role === 'top')
      const backoff = work.filter(s => s.role === 'backoff')
      const nextTop = reduceGroup(top, setMode, setPct)
      const nextBack = backoff.length
        ? (setMode === 'minus1' && top.length + backoff.length >= 3
          ? backoff.slice(0, Math.max(1, backoff.length - 1))
          : reduceGroup(backoff, setMode, setPct))
        : []
      work = [...nextTop, ...nextBack]
    } else {
      work = reduceGroup(work, setMode, setPct)
    }
  }

  const loadPct = clamp(Number(c.loadPct) || 100, 50, 100) / 100
  const repDelta = clamp(Math.round(Number(c.repDelta) || 0), -4, 0)
  const scaleRow = row => {
    const next = { ...row, returnRamp: true }
    if (loadPct < 1) {
      if (next.w > 0) next.w = snap(next.w * loadPct, step)
      if (next.sec > 0) next.sec = Math.max(1, Math.round(next.sec * loadPct))
      if (next.min > 0) next.min = Math.max(0.1, Math.round(next.min * loadPct * 10) / 10)
    }
    if (repDelta < 0 && Number.isFinite(Number(next.r)) && Number(next.r) > 0 && !isWarmupRow(next)) {
      const stepRep = cfg?.side && !cfg?.repsPerSide ? 2 : 1
      next.r = Math.max(stepRep, Math.round(Number(next.r) + repDelta * stepRep))
    }
    return next
  }

  const nextWork = work.map(scaleRow)
  const nextWarm = warm.length
    ? recalculatePendingWarmups([...warm, ...nextWork], {
      step,
      mode: nextWork[0]?.sec != null ? 'time' : 'reps',
      side: !!nextWork[0]?.side,
      force: true,
    }).slice(0, warm.length).map(row => ({ ...row, returnRamp: true }))
    : []
  return [...nextWarm, ...nextWork].map(row => seedPlannedRir(row, returnTargetFor(cfg, returnStatus)))
}
