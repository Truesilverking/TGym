import { calendarDay } from '../lib/calendar-data.js'
import { nextScheduledWorkout } from '../lib/consistency.js'
import { nextDailyRoutine, loggedWorkouts, routineIds } from '../lib/daily-plan.js'
import DailyPlan from '../components/DailyPlan.jsx'
import { statisticsState, isUntracked } from '../lib/training-history.js'
import TrainingHistory from '../components/TrainingHistory.jsx'
import { TrainingPauseAction } from '../components/TrainingPauseCard.jsx'
import { isTrainingPaused } from '../lib/training-pause.js'
import { routineConsistency } from '../lib/stats-insights.js'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { effectiveRoutineId, setsDoneActive, effortValue } from '../lib/history.js'
import { fmtDate, isoOf, weekKey } from '../lib/format.js'
import { useLocalNow } from '../lib/use-local-now.js'
import { t, dateLocale } from '../lib/i18n.js'
import { dayOverrideSheet, startFlow, guidedPlansSheet, streakDetailSheet, homeCalendarSheet, returnToTrainingSheet } from '../sheets.jsx'
import { returnToTrainingStatus } from '../lib/return-to-training.js'
import { ReturnToTrainingSummary } from '../components/ReturnToTrainingModal.jsx'
import BodyWeightChartCard from '../components/BodyWeightChartCard.jsx'
import { statsWeightView } from '../lib/stats-weight-view.js'
import { routineMuscleSheet } from '../components/RoutineMusclePreview.jsx'
import Icon from '../components/Icon.jsx'
import { Button } from '../components/ui.jsx'
import { deloadStatus, streakTier, trainingStreak } from '../lib/training-plan.js'
import StreakFlame from '../components/StreakFlame.jsx'
import { streakStatusText } from '../components/StreakStatus.jsx'
import { getDailyNutrition } from '../lib/nutrition.js'
import TodayWeekCalendar from '../components/TodayWeekCalendar.jsx'
import './TrainingHome.css'

// Home = what to do now + a quick glance. Deep charts & history live in Stats.
export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = useLocalNow(), todayIso = isoOf(today)
  const statsState = statisticsState(S,todayIso)
  const [weekOffset, setWeekOffset] = useState(0)

  const nextDate = nextScheduledWorkout(S, today)
  const routine = nextDate ? nextDailyRoutine(S, nextDate) : null
  const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1)
  const nextLabel = S.active ? t('Today') : nextDate === todayIso ? t('Today') : nextDate === isoOf(tomorrow) ? t('Tomorrow') : nextDate ? fmtDate(nextDate, true) : t('Next workout')
  const todayOvr = nextDate && S.dayPlan[nextDate] !== undefined
  const weightState = statsWeightView(statsState)
  const streak = trainingStreak(S,today)
  const deload = deloadStatus(S,todayIso)
  const returnRamp = returnToTrainingStatus(S,todayIso)
  const paused = isTrainingPaused(S,todayIso)
  const dailyNutri = getDailyNutrition(S, todayIso)
  const consistency = routineConsistency(S, 56, today)
  const consistencyPct = consistency.rate == null ? null : Math.round(consistency.rate * 100)
  const nutriCalsPct = Math.min(100, Math.round((dailyNutri.totals.calories / Math.max(1, dailyNutri.goals.calories)) * 100))
  const thisWeekCount = loggedWorkouts(statsState).filter(w => weekKey(w.d) === weekKey(todayIso)).length
  const plannedWeekCount = Object.values(S.week || {}).reduce((n, ids) => n + routineIds(ids).length, 0)
  const weekPct = plannedWeekCount > 0 ? Math.min(100, Math.round((thisWeekCount / plannedWeekCount) * 100)) : (thisWeekCount > 0 ? 100 : 0)

  const weekDayState = (_date, iso) => {
    const eff = effectiveRoutineId(S, iso), ovr = S.dayPlan[iso] !== undefined, status = calendarDay(S,iso,today).status, done = status === 'completed'
    const pausedDay = isTrainingPaused(S,iso)
    const dot = isUntracked(S,iso,todayIso) ? '' : done ? ' done' : ovr && eff ? ' ovr' : eff ? ' plan' : ''
    return { className: pausedDay ? 'paused' : status === 'partial' ? 'partial' : '', dotClassName: dot.trim(), title: pausedDay ? t('Training paused') : undefined }
  }

  // today's session shown right under the week strip
  const onToday = () => { if (S.active) nav('/workout'); else if (routine && nextDate === todayIso) startFlow(routine.id); else if (routine) dayOverrideSheet(nextDate); else dayOverrideSheet(todayIso) }

  return <div className="narrow">
    <div className="hdr hdr-centered training-header" id="training-top">
      <button className={'header-streak streak-' + streakTier(streak.current)} data-tour="streak" data-streak-state={streak.state} onClick={streakDetailSheet} aria-label={`${t('Training days in this streak')}: ${streak.current}. ${streakStatusText(streak)}`} title={streakStatusText(streak)}><StreakFlame value={streak.current} /><b>{streak.current}</b></button>
      <div className="hdr-center"><h1>{t('Training')}</h1></div>
      <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Settings')}><Icon name="gear" /></button>
      <div className="sub training-date">{today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
    </div>

    {S.deload?.on && (deload.active || (deload.daysUntil != null && deload.daysUntil <= 7)) && <div className="card" style={{ border: '1px solid color-mix(in srgb,var(--orange) 55%,transparent)' }}><div className="row" style={{ gap: 9 }}><Icon name="arrowDown" style={{ color: 'var(--orange)' }} /><div><b>{deload.active ? t('Deload week') : t('Deload week starts soon')}</b><div className="small dim">{deload.active ? t('Load {0}% · Working sets {1}% · RIR {2}', deload.config.loadPct, deload.config.setPct, effortValue('rir', deload.config.targetRir)) : t('Starts in {0} days.', deload.daysUntil) + ' · ' + deload.start + ' – ' + deload.end}</div></div></div></div>}

    {returnRamp.promptDue && (
      <section className="card rtt-card" aria-label={t('Return-to-training')}>
        <div className="rtt-card-head">
          <div>
            <h2>{t('Welcome back — ease back in?')}</h2>
            <p className="small muted">{t('{0} days since your last workout', returnRamp.daysOff)}</p>
          </div>
          <span className="tag acc">{t('Recommended')}</span>
        </div>
        <ReturnToTrainingSummary config={returnRamp.recommended.week1} weeks={returnRamp.recommended.weeks} />
        <div className="rtt-card-actions">
          <Button size="sm" variant="primary" onClick={() => returnToTrainingSheet({ status: returnRamp })}>{t('Review options')}</Button>
        </div>
      </section>
    )}

    {returnRamp.active && (
      <section className="card rtt-card" aria-label={t('Return-to-training')}>
        <div className="rtt-card-head">
          <div>
            <h2>{t('Return-to-training · Week {0} of {1}', returnRamp.week, returnRamp.totalWeeks)}</h2>
            <p className="small muted">{t('{0} days left · saved routines unchanged', returnRamp.daysRemaining)}</p>
          </div>
          <Button size="sm" variant="tinted" onClick={() => returnToTrainingSheet({ status: returnRamp })}>{t('Edit')}</Button>
        </div>
        <ReturnToTrainingSummary config={returnRamp.config} />
      </section>
    )}

    <TodayWeekCalendar data-tour="calendar" id="training-calendar" today={today} weekOffset={weekOffset} onWeekOffsetChange={setWeekOffset}
      onExpand={homeCalendarSheet} onDay={dayOverrideSheet} getDayState={weekDayState}>
      <div className={'today-row home-next-workout' + (S.active ? ' is-active' : '')}>
        {routine ? <button type="button" className="lrow-i today-row-icon highlighted" style={{ background: S.active ? 'var(--orange)' : 'var(--acc)' }} aria-label={t('Muscles trained')} title={t('Muscles trained')} onClick={() => routineMuscleSheet(routine.id)}><Icon name="info" /></button>
          : <span className={'lrow-i today-row-icon' + (S.active ? ' highlighted' : '')} style={{ background: S.active ? 'var(--orange)' : 'var(--surface-3)' }}><Icon name={S.active ? 'timer' : 'moon'} /></span>}
        <button type="button" className="today-row-main" onClick={onToday}>
            <div className="today-row-copy" style={{ minWidth: 0 }}>
              <div className="lbl2">{nextLabel}</div>
              <div className="ttl">{S.active ? t('{0} — in progress', S.active.name)
                : routine ? routine.name : paused ? t('Training paused') : t('No upcoming workout')}{todayOvr && routine ? ' · ' + t('rescheduled') : ''}</div>
            </div>
          {S.active ? <span className="tag" style={{ color: 'var(--orange)', background: 'color-mix(in srgb,var(--orange) 16%,transparent)' }}>{t('Resume')}</span>
            : routine ? <span className="tag acc">{t(nextDate === todayIso ? 'Start' : 'Scheduled')}</span>
            : <Icon name="plus" className="chev" />}
        </button>
      </div>
    </TodayWeekCalendar>

    <DailyPlan date={todayIso} compact onStart={startFlow}/>
    <TrainingHistory promptOnly />

    {!S.routines.length && !S.active && (
      <div className="card">
        <div className="row" style={{ gap: 10, marginBottom: 6 }}>
          <span className="lrow-i"><Icon name="sparkles" /></span>
          <div className="big" style={{ fontSize: 22 }}>{t('Welcome!')}</div>
        </div>
        <div className="muted small" style={{ marginBottom: 12 }}>{t('Set up your weekly routine to get going — or load a ready-made Push / Pull / Legs plan.')}</div>
        <Button variant="primary" icon="sparkles" onClick={guidedPlansSheet}>{t('Choose a guided plan')}</Button>
        <div style={{ height: 8 }} /><Button onClick={() => nav('/plan')}>{t('Build my own plan')}</Button>
      </div>
    )}

    <div className="section-head" id="training-summary"><h2>{t('Summary')}</h2><button type="button" onClick={() => nav('/stats')}>{t('See progress')}</button></div>
    <div className="metric-grid">
      {/* links, not buttons: each tile opens its module and carries a real <dl> */}
      <a className="metric" href="#/stats" style={{ '--meter': 'var(--acc)' }}>
        <Icon name="target" />
        <dl><dt className="metric-label">{t('Completion')}</dt><dd className="metric-value">{consistencyPct ?? '–'}{consistencyPct != null && <small>%</small>}</dd></dl>
        <span className="nutri-meter" aria-hidden="true"><i style={{ width: (consistencyPct ?? 0) + '%' }} /></span>
      </a>
      <a className="metric" href="#/history" style={{ '--meter': 'var(--blue)' }}>
        <Icon name="dumbbell" />
        <dl><dt className="metric-label">{plannedWeekCount > 0 ? t('of {0} this week', plannedWeekCount) : t('This week')}</dt><dd className="metric-value">{thisWeekCount}</dd></dl>
        <span className="nutri-meter" aria-hidden="true"><i style={{ width: weekPct + '%' }} /></span>
      </a>
      <a className="metric" href="#/nutrition" style={{ '--meter': 'var(--orange)' }}>
        <Icon name="fork" />
        <dl><dt className="metric-label">{t('of {0} kcal', dailyNutri.goals.calories)}</dt><dd className="metric-value">{dailyNutri.totals.calories}<small>kcal</small></dd></dl>
        <span className="nutri-meter" aria-hidden="true"><i style={{ width: nutriCalsPct + '%' }} /></span>
      </a>
    </div>

    <BodyWeightChartCard id="training-bodyweight" S={weightState} now={today.getTime()} />

    <TrainingPauseAction onlyPaused />
  </div>
}
