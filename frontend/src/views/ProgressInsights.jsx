import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.js'
import { createStatsSnapshotSelector } from '../lib/stats-snapshot.js'
import { buildProgressInsights, PROGRESS_PERIODS } from '../lib/progress-insights.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { fmtNum, fmtWeight, fmtDate, todayISO } from '../lib/format.js'
import { bwHistorySheet, bwSheet, measurementsSheet, inBodySheet, heightSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import LineChart from '../components/LineChart.jsx'
import { Button } from '../components/ui.jsx'
import ModuleSwitch, { PROGRESS_VIEWS } from '../components/ModuleSwitch.jsx'
import './ProgressInsights.css'

const FILTER_TABS = [
  ['all', 'All'],
  ['improved', 'Improved'],
  ['attention', 'Needs attention'],
  ['muscles', 'Muscles'],
  ['body', 'Body'],
  ['routines', 'Routines'],
  ['nutrition', 'Nutrition'],
]

const ZONE_LABELS = {
  untrained: 'Untrained',
  low: 'Below MEV',
  optimal: 'Optimal MAV',
  high: 'Near MRV',
  over: 'Above MRV',
}

const fmtVal = (n, u = '') => {
  if (n == null || !Number.isFinite(Number(n))) return '—'
  const text = u === 'kg' || u === 'lb' ? fmtWeight(n) : fmtNum(Math.round(Number(n) * 10) / 10)
  return u ? `${text} ${t(u)}` : text
}

const fmtDelta = (delta, percent, u = '') => {
  if (delta == null) return t('More data needed')
  const sign = delta > 0 ? '+' : delta < 0 ? '−' : ''
  const absText = fmtVal(Math.abs(delta), u)
  const pctText = percent != null && Number.isFinite(percent)
    ? ` (${percent > 0 ? '+' : ''}${Math.round(percent)}%)`
    : ''
  return `${sign}${absText}${pctText}`
}

function ExerciseInsightCard({ item, tone }) {
  const [open, setOpen] = useState(false)
  const points = item.points || []
  return (
    <article className={`pi-ex-card pi-tone-${tone}`}>
      <header className="pi-ex-head">
        <div className="pi-ex-title">
          <h3>{exerciseNameFor(item.exercise)}</h3>
          <span className="small dim">
            {t(item.mode === 'reps' ? 'Reps' : item.mode === 'time' ? 'Time' : 'Cardio')}
            {' · '}
            {t('{0} sessions', item.sessionCount)}
            {item.role === 'top' ? ' · Top Set' : item.role === 'backoff' ? ' · Back-off' : ''}
          </span>
        </div>
        <div className="pi-ex-badges">
          {item.records?.length > 0 && <span className="tag acc">PR</span>}
          {item.delta != null && (
            <span className={`pi-delta-pill pi-tone-${tone}`}>{fmtDelta(item.delta, item.percent, item.unit)}</span>
          )}
        </div>
      </header>
      {item.before != null && item.after != null && (
        <div className="pi-before-after">
          <span><small>{t('Start')}</small><b>{fmtVal(item.before, item.unit)}</b></span>
          <Icon name="chevronRight" />
          <span><small>{t('Current')}</small><b>{fmtVal(item.after, item.unit)}</b></span>
        </div>
      )}
      <p className="pi-reason">{t(item.reasonKey, ...(item.reasonArgs || []))}</p>
      {item.tipKey && <p className="pi-tip"><Icon name="lightbulb" /><span>{t(item.tipKey)}</span></p>}
      {points.length > 1 && (
        <div className="pi-chart-wrap">
          <button type="button" className="pi-chart-toggle" aria-expanded={open} onClick={() => setOpen(v => !v)}>
            <span>{t(open ? 'Hide chart' : 'View trend chart')}</span>
            <Icon name={open ? 'chevronUp' : 'chevronDown'} />
          </button>
          {open && (
            <div className="chart pi-inline-chart">
              <LineChart points={points} h={160} unit={t(item.unit)} />
            </div>
          )}
        </div>
      )}
    </article>
  )
}

export default function ProgressInsights() {
  const snapshot = useMemo(createStatsSnapshotSelector, [])
  const S = useStore(s => snapshot(s.S))
  const nav = useNavigate()
  const today = todayISO()
  const [period, setPeriod] = useState('3')
  const [from, setFrom] = useState(S.trainingStartDate || today)
  const [to, setTo] = useState(today)
  const [tab, setTab] = useState('all')

  const data = useMemo(
    () => buildProgressInsights(S, { period, from, to, now: new Date() }),
    [S, period, from, to, today],
  )

  const show = key => tab === 'all' || tab === key

  return (
    <div className="progress-insights">
      <header className="pi-header">
        <button type="button" className="iconbtn pi-back-btn" aria-label={t('Back')} onClick={() => nav('/stats')}>
          <Icon name="chevronLeft" size={24} />
        </button>
        <div className="pi-header-copy">
          <h1 data-tour="report">{t('Progress Analysis')}</h1>
          <p className="sub">{t('What improved, what stalled, and every TGym stat explained')}</p>
        </div>
      </header>

      <ModuleSwitch items={PROGRESS_VIEWS} current="/progress" />

      <div className="pi-period-bar" role="group" aria-label={t('Period')}>
        {PROGRESS_PERIODS.map(([val, label]) => (
          <button
            key={val}
            type="button"
            className={'chip' + (period === val ? ' on' : '')}
            aria-pressed={period === val}
            onClick={() => setPeriod(val)}
          >
            {val === '1' ? '1M' : val === '3' ? '3M' : val === '6' ? '6M' : val === '12' ? '1Y' : t(label)}
          </button>
        ))}
      </div>

      {period === 'custom' && (
        <div className="card pi-custom-dates">
          <label>{t('From')}<input className="input" type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} /></label>
          <label>{t('To')}<input className="input" type="date" value={to} min={from} max={today} onChange={e => setTo(e.target.value)} /></label>
        </div>
      )}

      {data.error ? (
        <div className="card"><p role="alert">{t(data.error)}</p></div>
      ) : (
        <>
          <section className="card pi-verdict">
            <div className="pi-verdict-top">
              <span className="small dim">{fmtDate(data.range.start, false, true)} → {fmtDate(data.range.end, false, true)}</span>
              <div className="pi-counts">
                <span className="pi-count pi-tone-good">{data.improved.length} {t('Improved')}</span>
                <span className="pi-count pi-tone-warn">{data.stalled.length} {t('Stalled')}</span>
                <span className="pi-count pi-tone-bad">{data.regressed.length} {t('Declined')}</span>
                <span className="pi-count pi-tone-acc">{data.kpiSummary.prs} PRs</span>
              </div>
            </div>
            <p className="pi-verdict-copy">{t(data.verdictKey)}</p>
            <div className="pi-kpi-grid">
              <div className="pi-kpi"><span>{t('Workouts')}</span><strong>{fmtNum(data.kpiSummary.workouts)}</strong><small>{fmtNum(data.kpiSummary.avgPerWeek)} / {t('wk')}</small></div>
              <div className="pi-kpi"><span>{t('Consistency')}</span><strong>{data.kpiSummary.consistencyRate == null ? '—' : `${data.kpiSummary.consistencyRate}%`}</strong><small>{data.kpiSummary.completed}/{data.kpiSummary.planned || 0}</small></div>
              <div className="pi-kpi"><span>{t('Total volume')}</span><strong>{fmtWeight(data.kpiSummary.totalVolume)}</strong><small>{data.unit}</small></div>
              <div className="pi-kpi"><span>{t('Avg duration')}</span><strong>{data.kpiSummary.avgMinutes == null ? '—' : `${data.kpiSummary.avgMinutes}`}</strong><small>min</small></div>
              <div className="pi-kpi"><span>{t('Streak')}</span><strong>{fmtNum(data.kpiSummary.currentStreak)}</strong><small>{t('Best:')} {fmtNum(data.kpiSummary.bestStreak)}</small></div>
              <div className="pi-kpi">
                <span>{t('Body Weight')}</span>
                <strong>{data.bodySummary.weightMetric?.last ? fmtWeight(data.bodySummary.weightMetric.last.y) : '—'}</strong>
                <small>{data.bodySummary.weightMetric?.delta != null ? fmtDelta(data.bodySummary.weightMetric.delta, null, data.unit) : data.unit}</small>
              </div>
            </div>
          </section>

          <nav className="pi-filter-tabs" aria-label={t('Sections')}>
            {FILTER_TABS.map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={'chip' + (tab === id ? ' on' : '')}
                aria-pressed={tab === id}
                onClick={() => setTab(id)}
              >
                {t(label)}
              </button>
            ))}
          </nav>

          {show('improved') && (
            <section className="pi-section" aria-labelledby="pi-improved-title">
              <div className="pi-sec-head">
                <h2 id="pi-improved-title">{t('What you improved')}</h2>
                <span className="tag acc">{data.improved.length}</span>
              </div>
              {data.improved.length ? (
                <div className="pi-card-grid">
                  {data.improved.map(item => <ExerciseInsightCard key={item.key} item={item} tone="good" />)}
                </div>
              ) : (
                <div className="card"><p className="muted small">{t('No clear upward progressions recorded in this period yet.')}</p></div>
              )}
            </section>
          )}

          {show('attention') && (
            <section className="pi-section" aria-labelledby="pi-attention-title">
              <div className="pi-sec-head">
                <h2 id="pi-attention-title">{t('Needs attention')}</h2>
                <span className="tag">{data.regressed.length + data.stalled.length}</span>
              </div>
              {data.regressed.length > 0 && (
                <>
                  <h3 className="pi-subhead pi-text-bad">{t('Declined vs baseline')}</h3>
                  <div className="pi-card-grid">
                    {data.regressed.map(item => <ExerciseInsightCard key={item.key} item={item} tone="bad" />)}
                  </div>
                </>
              )}
              {data.stalled.length > 0 && (
                <>
                  <h3 className="pi-subhead pi-text-warn">{t('Stalled / plateaued')}</h3>
                  <div className="pi-card-grid">
                    {data.stalled.map(item => <ExerciseInsightCard key={item.key} item={item} tone="warn" />)}
                  </div>
                </>
              )}
              {data.underTrainedMuscles.length > 0 && (
                <div className="card pi-alert-card">
                  <h3>{t('Muscles below minimum effective volume (MEV)')}</h3>
                  <p className="small muted">{t('These muscle groups averaged fewer weekly sets than the evidence-based MEV landmark during this period.')}</p>
                  <div className="pi-chip-row">
                    {data.underTrainedMuscles.map(m => (
                      <span key={m.slug} className="tag">{t(m.name)} · {fmtNum(m.weeklySets)}/{m.mev}</span>
                    ))}
                  </div>
                </div>
              )}
              {!data.regressed.length && !data.stalled.length && !data.underTrainedMuscles.length && (
                <div className="card"><p className="muted small">{t('No regressions or stalled exercises detected in this period.')}</p></div>
              )}
              {data.insufficient.length > 0 && (
                <details className="card pi-fold">
                  <summary>{t('Single-session exercises (need more data)')} · {data.insufficient.length}</summary>
                  <ul className="pi-compact-list">
                    {data.insufficient.map(e => <li key={e.key}><span>{exerciseNameFor(e.exercise)}</span><span className="small dim">1 {t('session')}</span></li>)}
                  </ul>
                </details>
              )}
            </section>
          )}

          {show('muscles') && (
            <section className="pi-section" aria-labelledby="pi-muscles-title">
              <div className="pi-sec-head">
                <h2 id="pi-muscles-title">{t('Muscles, volume & effort')}</h2>
              </div>
              <div className="card pi-effort-card">
                <div className="pi-effort-grid">
                  <div><span>{t('Average effort')}</span><strong>{data.effort.avg == null ? '—' : `${data.effort.scale} ${fmtNum(data.effort.avg)}`}</strong></div>
                  <div><span>{t('Hard sets')}</span><strong>{data.effort.hardPct == null ? '—' : `${data.effort.hardPct}%`}</strong></div>
                  <div><span>{t('Rated sets')}</span><strong>{data.effort.rated}/{data.effort.done}</strong></div>
                </div>
                <p className="small dim">{t('Volume landmarks compare average weekly effective sets against MEV, MAV and MRV.')}</p>
              </div>
              <div className="card pi-muscle-list">
                {data.muscleAnalysis.map(m => {
                  const pct = Math.min(100, Math.round((m.weeklySets / Math.max(1, m.mrv)) * 100))
                  return (
                    <div key={m.slug} className="pi-muscle-row">
                      <div className="pi-muscle-meta">
                        <b>{t(m.name)}</b>
                        <span className={`pi-zone-badge pi-zone-${m.zone}`}>{t(ZONE_LABELS[m.zone])}</span>
                      </div>
                      <div className="pi-muscle-bar"><i style={{ width: `${pct}%` }} className={`pi-zone-fill-${m.zone}`} /></div>
                      <div className="pi-muscle-nums">
                        <span>{fmtNum(m.weeklySets)} {t('sets/wk')}</span>
                        <span className="dim">MAV {m.mavLow}–{m.mavHigh} · MRV {m.mrv}</span>
                      </div>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          {show('body') && (
            <section className="pi-section" aria-labelledby="pi-body-title">
              <div className="pi-sec-head">
                <h2 id="pi-body-title">{t('Body & composition')}</h2>
              </div>
              <div className="card pi-body-actions-card">
                <div className="pi-action-row">
                  <Button size="sm" icon="history" onClick={bwHistorySheet}>{t('Weight history')}</Button>
                  <Button size="sm" icon="plus" onClick={() => bwSheet()}>{t('Log body weight')}</Button>
                  <Button size="sm" onClick={() => measurementsSheet()}>{t('Body measurements')}</Button>
                  <Button size="sm" onClick={heightSheet}>{t('Height')}</Button>
                  <Button size="sm" onClick={inBodySheet}>{t('InBody')}</Button>
                </div>
                <div className="pi-kpi-grid">
                  <div className="pi-kpi">
                    <span>{t('Weight entries')}</span>
                    <strong>{fmtNum(data.bodySummary.weightEntryCount)}</strong>
                    <small>{data.bodySummary.weightMetric?.delta != null ? fmtDelta(data.bodySummary.weightMetric.delta, data.bodySummary.weightMetric.percent, data.unit) : '—'}</small>
                  </div>
                  <div className="pi-kpi">
                    <span>{t('BMI')}</span>
                    <strong>{data.bodySummary.bmi ? fmtNum(data.bodySummary.bmi.value) : '—'}</strong>
                    <small>{data.bodySummary.bmi ? t(data.bodySummary.bmi.band) : '—'}</small>
                  </div>
                </div>
                {data.bodySummary.weightMetric?.points?.length > 1 && (
                  <div className="chart pi-inline-chart">
                    <LineChart points={data.bodySummary.weightMetric.points} h={170} unit={data.unit} />
                  </div>
                )}
              </div>
              {data.bodySummary.measurements.length > 0 && (
                <div className="card pi-metrics-grid">
                  <h3>{t('Body measurements')}</h3>
                  <div className="pi-card-grid">
                    {data.bodySummary.measurements.map(m => (
                      <article key={m.key} className="pi-stat-tile">
                        <span>{t(m.label)}</span>
                        <strong>{fmtVal(m.last?.y, m.unit)}</strong>
                        <small>{fmtDelta(m.delta, m.percent, m.unit)}</small>
                      </article>
                    ))}
                  </div>
                </div>
              )}
              {data.bodySummary.inbody.length > 0 && (
                <div className="card pi-metrics-grid">
                  <h3>{t('InBody history')}</h3>
                  <div className="pi-card-grid">
                    {data.bodySummary.inbody.map(m => (
                      <article key={m.key} className="pi-stat-tile">
                        <span>{t(m.label)}</span>
                        <strong>{fmtVal(m.last?.y, m.unit)}</strong>
                        <small>{fmtDelta(m.delta, m.percent, m.unit)}</small>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {show('routines') && (
            <section className="pi-section" aria-labelledby="pi-routines-title">
              <div className="pi-sec-head">
                <h2 id="pi-routines-title">{t('Routines & consistency')}</h2>
              </div>
              <div className="card pi-consistency-card">
                <div className="pi-kpi-grid">
                  <div className="pi-kpi"><span>{t('Active days')}</span><strong>{fmtNum(data.kpiSummary.activeDays)}</strong></div>
                  <div className="pi-kpi"><span>{t('Planned')}</span><strong>{fmtNum(data.kpiSummary.planned)}</strong></div>
                  <div className="pi-kpi"><span>{t('Completed')}</span><strong>{fmtNum(data.kpiSummary.completed)}</strong></div>
                  <div className="pi-kpi"><span>{t('Missed')}</span><strong>{fmtNum(data.kpiSummary.missed)}</strong></div>
                  <div className="pi-kpi"><span>{t('Extra')}</span><strong>{fmtNum(data.kpiSummary.extra)}</strong></div>
                  <div className="pi-kpi"><span>{t('Total time (min)')}</span><strong>{data.kpiSummary.totalMinutes ?? '—'}</strong></div>
                </div>
              </div>
              {data.routines.length > 0 ? (
                <div className="pi-card-grid">
                  {data.routines.map(r => (
                    <article key={r.key} className="card pi-routine-card">
                      <h3>{r.name || t('Routine')}</h3>
                      <div className="pi-routine-stats">
                        <span><small>{t('Sessions')}</small><b>{fmtNum(r.count)}</b></span>
                        <span><small>{t('Avg min')}</small><b>{r.averageMinutes == null ? '—' : Math.round(r.averageMinutes)}</b></span>
                        <span><small>{t('Volume')}</small><b>{fmtWeight(r.volume)} {data.unit}</b></span>
                        <span><small>PRs</small><b>{fmtNum(r.records?.length || 0)}</b></span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="card"><p className="muted small">{t('No routine sessions recorded in this period.')}</p></div>
              )}
            </section>
          )}

          {show('nutrition') && (
            <section className="pi-section" aria-labelledby="pi-nutrition-title">
              <div className="pi-sec-head">
                <h2 id="pi-nutrition-title">{t('Nutrition & activities')}</h2>
              </div>
              {data.nutrition ? (
                <div className="card pi-nutrition-card">
                  <div className="pi-sec-head">
                    <h3>{t('Nutrition averages')}</h3>
                    <span className="tag">{t('{0} days logged', data.nutrition.daysLogged)}</span>
                  </div>
                  <div className="pi-kpi-grid">
                    <div className="pi-kpi"><span>{t('Calories')}</span><strong>{fmtNum(data.nutrition.avgCalories)}</strong><small>{data.nutrition.calorieAdherence != null ? `${data.nutrition.calorieAdherence}% ${t('of goal')}` : 'kcal'}</small></div>
                    <div className="pi-kpi"><span>{t('Protein')}</span><strong>{fmtNum(data.nutrition.avgProtein)}g</strong><small>{data.nutrition.proteinAdherence != null ? `${data.nutrition.proteinAdherence}% ${t('of goal')}` : ''}</small></div>
                    <div className="pi-kpi"><span>{t('Carbs')}</span><strong>{fmtNum(data.nutrition.avgCarbs)}g</strong></div>
                    <div className="pi-kpi"><span>{t('Fat')}</span><strong>{fmtNum(data.nutrition.avgFat)}g</strong></div>
                    <div className="pi-kpi"><span>{t('Water')}</span><strong>{fmtNum(data.nutrition.avgWater)}</strong><small>ml</small></div>
                  </div>
                </div>
              ) : (
                <div className="card"><p className="muted small">{t('No nutrition logs recorded in this period.')}</p></div>
              )}
              {data.activities.length > 0 && (
                <div className="card pi-metrics-grid">
                  <h3>{t('Activity Progress')}</h3>
                  <div className="pi-card-grid">
                    {data.activities.map(m => (
                      <article key={m.key} className="pi-stat-tile">
                        <span>{t(m.activity)} · {t(m.label)}</span>
                        <strong>{fmtVal(m.last?.y, m.unit)}</strong>
                        <small>{fmtDelta(m.delta, m.percent, m.unit)}</small>
                      </article>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  )
}
