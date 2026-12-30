import { Capacitor, registerPlugin } from '@capacitor/core'
import { PushNotifications } from '@capacitor/push-notifications'

const UpdatePush = registerPlugin('UpdatePush')
export async function initializeUpdatePush(onUpdate, { requestPermission = true } = {}) {
  if (!Capacitor.isNativePlatform() || Capacitor.getPlatform() !== 'android') {
    const noop = () => {}
    noop.active = false
    return noop
  }
  const listeners = []
  const stop = () => { for (const listener of listeners.splice(0)) void Promise.resolve(listener.remove()).catch(() => {}) }
  stop.active = false
  try {
    // The native push plugin throws before returning a JS rejection when the
    // optional Firebase configuration is absent. Check before calling register.
    if (!(await UpdatePush.availability()).configured) return stop
    const permission = await PushNotifications.checkPermissions()
    const granted = permission.receive === 'granted'
      ? permission
      : requestPermission
        ? await PushNotifications.requestPermissions()
        : permission
    if (granted.receive !== 'granted') return stop
    // Android delivers notification messages differently depending on app state:
    // received is used while TGym is open, actionPerformed when the user taps a
    // notification from the background. Listen to both so neither path is silent.
    const notify = event => {
      const data = (event.notification || event).data
      if (data?.type === 'app_update') onUpdate?.(data.version)
    }
    listeners.push(await PushNotifications.addListener('pushNotificationReceived', notify))
    listeners.push(await PushNotifications.addListener('pushNotificationActionPerformed', notify))
    // Re-subscribe after FCM has issued or refreshed the device token. This covers a
    // reinstall, restored backup, and token rotation without requiring the user to toggle
    // notifications again.
    listeners.push(await PushNotifications.addListener('registration', () => { void UpdatePush.subscribe().catch(() => {}) }))
    await PushNotifications.register()
    if (Capacitor.getPlatform() === 'android') await UpdatePush.subscribe()
    stop.active = true
    return stop
  } catch {
    // A build without Firebase configuration must remain fully usable.
    stop()
    stop.active = false
    return stop
  }
}
