import { describe, expect, it } from 'vitest'
import { fmtClock } from './format.js'

describe('fmtClock', () => {
  it('formats durations under one hour as M:SS', () => {
    expect(fmtClock(0)).toBe('0:00')
    expect(fmtClock(5)).toBe('0:05')
    expect(fmtClock(59)).toBe('0:59')
    expect(fmtClock(60)).toBe('1:00')
    expect(fmtClock(65)).toBe('1:05')
    expect(fmtClock(3599)).toBe('59:59')
  })

  it('formats durations of one hour or more as H:MM:SS', () => {
    expect(fmtClock(3600)).toBe('1:00:00')
    expect(fmtClock(3661)).toBe('1:01:01')
    expect(fmtClock(6838)).toBe('1:53:58')
    expect(fmtClock(36615)).toBe('10:10:15')
  })

  it('guards negative, fractional, and invalid inputs', () => {
    expect(fmtClock(-10)).toBe('0:00')
    expect(fmtClock(NaN)).toBe('0:00')
    expect(fmtClock(undefined)).toBe('0:00')
    expect(fmtClock(6838.9)).toBe('1:53:58')
  })
})
