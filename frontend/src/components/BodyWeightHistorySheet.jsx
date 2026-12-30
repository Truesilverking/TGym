import { useMemo } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { fmtDate, fmtWeight } from '../lib/format.js'
import { t, dateLocale } from '../lib/i18n.js'
import { deleteBodyWeightDay, deleteBodyWeightSample, sortBodyWeightRows } from '../lib/bodyweight-history.js'
import Icon from './Icon.jsx'
import { Button } from './ui.jsx'
import './BodyWeightHistorySheet.css'

export default function BodyWeightHistorySheet({ onAdd, onEdit, onConfirm, deltaColor }) {
  const S = useStore(s => s.S)
  const unit = S.unit || 'kg'

  const rows = useMemo(() => sortBodyWeightRows(S.bodyweight || []), [S.bodyweight])
  const newestFirst = useMemo(() => [...rows].reverse(), [rows])

  const stats = useMemo(() => {
    if (!rows.length) return null
    const values = rows.map(r => Number(r.w)).filter(v => Number.isFinite(v) && v > 0)
    return {
      count: rows.length,
      latest: rows.at(-1).w,
      min: Math.min(...values),
      max: Math.max(...values),
    }
  }, [rows])

  const formatTime = ts => {
    const n = Number(ts)
    if (!Number.isFinite(n) || n <= 0) return ''
    try { return new Date(n).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit' }) }
    catch { return '' }
  }

  const removeDay = row => {
    const perform = async () => {
      try {
        await useStore.getState().updateAtomic(s => {
          s.bodyweight = deleteBodyWeightDay(s.bodyweight, row.d)
        })
        await useStore.getState().flushPersistence()
        useUI.getState().toast(t('Weight deleted'))
      } catch {
        useUI.getState().toast(t('Could not save. Check available storage and try again.'))
      }
    }
    onConfirm({
      title: t('Delete weight entry?'),
      message: `${fmtDate(row.d, true)} · ${fmtWeight(row.w)} ${unit}`,
      confirmText: t('Delete'),
      danger: true,
      onConfirm: () => { void perform() },
    })
  }

  const removeSample = (row, sample) => {
    const perform = async () => {
      try {
        await useStore.getState().updateAtomic(s => {
          s.bodyweight = deleteBodyWeightSample(s.bodyweight, row.d, sample.id)
        })
        await useStore.getState().flushPersistence()
        useUI.getState().toast(t('Weight deleted'))
      } catch {
        useUI.getState().toast(t('Could not save. Check available storage and try again.'))
      }
    }
    onConfirm({
      title: t('Delete reading?'),
      message: `${fmtDate(row.d, true)} · ${fmtWeight(sample.w)} ${unit}`,
      confirmText: t('Delete'),
      danger: true,
      onConfirm: () => { void perform() },
    })
  }

  return (
    <div className="bw-history-sheet">
      <div className="bw-history-head">
        <div>
          <h3>{t('Weight history')}</h3>
          <p className="small muted">{stats ? t('{0} entries recorded', stats.count) : t('No entries yet')}</p>
        </div>
        <Button size="sm" variant="primary" icon="plus" onClick={onAdd}>{t('Add')}</Button>
      </div>

      {stats && (
        <div className="bw-history-summary">
          <div><span>{t('Latest')}</span><strong>{fmtWeight(stats.latest)} <small>{unit}</small></strong></div>
          <div><span>{t('Lowest')}</span><strong>{fmtWeight(stats.min)} <small>{unit}</small></strong></div>
          <div><span>{t('Highest')}</span><strong>{fmtWeight(stats.max)} <small>{unit}</small></strong></div>
        </div>
      )}

      {newestFirst.length ? (
        <div className="bw-history-list" role="list">
          {newestFirst.map((row, idx) => {
            const prev = newestFirst[idx + 1] || null
            const delta = prev ? row.w - prev.w : null
            const showDelta = delta != null && Math.abs(delta) >= 0.05
            const samples = Array.isArray(row.samples) ? row.samples : []
            const hasMultiple = samples.length > 1
            const hasHealthConnect = samples.some(s => s?.source === 'health-connect' || s?.source === 'withings')
            return (
              <article key={row.d} className="bw-history-item" role="listitem">
                <div className="bw-history-row">
                  <div className="bw-history-main">
                    <div className="bw-history-weight">
                      <strong>{fmtWeight(row.w)}</strong>
                      <span>{unit}</span>
                      {showDelta && (
                        <small className="bw-history-delta" style={{ color: deltaColor ? deltaColor(delta, row.w) : 'var(--label-2)' }}>
                          {delta > 0 ? '+' : '−'}{fmtWeight(Math.abs(delta))} {unit}
                        </small>
                      )}
                    </div>
                    <div className="bw-history-meta">
                      <time dateTime={row.d}>{fmtDate(row.d, true)}</time>
                      {hasMultiple && <span className="tag">{t('{0} readings', samples.length)}</span>}
                      {hasHealthConnect && <span className="tag">Withings</span>}
                    </div>
                  </div>
                  <div className="bw-history-actions">
                    <button type="button" className="iconbtn" aria-label={t('Edit')} title={t('Edit')} onClick={() => onEdit(row)}>
                      <Icon name="pencil" />
                    </button>
                    <button type="button" className="iconbtn bw-history-del" aria-label={t('Delete')} title={t('Delete')} onClick={() => removeDay(row)}>
                      <Icon name="trash" />
                    </button>
                  </div>
                </div>
                {hasMultiple && (
                  <details className="bw-history-samples">
                    <summary>{t('Edit individual readings')}</summary>
                    <ul>
                      {samples.map((sample, sIdx) => (
                        <li key={sample.id || sIdx}>
                          <div className="bw-sample-copy">
                            <b>{fmtWeight(sample.w)} {unit}</b>
                            {formatTime(sample.t) && <span className="small dim">{formatTime(sample.t)}</span>}
                          </div>
                          <div className="bw-history-actions">
                            <button type="button" className="iconbtn" aria-label={t('Edit')} onClick={() => onEdit(row, sample)}>
                              <Icon name="pencil" />
                            </button>
                            <button type="button" className="iconbtn bw-history-del" aria-label={t('Delete')} onClick={() => removeSample(row, sample)}>
                              <Icon name="trash" />
                            </button>
                          </div>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
              </article>
            )
          })}
        </div>
      ) : (
        <div className="bw-history-empty">
          <p className="muted small">{t('No weight entries recorded yet. Add your first weigh-in to track your history.')}</p>
          <Button variant="primary" icon="plus" onClick={onAdd}>{t('Log body weight')}</Button>
        </div>
      )}
    </div>
  )
}
