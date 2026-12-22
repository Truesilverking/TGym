import { scheduledRoutineIds, loggedWorkouts } from './daily-plan.js'
import { hasWorkoutActivity } from './session-activity.js'
// Pure helpers over the state object S (ported 1:1 from the vanilla app).
import { todayISO, isoOf, weekKey, fmtNum, fmtWeight } from './format.js'
import { isCardio, isBodyweightEq } from './exercises.js'
import { phaseForSet, modeForSet, modeForEntry, isWarmupRow, normalizeMode, extraVolumeOf, dropsOf, nextDropWeight, splitBurstReps } from './workout-model.js'
import { weightUnit, weightConversionFactor } from './weight-units.js'
import { warmupPrescription, recalculatePendingWarmups } from './warmup.js'
import { seedPlannedRir, backoffWeightFor, backoffRepsFor } from './training-plan.js'
const objectOf = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
// Completed-state-independent work rows whose authoritative mode matches the requested mode.
const workRowsForMode = (entry = {}, mode = 'reps') => {
  const source = objectOf(entry)
  const target = objectOf(source.target || source)
  const expectedMode = normalizeMode(mode, 'reps')
  return (Array.isArray(source.sets) ? source.sets : [])
    .filter(set => phaseForSet(set) === 'work' && modeForSet(set, target) === expectedMode)
}
// i18n-core, not i18n: this file is imported by mcp/, which is plain Node with no Vite and no
// React. i18n.js is the Vite half — import.meta.glob over the locale packs, useSyncExternalStore
// for the hook — and it re-exports this very `t` from core, so nothing changes here except what
// gets dragged along behind it.
import { t } from './i18n-core.js'

// How an exercise is logged (issue #16). This used to be derived from the body part alone,
// which meant a plank or a farmer's carry could only be timed by filing it under cardio.
// A routine entry can now say so explicitly:
//   reps   — weight × reps      sets look like { w, r }
//   time   — a work duration    sets look like { sec, w }   (w = 0 for bodyweight)
//   cardio — duration + speed   sets look like { min, speed }
// An entry without `mode` behaves exactly as before, so every existing plan, workout and
// plan file is read unchanged and nothing needs migrating.
export function modeOf(cfg) {
  const m = cfg && cfg.mode
  if (m === 'reps' || m === 'time' || m === 'cardio') return m
  return isCardio(cfg && cfg.id) ? 'cardio' : 'reps'
}
export const isTimed = cfg => modeOf(cfg) === 'time'

// Two flags that ride on top of a mode rather than making new ones (issues #31/#32), because
// "bodyweight" and "per side" are true of a rep set and of a timed hold alike:
//   bodyweight — the exercise carries no load of its own, so `w` means *added* weight and is
//                asked for only once you say there is some. Seeded from the equipment field.
//                Spelled out rather than `bw`, which a workout already uses for the weigh-in
//                it was logged at — two different things one letter apart is a bug waiting.
//   side       — the exercise is unilateral. Legacy targets store the total across sides;
//                new targets mark repsPerSide so the entered count applies to each side.
//                Confirmations never rewrite the saved rep count or multiply volume.
// Both are absent on every plan, workout and backup written before they existed, and absent
// reads as false, so nothing needs migrating.
export const isBw = cfg => (cfg && cfg.bodyweight != null ? !!cfg.bodyweight : isBodyweightEq(cfg && cfg.id))
export const isPerSide = cfg => !!(cfg && cfg.side)
// Read legacy storage without exposing both-side totals as the rep input.
export const sideReps = (reps, cfg) => (reps || 0) / (cfg?.repsPerSide ? 1 : 2)
// Legacy totals move in pairs; explicit per-side counts move one rep at a time.
export const repStep = cfg => (isPerSide(cfg) && !cfg.repsPerSide ? 2 : 1)
// UI counts always mean repetitions on one side. Keep legacy storage/calculations intact.
const repStorageFactor = cfg => modeOf(cfg) === 'reps' && isPerSide(cfg) && !cfg.repsPerSide ? 2 : 1
export const displayReps = (value, cfg) => value == null || value === '' || !Number.isFinite(Number(value)) ? value : Number(value) / repStorageFactor(cfg)
export const storedReps = (value, cfg) => value == null || value === '' || !Number.isFinite(Number(value)) ? value : Number(value) * repStorageFactor(cfg)
// Used when the user changes side semantics, so toggling the option keeps the visible count.
export function displayRepConfig(cfg) {
  const out = { ...cfg }
  for (const key of ['reps', 'repsMin', 'repsMax', 'topRepsMin', 'topRepsMax', 'backoffRepsMin', 'backoffRepsMax', 'backoffRepOffset']) {
    if (out[key] != null) out[key] = displayReps(out[key], cfg)
  }
  if (cfg.intensifier?.totalReps != null) out.intensifier = { ...cfg.intensifier, totalReps: displayReps(cfg.intensifier.totalReps, cfg) }
  return out
}


// mm:ss for a work duration — seconds alone read badly past a minute ("90 s" vs "1:30").
export function fmtSec(sec) {
  const n = Math.max(0, Math.round(Number(sec) || 0))
  return Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')
}

// How hard a set felt, if the profile logs it at all. Two scales for the same thing, kept in
// their own fields: RIR counts the reps still in the tank, RPE reads the same effort off a
// 10-point scale from the top (RPE 8 ≈ RIR 2). A set logged on one scale is never silently
// rewritten as the other — switching the setting changes what new sets ask for, nothing else.
// `min`..`max` is the range the stepper walks. RIR bottoms out at 0 (a set taken to failure);
// RPE bottoms out at 6, since the scale is only meaningful for working sets and anything
// lighter is a warm-up nobody rates.
export const EFFORT = {
  rir: { f: 'rir', hd: 'RIR', step: 0.5, min: 0, max: 10 },
  rpe: { f: 'rpe', hd: 'RPE', step: 0.5, min: 6, max: 10 }
}
// Display-only names: keep zero numeric in workouts, targets, exports and calculations.
export const effortValue = (kind, value) =>
  value == null || value === '' ? '—' : kind === 'rir' && Number(value) === 0 ? t('Failure') : fmtNum(value)
export const effortLabel = (kind, value) =>
  value == null || value === '' ? '—' : kind === 'rir' && Number(value) === 0 ? t('Failure') : `${EFFORT[kind]?.hd || kind} ${fmtNum(value)}`
export const rirRangeLabel = range => range
  ? effortValue('rir', range.min) + (range.max !== range.min ? `–${effortValue('rir', range.max)}` : '') : ''
// One tap of an effort stepper. Empty is not 0 — an unlogged effort must not become "went to
// failure" from one stray tap — so − on an empty cell leaves it empty, and + starts at the
// bottom of the scale and walks up from there in even steps. Stepping back off the bottom
// clears the cell again, so a mistap is undoable. null means "nothing logged"; the caller
// stores that by dropping the key rather than writing a null.
export function stepEffort(kind, cur, dir) {
  const e = EFFORT[kind]
  if (!e) return cur ?? null
  if (cur == null) return dir < 0 ? null : e.min
  const n = Math.round((cur + dir * e.step) * 100) / 100
  if (dir < 0 && n < e.min) return null
  // only the ceiling is enforced on the way up: a value typed below the floor (nothing stops
  // someone entering RPE 3) still steps in even increments instead of snapping to the floor.
  return dir > 0 ? Math.min(e.max, n) : Math.max(e.min, n)
}
// A typed effort is capped but not floored — clamping up while someone types "10" would turn
// the first keystroke into the floor and fight the input.
export const capEffort = (kind, v) =>
  (v == null || !EFFORT[kind] ? v : kind === 'rir' ? (Number.isFinite(Number(v)) ? Math.round(Math.max(0, Math.min(10, Number(v))) * 2) / 2 : null) : Math.min(EFFORT[kind].max, v))
// Which scale a profile logs. `showRir` is the boolean this replaced and is only consulted
// when the profile has no answer of its own — an explicit 'none' has to win over it, or a
// backup or another device that still carries the old flag would switch the column back on.
export const effortOf = S => {
  const e = S && S.effort
  return e === 'none' || EFFORT[e] ? e : (S && S.showRir ? 'rir' : 'none')
}
// The "(RIR 2)" / "(RPE 8)" tail on a set summary, empty when nothing was logged.
const effortTail = s => {
  const k = s.rir != null ? 'rir' : s.rpe != null ? 'rpe' : null
  return k ? ` (${effortLabel(k, s[k])})` : ''
}

// One-line summary of a logged set. `cfg` carries the mode when the caller has it (a routine
// entry or a workout entry); passing an id alone keeps the old body-part behaviour.
export function setLabel(id, s, cfg) {
  const c = cfg || { id }
  const mode = modeOf(c)
  if (mode === 'cardio') return `${s.min || 0} min @ ${fmtNum(s.speed || 0)} km/h`
  if (mode === 'time') {
    const side = isPerSide(c) || s.side
    const actual = side && (s.leftSec != null || s.rightSec != null) ? ` · L ${fmtSec(s.leftSec ?? s.sec)} · R ${fmtSec(s.rightSec ?? s.sec)}` : ''
    return fmtSec(s.sec) + (side ? ` ${t('/ side')}` : '') + actual + (s.w > 0 ? ` · ${fmtWeight(s.w)}` : '')
  }
  // Bodyweight reads as what you did — "12", or "+10 × 12" once there is a belt involved —
  // rather than "0×12", which says a set was performed with no weight and means nothing.
  // Present old and new per-side rows with the same count and unit.
  const reps = fmtNum(displayReps(s.r || 0, c)) + (isPerSide(c) ? ` ${t('/ side')}` : '')
  if (isBw({ ...c, id: c.id ?? id })) {
    const load = s.w > 0 ? `+${fmtWeight(s.w)} × ` : ''
    return `${load}${reps}` + effortTail(s)
  }
  return `${fmtWeight(s.w || 0)}×${reps}` + effortTail(s)
}
// Default config for a freshly added exercise.
export function defaultConfig(id, mode) {
  const m = mode || modeOf({ id })
  if (m === 'cardio') return { sets: 1, min: 20, speed: 8 }
  // Written only when it is true, so a barbell config is byte-for-byte what it was before
  // the flag existed and a plan file gains nothing it does not need.
  const bw = isBodyweightEq(id) ? { bodyweight: true } : {}
  if (m === 'time') return { sets: 3, sec: 45, weight: 0, mode: 'time', ...bw }
  return { sets: 3, reps: 10, weight: 0, mode: 'reps', ...bw }
}
// One-line summary of a planned exercise ("3 × 10 · 60 kg"), shared by the routine editor
// and the plan export so a mode is described the same way everywhere.
export function exLine(cfg, unit) {
  const mode = modeOf(cfg)
  const n = cfg.sets || 1
  // Added weight reads as added: "+10 kg" on a dip belt, "60 kg" on a barbell.
  const load = cfg.weight ? ' · ' + (isBw(cfg) ? '+' : '') + fmtWeight(cfg.weight) + ' ' + unit : ''
  if (mode === 'cardio') return `${n} × ${cfg.min || 20} min @ ${fmtNum(cfg.speed ?? 8)} km/h`
  if (mode === 'time') return `${n} × ${fmtSec(cfg.sec || 45)}${isPerSide(cfg) ? ` ${t('/ side')}` : ''}${load}`
  const side = isPerSide(cfg) ? ` ${t('/ side')}` : ''
  const [low, high] = [cfg.repsMin, cfg.reps].map(value => { const count = displayReps(value, cfg); return typeof count === 'number' ? fmtNum(count) : count })
  const range = cfg.repRange !== false && cfg.repsMin > 0 && cfg.repsMin < cfg.reps ? `${low}–${high}` : high
  if (cfg.setScheme === 'topback') return `${cfg.topSets || 1} Top + ${cfg.backoffSets || 2} Back-off · ${range} reps${side}${load}`
  return `${n} × ${range}${side}${load}`
}

// Drop superset ids that no longer have an adjacent partner (after unlink/reorder/remove).
export function cleanupSg(ex) {
  ex.forEach((e, i) => {
    if (e.sg && !(ex[i - 1]?.sg === e.sg || ex[i + 1]?.sg === e.sg)) delete e.sg
  })
}

// Return the contiguous run around an entry that shares its superset id. A repeated id in a
// separated part of the list is deliberately not included: the display semantics are adjacent
// entries sharing one id, not every entry that happens to carry that id.
function contiguousSgGroup(items, idx) {
  const sg = items[idx]?.sg
  if (!sg) return [idx]
  let first = idx
  let last = idx
  while (first > 0 && items[first - 1]?.sg === sg) first--
  while (last + 1 < items.length && items[last + 1]?.sg === sg) last++
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

function freshSg(items, first, second) {
  const base = `sg-${Math.min(first, second)}-${Math.max(first, second)}`
  let sg = base
  let n = 2
  while (items.some(e => e.sg === sg)) sg = `${base}-${n++}`
  return sg
}

// Purely pair two adjacent entries. Existing contiguous groups on either side are merged, so
// pairing the end of one group with the start of another produces one display unit. A caller can
// provide a group id (useful when restoring a known id); otherwise an existing id is preferred,
// with a deterministic unused id for two previously ungrouped entries.
export function pairAdjacent(items, first, second, groupId) {
  if (!Array.isArray(items)) throw new TypeError('Superset entries must be an array')
  if (!Number.isInteger(first) || !Number.isInteger(second) || !items[first] || !items[second]) {
    throw new RangeError('Superset entry indexes are invalid')
  }
  if (Math.abs(first - second) !== 1) throw new RangeError('Superset entries must be adjacent')

  const next = items.map(e => ({ ...e }))
  const left = Math.min(first, second)
  const right = Math.max(first, second)
  const group = groupId || next[left].sg || next[right].sg || freshSg(next, left, right)
  const members = new Set([...contiguousSgGroup(next, left), ...contiguousSgGroup(next, right)])
  members.forEach(i => { next[i].sg = group })
  return next
}

// Remove one entry from its superset and clean any ids that no longer have an adjacent partner.
// This is pure so the active workout can replace its entries atomically through the store.
export function unpairSuperset(items, idx) {
  if (!Array.isArray(items)) throw new TypeError('Superset entries must be an array')
  if (!Number.isInteger(idx) || !items[idx]) throw new RangeError('Superset entry index is invalid')
  const next = items.map(e => ({ ...e }))
  delete next[idx].sg
  next.forEach((e, i) => {
    if (e.sg && !(next[i - 1]?.sg === e.sg || next[i + 1]?.sg === e.sg)) delete e.sg
  })
  return next
}

export function lastEntryFor(S, exId) {
  for (let i = S.workouts.length - 1; i >= 0; i--) {
    const en = S.workouts[i].entries.find(e => e.id === exId)
    if (!en) continue
    // Work sets only. Every caller asks the same question — "what did you actually lift last
    // time" — to seed the next session's rows, to size a freestyle config, and to print "Last
    // time" on the card. A warm-up answers none of them: seeding position 0 from a 50% ramp row
    // walks the working weight DOWN a little every session, and counting the ramp rows makes a
    // 3x5 come back as a 5-set exercise. Warm-ups are already excluded from volume, records and
    // progression; this is the same rule one level up.
    const done = en.sets.filter(s => s.done && !isWarmupRow(s))
    // `target` is what the session prescribed; finished workouts carry it so labels and the
    // progression engine can read a session back the way it was logged. Older workouts have
    // none — modeOf() falls back to the body part for them, which is what they were.
    if (done.length) return { d: S.workouts[i].d, sets: done, target: en.target || null }
  }
  return null
}

/** How long any single note may get. Long enough for a paragraph, short enough to stay a note. */
export const NOTE_MAX = 500

/**
 * The most recent session note the user pinned for this exercise, or null.
 *
 * A note written mid-session is about that session — "shoulder twinged today". Some of them are
 * about the NEXT one instead: "go a notch narrower". The pin is how the user says which, at the
 * moment of writing, when they are the only one who knows. Pinned notes surface again the next
 * time the exercise comes up; unpinned ones stay in that day's history.
 *
 * Only the newest pinned note is returned: a pin is a message to your next self, and a stack of
 * them from six sessions ago is noise, not context.
 */
export function pinnedNoteFor(S, exId) {
  const workouts = S?.workouts || []
  for (let i = workouts.length - 1; i >= 0; i--) {
    const en = (workouts[i].entries || []).find(e => e.id === exId)
    const note = (en?.note || '').trim()
    if (note && en.notePin) return { note, d: workouts[i].d }
  }
  return null
}

/** The standing note for an exercise — the one that is true every session. */
export const exNoteFor = (S, exId) => ((S?.exNotes || {})[exId] || '').trim() || null

// A freestyle exercise starts with the last target the user actually trained, rather than the
// generic config sheet defaults used when there is no history. The set rows themselves are still
// built by buildSets(), which copies each completed set by position; only the target shape and
// number of rows need to be seeded here so the config sheet and the rows agree.
export function freestyleConfig(S, cfg) {
  const last = lastEntryFor(S, cfg.id)
  if (!last) return { ...cfg }
  return {
    ...cfg,
    ...(last.target || {}),
    id: cfg.id,
    sets: Math.max(1, last.sets.length)
  }
}
export function bestWeightFor(S, exId) {
  let best = 0
  S.workouts.forEach(w => w.entries.forEach(e => {
    if (e.id === exId) best = Math.max(best, bestWeightForEntry(e))
  }))
  return best
}
export const effectiveRoutineId = (S, iso) => scheduledRoutineIds(S,iso)[0] || null
export function effectiveRoutine(S, iso) {
  const id = effectiveRoutineId(S, iso)
  return id ? S.routines.find(r => r.id === id) || null : null
}
/**
 * Build the rows a planned exercise starts a session with: its work sets, preceded by however
 * many warm-up sets the routine asks for (`cfg.warmupSets`, 0 by default so an existing plan
 * behaves exactly as before).
 *
 * The warm-ups are stacked with insertWarmupRow, one call each, so the ramp is the same one
 * the in-session "Add warm-up set" button produces: each row halves the gap left to the work
 * weight, giving 50% / 75% / 87.5% for three. `options.step` is the exercise's loading step,
 * passed in by the caller (see insertWarmupRow for why this module cannot read it itself).
 */
export function buildSets(S, cfg, options = {}) {
  const rows = buildWorkSets(S, cfg, options).map(row => seedPlannedRir(row, cfg))
  const warm = Math.max(0, Math.min(MAX_PLANNED_WARMUPS, Math.round(cfg.warmupSets) || 0))
  if (!warm) return rows
  const mode = modeOf(cfg)
  if (mode === 'cardio') return rows
  const work = rows[0] || {}
  return [...warmupPrescription({ workWeight: work.w || 0, workReps: work.r || 1, workSec: work.sec || 0, count: warm, step: options.step, mode, side: isPerSide(cfg) }), ...rows]
}

/** Beyond this a "warm-up" is its own workout; the config stepper stops here too. */
export const MAX_PLANNED_WARMUPS = 5

function buildWorkSets(S, cfg, options = {}) {
  const last = lastEntryFor(S, cfg.id)
  const n = Math.max(1, cfg.sets || 1)
  const mode = modeOf(cfg)
  const preferLast = !!options.preferLast
  const sets = []
  // Last time's set at the same position, falling back to its final set when the plan grew.
  const prevAt = i => (last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null)

  if (mode === 'cardio') {
    for (let i = 0; i < n; i++) {
      const prev = prevAt(i)
      sets.push({ min: prev ? prev.min : (cfg.min || 20), speed: prev ? prev.speed : (cfg.speed ?? 8), done: false })
    }
    return sets
  }
  if (mode === 'time') {
    for (let i = 0; i < n; i++) {
      // Only carry a previous value over when it came from a timed set — switching an
      // exercise from reps to time must not seed the duration from a rep count.
      const prev = prevAt(i)
      const carried = prev && prev.sec > 0 ? prev : null
      sets.push({ sec: carried ? carried.sec : (cfg.sec || 45), w: carried ? (carried.w || 0) : (cfg.weight || 0), ...(isPerSide(cfg) ? { side: true } : {}), done: false })
    }
    return sets
  }
  const conf = S.exWeights[cfg.id]
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && prev.r > 0 ? prev : null
    // Planned sessions may use the confirmed working weight, while freestyle should reproduce
    // the load of each matching set when that option is requested.
    const w = preferLast && usable ? usable.w : (conf && conf.w > 0 ? conf.w : (usable ? usable.w : cfg.weight))
    sets.push({ w, r: usable ? usable.r : cfg.reps, done: false })
  }
  return sets
}

/**
 * Stamp every work row with the exercise's planned intensifier and pre-fill its drops/clusters,
 * already computed and editable — the plan designs the set, not a button pressed mid-workout.
 *
 * Must run AFTER applyPrescription: a drop-set's chain of drops is a percentage of each row's
 * own `w`, so it has to be computed from the final prescribed weight, not the pre-progression
 * one buildSets started from — otherwise a bumped working weight would leave stale, cheaper
 * drops sitting underneath it.
 */
export function applyIntensifierPlan(sets, cfg) {
  const kind = cfg && cfg.intensifier && cfg.intensifier.type
  if (kind !== 'dropset' && kind !== 'restpause') return sets
  if (kind === 'dropset') {
    const count = Math.max(1, Math.round(cfg.intensifier.count) || 1)
    const pct = cfg.intensifier.pct
    return sets.map(s => {
      if (isWarmupRow(s)) return s
      const drops = []
      let w = s.w || 0
      for (let k = 0; k < count; k++) { w = nextDropWeight(w, pct); drops.push({ w, r: s.r }) }
      return { ...s, type: 'dropset', drops }
    })
  }
  // Rest-pause trains as exactly two sets, not one per configured `sets` count: a warm-up at
  // the exercise's own configured reps, then a single rest-pause work set. Doing the full
  // activation+bursts protocol several times over isn't how rest-pause is actually trained, so
  // planning it replaces whatever buildSets built rather than stamping each of those rows.
  // The work row's own reps are the total — not "the total minus what the bursts carry" — and
  // the bursts are the full breakdown of that same total, down to the last one. See
  // extraVolumeOf/setTonnage: a rest-pause row's `clusters` are read-only display of how `r`
  // breaks down, not extra volume on top of it, precisely so this doesn't double-count.
  const restSec = Math.max(5, cfg.intensifier.restSec || 15)
  const totalReps = Math.max(1, Math.round(cfg.intensifier.totalReps) || 1)
  const w = (sets.find(s => !isWarmupRow(s)) || sets[0] || {}).w || 0
  const warmup = { w, r: Math.max(1, Math.round(cfg.reps) || 1), done: false, phase: 'warmup' }
  const work = { w, r: totalReps, done: false, type: 'restpause', clusters: splitBurstReps(totalReps).map(r => ({ r, restSec })) }
  return [warmup, work]
}
export function workoutVolume(w) {
  let v = 0
  const volumeUnit = weightUnit(w.unit, null)
  // Count each saved row once; side confirmations never multiply recorded reps or volume.
  // Drop-set drops add their weight x reps. Rest-pause reps already contain every
  // burst, so the row's total is counted once (see extraVolumeOf).
  // Warm-ups are excluded here as everywhere else. The config sheet promises it in so many
  // words ("left out of volume, records and progression") and every other consumer already
  // does it; this line was the one that did not, which only stopped being harmless when a
  // routine started planning warm-ups by default. The number is written into the saved
  // workout, so an inflated one would stay wrong forever.
  w.entries.forEach(e => {
    const entryUnit = weightUnit(e.unit, volumeUnit)
    e.sets.forEach(s => {
      if (!s.done || isWarmupRow(s)) return
      // Historical imports can retain entry/row stamps different from the session.
      // Project their tonnage into the declared session unit without rewriting loads.
      // With no declared session unit, retain the legacy raw-volume convention.
      if (!volumeUnit) { v += (s.w || 0) * (s.r || 0) + extraVolumeOf(s); return }
      const rowUnit = weightUnit(s.unit, entryUnit)
      const extra = dropsOf(s).reduce((sum,drop) => sum + (Number(drop?.w) || 0) * weightConversionFactor(weightUnit(drop?.unit, rowUnit), volumeUnit) * (Number(drop?.r) || 0), 0)
      v += (s.w || 0) * weightConversionFactor(rowUnit, volumeUnit) * (s.r || 0) + extra
    })
  })
  return v
}
export function setsDone(w) {
  let n = 0
  w.entries.forEach(e => e.sets.forEach(s => { if (s.done) n++ }))
  return n
}
export function setsDoneActive(A) {
  let n = 0
  if (A) A.entries.forEach(e => e.sets.forEach(s => { if (s.done) n++ }))
  return n
}
export const lastBW = S => (S.bodyweight.length ? S.bodyweight[S.bodyweight.length - 1] : null)

// Group consecutive items sharing a superset id (sg) into "units" of indices.
// items may be routine exercises ({sg}) or active-workout entries ({sg}).
export function supersetUnits(items) {
  const units = []
  items.forEach((e, i) => {
    const prev = items[i - 1]
    if (i > 0 && e.sg && prev && prev.sg && e.sg === prev.sg) units[units.length - 1].push(i)
    else units.push([i])
  })
  return units
}
export function unitOf(units, idx) { return units.find(u => u.includes(idx)) || [idx] }

export function streakWeeks(S) {
  if (!S.workouts.length) return 0
  const weeks = new Set(loggedWorkouts(S).filter(hasWorkoutActivity).map(w => weekKey(w.d)))
  let streak = 0
  const cur = new Date()
  for (let i = 0; i < 520; i++) {
    const wk = weekKey(isoOf(cur))
    if (weeks.has(wk)) streak++
    else if (i > 0) break
    cur.setDate(cur.getDate() - 7)
  }
  return streak
}

/**
 * Cascade a weight change forward: following sets of the same warm-up flag that are still
 * undone take the new value (null deletes the key). Done sets are never rewritten.
 */
const preservesInput = (row, field) => row.done || row.leftDone || row.rightDone || row.manualFields?.[field]
export function cascadeWeight(rows, from, value) {
  const warm = isWarmupRow(rows[from])
  const next = rows.map(row => ({ ...row }))
  for (let j = from + 1; j < next.length; j++) {
    if (isWarmupRow(next[j]) === warm && !preservesInput(next[j], 'w')) {
      if (value == null) delete next[j].w
      else next[j].w = value
    }
  }
  return next
}

// A contiguous Top block and its following Back-offs form one prescription group.
// Resolve against row order each time, so removing a row never leaves dangling links.
function topBackGroup(rows, from) {
  let start = from
  while (start > 0 && rows[start - 1].role === rows[from].role && !isWarmupRow(rows[start - 1])) start--
  if (rows[from].role === 'backoff') while (start > 0 && rows[start - 1].role === 'top' && !isWarmupRow(rows[start - 1])) start--
  let end = start
  while (end < rows.length && rows[end].role === 'top' && !isWarmupRow(rows[end])) end++
  while (end < rows.length && rows[end].role === 'backoff' && !isWarmupRow(rows[end])) end++
  return { start, end }
}

/** Keep a Top/Back-off session proportional without ever rewriting performed work. */
export function cascadeTopBackWeight(rows, from, value, cfg, step = 2.5) {
  const hasTopBackRoles = rows.some(r => r?.role === 'top') && rows.some(r => r?.role === 'backoff')
  if (cfg?.setScheme !== 'topback' && !hasTopBackRoles) return cascadeWeight(rows, from, value)
  const next = rows.map(row => ({ ...row }))
  const edited = next[from]
  if (!edited || isWarmupRow(edited)) return cascadeWeight(rows, from, value)
  if (edited.done || edited.leftDone || edited.rightDone) return next
  const group = topBackGroup(next, from)
  if (value == null) delete edited.w
  else edited.w = value
  if (edited.role === 'top') {
    const backoff = backoffWeightFor(value, cfg, step)
    next.forEach((row, index) => {
      if (index < group.start || index >= group.end || index === from || row.done || row.leftDone || row.rightDone || isWarmupRow(row)) return
      if (row.role === 'top') {
        if (row.manualFields?.w) return
        if (value == null) delete row.w; else row.w = value
      } else if (row.role === 'backoff') {
        // A manual Back-off load belongs to the previous Top weight. Explicitly changing
        // Top (up or down) restores automatic recalculation for every pending Back-off row.
        // Only release the load override; manual reps/effort stay independent.
        if (row.manualFields?.w) {
          row.manualFields = { ...row.manualFields }
          delete row.manualFields.w
          if (!Object.keys(row.manualFields).length) delete row.manualFields
        }
        if (backoff == null) delete row.w; else row.w = Math.round(backoff * 1000) / 1000
      }
    })
  } else if (edited.role === 'backoff') {
    for (let j = from + 1; j < group.end; j++) {
      const row = next[j]
      if (row.role !== 'backoff' || preservesInput(row, 'w') || isWarmupRow(row)) continue
      if (value == null) delete row.w; else row.w = value
    }
  }
  return next
}

/** Keep pending Back-off reps tied to the most recently edited Top set. */
export function cascadeTopBackReps(rows, from, value, cfg) {
  const next = rows.map(row => ({ ...row }))
  const edited = next[from]
  if (!edited || isWarmupRow(edited)) return next
  if (edited.done || edited.leftDone || edited.rightDone) return next
  const group = topBackGroup(next, from)
  edited.r = Math.max(0, Math.round(Number(value) || 0))
  if (cfg?.setScheme !== 'topback' || cfg.autoBackoffReps === false) return next
  if (edited.role === 'top') next.forEach((row, index) => { if (index >= group.start && index < group.end && index !== from && row.role === 'backoff' && !preservesInput(row, 'r')) row.r = backoffRepsFor(edited.r, cfg) })
  else if (edited.role === 'backoff') for (let i = from + 1; i < group.end; i++) if (next[i].role === 'backoff' && !preservesInput(next[i], 'r')) next[i].r = edited.r
  return next
}

/**
 * Insert a warm-up row at the end of the warm-up block, ramping toward the working weight.
 *
 * Each added row halves what is left between the last warm-up and the first work set, so the
 * first one lands at half the working weight, a second at three quarters, and so on — and a
 * row you edited by hand is what the next one ramps from. `step` is the exercise's own loading
 * step (progression.js's defaultIncrement, passed in by the caller so this module keeps no
 * dependency on progression — that one already imports from here): a warm-up you cannot
 * actually load onto the bar is noise.
 *
 * The reference is the first WORK row, never `rows[at - 1]` alone: for the first warm-up
 * `at` is 0, and reading `rows[-1]` used to fall through to the *last* row — the heaviest
 * work set — so "add warm-up set" handed you a full-weight set to correct by hand.
 */
/**
 * Recompute the warm-up block so it ramps toward the weight the work rows ACTUALLY carry.
 *
 * buildSets prepends the warm-ups before a prescription is applied, and applyPrescription
 * deliberately rewrites work rows only — so without this the ramp still aims at last
 * session's weight. On a deload that put the last warm-up above every work set, which is
 * the exact opposite of what a warm-up is for.
 *
 * A warm-up already logged keeps its weight and becomes what the next one ramps from: it
 * happened, and rewriting performed work is data loss. Entries with nothing to ramp toward
 * — cardio, bodyweight, an unloaded hold — are returned untouched.
 */
export function rerampWarmups(rows, step = 2.5, options = {}) {
  const refWork = rows.find(x => !isWarmupRow(x) && x.role === 'top') || rows.find(x => !isWarmupRow(x))
  return recalculatePendingWarmups(rows, { step, mode: refWork?.sec != null ? 'time' : 'reps', side: !!refWork?.side, ...options })
}

export function insertWarmupRow(rows, mode, target, step = 2.5) {
  const firstWork = rows.findIndex(x => !isWarmupRow(x))
  const at = firstWork === -1 ? rows.length : firstWork
  const work = firstWork === -1 ? null : rows[firstWork]
  if (mode === 'cardio') return rows.slice()
  const warm = warmupPrescription({ workWeight: work?.w ?? target.weight ?? 0, workReps: work?.r ?? target.reps ?? 1, workSec: work?.sec ?? target.sec ?? 0, count: at + 1, step, mode, side: isPerSide(target) }).at(-1)
  const next = rows.slice()
  next.splice(at, 0, warm)
  return recalculatePendingWarmups(next, { step, mode, side: isPerSide(target) })
}

/** Remove the row at `i`, never emptying the entry below one row. */
export function removeRowAt(rows, i) {
  if (rows.length <= 1) return rows.slice()
  const next = rows.slice()
  next.splice(i, 1)
  return next
}

/** Completed non-warm-up sets across a workout's entries. */
export function workSetsDone(w) {
  return (w?.entries || []).reduce(
    (n, e) => n + (e.sets || []).filter(s => s.done && !isWarmupRow(s)).length, 0,
  )
}

const METRIC_MODES = ['reps', 'time', 'cardio']
const completedRowsForMode = (entry, mode) => workRowsForMode(entry, mode).filter(s => s.done === true && !isWarmupRow(s))

export function metricRowsForEntry(entry, mode) {
  const requested = typeof mode === 'string' ? mode.trim().toLowerCase() : ''
  const resolved = METRIC_MODES.includes(requested) ? requested : metricModeForEntry(entry)
  return resolved ? completedRowsForMode(entry, resolved) : []
}

/** The authoritative metric for an entry; reps rows take precedence over timed/cardio rows. */

export function metricModeForEntry(entry, fallback = null) {
  for (const mode of METRIC_MODES) {
    if (completedRowsForMode(entry, mode).length) return mode
  }
  return modeForEntry(entry, fallback)
}

/** Best load from completed work rows, with a guarded reps-only legacy topW fallback. */

export function bestWeightForEntry(entry = {}) {
  const target = entry.target || entry
  const workRows = Array.isArray(entry.sets)
    ? entry.sets.filter(s => phaseForSet(s) === 'work')
    : []
  const repsRows = metricRowsForEntry(entry, 'reps')
  if (!repsRows.length) {
    return workRows.reduce((best, set) => {
      if (set?.done !== true || isWarmupRow(set)) return best
      const weight = Number(set.w)
      return Number.isFinite(weight) && weight > best ? weight : best
    }, 0)
  }

  let best = 0
  repsRows.forEach(set => {
    const weight = Number(set?.w)
    if (Number.isFinite(weight) && weight > best) best = weight
  })

  const parentMode = modeForSet({}, target)
  const hasNonRepsWorkRow = workRows.some(set => modeForSet(set, target) !== 'reps')
  const hasWarmupRow = Array.isArray(entry.sets) && entry.sets.some(isWarmupRow)
  const topWeight = Number(entry.topW)
  // topW predates phase-tagged warm-ups. It remains a fallback for legacy all-work records,
  // but cannot override resolved work rows once any warm-up marker exists.
  if (parentMode === 'reps' && !hasNonRepsWorkRow && !hasWarmupRow
    && Number.isFinite(topWeight) && topWeight > best) best = topWeight
  return best
}
