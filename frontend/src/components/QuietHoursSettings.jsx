import { useStore, DEF } from '../store/useStore.js'
import { localTZ } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import ReminderPanel, { useReminderActions } from './ReminderPanel.jsx'
import ReminderTimeField from './ReminderTimeField.jsx'
import { Switch } from './ui.jsx'

export default function QuietHoursSettings() {
  const S = useStore(s => s.S), { commit, busy, error } = useReminderActions('workout')
  const r = { ...DEF.reminder, ...S.reminder }
  const patch = changes => commit(s => { s.reminder = { ...DEF.reminder, ...s.reminder, ...changes, tz: localTZ() } })

  return (
    <ReminderPanel
      title={t('Quiet hours')}
      description={t('Applies to all reminder notifications. Alerts in this period move to its end.')}
      icon="moon"
      checked={!!r.quietOn}
      busy={busy}
      onToggle={v => patch({ quietOn: v })}
    >
      {r.quietOn && (
        <div className="reminder-times">
          <ReminderTimeField label={t('Quiet period') + ' · ' + t('Start')} value={r.quietStart ?? '22:00'} onChange={v => patch({ quietStart: v })} timeZone={localTZ()} />
          <ReminderTimeField label={t('Quiet period') + ' · ' + t('End')} value={r.quietEnd ?? '07:00'} onChange={v => patch({ quietEnd: v })} timeZone={localTZ()} />
        </div>
      )}
      {error && <p className="reminder-feedback warning" role="alert">{error}</p>}
    </ReminderPanel>
  )
}
