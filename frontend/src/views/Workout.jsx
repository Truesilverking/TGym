import { actualRepValidation } from '../lib/workout-input.js'
import { nextDailyRoutine } from '../lib/daily-plan.js'
import DailyPlan from '../components/DailyPlan.jsx'
import TrainingPauseCard from '../components/TrainingPauseCard.jsx'
import { isTrainingPaused } from '../lib/training-pause.js'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { exOr, isCardio } from '../lib/exercises.js'
import { ACTIVITY_TYPES } from '../lib/activities.js'
import { lastEntryFor, bestWeightFor, freestyleConfig, defaultConfig, setsDoneActive, supersetUnits, unitOf, setLabel, modeOf, isBw, isPerSide, sideReps, displayReps, storedReps, repStep, fmtSec, EFFORT, effortOf, stepEffort, cascadeWeight, cascadeTopBackWeight, cascadeTopBackReps, insertWarmupRow, removeRowAt, pairAdjacent, unpairSuperset, cleanupSg, pinnedNoteFor, exNoteFor, rerampWarmups } from '../lib/history.js'
import { fmtNum, fmtWeight, fmtDate, todayISO, exCount, DAYN } from '../lib/format.js'
import { playAppSound, vibrate } from '../lib/sound.js'
import { t, exerciseNameFor, dateLocale } from '../lib/i18n.js'
import { api } from '../lib/api.js'
import { setProgressHighWater, supersetFlowStep, restAfterSet, restOnRecheck } from '../lib/supersetFlow.js'
import Media from '../components/Media.jsx'
import HandsFreeConsole from '../components/HandsFreeConsole.jsx'
import LoadProgressionChoice from '../components/LoadProgressionChoice.jsx'
import { buildSessionExercise, resolveLoadProgression } from '../lib/session-prescription.js'
import { startFlow, exercisePicker, exConfigSheet, topWeightSheet, finishWorkout, workoutCompleteSheet, confirmSheet, sessionNoteSheet, plateCalculatorSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { Button, Check, NumberField } from '../components/ui.jsx'
import WeightField from '../components/WeightField.jsx'
import { defaultIncrement, loadingStepFor } from '../lib/progression.js'
import { glyphOf } from '../lib/glyphs.js'
import { setSideState, toggleSetSide, isWarmupRow, isDropSet, isRestPauseSet, dropsOf, clustersOf, addDrop, addCluster, removeDropAt, removeClusterAt, setDropAt, setClusterAt, nextDropWeight, nextBurstReps } from '../lib/workout-model.js'
import { restSeconds } from '../lib/rest-policy.js'
import { seedPlannedRir, clampReps, repBounds, rirAdvice, targetRirFor, targetRirRangeFor } from '../lib/training-plan.js'
import { pauseWorkoutClock, resumeWorkoutClock, workoutElapsedMs, lastWorkoutInteraction } from '../lib/workout-time.js'
import { effectiveWorkoutComplete } from '../lib/workout-lifecycle.js'
import { effortValue, rirRangeLabel } from '../lib/history.js'

/* ---------- start chooser (no active workout) ---------- */
function StartChooser() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const todayR = nextDailyRoutine(S, todayISO())
  const todayOvr = S.dayPlan[todayISO()] !== undefined
  const others = S.routines.filter(r => r !== todayR)
  if(isTrainingPaused(S,todayISO())) return <div className="narrow"><TrainingPauseCard /></div>
  return <div className="narrow">
    <div className="hdr"><div><h1>{t('Start workout')}</h1><div className="sub">{t(DAYN[new Date().getDay()])} — {todayR ? t('today is {0}', todayR.name) : t('rest day, but no one’s stopping you')}</div></div></div>
    {todayR && <div className="card" style={{ borderColor: 'color-mix(in srgb,var(--acc) 45%,transparent)', background: 'linear-gradient(160deg, color-mix(in srgb,var(--acc) 10%,var(--surface)), var(--surface))' }}>
      <h2 className="accent">{t("Today's plan")}{todayOvr ? ' · ' + t('rescheduled') : ''}</h2>
      <div className="row between" style={{ marginBottom: 16 }}>
        <div><div className="big">{todayR.name}</div><div className="muted small" style={{ marginTop: 4 }}>{exCount(todayR.ex.length)}</div></div>
        <span className="lrow-i" style={{ width: 44, height: 44, borderRadius: 12, fontSize: 24, background: 'color-mix(in srgb,var(--acc) 20%,var(--surface))' }}><Icon name={glyphOf(todayR.emoji)} /></span>
      </div>
      <Button variant="primary" icon="play" onClick={() => startFlow(todayR.id)}>{t('Start {0}', todayR.name)}</Button>
    </div>}
    <DailyPlan compact onStart={startFlow}/>
    {others.length > 0 && <><h4 className="sec">{t('Other routines')}</h4>
      <div className="list">{others.map(r => <div key={r.id} className="item" onClick={() => startFlow(r.id)}>
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
        <span className="tag acc">{t('Start')}</span></div>)}</div></>}
    <div style={{ height: 14 }} />
    <Button icon="shuffle" onClick={() => startFlow(null)}>{t('Freestyle workout (pick as you go)')}</Button>
    {!S.routines.length && <><div style={{ height: 10 }} /><Button variant="primary" onClick={() => nav('/plan')}>{t('Build a plan first')}</Button></>}
  </div>
}

/* ---------- elapsed clock (isolated so the workout tree doesn't re-render every second) ---------- */
function Elapsed({ workout }) {
  const [t, setT] = useState('0:00')
  useEffect(() => {
    const tick = () => { const s = Math.floor(workoutElapsedMs(workout) / 1000); setT(Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0')) }
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv)
  }, [workout.start, workout.timerPausedAt, workout.pausedDurationMs, workout.end, workout.lastUserInteractionAt, workout.lastMeaningfulTrainingActivityAt, workout.lastMeaningfulWorkoutActivityAt])
  return <span>{t}</span>
}

function SupersetRemoveChoices({ indices, workout, onSelect }) {
  const S = useStore(s => s.S)
  const active = S.active?.id === workout.id ? S.active : workout
  return <div>
    <h3>{t('Remove exercise')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Which exercise in this superset do you want to remove?')}</div>
    <div className="list">{indices.map(idx => {
      const entry = active.entries[idx]
      return entry && <div key={idx} className="item" onClick={() => onSelect(idx)}>
        <div className="grow"><div className="tt">{exerciseNameFor(exOr(entry.id), { entry, routineId: active.routineId })}</div></div>
        <Icon name="chevronRight" />
      </div>
    })}</div>
  </div>
}

/* ---------- one exercise block (reps: weight×reps · time: a held duration · cardio: duration+speed) ---------- */
// Equipment loaded with plates on a sleeve: the plate calculator applies.
const PLATE_LOADED = new Set(['barbell', 'olympic barbell', 'ez barbell', 'trap bar'])

function ExerciseBlock({ preview, entryIdx, compact, showLoadPrompt = true, onToggle, onField, onAddSet, onRemoveSet, onAddWarmup, onRemoveSetAt, onStartTimed, onPairPrev, onPairNext, onSubstitute, onSessionNote = null, hasSessionNote = false }) {
  const stored = useStore(s => s.S)
  const S = preview ? {...stored, active:preview} : stored
  const update = useStore(s => s.update)
  const working = useUI(s => s.work)
  const entry = S.active.entries[entryIdx]
  const rowRefs = useRef({})
  const currentSet = entry.sets.findIndex(row => !row.done)
  const previousSet = useRef(currentSet)
  useEffect(() => {
    if (currentSet !== previousSet.current && currentSet >= 0 && (S.active.cur || 0) === entryIdx) {
      const el = rowRefs.current[currentSet]
      const bounds = el?.getBoundingClientRect()
      if (bounds && (bounds.top < 80 || bounds.bottom > (document.getElementById('timer')?.getBoundingClientRect().top || window.innerHeight - 100))) {
        el.scrollIntoView?.({ block: 'nearest', behavior: S.reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
      }
    }
    previousSet.current = currentSet
  }, [currentSet])
  // Drops/bursts mutate the row in place — same card, not a new set with its own long rest.
  // A planned exercise (see the exercise's "Intensifier" config) arrives with these already
  // filled in by applyIntensifierPlan; these only add/edit/remove entries live from here on.
  const mutSet = (i, fn) => update(s => { const row = s.active?.entries[entryIdx]?.sets[i]; if (row && !row.done) s.active.entries[entryIdx].sets[i] = fn(row) }, true)
  const addDropRow = i => mutSet(i, row => {
    const drops = dropsOf(row)
    const base = drops.length ? drops[drops.length - 1].w : (row.w || 0)
    const pct = entry.target?.intensifier?.type === 'dropset' ? entry.target.intensifier.pct : undefined
    return addDrop(row, { w: nextDropWeight(base, pct), r: row.r })
  })
  // A rest-pause row's own reps are always the total across every burst (see
  // applyIntensifierPlan/history.js) — clusters are the breakdown of that total, not extra on
  // top of it — so adding, removing or editing one keeps `r` in step by the same delta.
  const addBurstRow = i => mutSet(i, row => {
    const clusters = clustersOf(row)
    const base = clusters.length ? clusters[clusters.length - 1].r : (row.r || 0)
    const restSec = entry.target?.intensifier?.type === 'restpause' ? entry.target.intensifier.restSec : (S.restPauseSec || 15)
    const added = nextBurstReps(base)
    return { ...addCluster(row, { r: added, restSec }), r: (row.r || 0) + added }
  })
  const removeDrop = (i, di) => mutSet(i, row => removeDropAt(row, di))
  const removeCluster = (i, ci) => mutSet(i, row => {
    const removed = clustersOf(row)[ci]?.r || 0
    return { ...removeClusterAt(row, ci), r: Math.max(0, (row.r || 0) - removed) }
  })
  const setDropField = (i, di, field, v) => mutSet(i, row => setDropAt(row, di, { [field]: v }))
  const setClusterField = (i, ci, v) => mutSet(i, row => {
    const delta = (Number(v) || 0) - (clustersOf(row)[ci]?.r || 0)
    return { ...setClusterAt(row, ci, { r: v }), r: Math.max(0, (row.r || 0) + delta) }
  })
  const ex = exOr(entry.id)
  const mode = modeOf({ ...(entry.target || {}), id: entry.id })
  const cardio = mode === 'cardio'
  const timed = mode === 'time'
  const last = lastEntryFor(S, entry.id)
  const standingNote = exNoteFor(S, entry.id)
  // Only worth surfacing while there is still work left: once the exercise is finished, a note
  // telling you what to do in it is behind you, and the block is already long.
  const pinnedNote = entry.sets.some(s => !s.done) ? pinnedNoteFor(S, entry.id) : null
  // The same number the "confirm your working weight" sheet calls your best, so the two
  // never disagree inside one session: heaviest logged set, or the working weight you kept.
  const best = cardio ? 0 : Math.max(bestWeightFor(S, entry.id), (S.exWeights[entry.id] || {}).w || 0)
  // What the progression policy decided for this session, and why (issue #17). Computed when
  // the session was built so the reason matches the numbers already in the rows.
  const plan = entry.plan
  // A bodyweight set has no weight to type, so the column is not there (issue #32) — one
  // stepper instead of two, which is the whole point of the flag. Adding a belt weight in the
  // config brings it back, now labelled as the addition it is.
  const cfg = { ...(entry.target || {}), id: entry.id }
  // Existing time-mode cardio rows store seconds (e.g. treadmill sec:1200).
  // Present those durations in minutes without changing their mode, timer or storage.
  // Ordinary holds keep their seconds editor; use identity/metadata, never display names.
  const timedInMinutes = timed && (isCardio(ex) || isCardio(entry.exercise) || ACTIVITY_TYPES.some(activity => activity.id === (cfg.activityType || entry.exercise?.activityType || ex.activityType)))
  const bw = !cardio && isBw(cfg)
  const added = bw && (entry.logAddedWeight || entry.sets.some(s => s.w > 0))
  const loadStep = cfg.inc > 0 ? cfg.inc : defaultIncrement(entry.id, S.unit)
  const loadCol = { f: 'w', step: loadStep, dec: true, hd: bw ? t('Added ({0})', S.unit) : t('Weight ({0})', S.unit) }
  // Legacy unilateral totals step in pairs; new per-side prescriptions retain their count.
  const repCol = { f: 'r', step: repStep(cfg), dec: false, hd: isPerSide(cfg) ? t('Actual reps per side') : t('Actual reps') }
  const col1 = cardio ? { f: 'min', step: 1, dec: true, hd: t('Duration (min)') }
    : timed ? { f: 'sec', step: timedInMinutes ? 60 : 5, dec: timedInMinutes, scale: timedInMinutes ? 60 : 1, hd: t(timedInMinutes ? 'Minutes' : 'Seconds') }
      : (bw && !added) ? repCol : loadCol
  const col2 = cardio ? { f: 'speed', step: 0.5, dec: true, hd: t('Speed (km/h)') }
    : timed ? ((bw && !added) ? null : loadCol)
      : (bw && !added) ? null : repCol
  // Effort (RIR or RPE, whichever the profile logs) only makes sense for weighted rep sets,
  // not cardio/timed holds, and is opt-in since it adds a third stepper to every row. `opt`
  // because an unlogged effort is not the same as 0 — RIR 0 says the set went to failure.
  const hasRirTarget = [null, 'top', 'backoff'].some(role => targetRirFor(cfg, role) != null)
  const preferredEffort = effortOf(S)
  const kind = hasRirTarget && (cfg.deload || !preferredEffort || preferredEffort === 'none') ? 'rir' : preferredEffort
  const eff = EFFORT[kind]
  const col3 = mode === 'reps' && eff ? { ...eff, eff: kind, dec: true, opt: true, hd: t(eff.hd) } : null
  const metricCols = [col1, col2, col3].filter(Boolean)
  // Keep the actual-reps block on its own centered row, after load/effort controls.
  const resultCols = mode === 'reps' ? [...metricCols.filter(col => col.f !== 'r'), repCol] : metricCols
  const supportPair = mode === 'reps' && metricCols.filter(col => col.f !== 'r').length === 2
  // The effort column walks its own scale — see stepEffort. Weight and reps step up from 0
  // with no ceiling, as they always did.
  const bump = (s, i, col, dir) => {
    if (col.eff) return onField(i, col.f, stepEffort(col.eff, s[col.f], dir))
    const value = Math.max(['min','sec'].includes(col.f) ? 1 : 0, Math.round(((s[col.f] || 0) + dir * col.step) * 100) / 100)
    const bounds = actualRepValidation(entry,s,i)
    onField(i, col.f, col.f === 'r' ? Math.max(bounds.min ?? 0,Math.min(bounds.max ?? Number.MAX_SAFE_INTEGER,value)) : value)
  }
  // Uses the shared stepper markup so a set row picks up the same control styling
  // as every other +/- field in the app.
  const displayValidation = (s, i) => Object.fromEntries(Object.entries(actualRepValidation(entry, s, i)).map(([key, value]) => [key, displayReps(value, cfg)]))
  const metricValue = (s, col) => col.f === 'r' ? displayReps(s.r, cfg) : col.scale === 60 && s[col.f] != null ? s[col.f] / 60 : s[col.f]
  // Store updates clone unchanged rows too (for example when a rest timer ends).
  // Keep an editor open across those copies, while invalidating real row/context changes.
  const loadContext = (s, i, drop = null) => JSON.stringify([S.active.id, entry.id, entryIdx, i, entry.sets.length, entry.target, s, drop, dropsOf(s).length])
  const cell = (s, i, col, cls) => (
    <div key={col.f} className={'set-metric ' + cls + (col.f === 'r' ? ' set-actual-reps' : '')}><label htmlFor={`workout-${entryIdx}-${i}-${col.f}`}>{col.hd}{col.eff === 'rir' && targetRirRangeFor(cfg,s.role) && <small>{rirRangeLabel(targetRirRangeFor(cfg,s.role))}</small>}</label>{col.f === 'w' ? <WeightField retainInvalid id={`workout-${entryIdx}-${i}-w`} data-nodrag value={s.w} unit={S.unit} min={0} step={col.step} label={col.hd} contextKey={loadContext(s,i)} onChange={v => onField(i,'w',v)}/> : <div className={'stp' + (col.eff === 'rir' && s[col.f] != null && s[col.f] !== '' && Number(s[col.f]) === 0 ? ' effort-failure' : '')}>
      <button type="button" aria-label={t('Decrease')} onClick={() => bump(s, i, col, -1)}><Icon name="minus" /></button>
      <span className="val"><NumberField retainInvalid key={`${entryIdx}-${i}-${col.f}`} id={`workout-${entryIdx}-${i}-${col.f}`} data-nodrag validation={col.f === 'r' ? displayValidation(s,i) : col.eff ? {max: col.max, step: col.step} : ['min','sec'].includes(col.f) ? {min: 1 / (col.scale || 1)} : {}} decimal={col.dec} nullable={col.opt} value={metricValue(s,col) ?? ''}
        displayValue={col.eff && s[col.f] != null && s[col.f] !== '' ? effortValue(col.eff, s[col.f]) : undefined} aria-label={col.hd}
        onChange={v => onField(i, col.f, col.f === 'r' ? storedReps(v, cfg) : col.scale === 60 ? Math.round(v * 60) : v)} /></span>
      <button type="button" aria-label={t('Increase')} onClick={() => bump(s, i, col, 1)}><Icon name="plus" /></button>
    </div>}</div>
  )

  // A smaller stepper for a drop's reps or a burst's reps — editing what the plan (or a
  // live "+ Drop"/"+ Burst" tap) already put on the row, not typing into a fresh field.
  const miniStepper = (value, step, dec, onChange, label) => (
    <div className="mini-metric"><label>{label}</label><div className="stp mini">
      <button aria-label={t('Decrease')} onClick={() => onChange(Math.max(0, Math.round(((value || 0) - step) * 100) / 100))}><Icon name="minus" /></button>
      <span className="val"><NumberField retainInvalid validation={{}} data-nodrag decimal={dec} value={value ?? ''} aria-label={label} onChange={onChange} /></span>
      <button aria-label={t('Increase')} onClick={() => onChange(Math.max(0, Math.round(((value || 0) + step) * 100) / 100))}><Icon name="plus" /></button>
    </div></div>
  )
  return <>
    <Media ex={ex} key={entry.id} compact={compact} minimizable />
    <div className="exercise-heading">
      <div className={'exercise-title' + (compact ? ' compact' : '')}>{exerciseNameFor(ex, { entry, routineId: S.active.routineId })}</div>
      {(onSessionNote || !compact) && <div className="exercise-heading-actions">
        {onSessionNote && <button type="button" className={'iconbtn workout-note-btn' + (hasSessionNote ? ' active' : '')} aria-label={hasSessionNote ? t('Edit session note') : t('Add session note')} title={hasSessionNote ? t('Edit session note') : t('Add session note')} onClick={onSessionNote}><Icon name="pencil" /></button>}
        {!compact && <button type="button" className="iconbtn workout-substitute-btn" aria-label={t('Substitute for this workout')} title={t('Substitute for this workout')} onClick={onSubstitute}><Icon name="shuffle" /></button>}
      </div>}
    </div>
    {!compact && (onPairPrev || onPairNext) && <div className="workout-pair-actions" data-tour="supersets">
      {onPairPrev && <Button size="xs" variant="tinted" aria-label={t('Make superset with previous')} title={t('Make superset with previous')} onClick={onPairPrev}><span aria-hidden="true">←</span> {t('Superset')}</Button>}
      {onPairNext && <Button size="xs" variant="tinted" aria-label={t('Make superset with next')} title={t('Make superset with next')} onClick={onPairNext}>{t('Superset')} <span aria-hidden="true">→</span></Button>}
    </div>}
    {(cardio || best > 0 || (!compact && PLATE_LOADED.has(ex.eq))) && <div className="row exercise-metadata">
      {cardio && <span className="tag acc"><Icon name="figureRun" />{t('Cardio')}</span>}
      {best > 0 && <span className="tag nocap">{t('Best:')} {fmtWeight(best)} {S.unit}</span>}
      {!compact && PLATE_LOADED.has(ex.eq) && <button className="iconbtn" aria-label={t('Plate calculator')} title={t('Plate calculator')} onClick={() => plateCalculatorSheet((entry.sets[currentSet] ?? entry.sets[entry.sets.length - 1])?.w)}><Icon name="plate" /></button>}
    </div>}
    {(cfg.note || standingNote || pinnedNote || entry.note) && <details className="workout-notes">
      <summary>{t('Exercise notes')}<Icon name="chevronDown" /></summary>
      <div className="workout-notes-content">
        {cfg.note && <div className="exnote">{cfg.note}</div>}
        {standingNote && <div className="exnote"><Icon name="info" /> {standingNote}</div>}
        {pinnedNote && <div className="exnote"><Icon name="flag" /> {t('From {0}:', fmtDate(pinnedNote.d, true))} {pinnedNote.note}</div>}
        {entry.note && <div className="exnote">{entry.note}</div>}
      </div>
    </details>}
    <div className="exercise-history-context">
      {last ? <div className="exercise-last-session"><div className="exercise-last-session-heading"><b>{t('Last time')}</b><span>{fmtDate(last.d)}</span></div><div className="exercise-last-session-sets">{last.sets.map((s, i) => <span key={i}>{setLabel(entry.id, s, last.target)}</span>)}</div></div>
        : <div className="small muted first-history"><Icon name="history" /> {t('Nothing logged yet — this session sets the baseline.')}</div>}
      {plan?.why && entry.loadProgression?.status !== 'pending' && !['off','first'].includes(plan.kind) && <div className={'progline' + (plan.kind === 'deload' ? ' warn' : '')}><Icon name={plan.kind === 'up' ? 'arrowUp' : plan.kind === 'deload' ? 'arrowDown' : 'lightbulb'} /><span>{t(...plan.why.map((value,index,args) => index > 0 && ['kg','lb'].includes(args[index+1]) ? fmtWeight(value) : value))}</span></div>}
      {!preview && showLoadPrompt && <LoadProgressionChoice progression={entry.loadProgression} unit={S.unit} topBack={cfg.setScheme === 'topback'} exerciseName={exerciseNameFor(ex, { entry, routineId: S.active.routineId })} disabled={!!working} onChoose={accept => update(s => {
        if (s.active?.id !== S.active.id || s.active.entries[entryIdx]?.id !== entry.id) return
        const current = s.active.entries[entryIdx]
        s.active.entries[entryIdx] = resolveLoadProgression(current, accept, loadingStepFor({ ...current.target, id: current.id }, s.unit))
      }, true)} />}
      {!cardio && !timed && (() => {
      const targetRir = targetRirRangeFor(cfg, null)
      return targetRir && cfg.setScheme !== 'topback' ? <div className="exercise-target-rir">
        {targetRir && cfg.setScheme !== 'topback' && <span className="tag nocap">{t('Target RIR')}: {rirRangeLabel(targetRir)}</span>}
      </div> : null
    })()}
    </div>
    {S.exerciseGoals?.[entry.id] && <div className="small row" style={{ color: 'var(--yellow)', gap: 5, marginBottom: 8 }}><Icon name="target" />{t('Goal')}: {S.exerciseGoals[entry.id].weight > 0 ? fmtWeight(S.exerciseGoals[entry.id].weight) + ' ' + S.unit : ''}{S.exerciseGoals[entry.id].weight > 0 && S.exerciseGoals[entry.id].reps > 0 ? ' × ' : ''}{S.exerciseGoals[entry.id].reps > 0 ? S.exerciseGoals[entry.id].reps + ' ' + t('reps') : ''}</div>}
    {bw && !added && <Button size="sm" variant="tinted" icon="plus" onClick={() => update(s => { s.active.entries[entryIdx].logAddedWeight = true })}>{t('Log added weight')}</Button>}
    <div className="card sets-card" style={{ marginTop: 10, marginBottom: 0 }}>
      {entry.sets.map((s, i) => {
        const warm = isWarmupRow(s)
        const warmBefore = i > 0 && isWarmupRow(entry.sets[i - 1])
        const isFirstWarmup = warm && !warmBefore
        // Numbering restarts per phase: with two warm-ups the first work set reads 1, not 3.
        const phaseNum = entry.sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
        const roleBefore = i > 0 ? entry.sets[i - 1].role : null
        const hasRepTarget = [cfg.reps, cfg.topRepsMax, cfg.backoffRepsMax].some(v => Number(v) > 0)
        const rawTarget = repBounds(cfg, s.role)
        const target = { min: displayReps(rawTarget.min, cfg), max: displayReps(rawTarget.max, cfg) }
        const amrap = s.amrap || cfg.amrap || /^amrap$/i.test(String(cfg.reps).trim()) || (entry.plan?.policy === 'greyskull' && i === entry.sets.findLastIndex(row => !isWarmupRow(row)))
        const targetText = amrap ? 'AMRAP' : hasRepTarget ? (target.min === target.max ? String(target.max) : `${target.min}–${target.max}`) : t('Free reps')
        return <div key={i} data-workout-set={`${entryIdx}-${i}`} ref={el => { rowRefs.current[i] = el }}>
          {isFirstWarmup && <div data-tour="set-types" className="set-phase">{t('Warm-up')}</div>}
          {!warm && (i === 0 || warmBefore) && !entry.sets.some(row => row.role === 'top' || row.role === 'backoff') && <div data-tour="set-types" className="set-phase">{t('Working sets')}</div>}
          {!warm && warmBefore && <div className="setsep" />}
          {!warm && s.role && s.role !== roleBefore && <div data-tour="set-types" className="set-phase">{s.role === 'top' ? t('Top set') : t('Back-off sets')}</div>}
          {s.done ? <div className="setrow set-console done set-summary">
            <div className="set-console-head">
              <span className="set-number">{t('Set')} {phaseNum}</span>
              <span className="set-state"><Icon name="checkCircle" /> {t('Completed')}</span>
              <button type="button" className="set-undo" aria-label={`${t('Undo Completed')} · ${t('Set')} ${phaseNum}`} onClick={() => onToggle(i)}>{t('Undo Completed')}</button>
            </div>
            <dl className="set-summary-values">
              {[col1, col2].filter(Boolean).map(col => <div key={col.f}><dt>{col.hd}</dt><dd>{col.f === 'w' ? fmtWeight(metricValue(s,col) ?? 0) : Number(metricValue(s,col) ?? 0).toLocaleString(dateLocale(), {maximumFractionDigits: 10})}</dd></div>)}
              {mode === 'reps' && ['rir','rpe'].filter(k => s[k] != null || (col3?.eff || 'rir') === k).map(k => <div key={k}><dt>{k.toUpperCase()}</dt><dd>{s[k] == null ? '—' : effortValue(k, s[k])}</dd></div>)}
              {timed && isPerSide(cfg) && ['left','right'].map(side => <div key={side}><dt>{t(side === 'left' ? 'Left' : 'Right')}</dt><dd>{fmtSec(s[`${side}Sec`] ?? s.sec)}</dd></div>)}
            </dl>
            {(dropsOf(s).length > 0 || clustersOf(s).length > 0) && <div className="set-summary-details">
              {dropsOf(s).map((d,di)=><span key={`d${di}`}>{t('Drop {0}',di+1)} · {fmtWeight(d.w)} {S.unit} × {displayReps(d.r, cfg)} {t('reps')}</span>)}
              {clustersOf(s).map((c,ci)=><span key={`c${ci}`}>{t('Burst {0}',ci+1)} · {displayReps(c.r, cfg)} {t('reps')} · {c.restSec}s</span>)}
            </div>}
          </div> : <div data-tour={i===Math.max(0,entry.sets.findIndex(row=>!isWarmupRow(row)))?'sets':undefined} className={'setrow set-console' + (currentSet === i ? ' current' : '') + (mode === 'reps' ? ' set-reps-console' + (supportPair ? ' set-support-pair' : '') : '')}>
            <div className="set-console-head">
              <span className="set-number">{t('Set')} {phaseNum}</span>
              <span className="set-state">{t(currentSet === i ? 'Current' : 'Pending')}</span>
              <div className="set-console-actions">
                {(timed || cardio) && <button className="setgo" aria-label={t(cardio ? 'Start cardio timer' : 'Start set')} disabled={s.done || !!working} onClick={() => onStartTimed(i)}><Icon name="play" /></button>}
                {warm && <button className="iconbtn" aria-label={t('Remove set')} disabled={entry.sets.length <= 1} onClick={() => onRemoveSetAt(i)}><Icon name="xmark" /></button>}
                {isPerSide(cfg) && !cardio ? <div className="set-sides" role="group" aria-label={t('Both sides')}>
                  {['left','right'].map(side=><button key={side} type="button" aria-pressed={setSideState(s)[side]} onClick={()=>onToggle(i,{side})}><span>{t(side === 'left' ? 'Left' : 'Right')}</span><Icon name={setSideState(s)[side] ? 'checkCircle' : 'minus'} /></button>)}
                </div> : <Check aria-label={`${t('Set')} ${phaseNum}`} checked={s.done} onChange={() => onToggle(i)} />}
              </div>
            </div>
            {mode === 'reps' && !warm && <div className="set-target"><span>{t('Target reps')}{isPerSide(cfg) ? ` ${t('/ side')}` : ''}</span><strong>{targetText}</strong></div>}
            {s.role === 'backoff' && !warm && <div className="small muted" style={{gridColumn:'1 / -1',padding:'0 12px 8px'}}>{t('Automatic targets')}: {[
              !s.manualFields?.w && t('Weight'),
              cfg.autoBackoffReps !== false && !s.manualFields?.r && t('reps'),
            ].filter(Boolean).join(' + ') || t('Manual')}</div>}
            {resultCols.map(col => cell(s, i, col, col.eff ? 'eff' : col === col1 ? 'w' : 'r'))}
          </div>}
          {/* Drop-sets and rest-pause bursts extend this same row — no long rest, no new set.
              A planned exercise arrives with these already filled in (applyIntensifierPlan);
              every value here is just as editable as the main row's own weight/reps. */}
          {!s.done && !warm && mode === 'reps' && <>
            {dropsOf(s).map((d, di) => (
              <div className="subrow" key={'d' + di}>
                <span className="subn">{t('Drop {0}', di + 1)}</span>
                <div className="mini-metric"><label htmlFor={`workout-${entryIdx}-${i}-drop-${di}-w`}>{loadCol.hd}</label><WeightField retainInvalid id={`workout-${entryIdx}-${i}-drop-${di}-w`} className="mini" data-nodrag value={d.w} unit={S.unit} min={0} step={loadStep} label={loadCol.hd} contextKey={loadContext(s,i,di)} onChange={v => setDropField(i,di,'w',v)}/></div>
                {miniStepper(displayReps(d.r, cfg), 1, false, v => setDropField(i, di, 'r', storedReps(v, cfg)), repCol.hd)}
                <button className="iconbtn" aria-label={t('Remove drop')} onClick={() => removeDrop(i, di)}><Icon name="xmark" /></button>
              </div>
            ))}
            {clustersOf(s).map((c, ci) => (
              <div className="subrow" key={'c' + ci}>
                <span className="subn">{t('Burst {0}', ci + 1)}</span>
                {miniStepper(displayReps(c.r, cfg), 1, false, v => setClusterField(i, ci, storedReps(v, cfg)), repCol.hd)}
                <span className="dim small">{c.restSec}s</span>
                <button className="iconbtn" aria-label={t('Remove burst')} onClick={() => removeCluster(i, ci)}><Icon name="xmark" /></button>
              </div>
            ))}
            <div className="setextra">
              {!isRestPauseSet(s) && <button className="chip add" onClick={() => addDropRow(i)}><Icon name="arrowDown" />{t('+ Drop')}</button>}
              {!isDropSet(s) && <button className="chip add" onClick={() => addBurstRow(i)}><Icon name="bolt" />{t('+ Burst')}</button>}
            </div>
          </>}
        </div>
      })}
      <div style={{ height: 8 }} />
      <div className="workout-set-actions">
        <Button size="sm" icon="flame" onClick={onAddWarmup}>{t('Add warm-up set')}</Button>
        <Button size="sm" aria-label={t('Add set')} onClick={onAddSet}>+ {t('Set')}</Button>
        <Button size="sm" aria-label={t('Remove set')} disabled={entry.sets.length <= 1} onClick={onRemoveSet}>− {t('Set')}</Button>
      </div>
      {(() => {
        const advice = rirAdvice(entry.sets, cfg)
        const hasTarget = targetRirFor(cfg, null) != null || (cfg.setScheme === 'topback' && (targetRirFor(cfg, 'top') != null || targetRirFor(cfg, 'backoff') != null))
        if (!hasTarget || advice.kind === 'missing') return null
        const copy = advice.kind === 'increase' ? t('RIR suggests increasing the load next time.') : advice.kind === 'reduce' ? t('RIR suggests reducing the load next time.') : t('RIR is on target — keep the load.')
        return <div className={'progline rir-suggestion' + (advice.kind === 'reduce' ? ' warn' : '')}><Icon name={advice.kind === 'increase' ? 'arrowUp' : advice.kind === 'reduce' ? 'arrowDown' : 'checkCircle'} /><span>{copy}</span></div>
      })()}
    </div>
  </>
}

/* ---------- active workout ---------- */
export function removeActiveExercise(idx) {
  // Clear the work callback before indexes can shift. This also protects a confirmation sheet
  // that was opened first and confirmed after a timed hold started.
  useUI.getState().stopWork()
  useStore.getState().update(s => {
    if (!s.active || !Array.isArray(s.active.entries)) return
    if (idx < 0 || idx >= s.active.entries.length) return
    s.active.entries.splice(idx, 1)
    cleanupSg(s.active.entries)
    if (idx < s.active.cur) s.active.cur--
    if (s.active.cur >= s.active.entries.length) s.active.cur = Math.max(0, s.active.entries.length - 1)
  }, true)
}

function ActiveWorkout() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const { startRest, stopRest, work } = useUI()
  const hasSheet = useUI(s => (s.sheets?.length || 0) > 0)
  const [handsFree, setHandsFree] = useState(false)
  const A = S.active
  const timedGeneration = useRef(0)
  const timedTarget = useRef(null)
  const entryCount = useRef(A.entries.length)
  // A restored paused workout needs the same finish decision as a newly checked final set.
  const restoredDecision = useRef(false)
  useEffect(() => {
    if (restoredDecision.current) return
    restoredDecision.current = true
    if (A.timerPausedAt != null && A.pauseReason !== 'manual' && A.pauseReason !== 'inactivity' && effectiveWorkoutComplete(A)) workoutCompleteSheet()
  }, [])
  const routine = S.routines.find(r => r.id === A.routineId) || {}
  const restFor = (idx, setIndex, phase = 'set') => restSeconds({ state: S, routine, target: A.entries[idx]?.target || {}, setIndex, warmup: isWarmupRow(A.entries[idx]?.sets?.[setIndex]), phase })
  const beginRest = sec => { if (sec > 0) startRest(sec); else stopRest() }
  const units = supersetUnits(A.entries)
  const cur = Math.min(A.cur, Math.max(0, A.entries.length - 1))
  const unit = A.entries.length ? unitOf(units, cur) : []
  const unitIdx = units.findIndex(u => u === unit)
  const isSuperset = unit.length > 1
  const activeEntry = A.entries[cur]
  const pendingPromptEntryIdx = unit.find(idx => A.entries[idx]?.loadProgression?.status === 'pending') ?? -1
  const hasPendingLoadPrompt = pendingPromptEntryIdx >= 0
  const activeMode = activeEntry ? modeOf({ ...(activeEntry.target || {}), id: activeEntry.id }) : null
  const activeSetIdx = activeEntry ? activeEntry.sets.findIndex(row => !row.done) : -1
  const canHandsFree = activeMode === 'reps' && activeSetIdx >= 0
  useEffect(() => {
    if (handsFree && (!canHandsFree || hasSheet)) setHandsFree(false)
  }, [handsFree, canHandsFree, hasSheet])
  // Superset flow: keep the active exercise in view - completing a set scrolls to the
  // next exercise in the group, then back up to the first exercise of the next round.
  const exRefs = useRef({})
  const progressHighWater = useRef(A.entries.map(e => e.sets.filter(s => s.done).length))
  // The marks are index-keyed, and removing an exercise shifts every index above it down
  // (removeActiveExercise splices). Re-baseline whenever the list length changes, otherwise a
  // shifted exercise inherits its predecessor's mark and its real progress reads as a re-check.
  useEffect(() => {
    if (entryCount.current !== A.entries.length) { timedGeneration.current++; useUI.getState().stopWork(); entryCount.current = A.entries.length }
    progressHighWater.current = A.entries.map(e => e.sets.filter(s => s.done).length)
  }, [A.entries.length])
  useEffect(() => {
    if (!isSuperset) return
    const el = exRefs.current[cur]
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: S.reduceMotion || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'nearest' })
  }, [cur, isSuperset, A.entries.length])

  const total = A.entries.reduce((n, e) => n + e.sets.length, 0)
  const done = setsDoneActive(A)

  const mutEntry = (idx, fn, userActivity = true) => update(s => { if(s.active?.entries[idx]) fn(s.active.entries[idx]) }, true, userActivity)
  // Clearing an optional field drops the key rather than storing null, so a set only carries
  // what was actually logged — in the session, in history and in a backup.
  const setField = (idx, i, field, v) => mutEntry(idx, e => {
    if (!e.sets[i] || e.sets[i].done || (v != null && (!Number.isFinite(v) || v < 0 || v > Number.MAX_SAFE_INTEGER))) return
    const warm = isWarmupRow(e.sets[i])
    const safe = field === 'r' && warm ? Math.max(0, Math.round(Number(v) || 0)) : v
    e.sets[i].manualFields = {...e.sets[i].manualFields, [field]: true}
    if (safe == null) delete e.sets[i][field]; else e.sets[i][field] = safe
    // Changing a weight cascades to the following sets of the same phase, so a
    // heavier bar carries through the set instead of retyping every row.
    if (field === 'w') {
      const hasTopBack = e.target?.setScheme === 'topback' || (e.sets.some(r => r?.role === 'top') && e.sets.some(r => r?.role === 'backoff'))
      e.sets = hasTopBack
        ? cascadeTopBackWeight(e.sets, i, safe, e.target, loadingStepFor({ ...e.target, id: e.id }, S.unit))
        : cascadeWeight(e.sets, i, safe)
    }
    if (field === 'r' && e.target?.setScheme === 'topback' && !warm) e.sets = cascadeTopBackReps(e.sets, i, safe, e.target)
    const topWork = e.sets.findIndex(row => !isWarmupRow(row) && row.role === 'top')
    const warmupRefIdx = topWork >= 0 ? topWork : e.sets.findIndex(row => !isWarmupRow(row))
    if (i === warmupRefIdx && (field === 'w' || field === 'r' || field === 'sec')) e.sets = rerampWarmups(e.sets, loadingStepFor({ ...e.target, id: e.id }, S.unit))
  })
  const modeAt = idx => modeOf({ ...(A.entries[idx].target || {}), id: A.entries[idx].id })
  const addSet = idx => mutEntry(idx, e => {
    const l = e.sets[e.sets.length - 1]
    const m = modeOf({ ...(e.target || {}), id: e.id })
    if (m === 'cardio') e.sets.push({ min: l ? l.min : (e.target.min || 20), speed: l ? l.speed : (e.target.speed || 8), done: false })
    else if (m === 'time') e.sets.push({ sec: l ? l.sec : (e.target.sec || 45), w: l ? (l.w || 0) : (e.target.weight || 0), done: false })
    else e.sets.push(seedPlannedRir({ w: l ? l.w : 0, r: l ? l.r : e.target.reps, role: l?.role, done: false }, e.target || {}))
  })
  const removeSet = idx => { timedGeneration.current++; useUI.getState().stopWork(); mutEntry(idx, e => { if (e.sets.length > 1) e.sets.pop() }) }
  const addWarmup = idx => { timedGeneration.current++; useUI.getState().stopWork(); mutEntry(idx, e => {
    const m = modeOf({ ...(e.target || {}), id: e.id })
    e.sets = insertWarmupRow(e.sets, m, e.target || {}, loadingStepFor({ ...e.target, id: e.id }, S.unit))
  }) }
  const removeSetAt = (idx, i) => { timedGeneration.current++; useUI.getState().stopWork(); mutEntry(idx, e => { e.sets = removeRowAt(e.sets, i) }) }
  const pairAt = (first, second) => update(s => {
    s.active.entries = pairAdjacent(s.active.entries, first, second)
  })
  const unpairAt = idx => update(s => {
    s.active.entries = unpairSuperset(s.active.entries, idx)
  })
  const onPairPrev = !isSuperset && cur > 0 ? () => pairAt(cur - 1, cur) : null
  const onPairNext = !isSuperset && cur < A.entries.length - 1 ? () => pairAt(cur, cur + 1) : null

  // Remove a whole exercise from the session. The confirmation always asks first; in a
  // superset it asks WHICH exercise of the group to remove.
  const removeExercise = removeActiveExercise
  const confirmRemoveExercise = idx => {
    const e = A.entries[idx]
    if (!e) return
    const hasDone = (e.sets || []).some(s => s.done)
    confirmSheet({
      title: t('Remove {0}?', exerciseNameFor(exOr(e.id), { entry: e, routineId: A.routineId })),
      message: hasDone
        ? t('The sets you logged for this exercise in this session will be lost.')
        : t('This removes the exercise from your current session.'),
      confirmText: t('Remove'), danger: true, onConfirm: () => removeExercise(idx)
    })
  }
  const removeExerciseSheet = () => {
    if (unit.length > 1) {
      useUI.getState().openSheet(close => (
        <SupersetRemoveChoices indices={unit} workout={A} onSelect={idx => { close(); confirmRemoveExercise(idx) }} />
      ))
    } else confirmRemoveExercise(cur)
  }

  // A timed set is held, not typed. The work timer records what was actually held — an early
  // finish logs 0:38 of a 0:45 target rather than crediting the full prescription — and then
  // checks the set off through the normal path, so rest, supersets and the finish prompt all
  // behave exactly as they do for a reps set.
  const startTimed = (idx, i) => {
    const invalid = document.querySelector(`[data-workout-set="${idx}-${i}"] [aria-invalid="true"]`)
    if (invalid) { invalid.focus(); useUI.getState().toast(t('Enter a valid number')); return }
    const generation = ++timedGeneration.current
    timedTarget.current = {idx,i}
    const e = A.entries[idx]
    const cardio = modeAt(idx) === 'cardio'
    const seconds = cardio ? Math.max(60, Math.round((e.sets[i].min || 20) * 60)) : (e.sets[i].sec || 45)
    const getName = () => exerciseNameFor(exOr(e.id), { entry: useStore.getState().S.active?.entries?.[idx] || e, routineId: A.routineId })
    const name = getName()
    if (!cardio && isPerSide(e.target)) {
      useUI.getState().startWork(seconds, `${name} · ${t('Left side')}`, (leftSec, {timedOut=false}={}) => {
        if(generation !== timedGeneration.current || useStore.getState().S.active?.id !== A.id) return
        mutEntry(idx, en => { en.sets[i].leftSec = leftSec; en.sets[i].leftDone=true; en.sets[i].side = true }, !timedOut)
        useUI.getState().toast(t('Switch sides'))
        setTimeout(() => {
          const live = useStore.getState().S.active?.entries?.[idx]?.sets?.[i]
          if (generation !== timedGeneration.current || useStore.getState().S.active?.id !== A.id || !live || live.done) return
          useUI.getState().startWork(seconds, `${name} · ${t('Right side')}`, (rightSec, { timedOut = false, completedAt } = {}) => {
            if(generation !== timedGeneration.current || useStore.getState().S.active?.id !== A.id) return
            mutEntry(idx, en => { en.sets[i].rightSec = rightSec; en.sets[i].side = true }, !timedOut)
            if (!useStore.getState().S.active.entries[idx].sets[i].done) toggle(idx, i, { playSound: !timedOut, userActivity: !timedOut, completedAt })
          }, false, () => `${getName()} · ${t('Right side')}`)
        }, 700)
      }, true, () => `${getName()} · ${t('Left side')}`)
      return
    }
    useUI.getState().startWork(seconds, name, (elapsed, { timedOut = false, completedAt } = {}) => {
      if(generation !== timedGeneration.current || useStore.getState().S.active?.id !== A.id) return
      mutEntry(idx, en => { if (cardio) en.sets[i].min = Math.round(elapsed / 6) / 10; else en.sets[i].sec = elapsed }, !timedOut)
      if (!useStore.getState().S.active.entries[idx].sets[i].done) toggle(idx, i, { playSound: !timedOut, userActivity: !timedOut, completedAt })
    }, true, getName)
  }

  const substituteExercise = idx => {
    const originalEntry = A.entries[idx]
    const original = exOr(originalEntry.id)
    const choose = () => exercisePicker(ex => exConfigSheet(ex, null, cfg => {
      timedGeneration.current++; useUI.getState().stopWork()
      update(s => {
        if (s.active?.id !== A.id || !s.active.entries[idx]) return
        const old = s.active.entries[idx]
        s.active.entries[idx] = { ...buildSessionExercise(s, { ...cfg, id: ex.id }), sg: old.sg, substitutedFor: old.substitutedFor || old.id }
      }, true)
      useUI.getState().toast(t('Substituted only for this workout'))
    }, null, null), {
      title: 'Choose a substitute',
      subtitle: 'Suggestions use the same body area and a similar muscle or equipment.',
      filter: ex => ex.id !== original.id && ex.bp === original.bp && (ex.tg === original.tg || ex.eq === original.eq)
    })
    if (originalEntry.sets.some(s => s.done)) confirmSheet({
      title: t('Replace completed sets?'), message: t('Completed sets for this exercise will be removed from the current workout.'), confirmText: t('Continue'), danger: true, onConfirm: choose
    })
    else choose()
  }

  const toggle = (idx, i, { playSound = true, side, userActivity = true, completedAt } = {}) => {
    const wasDone = !!useStore.getState().S.active?.entries[idx]?.sets[i]?.done
    const invalid = document.querySelector(`[data-workout-set="${idx}-${i}"] [aria-invalid="true"]`)
    if (!wasDone && invalid) { invalid.focus(); useUI.getState().toast(t('Enter a valid number')); return }
    const m = modeAt(idx)
    const cardioEntry = m === 'cardio'
    let askTop = false, exJustDone = false, workoutDone = false, checked = false
    mutEntry(idx, e => {
      if(side) e.sets[i] = toggleSetSide(e.sets[i],side)
      else {
        e.sets[i].done = !e.sets[i].done
        if(isPerSide(e.target)) e.sets[i].leftDone = e.sets[i].rightDone = e.sets[i].done
      }
      if (side && wasDone === e.sets[i].done) return
      checked = e.sets[i].done
      if (e.sets[i].done) {
        e.sets[i].doneAt = completedAt ?? Date.now()
        if (playSound) void playAppSound(S, 'set')
        workoutDone = effectiveWorkoutComplete({...A,entries:A.entries.map((entry,ui)=>ui===idx?e:entry)})
        // Only loaded reps training has a "working weight" worth confirming — a bodyweight
        // plank has nothing to put in that slider, and neither does a set of push-ups
        // (issue #32: the fewest taps that still record what happened).
        const loaded = m === 'reps' && !(isBw({ ...(e.target || {}), id: e.id }) && !e.sets.some(x => x.w > 0))
        if (e.sets.every(x => x.done)) { exJustDone = true; if (loaded && !e.asked) { e.asked = true; askTop = true } }
      } else delete e.sets[i].doneAt
    }, userActivity)
    if (checked && timedTarget.current?.idx === idx && timedTarget.current?.i === i) {
      timedGeneration.current++
      timedTarget.current = null
      useUI.getState().stopWork()
    }
    if(side && wasDone === !!useStore.getState().S.active?.entries[idx]?.sets[i]?.done) return
    update(s => {
      if (!s.active) return
      if (workoutDone && checked) s.active = pauseWorkoutClock(s.active)
    }, true)
    // reps: topWeight first (it chains into the finish/continue prompt on the last unit).
    // cardio/timed or already-confirmed: go straight to the prompt.
    if (askTop) topWeightSheet(idx)
    else if (workoutDone) workoutCompleteSheet()
    else if (exJustDone && cardioEntry) useUI.getState().toast(t('Cardio logged'))
    else if (exJustDone && m === 'time') useUI.getState().toast(t('Hold logged'))

    // Only progress beyond this exercise's high-water mark may navigate or change rest. This
    // prevents an uncheck/re-check of finished work from replaying the flow side effects.
    const fresh = useStore.getState().S.active
    if (fresh && checked && fresh.entries[idx]) {
      const progress = setProgressHighWater(fresh.entries[idx], progressHighWater.current[idx] || 0)
      progressHighWater.current[idx] = progress.highWater

      const freshUnits = supersetUnits(fresh.entries)
      const freshUnit = freshUnits.find(u => u.includes(idx))
      const freshUnitIdx = freshUnits.indexOf(freshUnit)
      const freshLastUnit = freshUnitIdx >= freshUnits.length - 1
      const freshUnitDone = freshUnit?.every(ui => fresh.entries[ui].sets.every(x => x.done))

      // A re-check of finished work must not navigate or reopen a sheet, but it may still owe
      // you a rest — see restOnRecheck, and the other half of issue #3.
      if (!progress.isNew) {
        if (restOnRecheck({ timerRunning: !!useUI.getState().timer, unitDone: freshUnitDone, lastUnit: freshLastUnit })) beginRest(restFor(idx, i, freshUnitDone ? 'betweenExercises' : 'set'))
        return
      }

      // Singleton units are ordinary exercises: they rest between sets and after the closing
      // one, and never enter superset navigation. stopRest() first so the rest that belongs
      // after this set replaces the one that was running, rather than stacking on it.
      if (freshUnitDone) stopRest()
      if (!freshUnit || freshUnit.length <= 1) {
        if (restAfterSet({ unitDone: freshUnitDone, lastUnit: freshLastUnit })) beginRest(restFor(idx, i, freshUnitDone ? 'betweenExercises' : 'set'))
        return
      }

      const step = supersetFlowStep(fresh.entries, freshUnit, idx)
      if (!step) return
      if (step.unitDone) {
        if (!freshLastUnit) {
          const nextUnit = freshUnits[freshUnitIdx + 1]
          // The top-weight sheet's explicit "Just close" path owns the choice not to advance.
          if (!askTop && nextUnit?.length) update(s => { if (s.active) s.active.cur = nextUnit[0] }, true, userActivity)
          beginRest(restFor(idx, i, 'supersetRound'))
        }
      } else {
        if (step.nextIdx != null) update(s => { if (s.active) s.active.cur = step.nextIdx }, true, userActivity)
        if (step.roundDone) beginRest(restFor(idx, i, 'supersetRound'))
        else beginRest(restFor(idx, i, 'supersetMove'))
      }
    }
  }

  // Live-presence heartbeat so the admin dashboard can show who's training now. Signed-in only —
  // guests have no server session. Reads fresh state each tick so progress stays current.
  useEffect(() => {
    if (!useStore.getState().user) return
    let stopped = false
    const ping = active => {
      const A2 = useStore.getState().S.active
      if (!A2) return
      const u = supersetUnits(A2.entries)
      const c = Math.min(A2.cur, Math.max(0, A2.entries.length - 1))
      const ui = u.findIndex(x => x.includes(c))
      const tot = A2.entries.reduce((n, e) => n + e.sets.length, 0)
      api('/api/activity', { method: 'POST', body: JSON.stringify({
        active, name: A2.name, exIdx: ui + 1, exTotal: u.length,
        setsDone: setsDoneActive(A2), setsTotal: tot, startedAt: A2.start,
        pausedDurationMs: A2.pausedDurationMs || 0, timerPausedAt: A2.timerPausedAt ?? null,
        lastUserInteractionAt: lastWorkoutInteraction(A2)
      }) }).catch(() => {})
    }
    ping(true)
    const iv = setInterval(() => { if (!stopped) ping(true) }, 20000)
    return () => {
      stopped = true; clearInterval(iv)
      // best-effort "left" signal: sendBeacon survives a tab close, fetch covers in-app nav
      try { navigator.sendBeacon?.('/api/activity', new Blob([JSON.stringify({ active: false })], { type: 'application/json' })) } catch { /* */ }
      api('/api/activity', { method: 'POST', body: JSON.stringify({ active: false }) }).catch(() => {})
    }
  }, [])

  return <div className="narrow">
    <header className="workout-topbar">
      <button type="button" className="iconbtn workout-back-btn" aria-label={t('Back')} title={t('Back')} onClick={() => nav('/home')}>
        <Icon name="chevronLeft" size={24} />
      </button>
      <div className="workout-clock-control">
        <span className="workout-elapsed"><Elapsed workout={A} /></span>
        <button type="button" className="iconbtn" disabled={!!work} aria-label={t(A.timerPausedAt == null ? 'Pause workout timer' : 'Resume workout timer')} title={t(A.timerPausedAt == null ? 'Pause workout timer' : 'Resume workout timer')} aria-pressed={A.timerPausedAt != null} onClick={() => { if(A.timerPausedAt == null)stopRest(); update(s => { if(s.active)s.active = s.active.timerPausedAt == null ? {...pauseWorkoutClock(s.active),pauseReason:'manual'} : resumeWorkoutClock(s.active) }) }}><Icon name={A.timerPausedAt == null ? 'pause' : 'play'} /></button>
        {canHandsFree && <button type="button" className="iconbtn" aria-label={t('Hands-free mode')} title={t('Hands-free mode')} onClick={() => setHandsFree(true)}><Icon name="headphones" /></button>}
      </div>
      <div className="workout-session-actions">
        <button type="button" className="iconbtn workout-discard-btn" aria-label={t('Discard')} title={t('Discard')} onClick={() => confirmSheet({ title: t('Discard workout?'), message: t('The sets you logged in this session will be lost.'), confirmText: t('Discard'), danger: true, onConfirm: () => { if (useStore.getState().S.active?.id !== A.id) return; update(s => { s.active = null }); timedGeneration.current++; useUI.getState().stopWork(); stopRest(); nav('/home') } })}><Icon name="xmark" /></button>
        <button type="button" className="iconbtn workout-finish-btn" aria-label={t('Finish')} title={t('Finish')} onClick={finishWorkout}><Icon name="check" /></button>
      </div>
    </header>
    {A.dailyPlanTotal>1 && A.dailyPlanIndex>=0 && <div className="workout-day-position">{t('Workout {0} of {1}',A.dailyPlanIndex+1,A.dailyPlanTotal)}</div>}
    <div className="wprog"><i style={{ width: (total ? done / total * 100 : 0) + '%' }} /></div>

    {A.entries.length ? <>
      <button type="button" className="workout-exercise-jump" disabled={hasPendingLoadPrompt} onClick={() => useUI.getState().openSheet(close => <>
        <h3>{t('Workout exercises')}</h3>
        <div className="list">
          {units.map((u, uIdx) => {
            const unitEntries = u.map(idx => A.entries[idx]).filter(Boolean)
            const label = unitEntries.map(e => exerciseNameFor(exOr(e.id), { entry: e, routineId: A.routineId })).join(' + ')
            const unitDoneSets = unitEntries.reduce((n, e) => n + e.sets.filter(s => s.done).length, 0)
            const unitTotalSets = unitEntries.reduce((n, e) => n + e.sets.length, 0)
            const unitAllDone = unitEntries.length > 0 && unitEntries.every(e => {
              const workRows = e.sets.filter(s => !isWarmupRow(s))
              return (workRows.length ? workRows : e.sets).every(s => s.done)
            })
            return <button key={u[0]} type="button" className={'item' + (uIdx === unitIdx ? ' workout-jump-current' : '')}
              onClick={() => { update(s => { if (s.active) s.active.cur = u[0] }); close() }}>
              <span className="lrow-i">{uIdx + 1}</span>
              <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
                <div className="tt capitalize">{label}</div>
                <div className="ss">{t('{0} sets', unitDoneSets + '/' + unitTotalSets)}</div>
              </div>
              {unitAllDone ? <Icon name="checkCircle" style={{ color: 'var(--acc)', flex: 'none' }} />
                : uIdx === unitIdx ? <span className="tag acc">{t('Current')}</span> : null}
            </button>
          })}
        </div>
      </>)}>
        <span>{isSuperset ? t('Superset {0} / {1}', unitIdx + 1, units.length) : t('Exercise {0} / {1}', unitIdx + 1, units.length)}</span>
        <Icon name="chevronDown" />
      </button>
      {isSuperset ? (
        <div className="ss-card">
          <div className="ss-hd" style={{ justifyContent: 'space-between' }}>
            <span className="row" style={{ gap: 5 }}><Icon name="link" />{t('Superset · do these back-to-back, rest when done')}</span>
            <Button size="xs" variant="ghost" icon="link" title={t('Unpair')} onClick={() => unpairAt(cur)}>{t('Unpair')}</Button>
          </div>
          {unit.map((idx, k) => <div key={idx} ref={el => { exRefs.current[idx] = el }} className="ss-ex" data-exidx={idx}>
            {k > 0 && <div className="ss-amp">+</div>}
            <ExerciseBlock entryIdx={idx} compact showLoadPrompt={idx === pendingPromptEntryIdx}
              onSessionNote={k === 0 ? sessionNoteSheet : null} hasSessionNote={!!A.note}
              onToggle={(i, options) => toggle(idx, i, options)} onField={(i, f, v) => setField(idx, i, f, v)} onAddSet={() => addSet(idx)} onRemoveSet={() => removeSet(idx)} onAddWarmup={() => addWarmup(idx)} onRemoveSetAt={i => removeSetAt(idx, i)} onStartTimed={i => startTimed(idx, i)} />
          </div>)}
        </div>
      ) : (
        <ExerciseBlock entryIdx={cur} onSessionNote={sessionNoteSheet} hasSessionNote={!!A.note} onToggle={(i, options) => toggle(cur, i, options)} onField={(i, f, v) => setField(cur, i, f, v)} onAddSet={() => addSet(cur)} onRemoveSet={() => removeSet(cur)} onAddWarmup={() => addWarmup(cur)} onRemoveSetAt={i => removeSetAt(cur, i)} onStartTimed={i => startTimed(cur, i)} onPairPrev={onPairPrev} onPairNext={onPairNext} onSubstitute={() => substituteExercise(cur)} />
      )}
    </> : <div className="empty"><div className="ico"><Icon name="shuffle" /></div>{t('Freestyle workout — add your first exercise.')}</div>}

    <div style={{ height: 12 }} />
    <div className="row">
      <Button icon="chevronLeft" disabled={hasPendingLoadPrompt || unitIdx <= 0} onClick={() => update(s => { s.active.cur = units[unitIdx - 1][0] })}>{t('Prev')}</Button>
      <Button trailingIcon="chevronRight" disabled={hasPendingLoadPrompt || unitIdx < 0 || unitIdx >= units.length - 1} onClick={() => update(s => { s.active.cur = units[unitIdx + 1][0] })}>{t('Next')}</Button>
    </div>
    <div style={{ height: 10 }} />
    <div className={'workout-footer-actions' + (A.entries.length > 0 ? ' split' : '')}>
      <Button size="sm" onClick={() => exercisePicker(ex => {
        const routine = S.routines.find(r => r.id === A.routineId)
        const freestyle = !A.routineId
        // Freestyle has no routine prescription to apply: show the last target in the config
        // sheet and carry its completed rows forward. A planned session keeps its existing path.
        const seed = freestyle ? freestyleConfig(S, { id: ex.id, ...defaultConfig(ex.id) }) : null
        exConfigSheet(ex, null, cfg => update(s => {
          const full = { ...cfg, id: ex.id }
          s.active.entries.push(buildSessionExercise(s, full, s.routines.find(r => r.id === s.active.routineId), { freestyle }))
          s.active.cur = s.active.entries.length - 1
        }), null, routine, seed)
      })} icon="plus">{t('Add exercise')}</Button>
      {A.entries.length > 0 && (
        <Button size="sm" icon="minus" className="workout-remove-ex-btn" style={{ color: 'var(--red)' }} disabled={!!work} onClick={removeExerciseSheet}>{t('Remove exercise')}</Button>
      )}
    </div>
    {A.entries.length === 0 && <div style={{ display: 'flex', justifyContent: 'center', marginTop: 10 }}>
      <Button size="sm" icon="pencil" variant={A.note ? 'tinted' : undefined} onClick={sessionNoteSheet}>
        {A.note ? t('Edit session note') : t('Add session note')}
      </Button>
    </div>}
    {(() => {
      const workEntries = A.entries.filter(e => e.sets.some(s => !isWarmupRow(s)))
      const exDone = workEntries.filter(e => e.sets.filter(s => !isWarmupRow(s)).every(s => s.done)).length
      const allDone = effectiveWorkoutComplete(A)
      return <div className="workout-finish-early">
        <button className={allDone ? 'btn primary' : 'btn ghost dim'} onClick={finishWorkout}>
          {allDone ? t('Finish workout') : t('Finish workout early · {0} exercises', exDone + '/' + workEntries.length)}
        </button>
      </div>
    })()}
    {handsFree && canHandsFree && <HandsFreeConsole
      exerciseName={exerciseNameFor(exOr(activeEntry.id), { entry: activeEntry, routineId: A.routineId })}
      setIndex={activeSetIdx}
      totalSets={activeEntry.sets.length}
      weight={activeEntry.sets[activeSetIdx]?.w || 0}
      reps={displayReps(activeEntry.sets[activeSetIdx]?.r, activeEntry.target) || 0}
      unit={S.unit}
      onAdjustWeight={delta => {
        const curW = activeEntry.sets[activeSetIdx]?.w || 0
        setField(cur, activeSetIdx, 'w', Math.max(0, Math.round((curW + delta) * 100) / 100))
      }}
      onAdjustReps={delta => {
        const s = activeEntry.sets[activeSetIdx]
        if (!s) return
        const cfg = { ...(activeEntry.target || {}), id: activeEntry.id }
        const step = repStep(cfg)
        const bounds = actualRepValidation(activeEntry, s, activeSetIdx)
        const next = Math.max(bounds.min ?? 0, Math.min(bounds.max ?? Number.MAX_SAFE_INTEGER, Math.round((s.r || 0) + delta * step)))
        setField(cur, activeSetIdx, 'r', next)
      }}
      onCompleteSet={() => toggle(cur, activeSetIdx)}
      onClose={() => setHandsFree(false)}
    />}
  </div>
}

const tourWorkout = {cur:0, entries:[{id:'0025',target:{bodyweight:false,reps:10,targetRirMin:2,targetRirMax:2,note:'',setScheme:'topback'},sets:[{w:10,r:10,warmup:true},{w:30,r:8,role:'top'},{w:20,r:10,role:'backoff'}]}]}
function WorkoutTourPreview() {
  const noop=()=>{}
  return <div className="narrow workout-tour-preview"><p className="tag acc">{t('Practice preview - nothing is saved')}</p><ExerciseBlock preview={tourWorkout} entryIdx={0} onToggle={noop} onField={noop} onAddSet={noop} onRemoveSet={noop} onAddWarmup={noop} onPairPrev={noop} onPairNext={noop}/></div>
}
export default function Workout() {
  const nav = useNavigate()
  // A replay request or first tour can arrive before AppTour's effects mount.
  // Keep the real session's effects out of that initial render as well.
  const preview = useUI(s=>!!s.appTourWorkoutPreview || !!s.appTourRequest)
  const firstTour=useStore(s=>s.S.hasCompletedOnboarding && !s.S.hasCompletedAppTour)
  const active = useStore(s => s.S.active)
  if(preview||firstTour)return <WorkoutTourPreview />
  return <>
    {!active && <div className="narrow"><button type="button" className="iconbtn workout-back-btn" aria-label={t('Back')} title={t('Back')} onClick={() => nav('/home')}><Icon name="chevronLeft" size={24} /></button></div>}
    {active ? <ActiveWorkout /> : <StartChooser />}
  </>
}
