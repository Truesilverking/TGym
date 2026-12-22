// Comprehensive analytics engine for the TGym Progress Analysis page.
// Reuses existing pure calculators (buildProgressReport, loadOfWorkouts, effortSummary,
// fatigueOf, strengthOf, getDailyNutrition, bmiFor, bmiBand) and applies MEV/MAV/MRV
// landmarks documented in docs/TRAINING-SCIENCE-KB.md.

import { buildProgressReport, PROGRESS_PERIODS } from './progress-report.js'
import { loadOfWorkouts, MUSCLE_NAME } from './muscles.js'
import { fatigueOf, strengthOf, LB_TO_KG } from './recovery.js'
import { effortSummary, effortWeeks, displayScale, scaleName, toScale, isHardSet } from './effort.js'
import { getDailyNutrition } from './nutrition.js'
import { bmiBand, bmiFor, MEASURE_FIELDS } from './stats-insights.js'
import { lastBW } from './history.js'
import { dayNumber } from './training-pause.js'
import { trainingStreak } from './training-plan.js'
import { loggedWorkouts } from './daily-plan.js'

export { PROGRESS_PERIODS }

// Weekly effective-set landmarks (MEV / MAV low–high / MRV) from docs/TRAINING-SCIENCE-KB.md.
export const MUSCLE_VOLUME_LANDMARKS = {
  chest: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
  lats: { mev: 10, mavLow: 14, mavHigh: 22, mrv: 25 },
  'upper-back': { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20 },
  'lower-back': { mev: 4, mavLow: 6, mavHigh: 10, mrv: 14 },
  deltoids: { mev: 8, mavLow: 12, mavHigh: 20, mrv: 26 },
  'front-delts': { mev: 4, mavLow: 6, mavHigh: 12, mrv: 16 },
  'rear-delts': { mev: 8, mavLow: 12, mavHigh: 20, mrv: 26 },
  biceps: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20 },
  triceps: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 20 },
  forearm: { mev: 4, mavLow: 6, mavHigh: 12, mrv: 16 },
  quadriceps: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 20 },
  hamstrings: { mev: 6, mavLow: 10, mavHigh: 16, mrv: 16 },
  gluteal: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 16 },
  calves: { mev: 8, mavLow: 12, mavHigh: 18, mrv: 22 },
  abs: { mev: 6, mavLow: 8, mavHigh: 16, mrv: 20 },
  obliques: { mev: 4, mavLow: 6, mavHigh: 12, mrv: 16 },
  trapezius: { mev: 4, mavLow: 8, mavHigh: 14, mrv: 18 },
  adductors: { mev: 4, mavLow: 6, mavHigh: 12, mrv: 16 },
}

const findMetric = (list, key) => (list || []).find(m => m.key === key) || null
const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null
const round1 = n => Math.round(n * 10) / 10

function classifyExercise(ex, unit) {
  const sessions = ex.sessions || []
  const base = {
    key: ex.key,
    id: ex.id,
    exercise: ex.exercise,
    routineKey: ex.routineKey,
    mode: ex.mode,
    role: ex.role,
    type: ex.type,
    side: ex.side,
    bwMode: ex.bwMode,
    sessionCount: sessions.length,
    records: ex.records || [],
  }
  if (sessions.length < 2) {
    return { ...base, bucket: 'insufficient', reasonKey: 'Only one recorded session in this period — log more to evaluate trend.', reasonArgs: [] }
  }

  const first = sessions[0].best
  const last = sessions.at(-1).best
  const pick = (key, label, u) => findMetric(ex.metrics, key) || { key, label, unit: u, first: null, last: null, delta: null, percent: null, points: [] }

  if (ex.mode === 'reps') {
    const estM = pick('est', 'Estimated 1RM', unit)
    const loadM = pick('w', 'Load', unit)
    const repsM = pick('r', 'Reps', ex.side ? 'reps / side' : 'reps')
    const rirM = pick('rir', 'RIR', '')
    const primary = ex.bwMode || (estM.delta == null && !loadM.delta) ? repsM : (estM.delta != null ? estM : loadM)
    const metricUnit = primary.unit
    const before = primary.first?.y ?? null
    const after = primary.last?.y ?? null
    const delta = primary.delta
    const percent = primary.percent

    // Check clear upward improvement across e1RM, load, reps, RIR, or PRs.
    const loadUp = first?.w != null && last?.w != null && last.w > first.w && (last.r ?? 0) >= (first.r ?? 0)
    const repsUp = first?.r != null && last?.r != null && last.r > first.r && (last.w ?? 0) >= (first.w ?? 0)
    const rirUp = first?.rir != null && last?.rir != null && last.rir > first.rir && (last.w ?? 0) >= (first.w ?? 0) && (last.r ?? 0) >= (first.r ?? 0)
    const estUp = estM.delta != null && estM.delta > 0.25
    const hasPR = base.records.length > 0

    if (estUp || loadUp || repsUp || rirUp || hasPR) {
      const reasonKey = hasPR
        ? 'New personal record achieved in this period.'
        : loadUp
          ? 'Load increased while maintaining or raising reps.'
          : repsUp
            ? 'More reps completed at the same or higher load.'
            : rirUp
              ? 'Same load and reps performed with more reps in reserve.'
              : 'Estimated 1RM trended upward across recorded sessions.'
      return { ...base, bucket: 'improved', metric: primary, before, after, delta, percent, unit: metricUnit, reasonKey, reasonArgs: [], points: primary.points }
    }

    // Check clear regression.
    const estDown = estM.delta != null && estM.delta < -0.5
    const loadDown = first?.w != null && last?.w != null && last.w < first.w && (last.r ?? 0) <= (first.r ?? 0)
    const repsDown = first?.r != null && last?.r != null && last.r < first.r && (last.w ?? 0) <= (first.w ?? 0)
    if (estDown || loadDown || repsDown) {
      const reasonKey = loadDown
        ? 'Load decreased compared to the start of the period.'
        : repsDown
          ? 'Fewer reps recorded at the same or lower load.'
          : 'Estimated 1RM dipped below your period baseline.'
      return { ...base, bucket: 'regressed', metric: primary, before, after, delta, percent, unit: metricUnit, reasonKey, reasonArgs: [], tipKey: 'Review recovery, sleep, or consider a targeted technique/volume reset.', points: primary.points }
    }

    // Flat / stalled performance.
    const isStalled = sessions.length >= 3
    return {
      ...base,
      bucket: isStalled ? 'stalled' : 'stable',
      metric: primary,
      before, after, delta: delta ?? 0, percent: percent ?? 0, unit: metricUnit,
      reasonKey: isStalled
        ? 'No meaningful load, rep, or e1RM increase across {0} sessions.'
        : 'Performance stayed steady across recent sessions.',
      reasonArgs: isStalled ? [sessions.length] : [],
      tipKey: isStalled ? 'Try adding 1 rep per set, a small load jump, or an extra working set if within MAV.' : null,
      points: primary.points,
    }
  }

  // Timed / cardio progression.
  const primaryKey = ex.mode === 'time' ? 'sec' : 'min'
  const primary = pick(primaryKey, 'Work duration', ex.mode === 'time' ? 's' : 'min')
  const before = primary.first?.y ?? null
  const after = primary.last?.y ?? null
  const delta = primary.delta
  const percent = primary.percent
  if (delta != null && delta > 0.01) {
    return { ...base, bucket: 'improved', metric: primary, before, after, delta, percent, unit: primary.unit, reasonKey: 'Work duration increased over this period.', reasonArgs: [], points: primary.points }
  }
  if (delta != null && delta < -0.01) {
    return { ...base, bucket: 'regressed', metric: primary, before, after, delta, percent, unit: primary.unit, reasonKey: 'Work duration dropped compared to baseline.', reasonArgs: [], tipKey: 'Check fatigue or adjust target duration gradually.', points: primary.points }
  }
  return { ...base, bucket: sessions.length >= 3 ? 'stalled' : 'stable', metric: primary, before, after, delta: 0, percent: 0, unit: primary.unit, reasonKey: 'Duration stayed steady across recorded sessions.', reasonArgs: [], points: primary.points }
}

function buildNutritionSummary(S, start, end) {
  const logs = S?.nutrition?.logs || {}
  const dates = Object.keys(logs).filter(d => d >= start && d <= end && Array.isArray(logs[d]?.items) && logs[d].items.length > 0).sort()
  if (!dates.length) return null
  const daily = dates.map(d => getDailyNutrition(S, d))
  const goals = daily[0].goals
  const calories = avg(daily.map(x => x.totals.calories))
  const protein = avg(daily.map(x => x.totals.protein))
  const carbs = avg(daily.map(x => x.totals.carbs))
  const fat = avg(daily.map(x => x.totals.fat))
  const water = avg(daily.map(x => x.totals.water || 0))
  return {
    daysLogged: dates.length,
    goals,
    avgCalories: Math.round(calories || 0),
    avgProtein: round1(protein || 0),
    avgCarbs: round1(carbs || 0),
    avgFat: round1(fat || 0),
    avgWater: Math.round(water || 0),
    calorieAdherence: goals.calories > 0 ? Math.round(((calories || 0) / goals.calories) * 100) : null,
    proteinAdherence: goals.protein > 0 ? Math.round(((protein || 0) / goals.protein) * 100) : null,
  }
}

export function buildProgressInsights(S, options = {}) {
  const now = options.now instanceof Date ? options.now : new Date(options.now || Date.now())
  const report = buildProgressReport(S, { ...options, now })
  if (report.range?.error) return { error: report.range.error, range: report.range, report }

  const { start, end } = report.range
  const unit = S.unit === 'lb' ? 'lb' : 'kg'
  const measureUnit = S.measurementUnit === 'in' ? 'in' : 'cm'
  const elapsedDays = Math.max(1, dayNumber(end) - dayNumber(start) + 1)
  const weeksInPeriod = Math.max(1, elapsedDays / 7)

  // Collect all unique exercises across routines from the report.
  const allExercises = (report.routines || []).flatMap(r => r.exercises || [])
  const classified = allExercises.map(ex => classifyExercise(ex, unit))
  const improved = classified
    .filter(e => e.bucket === 'improved')
    .sort((a, b) => (b.records.length - a.records.length) || Math.abs(b.percent || 0) - Math.abs(a.percent || 0))
  const regressed = classified
    .filter(e => e.bucket === 'regressed')
    .sort((a, b) => Math.abs(b.percent || 0) - Math.abs(a.percent || 0))
  const stalled = classified.filter(e => e.bucket === 'stalled')
  const stable = classified.filter(e => e.bucket === 'stable')
  const insufficient = classified.filter(e => e.bucket === 'insufficient')

  // Muscle volume vs MEV/MAV/MRV benchmarks.
  const inPeriodWorkouts = loggedWorkouts(S).filter(w => w.d >= start && w.d <= end)
  const totalMuscleSets = loadOfWorkouts(inPeriodWorkouts, null)
  const hardMuscleSets = loadOfWorkouts(inPeriodWorkouts, isHardSet)
  const latestBW = lastBW(S)
  const bwKg = latestBW?.w > 0 ? (unit === 'lb' ? latestBW.w * LB_TO_KG : latestBW.w) : null
  const fatigue = fatigueOf(S.workouts || [], now.getTime(), { bodyweightKg: bwKg, unit })
  const strength = strengthOf(S.workouts || [], now.getTime(), { bodyweightKg: bwKg, unit })

  const muscleAnalysis = Object.keys(MUSCLE_VOLUME_LANDMARKS).map(slug => {
    const lm = MUSCLE_VOLUME_LANDMARKS[slug]
    const weeklySets = round1((totalMuscleSets[slug] || 0) / weeksInPeriod)
    const weeklyHardSets = round1((hardMuscleSets[slug] || 0) / weeksInPeriod)
    const zone = weeklySets === 0
      ? 'untrained'
      : weeklySets < lm.mev
        ? 'low'
        : weeklySets <= lm.mavHigh
          ? 'optimal'
          : weeklySets <= lm.mrv
            ? 'high'
            : 'over'
    return {
      slug,
      name: MUSCLE_NAME[slug] || slug,
      weeklySets,
      weeklyHardSets,
      mev: lm.mev,
      mavLow: lm.mavLow,
      mavHigh: lm.mavHigh,
      mrv: lm.mrv,
      zone,
      fatigue: fatigue[slug] ?? 0,
      strengthRetained: strength[slug] ?? null,
    }
  }).sort((a, b) => b.weeklySets - a.weeklySets)

  const underTrainedMuscles = muscleAnalysis.filter(m => inPeriodWorkouts.length > 0 && (m.zone === 'untrained' || m.zone === 'low'))

  // Effort analysis (RIR / RPE).
  const effortKind = displayScale(S)
  const effortWin = options.period === '1' ? 30 : options.period === '3' ? 90 : options.period === '12' ? 365 : 0
  const effSum = effortSummary(S, effortWin)
  const effWeeks = effortWeeks(S, effortWin)
  const effort = {
    scale: scaleName(effortKind),
    kind: effortKind,
    rated: effSum.rated,
    done: effSum.done,
    avg: effSum.avg != null ? round1(toScale(effortKind, effSum.avg)) : null,
    hardPct: effSum.hardPct != null ? Math.round(effSum.hardPct * 100) : null,
    weeklyPoints: effWeeks.map(w => ({ t: w.t, y: toScale(effortKind, w.rir), note: `${w.sets}` })),
  }

  // Body & composition summary.
  const weightMetric = findMetric(report.body, 'weight')
  const measurementMetrics = (report.body || []).filter(m => MEASURE_FIELDS.some(([k]) => k === m.key) && m.points.length > 0)
  const inbodyMetrics = (report.body || []).filter(m => m.key.startsWith('inbody:') && m.points.length > 0)
  const bmi = bmiFor(latestBW?.w, unit, S.heightCm, S.measurementUnit)
  const bodySummary = {
    weightMetric,
    weightEntryCount: (S.bodyweight || []).length,
    bmi: bmi ? { value: round1(bmi), band: bmiBand(bmi) } : null,
    measurementUnit: measureUnit,
    measurements: measurementMetrics,
    inbody: inbodyMetrics,
  }

  const streak = trainingStreak(S, now)
  const nutrition = buildNutritionSummary(S, start, end)
  const summary = report.summary || {}
  const kpiSummary = {
    workouts: summary.workouts || 0,
    activeDays: summary.activeDays || 0,
    consistencyRate: summary.rate == null ? null : Math.round(summary.rate * 100),
    planned: summary.planned || 0,
    completed: summary.completed || 0,
    missed: summary.missed || 0,
    extra: summary.extra || 0,
    avgPerWeek: summary.averagePerWeek != null ? round1(summary.averagePerWeek) : 0,
    totalVolume: summary.volume != null ? Math.round(summary.volume) : 0,
    avgVolume: summary.averageVolume != null ? Math.round(summary.averageVolume) : 0,
    totalSets: summary.sets || 0,
    totalReps: summary.reps || 0,
    totalMinutes: summary.timedSessions ? Math.round(summary.totalMinutes) : null,
    avgMinutes: summary.timedSessions ? Math.round(summary.averageMinutes) : null,
    medianMinutes: summary.timedSessions ? Math.round(summary.medianMinutes) : null,
    prs: (report.records || []).length,
    currentStreak: streak.current,
    bestStreak: streak.best,
  }

  // Build concise plain-language verdict key.
  let verdictKey = 'Start logging workouts to unlock your personalized progress analysis.'
  if (kpiSummary.workouts > 0) {
    if (improved.length > regressed.length && improved.length > 0) {
      verdictKey = 'Strong progress overall — more lifts moved up than down in this period.'
    } else if (regressed.length > improved.length) {
      verdictKey = 'Several exercises dipped below baseline — prioritize recovery and consistency.'
    } else if (stalled.length > 0 && improved.length === 0) {
      verdictKey = 'Performance is mostly flat — small progression tweaks can restart momentum.'
    } else {
      verdictKey = 'Solid training base recorded. Keep logging consistently to sharpen trends.'
    }
  }

  return {
    error: null,
    range: report.range,
    unit,
    report,
    verdictKey,
    kpiSummary,
    improved,
    regressed,
    stalled,
    stable,
    insufficient,
    muscleAnalysis,
    underTrainedMuscles,
    effort,
    bodySummary,
    nutrition,
    routines: report.routines || [],
    activities: report.activities || [],
    records: report.records || [],
    weekly: report.weekly || [],
  }
}
