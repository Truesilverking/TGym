import { removeRoutineAssignments } from '../lib/daily-plan.js'
import { openActivityEditor } from '../components/Activities.jsx'
import { useNavigate, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { duplicateRoutine } from '../lib/routine-order.js'
import { exOr } from '../lib/exercises.js'
import { activeProfile, exAvailable } from '../lib/equipment.js'
import { uid } from '../lib/format.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { supersetUnits, cleanupSg, exLine } from '../lib/history.js'
import { Thumb } from '../components/Media.jsx'
import { glyphPicker, exercisePicker, exConfigSheet, confirmSheet } from '../sheets.jsx'
import Icon from '../components/Icon.jsx'
import { glyphOf } from '../lib/glyphs.js'
import { Button, SelectRow } from '../components/ui.jsx'
import { POLICIES_FOR, POLICY_NAME, POLICY_DESC } from '../lib/progression.js'
import BodyMap from '../components/BodyMap.jsx'
import { routineMuscleSheet } from '../components/RoutineMusclePreview.jsx'
import { loadOfRoutine, rankOf, MUSCLE_NAME } from '../lib/muscles.js'

export default function RoutineEdit() {
  const nav = useNavigate()
  const { id } = useParams()
  const S = useStore(s => s.S)
  const update = useStore(s => s.update)
  const r = S.routines.find(x => x.id === id)
  useEffect(() => { if (!r) nav('/plan') }, [!!r])
  // Editing here has no explicit "save" — every field change persists immediately. A single
  // auto-backup on the way out (not per keystroke) covers the whole editing session, deletion
  // included: this still unmounts after the delete button navigates away.
  useEffect(() => () => useStore.getState().autoBackupNow(), [])
  if (!r) return null

  const edit = fn => update(s => { fn(s.routines.find(x => x.id === id).ex) })
  const fillSlot = slot => exercisePicker(ex => exConfigSheet(ex, null, cfg => update(s => {
    const routine = s.routines.find(x => x.id === id)
    routine.ex.push({ id: ex.id, ...cfg })
    routine.guideSlots = (routine.guideSlots || []).filter(x => x.id !== slot.id)
  }), null, r, { sets: slot.sets, repsMin: slot.repsMin, reps: slot.reps, restSec: slot.restSec }))
  const move = (i, dir) => edit(ex => { const j = i + dir; if (j < 0 || j >= ex.length) return;[ex[i], ex[j]] = [ex[j], ex[i]]; cleanupSg(ex) })
  const toggleLink = i => edit(ex => {
    if (i < 1) return
    const cur = ex[i], prev = ex[i - 1]
    if (cur.sg && prev.sg && cur.sg === prev.sg) delete cur.sg
    else { const gid = prev.sg || ('sg' + uid()); prev.sg = gid; cur.sg = gid }
    cleanupSg(ex)
  })

  const units = supersetUnits(r.ex)
  const unitFirst = new Set(units.filter(u => u.length > 1).map(u => u[0]))
  const inSS = new Set(units.filter(u => u.length > 1).flat())
  const profile = activeProfile(S)
  const missingCount = profile ? r.ex.filter(e => !exAvailable(S, exOr(e.id))).length : 0

  return <div className="narrow routine-edit">
    <div className="hdr">
      <button className="iconbtn" onClick={() => nav('/plan')} aria-label={t('Routine')}><Icon name="chevronLeft" /></button>
      <div style={{ flex: 1, minWidth: 0, margin: '0 12px' }}>
        <input className="input" aria-label={t('Routine')} defaultValue={r.name} style={{ fontWeight: 600, fontSize: 20, letterSpacing: '-.021em' }}
          onChange={e => update(s => { s.routines.find(x => x.id === id).name = e.target.value.trim() || t('Routine') })} />
      </div>
      <button className="iconbtn" aria-label={t('Pick an icon')} onClick={() => glyphPicker(r.emoji, g => update(s => { s.routines.find(x => x.id === id).emoji = g }))}><Icon name={glyphOf(r.emoji)} /></button>
    </div>

    <div className="sect-b" style={{ marginBottom: 16 }}>
      <SelectRow icon="chartLine" title={t('Progression')} sheetTitle={t('Progression')}
        value={r.prog || 'linear'} onChange={v => update(s => { s.routines.find(x => x.id === id).prog = v })}
        options={POLICIES_FOR.reps.map(p => ({ value: p, label: t(POLICY_NAME[p]), subtitle: t(POLICY_DESC[p]) }))} />
      <SelectRow icon="timer" title={t('Rest between sets')} value={r.restSec ?? ''} onChange={v => update(s => { const x = s.routines.find(x => x.id === id); if (v === '') delete x.restSec; else x.restSec = v })}
        options={[{ value: '', label: t('Follow global setting') }, ...[0, 30, 45, 60, 90, 120, 150, 180, 240, 300].map(v => ({ value: v, label: v ? v + 's' : t('Off') }))]} />
      <SelectRow icon="link" title={t('Rest after a superset round')} value={r.supersetRoundRestSec ?? ''} onChange={v => update(s => { const x = s.routines.find(x => x.id === id); if (v === '') delete x.supersetRoundRestSec; else x.supersetRoundRestSec = v })}
        options={[{ value: '', label: t('Follow global setting') }, ...[0, 30, 60, 90, 120, 150, 180, 240, 300].map(v => ({ value: v, label: v ? v + 's' : t('Off') }))]} />
    </div>

    {missingCount > 0 && <div className="card" style={{ marginBottom: 16, borderColor: 'var(--orange)' }}>
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <Icon name="warning" style={{ color: 'var(--orange)' }} />
        <div className="small">{t('{0} of {1} exercises need equipment outside "{2}"', missingCount, r.ex.length, profile.name)}</div>
      </div>
    </div>}

    {!!r.guideSlots?.length && <div className="card" style={{ marginBottom: 16 }}>
      <h2>{t('Complete your routine')}</h2>
      <div className="small dim" style={{ marginBottom: 10 }}>{t('Choose the movement you prefer for each guided space.')}</div>
      <div className="list">{r.guideSlots.map(slot => <button type="button" className="item" key={slot.id} onClick={() => fillSlot(slot)}>
        <span className="lrow-i"><Icon name="plus" /></span>
        <div className="grow"><div className="tt">{t(slot.label)}</div><div className="ss">{t(slot.hint)}</div><div className="ss accent">{slot.sets} × {slot.repsMin}–{slot.reps} · {slot.restSec}s</div></div>
        <Icon name="chevronRight" className="chev" />
      </button>)}</div>
    </div>}

    {r.ex.length ? <div className="list">{r.ex.map((e, i) => {
      // An unresolvable id is shown rather than skipped — hiding it left an entry you
      // could neither see nor delete, but that still turned up in the workout.
      const ex = exOr(e.id)
      const noEquip = profile && !exAvailable(S, ex)
      const linkedPrev = i > 0 && e.sg && r.ex[i - 1].sg === e.sg
      return <div key={i}>
        {unitFirst.has(i) && <div className="ss-label"><Icon name="link" />{t('Superset')}</div>}
        <div className={'item' + (inSS.has(i) ? ' in-ss' : '')}>
        <button type="button" className="routine-exercise-open" onClick={() => {
          exConfigSheet(ex, e, cfg => edit(x => { x[i] = { id: x[i].id, sg: x[i].sg, ...cfg } }), () => edit(x => { x.splice(i, 1); cleanupSg(x) }), r)
        }}>
          <Thumb ex={ex} />
          <div className="grow"><div className="tt capitalize">{exerciseNameFor(ex, { entry: e, routineId: r.id })}</div><div className="ss">{exLine(e, S.unit)}</div>
            {e.note && <div className="small dim" style={{ marginTop: 2 }}>{e.note}</div>}</div>
          {noEquip && <span className="tag" style={{ color: 'var(--orange)', borderColor: 'var(--orange)' }} title={t('Needs {0} — not in your active profile', t(ex.eq))}><Icon name="warning" /></span>}
        </button>
          <div className="routine-exercise-controls" style={{ display: 'flex', flexDirection: 'column', gap: 2, flex: 'none', alignItems: 'center' }}>
            {i > 0 && <button className={'iconbtn' + (linkedPrev ? ' on-ss' : '')} title={t('Superset with exercise above')} style={{ width: 32, height: 28, borderRadius: 8, fontSize: 15 }} onClick={ev => { ev.stopPropagation(); toggleLink(i) }}><Icon name="link" /></button>}
            <div style={{ display: 'flex', gap: 2 }}>
              <button className="iconbtn" disabled={i === 0} aria-label={t('Move up')} style={{ width: 28, height: 24, borderRadius: 7, fontSize: 12 }} onClick={ev => { ev.stopPropagation(); move(i, -1) }}><Icon name="chevronUp" /></button>
              <button className="iconbtn" disabled={i === r.ex.length - 1} aria-label={t('Move down')} style={{ width: 28, height: 24, borderRadius: 7, fontSize: 12 }} onClick={ev => { ev.stopPropagation(); move(i, 1) }}><Icon name="chevronDown" /></button>
            </div>
          </div>
        </div>
      </div>
    })}</div> : <div className="empty"><div className="ico"><Icon name="dumbbell" /></div>{t('No exercises yet — add your first one.')}</div>}

    {/* Coverage of the routine as planned, so a gap shows up while you're building it
        rather than after a month of training around it. */}
    {r.ex.length > 0 && (() => {
      const load = loadOfRoutine(r)
      const { worked } = rankOf(load)
      return <div className="card" style={{ marginTop: 12 }}>
        <div className="row between" style={{ marginBottom: 8 }}>
          <h2 style={{ margin: 0 }}>{t('What this session hits')}</h2>
          <Button size="sm" variant="tinted" icon="info" onClick={() => routineMuscleSheet(r.id)}>{t('Muscles trained')}</Button>
        </div>
        <BodyMap load={load} body={S.body} />
        <div className="mchips">
          {worked.slice(0, 6).map(m => <span key={m} className="mchip">{t(MUSCLE_NAME[m])}</span>)}
        </div>
      </div>
    })()}

    <div style={{ height: 12 }} />
    <div className="row" style={{ gap: 8 }}>
      <Button variant="primary" style={{ flex: 2 }} onClick={() => exercisePicker(ex => exConfigSheet(ex, null, cfg => edit(x => { x.push({ id: ex.id, ...cfg }) }), null, r))} icon="plus">{t('Add exercise')}</Button>
      <Button style={{ flex: 1 }} onClick={() => openActivityEditor({ routineId: id })}>{t('Add activity')}</Button>
    </div>
    <div style={{ height: 10 }} />
    <Button icon="copy" onClick={() => {
      let created = null
      update(s => { created = duplicateRoutine(s, id, name => t('{0} (Copy)', name)) })
      if (created) {
        useUI.getState().toast(t('Routine duplicated'))
        nav('/plan/r/' + created.id)
      }
    }}>{t('Duplicate routine')}</Button>
    <div style={{ height: 10 }} />
    <Button variant="danger" onClick={() => confirmSheet({
      title: t('Delete routine?'), message: t('“{0}” and its exercises will be removed.', r.name), confirmText: t('Delete'), danger: true,
      onConfirm: () => {
        update(s => {
          s.routines = s.routines.filter(x => x.id !== id)
          removeRoutineAssignments(s,id)
        })
        nav('/plan')
      }
    })}>{t('Delete routine')}</Button>
  </div>
}
