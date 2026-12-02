// Privacy-friendly, zero-telemetry local error & sync diagnostic ring buffer.
// Stores at most 10 sanitized error entries on-device so users can copy a report if needed.

const LOG_KEY = 'progym_error_log_v1'
const MAX_ENTRIES = 10

export function readLocalErrors() {
  try {
    if (typeof localStorage === 'undefined') return []
    const parsed = JSON.parse(localStorage.getItem(LOG_KEY) || '[]')
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

export function recordLocalError(source, err) {
  try {
    if (typeof localStorage === 'undefined') return
    const msg = String(err?.message || err || 'Unknown error').slice(0, 240)
    const stack = String(err?.stack || '').split('\n').slice(0, 4).join(' | ').slice(0, 320)
    const entry = {
      at: new Date().toISOString(),
      source: String(source || 'app').slice(0, 40),
      message: msg,
      ...(stack ? { stack } : {}),
    }
    const next = [entry, ...readLocalErrors()].slice(0, MAX_ENTRIES)
    localStorage.setItem(LOG_KEY, JSON.stringify(next))
  } catch { /* ignore storage quota */ }
}

export function clearLocalErrors() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(LOG_KEY)
  } catch { /* ignore */ }
}

export function formatDiagnosticReport(version = '1.5.0') {
  const errs = readLocalErrors()
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown'
  const lines = [
    `ProGym Diagnostic Report (v${version})`,
    `Generated: ${new Date().toISOString()}`,
    `Platform: ${ua}`,
    `Recorded Errors (${errs.length}):`,
  ]
  if (!errs.length) {
    lines.push('  (No errors recorded)')
  } else {
    for (const e of errs) {
      lines.push(`- [${e.at}] (${e.source}) ${e.message}`)
      if (e.stack) lines.push(`    ${e.stack}`)
    }
  }
  return lines.join('\n')
}
