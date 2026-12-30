import { todayISO } from './lib/format.js'
import { dailyPlan } from './lib/daily-plan.js'
import { syncWebAudioPreferences } from './lib/web-audio-preferences.js'
import { createContext, lazy, Suspense, useContext, useEffect, useLayoutEffect, useRef } from 'react'
import { HashRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { useStore } from './store/useStore.js'
import { useUI } from './store/useUI.js'
import { primeAudio, stopSound, reportSoundError } from './lib/sound.js'
import { syncNativeSounds } from './lib/native-sound.js'
import { bindUI } from './components/ui.jsx'
import { ACCENTS } from './lib/format.js'
import { setLang, useLang, t, LANGS } from './lib/i18n.js'
import { setNav } from './lib/nav.js'
import { initBackButton } from './lib/back.js'
import { useWakeLock } from './lib/wakelock.js'
import { startFlow, openMeasurementEntry } from './sheets.jsx'
import Icon from './components/Icon.jsx'
import TabBar from './components/TabBar.jsx'
import ModuleDeck from './components/ModuleDeck.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import Modals from './components/Modals.jsx'
import Toast from './components/Toast.jsx'
import RestTimer from './components/RestTimer.jsx'
const Login = lazy(() => import('./views/Login.jsx'))
const MobileOnboarding = lazy(() => import('./views/MobileOnboarding.jsx'))
const RoutineEdit = lazy(() => import('./views/RoutineEdit.jsx'))
import Workout from './views/Workout.jsx'
const Settings = lazy(() => import('./views/Settings.jsx'))
const Admin = lazy(() => import('./views/Admin.jsx'))
import AppLock from './components/AppLock.jsx'
import AppUpdate from './components/AppUpdate.jsx'
import OfflineStatus from './components/OfflineStatus.jsx'
import ProfileRecovery from './components/ProfileRecovery.jsx'
import AppTour from './components/AppTour.jsx'
import { SmartScaleAutoSync } from './components/SmartScale.jsx'
import { backupToGoogleDrive, cloudBackupDue } from './lib/cloud-sync.js'
import { MOBILE, syncReminder } from './lib/mobile.js'
import { applyReminderAction } from './lib/reminder-actions.js'
import { openReminderLink } from './components/reminder-links.js'
import { workoutInactivitySheet } from './sheets.jsx'
import { syncWorkoutNotification } from './lib/workout-notification.js'
import { installViewportLayout } from './lib/viewport.js'
import { syncSystemAppearance } from './lib/system-appearance.js'
import { EXIDX } from './lib/exercises.js'
import { prefetchExerciseMedia } from './lib/exercise-media-cache.js'

bindUI(useUI)   // lets the shared controls open sheets without importing the store at module scope

// theme === 'system' follows the OS/browser preference instead of a fixed choice.
const resolveTheme = theme => ['light', 'dark', 'amoled'].includes(theme)
  ? theme
  : (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')

function applyPrefs(theme, accent, reduceMotion = false) {
  const de = document.documentElement
  const resolved = resolveTheme(theme)
  de.dataset.theme = resolved
  de.dataset.accent = ACCENTS[accent] ? accent : 'lime'
  de.dataset.reduceMotion = reduceMotion ? 'true' : 'false'
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.content = resolved === 'light' ? '#f3f2ee' : (resolved === 'amoled' ? '#000000' : '#0d0d0c')
  syncSystemAppearance(de.dataset.theme)
}

export function ThemePreferences() {
  const { theme, accent, reduceMotion, lang } = useStore(
    useShallow(s => ({ theme: s.S.theme, accent: s.S.accent, reduceMotion: s.S.reduceMotion, lang: s.S.lang }))
  )
  const language = Object.hasOwn(LANGS, lang) ? lang : 'en'
  useLayoutEffect(() => installViewportLayout(), [])
  useLayoutEffect(() => { applyPrefs(theme, accent, reduceMotion) }, [theme, accent, reduceMotion])
  // 'system' needs to react live if the OS theme flips while the app is open, not just on
  // the next mount — a fixed 'dark'/'light' choice never re-fires this since matchMedia
  // isn't consulted for those.
  useEffect(() => {
    if (theme !== 'system' || !window.matchMedia) return
    const mql = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyPrefs(theme, accent, reduceMotion)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [theme, accent, reduceMotion])
  useEffect(() => { setLang(language) }, [language])
  useEffect(() => { document.documentElement.lang = language }, [language])
  return null
}

const WorkoutLinkContext = createContext(null)
function createWorkoutLinkInbox() {
  let pending = false, subscriber = null
  const deliver = () => {
    if (!pending || !subscriber) return
    pending = false
    subscriber()
  }
  return {
    receive() { pending = true; deliver() },
    subscribe(open) {
      subscriber = open; deliver()
      return () => { if (subscriber === open) subscriber = null }
    },
  }
}

// The PIN screen unmounts Shell. Keep native intents in memory until an unlocked,
// hydrated Shell can consume them, without exposing a route or replaying old taps.
function NativeWorkoutLinks({ children }) {
  const inbox = useRef(createWorkoutLinkInbox()).current
  const appPlugin = useRef(null)
  useEffect(() => {
    if (!MOBILE) return
    let disposed = false, listener, liveIntent = false
    const remove = handle => {
      try { void Promise.resolve(handle?.remove()).catch(() => {}) } catch {}
    }
    const receive = event => { if (!disposed && event?.url === 'tgym://workout') inbox.receive() }
    // Share the import through StrictMode's setup/cleanup replay. Each setup
    // still owns its listener handle and rejects results after its own cleanup.
    const plugin = appPlugin.current ||= import('@capacitor/app')
    plugin.then(async ({ App }) => {
      if (disposed) return
      const handle = await App.addListener('appUrlOpen', event => {
        if (disposed) return
        liveIntent = true
        receive(event)
      })
      if (disposed) { remove(handle); return }
      listener = handle
      const launch = await App.getLaunchUrl()
      // Android retains the original launch URL. A newer live intent (including
      // a retained initial event) supersedes it, even if this query resolves late.
      if (!liveIntent) receive(launch)
    }).catch(() => {})
    return () => { disposed = true; remove(listener) }
  }, [inbox])
  return <WorkoutLinkContext.Provider value={inbox}>{children}</WorkoutLinkContext.Provider>
}

function Shell() {
  const navigate = useNavigate()
  const nativeNavigate = useRef(navigate)
  nativeNavigate.current = navigate
  const loc = useLocation()
  const {
    user, ready, storageError, storageWarning, storageDiagnostics,
    isGuest, needsMobileOnboarding,
    active, keepAwake, sound, soundMuted, soundVolume, notificationSoundOn,
    sounds, customSounds, vibration, reminder, accent, theme,
  } = useStore(useShallow(s => ({
    user: s.user,
    ready: s.ready,
    storageError: s.storageError,
    storageWarning: s.storageWarning,
    storageDiagnostics: s.storageDiagnostics,
    isGuest: s.isGuest(),
    needsMobileOnboarding: s.needsMobileOnboarding,
    active: s.S.active,
    keepAwake: s.S.keepAwake,
    sound: s.S.sound,
    soundMuted: s.S.soundMuted,
    soundVolume: s.S.soundVolume,
    notificationSoundOn: s.S.notificationSoundOn,
    sounds: s.S.sounds,
    customSounds: s.S.customSounds,
    vibration: s.S.vibration,
    reminder: s.S.reminder,
    accent: s.S.accent,
    theme: s.S.theme,
  })))
  const workoutLinks = useContext(WorkoutLinkContext)
  const langV = useLang()   // re-renders the whole shell when the language (pack) changes
  useEffect(() => {
    const state = useStore.getState().S
    if (ready && !MOBILE) syncWebAudioPreferences(state)
    if (ready) void syncNativeSounds(state).catch(error => reportSoundError('native-configure', error))
  }, [ready, sound, soundMuted, soundVolume, notificationSoundOn, sounds, customSounds, vibration, reminder, accent, langV])
  useEffect(() => {
    const unlock = event => { if (event.isTrusted) primeAudio() }
    // touchend/click cover mobile user activation; capture works inside nested dialogs.
    const events = ['click', 'touchend', 'keydown']
    events.forEach(type => document.addEventListener(type, unlock, true))
    return () => events.forEach(type => document.removeEventListener(type, unlock, true))
  }, [])
  useEffect(() => { stopSound() }, [sound, soundMuted, soundVolume])
  useEffect(()=>{ if(ready) useUI.getState().restoreRest() },[ready,active?.id])
  const restEndsAt=useUI(s=>s.timer?.endsAt)
  useEffect(()=>{
    if(ready) void syncWorkoutNotification(active,restEndsAt?{endsAt:restEndsAt}:null)
  },[ready,active,restEndsAt,langV,accent,theme])
  useEffect(()=>{
    if(!MOBILE || !ready)return
    const refresh=()=>{
      if(document.visibilityState==='visible') void syncWorkoutNotification(useStore.getState().S.active,useUI.getState().timer)
    }
    document.addEventListener('visibilitychange',refresh)
    return ()=>document.removeEventListener('visibilitychange',refresh)
  },[ready])
  useEffect(()=>{
    if(!MOBILE || !ready || storageError)return
    return workoutLinks?.subscribe(()=>nativeNavigate.current(useStore.getState().S.active?'/workout':'/home'))
  },[ready,storageError,workoutLinks])
  useEffect(()=>{
    if (!ready) return
    const check=()=>{
      if(useUI.getState().appTourRequest || useUI.getState().appTourWorkoutPreview)return
      const active=useStore.getState().reconcileActiveClock()
      if(active?.pauseReason==='inactivity')workoutInactivitySheet()
    }
    const foreground=()=>{if(document.visibilityState==='visible')check()}
    const interact=event=>{
      if(event.target?.closest?.('.app-tour, .tour-replay') || useUI.getState().appTourRequest || useUI.getState().appTourWorkoutPreview)return
      if(!event.isTrusted || document.visibilityState==='hidden' || !event.target?.closest?.('#app, [role="dialog"], #tabbar'))return
      const active=useStore.getState().S.active
      if(!active)return
      const reconciled=useStore.getState().reconcileActiveClock()
      if(active.timerPausedAt == null && reconciled?.pauseReason==='inactivity'){event.preventDefault();event.stopImmediatePropagation();workoutInactivitySheet();return}
      const quiet = event.target?.closest?.('[data-interaction-quiet-ms]')?.getAttribute('data-interaction-quiet-ms')
      useStore.getState().recordInteraction(Date.now(), {defer:true,quietMs:quiet == null ? undefined : Number(quiet)})
    }
    const beforeInput=event=>{
      if(event.target?.closest?.('.app-tour, .tour-replay') || useUI.getState().appTourRequest || useUI.getState().appTourWorkoutPreview)return
      if(!event.isTrusted || document.visibilityState==='hidden' || !event.target?.closest?.('#app, [role="dialog"], #tabbar'))return
      const active=useStore.getState().S.active
      if(!active)return
      const reconciled=useStore.getState().reconcileActiveClock()
      if(active.timerPausedAt == null && reconciled?.pauseReason==='inactivity'){event.preventDefault();event.stopImmediatePropagation();workoutInactivitySheet()}
    }
    const rulerMove=event=>{
      if((event.buttons&1) && event.isPrimary!==false && event.target?.closest?.('.bodyweight-picker-ruler'))interact(event)
    }
    check()
    const events=['pointerdown','keydown','wheel']
    events.forEach(type=>document.addEventListener(type,interact,true))
    // Capture only repairs an overdue clock. Record input in bubble, after React's
    // controlled onChange has read the DOM value; an earlier store write would reset it.
    document.addEventListener('input',beforeInput,true)
    document.addEventListener('input',interact)
    document.addEventListener('pointermove',rulerMove,true)
    const timer=setInterval(check,1000)
    document.addEventListener('visibilitychange',foreground)
    return ()=>{clearInterval(timer);events.forEach(type=>document.removeEventListener(type,interact,true));document.removeEventListener('input',beforeInput,true);document.removeEventListener('input',interact);document.removeEventListener('pointermove',rulerMove,true);document.removeEventListener('visibilitychange',foreground)}
  },[ready])
  useEffect(() => {
    if (!MOBILE || !ready || storageError) return
    let disposed = false, listener
    import('@capacitor/local-notifications').then(async ({ LocalNotifications }) => {
      const handle = await LocalNotifications.addListener('localNotificationActionPerformed', async event => {
        const extra = event.notification?.extra
        if (disposed) return
        if (extra?.type === 'workout') {
          const state = useStore.getState().S
          if (state.active) navigate('/workout')
          else if (extra.date === todayISO() && dailyPlan(state,extra.date).pending.some(item=>item.id===extra.routineId)) startFlow(extra.routineId)
          else navigate('/home')
          return
        }
        if (extra?.type === 'deload') { navigate('/home'); return }
        if (extra?.type === 'measurement' || extra?.type === 'custom') {
          let result = { changed: false, open: null, toast: null }
          if (event.actionId && event.actionId !== 'tap') {
            useStore.getState().update(s => { result = applyReminderAction(s, extra, event.actionId, new Date()) })
            void syncReminder(useStore.getState().S)
            if (result.toast) useUI.getState().toast(t(result.toast))
            return
          }
          result = applyReminderAction(useStore.getState().S, extra, 'tap', new Date())
          if (!disposed && result.open) {
            if (result.open.kind === 'measurement') openMeasurementEntry(result.open.metric)
            else if (result.open.kind === 'custom') openReminderLink(result.open.link, navigate)
          }
        }
      })
      if (disposed) void handle.remove(); else listener = handle
    }).catch(() => {})
    return () => { disposed = true; void listener?.remove() }
  }, [ready, storageError])
  useEffect(()=>{
    if(!ready||!navigator.serviceWorker)return
    const open=event=>{
      if(event.data?.type!=='TGYM_NOTIFICATION_NAVIGATE'||!['/home','/workout','/body'].includes(event.data.route))return
      try{if(!event.source?.scriptURL||new URL(event.source.scriptURL).origin!==location.origin)return}catch{return}
      nativeNavigate.current(event.data.route==='/workout'&&!useStore.getState().S.active?'/home':event.data.route)
    }
    navigator.serviceWorker.addEventListener('message',open)
    return()=>navigator.serviceWorker.removeEventListener('message',open)
  },[ready])
  useEffect(() => {
    if (!MOBILE || !ready) return
    const sync = () => { if (document.visibilityState !== 'hidden') void syncReminder(useStore.getState().S) }
    sync()
    document.addEventListener('visibilitychange',sync)
    const timer = setInterval(sync,60000)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange',sync) }
  }, [ready])
  useEffect(() => { setNav(navigate) }, [navigate])
  // every tab/route change starts at the top of the page
  useEffect(() => { window.scrollTo(0, 0) }, [loc.pathname,loc.search])
  // bound to the workout, not to the route — checking Stats mid-session keeps the screen on
  useWakeLock(ready && !storageError && !!active && keepAwake !== false)

  // A PWA cannot wake itself while it is fully closed. Run the weekly check on launch and
  // foreground instead. Google normally renews prior consent silently; if the browser cannot,
  // Settings shows one explicit reconnect action rather than repeatedly opening a prompt.
  useEffect(() => {
    if (!ready) return
    let running = false, gone = false
    const syncIfDue = async () => {
      const current = useStore.getState().S
      if (running || document.visibilityState === 'hidden' || navigator.onLine === false || !cloudBackupDue(current)) return
      running = true
      useStore.getState().update(s => { s.cloudSync = { ...(s.cloudSync || {}), lastAttemptAt: Date.now() } }, false)
      try {
        const result = await backupToGoogleDrive(current, { interactive: false })
        if (!gone) useStore.getState().update(s => { s.cloudSync = { ...(s.cloudSync || {}), dirtyAt: s.cloudSync?.dirtyAt === current.cloudSync?.dirtyAt ? null : s.cloudSync?.dirtyAt, authorizedOnce: true, lastBackupAt: result.at, lastFileId: result.fileId, lastModifiedTime: result.modifiedTime, needsAuth: false, lastError: result.warning || null } }, false)
      } catch (error) {
        const authCodes = new Set(['auth_required', 'configuration_required', 'access_denied', 'popup_failed_to_open', 'popup_closed', 'auth_failed'])
        if (!gone) useStore.getState().update(s => { s.cloudSync = { ...(s.cloudSync || {}), needsAuth: authCodes.has(error?.code), lastError: error?.message || 'Google Drive error' } }, false)
      } finally { running = false }
    }
    syncIfDue()
    const visible = () => { if (document.visibilityState === 'visible') syncIfDue() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener('online', syncIfDue)
    const timer = setInterval(syncIfDue, 30000)
    return () => { gone = true; clearInterval(timer); window.removeEventListener('online', syncIfDue); document.removeEventListener('visibilitychange', visible) }
  }, [ready])

  const authed = user || isGuest
  const activeEntries = useStore(s => s.S.active?.entries)
  const routines = useStore(s => s.S.routines)
  const mediaPrefetchKey = (() => {
    const ids = []
    const seen = new Set()
    for (const entry of activeEntries || []) {
      const id = entry?.id
      if (!id || seen.has(id) || !EXIDX[id] || EXIDX[id].custom) continue
      seen.add(id); ids.push(id)
    }
    for (const routine of routines || []) {
      for (const entry of routine?.ex || []) {
        const id = entry?.id
        if (!id || seen.has(id) || !EXIDX[id] || EXIDX[id].custom) continue
        seen.add(id); ids.push(id)
      }
    }
    return ids.join(',')
  })()
  useEffect(() => {
    if (!ready || !authed || !mediaPrefetchKey) return
    const controller = new AbortController()
    const exercises = mediaPrefetchKey.split(',').map(id => EXIDX[id]).filter(Boolean)
    const run = () => { void prefetchExerciseMedia(exercises, { signal: controller.signal }) }
    const timer = setTimeout(() => {
      if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(run, { timeout: 2500 })
      } else {
        run()
      }
    }, 1500)
    window.addEventListener('online', run)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('online', run)
      controller.abort()
    }
  }, [ready, authed, mediaPrefetchKey])

  if (storageError) return <ProfileRecovery error={storageDiagnostics || storageError} />
  if (!ready) return (
    <div id="app">
      <div style={{ paddingTop: '44dvh', display: 'flex', justifyContent: 'center', fontSize: 34, color: 'var(--label-3)' }}>
        <Icon name="dumbbell" />
      </div>
    </div>
  )

  return (
    <>
      <div id="app">
        <OfflineStatus />
        {storageWarning && <aside className="offline-status" role="alert">{t(storageWarning==='primary'?'Could not save changes. Try again.':'Local backup is unavailable. Export your data as a precaution.')}</aside>}
        {/* Reset route errors/animation without restarting offline readiness. */}
        <div className="vfade">
        <ErrorBoundary resetKey={loc.pathname+loc.search} allowDiscardWorkout={loc.pathname==='/workout'}>
          <Suspense fallback={<div className="narrow route-loading" aria-busy="true"><Icon name="dumbbell" size={28} /><span>{t('Loading…')}</span></div>}>
          {!authed ? <Login /> : needsMobileOnboarding ? <MobileOnboarding /> : (
            <>
            <ModuleDeck key={user?.id||'local-profile'}/>
            <Routes>
              <Route path="/home" element={<></>} />
              <Route path="/plan" element={<></>} />
              <Route path="/plan/r/:id" element={<RoutineEdit />} />
              <Route path="/workout" element={<Workout />} />
              <Route path="/stats" element={<></>} />
              <Route path="/progress" element={<></>} />
              <Route path="/body" element={<></>} />
              <Route path="/records" element={<></>} />
              <Route path="/history" element={<></>} />
              <Route path="/library" element={<></>} />
              <Route path="/nutrition" element={<></>} />
              <Route path="/settings" element={<Settings />} />
              <Route path="/admin" element={user?.admin ? <Admin /> : <Navigate to="/home" replace />} />
              <Route path="*" element={<Navigate to="/home" replace />} />
            </Routes>
            </>
          )}
          </Suspense>
        </ErrorBoundary>
        </div>
      </div>
      <TabBar onStart={startFlow} />
      <RestTimer />
      <AppUpdate />
      <Modals />
      <Toast />
      {ready && authed && !needsMobileOnboarding && <AppTour />}
      {ready && authed && !needsMobileOnboarding && <SmartScaleAutoSync />}
    </>
  )
}

export default function App() {
  const boot = useStore(s => s.boot)
  useEffect(() => { boot() }, [boot])
  // Android system back — sheet, then page, then press-again-to-exit (see lib/back.js)
  useEffect(() => {
    let stop = null, gone = false
    initBackButton().then(fn => { if (gone) fn(); else stop = fn })
    return () => { gone = true; stop?.() }
  }, [])
  return <HashRouter><ThemePreferences /><NativeWorkoutLinks><AppLock><Shell /></AppLock></NativeWorkoutLinks></HashRouter>
}
