#!/usr/bin/env node
/**
 * Fetches public-domain (The Unlicense) high-resolution exercise photographs from
 * `yuhonas/free-exercise-db`, matches them strictly against ProGym's catalogue (`EXDB`),
 * converts matched start/end pairs to crisp 720 px WebP via local ffmpeg, and emits:
 *   - catalogue/media/hd/<exId>-0.webp & <exId>-1.webp
 *   - frontend/src/data/hd-media-map.json ({ "<exId>": 2, ... })
 *
 * Usage:
 *   node scripts/catalogue/fetch-hd-media.mjs --dry-run
 *   node scripts/catalogue/fetch-hd-media.mjs
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { EXDB } from '../../frontend/src/lib/exercises-data.js'
import { STARTER_PLANS } from '../../api/coach/core/starter-plans.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const HD_DIR = path.join(ROOT, 'catalogue/media/hd')
const MAP_PATH = path.join(ROOT, 'frontend/src/data/hd-media-map.json')
const RAW_BASE = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main'
const FFMPEG = process.env.FFMPEG || (fs.existsSync('C:\\ffmpeg\\bin\\ffmpeg.exe') ? 'C:\\ffmpeg\\bin\\ffmpeg.exe' : 'ffmpeg')
const DRY_RUN = process.argv.includes('--dry-run')

// Curated high-confidence mappings for all starter-plan & core compound lifts
const CURATED_OVERRIDES = {
  '0025': 'Barbell_Bench_Press_-_Medium_Grip',
  '0047': 'Barbell_Incline_Bench_Press_-_Medium_Grip',
  '0426': 'Standing_Dumbbell_Press',
  '0334': 'Side_Lateral_Raise',
  '0241': 'Triceps_Pushdown_-_V-Bar_Attachment',
  '0251': 'Dips_-_Chest_Version',
  '2330': 'Wide-Grip_Lat_Pulldown',
  '0027': 'Bent_Over_Barbell_Row',
  '1323': 'Seated_Cable_Rows',
  '0031': 'Barbell_Curl',
  '0313': 'Hammer_Curls',
  '0043': 'Barbell_Full_Squat',
  '0085': 'Romanian_Deadlift',
  '0739': 'Leg_Press',
  '0585': 'Leg_Extensions',
  '0586': 'Lying_Leg_Curls',
  '0605': 'Standing_Calf_Raises',
  '0662': 'Pushups',
  '1197': 'Bodyweight_Squat',
  '3381': 'Inverted_Row',
  '2471': 'Barbell_Glute_Bridge',
  '0463': 'Plank',
  '0781': 'Split_Squats',
  '0815': 'Bench_Dips',
  '0726': 'Single_Leg_Glute_Bridge',
  '0715': 'Side_Bridge',
  '1760': 'Goblet_Squat',
  '2982': 'Dumbbell_Floor_Press',
  '0293': 'Bent_Over_Two-Dumbbell_Row',
  '0294': 'Dumbbell_Bicep_Curl',
  '1459': 'Stiff-Legged_Dumbbell_Deadlift',
  '2960': 'Dumbbell_Lunges',
  '0032': 'Barbell_Deadlift',
  '0091': 'Standing_Military_Press',
  '0405': 'Standing_Military_Press',
  '0652': 'Pullups',
  '0253': 'Chin-Up',
}

// Normalize equipment strings to comparable canonical buckets
function eqBucket(eq) {
  const s = String(eq || '').toLowerCase().trim()
  if (!s || s === 'body only' || s === 'body weight' || s === 'assisted') return 'bodyweight'
  if (s === 'barbell' || s === 'olympic barbell' || s === 'trap bar') return 'barbell'
  if (s === 'ez barbell' || s === 'e-z curl bar') return 'ezbar'
  if (s === 'dumbbell') return 'dumbbell'
  if (s === 'cable') return 'cable'
  if (s === 'kettlebells' || s === 'kettlebell') return 'kettlebell'
  if (s === 'bands' || s === 'band' || s === 'resistance band') return 'band'
  if (s.includes('machine') || s === 'leverage machine' || s === 'sled machine' || s === 'smith machine') return 'machine'
  if (s.includes('ball')) return 'ball'
  if (s === 'medicine ball') return 'medball'
  if (s === 'foam roll' || s === 'roller') return 'roller'
  return s
}

// Normalize muscle names across both datasets to coarse anatomical groups
function muscleGroup(m) {
  const s = String(m || '').toLowerCase().trim()
  if (/pectoral|chest/.test(s)) return 'chest'
  if (/lat|middle back|upper back|traps|trapezius|rhomboid/.test(s)) return 'back'
  if (/lower back|spine/.test(s)) return 'lowerback'
  if (/shoulder|delt/.test(s)) return 'shoulders'
  if (/bicep|brachialis/.test(s)) return 'biceps'
  if (/tricep/.test(s)) return 'triceps'
  if (/forearm|wrist/.test(s)) return 'forearms'
  if (/quad/.test(s)) return 'quads'
  if (/hamstring/.test(s)) return 'hamstrings'
  if (/glute|abductor/.test(s)) return 'glutes'
  if (/adductor/.test(s)) return 'adductors'
  if (/calv|calf|soleus/.test(s)) return 'calves'
  if (/ab|oblique|core/.test(s)) return 'abs'
  if (/neck/.test(s)) return 'neck'
  return s
}

const STOP = new Set([
  'with', 'on', 'the', 'of', 'to', 'and', 'a', 'an', 'in', 'version', 'ii', 'iii',
  'exercise', 'medium', 'grip', 'leverage', 'lever', 'sled',
  // Equipment words are already strictly matched via `eqBucket`, so stripping them
  // lets "dumbbell lateral raise" match "Side Lateral Raise" [equipment: dumbbell].
  'barbell', 'dumbbell', 'cable', 'kettlebell', 'band', 'bands', 'bodyweight', 'machine', 'smith',
])

function normTokens(name) {
  const cleaned = String(name || '')
    .toLowerCase()
    .replace(/\bpush[\s-]?ups?\b/g, 'pushup')
    .replace(/\bpull[\s-]?ups?\b/g, 'pullup')
    .replace(/\bchin[\s-]?ups?\b/g, 'chinup')
    .replace(/\bsit[\s-]?ups?\b/g, 'situp')
    .replace(/\bstep[\s-]?ups?\b/g, 'stepup')
    .replace(/\bbiceps?\b/g, 'bicep')
    .replace(/\btriceps?\b/g, 'tricep')
    .replace(/\bcurls?\b/g, 'curl')
    .replace(/\brows?\b/g, 'row')
    .replace(/\braises?\b/g, 'raise')
    .replace(/\bflye?s?\b/g, 'fly')
    .replace(/\bsquats?\b/g, 'squat')
    .replace(/\blunges?\b/g, 'lunge')
    .replace(/\bdips?\b/g, 'dip')
    .replace(/\bextensions?\b/g, 'extension')
    .replace(/\bpresses?\b/g, 'press')
    .replace(/\bcrunches?\b/g, 'crunch')
    .replace(/\bpulldowns?\b/g, 'pulldown')
    .replace(/\bpushdowns?\b/g, 'pushdown')
    .replace(/\bdeadlifts?\b/g, 'deadlift')
    .replace(/\bshrugs?\b/g, 'shrug')
    .replace(/\bkickbacks?\b/g, 'kickback')
    .replace(/\bside lateral\b/g, 'lateral')
    .replace(/\be-z\b/g, 'ez')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  return cleaned.split(/\s+/).filter(w => w && !STOP.has(w))
}

// Modifier words that MUST NOT disagree between source & candidate (e.g. incline != decline, one-arm != two-arm)
const MODIFIERS = ['incline', 'decline', 'seated', 'standing', 'lying', 'reverse', 'wide', 'close', 'narrow', 'single', 'one', 'alternating', 'sumo', 'romanian', 'stiff', 'front', 'bulgarian', 'hammer', 'preacher', 'concentration', 'overhead', 'arnold', 'goblet', 'hack', 'zercher', 'floor', 'swiss', 'bosu', 'smith', 'pike', 'diamond', 'archer', 'weighted', 'assisted', 'hanging', 'cable', 'band']

function modifierConflict(tokA, tokB) {
  const setA = new Set(tokA)
  const setB = new Set(tokB)
  const exclusivePairs = [
    ['incline', 'decline'],
    ['seated', 'standing'],
    ['lying', 'standing'],
    ['wide', 'close'],
    ['wide', 'narrow'],
    ['sumo', 'romanian'],
    ['front', 'back'],
    ['hammer', 'preacher'],
  ]
  for (const [x, y] of exclusivePairs) {
    if ((setA.has(x) && setB.has(y)) || (setA.has(y) && setB.has(x))) return true
  }
  // If one specifies incline/decline/reverse/single/one/sumo/preacher/hammer/pike/diamond and the other does not
  const strictMods = ['incline', 'decline', 'reverse', 'single', 'one', 'sumo', 'preacher', 'concentration', 'hammer', 'arnold', 'goblet', 'hack', 'zercher', 'pike', 'diamond', 'bulgarian', 'overhead', 'romanian', 'stiff']
  for (const m of strictMods) {
    if (setA.has(m) !== setB.has(m)) return true
  }
  return false
}

async function loadFreeExerciseDb() {
  const cachePath = path.join(os.tmpdir(), 'progym-free-exercise-db.json')
  if (fs.existsSync(cachePath)) {
    return JSON.parse(fs.readFileSync(cachePath, 'utf8'))
  }
  const res = await fetch(`${RAW_BASE}/dist/exercises.json`)
  if (!res.ok) throw new Error(`Failed to fetch exercises.json: HTTP ${res.status}`)
  const data = await res.json()
  fs.writeFileSync(cachePath, JSON.stringify(data))
  return data
}

function buildMatches(fedb) {
  const fedbById = new Map(fedb.map(e => [e.id, e]))
  const fedbIndexed = fedb
    .filter(e => Array.isArray(e.images) && e.images.length >= 2)
    .map(e => ({
      e,
      eq: eqBucket(e.equipment),
      muscles: new Set((e.primaryMuscles || []).map(muscleGroup)),
      tokens: normTokens(e.name),
      key: normTokens(e.name).sort().join(' '),
    }))

  const matches = new Map() // exId -> fedbEntry

  // 1. Apply curated starter-plan & core overrides first
  for (const [exId, fedbId] of Object.entries(CURATED_OVERRIDES)) {
    const target = fedbById.get(fedbId)
    if (target && Array.isArray(target.images) && target.images.length >= 2) {
      matches.set(exId, target)
    }
  }

  // 2. Strict automatic matching for all remaining EXDB exercises
  const byExactKey = new Map()
  for (const row of fedbIndexed) {
    const arr = byExactKey.get(row.key) || []
    arr.push(row)
    byExactKey.set(row.key, arr)
  }

  for (const ex of EXDB) {
    if (matches.has(ex.id)) continue
    const eq = eqBucket(ex.eq)
    const exMuscles = new Set([muscleGroup(ex.tg), muscleGroup(ex.mg)].filter(Boolean))
    const exTokens = normTokens(ex.n)
    if (!exTokens.length) continue
    const exKey = [...exTokens].sort().join(' ')

    // Pass A: Exact normalized token-set match + equipment match + muscle overlap
    const exactCandidates = byExactKey.get(exKey)
    if (exactCandidates) {
      const hit = exactCandidates.find(c =>
        c.eq === eq && [...c.muscles].some(m => exMuscles.has(m))
      )
      if (hit) {
        matches.set(ex.id, hit.e)
        continue
      }
    }

    // Pass B: High Jaccard token overlap (>= 0.80) + same equipment + muscle overlap + zero modifier conflict
    const exSet = new Set(exTokens)
    let best = null
    let bestScore = 0
    for (const c of fedbIndexed) {
      if (c.eq !== eq) continue
      if (![...c.muscles].some(m => exMuscles.has(m))) continue
      if (modifierConflict(exTokens, c.tokens)) continue
      const cSet = new Set(c.tokens)
      let inter = 0
      for (const t of exSet) if (cSet.has(t)) inter++
      if (inter < 2) continue
      const union = exSet.size + cSet.size - inter
      const jacc = inter / union
      if (jacc >= 0.80 && jacc > bestScore) {
        bestScore = jacc
        best = c.e
      }
    }
    if (best) matches.set(ex.id, best)
  }

  return matches
}

async function downloadAndConvert(fedbEntry, destBase, tmpDir) {
  const frames = fedbEntry.images.slice(0, 2)
  let okCount = 0
  for (let i = 0; i < frames.length; i++) {
    const outWebp = `${destBase}-${i}.webp`
    if (fs.existsSync(outWebp) && fs.statSync(outWebp).size > 500) {
      okCount++
      continue
    }
    const url = `${RAW_BASE}/exercises/${frames[i]}`
    const res = await fetch(url)
    if (!res.ok) continue
    const buf = Buffer.from(await res.arrayBuffer())
    const tmpJpg = path.join(tmpDir, `${path.basename(destBase)}-${i}.jpg`)
    fs.writeFileSync(tmpJpg, buf)
    try {
      execFileSync(FFMPEG, [
        '-y', '-loglevel', 'error',
        '-i', tmpJpg,
        '-vf', "scale='min(720,iw)':-2",
        '-c:v', 'libwebp',
        '-quality', '82',
        '-compression_level', '5',
        outWebp,
      ], { stdio: 'pipe' })
      if (fs.existsSync(outWebp) && fs.statSync(outWebp).size > 500) okCount++
    } finally {
      fs.rmSync(tmpJpg, { force: true })
    }
  }
  return okCount
}

async function main() {
  const fedb = await loadFreeExerciseDb()
  const matches = buildMatches(fedb)
  const starterIds = [...new Set(Object.values(STARTER_PLANS).flatMap(p => p.routines.flatMap(r => r[3].map(x => x[0]))))]
  const starterHit = starterIds.filter(id => matches.has(id))
  const starterMiss = starterIds.filter(id => !matches.has(id))

  console.log(`free-exercise-db: ${fedb.length} entries`)
  console.log(`Matched EXDB exercises: ${matches.size} / ${EXDB.length}`)
  console.log(`Starter plan coverage: ${starterHit.length} / ${starterIds.length}`)
  if (starterMiss.length) {
    const byId = Object.fromEntries(EXDB.map(e => [e.id, e]))
    console.log('Starter plan misses:', starterMiss.map(id => `${id} (${byId[id]?.n})`).join(', '))
  }

  // Show a sample of matches for sanity verification
  const byId = Object.fromEntries(EXDB.map(e => [e.id, e]))
  console.log('\nSample automatic matches:')
  let shown = 0
  for (const [exId, fe] of matches) {
    if (CURATED_OVERRIDES[exId]) continue
    console.log(`  ${exId}: "${byId[exId]?.n}" [${byId[exId]?.eq}]  -->  "${fe.name}" [${fe.equipment}]`)
    if (++shown >= 20) break
  }

  if (DRY_RUN) return

  fs.mkdirSync(HD_DIR, { recursive: true })
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'progym-hd-'))
  const entries = [...matches.entries()]
  const mapOut = {}
  const CONCURRENCY = 8
  let totalBytes = 0

  // Deduplicate storage by unique free-exercise-db slug (compact numeric/short slug -> 0 duplicates in APK!)
  const uniqueFedb = [...new Map(entries.map(([, fe]) => [fe.id, fe])).values()]
    .sort((a, b) => (a.id < b.id ? -1 : 1))
  const slugByFedbId = new Map(uniqueFedb.map((fe, i) => [fe.id, 'hd' + String(i + 1).padStart(3, '0')]))
  const okSlugs = new Set()

  // Clean stale files in HD_DIR before writing
  for (const f of fs.readdirSync(HD_DIR)) {
    if (f.endsWith('.webp')) fs.rmSync(path.join(HD_DIR, f), { force: true })
  }

  console.log(`\nDownloading & converting ${uniqueFedb.length} unique HD pairs for ${entries.length} matched exercises...`)
  let idx = 0
  async function worker() {
    while (idx < uniqueFedb.length) {
      const fe = uniqueFedb[idx++]
      const slug = slugByFedbId.get(fe.id)
      const destBase = path.join(HD_DIR, slug)
      const n = await downloadAndConvert(fe, destBase, tmpDir)
      if (n >= 2) {
        okSlugs.add(slug)
        totalBytes += fs.statSync(`${destBase}-0.webp`).size + fs.statSync(`${destBase}-1.webp`).size
      }
      if (idx % 40 === 0 || idx === uniqueFedb.length) {
        console.log(`  Converted ${Math.min(idx, uniqueFedb.length)}/${uniqueFedb.length} unique HD pairs (${(totalBytes / 1024 / 1024).toFixed(2)} MB)`)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

  for (const [exId, fe] of entries) {
    const slug = slugByFedbId.get(fe.id)
    if (okSlugs.has(slug)) mapOut[exId] = slug
  }

  fs.rmSync(tmpDir, { recursive: true, force: true })

  // Sort keys deterministically
  const sorted = Object.fromEntries(Object.entries(mapOut).sort(([a], [b]) => (a < b ? -1 : 1)))
  fs.writeFileSync(MAP_PATH, JSON.stringify(sorted) + '\n', 'utf8')
  console.log(`\nDONE: ${Object.keys(sorted).length} HD exercises backed by ${okSlugs.size} unique 720px WebP pairs (${(totalBytes / 1024 / 1024).toFixed(2)} MB total) -> ${path.relative(ROOT, MAP_PATH)}`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
