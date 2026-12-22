const DAY_MS = 86400000
const WEEK_MS = 7 * DAY_MS
const MIN_RATE_SPAN_MS = 6.5 * DAY_MS

function normalizePoints(points) {
  if (!Array.isArray(points)) return []
  return points
    .filter(p => p && Number.isFinite(Number(p.t)) && Number.isFinite(Number(p.y)))
    .map(p => ({ t: Number(p.t), y: Number(p.y), d: p.d }))
    .sort((a, b) => a.t - b.t)
}

/**
 * Compute a trailing rolling mean over `windowDays` for sorted `{ t, y, d }` points.
 */
export function weightMovingAverage(points, windowDays = 7) {
  const sorted = normalizePoints(points)
  if (sorted.length < 2) return []
  const spanMs = Math.max(0, Number(windowDays) - 1) * DAY_MS
  return sorted.map((cur, idx) => {
    const start = cur.t - spanMs
    let sum = 0
    let count = 0
    for (let i = idx; i >= 0; i--) {
      if (sorted[i].t < start) break
      sum += sorted[i].y
      count++
    }
    return { t: cur.t, d: cur.d, y: count ? sum / count : cur.y }
  })
}

/**
 * Estimate weekly weight change rate via ordinary least squares over the recent window.
 * Returns null when fewer than 2 points exist or the total time span is under 6.5 days.
 */
export function weeklyWeightRate(points, windowDays = 28) {
  const sorted = normalizePoints(points)
  if (sorted.length < 2) return null
  const lastT = sorted[sorted.length - 1].t
  if (lastT - sorted[0].t < MIN_RATE_SPAN_MS) return null
  const recent = sorted.filter(p => p.t >= lastT - windowDays * DAY_MS)
  const sample = recent.length >= 2 && (recent[recent.length - 1].t - recent[0].t) >= MIN_RATE_SPAN_MS
    ? recent
    : sorted

  let sumT = 0
  let sumY = 0
  for (const p of sample) {
    sumT += p.t
    sumY += p.y
  }
  const meanT = sumT / sample.length
  const meanY = sumY / sample.length
  let num = 0
  let den = 0
  for (const p of sample) {
    const dt = p.t - meanT
    num += dt * (p.y - meanY)
    den += dt * dt
  }
  if (den <= 0) return null
  const rate = (num / den) * WEEK_MS
  return Math.round(rate * 100) / 100
}
