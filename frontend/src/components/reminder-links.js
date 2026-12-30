import { openMeasurementEntry } from '../sheets.jsx'

export function openReminderLink(link, navigate) {
  if (link === 'weight') { openMeasurementEntry('weight'); return }
  if (link === 'measurements') { openMeasurementEntry('bodyMeasurements'); return }
  if (link === 'body') { navigate('/body'); return }
  if (link === 'nutrition') { navigate('/nutrition'); return }
  if (link === 'routine') { navigate('/plan'); return }
  navigate('/home')
}
