import { useEffect, useRef, useState } from 'react'
import { Capacitor, registerPlugin } from '@capacitor/core'
import { useUI } from '../store/useUI.js'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { Button } from './ui.jsx'
import Icon from './Icon.jsx'
import { activatePwaUpdate, checkForAppUpdate, dismissUpdate, updateUrlFor } from '../lib/app-update.js'
import { APP_DISTRIBUTION } from '../lib/app-meta.js'
import { createBackup } from '../lib/backup.js'
import { savePreUpdateBackup } from '../lib/web-state.js'
import { initializeUpdatePush } from '../lib/update-push.js'

const Installer = registerPlugin('AppInstaller')
const distribution = Capacitor.isNativePlatform() ? APP_DISTRIBUTION : 'pwa'
async function snapshotBeforeUpdate() {
  const data = JSON.stringify(createBackup(useStore.getState().S))
  if (Capacitor.isNativePlatform()) {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    await Filesystem.writeFile({path:'tgym-pre-update.json', directory:Directory.Data, encoding:Encoding.UTF8, data})
  } else await savePreUpdateBackup(data)
  if (useStore.getState().S.cloudSync?.on) useStore.getState().update(s => { s.cloudSync.dirtyAt = Date.now() })
}
function UpdateDialog({manifest, close}) {
  const [busy, setBusy] = useState(false), [percent, setPercent] = useState(0)
  const [permission, setPermission] = useState(false), [error, setError] = useState('')
  useEffect(() => {
    if (Capacitor.getPlatform() !== 'android') return
    let gone = false, listener
    Installer.addListener('progress', e => setPercent(e.percent)).then(h => { if (gone) void h.remove(); else listener = h })
    return () => { gone = true; void listener?.remove() }
  }, [])
  const install = async () => {
    setBusy(true); setError('')
    try {
      await snapshotBeforeUpdate()
      if (distribution === 'github' && Capacitor.getPlatform() === 'android') {
        const result = permission ? await Installer.resumeInstall() : await Installer.install({url: manifest.android.apk, sha256:manifest.android.sha256, versionCode:manifest.versionCode})
        setPermission(!!result.permissionRequired)
        if (result.installerOpened) close()
      } else if (distribution === 'pwa') {
        const reg = await navigator.serviceWorker?.getRegistration()
        await activatePwaUpdate(reg, navigator.serviceWorker, () => location.reload())
      } else {
        const url = updateUrlFor(manifest, distribution)
        if (!url) throw new Error('Update unavailable')
        const { Browser } = await import('@capacitor/browser')
        await Browser.open({url}); close()
      }
    } catch (error) {
      setError(error?.code === 'pre_update_backup_failed'
        ? t('Could not save the pre-update backup. Check available storage and try again. Your TGym data was kept.')
        : t('Update failed. Please try again.'))
    }
    finally { setBusy(false) }
  }
  return <div className="app-update-modal">
    <div className="app-update-badge" aria-hidden="true"><Icon name="arrowUp" size={24} /></div>
    <span className="app-update-version">v{manifest.version}</span>
    <h3>{t('Update available')}</h3>
    <p className="app-update-copy">{t('TGym {0} is available.', manifest.version)}</p>
    {!!manifest.notes?.length && <ul className="app-update-notes">{manifest.notes.map((note,i) => <li key={i}>{note}</li>)}</ul>}
    {busy && <progress className="app-update-progress" max="100" value={percent} />}
    {permission && <p className="app-update-hint">{t('Allow updates from TGym in Android settings, then return and tap Update.')}</p>}
    {error && <p className="app-update-error" role="alert">{error}</p>}
    <div className="app-update-actions">
      <Button variant="primary" disabled={busy} onClick={install}>{busy ? `${t('Working…')} ${percent}%` : t('Update')}</Button>
      {!manifest.mandatory && <Button variant="ghost" disabled={busy} onClick={() => {dismissUpdate(manifest.version, distribution); close()}}>{t('Later')}</Button>}
    </div>
  </div>
}
let visibleVersion = null
export function showUpdateSheet(manifest) {
  if (visibleVersion === manifest.version) return
  visibleVersion = manifest.version
  useUI.getState().openSheet(close => <UpdateDialog manifest={manifest} close={close} />, {
    kind: 'center',
    locked: !!manifest.mandatory,
    onClose: () => { visibleVersion = null },
  })
}
export async function manualUpdateCheck() {
  const result = await checkForAppUpdate({force:true, distribution})
  if (result.update) showUpdateSheet(result.update)
  else useUI.getState().toast(t('TGym is up to date.'))
  return result
}
export function UpdateCheckButton() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false), [message, setMessage] = useState('')
  const check = async () => {
    if (running.current) return
    running.current = true; setBusy(true); setMessage('')
    try {
      const result = await manualUpdateCheck()
      setMessage(result.update ? t('TGym {0} is available.', result.update.version) : t('TGym is up to date.'))
    } catch {
      setMessage(t('Could not check for updates. Check your connection and try again.'))
    } finally { running.current = false; setBusy(false) }
  }
  return <div style={{margin:'12px 0'}}>
    <Button disabled={busy} aria-busy={busy} onClick={check}>{t(busy ? 'Checking for updates…' : 'Check for updates')}</Button>
    <div role="status" aria-live="polite">{message}</div>
  </div>
}
export default function AppUpdate() {
  useEffect(() => {
    let gone = false, stopPush = () => {}, pushActive = false, pushPending = false
    const check = (force = false) => checkForAppUpdate({force, distribution}).then(r => {if (!gone && r.update) showUpdateSheet(r.update)}).catch(() => {})
    const ensurePush = (requestPermission = false) => {
      if (gone || pushActive || pushPending) return
      pushPending = true
      void initializeUpdatePush(() => {if (!gone) void check(true)}, { requestPermission })
        .then(stop => {
          if (gone) { stop?.(); return }
          stopPush = stop || (() => {})
          pushActive = !!stop?.active
        })
        .catch(() => {})
        .finally(() => { pushPending = false })
    }
    // Native builds check immediately on launch, bypassing the background interval throttle.
    // The four-hour interval still limits subsequent automatic checks while the app remains open.
    void check(Capacitor.isNativePlatform())
    ensurePush(true)
    const visible = () => {
      if (document.visibilityState === 'visible') {
        ensurePush(false)
        void check(Capacitor.isNativePlatform())
      }
    }
    const online = () => {
      ensurePush(false)
      void check(Capacitor.isNativePlatform())
    }
    const interval = setInterval(() => {if (document.visibilityState === 'visible') void check()}, 4 * 60 * 60 * 1000)
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', online)
    return () => {gone = true; stopPush(); clearInterval(interval); document.removeEventListener('visibilitychange',visible); window.removeEventListener('online',online)}
  }, [])
  return null
}
