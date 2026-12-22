import { fmtDate, fmtWeight } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { bwDeltaColor, bwHistorySheet, bwSheet, goalSheet } from '../sheets.jsx'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import './BodyWeightSummaryCard.css'

export default function BodyWeightSummaryCard({
  S,
  id,
  onLog = () => bwSheet(),
  onGoal = goalSheet,
  onHistory = bwHistorySheet,
  ...rest
}) {
  const weightRows = [...(S.bodyweight || [])].sort(
    (a, b) => String(a.d).localeCompare(String(b.d)) || (Number(a.t) || 0) - (Number(b.t) || 0),
  )
  const bw = weightRows.at(-1)
  const prevBW = weightRows.at(-2)
  const delta = bw && prevBW ? bw.w - prevBW.w : null

  return (
    <section
      className="card home-bodyweight-card"
      id={id}
      aria-labelledby="home-bodyweight-title"
      {...rest}
    >
      <div className="home-bodyweight-heading">
        <div className="home-bodyweight-heading-copy">
          <h2 id="home-bodyweight-title" className="body-weight-title">{t('Body Weight')}</h2>
        </div>
        <div className="home-bodyweight-actions">
          <button type="button" className="iconbtn home-bodyweight-history" aria-label={t('Weight history')} title={t('Weight history')} onClick={onHistory}>
            <Icon name="history" />
          </button>
          <Button size="sm" className="home-bodyweight-log" icon="plus" aria-label={t('Log body weight')} onClick={onLog}>
            {t('Log')}
          </Button>
        </div>
      </div>
      <div className="home-bodyweight-summary">
        <div className="home-bodyweight-current">
          <span className="home-bodyweight-metric">
            <span className="home-bodyweight-label">{t('Current')}</span>
            <span className="home-bodyweight-value"><b>{bw ? fmtWeight(bw.w) : '—'}</b>{bw && <span>{S.unit}</span>}</span>
          </span>
        </div>
        <div className="home-bodyweight-target">
          <Button className="home-bodyweight-goal" aria-label={t('Target weight')} onClick={onGoal}>
            <span className="home-bodyweight-metric">
              <span className="home-bodyweight-label"><Icon name="target" />{t('Target weight')}</span>
              <span className={'home-bodyweight-value' + (S.targetW ? ' has-goal' : '')}><b>{S.targetW ? fmtWeight(S.targetW) : t('Goal')}</b>{!!S.targetW && <span>{S.unit}</span>}</span>
            </span>
          </Button>
        </div>
      </div>
      {bw && !!delta && (
        <span className="home-bodyweight-change" style={{ color: bwDeltaColor(delta, bw.w) }}>
          <Icon name={delta > 0 ? 'arrowUp' : 'arrowDown'} />
          <span>{t('Since previous: {0}', fmtWeight(Math.abs(delta)) + ' ' + S.unit)}</span>
        </span>
      )}
      {!bw && (
        <p className="muted small home-bodyweight-empty">
          {t('No entries yet — log your weight to start the curve. TGym asks once per day when a reading is missing.')}
        </p>
      )}
      {bw && (
        <footer className="home-bodyweight-footer">
          <time className="home-bodyweight-last" dateTime={bw.d}>{fmtDate(bw.d, false)}</time>
        </footer>
      )}
    </section>
  )
}
