import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { gifMirrorBase, gifFallbackSrc } from './exercises.js'
import {
  EXERCISE_GIF_CACHE,
  __resetExerciseMediaCacheForTest,
  fetchAndCacheMedia,
  peekCachedMediaUrl,
  prefetchExerciseMedia,
  releaseMediaUrl,
  resolveExerciseGif,
  retainMediaUrl,
} from './exercise-media-cache.js'

function createMockCaches() {
  const stores = new Map()
  const open = vi.fn(async name => {
    if (!stores.has(name)) {
      const map = new Map()
      stores.set(name, {
        map,
        match: vi.fn(async key => {
          const url = typeof key === 'string' ? key : key.url
          return map.get(url)?.clone()
        }),
        put: vi.fn(async (key, response) => {
          const url = typeof key === 'string' ? key : key.url
          map.set(url, response.clone())
        }),
        delete: vi.fn(async key => {
          const url = typeof key === 'string' ? key : key.url
          return map.delete(url)
        }),
        keys: vi.fn(async () => [...map.keys()].map(url => ({ url }))),
      })
    }
    return stores.get(name)
  })
  return { open, stores }
}

const imageResponse = (body = 'gif-bytes', type = 'image/gif') =>
  new Response(body, { status: 200, headers: { 'Content-Type': type } })

let mockCaches, blobCounter, originalCreateObjectURL, originalRevokeObjectURL

beforeEach(() => {
  __resetExerciseMediaCacheForTest()
  mockCaches = createMockCaches()
  blobCounter = 0
  originalCreateObjectURL = URL.createObjectURL
  originalRevokeObjectURL = URL.revokeObjectURL
  URL.createObjectURL = vi.fn(() => `blob:test/${++blobCounter}`)
  URL.revokeObjectURL = vi.fn()
  vi.stubGlobal('caches', mockCaches)
  vi.stubGlobal('navigator', { onLine: true })
})

afterEach(() => {
  __resetExerciseMediaCacheForTest()
  URL.createObjectURL = originalCreateObjectURL
  URL.revokeObjectURL = originalRevokeObjectURL
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('gifMirrorBase and gifFallbackSrc', () => {
  it('mirrors jsDelivr <-> raw.githubusercontent.com for ThienDuc3112/exercises', () => {
    const jsd = 'https://cdn.jsdelivr.net/gh/ThienDuc3112/exercises@fbd2b4df000d3a1085b1839c9b3fa2107da91175/data/gif/'
    const raw = 'https://raw.githubusercontent.com/ThienDuc3112/exercises/fbd2b4df000d3a1085b1839c9b3fa2107da91175/data/gif/'
    expect(gifMirrorBase(jsd)).toBe(raw)
    expect(gifMirrorBase(raw)).toBe(jsd)
    expect(gifMirrorBase('https://images.test/')).toBeNull()
    expect(gifMirrorBase('gif/')).toBeNull()
  })

  it('returns null for data URLs and relative paths', () => {
    expect(gifFallbackSrc({ gif: 'data:image/gif;base64,R0lGODlh' })).toBeNull()
    expect(gifFallbackSrc({ gif: '0001.gif' })).toBeNull()
    expect(gifFallbackSrc({
      gif: 'https://cdn.jsdelivr.net/gh/ThienDuc3112/exercises@abc123/data/gif/0001.gif',
    })).toBe('https://raw.githubusercontent.com/ThienDuc3112/exercises/abc123/data/gif/0001.gif')
  })
})

describe('exercise-media-cache', () => {
  const primary = 'https://cdn.jsdelivr.net/gh/ThienDuc3112/exercises@abc/data/gif/0001.gif'
  const fallback = 'https://raw.githubusercontent.com/ThienDuc3112/exercises/abc/data/gif/0001.gif'
  const still = 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@abc/images/0001.jpg'

  it('serves cached GIF offline without calling fetch', async () => {
    const cache = await mockCaches.open(EXERCISE_GIF_CACHE)
    await cache.put(primary, imageResponse('cached-gif'))
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    vi.stubGlobal('navigator', { onLine: false })

    const url = await fetchAndCacheMedia(primary, fallback)
    expect(url).toBe('blob:test/1')
    expect(peekCachedMediaUrl(primary)).toBe('blob:test/1')
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('falls back to mirror URL when primary fails and stores under primary key', async () => {
    const fetchSpy = vi.fn()
      .mockResolvedValueOnce(new Response('not found', { status: 404 }))
      .mockResolvedValueOnce(imageResponse('mirror-gif'))
    vi.stubGlobal('fetch', fetchSpy)

    const url = await fetchAndCacheMedia(primary, fallback)
    expect(url).toBe('blob:test/1')
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls[0][0]).toBe(primary)
    expect(fetchSpy.mock.calls[1][0]).toBe(fallback)

    const cache = await mockCaches.open(EXERCISE_GIF_CACHE)
    expect(await cache.match(primary)).toBeTruthy()
  })

  it('rejects non-image responses without caching them', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response('<html>captive portal</html>', {
      status: 200,
      headers: { 'Content-Type': 'text/html' },
    }))
    vi.stubGlobal('fetch', fetchSpy)

    const url = await fetchAndCacheMedia(primary, null)
    expect(url).toBeNull()
    const cache = await mockCaches.open(EXERCISE_GIF_CACHE)
    expect(await cache.match(primary)).toBeUndefined()
  })

  it('falls back to cached still image offline when GIF is not cached', async () => {
    const legacy = await mockCaches.open('tgym-exercise-media-v1')
    await legacy.put(still, imageResponse('still-bytes', 'image/jpeg'))
    vi.stubGlobal('navigator', { onLine: false })
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    const result = await resolveExerciseGif({ id: '0001', gif: primary, img: still })
    expect(result).toEqual({ url: 'blob:test/1', isFallbackStill: true })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('prefetches routine exercises with deduplication and skips data URLs', async () => {
    const fetchSpy = vi.fn(async url => imageResponse('bytes', url.endsWith('.jpg') ? 'image/jpeg' : 'image/gif'))
    vi.stubGlobal('fetch', fetchSpy)
    const ex = { id: '0001', gif: primary, img: still }
    const custom = { id: 'custom-1', gif: 'data:image/gif;base64,AA==', img: 'data:image/png;base64,BB==' }

    await prefetchExerciseMedia([ex, ex, custom], { concurrency: 2 })
    expect(fetchSpy).toHaveBeenCalledTimes(2)
    expect(fetchSpy.mock.calls.map(c => c[0]).sort()).toEqual([primary, still].sort())

    // Second run hits cache and does not re-download.
    fetchSpy.mockClear()
    await prefetchExerciseMedia([ex], { concurrency: 2 })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('tracks retained blob URLs safely without revoking mounted images', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => imageResponse('gif-bytes')))
    const url = await fetchAndCacheMedia(primary, null)
    retainMediaUrl(url)
    releaseMediaUrl(url)
    expect(URL.revokeObjectURL).not.toHaveBeenCalled()
  })
})
