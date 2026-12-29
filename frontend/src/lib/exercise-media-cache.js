import { imgSrc, gifSrc, gifFallbackSrc } from './exercises.js'

// Persistent cross-platform cache for built-in exercise GIFs and stills.
// Uses Cache Storage directly so both Capacitor Android/iOS (no SW) and PWA
// keep viewed and routine exercise animations working smoothly online & offline.
export const EXERCISE_GIF_CACHE = 'tgym-exercise-gifs-v1'
const LEGACY_MEDIA_CACHE = 'tgym-exercise-media-v1'
const MAX_CACHE_ENTRIES = 250
const MAX_OBJECT_URLS = 64

// Map<primaryUrl, { url: string, refs: number }>
const objectUrls = new Map()
const urlToKey = new Map()
const inFlight = new Map()
const inFlightCacheOnly = new Map()
const pinnedUrls = new Set()

export const cacheSupported = () =>
  typeof globalThis.caches?.open === 'function' &&
  typeof URL?.createObjectURL === 'function'

const isCacheableUrl = url =>
  typeof url === 'string' && url.length > 0 && !/^(?:data:|blob:)/i.test(url)

const isOffline = () =>
  typeof navigator !== 'undefined' && navigator.onLine === false

function touchObjectUrl(key, entry) {
  objectUrls.delete(key)
  objectUrls.set(key, entry)
}

function trimObjectUrls() {
  if (objectUrls.size <= MAX_OBJECT_URLS) return
  for (const [key, entry] of [...objectUrls.entries()]) {
    if (objectUrls.size <= MAX_OBJECT_URLS) break
    if (entry.refs > 0) continue
    objectUrls.delete(key)
    urlToKey.delete(entry.url)
    try { URL.revokeObjectURL?.(entry.url) } catch { /* ignore */ }
  }
}

export function peekCachedMediaUrl(primaryUrl) {
  if (!isCacheableUrl(primaryUrl)) return null
  const entry = objectUrls.get(primaryUrl)
  if (!entry) return null
  touchObjectUrl(primaryUrl, entry)
  return entry.url
}

export function retainMediaUrl(url) {
  const key = urlToKey.get(url)
  if (!key) return
  const entry = objectUrls.get(key)
  if (!entry) return
  entry.refs += 1
  touchObjectUrl(key, entry)
}

export function releaseMediaUrl(url) {
  const key = urlToKey.get(url)
  if (!key) return
  const entry = objectUrls.get(key)
  if (!entry) return
  entry.refs = Math.max(0, entry.refs - 1)
  trimObjectUrls()
}

function registerObjectUrl(key, blob) {
  const existing = objectUrls.get(key)
  if (existing) {
    touchObjectUrl(key, existing)
    return existing.url
  }
  const url = URL.createObjectURL(blob)
  objectUrls.set(key, { url, refs: 0 })
  urlToKey.set(url, key)
  trimObjectUrls()
  return url
}

function isValidImageResponse(response) {
  if (!response || !response.ok || response.type === 'opaque') return false
  const contentType = response.headers?.get?.('content-type') || ''
  if (contentType && !contentType.toLowerCase().startsWith('image/')) return false
  return true
}

async function trimPersistentCache(cache) {
  try {
    const keys = await cache.keys()
    if (keys.length <= MAX_CACHE_ENTRIES) return
    let excess = keys.length - MAX_CACHE_ENTRIES
    // Prefer evicting unpinned browsed entries before routine/active exercises.
    const unpinned = []
    const pinned = []
    for (const req of keys) {
      const reqUrl = typeof req === 'string' ? req : req.url
      if (pinnedUrls.has(reqUrl)) pinned.push(req)
      else unpinned.push(req)
    }
    for (const req of [...unpinned, ...pinned]) {
      if (excess <= 0) break
      await cache.delete(req)
      excess -= 1
    }
  } catch { /* ignore cache trim failures */ }
}

async function readFromCache(cacheName, primaryUrl, fallbackUrl = null) {
  try {
    const cache = await globalThis.caches.open(cacheName)
    for (const candidate of [primaryUrl, fallbackUrl]) {
      if (!isCacheableUrl(candidate)) continue
      const hit = await cache.match(candidate)
      if (hit && hit.type !== 'opaque') return hit
    }
  } catch { /* ignore cache read errors */ }
  return null
}

async function storeInCache(primaryUrl, response) {
  try {
    const cache = await globalThis.caches.open(EXERCISE_GIF_CACHE)
    await cache.put(primaryUrl, response.clone())
    await trimPersistentCache(cache)
  } catch { /* quota or storage unavailable must not break playback */ }
}

async function fetchValidImage(primaryUrl, fallbackUrl, timeoutMs = 15000) {
  if (isOffline()) return null
  const candidates = [primaryUrl, fallbackUrl].filter(isCacheableUrl)
  for (const url of candidates) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller && timeoutMs > 0 ? setTimeout(() => controller.abort(), timeoutMs) : null
    try {
      const response = await fetch(url, { mode: 'cors', signal: controller?.signal })
      if (!isValidImageResponse(response)) continue
      return response
    } catch { /* try fallback candidate */ }
    finally { if (timer) clearTimeout(timer) }
  }
  return null
}

async function responseToObjectUrl(key, response) {
  try {
    const blob = await response.blob()
    if (!blob || blob.size === 0) return null
    return registerObjectUrl(key, blob)
  } catch {
    return null
  }
}

export async function fetchAndCacheMedia(primaryUrl, fallbackUrl = null, { timeoutMs = 15000 } = {}) {
  if (!isCacheableUrl(primaryUrl) || !cacheSupported()) return null
  const cachedMem = peekCachedMediaUrl(primaryUrl)
  if (cachedMem) return cachedMem
  if (inFlight.has(primaryUrl)) return inFlight.get(primaryUrl)

  const task = (async () => {
    try {
      const cached = await readFromCache(EXERCISE_GIF_CACHE, primaryUrl, fallbackUrl)
      if (cached) {
        const memUrl = await responseToObjectUrl(primaryUrl, cached)
        if (memUrl) return memUrl
      }
      if (isOffline()) {
        const legacy = await readFromCache(LEGACY_MEDIA_CACHE, primaryUrl, fallbackUrl)
        if (legacy) {
          const memUrl = await responseToObjectUrl(primaryUrl, legacy)
          if (memUrl) return memUrl
        }
        return null
      }
      const response = await fetchValidImage(primaryUrl, fallbackUrl, timeoutMs)
      if (!response) {
        // Online request failed (e.g. flaky gym signal) — fall back to legacy SW cache if available.
        const legacy = await readFromCache(LEGACY_MEDIA_CACHE, primaryUrl, fallbackUrl)
        if (legacy) return await responseToObjectUrl(primaryUrl, legacy)
        return null
      }
      await storeInCache(primaryUrl, response)
      return await responseToObjectUrl(primaryUrl, response)
    } catch {
      return null
    } finally {
      inFlight.delete(primaryUrl)
    }
  })()

  inFlight.set(primaryUrl, task)
  return task
}

export async function resolveExerciseStill(ex) {
  if (!ex?.img || !cacheSupported()) return null
  const primary = imgSrc(ex)
  if (!isCacheableUrl(primary)) return null
  const mem = peekCachedMediaUrl(primary)
  if (mem) return mem
  const cached = (await readFromCache(EXERCISE_GIF_CACHE, primary)) || (await readFromCache(LEGACY_MEDIA_CACHE, primary))
  if (!cached) return null
  return responseToObjectUrl(primary, cached)
}

export async function resolveExerciseGif(ex) {
  if (!ex?.gif || !cacheSupported()) return null
  const primary = gifSrc(ex)
  if (!isCacheableUrl(primary)) return null
  const fallback = gifFallbackSrc(ex)
  const url = await fetchAndCacheMedia(primary, fallback)
  if (url) return { url, isFallbackStill: false }
  const stillUrl = await resolveExerciseStill(ex)
  if (stillUrl) return { url: stillUrl, isFallbackStill: true }
  return null
}

async function ensureCachedOnly(primaryUrl, fallbackUrl = null, timeoutMs = 15000) {
  if (!isCacheableUrl(primaryUrl) || !cacheSupported() || isOffline()) return false
  if (inFlightCacheOnly.has(primaryUrl)) return inFlightCacheOnly.get(primaryUrl)

  const task = (async () => {
    try {
      const existing = await readFromCache(EXERCISE_GIF_CACHE, primaryUrl, fallbackUrl)
      if (existing) return true
      if (inFlight.has(primaryUrl)) {
        const memUrl = await inFlight.get(primaryUrl)
        return !!memUrl
      }
      const response = await fetchValidImage(primaryUrl, fallbackUrl, timeoutMs)
      if (!response) return false
      await storeInCache(primaryUrl, response)
      return true
    } catch {
      return false
    } finally {
      inFlightCacheOnly.delete(primaryUrl)
    }
  })()

  inFlightCacheOnly.set(primaryUrl, task)
  return task
}

export async function prefetchExerciseMedia(exercises, { concurrency = 2, signal } = {}) {
  if (!cacheSupported() || isOffline()) return
  if (typeof navigator !== 'undefined' && navigator.connection?.saveData === true) return
  if (!Array.isArray(exercises) || !exercises.length) return

  const seen = new Set()
  const queue = []
  for (const ex of exercises) {
    if (!ex || typeof ex !== 'object') continue
    const id = ex.id || ex.gif || ex.img
    if (!id || seen.has(id)) continue
    seen.add(id)
    const gifPrimary = ex.gif ? gifSrc(ex) : null
    const imgPrimary = ex.img ? imgSrc(ex) : null
    if (isCacheableUrl(gifPrimary)) {
      pinnedUrls.add(gifPrimary)
      queue.push({ primary: gifPrimary, fallback: gifFallbackSrc(ex) })
    }
    if (isCacheableUrl(imgPrimary)) {
      pinnedUrls.add(imgPrimary)
      queue.push({ primary: imgPrimary, fallback: null })
    }
  }
  if (!queue.length) return

  let index = 0
  const workers = Array.from({ length: Math.min(Math.max(1, concurrency), queue.length) }, async () => {
    while (index < queue.length) {
      if (signal?.aborted || isOffline()) return
      const item = queue[index++]
      try { await ensureCachedOnly(item.primary, item.fallback) } catch { /* ignore */ }
      if (signal?.aborted) return
      await new Promise(resolve => setTimeout(resolve, 40))
    }
  })
  await Promise.all(workers)
}

export function __resetExerciseMediaCacheForTest() {
  for (const entry of objectUrls.values()) {
    try { URL.revokeObjectURL?.(entry.url) } catch { /* ignore */ }
  }
  objectUrls.clear()
  urlToKey.clear()
  inFlight.clear()
  inFlightCacheOnly.clear()
  pinnedUrls.clear()
}
