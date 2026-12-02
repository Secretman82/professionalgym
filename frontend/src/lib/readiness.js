// Holistic Readiness Score Engine (Faz 3 — Thesis Contribution #2).
//
// Combines three physiological recovery domains into a 0–100 score:
//   1. Sleep & Autonomic Vitals (40% default weight):
//        - Device sleep hours (`lib/vitals.js` sleepHoursOn) + HRV/RHR deviation from 30d baseline
//        - Subjective Daily Check-In (`lib/daily-form.js` sleep, energy, stress)
//   2. Target Muscle Recovery (35% default weight):
//        - Half-life exponential muscle fatigue map (`lib/recovery.js` fatigueOf)
//        - Weighted specifically across the muscle groups targeted by today's routine (`lib/muscles.js` loadOfRoutine)
//        - Subjective soreness (`lib/daily-form.js` sore)
//   3. 48-Hour Energy & Protein Balance (25% default weight):
//        - Last 48h calorie and protein adherence against adaptive targets (`lib/nutrition.js` & `lib/adaptive-tdee.js`)
//
// Missing domains are proportionally reweighted so users are never falsely penalized for unlogged inputs.

import { todayISO } from './format.js'
import { effectiveRoutines, lastBW } from './history.js'
import { loadOfRoutine, MUSCLES } from './muscles.js'
import { fatigueOf } from './recovery.js'
import { formOf } from './daily-form.js'
import { sleepHoursOn, vitalsSummary } from './vitals.js'
import { LB_PER_KG } from './units.js'
import { dayNutritionOf } from './nutrition.js'
import { computeDailyMacroTargets, computeWeightEMA, estimateAdaptiveTDEE } from './adaptive-tdee.js'
import { setDailyFormSource } from './deload-cycle.js'
import { EXDB, exerciseOf } from './exercises.js'

export const READINESS_BANDS = Object.freeze({
  PRIME: { min: 80, status: 'prime', loadMultiplier: 1.025, setDelta: 0 },
  GOOD: { min: 60, status: 'good', loadMultiplier: 1.0, setDelta: 0 },
  MODERATE: { min: 40, status: 'moderate', loadMultiplier: 0.95, setDelta: 0 },
  LOW: { min: 0, status: 'low', loadMultiplier: 0.90, setDelta: -1 },
})

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const round0 = n => Math.round(Number(n) || 0)
const round1 = n => Math.round((Number(n) || 0) * 10) / 10
const round2 = n => Math.round((Number(n) || 0) * 100) / 100
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

const shiftISO = (iso, deltaDays) => {
  const [y, m, d] = String(iso).split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays))
  return dt.toISOString().slice(0, 10)
}

/**
 * 1. Sleep & Autonomic Vitals Sub-Score (0–100, or null if no sleep/form/vitals logged).
 */
export function sleepSubScore(S, { today = todayISO(), vitals = null } = {}) {
  const hours = sleepHoursOn(vitals, today)
  const form = formOf(S, today)

  let hoursScore = null
  if (typeof hours === 'number' && hours > 0) {
    // Piecewise linear mapping: >=8h -> 100, 7h -> 85, 6h -> 65, 5h -> 40, <=4h -> 20
    if (hours >= 8) hoursScore = 100
    else if (hours >= 7) hoursScore = 85 + (hours - 7) * 15
    else if (hours >= 6) hoursScore = 65 + (hours - 6) * 20
    else if (hours >= 5) hoursScore = 40 + (hours - 5) * 25
    else hoursScore = Math.max(15, 20 + (hours - 4) * 20)
  }

  let formSleepScore = null
  const rating = form?.sleep != null ? Number(form.sleep) : null
  if (form) {
    const parts = []
    if (form.sleep != null) parts.push((clamp(Number(form.sleep), 1, 5) - 1) * 20 + 20)
    if (form.energy != null) parts.push((clamp(Number(form.energy), 1, 5) - 1) * 20 + 20)
    if (form.stress != null) parts.push((5 - clamp(Number(form.stress), 1, 5)) * 20 + 20)
    if (parts.length) {
      formSleepScore = parts.reduce((a, b) => a + b, 0) / parts.length
    }
  }

  if (hoursScore == null && formSleepScore == null) {
    return { score: null, hours: null, rating: null }
  }

  let base = hoursScore != null && formSleepScore != null
    ? 0.7 * hoursScore + 0.3 * formSleepScore
    : (hoursScore ?? formSleepScore)

  // Autonomic HRV (ln(RMSSD)) / RHR adjustment from vitalsSummary when baseline ('usual') exists
  if (vitals) {
    const vSum = vitalsSummary(vitals, today)
    if (vSum?.hrv?.v > 0 && vSum?.hrv?.usual > 0) {
      // Log-transformed RMSSD difference: -0.15 ln units (~14% drop) signals sympathetic fatigue
      const lnDiff = Math.log(vSum.hrv.v) - Math.log(vSum.hrv.usual)
      if (lnDiff < -0.15) base -= clamp((-0.15 - lnDiff) * 55, 0, 15)
      else if (lnDiff > 0.08) base += clamp((lnDiff - 0.08) * 25, 0, 5)
    }
    if (vSum?.rhr?.v && vSum?.rhr?.usual) {
      const ratio = vSum.rhr.v / vSum.rhr.usual
      if (ratio > 1.08) base -= clamp((ratio - 1.08) * 100, 0, 12)
    }
  }

  return {
    score: clamp(round0(base), 0, 100),
    hours: hours != null ? round1(hours) : null,
    rating,
  }
}

/**
 * 2. Target Muscle Recovery Sub-Score (0–100).
 * Evaluates half-life muscle fatigue on today's planned routine muscles (or global muscles if rest/freestyle).
 */
export function recoverySubScore(S, { now = Date.now(), today = todayISO(), routine = null } = {}) {
  const safeS = { bodyweight: [], dayPlan: {}, week: {}, routines: [], ...(S || {}) }
  const workouts = Array.isArray(safeS.workouts) ? safeS.workouts : []
  const bwEntry = Array.isArray(safeS.bodyweight) && safeS.bodyweight.length ? lastBW(safeS) : null
  const bodyweightKg = bwEntry?.w
    ? (safeS.unit === 'lb' ? bwEntry.w / LB_PER_KG : bwEntry.w)
    : 75

  const fatigueMap = fatigueOf(workouts, now, { unit: safeS.unit || 'kg', bodyweightKg }) || {}
  const routines = routine
    ? [routine]
    : (effectiveRoutines(safeS, today) || [])

  const targetWeights = {}
  for (let i = 0; i < routines.length; i++) {
    const r = routines[i]
    if (!r) continue
    const load = loadOfRoutine(r, S?.customEx || []) || {}
    for (const [m, sets] of Object.entries(load)) {
      if (sets > 0) targetWeights[m] = (targetWeights[m] || 0) + sets
    }
  }

  let weightedFatigue = 0
  let totalWeight = 0
  const targetSlugs = Object.keys(targetWeights)

  if (targetSlugs.length > 0) {
    for (let i = 0; i < targetSlugs.length; i++) {
      const m = targetSlugs[i]
      const w = targetWeights[m]
      weightedFatigue += w * (Number(fatigueMap[m]) || 0)
      totalWeight += w
    }
    weightedFatigue = totalWeight > 0 ? weightedFatigue / totalWeight : 0
  } else {
    // Global mean across all 21 muscles when no specific routine is scheduled
    for (let i = 0; i < MUSCLES.length; i++) {
      const m = MUSCLES[i]
      weightedFatigue += Number(fatigueMap[m]) || 0
    }
    weightedFatigue = MUSCLES.length ? weightedFatigue / MUSCLES.length : 0
  }

  const fatiguedMuscles = MUSCLES.filter(m => (Number(fatigueMap[m]) || 0) > 0.5)

  // Convert fatigue [0, 1) -> recovery score [0, 100]
  // fatigue = 0 -> 100, fatigue = 0.25 (ready threshold) -> ~71, fatigue = 0.50 (fatigued) -> ~41
  let score = 100 * (1 - Math.min(1, weightedFatigue / 0.85))

  // Blend subjective soreness if logged in today's dayForm (1 = fresh -> 100, 5 = very sore -> 20)
  const form = formOf(S, today)
  if (form?.sore != null) {
    const soreScore = (5 - clamp(Number(form.sore), 1, 5)) * 20 + 20
    score = 0.75 * score + 0.25 * soreScore
  }

  return {
    score: clamp(round0(score), 0, 100),
    targetFatigue: round2(weightedFatigue),
    fatiguedMuscles,
  }
}

/**
 * 3. 48-Hour Nutrition Adherence Sub-Score (0–100, or null if no nutrition logged in last 48h).
 * Evaluates protein adherence (60% weight) and calorie adequacy (40% weight).
 */
export function nutritionSubScore(S, { today = todayISO() } = {}) {
  const nMap = isMap(S?.nutritionDays) ? S.nutritionDays : {}
  const candidateDates = [today, shiftISO(today, -1), shiftISO(today, -2)]
  const logged = []

  for (let i = 0; i < candidateDates.length; i++) {
    const d = candidateDates[i]
    const raw = nMap[d]
    if (!isMap(raw)) continue
    const day = dayNutritionOf(S, d)
    if (day.kcal >= 600 && raw.partial !== true) {
      logged.push(day)
    }
    if (logged.length >= 2) break
  }

  if (!logged.length) {
    return {
      score: null,
      kcalPct48h: null,
      proteinPct48h: null,
      daysLogged: 0,
    }
  }

  const fallbackTargets = computeDailyMacroTargets(S, { date: today })
  let sumKcalRatio = 0
  let sumProtRatio = 0

  for (let i = 0; i < logged.length; i++) {
    const day = logged[i]
    const tKcal = Math.max(1200, Number(day.target?.kcal) || fallbackTargets.kcal || 2200)
    const tProt = Math.max(50, Number(day.target?.protein) || fallbackTargets.protein || 140)
    sumKcalRatio += day.kcal / tKcal
    sumProtRatio += day.protein / tProt
  }

  const meanKcalRatio = sumKcalRatio / logged.length
  const meanProtRatio = sumProtRatio / logged.length

  // Protein score (60% weight): >=95% of target scores 100; linear drop below 95%
  let protScore = 100
  if (meanProtRatio < 0.95) {
    protScore = clamp((meanProtRatio / 0.95) * 100, 15, 100)
  }

  // Calorie score (40% weight): severe undereating (<75% target) impairs glycogen & readiness
  let kcalScore = 100
  if (meanKcalRatio < 0.90) {
    kcalScore = clamp(((meanKcalRatio - 0.35) / 0.55) * 100, 15, 100)
  } else if (meanKcalRatio > 1.25) {
    kcalScore = clamp(100 - (meanKcalRatio - 1.25) * 80, 60, 100)
  }

  const combined = clamp(round0(0.60 * protScore + 0.40 * kcalScore), 0, 100)

  return {
    score: combined,
    kcalPct48h: round0(meanKcalRatio * 100),
    proteinPct48h: round0(meanProtRatio * 100),
    daysLogged: logged.length,
  }
}

/**
 * Computes holistic 0–100 Readiness Score with missing-data reweighting, status zone,
 * autoregulation load multiplier, set adjustment, and actionable recommendations.
 */
export function computeReadiness(S, {
  now = Date.now(),
  today = todayISO(),
  vitals = null,
  routine = null,
} = {}) {
  const sleep = sleepSubScore(S, { today, vitals })
  const recovery = recoverySubScore(S, { now, today, routine })
  const nutrition = nutritionSubScore(S, { today })

  const hasWorkouts = Array.isArray(S?.workouts) && S.workouts.length > 0
  const hasSleep = sleep.score != null
  const hasNutrition = nutrition.score != null
  const hasRecovery = hasWorkouts || formOf(S, today)?.sore != null

  // Base weights: Sleep 0.40, Muscle Recovery 0.35, Nutrition 0.25
  const rawW = {
    sleep: hasSleep ? 0.40 : 0,
    recovery: hasRecovery ? 0.35 : 0,
    nutrition: hasNutrition ? 0.25 : 0,
  }
  const sumW = rawW.sleep + rawW.recovery + rawW.nutrition

  let score = 75
  let weights = { sleep: 0, recovery: 0, nutrition: 0 }

  if (sumW > 0) {
    weights = {
      sleep: round2(rawW.sleep / sumW),
      recovery: round2(rawW.recovery / sumW),
      nutrition: round2(rawW.nutrition / sumW),
    }
    const weightedSum =
      (hasSleep ? sleep.score * rawW.sleep : 0) +
      (hasRecovery ? recovery.score * rawW.recovery : 0) +
      (hasNutrition ? nutrition.score * rawW.nutrition : 0)
    score = clamp(round0(weightedSum / sumW), 0, 100)
  }

  const activeDomains = (hasSleep ? 1 : 0) + (hasRecovery ? 1 : 0) + (hasNutrition ? 1 : 0)
  const confidence = activeDomains === 3 ? 'high' : activeDomains === 2 ? 'medium' : 'low'

  let band = READINESS_BANDS.LOW
  if (score >= READINESS_BANDS.PRIME.min) band = READINESS_BANDS.PRIME
  else if (score >= READINESS_BANDS.GOOD.min) band = READINESS_BANDS.GOOD
  else if (score >= READINESS_BANDS.MODERATE.min) band = READINESS_BANDS.MODERATE

  const recommendations = []
  if (band.status === 'prime') {
    recommendations.push(['Peak readiness ({0}/100): primed for progressive overload today.', score])
  } else if (band.status === 'good') {
    recommendations.push(['Good readiness ({0}/100): train as planned.', score])
  } else if (band.status === 'moderate') {
    recommendations.push(['Moderate readiness ({0}/100): consolidate working weights and keep 2+ RIR.', score])
  } else {
    recommendations.push(['Low readiness ({0}/100): trim working loads by 5-10% and cut 1 work set.', score])
  }

  if (hasSleep && sleep.score < 55) {
    recommendations.push(['Sleep debt detected ({0}/100): avoid grinding to failure on compound lifts.', sleep.score])
  }
  if (recovery.targetFatigue > 0.45) {
    recommendations.push(['Target muscles carry residual fatigue ({0}%): prioritize warm-up sets and bar speed.', round0(recovery.targetFatigue * 100)])
  }
  if (hasNutrition && nutrition.score < 65) {
    recommendations.push(['48h nutrition below target ({0}% kcal, {1}% protein): fuel pre-workout carbs.', nutrition.kcalPct48h, nutrition.proteinPct48h])
  }

  return {
    score,
    status: band.status,
    confidence,
    components: {
      sleep: {
        score: sleep.score,
        weight: weights.sleep,
        hours: sleep.hours,
        rating: sleep.rating,
      },
      recovery: {
        score: recovery.score,
        weight: weights.recovery,
        targetFatigue: recovery.targetFatigue,
        fatiguedMuscles: recovery.fatiguedMuscles,
      },
      nutrition: {
        score: nutrition.score,
        weight: weights.nutrition,
        kcalPct48h: nutrition.kcalPct48h,
        proteinPct48h: nutrition.proteinPct48h,
        daysLogged: nutrition.daysLogged,
      },
    },
    loadMultiplier: band.loadMultiplier,
    setDelta: band.setDelta,
    recommendations,
  }
}

/* ---------- Deload-Cycle Integration, Joint Pain Guard & Weekly Check-In ---------- */

export const JOINT_REGIONS = Object.freeze([
  { id: 'shoulder', label: 'Shoulder', muscles: ['deltoids', 'chest', 'triceps'], keywords: /press|bench|dip|fly|raise|overhead|ohp|pull-?up|snatch|upright/i },
  { id: 'elbow', label: 'Elbow', muscles: ['biceps', 'triceps', 'forearm'], keywords: /curl|extension|skull|pushdown|dip|chin-?up|press/i },
  { id: 'wrist', label: 'Wrist', muscles: ['forearm', 'biceps'], keywords: /curl|wrist|front squat|clean|push-?up|bench|press/i },
  { id: 'lowerBack', label: 'Lower back', muscles: ['lower-back', 'hamstring', 'gluteal'], keywords: /deadlift|squat|row|good morning|hyperextension|rdl|swing/i },
  { id: 'knee', label: 'Knee', muscles: ['quadriceps', 'hamstring', 'calves'], keywords: /squat|lunge|leg press|leg extension|split|jump|step-?up/i },
])

/** Reads active joint pain severities (0..10) from S.jointPain. */
export function jointPainOf(S) {
  const raw = isMap(S?.jointPain) ? S.jointPain : {}
  const out = {}
  for (const r of JOINT_REGIONS) {
    const val = clamp(round0(raw[r.id]), 0, 10)
    if (val > 0) out[r.id] = val
  }
  return out
}

/**
 * Checks whether an exercise loads any joint currently marked painful in `S.jointPain`.
 * Returns `{ locked, warn, severity, region, label }` or null if clear.
 * Severity > 6 locks automatic weight progression to protect the joint.
 */
export function jointPainCheckForExercise(S, exId) {
  const pain = jointPainOf(S)
  const activeIds = Object.keys(pain)
  if (!activeIds.length || !exId) return null
  const ex = exerciseOf(exId)
  const name = String(ex?.n || '')
  let worst = null
  for (const id of activeIds) {
    const region = JOINT_REGIONS.find(r => r.id === id)
    if (!region) continue
    const matchesName = region.keywords.test(name)
    const matchesBp = ex?.bp && region.muscles.some(m => String(ex.bp).toLowerCase().includes(m.split('-')[0]))
    if (matchesName || matchesBp) {
      const severity = pain[id]
      if (!worst || severity > worst.severity) {
        worst = {
          region: id,
          label: region.label,
          severity,
          warn: severity >= 3,
          locked: severity > 6,
        }
      }
    }
  }
  return worst
}

/** Suggests up to `limit` lower-joint-stress alternative exercises targeting the same body part. */
export function substituteExercisesFor(exId, painfulRegionId = null, limit = 4) {
  const ex = exerciseOf(exId)
  if (!ex || !Array.isArray(EXDB)) return []
  const region = JOINT_REGIONS.find(r => r.id === painfulRegionId)
  const candidates = EXDB.filter(c => {
    if (!c || c.id === ex.id) return false
    if (c.bp !== ex.bp) return false
    if (ex.t && c.t && c.t !== ex.t) return false
    return true
  })
  // Prefer cable / machine / band / isometric options that don't trigger the painful joint's high-stress pattern
  const scored = candidates.map(c => {
    let score = 0
    if (/cable|machine|band|leverage/i.test(c.eq || '')) score += 20
    if (region && !region.keywords.test(c.n || '')) score += 30
    if (c.t === ex.t) score += 10
    return { ex: c, score }
  })
  scored.sort((a, b) => b.score - a.score)
  return scored.slice(0, Math.max(1, limit)).map(x => x.ex)
}

/** Connects `lib/deload-cycle.js` daily-form hook to ProGym's readiness score (0..1). */
export function registerReadinessDeloadHook() {
  setDailyFormSource((S, fromIso, toIso) => {
    const out = []
    const formMap = isMap(S?.dayForm) ? S.dayForm : {}
    const dates = Object.keys(formMap).filter(d => d >= fromIso && d <= toIso).sort()
    for (const d of dates) {
      const r = computeReadiness(S, { today: d })
      out.push({ d, score: round2(r.score / 100) })
    }
    return out
  })
}

/**
 * Weekly Adaptive Check-In & Zero-API Deterministic Local Coach Summary.
 * Synthesizes 7-day EMA weight change, adaptive TDEE, readiness trend, and deload trigger.
 */
export function computeWeeklyCheckIn(S, { today = todayISO(), vitals = null } = {}) {
  const ema = computeWeightEMA(S?.bodyweight || [], { unit: S?.unit || 'kg', to: today })
  const tdee = estimateAdaptiveTDEE(S, { today })
  const macros = computeDailyMacroTargets(S, { date: today, tdeeResult: tdee })

  // 7-day average readiness
  let rSum = 0
  let rCount = 0
  for (let i = 0; i < 7; i++) {
    const d = shiftISO(today, -i)
    const r = computeReadiness(S, { today: d, vitals })
    rSum += r.score
    rCount++
  }
  const avgReadiness7d = rCount ? round0(rSum / rCount) : 75
  const workouts7d = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => w?.d && w.d >= shiftISO(today, -6) && w.d <= today).length
  const recommendDeload = avgReadiness7d < 55 && workouts7d >= 2

  let headline = ['On track: readiness {0}/100, TDEE {1} kcal.', avgReadiness7d, tdee.tdee]
  let action = ['Keep current loads and hit your {0} g daily protein target.', macros.protein]
  if (recommendDeload) {
    headline = ['Fatigue accumulating: 7-day readiness averaged {0}/100.', avgReadiness7d]
    action = ['Consider a -40% volume deload week or a 2-day diet break at maintenance ({0} kcal).', tdee.tdee]
  } else if (ema.weeklyRateKg != null && macros.goal === 'cut' && ema.weeklyRateKg > -0.1) {
    headline = ['Weight trend plateaued ({0} kg/wk) during fat loss.', ema.weeklyRateKg]
    action = ['Verify logged portions or trim 100 kcal from non-training days.']
  } else if (ema.weeklyRateKg != null && macros.goal === 'bulk' && ema.weeklyRateKg < 0.05) {
    headline = ['Weight trend is flat ({0} kg/wk) during muscle gain.', ema.weeklyRateKg]
    action = ['Add +150 kcal in carbs on high-demand training days.']
  }

  return {
    today,
    emaWeightKg: ema.latestEmaKg,
    weeklyRateKg: ema.weeklyRateKg,
    tdee: tdee.tdee,
    tdeeSource: tdee.source,
    targetKcal: macros.kcal,
    targetProtein: macros.protein,
    avgReadiness7d,
    workouts7d,
    recommendDeload,
    headline,
    action,
  }
}
