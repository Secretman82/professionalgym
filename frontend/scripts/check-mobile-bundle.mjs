#!/usr/bin/env node
/* Run after `npm run build:mobile`'s `cap sync`: is what went into the native shells the phone
 * build, whole?
 *
 * A web `vite build` that runs into the same dist/ between the mobile build and `cap sync` (two
 * builds in one worktree) leaves the web index.html beside the mobile chunks, and the APK then
 * opens the web app: no Android-only settings, a service worker, the passkey login screen. Each
 * copy is checked for
 *   - the flavour tag the mobile build writes into index.html (vite.config.js, `opengym-flavor`),
 *   - every script and stylesheet index.html loads, present beside it,
 *   - a stamped service worker (no `__BUILD__` left in sw.js),
 *   - every exercise still and animation the bundle asks for, by name (check-app-media.mjs, #962).
 *
 * Usage: node scripts/check-mobile-bundle.mjs [frontend dir]   — exit code 1 on any problem. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkAppMedia, loadCatalogue } from './check-app-media.mjs'

const COPIES = [
  'dist',
  'android/app/src/main/assets/public',
  'ios/App/App/public',
]

export function checkCopy(dir) {
  const problems = []
  const html = join(dir, 'index.html')
  if (!existsSync(html)) return [`${dir}: no index.html`]
  const text = readFileSync(html, 'utf8')
  if (!/<meta\s+name="opengym-flavor"\s+content="mobile"/.test(text))
    problems.push(`${dir}/index.html is not the mobile build (no opengym-flavor meta) — another build ran into dist/?`)
  for (const [, ref] of text.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g))
    if (!existsSync(join(dir, ref))) problems.push(`${dir}/index.html loads ${ref}, which is missing`)
  const sw = join(dir, 'sw.js')
  if (existsSync(sw) && readFileSync(sw, 'utf8').includes('__BUILD__'))
    problems.push(`${dir}/sw.js is not stamped (__BUILD__ left in it)`)
  return problems
}

export function checkMobileBundle(root) {
  const copies = COPIES.map(rel => join(root, rel)).filter((dir, i) => i === 0 || existsSync(dir))
  return copies.flatMap(checkCopy)
}

/** The exercise media of every copy, against the catalogue (check-app-media.mjs). */
export function checkMobileMedia(root, exdb) {
  return COPIES.map(rel => join(root, rel)).filter(existsSync).flatMap(dir => checkAppMedia(dir, exdb))
}

/** Clean-media store build check: public-domain HD frames present, zero proprietary Gym Visual files. */
export function checkCleanMedia(root) {
  const problems = []
  for (const rel of COPIES) {
    const dir = join(root, rel)
    if (!existsSync(dir)) continue
    const mediaDir = join(dir, 'exercise-media')
    const hdDir = join(mediaDir, 'hd')
    if (!existsSync(hdDir) || !readdirSync(hdDir).some(f => f.endsWith('.webp'))) {
      problems.push(`${dir}/exercise-media/hd has no public-domain WebP frames`)
    }
    if (existsSync(join(mediaDir, 'clip')) && readdirSync(join(mediaDir, 'clip')).length > 0) {
      problems.push(`${dir}/exercise-media/clip must be absent in CLEAN_MEDIA=1 build`)
    }
    if (existsSync(join(mediaDir, 'still')) && readdirSync(join(mediaDir, 'still')).length > 0) {
      problems.push(`${dir}/exercise-media/still must be absent in CLEAN_MEDIA=1 build`)
    }
  }
  return problems
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const cleanMedia = process.env.CLEAN_MEDIA === '1' || args.includes('--clean-media')
  const rootArg = args.find(a => !a.startsWith('--'))
  const root = resolve(rootArg || join(dirname(fileURLToPath(import.meta.url)), '..'))
  const problems = checkMobileBundle(root)
  if (!problems.length) {
    problems.push(...(cleanMedia ? checkCleanMedia(root) : checkMobileMedia(root, await loadCatalogue())))
  }
  if (problems.length) {
    for (const p of problems) console.error('✗ ' + p)
    process.exit(1)
  }
  console.log(`Mobile bundle OK${cleanMedia ? ' (CLEAN_MEDIA=1)' : ''} in ` + COPIES.filter(rel => existsSync(join(root, rel))).join(', ') + '.')
}
