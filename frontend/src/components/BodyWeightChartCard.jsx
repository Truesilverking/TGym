import { useMemo, useState } from 'react'
import { fmtDate, fmtNum, fmtWeight } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { weeklyWeightRate, weightMovingAverage } from '../lib/weight-trend.js'
import { bwDeltaColor, bwSheet, goalSheet } from '../sheets.jsx'
import Icon from './Icon.jsx'
import LineChart from './LineChart.jsx'
import { Button, Segmented } from './ui.jsx'
import './BodyWeightChartCard.css'

const DAY_MS = 86400000

const parsePointTime = row => {
  if (Number.isFinite(Number(row?.t)) && Number(row.t) > 0) return Number(row.t)
  const iso = String(row?.d || '').trim()
  return iso ? new Date(iso + 'T12:00:00').getTime() : NaN
}

export default function BodyWeightChartCard({
  S,
  now = Date.now(),
  id = 'training-bodyweight',
  onLog = () => bwSheet(),
  onGoal = goalSheet,
}) {
  const [range, setRange] = useState(90)
  const titleId = id ? `${id}-title` : undefined

  const allRows = useMemo(
    () => [...(S.bodyweight || [])]
      .filter(row => row && Number.isFinite(Number(row.w)))
      .sort((a, b) => String(a.d || '').localeCompare(String(b.d || '')) || (Number(a.t) || 0) - (Number(b.t) || 0)),
    [S.bodyweight],
  )
  const latest = allRows.at(-1) || null
  const prev = allRows.at(-2) || null
  const delta = latest && prev ? latest.w - prev.w : null

  const bwPts = useMemo(
    () => allRows
      .map(b => ({ t: parsePointTime(b), y: Number(b.w), d: b.d }))
      .filter(p => Number.isFinite(p.t) && (range === 0 || p.t > now - range * DAY_MS)),
    [allRows, range, now],
  )
  const bwTrendPts = useMemo(() => weightMovingAverage(bwPts, 7), [bwPts])
  const bwRate = useMemo(() => weeklyWeightRate(bwPts), [bwPts])

  return (
    <section className="card bodyweight-chart-card" id={id} aria-labelledby={titleId}>
      <div className="bw-card-head">
        <h2 id={titleId} className="body-weight-title">{t('Body Weight')}</h2>
        <div className="bw-card-actions">
          <Button
            size="sm"
            icon="target"
            className="bw-card-goal"
            aria-label={t('Target weight')}
            style={S.targetW ? { color: 'var(--yellow)' } : undefined}
            onClick={onGoal}
          >
            {S.targetW ? fmtWeight(S.targetW) : t('Goal')}
          </Button>
          <Button size="sm" icon="plus" className="bw-card-log" aria-label={t('Log body weight')} onClick={onLog}>
            {t('Log')}
          </Button>
        </div>
      </div>

      {latest && (
        <div className="bw-card-kpi">
          <div className="bw-card-current">
            <strong className="bw-card-value">{fmtWeight(latest.w)}</strong>
            <span className="bw-card-unit">{S.unit}</span>
            {latest.d && <time className="bw-card-date" dateTime={latest.d}>{fmtDate(latest.d, false)}</time>}
          </div>
          {!!delta && (
            <span className="bw-card-delta" style={{ color: bwDeltaColor(delta, latest.w) }}>
              <Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} />
              <span>{fmtWeight(Math.abs(delta)) + ' ' + S.unit}</span>
            </span>
          )}
        </div>
      )}

      {allRows.length > 0 ? (
        <>
          <Segmented
            className="seg-range bw-card-range"
            value={range}
            onChange={setRange}
            options={[
              { value: 30, label: '1M' },
              { value: 90, label: '3M' },
              { value: 365, label: '1Y' },
              { value: 0, label: t('All') },
            ]}
          />
          <div className="bw-chart-frame">
            <div className="chart">
              <LineChart points={bwPts} trendPoints={bwTrendPts} h={172} unit={S.unit} goal={S.targetW} />
            </div>
          </div>
          {bwTrendPts.length >= 2 && (
            <div className="bw-trend-row small dim">
              <span className="bw-legend-item">
                <span className="bw-weight-swatch" aria-hidden="true" />
                <span>{t('Weight')}</span>
              </span>
              <span className="bw-legend-item">
                <span className="bw-trend-swatch" aria-hidden="true" />
                <span>{t('7-day trend')}</span>
              </span>
              {bwRate != null && (
                <span style={{ color: bwDeltaColor(bwRate, latest?.w || 0), fontWeight: 600 }}>
                  · {(bwRate > 0 ? '+' : bwRate < 0 ? '−' : '') + fmtNum(Math.abs(bwRate)) + ' ' + S.unit + '/' + t('wk')}
                </span>
              )}
            </div>
          )}
        </>
      ) : (
        <p className="muted small bw-card-empty">
          {t('No entries yet — log your weight to start the curve. TGym asks once per day when a reading is missing.')}
        </p>
      )}
    </section>
  )
}
