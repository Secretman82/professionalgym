// Public-domain (The Unlicense, yuhonas/free-exercise-db) 720 px HD exercise photo lookup,
// user HD/180p mode preference, and on-tap YouTube form search helper.
import HD_MAP from '../data/hd-media-map.json' with { type: 'json' }

const ENV = import.meta.env || {}
const HD_BASE = ENV.VITE_HD_BASE || 'exercise-media/hd/'
const HD_PREF_KEY = 'progym_hd_media'
export const CLEAN_MEDIA = ENV.VITE_CLEAN_MEDIA === '1'

/**
 * Returns the two 720 px WebP frame URLs `[startUrl, peakUrl]` for a catalogue exercise
 * that has a verified HD photo pair, or null otherwise.
 */
export function hdMediaOf(ex) {
  if (!ex || typeof ex !== 'object' || ex.custom || !ex.id) return null
  const slug = HD_MAP[String(ex.id)]
  if (!slug || typeof slug !== 'string') return null
  return [`${HD_BASE}${slug}-0.webp`, `${HD_BASE}${slug}-1.webp`]
}

/** True when the exercise has an HD photo pair bundled in `exercise-media/hd/`. */
export const hasHdMedia = ex => hdMediaOf(ex) !== null

/** Per-device preference: show 720 px HD photos by default (`true`), or 180p motion clip (`false`). */
export function readHdPref() {
  try {
    return localStorage.getItem(HD_PREF_KEY) !== '0'
  } catch {
    return true
  }
}

export function writeHdPref(enabled) {
  try {
    localStorage.setItem(HD_PREF_KEY, enabled ? '1' : '0')
  } catch { /* ignore private-mode storage errors */ }
}

/**
 * Builds a safe YouTube proper-form search URL for a built-in exercise.
 * Opened only when the user explicitly taps the "HD video" button — never auto-fetched.
 */
export function youtubeFormSearchUrl(ex) {
  const raw = String(ex?.n || '').trim()
  if (!raw) return null
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${raw} exercise proper form`)}`
}

export const HD_MEDIA_COUNT = Object.keys(HD_MAP).length
