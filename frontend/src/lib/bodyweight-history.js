// Pure CRUD helpers for body-weight history records.
// Preserves daily-average semantics for multi-sample weigh-ins and keeps entries sorted ascending by date.

const round1 = value => {
  const n = Number(value)
  if (!Number.isFinite(n)) return 0
  return Number.isFinite(n * 10) ? Math.round(n * 10) / 10 : n
}

const sampleListOf = row => {
  if (Array.isArray(row?.samples) && row.samples.length) {
    return row.samples.map((s, idx) => ({
      ...s,
      id: s?.id || `legacy-${row.d}-${idx}`,
      w: Number(s?.w),
      t: Number(s?.t) || Number(row?.t) || 0,
    })).filter(s => Number.isFinite(s.w) && s.w > 0)
  }
  const w = Number(row?.w)
  return Number.isFinite(w) && w > 0 ? [{ id: `legacy-${row.d}-0`, w, t: Number(row?.t) || 0 }] : []
}

export function sortBodyWeightRows(rows) {
  return [...(rows || [])]
    .filter(row => row && typeof row.d === 'string' && row.d.trim() !== '' && Number.isFinite(Number(row.w)) && Number(row.w) > 0)
    .sort((a, b) => String(a.d).localeCompare(String(b.d)) || (Number(a.t) || 0) - (Number(b.t) || 0))
}

export function recalculateDayWeight(samples, fallback = 0) {
  const values = (samples || []).map(x => Number(x?.w)).filter(v => Number.isFinite(v) && v > 0)
  if (!values.length) return round1(fallback)
  const average = values.reduce((mean, value, index) => mean + (value - mean) / (index + 1), 0)
  return round1(average)
}

export function addBodyWeightSample(rows, { id, date, weight, t = Date.now(), source } = {}) {
  const next = (rows || []).map(row => ({ ...row, ...(Array.isArray(row.samples) ? { samples: row.samples.map(s => ({ ...s })) } : {}) }))
  const n = round1(weight)
  if (!date || !(n > 0)) return sortBodyWeightRows(next)
  const sample = { id, w: n, t, ...(source ? { source } : {}) }
  const existing = next.find(b => b.d === date)
  if (existing) {
    const samples = sampleListOf(existing)
    const idx = id ? samples.findIndex(x => x.id === id) : -1
    if (idx >= 0) samples[idx] = { ...samples[idx], ...sample }
    else samples.push(sample)
    existing.samples = samples
    existing.w = recalculateDayWeight(samples, n)
    existing.t = t
  } else {
    next.push({ d: date, w: n, t, samples: [sample] })
  }
  return sortBodyWeightRows(next)
}

export function updateBodyWeightDay(rows, { originalDate, date, weight, sampleId = null, t = Date.now(), newId = null } = {}) {
  const next = (rows || []).map(row => ({ ...row, ...(Array.isArray(row.samples) ? { samples: row.samples.map(s => ({ ...s })) } : {}) }))
  const n = round1(weight)
  if (!date || !(n > 0)) return sortBodyWeightRows(next)

  const srcIdx = next.findIndex(b => b.d === originalDate)
  if (srcIdx < 0) {
    return addBodyWeightSample(next, { id: sampleId || newId || `bw-${date}-${t}`, date, weight: n, t })
  }
  const src = next[srcIdx]

  // Editing an individual sample within a day (optionally moving it to another date).
  if (sampleId != null) {
    const samples = sampleListOf(src)
    const sIdx = samples.findIndex(s => s.id === sampleId)
    const oldSample = sIdx >= 0 ? samples[sIdx] : null
    const updatedSample = { ...(oldSample || {}), id: oldSample?.id || sampleId, w: n, t: oldSample?.t || t }
    if (date === originalDate) {
      if (sIdx >= 0) samples[sIdx] = updatedSample
      else samples.push(updatedSample)
      src.samples = samples
      src.w = recalculateDayWeight(samples, n)
      src.t = t
      return sortBodyWeightRows(next)
    }
    const remaining = sIdx >= 0 ? samples.filter((_, i) => i !== sIdx) : samples
    if (remaining.length) {
      src.samples = remaining
      src.w = recalculateDayWeight(remaining, src.w)
    } else {
      next.splice(srcIdx, 1)
    }
    const dst = next.find(b => b.d === date)
    if (dst) {
      const dstSamples = sampleListOf(dst)
      const dup = dstSamples.findIndex(s => s.id === updatedSample.id)
      if (dup >= 0) dstSamples[dup] = updatedSample
      else dstSamples.push(updatedSample)
      dst.samples = dstSamples
      dst.w = recalculateDayWeight(dstSamples, n)
      dst.t = t
    } else {
      next.push({ d: date, w: n, t, samples: [updatedSample] })
    }
    return sortBodyWeightRows(next)
  }

  // Editing the whole day entry directly (replaces the day's recorded value cleanly).
  const replacementSample = { id: newId || src.samples?.[0]?.id || `bw-${date}-${t}`, w: n, t }
  if (date === originalDate) {
    src.w = n
    src.t = t
    src.samples = [replacementSample]
    return sortBodyWeightRows(next)
  }

  next.splice(srcIdx, 1)
  const dstIdx = next.findIndex(b => b.d === date)
  if (dstIdx >= 0) {
    const dstSamples = sampleListOf(next[dstIdx])
    dstSamples.push(replacementSample)
    next[dstIdx].samples = dstSamples
    next[dstIdx].w = recalculateDayWeight(dstSamples, n)
    next[dstIdx].t = t
  } else {
    next.push({ d: date, w: n, t, samples: [replacementSample] })
  }
  return sortBodyWeightRows(next)
}

export function deleteBodyWeightDay(rows, date) {
  return sortBodyWeightRows((rows || []).filter(b => b?.d !== date))
}

export function deleteBodyWeightSample(rows, date, sampleId) {
  const next = (rows || []).map(row => ({ ...row, ...(Array.isArray(row.samples) ? { samples: row.samples.map(s => ({ ...s })) } : {}) }))
  const idx = next.findIndex(b => b.d === date)
  if (idx < 0) return sortBodyWeightRows(next)
  const src = next[idx]
  const samples = sampleListOf(src)
  const remaining = samples.filter(s => s.id !== sampleId)
  if (!remaining.length) {
    next.splice(idx, 1)
  } else {
    src.samples = remaining
    src.w = recalculateDayWeight(remaining, src.w)
  }
  return sortBodyWeightRows(next)
}
