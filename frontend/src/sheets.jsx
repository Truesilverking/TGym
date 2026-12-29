import { clearWorkoutNotification } from './lib/workout-notification.js'
import DailyPlan, { ScheduleEditor } from './components/DailyPlan.jsx'
import { dailyPlan, nextDailyRoutine, routineIds, loggedWorkouts } from './lib/daily-plan.js'
import { ActivityMetrics, openActivityEditor } from './components/Activities.jsx'
import { statisticsState } from './lib/training-history.js'
import { fmtScheduledDate } from './lib/format.js'
import TrainingPauseCard from './components/TrainingPauseCard.jsx'
import ReturnToTrainingModal from './components/ReturnToTrainingModal.jsx'
import { returnToTrainingStatus } from './lib/return-to-training.js'
import { isTrainingPaused } from './lib/training-pause.js'
import MetricFields from './components/MetricFields.jsx'
import { upsertBodyRecord, parseMetrics, validMeasurementDate, recordHeight } from './lib/body-records.js'
import { addBodyWeightSample, updateBodyWeightDay, deleteBodyWeightDay } from './lib/bodyweight-history.js'
import BodyWeightHistorySheet from './components/BodyWeightHistorySheet.jsx'
import MeasurementReminders from './components/MeasurementReminders.jsx'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { EXDB, EXIDX, BODYPARTS, isCardio, isBodyweightEq, allExercises, equipmentOf, smOf, exerciseSearchScore, exOr } from './lib/exercises.js'
import { activeProfile, exAvailable, ALL_EQUIPMENT, newProfile } from './lib/equipment.js'
import { fmtDate, fmtNum, fmtWeight, fmtVol, fmtDur, durPart, todayISO, isoOf, localTZ, uid, exCount, DAYN, MONTHS, MONTHS_LONG, ACCENTS } from './lib/format.js'
import { lastEntryFor, bestWeightFor, effectiveRoutineId, workoutVolume, setsDone, setsDoneActive, lastBW, supersetUnits, unitOf, setLabel, defaultConfig, cleanupSg, modeOf, effortOf, isBw, isPerSide, displayReps, storedReps, displayRepConfig, workSetsDone, MAX_PLANNED_WARMUPS, NOTE_MAX } from './lib/history.js'
import { playAppSound, vibrate } from './lib/sound.js'
import { t, instrFor, exerciseNameFor, originalExerciseNameFor, getLang, INSTR_LANGS, dateLocale } from './lib/i18n.js'
import { nav } from './lib/nav.js'
import { starterRoutines } from './lib/starter.js'
import Media, { Thumb } from './components/Media.jsx'
import HistoryExerciseRow, { historyExercise, historyResultUnit } from './components/HistoryExerciseDetail.jsx'
import PlateCalculator from './components/PlateCalculator.jsx'
import Stepper from './components/Stepper.jsx'
import BodyWeightPicker from './components/BodyWeightPicker.jsx'
import Icon from './components/Icon.jsx'
import StreakFlame from './components/StreakFlame.jsx'
import StreakStatus from './components/StreakStatus.jsx'
import WorkoutSummaryStreak from './components/WorkoutSummaryStreak.jsx'
import StreakMilestoneCelebration from './components/StreakMilestoneCelebration.jsx'
import { evaluateStreakMilestones, isCurrentStreakMilestone } from './lib/streak-milestones.js'
import { useLocalNow } from './lib/use-local-now.js'
import CalendarExport from './components/CalendarExport.jsx'
import { calendarDay } from './lib/calendar-data.js'
import { calendarActivity, calendarActivityCount, calendarMonth } from './lib/calendar-view.js'
import { calendarState, calendarLegend, calendarVisualStyle, TRACKING_START_MARKER } from './lib/calendar-visual.js'
import './components/CalendarVisual.css'
import { startSessionOrigin, hasWorkoutActivity } from './lib/session-activity.js'
import { Button, Switch, Segmented, SelectRow, Row, TextField, MultiSelectRow, NumberField } from './components/ui.jsx'
import WeightField from './components/WeightField.jsx'
import { glyphOf, GLYPH_GROUPS, DEFAULT_GLYPH } from './lib/glyphs.js'
import { measurementInUnit } from './lib/body-report.js'
import BodyMap from './components/BodyMap.jsx'
import { exerciseMuscleSnapshot, loadOfWorkouts, MUSCLES, MUSCLE_NAME, normalizeMuscleGroups, hasExplicitMuscleMetadata } from './lib/muscles.js'
import { parseImport, mergeImport } from './lib/import-csv.js'
import { buildPlanBundle, parsePlan, mergePlan, printPlan } from './lib/plan-share.js'
import RoutineExchange from './components/RoutineExchange.jsx'
import { estimate1RM, best1RM, is1RMRecord, REP_CAP } from './lib/onerm.js'
import { policyFor, defaultIncrement, loadingStepFor, POLICIES_FOR, POLICY_NAME, POLICY_DESC, MAX_BW_SETS } from './lib/progression.js'
import { buildSessionExercise } from './lib/session-prescription.js'
import { dailyWeightForWorkout } from './lib/bodyweight-workout.js'
import { syncHealthConnectWeight } from './lib/health/health-connect-weight-connection.js'
import { MOBILE, shareExport } from './lib/mobile.js'
import { buildCompletedWorkout } from './lib/finish-workout.js'
import { isWarmupRow, modeForSet } from './lib/workout-model.js'
import { GUIDED_PLANS, createGuidedPlan } from './lib/guided-plans.js'
import { saveImportUndo } from './lib/import-undo.js'
import { MEASURE_FIELDS, measurementValue } from './lib/stats-insights.js'
import { sessionTimingSummary } from './lib/stats-insights.js'
import { withBackoffRepsMode, backoffRepOffsetFor, backoffWeightFor, calendarDeload, deloadStatus, repRangeEnabled, streakTier, trainingStreak, targetRirRangeFor } from './lib/training-plan.js'
import { weightStepFor, LB_PER_KG } from './lib/unit-conversion.js'
import Heatmap from './components/Heatmap.jsx'
import LineChart from './components/LineChart.jsx'
import { pauseWorkoutClock, resumeWorkoutClock, workoutElapsedMs, correctWorkoutDuration } from './lib/workout-time.js'
import { effectiveWorkoutComplete, resumeAutoFinished, ensureWorkoutCompletionPaused } from './lib/workout-lifecycle.js'
import { routineMuscleSheet } from './components/RoutineMusclePreview.jsx'
import './components/WorkoutInactivity.css'
import { effortValue } from './lib/history.js'

const S = () => useStore.getState().S
const update = (...a) => useStore.getState().update(...a)
const ui = () => useUI.getState()
const toast = m => ui().toast(m)
const pauseActiveWorkoutClock = () => update(s => { if (s.active) s.active = pauseWorkoutClock(s.active) }, true)
const resumeActiveWorkoutClock = () => update(s => { if (s.active) s.active = resumeWorkoutClock(s.active) }, true)

/* ============================ custom confirm dialog ============================ */
function ConfirmDialog({ title, message, confirmText, cancelText, danger, onConfirm, onCancel, close }) {
  return <div style={{ textAlign: 'center', padding: '4px 0' }}>
    {title && <h3 style={{ marginBottom: 8 }}>{title}</h3>}
    <div className="muted" style={{ marginBottom: 18, lineHeight: 1.5 }}>{message}</div>
    <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={() => { onConfirm?.(); close() }}>{confirmText || t('Confirm')}</button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{cancelText || t('Cancel')}</Button>
  </div>
}
// Themed replacement for window.confirm — callback-based (no blocking).
export function confirmSheet(opts) {
  let decided = false
  ui().openSheet(close => <ConfirmDialog {...opts} close={close} onConfirm={() => {
    if (decided) return
    decided = true
    try { opts.onConfirm?.() }
    catch (error) { decided = false; throw error }
  }} />, { kind: 'center', onClose: () => { if (!decided) { decided = true; opts.onCancel?.() } } })
}

/* ============================ starter plan ============================ */
export function loadStarterPlan() {
  const [push, pull, legs] = starterRoutines()
  update(st => {
    st.routines.push(push, pull, legs)
    st.week[1] = push.id; st.week[3] = pull.id; st.week[5] = legs.id
    st.scheduleStarted = todayISO()
  })
  toast(t('Starter plan loaded — Mon Push · Wed Pull · Fri Legs'))
}

function GuidedPlans({ close }) {
  const st = useStore(s => s.S)
  const install = id => {
    const plan = createGuidedPlan(id, t)
    if (!plan) return
    const save = () => {
      update(state => { state.routines.push(...plan.routines); Object.assign(state.week, plan.week); state.scheduleStarted = todayISO() })
      close(); toast(t('Guided plan added. Choose an exercise for each space.'))
    }
    if (Object.keys(plan.week).some(day => st.week[day])) {
      close()
      confirmSheet({ title: t('Replace scheduled days?'), message: t('The new plan will replace routines assigned to the same weekdays. Your existing routines will not be deleted.'), confirmText: t('Continue'), onConfirm: save })
    } else save()
  }
  return <>
    <h3>{t('Choose a guided plan')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>{t('TGym creates the structure. You choose the exercises that suit you and your equipment.')}</div>
    <div className="list">{GUIDED_PLANS.map(p => <div key={p.id} className="item" onClick={() => install(p.id)}>
      <span className="lrow-i"><Icon name="clipboard" /></span>
      <div className="grow"><div className="tt">{t(p.title)}</div><div className="ss">{t(p.description)}</div></div>
      <Icon name="chevronRight" className="chev" />
    </div>)}</div>
    <div className="small dim" style={{ marginTop: 12 }}>{t('The recommendations are a starting point. Change them whenever you need.')}</div>
  </>
}
export const guidedPlansSheet = () => ui().openSheet(close => <GuidedPlans close={close} />)

/* ============================ weight picker (shared: body weight + goal) ============================ */
/* ============================ body weight ============================ */
function BwSheet({ required, onDone, close, initialDate, editEntry = null, editSample = null }) {
  const st = useStore(s => s.S)
  const unit = st.unit
  const entryUnit = useRef(unit)
  const isEditing = !!editEntry
  const bw = lastBW(st)
  const [date, setDate] = useState(editEntry?.d || initialDate || todayISO())
  const [v, setV] = useState(editSample ? Number(editSample.w) : editEntry ? Number(editEntry.w) : bw ? Number(bw.w) : 70)
  const [weightValid, setWeightValid] = useState(true)
  const pickerDraft = useRef(null)
  const reading = useRef({id:editSample?.id || uid(),t:editSample?.t || Date.now()})
  const mounted = useRef(true)
  useEffect(()=>{ mounted.current=true; return()=>{ mounted.current=false } },[])
  const [saving, setSaving] = useState(false)
  // Keep the guard after a successful close: stale double taps must not run the
  // synchronous pre-workout callback twice. A failed save still permits retry.
  const savingWeight = useRef(false)
  const save = async () => {
    if(savingWeight.current)return
    if(!validMeasurementDate(date,todayISO())){toast(t('Check the date and highlighted values.'));return}
    // Retain the editor's configured unit if a remote/profile update changes
    // the global unit while it is open. Save in the current profile unit.
    const currentUnit = S().unit
    const entered = Number(pickerDraft.current?.getValue())
    const canonical = entryUnit.current === currentUnit ? entered : currentUnit === 'lb' ? entered * LB_PER_KG : entered / LB_PER_KG
    const n = Math.round(canonical * 10) / 10
    if (!weightValid || !Number.isFinite(n) || n <= 0) { toast(t('Enter a valid weight')); return }
    setV(entered)
    savingWeight.current = true
    setSaving(true)
    try {
    await useStore.getState().updateAtomic(s => {
      if (isEditing) {
        s.bodyweight = updateBodyWeightDay(s.bodyweight, {
          originalDate: editEntry.d,
          date,
          weight: n,
          sampleId: editSample ? editSample.id : null,
          t: Date.now(),
          newId: reading.current.id,
        })
      } else {
        s.bodyweight = addBodyWeightSample(s.bodyweight, { id: reading.current.id, date, weight: n, t: Date.now() })
      }
    })
    if(!required)await useStore.getState().flushPersistence()
    if(!mounted.current)return
    close()
    if (onDone) onDone(n); else toast(t(isEditing ? 'Weight updated' : 'Weight saved'))
    } catch { savingWeight.current = false; toast(t('Could not save. Check available storage and try again.')) } finally {setSaving(false)}
  }
  const recent = useMemo(() => [...st.bodyweight].reverse().slice(0, 3), [st.bodyweight])
  const recordedDate = useMemo(() => !isEditing && st.bodyweight.some(b => b.d === date), [st.bodyweight, date, isEditing])
  const delEntry = d => update(s => { s.bodyweight = deleteBodyWeightDay(s.bodyweight, d) })
  return <>
    <h3>{required ? t('Quick check-in') : t(isEditing ? 'Edit body weight' : 'Log body weight')}</h3><Button size="sm" onClick={() => measurementRemindersSheet('weight')}>{t('Measurement reminder')}</Button>
    {required && <div className="muted small">{t('Log your weight once today. TGym reuses it for your workouts that day.')}</div>}
    {!required && <label className="field-label">{t('Date')}<input className="field" aria-label={t('Date')} type="date" max={todayISO()} value={date} onChange={e=>setDate(e.target.value)}/></label>}
    {recordedDate && <p className="small muted">{t('This reading will be added to the daily average.')}</p>}
    <BodyWeightPicker ref={pickerDraft} value={v} onChange={setV} unit={entryUnit.current} disabled={saving} onValidityChange={setWeightValid} />
    <div style={{ height: 14 }} />
    <Button variant="primary" disabled={saving || !weightValid} onClick={save}>{required ? t('Save & start workout') : t('Save')}</Button>
    {required && <>
      <div style={{ height: 8 }} /><Button variant="ghost" className="dim" disabled={saving} onClick={() => { if(savingWeight.current)return; savingWeight.current=true; close(); onDone && onDone(null) }}>{t('Start without weighing in')}</Button>
      <div style={{ height: 2 }} /><Button variant="ghost" className="dim" icon="reset" disabled={saving} onClick={() => { if(savingWeight.current)return; savingWeight.current=true; close(); nav('/workout') }}>{t('Choose a different workout')}</Button>
    </>}
    {!required && !isEditing && recent.length > 0 && <>
      <h4 className="sec">{t('Recent weigh-ins')}</h4>
      <div className="list" style={{ gap: 0 }}>
        {recent.map(b => <div key={b.d} className="row between" style={{ padding: '9px 2px', borderBottom: '1px solid var(--sep)' }}>
          <span className="small muted">{fmtDate(b.d, true)}</span>
          <span className="row" style={{ gap: 8 }}><b>{fmtWeight(b.w)} {unit}</b>
            <button className="iconbtn" style={{ width: 32, height: 30, borderRadius: 8, fontSize: 14 }} onClick={() => { close(); bwSheet({ editEntry: b }) }} aria-label={t('Edit')}><Icon name="pencil" /></button>
            <button className="iconbtn" style={{ width: 32, height: 30, borderRadius: 8, fontSize: 15, color: 'var(--red)' }} onClick={() => delEntry(b.d)} aria-label="delete"><Icon name="trash" /></button></span>
        </div>)}
      </div>
      <div style={{ height: 10 }} />
      <Button size="sm" icon="history" onClick={() => { close(); bwHistorySheet() }}>{t('View full history')}</Button>
    </>}
  </>
}
export function bwSheet(opts = {}) {
  // Weighing in is optional, even when it appears before a workout. Keep the sheet
  // dismissible by backdrop, Android back and a downward swipe.
  const { onClose, ...props } = opts
  const h = ui().openSheet(close => <BwSheet {...props} close={close} />, { onClose })
  return h
}
export function bwHistorySheet() {
  return ui().openSheet(() => (
    <BodyWeightHistorySheet
      onAdd={() => bwSheet()}
      onEdit={(entry, sample = null) => bwSheet({ editEntry: entry, editSample: sample })}
      onConfirm={confirmSheet}
      deltaColor={bwDeltaColor}
    />
  ))
}

function MeasurementsSheet({ existing, close, focusMetric, initialDate }) {
  const st = useStore(s => s.S)
  const initial = existing || [...(st.measurements || [])].reverse().find(r=>r.d===(initialDate || todayISO())) || null
  const [editing, setEditing] = useState(initial)
  const recordId = useRef(initial?.id || uid())
  const [saving, setSaving] = useState(false)
  useEffect(() => { if (focusMetric) document.getElementById('measure-' + focusMetric)?.querySelector('input')?.focus() }, [focusMetric])
  const [date, setDate] = useState(initial?.d || initialDate || todayISO())
  const unit = st.measurementUnit || 'cm'
  const [values, setValues] = useState(() => Object.fromEntries(MEASURE_FIELDS.map(([k]) => [k, measurementInUnit(initial || {}, k, unit) ?? ''])))
  const save = async () => {
    if(saving)return
    const parsed = parseMetrics(values, MEASURE_FIELDS)
    if (!validMeasurementDate(date, todayISO()) || !parsed) { toast(t('Check the date and highlighted values.')); return }
    if (!Object.values(parsed).some(v=>v>0)) { toast(t('Enter at least one measurement')); return }
    setSaving(true)
    try {
      update(s => {
        const index = editing ? (s.measurements || []).findIndex(r=>editing.id ? r.id===editing.id : JSON.stringify(r)===JSON.stringify(editing)) : -1
        const row = {...editing, id:recordId.current, d:date, unit, t:editing?.t || Date.now(), ...parsed}
        for (const [key] of MEASURE_FIELDS) if(row[key] == null) row[key]=0
        s.measurements = upsertBodyRecord(s.measurements, row, index)
      })
      await useStore.getState().flushPersistence()
      close(); toast(t('Measurements saved'))
    } catch { toast(t('Could not save. Check available storage and try again.')) }
    finally { setSaving(false) }
  }
  return <><h3>{t('Body measurements')}</h3><Button size="sm" onClick={() => measurementRemindersSheet(focusMetric || 'waist')}>{t('Measurement reminder')}</Button><div className="muted small" style={{ marginBottom: 14 }}>{t('Use the same measuring position each time for a useful trend.')}</div>
    <div className="exnote" style={{ marginBottom: 12 }}>{t('Measure relaxed, at the same time of day, without pulling the tape tight. Measure shoulders and chest around their widest point, waist at the navel, limbs at their widest point.')}</div>
    <label className="field-label">{t('Date')}<input className="input" aria-label={t('Date')} type="date" value={date} max={todayISO()} onChange={e => {const d=e.target.value;setDate(d);const row=[...(st.measurements||[])].reverse().find(r=>r.d===d);setEditing(row||null);recordId.current=row?.id||uid();setValues(Object.fromEntries(MEASURE_FIELDS.map(([k])=>[k,measurementInUnit(row||{},k,unit)??''])))}} /></label>
    {editing && <div className="measurement-edit-notice"><b>{t('Editing an existing measurement')}</b><p className="small muted">{t('Saving updates this reading. Other records stay unchanged.')}</p></div>}
    <MetricFields prefix="measure" values={values} onChange={setValues} groups={[
      ['Torso',MEASURE_FIELDS.slice(0,5).map(([k,l])=>[k,l,unit])],
      ['Arms',MEASURE_FIELDS.slice(5,9).map(([k,l])=>[k,l,unit])],
      ['Legs',MEASURE_FIELDS.slice(9).map(([k,l])=>[k,l,unit])],
    ]} />
    <div style={{ height: 14 }} /><Button variant="primary" disabled={saving} onClick={save}>{t('Save')}</Button></>
}
export const measurementsSheet = (existing, focusMetric, initialDate) => ui().openSheet(close => <MeasurementsSheet existing={existing} focusMetric={focusMetric} initialDate={initialDate} close={close} />)
export const openMeasurementEntry = (metric, initialDate) => metric === 'weight' ? bwSheet({initialDate}) : metric === 'bodySize' ? heightSheet(initialDate) : measurementsSheet(undefined, metric === 'bodyMeasurements' ? undefined : metric, initialDate)
export const measurementRemindersSheet = metric => ui().openSheet(() => <MeasurementReminders initialMetric={metric} onRecord={openMeasurementEntry} />)

function HeightSheet({ close, initialDate }) {
  const st = useStore(s => s.S)
  const unit = st.measurementUnit || 'cm'
  const [date, setDate] = useState(typeof initialDate==='string' ? initialDate : todayISO())
  const current = (st.heightHistory || []).find(r=>r.d===date)
  const [height, setHeight] = useState(current ? current.cm/(unit==='in'?2.54:1) : st.heightCm || (unit === 'in' ? 67 : 170))
  const [saving,setSaving]=useState(false)
  const save = async () => {
    if(saving)return
    const min = unit === 'in' ? 39 : 100, max = unit === 'in' ? 99 : 250
    if (!validMeasurementDate(date,todayISO())) {toast(t('Check the date and highlighted values.'));return}
    if (!(height >= min && height <= max)) { toast(t('Enter a height between {0} and {1} {2}', min, max, unit)); return }
    setSaving(true)
    try {update(s => { recordHeight(s, Math.round(height * 10) / 10, date, Date.now(), current?.id || uid()) });await useStore.getState().flushPersistence();close();toast(t('Height saved'))}
    catch {toast(t('Could not save. Check available storage and try again.'))} finally {setSaving(false)}
  }
  return <><h3>{t('Height')}</h3><div className="muted small" style={{ marginBottom: 14 }}>{t('Your height is used with your latest body weight to calculate BMI.')}</div>
    <label className="field-label">{t('Date')}<input aria-label={t('Date')} className="field" type="date" max={todayISO()} value={date} onChange={e=>{setDate(e.target.value);const row=(st.heightHistory||[]).find(r=>r.d===e.target.value);if(row)setHeight(row.cm/(unit==='in'?2.54:1))}}/></label>
    {current && <p className="small muted">{t('Editing an existing measurement')}</p>}
    <Stepper label={t('Height ({0})', unit)} unit={unit} value={height} step={0.5} onChange={setHeight} />
    <div style={{ height: 14 }} /><Button variant="primary" disabled={saving} onClick={save}>{t('Save')}</Button></>
}
export const heightSheet = initialDate => ui().openSheet(close => <HeightSheet initialDate={initialDate} close={close} />)

/* ============================ import from another app ============================ */
// Shows what a parsed export would actually do before anything is written. An import is
// the one action where "just try it" is expensive — it's someone's entire training
// history — so the numbers, the unit conversion and the exercises we couldn't recognise
// are all on screen before the confirm button.
function ImportSummary({ parsed, close }) {
  const st = useStore(s => s.S)
  const isBW = parsed.kind === 'bodyweight'
  const have = isBW
    ? parsed.bodyweight.filter(b => st.bodyweight.some(x => x.d === b.d)).length
    : parsed.workouts.filter(w => st.workouts.some(x => x.d === w.d)).length
  const fresh = (isBW ? parsed.bodyweight.length : parsed.workouts.length) - have

  const doImport = () => {
    let res
    saveImportUndo(S())
    update(s => { res = mergeImport(s, parsed) })
    close()
    toast(isBW
      ? t('{0} weigh-ins imported', res.added)
      : t('{0} workouts imported', res.added))
  }

  return <>
    <h3>{parsed.source ? t('Import from {0}', parsed.source) : t('Import history')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>
      {parsed.from === parsed.to ? fmtDate(parsed.from, true) : fmtDate(parsed.from, true) + ' – ' + fmtDate(parsed.to, true)}
    </div>

    <div className="tiles" style={{ textAlign: 'left' }}>
      {isBW ? <>
        <div className="tile"><div className="l">{t('Weigh-ins')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{parsed.bodyweight.length}</div></div>
        <div className="tile"><div className="l">{t('New')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{fresh}</div></div>
      </> : <>
        <div className="tile"><div className="l">{t('Workouts')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{parsed.workouts.length}</div></div>
        <div className="tile"><div className="l">{t('Sets')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{parsed.sets}</div></div>
        <div className="tile"><div className="l">{t('Exercises matched')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{parsed.matched}</div></div>
        <div className="tile"><div className="l">{t('Added as your own')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{parsed.created}</div></div>
      </>}
    </div>

    {parsed.mixedUnits ? <div className="small" style={{ color: 'var(--yellow)', marginBottom: 10 }}>
      {t('The file mixes kg and lb — each set is converted to {0}.', st.unit)}
    </div> : parsed.converted ? <div className="small" style={{ color: 'var(--yellow)', marginBottom: 10 }}>
      {t('The file is in {0} and your profile is in {1} — weights will be converted.', parsed.fileUnit, st.unit)}
    </div> : null}
    {!isBW && !parsed.fileUnit && !parsed.mixedUnits && <div className="small dim" style={{ marginBottom: 10 }}>
      {t('The file does not say which unit it uses — numbers are imported as they are.')}
    </div>}
    {have > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {t('{0} days already have data here and will be left alone.', have)}
    </div>}
    {/* The file rated its sets. Say so: the column is off by default, so the ratings would
        otherwise arrive invisibly and look like they had been dropped. */}
    {!isBW && (parsed.rirSets + parsed.rpeSets) > 0 && <div className="small dim" style={{ marginBottom: 10 }}>
      {t(effortOf(st) === 'none'
        ? '{0} sets bring an {1} with them — switch on Effort per set in Settings to see it.'
        : '{0} sets bring an {1} with them.',
      parsed.rirSets || parsed.rpeSets, parsed.rirSets ? 'RIR' : 'RPE')}
    </div>}
    {!isBW && parsed.unmatchedNames.length > 0 && <>
      <h4 className="sec">{t('Not in the library — added as your own exercises')}</h4>
      <div className="mchips" style={{ marginBottom: 12 }}>
        {parsed.unmatchedNames.slice(0, 12).map(n => <span key={n} className="mchip capitalize">{n}</span>)}
        {parsed.unmatchedNames.length > 12 && <span className="mchip">+{parsed.unmatchedNames.length - 12}</span>}
      </div>
    </>}

    <Button variant="primary" onClick={doImport} disabled={!fresh}>
      {fresh ? t('Import') : t('Nothing new to import')}
    </Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}

/** Read a CSV/XML export, then show what it would do. */
export function importFromApp(file, onDone) {
  const rd = new FileReader()
  rd.onload = () => {
    let parsed
    try { parsed = parseImport(String(rd.result), { unit: S().unit }) }
    catch (e) { toast(t('Could not read that file')); return }
    if (parsed.error === 'empty') { toast(t('That file is empty')); return }
    if (parsed.error) { toast(t("That file's columns aren't recognised — see the docs for supported apps.")); return }
    if (parsed.kind === 'bodyweight' ? !parsed.bodyweight.length : !parsed.workouts.length) {
      toast(t('Nothing to import from that file')); return
    }
    ui().openSheet(close => <ImportSummary parsed={parsed} close={close} />)
    onDone && onDone()
  }
  rd.onerror = () => toast(t('Could not read that file'))
  rd.readAsText(file)
}

/* ============================ target weight ============================ */
export function bwDeltaColor(delta, currentW) {
  if (!delta) return 'var(--label-2)'
  if (!S().targetW) return 'var(--label)'
  const up = S().targetW > currentW
  return (delta > 0) === up ? 'var(--acc)' : 'var(--red)'
}
function GoalSheet({ close }) {
  const st = useStore(s => s.S)
  const bw = lastBW(st)
  const [v, setV] = useState(st.targetW || (bw ? bw.w : 70))
  const entryUnit = useRef(st.unit)
  const pickerDraft = useRef(null)
  const [weightValid, setWeightValid] = useState(true)
  return <>
    <h3>{t('Target weight')}</h3>
    <div className="muted small">{t('Your goal is drawn as a line through the weight charts, and gains/losses are colored by whether they move toward it.')}</div>
    <BodyWeightPicker ref={pickerDraft} value={v} onChange={setV} unit={entryUnit.current} onValidityChange={setWeightValid} />
    <div style={{ height: 14 }} />
    <Button variant="primary" disabled={!weightValid} onClick={() => {
      const entered = pickerDraft.current?.getValue()
      const canonical = entryUnit.current === S().unit ? entered : S().unit === 'lb' ? entered * LB_PER_KG : entered / LB_PER_KG
      const n = Math.round(canonical * 10) / 10
      if (!weightValid || !Number.isFinite(n) || n <= 0) { toast(t('Enter a valid weight')); return }
      update(s => { s.targetW = n }); close()
      const b = lastBW(S()); toast(t('Goal set: {0}', fmtWeight(n) + ' ' + st.unit) + (b ? ' (' + t('{0} to go', fmtWeight(Math.abs(n - b.w))) + ')' : ''))
    }}>{t('Save goal')}</Button>
    {st.targetW && <><div style={{ height: 8 }} /><Button variant="danger" onClick={() => { update(s => { s.targetW = null }); close(); toast(t('Goal removed')) }}>{t('Remove goal')}</Button></>}
  </>
}
export const goalSheet = () => ui().openSheet(close => <GoalSheet close={close} />)

/* ============================ exercise detail ============================ */
// Estimated 1RM for one exercise (issue #18): what the log already implies, plus a calculator
// for a set you have not done — so the number is reachable before there is any history.
function OneRM({ ex }) {
  const st = useStore(s => s.S)
  const best = best1RM(st, ex.id)
  const [w, setW] = useState(best ? best.w : (st.exWeights[ex.id] || {}).w || 20)
  const [r, setR] = useState(best ? best.r : 5)
  const est = estimate1RM(w, r)
  return <>
    <h4 className="sec">{t('Estimated 1RM')}</h4>
    {best && <div className="small" style={{ marginBottom: 8 }}>
      {t('From your log:')} <b className="accent">{fmtWeight(best.est)} {st.unit}</b>
      <span className="dim"> · {t('{0} × {1} on {2}', fmtWeight(best.w) + ' ' + st.unit, best.r, fmtDate(best.d, true))}</span>
    </div>}
    <div className="row cfgrow" style={{ marginBottom: 10 }}>
      <WeightField showLabel label={t('Weight ({0})', st.unit)} unit={st.unit} value={w} step={weightStepFor(st.unit)} onChange={setW} />
      <Stepper label={t('Reps')} value={r} step={1} decimal={false} onChange={setR} />
    </div>
    <div className="row between" style={{ marginBottom: 4 }}>
      <span className="muted small">{t('Estimate')}</span>
      <b className="accent" style={{ fontSize: 20 }}>{est === null ? '—' : fmtWeight(est) + ' ' + st.unit}</b>
    </div>
    <div className="small dim">{est === null
      ? t('Enter a weight and 1–{0} reps — beyond that an estimate is guesswork.', REP_CAP)
      : t('Epley formula — a calculation from one set, not a tested max.')}</div>
  </>
}

function ExerciseDetail({ ex, context = {}, close }) {
  const st = useStore(s => s.S)
  const updateStore = useStore(s => s.update)
  const [alias, setAlias] = useState(st.exerciseAliases?.[ex.id] || '')
  const [goalW, setGoalW] = useState(st.exerciseGoals?.[ex.id]?.weight || 0)
  const [goalR, setGoalR] = useState(st.exerciseGoals?.[ex.id]?.reps || 0)
  const last = lastEntryFor(st, ex.id)
  const best = bestWeightFor(st, ex.id)
  return <>
    <h3 className="capitalize">{exerciseNameFor(ex, context)}</h3>
    <Row title={t('Original name')} subtitle={originalExerciseNameFor(ex, context)} />
    <div className="row" style={{ gap: 8, marginBottom: 10 }}>
      <input className="input" style={{ flex: 1 }} maxLength={60} placeholder={t('Personal alias (optional)')} value={alias} onChange={e => setAlias(e.target.value)} />
      <Button size="sm" icon="pencil" onClick={() => {
        const value = alias.trim()
        updateStore(s => { s.exerciseAliases = s.exerciseAliases || {}; if (value) s.exerciseAliases[ex.id] = value; else delete s.exerciseAliases[ex.id] })
        setAlias(value); toast(value ? t('Alias saved') : t('Alias removed'))
      }}>{t('Save')}</Button>
    </div>
    <Media ex={ex} />
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0' }}>
      <span className="tag acc">{t(ex.bp)}</span>
      {(ex.primaries?.length ? ex.primaries : (ex.tg ? [ex.tg] : [])).map((s, i) => <span key={i} className="tag"><Icon name="target" />{t(s)}</span>)}
      <span className="tag"><Icon name="dumbbell" />{t(ex.eq)}</span>
      {(ex.secondaries?.length ? ex.secondaries : smOf(ex)).slice(0, 3).map((s, i) => <span key={i} className="tag">{t(s)}</span>)}
    </div>
    {ex.desc && <div className="exnote">{ex.desc}</div>}
    {best > 0 && <div className="small row" style={{ marginBottom: 6, gap: 5 }}><Icon name="trophy" style={{ fontSize: 14, color: 'var(--yellow)' }} />{t('Best:')} <b className="accent">{fmtWeight(best)} {st.unit}</b>{last ? ` · ${t('last')} ${fmtDate(last.d)}: ${last.sets.map(s => setLabel(ex.id, s, last.target)).join(', ')}` : ''}</div>}
    {!isCardio(ex) && <div className="card" style={{ margin: '10px 0' }}><h2>{t('Exercise goal')}</h2><div className="row cfgrow"><WeightField showLabel label={t('Weight ({0})', st.unit)} unit={st.unit} value={goalW} step={weightStepFor(st.unit)} onChange={setGoalW} /><Stepper label={t('Reps')} value={goalR} step={1} decimal={false} onChange={setGoalR} /></div><div style={{ height: 8 }} /><Button size="sm" onClick={() => { updateStore(s => { s.exerciseGoals = s.exerciseGoals || {}; if (goalW > 0 || goalR > 0) s.exerciseGoals[ex.id] = { weight: goalW, reps: goalR }; else delete s.exerciseGoals[ex.id] }); toast(goalW > 0 || goalR > 0 ? t('Goal saved') : t('Goal removed')) }}>{t('Save goal')}</Button></div>}
    <Button variant="primary" icon="plus" style={{ margin: '10px 0 4px' }} onClick={() => addToRoutineSheet(ex)}>{t('Add to my plan')}</Button>
    <Button variant="ghost" icon={st.avoidedExercises?.[ex.id] ? 'reset' : 'warning'} style={{ marginTop: 6 }} onClick={() => { updateStore(s => { s.avoidedExercises = s.avoidedExercises || {}; if (s.avoidedExercises[ex.id]) delete s.avoidedExercises[ex.id]; else s.avoidedExercises[ex.id] = true }); toast(st.avoidedExercises?.[ex.id] ? t('Exercise available again') : t('Exercise temporarily avoided')) }}>{st.avoidedExercises?.[ex.id] ? t('Make available again') : t('Temporarily avoid exercise')}</Button>
    {ex.custom && <div className="row" style={{ gap: 8, marginTop: 8 }}>
      <Button icon="pencil" style={{ flex: 1 }} onClick={() => { close(); customExSheet(ex) }}>{t('Edit')}</Button>
      <Button variant="danger" icon="trash" style={{ flex: 1 }} onClick={() => deleteCustomEx(ex, close)}>{t('Delete')}</Button>
    </div>}
    {!isCardio(ex) && <OneRM ex={ex} />}
    {instrFor(ex).length > 0 &&<><h4 className="sec">{t('How to')}{!INSTR_LANGS.includes(getLang()) && <span className="dim" style={{ textTransform: 'none', letterSpacing: 0 }}> · {t('instructions in English')}</span>}</h4><ol className="steps-list">{instrFor(ex).map((s, i) => <li key={i}>{s}</li>)}</ol></>}
  </>
}
export const exerciseDetailSheet = (ex, context) => ui().openSheet(close => <ExerciseDetail ex={ex} context={context} close={close} />)

/* ============================ add to routine ============================ */
function AddToRoutine({ ex, close }) {
  const st = useStore(s => s.S)
  const pick = rid => {
    close()
    const isNew = rid === '_new'
    exConfigSheet(ex, null, cfg => {
      update(s => {
        let r = isNew ? { id: uid(), name: t('New routine'), emoji: DEFAULT_GLYPH, ex: [] } : s.routines.find(x => x.id === rid)
        if (isNew) s.routines.push(r)
        if (r) r.ex.push({ id: ex.id, ...cfg })
      })
      const r = isNew ? S().routines[S().routines.length - 1] : st.routines.find(x => x.id === rid)
      toast(t('“{0}” added to {1}', exerciseNameFor(ex), r ? r.name : t('routine')))
      if (isNew && r) nav('/plan/r/' + r.id)
    }, null, isNew ? null : st.routines.find(x => x.id === rid))
  }
  return <>
    <h3 className="capitalize">{t('Add “{0}”', exerciseNameFor(ex))}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Pick a routine — sets, reps & weight come next.')}</div>
    <div className="list">
      {st.routines.map(r => <div key={r.id} className="item" onClick={() => pick(r.id)}>
        <span className="lrow-i"><Icon name={glyphOf(r.emoji)} /></span>
        <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
        {r.ex.some(e => e.id === ex.id) && <span className="tag">{t('already in')}</span>}<Icon name="plus" className="chev" />
      </div>)}
      <div className="item" onClick={() => pick('_new')}><span className="lrow-i" style={{ background: 'var(--surface-3)' }}><Icon name="sparkles" /></span>
        <div className="grow"><div className="tt">{t('New routine')}</div><div className="ss">{t('Create one and start with this exercise')}</div></div><Icon name="plus" className="chev" /></div>
    </div>
  </>
}
export const addToRoutineSheet = ex => ui().openSheet(close => <AddToRoutine ex={ex} close={close} />)

/* ============================ custom exercises (issue #11) ============================ */
// Name + body part is all it takes — the exercise then behaves like any built-in one
// (planning, logging, PRs, stats), just without an animation.
function CustomExForm({ existing, prefill, onDone, close }) {
  const [n, setN] = useState(existing ? existing.n : (prefill || ''))
  const [bp, setBp] = useState(existing ? existing.bp : '')
  const [desc, setDesc] = useState(existing ? (existing.desc || '') : '')
  const [eq, setEq] = useState(existing ? (existing.eq || 'custom') : 'custom')
  const [img, setImg] = useState(existing ? (existing.img || '') : '')
  const [primaries, setPrimaries] = useState(() => {
    if (existing && Array.isArray(existing.primaries) && existing.primaries.length) return [...existing.primaries]
    const norm = hasExplicitMuscleMetadata(existing || {}) ? normalizeMuscleGroups(existing || {}) : []
    return norm.length ? [norm[0]] : []
  })
  const [secondaries, setSecondaries] = useState(() => {
    if (existing && Array.isArray(existing.primaries) && existing.primaries.length) return [...(existing.secondaries || [])]
    const norm = hasExplicitMuscleMetadata(existing || {}) ? normalizeMuscleGroups(existing || {}) : []
    return norm.slice(1)
  })
  // Compare with the form's initial draft, not normalized legacy records. An
  // image-only edit must not add optional metadata or rewrite muscle roles.
  const [initialDraft] = useState(() => ({ n, bp, desc, eq, img, primaries:[...primaries], secondaries:[...secondaries] }))
  const [saving, setSaving] = useState(false)
  const [readingImage, setReadingImage] = useState(false)
  const savingExercise = useRef(false), mounted = useRef(true), imageReader = useRef(null)
  useEffect(() => { mounted.current=true; return () => { mounted.current=false; imageReader.current?.abort?.(); imageReader.current=null } }, [])
  const readImage = file => {
    if (savingExercise.current || imageReader.current || !file) return
    if (file.size > 5_000_000) { toast(t('Image or GIF must be smaller than 5 MB')); return }
    const reader = new FileReader()
    imageReader.current = reader; setReadingImage(true)
    const finish = () => { if(imageReader.current===reader){imageReader.current=null;if(mounted.current)setReadingImage(false)} }
    reader.onload = () => { if(mounted.current&&imageReader.current===reader)setImg(String(reader.result));finish() }
    reader.onerror = () => { if(mounted.current&&imageReader.current===reader)toast(t('Could not save changes. Try again.'));finish() }
    reader.onabort = finish
    try { reader.readAsDataURL(file) } catch { reader.onerror() }
  }
  const togglePrimary = value => setPrimaries(current => current.includes(value) ? current.filter(m => m !== value) : [...current, value])
  const toggleSecondary = value => setSecondaries(current => current.includes(value) ? current.filter(m => m !== value) : [...current, value])
  const similarName = (a, b) => {
    const norm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
    const x = norm(a), y = norm(b)
    if (!x || !y) return 0
    const row = Array.from({ length: y.length + 1 }, (_, i) => i)
    for (let i = 1; i <= x.length; i++) {
      let prev = row[0]; row[0] = i
      for (let j = 1; j <= y.length; j++) { const old = row[j]; row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (x[i - 1] === y[j - 1] ? 0 : 1)); prev = old }
    }
    return 1 - row[y.length] / Math.max(x.length, y.length)
  }
  const save = async (allowDuplicate = false) => {
    if (savingExercise.current || imageReader.current) return
    const mediaOnly = existing && n === initialDraft.n && bp === initialDraft.bp && desc === initialDraft.desc && eq === initialDraft.eq
      && JSON.stringify(primaries) === JSON.stringify(initialDraft.primaries) && JSON.stringify(secondaries) === JSON.stringify(initialDraft.secondaries)
    const name = n.trim()
    if (!mediaOnly && !name) { toast(t('Give it a name')); return }
    if (!mediaOnly && !bp) { toast(t('Pick a body part')); return }
    const renamed = !existing || name !== existing.n.trim()
    const dup = renamed && allExercises(S()).map(e => ({ e, score: similarName(e.n, name) })).filter(x => x.e.id !== (existing || {}).id && x.score >= .95).sort((a, b) => b.score - a.score)[0]?.e
    if (dup && !allowDuplicate) {
      confirmSheet({ title: t('Possible duplicate'), message: t('“{0}” is very similar to an existing exercise: “{1}”. You can still add it if they are different.', name, originalExerciseNameFor(dup)), confirmText: t('Add anyway'), onConfirm: () => save(true) })
      return
    }
    const d = desc.trim().slice(0, 1000)
    const prim = [...primaries]
    const sm = secondaries.filter(m => !prim.includes(m))
    const groups = [...prim, ...sm]
    let id = existing && existing.id
    let saved
    savingExercise.current = true
    setSaving(true)
    try {
      if (mediaOnly) {
        // Read the live record by its stable ID. Metadata changed elsewhere while
        // this sheet was open remains intact; quota failures keep the old state.
        const live = (S().customEx || []).find(c => c.id === id)
        if (!live) throw new Error('Custom exercise no longer exists')
        if (img !== initialDraft.img && live.img !== img) {
          await useStore.getState().updateAtomic(s => {
            const c = (s.customEx || []).find(c => c.id === id)
            if (!c) throw new Error('Custom exercise no longer exists')
            c.img = img
          })
        }
      } else if (existing) {
        update(s => { const c = (s.customEx || []).find(x => x.id === id); if (c) {
          c.n = name; c.bp = bp; c.desc = d; c.eq = eq; c.img = img; c.tg = prim[0] || ''; c.sm = sm; c.muscleGroups = groups; c.primaries = prim; c.secondaries = sm
        } })
      } else {
        id = 'c' + uid()
        update(s => { (s.customEx = s.customEx || []).push({ id, n: name, bp, desc: d, tg: prim[0] || '', sm, muscleGroups: groups, primaries: prim, secondaries: sm, eq, img, custom: true }) })
      }
      saved = (S().customEx || []).find(c => c.id === id)
    } catch {
      savingExercise.current = false
      if (mounted.current) toast(t('Could not save. Check available storage and try again.'))
      return
    } finally { if (mounted.current) setSaving(false) }
    // A callback failure is not a failed persistence attempt. Keep the guard
    // locked after success so stale clicks cannot create/save another record.
    if (!mounted.current) return
    close()
    toast(existing ? t('Saved') : t('“{0}” created', name))
    onDone && onDone(saved)
  }
  return <>
    <h3>{existing ? t('Edit custom exercise') : t('Create your own exercise')}</h3>
    <div className="muted small" style={{ marginBottom: 12 }}>{t('Name it, choose a body part, and optionally add an image or animated GIF.')}</div>
    <fieldset disabled={saving||readingImage} style={{border:0,padding:0,margin:0,minWidth:0}}>
    <input className="input" aria-label={t('Exercise name')} placeholder={t('Exercise name')} value={n} onChange={e => setN(e.target.value)} />
    <div className="sect-b" style={{ marginTop: 12 }}><SelectRow title={t('Equipment')} value={eq} onChange={setEq} options={[{ value: 'custom', label: t('Other') }, ...ALL_EQUIPMENT.map(x => ({ value: x, label: t(x) }))]} /></div>
    <div className="chips choice-grid" style={{ margin: '12px 0' }}>
      {BODYPARTS.map(b => <button key={b} className={'chip' + (bp === b ? ' on' : '')} onClick={() => setBp(b)}>{t(b)}</button>)}
    </div>
    {bp && bp !== 'cardio' && <>
      <MultiSelectRow title={t('Primary muscle groups')} sheetTitle={t('Primary muscle groups')}
        values={primaries}
        options={MUSCLES.map(m => ({ value: m, label: t(MUSCLE_NAME[m]) }))}
        onToggle={togglePrimary} noneLabel={t('No explicit muscle group')} doneLabel={t('Done')} />
      <MultiSelectRow title={t('Additional muscle groups')} sheetTitle={t('Additional muscle groups')}
        values={secondaries}
        options={MUSCLES.filter(m => !primaries.includes(m)).map(m => ({ value: m, label: t(MUSCLE_NAME[m]) }))}
        onToggle={toggleSecondary} noneLabel={t('No explicit muscle group')} doneLabel={t('Done')} />
    </>}
    {bp === 'cardio' && <div className="small dim row" style={{ marginBottom: 10, gap: 5 }}><Icon name="figureRun" style={{ fontSize: 13 }} />{t('Cardio exercises log time + speed instead of weight × reps.')}</div>}
    <textarea className="input" rows={4} maxLength={1000} placeholder={t('Description (optional) — setup, cues, anything you want to remember')}
      value={desc} onChange={e => setDesc(e.target.value)} />
    <div className="row" style={{ gap: 8, marginTop: 10 }}><Button disabled={saving||readingImage} icon="photo" onClick={() => document.getElementById('custom-ex-image')?.click()}>{img ? t('Change image or GIF') : t('Add image or GIF')}</Button>{img && <Button disabled={saving||readingImage} variant="ghost" onClick={() => setImg('')}>{t('Remove')}</Button>}</div>
    <input id="custom-ex-image" type="file" accept="image/*,.gif" disabled={saving||readingImage} hidden onChange={e => { const file=e.target.files?.[0]; e.target.value=''; readImage(file) }} />
    <div style={{ height: 14 }} />
    <Button disabled={saving||readingImage} variant="primary" onClick={() => save()}>{existing ? t('Save') : t('Create exercise')}</Button>
    {existing && <><div style={{ height: 8 }} /><Button disabled={saving||readingImage} variant="danger" icon="trash" onClick={() => { close(); deleteCustomEx(existing) }}>{t('Delete exercise')}</Button></>}
    </fieldset>
  </>
}
export const customExSheet = (existing, onDone, prefill) => ui().openSheet(close => <CustomExForm existing={existing} prefill={prefill} onDone={onDone} close={close} />)

export function deleteCustomEx(ex, afterDelete) {
  if (S().active?.entries.some(e => e.id === ex.id)) { toast(t('Finish your current workout first')); return }
  confirmSheet({
    title: t('Delete “{0}”?', exerciseNameFor(ex)),
    message: t('It will be removed from your routines. Already-logged workouts keep their sets.'),
    confirmText: t('Delete'), danger: true,
    onConfirm: () => {
      update(s => {
        // Keep display and muscle metadata in history before the custom catalogue row disappears.
        const snapshot = exerciseMuscleSnapshot(ex)
        s.workouts.forEach(w => w.entries.forEach(e => {
          if (e.id !== ex.id) return
          e.n = ex.n
          if (!e.muscleSnapshot || !Object.keys(e.muscleSnapshot).length) e.muscleSnapshot = snapshot
        }))
        s.customEx = (s.customEx || []).filter(x => x.id !== ex.id)
        s.routines.forEach(r => { r.ex = r.ex.filter(e => e.id !== ex.id); cleanupSg(r.ex) })
        delete s.exWeights[ex.id]
        if (s.exerciseAliases) delete s.exerciseAliases[ex.id]
        if (s.exerciseGoals) delete s.exerciseGoals[ex.id]
        if (s.avoidedExercises) delete s.avoidedExercises[ex.id]
      })
      toast(t('Exercise deleted'))
      afterDelete && afterDelete()
    }
  })
}

/* ============================ exercise picker ============================ */
// Exercises already used in your routines or past workouts (for the "Chosen" filter + a marker).
function usageMap(st) {
  const u = {}
  st.routines.forEach(r => r.ex.forEach(e => { u[e.id] = (u[e.id] || 0) + 1 }))
  st.workouts.forEach(w => w.entries.forEach(e => { u[e.id] = (u[e.id] || 0) + 1 }))
  return u
}
function ExercisePicker({ onPick, close, options = {} }) {
  const st = useStore(s => s.S)
  const usage = usageMap(st)
  const [q, setQ] = useState('')
  const [bp, setBp] = useState('')          // '' = all, '★' = chosen, else a body part
  const [eq, setEq] = useState('')          // '' = any equipment
  const [showAll, setShowAll] = useState(false)
  const [shown, setShown] = useState(50)
  const complete = allExercises(st).filter(e => !st.avoidedExercises?.[e.id])
  const all = options.filter ? complete.filter(options.filter) : complete
  const profile = activeProfile(st)
  let base = all.filter(e => bp === '★' ? usage[e.id] : (!bp || e.bp === bp))
    .map(e => ({ e, score: exerciseSearchScore(e, q, st.exerciseAliases?.[e.id]) }))
    .filter(x => Number.isFinite(x.score))
    .sort((a, b) => q ? a.score - b.score : (bp === '★' ? (usage[b.e.id] - usage[a.e.id]) : 0))
    .map(x => x.e)
  const eqFiltered = (profile && !showAll) ? base.filter(e => exAvailable(st, e)) : base
  const eqOpts = equipmentOf(eqFiltered)
  // Drop the equipment filter if the search narrowed it away, so you never hit a dead end.
  const eqOn = eqOpts.includes(eq) ? eq : ''
  const f = eqOn ? eqFiltered.filter(e => e.eq === eqOn) : eqFiltered
  const chosenCount = Object.keys(usage).length
  return <>
    <h3>{options.title ? t(options.title) : t('Add exercise')}</h3>
    {options.subtitle && <div className="muted small" style={{ marginBottom: 10 }}>{t(options.subtitle)}</div>}
    <div className="search"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7" /><path d="m21 21-4.3-4.3" /></svg>
      <input className="input" placeholder={t('Search {0} exercises…', all.length)} value={q} onChange={e => { setQ(e.target.value); setShown(50) }} /></div>
    {profile && <div className="small dim row" style={{ margin: '8px 0 2px', gap: 6, alignItems: 'center' }}>
      <Icon name="dumbbell" style={{ fontSize: 13 }} />
      {showAll ? t('Showing all equipment') : t('Showing what you have in "{0}"', profile.name)}
      <button className="chip nocap" style={{ marginLeft: 'auto', padding: '3px 10px', fontSize: 12 }} onClick={() => setShowAll(v => !v)}>
        {showAll ? t('Filter by "{0}"', profile.name) : t('Show all equipment')}
      </button>
    </div>}
    <div className="chips" style={{ margin: eqOpts.length > 1 ? '10px 0 6px' : '10px 0' }}>
      {chosenCount > 0 && <button className={'chip' + (bp === '★' ? ' on' : '')} onClick={() => { setBp('★'); setEq(''); setShown(50) }}><Icon name="starFill" style={{ fontSize: 12, display: 'inline-block', marginRight: 4, verticalAlign: '-1px' }} />{t('Chosen')} ({chosenCount})</button>}
      <button className={'chip nocap' + (!bp ? ' on' : '')} onClick={() => { setBp(''); setEq(''); setShown(50) }}>{t('All')}</button>
      {BODYPARTS.map(b => <button key={b} className={'chip' + (bp === b ? ' on' : '')} onClick={() => { setBp(b); setEq(''); setShown(50) }}>{t(b)}</button>)}
    </div>
    {eqOpts.length > 1 && <div className="chips" style={{ marginBottom: 10 }}>
      <button className={'chip nocap' + (!eqOn ? ' on' : '')} onClick={() => { setEq(''); setShown(50) }}>{t('Any equipment')}</button>
      {eqOpts.map(x => <button key={x} className={'chip' + (eqOn === x ? ' on' : '')} onClick={() => { setEq(x); setShown(50) }}>{t(x)}</button>)}
    </div>}
    <div className="list">
      {bp !== '★' && <div className="item" onClick={() => customExSheet(null, ex => onPick(ex), q.trim())}>
        <div className="thumb thumb-x"><Icon name="sparkles" /></div>
        <div className="grow"><div className="tt">{t('Create your own exercise')}</div><div className="ss">{t('name + body part, no animation')}</div></div><Icon name="plus" className="chev" />
      </div>}
      {f.slice(0, shown).map(e => <div key={e.id} className="item" onClick={() => onPick(e)}>
        <Thumb ex={e} /><div className="grow"><div className="tt capitalize">{exerciseNameFor(e)}</div><div className="ss capitalize">{t(e.tg || e.bp)} · {t(e.eq)}</div></div>
        {usage[e.id] && <span className="tag acc"><Icon name="starFill" /></span>}<Icon name="plus" className="chev" />
      </div>)}
      {f.length === 0 && bp === '★' && <div className="empty">{t('Nothing chosen yet — add exercises and they’ll show up here.')}</div>}
    </div>
    {f.length > shown && <><div style={{ height: 8 }} /><Button onClick={() => setShown(s => s + 50)}>{t('Show more')}</Button></>}
  </>
}
export const exercisePicker = (onPick, options) => ui().openSheet(close => <ExercisePicker onPick={onPick} close={close} options={options} />)

/* ============================ equipment profiles ============================ */
// Create or edit one profile ("Home", "Gym", ...): a name plus a checklist of what you have.
function EquipmentProfileSheet({ profile, close }) {
  const update = useStore(s => s.update)
  const nameRef = useRef(null)
  const [checked, setChecked] = useState(new Set(profile?.equipment || []))
  const toggle = k => setChecked(s => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const save = () => {
    const name = (nameRef.current.value || '').trim()
    if (!name) { return }
    update(s => {
      s.equipProfiles = s.equipProfiles || []
      const equipment = [...checked]
      if (profile) {
        const p = s.equipProfiles.find(x => x.id === profile.id)
        if (p) { p.name = name; p.equipment = equipment }
      } else {
        const p = newProfile(name); p.equipment = equipment
        s.equipProfiles.push(p)
        if (!s.activeEquipId) s.activeEquipId = p.id
      }
    })
    close()
  }
  return <>
    <h3>{profile ? t('Edit profile') : t('New equipment profile')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t('Name it after where you train — e.g. "Home" or "Gym" — then check what you have there.')}
    </div>
    <TextField aria-label={t('Profile name')} ref={nameRef} defaultValue={profile?.name || ''} placeholder={t('Profile name')} maxLength={40} />
    <div style={{ height: 12 }} />
    <div className="chips choice-grid">
      {ALL_EQUIPMENT.map(k => (
        <button key={k} aria-pressed={checked.has(k)} className={'chip' + (checked.has(k) ? ' on' : '')} onClick={() => toggle(k)}>{t(k)}</button>
      ))}
    </div>
    <div className="dim small" style={{ marginTop: 10 }}>
      {t('Body-weight exercises are always available, in every profile.')}
    </div>
    <div style={{ height: 14 }} /><Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const equipmentProfileSheet = profile => ui().openSheet(close => <EquipmentProfileSheet profile={profile} close={close} />)

/* ============================ exercise config ============================ */
// Progression settings for one exercise (issue #17). Shown inside the config sheet because
// "how does this lift go up" belongs next to sets and reps, not in a separate screen. Left
// on "follow the routine" it inherits, so most people never touch it.
function ProgressionFields({ ex, mode, c, setC, routine, unit }) {
  const options = POLICIES_FOR[mode] || ['off']
  if (options.length < 2) return null
  const inherited = policyFor({ id: ex.id }, routine, mode)
  const active = policyFor({ ...c, id: ex.id }, routine, mode)
  const inc = c.inc > 0 ? c.inc : (mode === 'time' ? 5 : defaultIncrement(ex.id, unit))
  return <>
    <h4 className="sec">{t('Progression')}</h4>
    <div className="sect-b" style={{ marginBottom: 8 }}>
      <SelectRow title={t('Rule')} sheetTitle={t('Progression')} value={c.prog || ''} onChange={v => setC(x => ({ ...x, prog: v || undefined }))}
        options={[{ value: '', label: t('Follow the routine ({0})', t(POLICY_NAME[inherited])) },
          ...options.map(p => ({ value: p, label: t(POLICY_NAME[p]) }))]} />
    </div>
    <div className="small dim" style={{ marginBottom: active === 'off' ? 18 : 10 }}>{t(POLICY_DESC[active])}</div>
    {active !== 'off' && <div className="row cfgrow" style={{ marginBottom: 18 }}>
      {mode === 'time' ? <Stepper label={t('Step (seconds)')} value={inc} step={5} decimal={false} onChange={v => setC(x => ({ ...x, inc: v }))} />
        : <WeightField showLabel label={t('Step ({0})', unit)} unit={unit} value={inc} step={1.25} onChange={v => setC(x => ({ ...x, inc: v }))} />}
    </div>}
  </>
}

function RirRangeFields({ c, setC, role = null, label }) {
  const range = targetRirRangeFor(c, role) || { min: role === 'backoff' ? 2 : 1, max: role === 'backoff' ? 3 : 2 }
  const prefix = role === 'top' ? 'top' : role === 'backoff' ? 'backoff' : 'target'
  const minKey = `${prefix}RirMin`, maxKey = `${prefix}RirMax`
  return <div className="row cfgrow rir-range-fields" style={{ marginBottom: 8 }}>
    <Stepper label={t(label || 'Minimum RIR')} value={range.min} displayValue={effortValue('rir', range.min)} step={0.5} onChange={v => setC(x => {
      const min = Math.max(0, Math.min(10, Math.round(v * 2) / 2)); const old = targetRirRangeFor(x, role) || range
      return { ...x, [minKey]: min, [maxKey]: Math.max(min, old.max) }
    })} />
    <Stepper label={t('Maximum RIR')} value={range.max} displayValue={effortValue('rir', range.max)} step={0.5} onChange={v => setC(x => {
      const max = Math.max(0, Math.min(10, Math.round(v * 2) / 2)); const old = targetRirRangeFor(x, role) || range
      return { ...x, [minKey]: Math.min(old.min, max), [maxKey]: max }
    })} />
  </div>
}

function RepStepper({ cfg, value, onChange, ...props }) {
  return <Stepper {...props} step={1} decimal={false} value={displayReps(value, cfg)} onChange={value => onChange(storedReps(value, cfg))} />
}

function ExConfig({ ex, existing, onSave, onDelete, close, routine, initial }) {
  const st = useStore(s => s.S)
  const cardio = isCardio(ex.id)
  const [c, setC] = useState(existing || initial || defaultConfig(ex.id))
  // Cardio keeps its own duration+speed form; the reps/time choice (issue #16) is offered for
  // everything else, which is where the gap was — planks, hangs, wall sits, loaded carries.
  const mode = cardio ? 'cardio' : modeOf({ ...c, id: ex.id })
  // Both default from the dataset and are then whatever the config says — see isBw.
  const bw = !cardio && isBw({ ...c, id: ex.id })
  const perSide = isPerSide(c)
  const backoffTarget = withBackoffRepsMode(c, st)
  const backoffChoice = c.backoffRepsOverride === true ? c.backoffRepsMode || 'legacy' : ''
  // Keep whatever the other mode already had (sets, weight) and fill only what is missing.
  const setMode = m => setC(x => ({ ...defaultConfig(ex.id, m), ...x, mode: m }))
  const save = () => {
    close()
    const sets = Math.max(1, Math.round(c.sets) || (cardio ? 1 : 3))
    // Only carry progression settings that differ from the inherited default, so a plan file
    // stays readable and "follow the routine" keeps meaning exactly that.
    const prog = {}
    if (c.prog) prog.prog = c.prog
    if (c.inc > 0) prog.inc = c.inc
    // Written only when it differs from what the dataset already says, so a barbell config
    // stays exactly the shape it was before these flags existed.
    // Bodyweight and unilateral execution are mode-independent flags. For timed work `sec`
    // means seconds per side; repsPerSide distinguishes new targets from legacy totals.
    const flags = {}
    if (bw !== isBodyweightEq(ex.id)) flags.bodyweight = bw
    // Free text, e.g. a pyramid's per-set loading ("bar only, +1 plate/side each set") — the
    // sets/reps/weight fields are one flat target and have no room for that on their own.
    // Mode-independent, so it is spread in below rather than folded into `flags`.
    const note = (c.note || '').trim().slice(0, 500)
    const withNote = note ? { note } : {}
    // Only written when there are any, so a plan that never asked for warm-ups keeps the exact
    // shape it had — and reads back as 0 either way (buildSets).
    const warmupSets = Math.max(0, Math.min(MAX_PLANNED_WARMUPS, Math.round(c.warmupSets) || 0))
    const withWarmups = warmupSets ? { warmupSets } : {}
    // Per exercise, one override is enough: rest between work sets. Legacy per-set,
    // warm-up and after-exercise overrides disappear when this exercise is saved.
    // Imported prescriptions carry the source loading/rest rules locally. Editing a target
    // must not drop those rules and unexpectedly adopt this device's global preferences.
    const transferredRules = c.loadingStep > 0 ? Object.fromEntries(['loadingStep', 'warmupRestSec', 'supersetMoveRestSec', 'supersetRoundRestSec'].filter(key => c[key] != null).map(key => [key, c[key]])) : {}
    const restCfg = { ...transferredRules, ...(c.restSec === undefined ? {} : { restSec: Math.max(0, Math.round(c.restSec) || 0) }) }
    if (cardio) onSave({ sets, min: Math.max(1, Math.round(c.min) || 20), speed: Math.max(0, c.speed || 8), ...withNote, ...restCfg })
    else if (mode === 'time') onSave({ sets, mode: 'time', sec: Math.max(1, Math.round(c.sec) || 45), weight: Math.max(0, c.weight || 0), ...flags, ...(perSide ? { side: true, ...(c.repsPerSide ? {repsPerSide:true} : {}) } : {}), ...prog, ...withNote, ...withWarmups, ...restCfg })
    else {
      // Preserve legacy total-rep targets; explicit per-side targets keep the entered count.
      const typed = Math.max(1, Math.round(c.reps) || 10)
      const reps = perSide && !c.repsPerSide ? Math.ceil(typed / 2) * 2 : typed
      const out = { sets, mode: 'reps', reps, weight: Math.max(0, c.weight || 0), ...flags, ...(perSide ? { side: true, ...(c.repsPerSide ? {repsPerSide:true} : {}) } : {}), ...prog, ...withNote, ...withWarmups, ...restCfg }
      out.repRange = repRangeEnabled(c)
      out.repsMin = out.repRange ? Math.min(reps, Math.max(1, Math.round(c.repsMin) || reps)) : reps
      if (out.repRange && (c.strictReps === true || c.strictReps === false)) out.strictReps = c.strictReps
      const sharedRir = targetRirRangeFor(c, null)
      if (sharedRir) { out.targetRirMin = sharedRir.min; out.targetRirMax = sharedRir.max }
      if (c.setScheme === 'topback') {
        out.setScheme = 'topback'
        out.topSets = Math.max(1, Math.round(c.topSets) || 1)
        out.backoffSets = Math.max(1, Math.round(c.backoffSets) || 2)
        out.sets = out.topSets + out.backoffSets
        out.topRepsMin = out.repsMin
        out.topRepsMax = reps
        out.backoffRepsMin = Math.max(1, Math.round(c.backoffRepsMin) || out.repsMin)
        out.backoffRepsMax = Math.max(out.backoffRepsMin, Math.round(c.backoffRepsMax) || reps)
        out.backoffPct = Math.max(1, Math.min(50, Number(c.backoffPct) || 10))
        out.autoBackoffReps = c.autoBackoffReps !== false
        out.backoffRepOffset = backoffRepOffsetFor(c)
        if (c.backoffRepsOverride === true) {
          out.backoffRepsOverride = true
          if (c.backoffRepsMode) out.backoffRepsMode = c.backoffRepsMode
        }
        const topRir = targetRirRangeFor(c, 'top'), backRir = targetRirRangeFor(c, 'backoff')
        if (topRir) { out.topRirMin = topRir.min; out.topRirMax = topRir.max }
        if (backRir) { out.backoffRirMin = backRir.min; out.backoffRirMax = backRir.max }
      }
      if (targetRirRangeFor(out, null) || targetRirRangeFor(out, 'top') || targetRirRangeFor(out, 'backoff')) update(s => { s.effort = 'rir'; delete s.showRir })
      // A ceiling below the working reps would tell you to add a set on day one.
      if (bw && !(out.weight > 0) && c.repsMax > 0) out.repsMax = Math.max(reps, Math.round(c.repsMax))
      // Every set in this exercise becomes a drop-set/rest-pause (buildSets stamps the rows) —
      // decided here, in the plan, not re-decided live each time you train it.
      if (c.intensifier && c.intensifier.type) out.intensifier = c.intensifier
      onSave(withBackoffRepsMode(out, S()))
    }
  }
  return <>
    <h3 className="capitalize">{exerciseNameFor(ex, { entry: existing, routineId: routine?.id })}</h3>
    <Media ex={ex} />
    {/* The same tags the exercise detail sheet shows, secondaries included: choosing what goes
        into a plan is exactly when "what else does this hit" matters, and until now that was
        only visible from the Exercises tab, after the fact. */}
    <div className="row" style={{ gap: 6, flexWrap: 'wrap', margin: '10px 0 14px' }}>
      {cardio && <span className="tag acc"><Icon name="figureRun" />{t('Cardio')}</span>}
      <span className="tag">{t(ex.tg || ex.bp)}</span><span className="tag">{t(ex.eq)}</span>
      {!cardio && (ex.secondaries?.length ? ex.secondaries : smOf(ex)).slice(0, 3)
        .map((s, i) => <span key={i} className="tag dim">{t(s)}</span>)}
    </div>
    {ex.desc && <div className="exnote">{ex.desc}</div>}
    {!cardio && <div style={{ marginBottom: 14 }}>
      <Segmented className="seg-range" value={mode} onChange={setMode}
        options={[{ value: 'reps', label: t('Reps') }, { value: 'time', label: t('Time') }]} />
    </div>}
    {cardio ? (
      <div className="row cfgrow" style={{ marginBottom: 18 }}>
        <Stepper label={t('Intervals')} value={c.sets} step={1} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />
        <Stepper label={t('Minutes')} value={c.min} step={1} decimal={false} onChange={v => setC(x => ({ ...x, min: v }))} />
        <Stepper label={t('Speed (km/h)')} value={c.speed} step={0.5} onChange={v => setC(x => ({ ...x, speed: v }))} />
      </div>
    ) : mode === 'time' ? <>
      <div className="row cfgrow" style={{ marginBottom: 10 }}>
        <Stepper label={t('Sets')} value={c.sets} step={1} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />
        <Stepper label={t('Seconds')} value={c.sec} step={5} decimal={false} onChange={v => setC(x => ({ ...x, sec: v }))} />
      </div>
      <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <WeightField showLabel label={t('Weight ({0})', st.unit)} unit={st.unit} value={c.weight} step={defaultIncrement(ex.id, st.unit)} onChange={v => setC(x => ({ ...x, weight: v }))} />
      </div>
    </> : <>
      <div className="row cfgrow" style={{ marginBottom: !bw ? 10 : 18 }}>
        {/* Rest-pause always trains as exactly two rows — a warm-up at this rep count, then one
            rest-pause work set — so "Sets" has nothing left to mean and only invites a mismatch. */}
        {c.intensifier?.type !== 'restpause' && c.setScheme !== 'topback' &&
          <Stepper label={t('Sets')} value={c.sets} step={1} decimal={false} onChange={v => setC(x => ({ ...x, sets: v }))} />}
        <RepStepper cfg={c} label={t('Reps')} value={c.reps} onChange={v => setC(x => ({ ...x, reps: v }))} />
      </div>
      {/* On bodyweight work the weight stepper is the click #32 is about, so it is not here
          until there is a belt to describe — see the added-weight row below. */}
      {!bw && <div className="row cfgrow" style={{ marginBottom: 18 }}>
        <WeightField showLabel label={t('Weight ({0})', st.unit)} unit={st.unit} value={c.weight} step={defaultIncrement(ex.id, st.unit)} onChange={v => setC(x => ({ ...x, weight: v }))} />
      </div>}
    </>}
    {c.intensifier?.type === 'restpause' && <div className="small dim" style={{ marginTop: -10, marginBottom: 18 }}>
      {t('Rest-pause always trains as one warm-up set at this rep count, then one rest-pause work set — "Sets" is not used.')}
    </div>}
    {/* Planned warm-ups: the session used to start at the work weight and you added every
        warm-up by hand, every time. Rest-pause is excluded because it builds its own warm-up
        row, and cardio because an interval plan has no load to ramp. */}
    {!cardio && c.intensifier?.type !== 'restpause' && <>
      <div className="row cfgrow" style={{ marginBottom: 6 }}>
        <Stepper label={t('Warm-up sets')} value={c.warmupSets || 0} step={1} decimal={false}
          onChange={v => setC(x => ({ ...x, warmupSets: Math.max(0, Math.min(MAX_PLANNED_WARMUPS, Math.round(v) || 0)) }))} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {(c.warmupSets || 0) > 0
          ? t('Added before your work sets and left out of volume, records and progression. Each one closes half the gap to the work weight — you can still change any of them mid-session.')
          : t('Ramp-up sets added before the work sets, so you do not have to add them by hand each session.')}
      </div>
    </>}
    {mode === 'time' && !bw && <div className="small dim" style={{ marginBottom: 18 }}>
      {t('A timer runs while you hold the set. Leave the weight at 0 for bodyweight holds.')}
    </div>}
    {/* ---------- bodyweight + per side (issues #31/#32/#33) ---------- */}
    {!cardio && <div className="sect-b" style={{ marginBottom: 8 }}>
      <Row icon="figureStrength" iconTint="var(--acc)" title={t('Bodyweight')}
        subtitle={bw ? t('No weight to enter — just log the reps.') : t('Ask for a weight on every set.')}>
        <Switch checked={bw} onChange={v => setC(x => ({ ...x, bodyweight: v, weight: v ? 0 : x.weight }))} />
      </Row>
      {(mode === 'reps' || mode === 'time') && <Row icon="shuffle" iconTint="var(--blue)" title={t(mode === 'time' ? 'Time per side' : 'Reps per side')}
        subtitle={mode === 'time' ? t('{0} seconds on the left, then {0} seconds on the right.', c.sec || 0) : perSide ? t('Reps stay the same for each side. Confirm both sides to complete the set.') : t('For lunges, single-arm rows and the like.')}>
        {/* New per-side targets retain the entered prescription and mark its semantics. */}
        <Switch checked={perSide} onChange={v => setC(x => ({ ...displayRepConfig(x), side: v || undefined, repsPerSide: v ? true : undefined }))} />
      </Row>}
    </div>}
    {/* A stepper is too wide to sit in a list row next to a label — it squeezes the text to
        one word per line — so added weight gets the same full-width treatment as sets and
        reps, with its explanation underneath. */}
    {bw && <>
      <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <WeightField showLabel label={t('Added ({0})', st.unit)} unit={st.unit} value={c.weight || 0} step={weightStepFor(st.unit)}
          onChange={v => setC(x => ({ ...x, weight: v }))} />
      </div>
      <div className="small dim" style={{ marginBottom: 18 }}>
        {t('For dips or pull-ups with a belt. Progression then follows the weight.')}
      </div>
    </>}
    {/* The rep ceiling only means something when there is no load to add instead. */}
    {mode === 'reps' && bw && !(c.weight > 0) && <div className="row cfgrow" style={{ marginBottom: 18 }}>
      <RepStepper cfg={c} label={t('Top of the range')} value={c.repsMax || 0} step={1} decimal={false}
        onChange={v => setC(x => ({ ...x, repsMax: v }))} />
    </div>}
    {mode === 'reps' && bw && !(c.weight > 0) && <div className="small dim" style={{ marginTop: -10, marginBottom: 18 }}>
      {c.repsMax > 0
        ? t('Reps climb to {0}, then a set is added and the reps start over. At {1} sets it asks you to add weight instead.', displayReps(c.repsMax, c), MAX_BW_SETS)
        : t('Reps climb by one whenever every set was clean. Set a ceiling to add sets instead of reps forever.')}
    </div>}
    {mode === 'reps' && c.setScheme !== 'topback' && <>
      <h4 className="sec">{t('Drop-set / rest-pause')}</h4>
      <div className="sect-b" style={{ marginBottom: 8 }}>
        <SelectRow title={t('Intensifier')} sheetTitle={t('Intensifier')} value={c.intensifier?.type || ''}
          onChange={v => setC(x => ({
            ...x,
            intensifier: !v ? undefined : v === 'dropset'
              ? { type: 'dropset', count: x.intensifier?.count || 1, pct: x.intensifier?.pct || 20 }
              // The activation set's own reps are whatever "Reps" above already says — a
              // rest-pause plan only adds two new numbers: the total extra reps wanted past
              // it, and the rest between the bursts that total gets split into.
              : { type: 'restpause', totalReps: x.intensifier?.totalReps || x.reps || 8, restSec: x.intensifier?.restSec || st.restPauseSec || 15 },
          }))}
          options={[
            { value: '', label: t('None') },
            { value: 'dropset', label: t('Drop-set') },
            { value: 'restpause', label: t('Rest-pause') },
          ]} />
      </div>
      {c.intensifier?.type === 'dropset' && <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <Stepper label={t('Drops')} value={c.intensifier.count} step={1} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, count: Math.max(1, v) } }))} />
        <Stepper label={t('Weight drop (%)')} value={c.intensifier.pct} step={5} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, pct: Math.max(5, v) } }))} />
      </div>}
      {c.intensifier?.type === 'restpause' && <div className="row cfgrow" style={{ marginBottom: 8 }}>
        <RepStepper cfg={c} label={t('Rest-pause reps')} value={c.intensifier.totalReps} step={1} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, totalReps: Math.max(1, v) } }))} />
        <Stepper label={t('Rest (s)')} value={c.intensifier.restSec} step={5} decimal={false}
          onChange={v => setC(x => ({ ...x, intensifier: { ...x.intensifier, restSec: Math.max(5, v) } }))} />
      </div>}
      {c.intensifier?.type && <div className="small dim" style={{ marginTop: -2, marginBottom: 18 }}>
        {c.intensifier.type === 'dropset'
          ? t('Every set becomes a drop-set: after the main set, {0} drop(s) with no rest, each about {1}% lighter.', c.intensifier.count, c.intensifier.pct)
          : t('Every set becomes rest-pause: {0} reps to start, then {1} more split into short bursts, {2}s rest before each, roughly halving each time.', c.reps || 0, c.intensifier.totalReps, c.intensifier.restSec)}
      </div>}
    </>}
    <h4 className="sec">{t('Rest')}</h4>
    <div className="sect-b" style={{ marginBottom: 8 }}>
      <Row icon="timer" iconTint="var(--orange)" title={t('Custom rest')}
        subtitle={c.restSec === undefined ? t('Uses the routine or general rest time.') : t('Use a different rest time for this exercise.')}>
        <Switch checked={c.restSec !== undefined} onChange={enabled => setC(x => {
          if (!enabled) { const { restSec, afterRestSec, warmupRestSec, setRestSec, ...rest } = x; return rest }
          return { ...x, restSec: x.restSec ?? routine?.restSec ?? st.restSec }
        })} />
      </Row>
    </div>
    {c.restSec !== undefined && <div className="row cfgrow" style={{ marginBottom: 18 }}>
      <Stepper label={t('Between sets (s)')} value={c.restSec} step={15} decimal={false}
        onChange={v => setC(x => ({ ...x, restSec: Math.max(0, v) }))} />
    </div>}
    {mode === 'reps' && <>
      <h4 className="sec">{t('Rep range')}</h4>
      <div className="sect-b" style={{ marginBottom: repRangeEnabled(c) ? 8 : 18 }}>
        <Row icon="target" iconTint="var(--blue)" title={t('Use rep range')} subtitle={t('Show a minimum and maximum instead of one exact target.')}>
          <Switch checked={repRangeEnabled(c)} onChange={enabled => setC(x => enabled
            ? { ...x, repRange: true, repsMin: Math.min(x.reps || 10, x.repsMin || Math.max(1, (x.reps || 10) - (perSide && !c.repsPerSide ? 4 : 2))) }
            : { ...x, repRange: false, repsMin: x.reps, strictReps: undefined })} />
        </Row>
      </div>
      {repRangeEnabled(c) && <>
        <div className="row cfgrow" style={{ marginBottom: 8 }}>
          <RepStepper cfg={c} label={t('Minimum reps')} value={c.repsMin || c.reps || 1}
            onChange={v => setC(x => ({ ...x, repRange: true, repsMin: Math.min(x.reps || v, Math.max(1, v)) }))} />
          <RepStepper cfg={c} label={t('Maximum reps')} value={c.reps || 10}
            onChange={v => setC(x => ({ ...x, repRange: true, reps: Math.max(x.repsMin || 1, v) }))} />
        </div>
        <div className="sect-b" style={{ marginBottom: 18 }}>
        <SelectRow title={t('Strict reps')} sheetTitle={t('Strict reps')} value={c.strictReps == null ? '' : String(c.strictReps)}
          onChange={v => setC(x => ({ ...x, strictReps: v === '' ? undefined : v === 'true' }))}
          options={[{ value: '', label: t('Follow app setting') }, { value: 'true', label: t('Keep reps inside the range') }, { value: 'false', label: t('Allow reps outside the range') }]} />
        </div>
      </>}
      <h4 className="sec">{t('Set structure')}</h4>
      <div className="sect-b" style={{ marginBottom: c.setScheme === 'topback' ? 8 : 18 }}>
        <Row icon="list" iconTint="var(--orange)" title={t('Top + Back-off')} subtitle={t('Configure both set groups here before training.')}>
          <Switch checked={c.setScheme === 'topback'} onChange={enabled => setC(x => {
            if (enabled) {
              const next = { ...x, setScheme: 'topback', intensifier: undefined }
              const rr = targetRirRangeFor(x, null)
              if (rr) { next.topRirMin = rr.min; next.topRirMax = rr.max; next.backoffRirMin = rr.min; next.backoffRirMax = rr.max }
              delete next.targetRir; delete next.targetRirMin; delete next.targetRirMax
              return next
            }
            const next = { ...x, setScheme: undefined }
            const rr = targetRirRangeFor(x, 'top') || targetRirRangeFor(x, 'backoff')
            if (rr) { next.targetRirMin = rr.min; next.targetRirMax = rr.max }
            delete next.topRir; delete next.topRirMin; delete next.topRirMax; delete next.backoffRir; delete next.backoffRirMin; delete next.backoffRirMax
            return next
          })} />
        </Row>
      </div>
      {c.setScheme === 'topback' && <>
        <div className="row cfgrow" style={{ marginBottom: 8 }}>
          <Stepper label={t('Top sets')} value={c.topSets || 1} step={1} decimal={false} onChange={v => setC(x => ({ ...x, topSets: Math.max(1, v) }))} />
        </div>
        <div className="row cfgrow" style={{ marginBottom: 8 }}>
          <Stepper label={t('Back-off sets')} value={c.backoffSets || 2} step={1} decimal={false} onChange={v => setC(x => ({ ...x, backoffSets: Math.max(1, v) }))} />
          <Stepper label={t('Load reduction (%)')} value={c.backoffPct || 10} step={5} decimal={false} onChange={v => setC(x => ({ ...x, backoffPct: Math.max(1, Math.min(50, v)) }))} />
        </div>
        {c.weight > 0 && (() => {
          const previewBackoff = backoffWeightFor(c.weight, c, loadingStepFor({ ...c, id: ex.id }, st.unit))
          return previewBackoff != null ? <div className="small muted" style={{ marginBottom: 8 }}>
            {t('Top: {0} → Back-off: {1} (−{2}%)', `${fmtWeight(c.weight)} ${st.unit}`, `${fmtWeight(previewBackoff)} ${st.unit}`, c.backoffPct || 10)}
          </div> : null
        })()}
        <div className="sect-b" style={{ marginBottom: 8 }}><Row icon="repeat" iconTint="var(--blue)" title={t('Automatic back-off reps')} subtitle={t('Back-off reps follow the latest Top Set.')}>
          <Switch checked={c.autoBackoffReps !== false} onChange={v => setC(x => ({ ...x, autoBackoffReps: v }))} />
        </Row></div>
        {c.autoBackoffReps !== false ? <>
          <div className="sect-b" style={{ marginBottom: 8 }}>
            <SelectRow title={t('Back-off repetitions')} sheetTitle={t('Back-off repetitions')} value={backoffChoice}
              onChange={value => setC(current => {
                const next = { ...current }
                if (!value) { delete next.backoffRepsOverride; delete next.backoffRepsMode; delete next.backoffRepOffset }
                else { next.backoffRepsOverride = true; if (value !== 'legacy') next.backoffRepsMode = value }
                return next
              })}
              options={[{ value: '', label: t('Follow app setting') }, { value: 'same', label: t('Same reps') }, { value: 'increased', label: t('Increased reps') },
                ...(backoffChoice === 'legacy' ? [{ value: 'legacy', label: `+${displayReps(backoffRepOffsetFor(c), c)} ${t('Reps')}` }] : [])]} />
          </div>
          <div className="small muted" style={{ marginBottom: 8 }}>
            {t('Back-off repetitions')}: {backoffTarget.backoffRepsMode ? t(backoffTarget.backoffRepsMode === 'same' ? 'Same reps' : 'Increased reps') : `+${displayReps(backoffRepOffsetFor(backoffTarget), backoffTarget)} ${t('Reps')}`}. {t('Same reps uses the Top Set range. Increased reps adds 2 to both limits.')}
          </div>
        </> : <div className="row cfgrow" style={{ marginBottom: 8 }}>
          <RepStepper cfg={c} label={t('Back-off min reps')} value={c.backoffRepsMin || c.repsMin || c.reps || 1} step={1} decimal={false} onChange={v => setC(x => ({ ...x, backoffRepsMin: Math.max(1, v) }))} />
          <RepStepper cfg={c} label={t('Back-off max reps')} value={c.backoffRepsMax || c.reps || 10} step={1} decimal={false} onChange={v => setC(x => ({ ...x, backoffRepsMax: Math.max(x.backoffRepsMin || 1, v) }))} />
        </div>}
      </>}
      <div className="sect-b" style={{ marginTop: 12, marginBottom: 18 }}>
        <Row icon="target" iconTint="var(--purple)" title={t('RIR target')} subtitle={t('Optional. TGym compares your logged RIR with this target.') }>
          <Switch checked={c.setScheme === 'topback' ? !!(targetRirRangeFor(c, 'top') || targetRirRangeFor(c, 'backoff')) : !!targetRirRangeFor(c, null)} onChange={v => setC(x => {
            if (x.setScheme === 'topback') return { ...x, topRir: undefined, backoffRir: undefined, topRirMin: v ? 1 : undefined, topRirMax: v ? 2 : undefined, backoffRirMin: v ? 2 : undefined, backoffRirMax: v ? 3 : undefined }
            return { ...x, targetRir: undefined, targetRirMin: v ? 1 : undefined, targetRirMax: v ? 2 : undefined }
          })} />
        </Row>
        {c.setScheme !== 'topback' && targetRirRangeFor(c, null) && <div style={{ padding: '0 12px 12px' }}><RirRangeFields c={c} setC={setC} /></div>}
        {c.setScheme === 'topback' && targetRirRangeFor(c, 'top') && <div style={{ padding: '0 12px' }}><RirRangeFields c={c} setC={setC} role="top" label="Top Set RIR" /></div>}
        {c.setScheme === 'topback' && targetRirRangeFor(c, 'backoff') && <div style={{ padding: '0 12px 12px' }}><RirRangeFields c={c} setC={setC} role="backoff" label="Back-off RIR" /></div>}
      </div>
    </>}
    <ProgressionFields ex={ex} mode={mode} c={c} setC={setC} routine={routine} unit={st.unit} />
    <textarea className="input" rows={3} maxLength={500} style={{ marginBottom: 18 }}
      placeholder={t('Note (optional) — loading cues, "bar only then +1 plate/side each set", anything worth remembering here')}
      value={c.note || ''} onChange={e => setC(x => ({ ...x, note: e.target.value }))} />
    <Button variant="primary" onClick={save}>{existing ? t('Save') : t('Add to routine')}</Button>
    {ex.custom && <><div style={{ height: 8 }} /><Button icon="pencil" onClick={() => { close(); customExSheet(ex) }}>{t('Edit or delete this exercise')}</Button></>}
    {onDelete && <><div style={{ height: 8 }} /><Button variant="danger" onClick={() => { close(); onDelete() }}>{t('Remove from routine')}</Button></>}
  </>
}
export const exConfigSheet = (ex, existing, onSave, onDelete, routine, initial) => ui().openSheet(close => <ExConfig ex={ex} existing={existing} initial={initial} onSave={onSave} onDelete={onDelete} routine={routine} close={close} />)

/* ============================ glyph picker ============================ */
// Grouped by what the glyph means for a training day, so picking one is a scan
// of four short rows rather than a hunt through twenty loose icons.
export const glyphPicker = (current, onPick) => {
  const cur = glyphOf(current)
  return ui().openSheet(close => <>
    <h3>{t('Pick an icon')}</h3>
    {GLYPH_GROUPS.map(g => (
      <div key={g.key} style={{ marginBottom: 14 }}>
        <div className="sect-t" style={{ padding: '0 2px 7px' }}>{t(g.key)}</div>
        <div className="glyph-grid">
          {g.items.map(n => (
            <button key={n} className={'glyph-cell' + (n === cur ? ' on' : '')}
              onClick={() => { close(); onPick(n) }} aria-label={n}>
              <Icon name={n} />
            </button>
          ))}
        </div>
      </div>
    ))}
    <div style={{ height: 4 }} />
  </>)
}

/* ============================ share / print / import a plan ============================ */
export const planToolsSheet = ({ mode = 'import' } = {}) => {
  let sheet
  const onSaving = saving => sheet?.lock(saving)
  sheet = ui().openSheet(close => <RoutineExchange close={close} mode={mode} onSaving={onSaving} />)
  return sheet
}

function PlanTools({ close }) {
  const st = useStore(s => s.S)
  const user = useStore(s => s.user)
  const fileRef = useRef(null)
  const hasRoutines = (st.routines || []).some(r => r.ex && r.ex.length)

  const exportFile = async () => {
    const bundle = buildPlanBundle(st, user?.name ? t('{0}’s plan', user.name) : '')
    const json = JSON.stringify(bundle, null, 2)
    const name = 'framegym-plan-' + todayISO() + '.json'
    if (MOBILE) { try { await shareExport(json, name) } catch (e) { /* dismissed */ } close(); return }
    const blob = new Blob([json], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.click(); URL.revokeObjectURL(a.href)
    close(); toast(t('Plan file saved — send it to a friend'))
  }
  const pickFile = ev => {
    const f = ev.target.files[0]; ev.target.value = ''; if (!f) return
    const rd = new FileReader()
    rd.onload = () => {
      try { const bundle = parsePlan(rd.result); close(); planImportSheet(bundle) }
      catch (e) { toast(t('Import failed: {0}', e.message)) }
    }
    rd.readAsText(f)
  }

  return <>
    <h3>{t('Share your plan')}</h3>
    <div className="muted small" style={{ marginBottom: 16 }}>{t('Send your routines to a friend, or put your week on paper.')}</div>
    <Button variant="primary" icon="upload" onClick={exportFile} disabled={!hasRoutines}>{t('Export plan file')}</Button>
    <div className="dim small" style={{ margin: '7px 2px 0', lineHeight: 1.4 }}>{t('A small file another TGym user can import — routines only, none of your workouts or weigh-ins.')}</div>
    {!MOBILE && <>
      <div style={{ height: 12 }} />
      <Button variant="tinted" icon="download" onClick={() => { close(); printPlan(st, user?.name || '') }} disabled={!hasRoutines}>{t('Print / Save as PDF')}</Button>
      <div className="dim small" style={{ margin: '7px 2px 0', lineHeight: 1.4 }}>{t('A clean one-page-per-plan printout — no exercise ever splits across a page.')}</div>
    </>}
    {!hasRoutines && <div className="dim small" style={{ margin: '12px 2px 0' }}>{t('Add an exercise to a routine first — an empty plan has nothing to share.')}</div>}
    <h4 className="sec">{t('Got a plan from a friend?')}</h4>
    <Button variant="ghost" icon="folder" onClick={() => fileRef.current?.click()}>{t('Import a plan file')}</Button>
    <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
  </>
}

export const planImportSheet = bundle => ui().openSheet(close => <PlanImport bundle={bundle} close={close} />)

function PlanImport({ bundle, close }) {
  const [schedule, setSchedule] = useState(false)
  const apply = () => {
    update(s => mergePlan(s, bundle, { schedule }))
    close()
    toast(t('Added {0} routines to your plan', bundle.routineCount))
    nav('/plan')
  }
  return <>
    <h3>{bundle.name ? t('Import “{0}”', bundle.name) : t('Import this plan')}</h3>
    <div className="muted small" style={{ marginBottom: 14 }}>
      {t(bundle.routineCount === 1 ? '{0} routine' : '{0} routines', bundle.routineCount)}
      {' · ' + exCount(bundle.exerciseCount)}
      {bundle.scheduledDays > 0
        ? ' · ' + t(bundle.scheduledDays === 1 ? 'scheduled on {0} day' : 'scheduled on {0} days', bundle.scheduledDays)
        : ''}
    </div>
    <div className="dim small" style={{ marginBottom: 14, lineHeight: 1.4 }}>{t('These are added as new routines — nothing you already have is changed.')}</div>
    {bundle.dropped > 0 && <div className="small" style={{ color: 'var(--yellow)', marginBottom: 14, lineHeight: 1.4 }}>
      {t(bundle.dropped === 1
        ? '{0} exercise in the file isn’t in your library and was left out.'
        : '{0} exercises in the file aren’t in your library and were left out.', bundle.dropped)}
    </div>}
    {bundle.scheduledDays > 0 && <div className="row between" style={{ padding: '10px 2px', borderTop: '1px solid var(--sep)', borderBottom: '1px solid var(--sep)', marginBottom: 16, gap: 12 }}>
      <div><div className="tt" style={{ fontSize: 15 }}>{t('Use this weekly schedule')}</div><div className="small dim">{t('Replaces your current Mon–Sun assignments.')}</div></div>
      <Switch checked={schedule} onChange={setSchedule} />
    </div>}
    <Button variant="primary" onClick={apply}>{t('Add to my plan')}</Button>
    <div style={{ height: 8 }} />
    <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
  </>
}

/* ============================ day override / assign ============================ */
function DayOverride({ iso, close }) { return <ScheduleEditor iso={iso} close={close}/> }
export const dayOverrideSheet = iso => ui().openSheet(close => <DayOverride iso={iso} close={close} />)
function DayAssign({ day, close }) { return <ScheduleEditor day={day} close={close}/> }
export const dayAssignSheet = day => ui().openSheet(close => <DayAssign day={day} close={close} />)

function StreakProfileAvatar({ name, photo }) {
  const [failedPhoto, setFailedPhoto] = useState(null)
  return <span className="streak-profile-avatar">{name ? name.split(/\s+/).slice(0,2).map(part=>[...part][0]).join('').toLocaleUpperCase() : <Icon name="person"/>}{photo&&photo!==failedPhoto&&<img src={photo} alt={t('Profile photo')} onError={()=>setFailedPhoto(photo)}/>}</span>
}

function StreakDetail() {
  const st = useStore(s => s.S)
  const change = useStore(s => s.update)
  const now = useLocalNow()
  const streak = trainingStreak(st, now)
  const [showAllRecent, setShowAllRecent] = useState(false)
  const [profileControlsOpen, setProfileControlsOpen] = useState(false)
  const profileControlsId = useId()
  const recent = loggedWorkouts(st).filter(hasWorkoutActivity).sort((a,b) => (b.d || '').localeCompare(a.d || '') || Number(b.start || b.end || 0) - Number(a.start || a.end || 0))
  const shownRecent = showAllRecent ? recent : recent.slice(0,5)
  const profileName = st.profile?.name?.trim()
  const profileToggle = { 'aria-label':t('Profile visibility'), 'aria-expanded':profileControlsOpen, 'aria-controls':profileControlsOpen ? profileControlsId : undefined, onClick:()=>setProfileControlsOpen(open=>!open) }
  const heading = <div className="streak-calendar-heading">
    {st.streakCalendarShowProfile && profileName && <div className="streak-profile-identity"><button type="button" className="streak-profile-name" {...profileToggle} aria-label={`${profileName}, ${t('Profile visibility')}`} title={profileName}>{profileName}</button></div>}
    <div className="streak-profile-summary">
      {st.streakCalendarShowProfile && <button type="button" className="streak-profile" {...profileToggle}><StreakProfileAvatar name={profileName} photo={st.profile?.photo}/></button>}
      <div className={'streak-hero compact streak-main streak-' + streakTier(streak.current)} data-streak-state={streak.state} aria-label={`${t('Training streak')}: ${streak.current}`}>
        <StreakFlame value={streak.current} />
        <div className="streak-number">{streak.current}</div>
      </div>
    </div>
  </div>
  return <>
    {(!st.streakCalendarShowProfile || profileControlsOpen) && <div className="streak-profile-tools" id={profileControlsId}><button type="button" className="iconbtn" aria-pressed={!!st.streakCalendarShowProfile} aria-label={t(st.streakCalendarShowProfile ? 'Hide profile' : 'Show profile')} title={t(st.streakCalendarShowProfile ? 'Hide profile' : 'Show profile')} onClick={()=>{change(s=>{s.streakCalendarShowProfile=!s.streakCalendarShowProfile});setProfileControlsOpen(false)}}><Icon name="person"/></button></div>}
    <ZoomCalendar S={st} streakView streakHeading={heading} levels={['week','month','months']} onDay={iso => { const rows = recent.filter(w => w.d === iso); if (rows.length) workoutDetailSheet(rows[0]) }} />
    <StreakStatus streak={streak} className="small muted" />
    <p className="small muted">{t('Completed training days, counted once per day. Scheduled rest days preserve the streak.')}</p>
    <div className="tiles" style={{ margin: '14px 0' }}>
      <div className="tile"><div className="l">{t('Best streak')}</div><div className="v">{streak.best}</div></div>
      <div className="tile"><div className="l">{t('Total training days')}</div><div className="v">{streak.rows.filter(row=>row.status==='completed').length}</div></div>
    </div>
    <section className="streak-recent-workouts" aria-label={t('Recent workouts')}>
      <h4 className="sec">{t('Recent workouts')}</h4>
      {recent.length ? <div className="list">{shownRecent.map((workout,index) => <button type="button" className="item recent-streak-item" key={workout.id || `${workout.d}-${index}`} data-workout-id={workout.id} onClick={() => workoutDetailSheet(workout)}><span className="lrow-i" style={{color:'var(--green)'}}><Icon name="checkCircle" /></span><div className="grow recent-streak-row"><div className="tt">{fmtDate(workout.d,true)}<span className="recent-routine-name">{workout.name || st.routines.find(r=>r.id===workout.routineId)?.name || ''}</span></div></div><Icon name="chevronRight" /></button>)}</div> : <div className="muted small">{t('No workouts yet')}</div>}
      {!showAllRecent && recent.length > 5 && <Button className="recent-show-more" onClick={() => setShowAllRecent(true)}>{t('Show more')}</Button>}
    </section>
  </>
}
export const streakDetailSheet = () => ui().openSheet(() => <StreakDetail />)

/* ============================ InBody history ============================ */
const INBODY_FIELDS = [
  ['weight', 'Weight', 'kg'], ['skeletalMuscle', 'Skeletal muscle mass', 'kg'], ['bodyFatMass', 'Body fat mass', 'kg'],
  ['bodyFatPct', 'Body fat percentage', '%'], ['bmi', 'BMI', ''], ['visceralFat', 'Visceral fat level', ''],
  ['bodyWater', 'Total body water', 'L'], ['protein', 'Protein', 'kg'], ['minerals', 'Minerals', 'kg'],
  ['bmr', 'Basal metabolic rate', 'kcal'], ['score', 'InBody score', ''],
]

const parseInBodyText = text => {
  const clean = String(text || '').replace(/,/g, '.')
  const patterns = {
    weight: /(?:weight|peso)\D{0,18}(\d{2,3}(?:\.\d+)?)/i,
    skeletalMuscle: /(?:skeletal muscle mass|masa muscular esquel[eé]tica|smm)\D{0,18}(\d{1,3}(?:\.\d+)?)/i,
    bodyFatMass: /(?:body fat mass|masa de grasa corporal)\D{0,18}(\d{1,3}(?:\.\d+)?)/i,
    bodyFatPct: /(?:percent body fat|body fat percentage|porcentaje de grasa|pbf)\D{0,18}(\d{1,2}(?:\.\d+)?)/i,
    bmi: /(?:bmi|imc)\D{0,12}(\d{1,2}(?:\.\d+)?)/i,
    visceralFat: /(?:visceral fat level|nivel de grasa visceral)\D{0,18}(\d{1,2}(?:\.\d+)?)/i,
    bodyWater: /(?:total body water|agua corporal total|tbw)\D{0,18}(\d{1,3}(?:\.\d+)?)/i,
    protein: /(?:protein|prote[ií]na)\D{0,12}(\d{1,2}(?:\.\d+)?)/i,
    minerals: /(?:minerals|mineral(?:es)?)\D{0,12}(\d{1,2}(?:\.\d+)?)/i,
    bmr: /(?:basal metabolic rate|metabolismo basal|bmr)\D{0,18}(\d{3,4})/i,
    score: /(?:inbody score|puntuaci[oó]n inbody)\D{0,12}(\d{1,3})/i,
  }
  return Object.fromEntries(Object.entries(patterns).map(([key, re]) => [key, Number(clean.match(re)?.[1]) || null]).filter(([, value]) => value != null))
}

function InBodyHistory() {
  const st = useStore(s => s.S), change = useStore(s => s.update)
  const rows = [...(st.inbody || [])].sort((a, b) => a.d.localeCompare(b.d))
  const [range, setRange] = useState(90)
  const [adding, setAdding] = useState(false)
  const [date, setDate] = useState(todayISO())
  const [values, setValues] = useState({})
  const [image, setImage] = useState('')
  const [scanning, setScanning] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const draftId = useRef(uid())
  const cutoff = range ? Date.now() - range * 86400000 : 0
  const shown = rows.filter(r => !cutoff || new Date(r.d + 'T12:00:00').getTime() >= cutoff)
  const first = shown[0], last = shown.at(-1)
  const trendClass = (key, before, after) => {
    if (before === after || ['weight', 'bodyWater', 'protein', 'minerals', 'bmr'].includes(key)) return ''
    if (key === 'bmi') return Math.abs(after - 22) < Math.abs(before - 22) ? 'better' : 'worse'
    const lowerIsBetter = ['bodyFatMass', 'bodyFatPct', 'visceralFat'].includes(key)
    return (lowerIsBetter ? after < before : after > before) ? 'better' : 'worse'
  }
  const scan = async file => {
    if (!file) return
    if (file.size > 8_000_000) { toast(t('Image must be smaller than 8 MB')); return }
    setScanning(true)
    let bitmap
    try {
      bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas'), max = 1500, scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.round(bitmap.width * scale); canvas.height = Math.round(bitmap.height * scale)
      canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      let encoded = canvas.toDataURL('image/jpeg', .76)
      for (const quality of [.65,.5,.35]) {
        if(encoded.length <= 700000) break
        encoded = canvas.toDataURL('image/jpeg',quality)
      }
      if(encoded.length > 700000) throw new Error('Image too large')
      setImage(encoded)
      if ('TextDetector' in window) {
        const blocks = await new window.TextDetector().detect(bitmap).catch(()=>[])
        const parsed = parseInBodyText(blocks.map(b => b.rawValue).join('\n'))
        setValues(v => ({ ...v, ...parsed })); toast(Object.keys(parsed).length ? t('{0} InBody values detected. Review them before saving.', Object.keys(parsed).length) : t('No values were detected. Enter them manually while viewing the attached image.'))
      } else toast(t('Automatic text recognition is not available on this phone. The image was attached for manual entry.'))

    } catch { toast(t('The image could not be read. Try another photo.')) }
    finally { bitmap?.close?.(); setScanning(false) }
  }
  const save = async () => {
    const parsed = parseMetrics(values, INBODY_FIELDS)
    if (!validMeasurementDate(date, todayISO()) || !parsed) { toast(t('Check the date and highlighted values.')); return }
    if (!image && !Object.values(parsed).some(v=>v>0)) { toast(t('Enter at least one InBody value')); return }
    setSaving(true)
    try {
      change(s => { s.inbody = upsertBodyRecord(s.inbody, {...editing?.record,id:editing?.record.id || draftId.current,d:date,t:editing?.record.t || Date.now(),...parsed,image}, editing?.index ?? -1) })
      await useStore.getState().flushPersistence()
      setAdding(false); setValues({}); setImage(''); toast(t('InBody result saved'))
    } catch { toast(t('Could not save. Check available storage and try again.')) }
    finally { setSaving(false) }
  }
  if (adding) return <><div className="row between inbody-header"><div><div className="eyebrow">TGym · {t('Progress')}</div><h3>{t(editing ? 'Edit InBody result' : 'Add InBody result')}</h3></div><Button size="sm" disabled={scanning || saving} onClick={() => setAdding(false)}>{t('Cancel')}</Button></div>
    <div className="inbody-date card"><Icon name="calendar" /><label><span>{t('Measurement date')}</span><input className="input" type="date" max={todayISO()} value={date} onChange={e => setDate(e.target.value)} /></label></div>
    <div className="inbody-import card"><div className="inbody-import-copy"><b>{t('InBody report')}</b><span>{t('Attach a photo to keep the original report with this measurement.')}</span></div><Button icon="photo" disabled={scanning} onClick={() => document.getElementById('inbody-image')?.click()}>{scanning ? t('Reading image…') : t('Attach report')}</Button></div><input id="inbody-image" type="file" accept="image/*" capture="environment" hidden onChange={e => { void scan(e.target.files?.[0]); e.target.value='' }} />
    {image && <img className="inbody-preview" src={image} alt="InBody" />}
    <div className="inbody-section-title"><span>{t('Measurements')}</span><small>{t('Enter the values shown on your report.')}</small></div><MetricFields values={values} onChange={setValues} groups={[
      ['Body composition', INBODY_FIELDS.slice(0,4)], ['Metabolism', [INBODY_FIELDS[4],INBODY_FIELDS[5],INBODY_FIELDS[9],INBODY_FIELDS[10]]], ['Water and nutrients',INBODY_FIELDS.slice(6,9)],
    ]} /><div style={{ height: 12 }} /><Button variant="primary" disabled={scanning || saving} onClick={save}>{t('Save InBody result')}</Button></>
  return <><div className="row between inbody-header"><div><div className="eyebrow">TGym · {t('Stats')}</div><h3>{t('InBody history')}</h3></div><Button size="sm" icon="plus" onClick={() => { setEditing(null); draftId.current=uid(); setDate(todayISO()); setValues({}); setImage(''); setAdding(true) }}>{t('Add')}</Button></div>
    <Segmented value={range} onChange={setRange} options={[{ value: 30, label: '30d' }, { value: 90, label: '90d' }, { value: 180, label: '6m' }, { value: 0, label: t('All') }]} />
    {first && last && first !== last && <div className="card inbody-compare"><div className="small dim">{fmtDate(first.d, true)} → {fmtDate(last.d, true)}</div>{INBODY_FIELDS.filter(([key]) => first[key] != null && last[key] != null).map(([key, label, unit]) => { const delta = Math.round((last[key] - first[key]) * 10) / 10, trend = trendClass(key, first[key], last[key]); return <div className="row between" key={key}><span>{t(label)}</span><b className={trend}>{delta > 0 ? '+' : ''}{(unit === 'kg' || unit === 'lb' ? fmtWeight : fmtNum)(delta)} {unit}{trend && <small> · {t(trend === 'better' ? 'Improved' : 'Moved away from target')}</small>}</b></div> })}</div>}
    {shown.length ? <div className="list inbody-list">{[...shown].reverse().map(r => <button type="button" className="item" key={r.id || st.inbody.indexOf(r)} onClick={() => { setEditing({record:r,index:st.inbody.indexOf(r)}); draftId.current=uid(); setDate(r.d); setValues(Object.fromEntries(INBODY_FIELDS.map(([k]) => [k, r[k]]))); setImage(r.image || ''); setAdding(true) }}><span className="lrow-i"><Icon name="person" /></span><div className="grow"><div className="tt">{fmtDate(r.d, true)}</div><div className="ss">{[r.weight && `${fmtWeight(r.weight)} kg`, r.skeletalMuscle && `${t('Muscle')} ${fmtWeight(r.skeletalMuscle)} kg`, r.bodyFatPct && `${t('Body fat')} ${fmtNum(r.bodyFatPct)}%`].filter(Boolean).join(' · ')}</div></div><Icon name="chevronRight" /></button>)}</div> : <div className="empty">{t('No InBody results in this period')}</div>}
    <div className="small dim" style={{ marginTop: 10 }}>{t('Changes are descriptive. InBody conditions such as hydration and meal timing can affect each reading.')}</div></>
}
export const inBodySheet = () => ui().openSheet(() => <InBodyHistory />)

/* ============================ workout detail ============================ */
function WorkoutDetail({ w: original, close }) {
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const w=st.workouts.find(row=>row.id===original.id)||original
  const historyUnit=historyResultUnit(null,null,w,st)
  const bodyweightUnit=historyResultUnit({unit:w.bwUnit||w.bodyweightUnit},null,w,st)
  const [duration,setDuration]=useState(()=>String(Math.round(workoutElapsedMs(original)/6000)/10))
  const [durationError,setDurationError]=useState('')
  // The session note is editable here rather than only at the finish sheet: what you want to
  // record about a session is often clearer once you have looked at what you actually did.
  const [note, setNote] = useState(w.note || '')
  const [editing, setEditing] = useState(false)
  const [draftEntries, setDraftEntries] = useState(() => JSON.parse(JSON.stringify(w.entries || [])))
  const [historySaving,setHistorySaving]=useState(false),[historyError,setHistoryError]=useState('')
  const editBaseline=useRef(null),savingHistory=useRef(false),historyMounted=useRef(true)
  useEffect(()=>{historyMounted.current=true;return()=>{historyMounted.current=false}},[])
  const beginEdit=()=>{
    editBaseline.current=JSON.stringify(w);setDraftEntries(JSON.parse(JSON.stringify(w.entries||[])));setNote(w.note||'');setHistoryError('');setEditing(true)
  }
  const commitEdits=async()=>{
    if(savingHistory.current)return
    savingHistory.current=true;setHistorySaving(true);setHistoryError('')
    try{
      update(s=>{
        const rec=s.workouts.find(x=>x.id===w.id)
        if(!rec||JSON.stringify(rec)!==editBaseline.current)throw Object.assign(new Error('history_changed'),{code:'history_changed'})
        rec.entries=JSON.parse(JSON.stringify(draftEntries));const text=note.trim().slice(0,NOTE_MAX)
        if(text)rec.note=text;else delete rec.note
        rec.vol=workoutVolume(rec)
      })
      // Primary persistence succeeded. Retain that revision for an idempotent retry
      // if the native mirror fails, while rejecting any later external edit.
      editBaseline.current=JSON.stringify(useStore.getState().S.workouts.find(row=>row.id===w.id))
      await useStore.getState().flushPersistence()
      if(historyMounted.current){setEditing(false);toast(t('Workout updated'))}
    }catch(error){
      if(historyMounted.current)setHistoryError(t(error.code==='history_changed'?'This workout changed while you were editing. Cancel and reopen it before saving.':'Could not save. Check available storage and try again.'))
    }finally{savingHistory.current=false;if(historyMounted.current)setHistorySaving(false)}
  }
  const saveEdits = () => {
    if(savingHistory.current)return
    confirmSheet({ title: t('Save history changes?'), message: t('This updates the selected workout record. The change can only be reversed by restoring a backup.'), confirmText: t('Save changes'), onConfirm:()=>{void commitEdits()} })
  }
  return <>
    <h3>{w.name}</h3>
    {['inactivity','abandoned','auto_completed'].includes(w.finishReason)&&<div className="card"><p>{t('Auto-ended at {0}',clockAt(w.end))}</p><label>{t('Duration (minutes)')}<input className="input" type="number" min="0.1" step="0.1" value={duration} onChange={e=>setDuration(e.target.value)}/></label>{durationError&&<p role="alert">{durationError}</p>}<Button onClick={()=>{const corrected=correctWorkoutDuration(w,duration);if(!corrected){setDurationError(t('Enter a valid duration ending before now.'));return}update(s=>{const i=s.workouts.findIndex(row=>row.id===w.id);if(i>=0)s.workouts[i]=corrected});setDurationError('');toast(t('Workout updated'))}}>{t('Save duration')}</Button></div>}
    <ActivityMetrics workout={st.workouts.find(row=>row.id===w.id) || w} />
    {['inactivity','abandoned','auto_completed'].includes(w.finishReason) && w.resumeSnapshot && !st.active && <Button onClick={()=>{update(s=>resumeAutoFinished(s,w.id));close();nav('/workout')}}>{t('Continue in a new session')}</Button>}
    <div className="muted small" style={{ marginBottom: 12 }}>{[fmtDate(w.d, true), ...(Number(w.end) > Number(w.start) ? [clockAt(w.start) + '–' + clockAt(w.end)] : []), ...durPart(workoutElapsedMs(w)), ...(!w.activity || w.activity.preservesWorkout ? [fmtVol(w.vol, historyUnit)] : []), ...(w.bw ? [fmtWeight(w.bw) + ' ' + bodyweightUnit] : [])].join(' · ')}</div>
    <fieldset className="workout-history-fields" disabled={historySaving}>
    {!editing && (!w.activity || w.activity.preservesWorkout) && w.entries?.length > 0 && <p className="history-exercise-hint">{t('Tap the expand icon, hold for 0.5 seconds or press Enter to view sets.')}</p>}
    {(w.activity && !w.activity.preservesWorkout ? [] : editing ? draftEntries : w.entries || []).map((e, i) => {
      const ex = historyExercise(st,e)
      if (!editing) return <HistoryExerciseRow key={i} entry={e} workout={w} pr={w.prs?.includes(e.id)}/>
      return <div key={i} className="row" style={{ marginBottom: 12, alignItems: 'flex-start' }}>
        {ex && <Thumb ex={ex} />}
        <div className="grow"><div className="tt capitalize" style={{ fontWeight: 600 }}>{exerciseNameFor(ex || e, { state:st, entry: e, routineId: w.routineId })} {w.prs && w.prs.includes(e.id) && <span className="pr"><Icon name="trophy" />PR</span>}</div>
          {e.substitutedFor && <div className="small dim">{t('Substituted for {0}', exerciseNameFor(exOr(e.substitutedFor), { state:st, routineId: w.routineId }))}</div>}
          <div className="workout-edit-sets">{(e.sets || []).map((set, si) => <div className="workout-edit-set" key={si}>
            <div className="edit-set-number">{t('Set')} {si + 1}</div>
{modeForSet(set,e.target) === 'cardio' ? <><label><span>{t('Duration (min)')}</span><NumberField value={set.min} decimal={false} onChange={v => setDraftEntries(rows => rows.map((row, ri) => ri !== i ? row : { ...row, sets: row.sets.map((x, xi) => xi === si ? { ...x, min: v } : x) }))} /></label><label><span>{t('Speed (km/h)')}</span><NumberField value={set.speed} onChange={v => setDraftEntries(rows => rows.map((row, ri) => ri !== i ? row : { ...row, sets: row.sets.map((x, xi) => xi === si ? { ...x, speed: v } : x) }))} /></label></> : <><div><WeightField showLabel label={t('Weight ({0})', historyResultUnit(set,e,w,st))} unit={historyResultUnit(set,e,w,st)} value={set.w || 0} onChange={v => setDraftEntries(rows => rows.map((row, ri) => ri !== i ? row : { ...row, sets: row.sets.map((x, xi) => xi === si ? { ...x, w: v } : x) }))} /></div><label><span>{modeForSet(set,e.target) === 'time' ? t('Seconds') : t('Reps')}</span><NumberField value={modeForSet(set,e.target) === 'time' ? set.sec ?? set.seconds ?? set.durationSec ?? 0 : displayReps(set.r ?? 0, e.target)} decimal={false} onChange={v => setDraftEntries(rows => rows.map((row, ri) => ri !== i ? row : { ...row, sets: row.sets.map((x, xi) => xi === si ? { ...x, ...(modeForSet(x,row.target) === 'time' ? { sec: v } : { r: storedReps(v, e.target) }) } : x) }))} /></label></>}
          </div>)}</div>
          {e.note && <div className="small dim" style={{ marginTop: 3 }}>
            {e.notePin && <Icon name="flag" style={{ fontSize: 12, marginRight: 4, verticalAlign: '-1px', color: 'var(--yellow)' }} />}{e.note}
          </div>}</div>
      </div>
    })}
    <div className="small muted" style={{ margin: '4px 0 6px' }}>{t('Session note')}</div>
    <textarea className="input" rows={2} maxLength={NOTE_MAX} value={note} disabled={!editing}
      placeholder={t('How the session went as a whole.')}
      onChange={e => setNote(e.target.value)} />
    <div style={{ height: 10 }} />
    {historyError&&<p role="alert" className="history-exercise-save-error">{historyError}</p>}
    {editing ? <div className="row" style={{ gap: 8 }}><Button variant="primary" style={{ flex: 1 }} onClick={saveEdits}>{t('Save changes')}</Button><Button style={{ flex: 1 }} onClick={() => { setDraftEntries(JSON.parse(JSON.stringify(w.entries || []))); setNote(w.note || ''); setHistoryError('');setEditing(false) }}>{t('Cancel')}</Button></div> : <Button icon="pencil" onClick={() => w.activity?.source === 'manual' ? (close(), openActivityEditor({existing:w})) : beginEdit()}>{t('Edit workout')}</Button>}
    </fieldset>
    <div style={{ height: 14 }} />
    <Button variant="danger" disabled={historySaving} onClick={() => confirmSheet({ title: t('Delete workout?'), message: t('This removes it from your history for good.'), confirmText: t('Delete'), danger: true, onConfirm: () => { update(s => { s.workouts = s.workouts.filter(x => x.id !== w.id) }); close(); toast(t('Workout deleted')) } })}>{t('Delete workout')}</Button>
  </>
}
export const workoutDetailSheet = w => ui().openSheet(close => <WorkoutDetail w={w} close={close} />)

/* ============================ calendar ============================ */
export function ZoomCalendar({ S: st, onDay, initialLevel = 'week', initialAnchor, exporting = false, includeMeasurements = true, levels = ['week', 'month', 'months', 'years'], editable = false, streakView = false, streakHeading, compactNavigation = false, datePicker = false, selectedDate, onSelectDate, markedDates = [] }) {
  const [level, setLevel] = useState(initialLevel)
  const [anchor, setAnchor] = useState(() => initialAnchor ? new Date(initialAnchor) : new Date())
  const [selected, setSelected] = useState(selectedDate || todayISO())
  const pickerAnchor = useRef({ date: selectedDate, explicit: !!initialAnchor })
  useEffect(() => {
    if (!datePicker || !selectedDate) return
    setSelected(selectedDate)
    if (!pickerAnchor.current.explicit || pickerAnchor.current.date !== selectedDate) setAnchor(new Date(selectedDate + 'T12:00:00'))
    pickerAnchor.current = { date: selectedDate, explicit: true }
  }, [datePicker, selectedDate])
  const recordedDates = useMemo(() => new Set(markedDates), [markedDates])
  const now = useLocalNow(), today = isoOf(now)
  const clockKey = `${today}|${now.getTimezoneOffset()}|${localTZ()}`
  // All scales reuse one authoritative activity snapshot and one date-state cache.
  const activity = useMemo(() => datePicker ? { today, trackedSince:today, dates:new Set() } : calendarActivity(st, now), [st, clockKey, datePicker])
  const trackedSince = activity.trackedSince
  const { byDay, dayState } = useMemo(() => {
    if (datePicker) return { byDay:{}, dayState:() => ({ status:'rest', workouts:[], measurements:[], planned:false }) }
    const byDay = {}, context = { start: trackedSince, workouts: {} }, cache = new Map()
    for (const workout of st.workouts) (byDay[workout.d] ||= []).push(workout)
    for (const workout of loggedWorkouts(st).filter(hasWorkoutActivity)) (context.workouts[workout.d] ||= []).push(workout)
    return { byDay, dayState: iso => {
      if (!cache.has(iso)) cache.set(iso, calendarDay(st, iso, now, context))
      return cache.get(iso)
    } }
  }, [st, clockKey, trackedSince, datePicker])
  const shift = dir => setAnchor(a => {
    const d = new Date(a); d.setHours(12,0,0,0)
    if (level === 'week') d.setDate(d.getDate() + dir * 7)
    else if (level === 'month') { d.setDate(1); d.setMonth(d.getMonth() + dir) }
    else { d.setDate(1); d.setMonth(0); d.setFullYear(d.getFullYear() + dir * (level === 'years' ? 12 : 1)) }
    return d
  })
  const selectDay = iso => { setSelected(iso); if (datePicker) onSelectDate?.(iso); else if ((byDay[iso] || []).length) onDay?.(iso) }
  const dateCell = (iso, { mini = false, showRoutine = false } = {}) => {
    const state = datePicker ? { status: '', workouts: [], measurements: [] } : dayState(iso), workout = state.workouts.at(-1), visual = calendarState(datePicker ? 'rest' : state.status)
    const routine = datePicker ? null : st.routines.find(r => r.id === effectiveRoutineId(st, iso))
    const name = datePicker || state.status === 'untracked' ? '' : workout?.name || routine?.name || ''
    const deload = !datePicker && calendarDeload(st, iso), isToday = iso === today, future = iso > today
    const attributes = {
      'data-date': iso, 'data-status': datePicker ? undefined : state.status, 'data-active': datePicker ? undefined : activity.dates.has(iso), 'data-future': future,
      'data-recorded': datePicker ? recordedDates.has(iso) : undefined,
      'aria-label': datePicker ? `${fmtDate(iso, true, true)}${recordedDates.has(iso) ? ', ' + t('Nutrition') : ''}${isToday ? ', ' + t('Today') : ''}` : `${fmtDate(iso, true, true)}, ${name}, ${t(visual.label)}${isToday ? ', ' + t('Today') : ''}${future ? ', ' + t('Future dates') : ''}${streakView && iso===trackedSince ? ', '+t('Tracking start') : ''}${!mini && state.measurements.length ? ', ' + t('Measurement reminder') : ''}`,
      'aria-current': isToday ? 'date' : undefined,
      'aria-pressed': datePicker && !mini ? iso === selected : undefined,
      style: datePicker ? undefined : calendarVisualStyle(state.status),
      title: datePicker ? iso : `${iso}, ${t(visual.label)}${deload ? ', ' + t('Deload week') : ''}`,
      className: `calendar-date ${mini ? 'zoomcal-mini-cell' : 'zoomcal-day'} ${state.status}${deload ? ' deload' : ''}${isToday ? ' today' : ''}${iso === selected ? ' selected' : ''}`,
    }
    const trackingMarker=!datePicker&&streakView&&!exporting&&iso===trackedSince ? <span className="calendar-tracking-marker" data-tracking-start={trackedSince} aria-hidden="true" style={{'--tracking-fill':TRACKING_START_MARKER.fill,'--tracking-border':TRACKING_START_MARKER.border}}/> : null
    if (mini) return <i key={iso} {...attributes} role="img"><b className="zoomcal-mini-day" aria-hidden="true">{Number(iso.slice(-2))}</b>{trackingMarker}</i>
    return <div key={iso} className="zoomcal-day-wrap">
      <button {...attributes} onClick={() => selectDay(iso)}><b>{Number(iso.slice(-2))}</b>{trackingMarker}{(!exporting && includeMeasurements && state.measurements.length > 0) && <span className="measurement-calendar-dot" aria-label={t('Measurement reminder')}>•</span>}</button>
      {(!exporting && !datePicker && showRoutine) && <span className="zoomcal-routine" title={name}>{name}</span>}
    </div>
  }
  const weekdayHeaders = mini => ['Mo','Tu','We','Th','Fr','Sa','Su'].map(day => <small key={day} className={mini ? 'zoomcal-mini-weekday' : undefined} aria-hidden={mini || undefined}>{t(day)}</small>)
  const monthMap = month => <span className="zoomcal-mini-month">{!streakView&&weekdayHeaders(true)}{Array.from({length:month.offset},(_,i)=><i key={'e'+i} className="placeholder" aria-hidden="true"/>)}{month.days.map(iso=>dateCell(iso,{mini:true}))}</span>
  let body, title, periodStart, periodEnd
  if (level === 'week') {
    const start = new Date(anchor); start.setHours(12,0,0,0); start.setDate(start.getDate() - ((start.getDay()+6)%7))
    periodStart = isoOf(start); periodEnd = isoOf(new Date(start.getFullYear(),start.getMonth(),start.getDate()+6))
    title = `${fmtDate(periodStart,false,true)} – ${fmtDate(periodEnd,false,true)}`
    body = <div className="zoomcal-week">{Array.from({length:7},(_,i)=>{
      const date=new Date(start); date.setDate(start.getDate()+i)
      return <div className="zoomcal-week-column" key={i}><small>{t(['Mo','Tu','We','Th','Fr','Sa','Su'][i])}</small>{dateCell(isoOf(date),{showRoutine:true})}</div>
    })}</div>
  } else if (level === 'month') {
    const y=anchor.getFullYear(), m=anchor.getMonth(), month=calendarMonth(y,m)
    periodStart=month.start; periodEnd=month.end; title=`${t(MONTHS_LONG[m])} ${y}`
    body=<div className="zoomcal-month">{weekdayHeaders(false)}{Array.from({length:month.offset},(_,i)=><i className="zoomcal-month-placeholder" aria-hidden="true" key={'e'+i}/>)}{month.days.map(iso=>dateCell(iso))}</div>
  } else if (level === 'months') {
    const y=anchor.getFullYear(); title=String(y); periodStart=`${y}-01-01`; periodEnd=`${y}-12-31`
    body=<div className="zoomcal-periods months">{MONTHS_LONG.map((name,m)=>{
      const month=calendarMonth(y,m), count=calendarActivityCount(activity,month.start,month.end)
      return <button key={name} className="zoomcal-month-card" data-month={month.start.slice(0,7)} data-active-days={datePicker ? undefined : count} aria-label={`${t(name)} ${y}${datePicker ? '' : ', '+t('Active days')+': '+count}. ${t('Zoom in')}`} onClick={()=>{setAnchor(new Date(y,m,1,12));setLevel('month')}}><span className="zoomcal-period-head"><b>{t(name)}</b>{!datePicker&&<em>{count}</em>}</span>{monthMap(month)}</button>
    })}</div>
  } else {
    const y=Math.floor(anchor.getFullYear()/12)*12; title=`${y}–${y+11}`; periodStart=`${y}-01-01`; periodEnd=`${y+11}-12-31`
    body=<div className="zoomcal-periods years">{Array.from({length:12},(_,i)=>y+i).map(year=>{
      const count=calendarActivityCount(activity,`${year}-01-01`,`${year}-12-31`)
      return <button key={year} data-active-days={datePicker ? undefined : count} aria-label={`${year}${datePicker ? '' : ', '+t('Active days')+': '+count}. ${t('Zoom in')}`} onClick={()=>{setAnchor(new Date(year,0,1,12));setLevel('months')}}><span className="zoomcal-period-head"><b>{year}</b>{!datePicker&&<em>{count}</em>}</span><span className="zoomcal-mini-year">{Array.from({length:12},(_,m)=>{
        const month=calendarMonth(year,m), active=datePicker ? [...recordedDates].some(iso=>iso>=month.start&&iso<=month.end) : calendarActivityCount(activity,month.start,month.end)>0
        return <i key={m} style={calendarVisualStyle(active?'completed':'rest')}/>
      })}</span></button>
    })}</div>
  }
  const zi=levels.indexOf(level), activeCount=calendarActivityCount(activity,periodStart,periodEnd)
  const selectedState=dayState(selected), selectedWorkout=selectedState.workouts.at(-1)
  const visibleStart=new Date(anchor); visibleStart.setDate(visibleStart.getDate()-(visibleStart.getDay()+6)%7)
  const isDeloadVisible=!datePicker&&level==='week'&&Array.from({length:7},(_,i)=>{const date=new Date(visibleStart);date.setDate(date.getDate()+i);return calendarDeload(st,isoOf(date))}).some(Boolean)
  const exportCalendar = () => ui().openSheet(close=><CalendarExport S={st} anchor={anchor} close={close}/>)
  const viewOptions=[{value:'week',label:t('Week')},{value:'month',label:t('Month')},{value:'months',label:t('Year')},...(compactNavigation ? [{value:'years',label:t('Years')}] : [])].filter(option=>levels.includes(option.value))
  const visiblePeriod = level==='week' ? compactNavigation ? `${fmtDate(periodStart)} – ${fmtDate(periodEnd)}` : `${Number(periodStart.slice(-2))}-${Number(periodEnd.slice(-2))}` : level==='month' ? t(MONTHS_LONG[anchor.getMonth()]) : title
  const openView=()=>ui().openSheet(close=><><h3>{t('Calendar view')}</h3><div className="sect-b" role="radiogroup" aria-label={t('Calendar view')}>{viewOptions.map(option=><button type="button" className="lrow tap" role="radio" aria-checked={level===option.value} key={option.value} onClick={()=>{setLevel(option.value);close()}}><span className="lrow-m"><span className="lrow-t">{option.label}</span></span>{level===option.value&&<Icon name="check" className="lrow-k"/>}</button>)}</div></>)
  const periodCount=!datePicker&&<div className="zoomcal-period-active" data-active-days={activeCount} data-period-start={periodStart} data-period-end={periodEnd}><strong aria-label={`${t('Active days')}: ${activeCount}`}>{activeCount}</strong></div>
  const trackingVisible=!datePicker&&trackedSince>=periodStart&&trackedSince<=periodEnd
  const trackingCaption=!streakView&&trackingVisible&&<div className="zoomcal-tracking-start" data-tracking-start={trackedSince} style={{'--tracking-fill':TRACKING_START_MARKER.fill,'--tracking-border':TRACKING_START_MARKER.border}}><i aria-hidden="true"/><span>{t('Tracking since {0}',fmtDate(trackedSince,true,true))}</span></div>
  const legend=!datePicker&&<div className="zoomcal-legend">
    {isDeloadVisible&&<span><i className="deload"/>{t('Deload Week')}</span>}
    {calendarLegend().map(visual=><span key={visual.status} data-legend={visual.status}><i aria-hidden="true" className={visual.status} style={calendarVisualStyle(visual.status)}/>{t(visual.label)}</span>)}
    {streakView&&trackingVisible&&<span data-legend="tracking-start"><i className="calendar-tracking-key" aria-hidden="true" style={{background:TRACKING_START_MARKER.fill,borderColor:TRACKING_START_MARKER.border}}/>{t('Tracking start')}</span>}
  </div>
  return <div className={'zoomcal' + (streakView ? ' streak-calendar' : '') + (compactNavigation ? ' compact-navigation' : '') + (datePicker ? ' date-picker' : '')} data-level={level} data-tour={streakView ? 'streak-calendar' : undefined}>
    {streakView&&streakHeading}
    {!streakView&&!compactNavigation&&<div className="zoomcal-toolbar">{!exporting&&<Segmented value={level==='years'?'months':level} onChange={setLevel} options={viewOptions}/>}<div className="zoomcal-scale"><button className="iconbtn" aria-label={t('Zoom out')} title={t('Zoom out')} disabled={zi>=levels.length-1} onClick={()=>setLevel(levels[zi+1])}><Icon name="minus"/></button><button className="iconbtn" aria-label={t('Zoom in')} title={t('Zoom in')} disabled={zi<=0} onClick={()=>setLevel(levels[zi-1])}><Icon name="plus"/></button></div></div>}
    {compactNavigation&&trackingCaption}
    <div className="zoomcal-nav"><button className="iconbtn" aria-label={t('Prev')} onClick={()=>shift(-1)}><Icon name="chevronLeft"/></button>{streakView||compactNavigation ? <div className="zoomcal-period-heading"><button type="button" className="zoomcal-period-picker" aria-label={`${t('Calendar view')}: ${viewOptions.find(option=>option.value===level)?.label || t('Year')}, ${title}`} aria-haspopup="dialog" onClick={openView}><b>{visiblePeriod}</b><Icon name="chevronDown"/></button>{periodCount}</div> : <div className="zoomcal-title"><b>{title}</b></div>}<button className="iconbtn" aria-label={t('Next')} onClick={()=>shift(1)}><Icon name="chevronRight"/></button></div>
    {!streakView&&!compactNavigation&&periodCount}
    {!compactNavigation&&trackingCaption}
    {body}
    {streakView&&!exporting&&!datePicker ? <details className="zoomcal-key"><summary>{t('Calendar key')}<Icon name="chevronDown"/></summary>{legend}</details> : legend}
    {!exporting&&streakView&&selectedState.planned&&<div className="zoomcal-streak-muscles"><Button size="sm" onClick={()=>routineMuscleSheet(effectiveRoutineId(st,selected))}>{t('Muscles trained')}</Button></div>}
    {!exporting&&!datePicker&&!streakView&&(level==='week'||level==='month')&&<div className={`zoomcal-selection ${selectedState.status}`} style={calendarVisualStyle(selectedState.status)}><div><b>{fmtDate(selected,true)}</b>{selectedState.status!=='untracked'&&<span>{selectedWorkout?.name||st.routines.find(r=>r.id===effectiveRoutineId(st,selected))?.name||t(calendarState(selectedState.status).label)}</span>}</div>{selectedWorkout&&<Icon name="chevronRight"/>}</div>}
    {!exporting&&!datePicker&&!streakView&&<DailyPlan date={selected} compact onStart={selected===today?startFlow:undefined}/>}
    {!exporting&&!datePicker&&editable&&<div className="zoomcal-schedule-actions"><Button size="sm" onClick={()=>dayOverrideSheet(selected)}>{t('Edit schedule')}</Button>{nextDailyRoutine(st,selected)&&<Button size="sm" onClick={()=>startFlow(nextDailyRoutine(st,selected).id)}>{t('Start workout')}</Button>}</div>}
    {!exporting&&!datePicker&&!streakView&&<div className="zoomcal-actions-row">
      {includeMeasurements&&selectedState.measurements.map(reminder=><Button key={reminder.id} size="sm" onClick={()=>openMeasurementEntry(reminder.metric)}>{t(reminder.label)}</Button>)}
      {selectedState.planned&&<Button size="sm" onClick={()=>routineMuscleSheet(effectiveRoutineId(st,selected))}>{t('Muscles trained')}</Button>}
    </div>}
    {!exporting&&!datePicker&&<div className="zoomcal-export-wrap"><Button className="calendar-export-button" icon="download" onClick={exportCalendar}>{t('Export Calendar')}</Button></div>}
    {datePicker&&(selected!==today||today<periodStart||today>periodEnd)&&<div className="zoomcal-picker-today"><Button size="sm" onClick={()=>{setAnchor(new Date(now));selectDay(today)}}>{t('Back to today')}</Button></div>}
  </div>
}

function Calendar({ start, close }) {
  const st = useStore(s => s.S)
  const [cur, setCur] = useState(() => { const d = start ? new Date(start) : new Date(); d.setDate(1); return d })
  const y = cur.getFullYear(), mo = cur.getMonth()
  const byDay = {}
  st.workouts.forEach(w => (byDay[w.d] = byDay[w.d] || []).push(w))
  const startOffset = (new Date(y, mo, 1).getDay() + 6) % 7
  const daysIn = new Date(y, mo + 1, 0).getDate()
  const monthWs = st.workouts.filter(w => w.d.startsWith(y + '-' + String(mo + 1).padStart(2, '0')))
  const monthVol = monthWs.reduce((a, w) => a + (w.vol || 0), 0)
  const monthMs = monthWs.reduce((a, w) => a + workoutElapsedMs(w), 0)
  const cells = []
  for (let i = 0; i < startOffset; i++) cells.push(<div key={'e' + i} />)
  for (let d = 1; d <= daysIn; d++) {
    const iso = y + '-' + String(mo + 1).padStart(2, '0') + '-' + String(d).padStart(2, '0')
    const ws = byDay[iso], effId = effectiveRoutineId(st, iso), ovr = st.dayPlan[iso] !== undefined
    const isDeload = deloadStatus(st, iso).active
    const dotCls = ws ? 'done' : ovr && effId ? 'ovr' : effId ? 'plan' : ''
    cells.push(<button key={d} className={'cal-d' + (ws ? ' has' : '') + (isDeload ? ' deload' : '') + (iso === todayISO() ? ' today' : '')} title={isDeload ? t('Deload week') : undefined} onClick={() => {
      if (!ws) { close(); dayOverrideSheet(iso); return }
      if (ws.length === 1) { close(); workoutDetailSheet(ws[0]); return }
      close(); ui().openSheet(c2 => <><h3>{fmtDate(iso, true)}</h3><div className="list">{ws.map(w => <WorkoutRow key={w.id} w={w} onClick={() => { c2(); workoutDetailSheet(w) }} />)}</div></>)
    }}><span>{d}</span><i className={dotCls} /></button>)
  }
  return <>
    <div className="row between" style={{ marginBottom: 2 }}>
      <button className="iconbtn" onClick={() => setCur(new Date(y, mo - 1, 1))} aria-label="Previous month"><Icon name="chevronLeft" /></button>
      <h3 style={{ margin: 0 }}>{t(MONTHS_LONG[mo])} {y}</h3>
      <button className="iconbtn" onClick={() => setCur(new Date(y, mo + 1, 1))} aria-label="Next month"><Icon name="chevronRight" /></button>
    </div>
    <div className="small muted" style={{ textAlign: 'center' }}>{monthWs.length ? `${t(monthWs.length === 1 ? '{0} workout' : '{0} workouts', monthWs.length)} · ${fmtDur(monthMs)} · ${fmtVol(monthVol, st.unit)}` : t('No workouts this month')}</div>
    <div className="cal-grid">{['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(l => <div key={l} className="cal-h">{t(l)}</div>)}{cells}</div>
    <div className="cal-legend">
      <span><i style={{ background: 'var(--acc)' }} />{t('Trained')}</span>
      <span><i style={{ background: 'var(--label-3)' }} />{t('Planned')}</span>
      <span><i style={{ background: 'var(--orange)' }} />{t('Rescheduled')}</span>
      {st.deload?.on && <span><i style={{ background: 'var(--purple)' }} />{t('Deload')}</span>}
    </div>
    <div className="small dim" style={{ textAlign: 'center', marginTop: 10 }}>{t('Tap a trained day for details · tap any other day to plan a session')}</div>
  </>
}
export const calendarSheet = start => ui().openSheet(close => <Calendar start={start} close={close} />)

function HomeCalendarSheet({ start, close }) {
  const S = useStore(s => s.S)
  return <>
    <h3>{t('Training calendar')}</h3>
    <ZoomCalendar S={S} initialAnchor={start} editable levels={['week', 'month', 'months']} onDay={iso => {
      const rows = S.workouts.filter(w => w.d === iso)
      if (rows.length === 1) { close(); workoutDetailSheet(rows[0]) }
      else if (rows.length) { close(); calendarSheet(iso) }
    }} />
  </>
}
export const homeCalendarSheet = start => ui().openSheet(close => <HomeCalendarSheet start={start} close={close} />)

function ActivityHistory({ close }) {
  const st = useStore(s => s.S)
  const openDay = iso => {
    const rows = st.workouts.filter(w => w.d === iso)
    if (rows.length === 1) { close(); workoutDetailSheet(rows[0]) }
    else if (rows.length) { close(); calendarSheet(iso) }
  }
  return <div className="workout-history-calendar"><h3>{t('Workout calendar')}</h3>
    <ZoomCalendar S={st} onDay={openDay} compactNavigation />
  </div>
}
export const activityHistorySheet = () => ui().openSheet(close => <ActivityHistory close={close} />)

const clockAt = timestamp => new Date(timestamp).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })
const clockMinutes = minutes => new Date(2000, 0, 1, 0, minutes).toLocaleTimeString(dateLocale(), { hour: 'numeric', minute: '2-digit' })

function SessionTiming() {
  const st = useStore(s => s.S)
  const [showAllRecent, setShowAllRecent] = useState(false)
  const summary = sessionTimingSummary(statisticsState(st).workouts)
  const recent = [...summary.sessions].reverse()
  const shownRecent = showAllRecent ? recent : recent.slice(0,3)
  const points = summary.sessions.map(w => ({ t: w.start, d: w.d, y: Math.round(w.durationMs / 60000), note: w.name }))
  return <><h3 className="times-title">{t('Training times and duration')}</h3>
    {!summary.sessions.length ? <div className="muted small">{t('Finish a timed workout to see these statistics.')}</div> : <>
      <div className="tiles times-metrics">
        <div className="tile"><div className="l">{t('Average duration')}</div><div className="v" >{fmtDur(summary.averageMs)}</div></div>
        <div className="tile"><div className="l">{t('Usual start time')}</div><div className="v" >{clockMinutes(summary.usualStartMinutes)}</div></div>
        <div className="tile"><div className="l">{t('Shortest')}</div><div className="v" >{fmtDur(summary.shortest.durationMs)}</div></div>
        <div className="tile"><div className="l">{t('Longest')}</div><div className="v" >{fmtDur(summary.longest.durationMs)}</div></div>
      </div>
      <h4 className="sec">{t('Duration trend')}</h4><div className="chart"><LineChart points={points} h={150} unit="min" color="var(--blue)" /></div>
      <h4 className="sec">{t('Recent session times')}</h4>
      <div className="list recent-session-times" data-tour="session-times">{shownRecent.map(w => <button type="button" className="item" key={w.id || w.start} data-workout-id={w.id} onClick={() => workoutDetailSheet(w)}>
        <span className="lrow-i"><Icon name="clock" /></span><div className="grow"><div className="tt">{w.name}</div><div className="ss">{fmtDate(w.d, true)} · {clockAt(w.start)}–{clockAt(w.end)}</div></div><span className="tag nocap">{fmtDur(w.durationMs)}</span>
      </button>)}</div>
      {!showAllRecent && recent.length > 3 && <Button className="recent-show-more" onClick={() => setShowAllRecent(true)}>{t('Show more')}</Button>}
      <div className="small dim" style={{ marginTop: 10 }}>{t('Only completed, unique sessions with valid recorded durations are included. Long sessions are not excluded just for their length.')}</div>
    </>}
  </>
}
export const sessionTimingSheet = () => ui().openSheet(() => <SessionTiming />)

/* shared small workout row (used in lists) */
export function WorkoutRow({ w, onClick }) {
  const st = useStore(s => s.S)
  const glyph = glyphOf((st.routines.find(r => r.id === w.routineId) || {}).emoji)
  return <button type="button" className="item" onClick={onClick}>
    <span className="lrow-i" style={{ width: 34, height: 34, borderRadius: 8, fontSize: 19 }}><Icon name={glyph} /></span>
    <div className="grow"><div className="tt">{w.name}</div>
      <div className="ss">{[fmtDate(w.d, true), ...durPart(workoutElapsedMs(w)), ...(w.activity && !w.activity.preservesWorkout ? [w.activity.distanceKm!=null ? fmtNum(w.activity.distanceKm)+' km' : null, w.activity.source==='manual'?t('Manual'):'Health Connect'].filter(Boolean) : [t('{0} sets', setsDone(w)), fmtVol(w.vol, historyResultUnit(null,null,w,st))])].join(' · ')}</div></div>
    {w.prs && w.prs.length > 0 && <span className="pr"><Icon name="trophy" />{w.prs.length} PR</span>}
    <Icon name="chevronRight" className="chev" />
  </button>
}

/* ============================ workout lifecycle ============================ */
let startingWorkoutDecision = null
export function returnToTrainingSheet({ status, onContinue } = {}) {
  return ui().openSheet(close => <ReturnToTrainingModal status={status} onContinue={onContinue} onClose={close} />)
}

export function startFlow(routineId, { skipWeightSync = false, skipReturnPrompt = false } = {}) {
  useStore.getState().reconcileActiveClock()
  if (S().active) {nav('/workout');return}
  if (routineId === undefined) routineId = nextDailyRoutine(S(),todayISO())?.id || null
  if(isTrainingPaused(S(),todayISO())) return ui().openSheet(close=><TrainingPauseCard onSaved={close} />)
  if (startingWorkoutDecision && ui().sheets.some(sheet=>sheet.id===startingWorkoutDecision.id)) return startingWorkoutDecision
  const returnStatus = !skipReturnPrompt ? returnToTrainingStatus(S(), todayISO()) : { promptDue: false }
  if (returnStatus.promptDue) {
    startingWorkoutDecision = ui().openSheet(close => (
      <ReturnToTrainingModal
        status={returnStatus}
        onClose={close}
        onContinue={() => startFlow(routineId, { skipWeightSync, skipReturnPrompt: true })}
      />
    ), { onClose: () => { startingWorkoutDecision = null } })
    return startingWorkoutDecision
  }
  const todayWeight = dailyWeightForWorkout(S())
  if (todayWeight != null) {
    try { beginWorkout(routineId, todayWeight) }
    catch { toast(t('Could not save. Check available storage and try again.')) }
    return
  }
  if (!skipWeightSync && S().scaleWeightSource === 'health-connect' && S().healthConnectWeight?.enabled && S().healthConnectWeight?.autoSync) {
    let cancelled = false, timer
    const hash = window.location.hash
    const check = ui().openSheet(close => <div className="workout-weight-check"><h3>{t('Checking today’s weight…')}</h3><p className="muted small">{t('If no reading is available, TGym will ask you to log your weight.')}</p><Button onClick={close}>{t('Cancel')}</Button></div>, {
      onClose: () => { cancelled = true; clearTimeout(timer); startingWorkoutDecision = null }
    })
    startingWorkoutDecision = check
    // Waiting is bounded for the start flow; a connected foreground import may
    // still finish later, but it can never start a workout after cancellation.
    Promise.race([syncHealthConnectWeight(), new Promise(resolve => { timer = setTimeout(resolve, 5000) })])
      .catch(() => {})
      .then(() => {
        clearTimeout(timer)
        if (cancelled || !ui().sheets.some(sheet => sheet.id === check.id)) return
        if (window.location.hash !== hash) { check.close(); return }
        check.close()
        startFlow(routineId, { skipWeightSync: true })
      })
    return check
  }
  startingWorkoutDecision = bwSheet({ required: true, onDone: bw => beginWorkout(routineId, bw == null ? null : dailyWeightForWorkout(S()) ?? bw), onClose:()=>{ startingWorkoutDecision=null } })
  return startingWorkoutDecision
}
export function beginWorkout(routineId, bw) {
  useStore.getState().reconcileActiveClock()
  const st = S()
  if (st.active) {nav('/workout');return}
  if(isTrainingPaused(st,todayISO())) return ui().openSheet(close=><TrainingPauseCard onSaved={close} />)
  const r = routineId ? st.routines.find(x => x.id === routineId) : null
  // Suggested load increases remain pending at the previous weight until the athlete
  // explicitly accepts them inside the exercise. Each decision travels with the session.
  const deload = deloadStatus(st)
  const returnRamp = !deload.active ? returnToTrainingStatus(st) : { active: false }
  const entries = (r ? r.ex : []).map(cfg => buildSessionExercise(st, cfg, r, { deload, returnRamp }))
  const daily = dailyPlan(st,todayISO()), dailyIndex = daily.items.findIndex(item=>item.id===routineId)
  update(s => {
    if (s.daySkipped?.[todayISO()]) s.daySkipped[todayISO()] = routineIds(s.daySkipped[todayISO()]).filter(id=>id!==routineId)
    s.active = { sessionOrigin:startSessionOrigin(r?.id), dailyPlanIndex:dailyIndex, dailyPlanTotal:daily.total, id: uid(), d: todayISO(), start: Date.now(), routineId:r?.id || null, name: r ? r.name : t('Freestyle'), bw: bw || null, unit: st.unit, bwUnit: st.unit, cur: 0, deload: deload.active, ...(returnRamp.active ? { returnRamp: true } : {}), entries }
  })
  useUI.getState().stopRest()
  nav('/workout')
}
function TopWeight({ entryIdx, close }) {
  const st = useStore(s => s.S)
  const A = st.active
  // The workout can end underneath this sheet: finishing from the last exercise clears
  // `active`, and this re-renders before the sheet is torn down. Everything below is
  // read defensively and the sheet dismisses itself — reading A.entries straight took
  // the whole app down with it. Hooks still run unconditionally, so the bail-out has
  // to sit after every one of them.
  const entry = A ? A.entries[entryIdx] : null
  const ex = entry && EXIDX[entry.id]
  const maxSet = entry ? Math.max(0, ...entry.sets.filter(s => s.done && !isWarmupRow(s)).map(s => s.w || 0)) : 0
  const prevBest = entry ? Math.max((st.exWeights[entry.id] || {}).w || 0, bestWeightFor(st, entry.id)) : 0
  const [v, setV] = useState(entry ? (maxSet || prevBest || entry.target.weight || 0) : 0)
  const pickerDraft = useRef(null)
  const [weightValid, setWeightValid] = useState(true)
  const identity = useRef({ workout:A?.id, exercise:entry?.id, unit:st.unit })
  useEffect(() => { if (!entry) close() }, [!entry])

  const units = supersetUnits(A ? A.entries : [])
  const unit = entry ? unitOf(units, entryIdx) : []
  const unitDone = !!entry && unit.every(i => A.entries[i].sets.every(s => s.done))
  const unitIdx = units.findIndex(u => u === unit)
  const isLastUnit = unitIdx === units.length - 1
  if (!entry || !ex) return null

  const commit = advance => {
    const current = S()
    if (current.unit !== identity.current.unit || current.active?.id !== identity.current.workout || current.active?.entries[entryIdx]?.id !== identity.current.exercise) { close(); return }
    const n = pickerDraft.current?.getValue()
    if (!weightValid || !Number.isFinite(n) || n < 0) { toast(t('Enter a valid weight')); return }
    update(s => {
      s.active.entries[entryIdx].topW = n
      const cur = s.exWeights[entry.id]
      if (n > 0 || !cur) s.exWeights[entry.id] = { w: n, d: todayISO() }
    })
    close()
    if (advance && unitDone) {
      if (effectiveWorkoutComplete(A)) workoutCompleteSheet()
      else if (!isLastUnit) update(s => { s.active.cur = units[unitIdx + 1][0] })
    } else toast(t('Tracked — next time starts at {0}', fmtWeight(S().exWeights[entry.id].w) + ' ' + st.unit))
  }
  return <>
    <h3 className="capitalize row" style={{ gap: 8 }}><Icon name="checkCircle" style={{ color: 'var(--acc)' }} />{t('{0} done', exerciseNameFor(ex, { entry, routineId: A.routineId }))}</h3>
    <div className="muted small">{t('Confirm the weight you worked with — it becomes the default next time.')}{!unitDone && unit.length > 1 ? ' ' + t('Then finish the superset partner.') : ''}</div>
    <BodyWeightPicker ref={pickerDraft} value={v} onChange={setV} unit={st.unit} label={t('Weight')} min={0} max={Number.MAX_SAFE_INTEGER} precision={6} onValidityChange={setWeightValid} />
    <div style={{ height: 10 }} />
    {prevBest > 0 ? <div className="small dim" style={{ textAlign: 'center', marginBottom: 12 }}>{t('Previous best:')} {fmtWeight(prevBest)} {st.unit}{maxSet > prevBest && <span style={{ color: 'var(--yellow)' }}> — {t('new record!')}</span>}</div> : <div style={{ height: 4 }} />}
    {unitDone ? <>
      <Button variant="primary" disabled={!weightValid} trailingIcon={isLastUnit ? null : 'chevronRight'} onClick={() => commit(true)}>{isLastUnit ? t('Save') : t('Save & next exercise')}</Button>
      <div style={{ height: 8 }} /><Button variant="ghost" className="dim" disabled={!weightValid} onClick={() => commit(false)}>{t('Just close')}</Button>
    </> : <Button variant="primary" disabled={!weightValid} onClick={() => commit(false)}>{t('Save weight')}</Button>}
  </>
}
export const topWeightSheet = entryIdx => ui().openSheet(close => <TopWeight entryIdx={entryIdx} close={close} />)

/* ============================ exercise notes ============================
   Two notes, one sheet, because from the user's side it is one question — "what do I want to
   remember about this exercise?" — with two different lifetimes:

     · today's note belongs to this session and is stored on the workout entry. It is history:
       what happened, how it felt. The PIN is the user saying "this one is for next time", which
       only they can know at the moment of writing — see pinnedNoteFor.
     · the standing note belongs to the exercise itself and lives in S.exNotes. Seat height, pin
       position, a form cue. True every session, so it is shown every session and never expires.

   A routine's own `note` (a plan's instruction for this exercise) is edited in the config sheet
   and is deliberately not here: it belongs to the plan, not to the day or to the movement. */
function ExerciseNote({ entryIdx, close }) {
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const A = st.active
  const entry = A ? A.entries[entryIdx] : null
  const ex = entry ? exOr(entry.id) : null
  const [note, setNote] = useState(entry?.note || '')
  const [pin, setPin] = useState(!!entry?.notePin)
  const [standing, setStanding] = useState(entry ? (st.exNotes?.[entry.id] || '') : '')
  useEffect(() => { if (!entry) close() }, [!entry])
  if (!entry) return null

  const save = () => {
    const today = note.trim().slice(0, NOTE_MAX)
    const always = standing.trim().slice(0, NOTE_MAX)
    update(s => {
      const e = s.active?.entries?.[entryIdx]
      if (e) {
        if (today) { e.note = today; if (pin) e.notePin = true; else delete e.notePin }
        else { delete e.note; delete e.notePin }
      }
      s.exNotes = s.exNotes || {}
      if (always) s.exNotes[entry.id] = always
      else delete s.exNotes[entry.id]
    })
    close()
  }

  return <>
    <h3 className="capitalize">{exerciseNameFor(ex, { entry, routineId: A.routineId })}</h3>
    <div className="small muted" style={{ marginBottom: 6 }}>{t('This session')}</div>
    <textarea className="input" rows={3} maxLength={NOTE_MAX} value={note}
      placeholder={t('How it went, what to change — kept with today’s workout.')}
      onChange={e => setNote(e.target.value)} />
    <div style={{ height: 10 }} />
    <div className="sect-b">
      <Row icon="flag" iconTint="var(--yellow)" title={t('Show this next time')}
        subtitle={t('Brings it up again the next time you train this exercise.')}>
        <Switch checked={pin} onChange={setPin} disabled={!note.trim()} />
      </Row>
    </div>
    <div style={{ height: 18 }} />
    <div className="small muted" style={{ marginBottom: 6 }}>{t('Always for this exercise')}</div>
    <textarea className="input" rows={2} maxLength={NOTE_MAX} value={standing}
      placeholder={t('Seat height, pin position, a form cue — shown every session.')}
      onChange={e => setStanding(e.target.value)} />
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const exerciseNoteSheet = entryIdx => ui().openSheet(close => <ExerciseNote entryIdx={entryIdx} close={close} />)

/* The session note: how the whole workout went, as opposed to how one exercise went. It lives
   on the active session, so buildCompletedWorkout carries it onto the finished workout and it
   shows up again in history — where it stays editable. Written here rather than only after the
   fact because "notes you can write during a workout" is the point; a note you can only add
   once the session is filed is a different, smaller feature. */
function SessionNote({ close }) {
  const st = useStore(s => s.S)
  const update = useStore(s => s.update)
  const A = st.active
  const [note, setNote] = useState(A?.note || '')
  useEffect(() => { if (!A) close() }, [!A])
  if (!A) return null

  const save = () => {
    const text = note.trim().slice(0, NOTE_MAX)
    update(s => { if (!s.active) return; if (text) s.active.note = text; else delete s.active.note })
    close()
  }

  return <>
    <h3>{t('Session note')}</h3>
    <textarea className="input" rows={4} maxLength={NOTE_MAX} value={note}
      placeholder={t('How the session went as a whole.')}
      onChange={e => setNote(e.target.value)} />
    <div style={{ height: 18 }} />
    <Button variant="primary" onClick={save}>{t('Save')}</Button>
  </>
}
export const sessionNoteSheet = () => ui().openSheet(close => <SessionNote close={close} />)

/* Drop-set drops and rest-pause bursts are edited inline on the set row itself (Workout.jsx) —
   no sheet, no timer. A planned exercise (see the "Intensifier" config below) arrives with them
   already computed via applyIntensifierPlan; an unplanned straight set can still grow one live
   by tapping "+ Drop"/"+ Burst", which appends with the same suggested-next-value math. */

// Shown when the last exercise's last set is checked — finish, or keep going.
function WorkoutComplete({ close }) {
  const active = useStore(s=>s.S.active)
  useEffect(()=>{ if (!active || active.timerPausedAt == null) close() },[active?.timerPausedAt,active?.id])
  return <div style={{ textAlign: 'center', padding: '8px 0' }}>
    <div style={{ fontSize: 44, display: 'flex', justifyContent: 'center', color: 'var(--acc)' }}><Icon name="checkCircle" /></div>
    <h3 style={{ margin: '8px 0' }}>{t("That's the whole workout!")}</h3>
    <div className="muted small" style={{ marginBottom: 16 }}>{t('Timer paused. Reviewing this screen does not count as training. Finish or continue when ready.')}</div>
    <Button variant="primary" icon="flag" onClick={() => { close(); finishWorkout() }}>{t('Finish workout')}</Button>
    <div style={{ height: 8 }} />
    <Button onClick={() => { resumeActiveWorkoutClock(); close(); useUI.getState().toast(t('Keep going — tap “+ Add exercise” below')) }}>{t('Continue workout')}</Button>
  </div>
}
let completionDecision = null
export const workoutCompleteSheet = () => {
  if(S().active?.pauseReason==='inactivity')return workoutInactivitySheet()
  if(S().active?.pauseReason==='manual')return null
  if (completionDecision && ui().sheets.some(sheet=>sheet.id===completionDecision.id)) return completionDecision
  pauseActiveWorkoutClock()
  completionDecision = ui().openSheet(close => <WorkoutComplete close={close} />, { kind: 'center', onClose:()=>{completionDecision=null} })
  return completionDecision
}

function WorkoutInactivity({ close }) {
  const active=useStore(s=>s.S.active)
  const [duration,setDuration]=useState(()=>String(Math.round(workoutElapsedMs(S().active)/6000)/10))
  const [error,setError]=useState('')
  const [editing,setEditing]=useState(false)
  useEffect(()=>{if(!active || active.pauseReason!=='inactivity')close()},[active?.id,active?.pauseReason])
  if(!active)return null
  const reviewDuration=()=>{
    const draft=duration.trim().replace(',','.')
    if(!/^\d+(?:\.\d+)?$/.test(draft) || !correctWorkoutDuration(S().active,draft)){setError(t('Enter a valid duration ending before now.'));return}
    const id=active.id
    confirmSheet({title:t('Update workout duration?'),message:t('The recorded duration will change to {0} minutes. Your sets will stay the same.',draft),confirmText:t('Save changes'),onConfirm:()=>{
      const current=S().active
      if(!current || current.id!==id || current.pauseReason!=='inactivity')return
      const corrected=correctWorkoutDuration(current,draft)
      if(!corrected){setError(t('Enter a valid duration ending before now.'));return}
      try{update(s=>{if(s.active?.id===id&&s.active.pauseReason==='inactivity')s.active=corrected});setError('');setEditing(false);toast(t('Workout updated'))}
      catch{setError(t('Could not save changes. Try again.'))}
    }})
  }
  return <div className="workout-inactivity">
    <span className="inactivity-symbol" aria-hidden="true"><Icon name="timer"/></span>
    <h3>{t('Workout paused after inactivity')}</h3>
    <p className="small muted">{t('The timer paused 30 minutes after your last interaction. Your sets are preserved. Review the duration, then continue or finish.')}</p>
    <div className="inactivity-clock"><span>{t('Duration')}</span><strong>{fmtDur(workoutElapsedMs(active))}</strong><Button size="sm" icon="pencil" aria-expanded={editing} onClick={()=>{setDuration(String(Math.round(workoutElapsedMs(active)/6000)/10));setError('');setEditing(v=>!v)}}>{t('Update time')}</Button></div>
    {editing&&<form className="inactivity-editor" onSubmit={event=>{event.preventDefault();reviewDuration()}}>
      <label>{t('Duration (minutes)')}<input className="input" type="text" inputMode="decimal" value={duration} onChange={event=>{setDuration(event.target.value);setError('')}}/></label>
      <div className="inactivity-edit-actions"><Button type="button" size="sm" onClick={()=>{setEditing(false);setError('')}}>{t('Cancel')}</Button><Button type="submit" size="sm">{t('Save duration')}</Button></div>
    </form>}
    {error&&<p role="alert" className="inactivity-error">{error}</p>}
    <div className="inactivity-decisions"><Button variant="primary" icon="play" onClick={()=>{resumeActiveWorkoutClock();close();nav('/workout')}}>{t('Continue workout')}</Button><Button icon="check" onClick={()=>finishWorkout()}>{t('Finish workout')}</Button></div>
  </div>
}
let inactivityDecision=null
export const workoutInactivitySheet=()=>{
  if(S().active?.pauseReason!=='inactivity')return null
  if(inactivityDecision&&ui().sheets.some(sheet=>sheet.id===inactivityDecision.id))return inactivityDecision
  // A rest deadline remains persisted. Only the duration clock pauses at inactivity.
  inactivityDecision=ui().openSheet(close=><WorkoutInactivity close={close}/>,{kind:'center',locked:true,onClose:()=>{inactivityDecision=null}})
  return inactivityDecision
}

function FinishSummary({ w, prs, e1prs = [], presentation, close }) {
  const st = useStore(s => s.S)
  const now = useLocalNow()
  const streak = trainingStreak(st, now)
  const [claim] = useState(() => presentation?.shown ? null : presentation?.claim)
  const [dismissed, setDismissed] = useState(false)
  const validClaim = claim && isCurrentStreakMilestone(claim, streak, st, now)
  useEffect(() => { if (claim && presentation) presentation.shown = true }, [claim, presentation])
  useEffect(() => { if (claim && !validClaim) setDismissed(true) }, [claim, validClaim])
  const next = w.d === todayISO() ? nextDailyRoutine(st,w.d) : null
  return <div className="workout-complete-summary" style={{ textAlign: 'center', padding: '8px 0' }}>
    <StreakMilestoneCelebration claim={!dismissed && validClaim ? claim : null} onDismiss={() => setDismissed(true)} />
    <WorkoutSummaryStreak streak={streak} />
    <div className="trophy-icon-wrap"><Icon name="trophy" /></div>
    <h3 style={{ margin: '8px 0 14px', fontSize: 24, fontWeight: 700 }}>{t(['abandoned','auto_completed'].includes(w.finishReason) ? 'Session recovered' : 'Workout complete!')}</h3>
    {['abandoned','auto_completed'].includes(w.finishReason) && <><p className="small muted">{t('Saved using recorded training time. Review or correct the duration in History.')}</p><Button onClick={()=>{close();workoutDetailSheet(w)}}>{t('Edit duration')}</Button></>}
    <div className="tiles" style={{ textAlign: 'left' }}>
      <div className="tile"><div className="l">{t('Duration')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{fmtDur(workoutElapsedMs(w))}</div></div>
      <div className="tile"><div className="l">{t('Volume')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{fmtVol(w.vol, st.unit)}</div></div>
      <div className="tile"><div className="l">{t('Sets')}</div><div className="v" style={{ fontSize: '1.1rem' }}>{t('{0} sets · {1} work', setsDone(w), workSetsDone(w))}</div></div>
      <div className="tile"><div className="l">{t('PRs')}</div><div className="v" style={{ fontSize: 20 }}>{prs.length || '—'}</div></div>
    </div>
    {(prs.length > 0 || e1prs.length > 0) && <div style={{ textAlign: 'left', marginBottom: 12 }}>
      {prs.map(id => {
        const entry = w.entries?.find(e => e.id === id)
        return <div key={id} className="small accent capitalize row" style={{ gap: 5 }}><Icon name="trophy" style={{ fontSize: 13 }} />{t('New PR:')} {exerciseNameFor(EXIDX[id] || entry || { id }, { entry, routineId: w.routineId })}</div>
      })}
      {e1prs.map(p => {
        const entry = w.entries?.find(e => e.id === p.id)
        return <div key={p.id} className="small accent capitalize row" style={{ gap: 5 }}><Icon name="chartLine" style={{ fontSize: 13 }} />{t('Best estimated 1RM:')} {exerciseNameFor(EXIDX[p.id] || entry || { id: p.id }, { entry, routineId: w.routineId })} · {fmtWeight(p.est)} {st.unit}</div>
      })}
    </div>}
    <h4 className="sec" style={{ textAlign: 'left' }}>{t('What you just trained')}</h4>
    <BodyMap load={loadOfWorkouts([w])} body={st.body} />
    <div style={{ height: 14 }} />
    {next && <div className="daily-next"><small>{t('Next workout')}</small><h3>{next.name}</h3><Button variant="primary" onClick={()=>{close();startFlow(next.id)}}>{t('Continue')}</Button></div>}
    <Button variant={next?'ghost':'primary'} onClick={() => { close(); nav('/home') }}>{t(next?'Later':'Nice!')}</Button>
  </div>
}
export function finishWorkout() {
  const A = S().active
  if (!A) return
  const done = setsDoneActive(A)
  const remaining = A.entries.reduce((n, e) => n + e.sets.filter(set => !isWarmupRow(set) && !set.done).length, 0)
  const cancel = () => { if (A.timerPausedAt == null && S().active?.id === A.id) resumeActiveWorkoutClock() }
  const confirm = () => { if (S().active?.id === A.id) doFinishWorkout() }
  if (!done) { pauseActiveWorkoutClock(); confirmSheet({ title: t('Nothing logged yet'), message: t('You haven’t checked off any sets. Finish the workout anyway?'), confirmText: t('Finish anyway'), onConfirm: confirm, onCancel: cancel }); return }
  if (remaining) { pauseActiveWorkoutClock(); confirmSheet({ title: t('Finish early?'), message: t(remaining === 1 ? '{0} set still unchecked. Finish the workout now?' : '{0} sets still unchecked. Finish the workout now?', remaining), confirmText: t('Finish workout'), onConfirm: confirm, onCancel: cancel }); return }
  doFinishWorkout()
}
export function doFinishWorkout(options = {}) {
  const st = S()
  const A = ensureWorkoutCompletionPaused(st.active)
  if (!A) return
  const now = new Date()
  const beforeStreak = trainingStreak(st, now)
  const prs = []
  const e1prs = []
  A.entries.forEach(e => {
    const mx = Math.max(0, ...e.sets.filter(s => s.done && !isWarmupRow(s)).map(s => s.w))
    if (mx > 0 && mx > bestWeightFor(st, e.id)) prs.push(e.id)
    // A heavier estimate without a heavier top set is its own kind of progress —
    // same weight for more reps. Reported separately so it can't be read as a load PR.
    const rec = is1RMRecord(st, e.id, e)
    if (rec && !prs.includes(e.id)) e1prs.push({ id: e.id, ...rec })
  })
  const w = buildCompletedWorkout(A, {
    end: options.end ?? Date.now(),
    reason: options.reason || (effectiveWorkoutComplete(A) ? 'completed' : 'manual'),
    prs,
    snapshotFor: e => EXIDX[e.id]?.custom ? exerciseMuscleSnapshot(EXIDX[e.id]) : null,
  })
  delete w.restTimer
  w.vol = workoutVolume(w)
  if (['inactivity','abandoned','auto_completed'].includes(options.reason)) { w.resumeSnapshot=structuredClone(A) }
  let saved = false
  let claim = null
  update(s => {
    if (s.active?.id !== A.id || s.workouts.some(row=>row.id===w.id)) return
    w.entries.forEach(e => {
      const mx = Math.max(0, ...e.sets.filter(x => x.done && !isWarmupRow(x)).map(x => x.w || 0), e.topW || 0)
      if (mx > 0) { const cur = s.exWeights[e.id]; if (!cur || mx > cur.w) s.exWeights[e.id] = { w: mx, d: w.d } }
    })
    s.workouts.push(w)
    s.active = null
    // Claim in the same persisted transaction as Finish: a failed save cannot
    // consume a celebration, and the native/server mirrors receive the ledger.
    const result = evaluateStreakMilestones(trainingStreak(s, now), s, {
      now, beforeState: st, beforeStreak, completedWorkoutId: w.id,
      explicitCompletion: !options.silent && ['completed','manual'].includes(w.finishReason),
      silent: !!options.silent || !['completed','manual'].includes(w.finishReason),
    })
    s.streakMilestoneLedger = result.ledger
    claim = result.claim
    saved = true
  })
  if (!saved) return
  useStore.getState().autoBackupNow()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  void useStore.getState().flushPersistence().catch(()=>useUI.getState().toast(t('Could not save. Check available storage and try again.')))
  void playAppSound(S(), 'completion')
  void clearWorkoutNotification()
  if(options.silent)return w
  completionDecision?.close()
  // A sheet renderer can be remounted while the app stays open. Persisted claims
  // protect reloads; this presentation token also prevents replay on that remount.
  const presentation = { claim, shown: false }
  ui().openSheet(close => <><FinishSummary w={w} prs={prs} e1prs={e1prs} presentation={presentation} close={close} />{['inactivity','abandoned','auto_completed'].includes(w.finishReason) && <Button onClick={()=>{update(s=>resumeAutoFinished(s,w.id));close();nav('/workout')}}>{t('Continue in a new session')}</Button>}</>, { kind: 'center', locked: true })
}

// Plates per side for a target load; opened from barbell exercises and from Settings.
export const plateCalculatorSheet = weight => ui().openSheet(close => <PlateCalculator initialWeight={weight} close={close} />)
