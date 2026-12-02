// @vitest-environment happy-dom
import { describe, expect, it, beforeEach } from 'vitest'
import { EXIDX } from './exercises.js'
import { hdMediaOf, hasHdMedia, readHdPref, writeHdPref, youtubeFormSearchUrl, HD_MEDIA_COUNT } from './hd-media.js'
import HD_MAP from '../data/hd-media-map.json' with { type: 'json' }

describe('hd-media (free-exercise-db 720px HD layer)', () => {
  beforeEach(() => {
    try { localStorage.clear() } catch { /* ignore */ }
  })

  it('maps at least 350 catalogue exercises with valid EXIDX IDs and clean slugs', () => {
    const entries = Object.entries(HD_MAP)
    expect(HD_MEDIA_COUNT).toBe(entries.length)
    expect(entries.length).toBeGreaterThanOrEqual(350)
    for (const [id, slug] of entries) {
      expect(EXIDX[id], `HD map id ${id} exists in EXIDX`).toBeTruthy()
      expect(slug).toMatch(/^hd\d{3}$/)
    }
  })

  it('covers all core gym starter lifts (PPL, Upper/Lower, Full Body, 5x5)', () => {
    const coreIds = ['0025', '0047', '0426', '0334', '0241', '0251', '2330', '0027', '1323', '0031', '0313', '0043', '0085', '0739', '0585', '0586', '0605']
    for (const id of coreIds) {
      const frames = hdMediaOf(EXIDX[id])
      expect(frames, `starter lift ${id} (${EXIDX[id]?.n}) has HD frames`).toHaveLength(2)
      expect(frames[0]).toMatch(/^exercise-media\/hd\/hd\d{3}-0\.webp$/)
      expect(frames[1]).toMatch(/^exercise-media\/hd\/hd\d{3}-1\.webp$/)
    }
  })

  it('returns null for custom exercises or unmapped ids', () => {
    expect(hdMediaOf({ id: '0025', custom: true, n: 'Custom bench' })).toBeNull()
    expect(hdMediaOf({ id: 'non-existent-id', n: 'Unknown' })).toBeNull()
    expect(hasHdMedia(null)).toBe(false)
  })

  it('persists HD vs 180p preference in localStorage, defaulting to true', () => {
    expect(readHdPref()).toBe(true)
    writeHdPref(false)
    expect(readHdPref()).toBe(false)
    writeHdPref(true)
    expect(readHdPref()).toBe(true)
  })

  it('builds a safe encoded YouTube form search URL', () => {
    const url = youtubeFormSearchUrl({ n: 'barbell bench press' })
    expect(url).toBe('https://www.youtube.com/results?search_query=barbell%20bench%20press%20exercise%20proper%20form')
    expect(youtubeFormSearchUrl({})).toBeNull()
  })
})
