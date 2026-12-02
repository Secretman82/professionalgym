// Dynamic / Adaptive TDEE & Workout-Aware Macro Cycling Engine (Faz 2 — Thesis Contribution #1).
//
// Mathematical Model:
//   1. Body Weight Exponential Moving Average (EMA) Filter:
//        W_EMA(0) = W(0)
//        W_EMA(t) = alpha * W(t) + (1 - alpha) * W_EMA(t-1),  alpha in (0, 1] (default 0.2)
//   2. Cold-Start BMR (Mifflin-St Jeor / Katch-McArdle when bodyFatPct is available):
//        BMR_MSJ = 10 * W_kg + 6.25 * H_cm - 5 * Age + s   (s = +5 male, -161 female)
//        BMR_KM  = 370 + 21.6 * W_kg * (1 - BF% / 100)
//   3. 14–28 Day Energy-Balance Adaptive TDEE:
//        TDEE_raw = E_in_mean - (Delta_W_EMA * 7700) / Delta_t
//        TDEE(t)  = round(c * TDEE_raw + (1 - c) * TDEE_static)
//   4. Workout-Aware Macro Cycling:
//        Classifies daily planned or completed training load ('rest' | 'light' | 'moderate' | 'high')
//        using effective sets, tonnage, and large muscle groups, cycling carbohydrates and calories
//        around the target baseline to support muscle glycogen replenishment.

import { todayISO } from './format.js'
import { effectiveRoutines, lastBW, sessionVolume } from './history.js'
import { loadOfRoutine, loadOfWorkouts } from './muscles.js'
import { latestMeasurement } from './measurements.js'
import { ageOf, sexOf } from './strength-level.js'
import { LB_PER_KG } from './units.js'
import { dayNutritionOf } from './nutrition.js'

export const KCAL_PER_KG = 7700
export const DEFAULT_EMA_ALPHA = 0.2

export const LARGE_MUSCLES = Object.freeze(new Set([
  'quadriceps',
  'hamstring',
  'gluteal',
  'adductors',
  'lower-back',
  'lats',
  'upper-back',
  'trapezius',
  'chest',
]))

const isMap = v => !!v && typeof v === 'object' && !Array.isArray(v)
const round0 = n => Math.round(Number(n) || 0)
const round1 = n => Math.round((Number(n) || 0) * 10) / 10
const round2 = n => Math.round((Number(n) || 0) * 100) / 100
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/

const parseISO = iso => {
  const [y, m, d] = String(iso).split('-').map(Number)
  return Date.UTC(y, m - 1, d)
}

const formatUTCDate = ms => new Date(ms).toISOString().slice(0, 10)

const daysBetweenISO = (startIso, endIso) =>
  Math.round((parseISO(endIso) - parseISO(startIso)) / 86400000)

const shiftISO = (iso, deltaDays) => formatUTCDate(parseISO(iso) + deltaDays * 86400000)

const toKg = (w, unit) => {
  const n = Number(w)
  if (!Number.isFinite(n) || n <= 0) return null
  return unit === 'lb' ? n / LB_PER_KG : n
}

/**
 * Computes Exponential Moving Average (EMA) body weight series in canonical kilograms,
 * stepping day-by-day so missing calendar days between weigh-ins interpolate smoothly.
 */
export function computeWeightEMA(bodyweight = [], { unit = 'kg', alpha = DEFAULT_EMA_ALPHA, from = null, to = null } = {}) {
  const a = clamp(Number(alpha) || DEFAULT_EMA_ALPHA, 0.05, 1.0)
  const list = Array.isArray(bodyweight) ? bodyweight : []
  const valid = []

  for (let i = 0; i < list.length; i++) {
    const item = list[i]
    if (!item || !ISO_RE.test(String(item.d || ''))) continue
    const kg = toKg(item.w, unit)
    if (kg == null || kg < 25 || kg > 350) continue
    valid.push({ d: item.d, rawKg: round2(kg) })
  }

  valid.sort((x, y) => (x.d < y.d ? -1 : x.d > y.d ? 1 : 0))

  // Deduplicate same-day entries (keep latest)
  const byDate = new Map()
  for (let i = 0; i < valid.length; i++) byDate.set(valid[i].d, valid[i].rawKg)
  const dates = [...byDate.keys()].sort()

  if (!dates.length) {
    return {
      series: [],
      latestRawKg: null,
      latestEmaKg: null,
      deltaKg14d: null,
      deltaKg28d: null,
      weeklyRateKg: null,
    }
  }

  const startIso = dates[0]
  const endIso = to && ISO_RE.test(to) && to > dates[dates.length - 1] ? to : dates[dates.length - 1]
  const totalDays = Math.max(0, daysBetweenISO(startIso, endIso))

  let ema = byDate.get(startIso)
  let lastRaw = ema
  const fullSeries = []
  const emaByDate = new Map()

  for (let step = 0; step <= totalDays; step++) {
    const d = shiftISO(startIso, step)
    const hasWeighIn = byDate.has(d)
    const rawKg = hasWeighIn ? byDate.get(d) : lastRaw
    if (step === 0) {
      ema = rawKg
    } else if (hasWeighIn) {
      ema = a * rawKg + (1 - a) * ema
      lastRaw = rawKg
    } else {
      // Carry gently toward last known weigh-in with reduced decay on unlogged days
      ema = (a * 0.35) * lastRaw + (1 - a * 0.35) * ema
    }
    const emaRounded = round2(ema)
    emaByDate.set(d, emaRounded)
    if (hasWeighIn) {
      fullSeries.push({ d, rawKg: round2(rawKg), emaKg: emaRounded })
    }
  }

  const filtered = fullSeries.filter(p => (!from || p.d >= from) && (!to || p.d <= to))
  const latest = fullSeries[fullSeries.length - 1]
  const refEndIso = latest.d

  const findEmaAtOrNear = targetIso => {
    if (emaByDate.has(targetIso)) return emaByDate.get(targetIso)
    for (let offset = 1; offset <= 5; offset++) {
      const earlier = shiftISO(targetIso, -offset)
      if (emaByDate.has(earlier)) return emaByDate.get(earlier)
      const later = shiftISO(targetIso, offset)
      if (emaByDate.has(later)) return emaByDate.get(later)
    }
    return null
  }

  const ema14 = findEmaAtOrNear(shiftISO(refEndIso, -14))
  const ema28 = findEmaAtOrNear(shiftISO(refEndIso, -28))
  const deltaKg14d = ema14 != null ? round2(latest.emaKg - ema14) : null
  const deltaKg28d = ema28 != null ? round2(latest.emaKg - ema28) : null

  let weeklyRateKg = null
  if (deltaKg14d != null) {
    weeklyRateKg = round2(deltaKg14d / 2)
  } else if (fullSeries.length >= 2) {
    const first = fullSeries[0]
    const span = Math.max(1, daysBetweenISO(first.d, latest.d))
    if (span >= 3) weeklyRateKg = round2(((latest.emaKg - first.emaKg) / span) * 7)
  }

  return {
    series: filtered,
    latestRawKg: latest.rawKg,
    latestEmaKg: latest.emaKg,
    deltaKg14d,
    deltaKg28d,
    weeklyRateKg,
  }
}

/**
 * Computes Basal Metabolic Rate (BMR) using Mifflin-St Jeor (or Katch-McArdle when valid bodyFatPct is supplied & useKatch=true).
 */
export function mifflinStJeorBMR({ weightKg = 75, heightCm = 175, age = 28, sex = 'male', bodyFatPct = null, useKatch = true } = {}) {
  const w = clamp(Number(weightKg) || 75, 30, 300)
  const h = clamp(Number(heightCm) || (sex === 'female' ? 163 : 175), 120, 230)
  const a = clamp(Number(age) || 28, 14, 100)
  const s = sex === 'female' ? -161 : 5

  const bf = Number(bodyFatPct)
  if (useKatch !== false && Number.isFinite(bf) && bf >= 4 && bf <= 60) {
    const lbm = w * (1 - bf / 100)
    return round0(370 + 21.6 * lbm)
  }

  return round0(10 * w + 6.25 * h - 5 * a + s)
}

/** Resolves canonical user nutrition profile with fallbacks to openGym profile fields. */
export function resolveNutritionProfile(S, today = todayISO()) {
  const np = isMap(S?.nutritionProfile) ? S.nutritionProfile : {}
  const sex = np.sex || sexOf(S) || (S?.body === 'female' ? 'female' : 'male')
  const year = Number(String(today).slice(0, 4)) || new Date().getFullYear()
  const age = Number(np.age) || ageOf(S, year) || 26
  const heightCm = clamp(Number(np.heightCm) || (sex === 'female' ? 164 : 178), 120, 230)
  const activityMultiplier = clamp(Number(np.activityMultiplier) || 1.55, 1.15, 2.2)
  const bfMeas = latestMeasurement(S, 'bodyFat')
  const bodyFatPct = Number(np.bodyFatPct) || (bfMeas ? Number(bfMeas.value) : null)

  const bwEntry = Array.isArray(S?.bodyweight) && S.bodyweight.length ? lastBW(S) : null
  const latestWeightKg = toKg(bwEntry?.w, S?.unit || 'kg') || Number(np.weightKg) || (sex === 'female' ? 62 : 78)

  // Resolve goal ('cut' | 'bulk' | 'maintain')
  let goal = np.goal
  if (goal !== 'cut' && goal !== 'bulk' && goal !== 'maintain') {
    if (S?.rateGoal?.dir === 'lose') goal = 'cut'
    else if (S?.rateGoal?.dir === 'gain') goal = 'bulk'
    else if (S?.rateGoal?.dir === 'hold') goal = 'maintain'
    else if (S?.targetW && bwEntry?.w) {
      if (S.targetW < bwEntry.w - 0.5) goal = 'cut'
      else if (S.targetW > bwEntry.w + 0.5) goal = 'bulk'
      else goal = 'maintain'
    } else if (S?.coach?.profile?.goal === 'fatloss') {
      goal = 'cut'
    } else if (S?.coach?.profile?.goal === 'muscle') {
      goal = 'bulk'
    } else {
      goal = 'maintain'
    }
  }

  const defaultProteinPerKg = goal === 'cut' ? 2.1 : goal === 'bulk' ? 1.8 : 2.0
  const proteinPerKg = clamp(Number(np.proteinPerKg) || defaultProteinPerKg, 1.2, 3.2)
  const fatPerKg = clamp(Number(np.fatPerKg) || 0.9, 0.6, 1.8)
  const rawDelta = np.targetDeltaKcal != null && Number.isFinite(Number(np.targetDeltaKcal))
    ? Number(np.targetDeltaKcal)
    : goal === 'cut' ? -500 : goal === 'bulk' ? 300 : 0
  // Clinical guardrail: prevent extreme starvation deficits (<-1000 kcal/day) or reckless surpluses (>+1000 kcal/day)
  const targetDeltaKcal = clamp(round0(rawDelta), -1000, 1000)

  return {
    sex,
    age,
    heightCm,
    weightKg: round1(latestWeightKg),
    bodyFatPct,
    activityMultiplier,
    goal,
    proteinPerKg,
    fatPerKg,
    targetDeltaKcal,
    deficitClamped: rawDelta < -1000,
    hideNumbers: np.hideNumbers === true,
    excludedDates: Array.isArray(np.excludedDates) ? np.excludedDates : [],
  }
}

/**
 * Estimates Adaptive TDEE over a 14–28 day rolling window using EMA-filtered body weight
 * and logged energy intake:
 *   TDEE_raw = E_in_mean - (Delta_W_EMA * 7700) / spanDays
 * Blends smoothly with Mifflin-St Jeor static TDEE based on data confidence,
 * with weekly change clamping (±150 kcal/week) and optional outlier-day exclusion
 * to resist water-retention spikes (creatine, high sodium, travel).
 */
export function estimateAdaptiveTDEE(S, {
  today = todayISO(),
  windowDays = 28,
  minDays = 10,
  alpha = DEFAULT_EMA_ALPHA,
  kcalPerKg = KCAL_PER_KG,
  maxWeeklyDriftKcal = 150,
} = {}) {
  const prof = resolveNutritionProfile(S, today)
  const excludedSet = new Set(prof.excludedDates.filter(d => ISO_RE.test(String(d))))
  const fromIso = shiftISO(today, -(Math.max(14, windowDays) - 1))
  const filteredBw = (Array.isArray(S?.bodyweight) ? S.bodyweight : []).filter(e => !excludedSet.has(e?.d))
  const emaRes = computeWeightEMA(filteredBw, {
    unit: S?.unit || 'kg',
    alpha,
    from: fromIso,
    to: today,
  })

  const currentWeightKg = emaRes.latestEmaKg || prof.weightKg
  const bmr = mifflinStJeorBMR({
    weightKg: currentWeightKg,
    heightCm: prof.heightCm,
    age: prof.age,
    sex: prof.sex,
    bodyFatPct: prof.bodyFatPct,
  })
  const staticTdee = round0(bmr * prof.activityMultiplier)

  // Collect logged nutrition days in [fromIso, today], skipping user-excluded outlier days
  const nMap = isMap(S?.nutritionDays) ? S.nutritionDays : {}
  const loggedKcal = []
  for (let step = 0; step < windowDays; step++) {
    const d = shiftISO(fromIso, step)
    if (d > today) break
    if (excludedSet.has(d)) continue
    const day = dayNutritionOf(S, d)
    const raw = nMap[d]
    const kcal = day.kcal || Number(raw?.kcal) || 0
    if (kcal >= 800 && raw?.partial !== true) {
      loggedKcal.push({ d, kcal })
    }
  }

  const series = emaRes.series
  const weighInCount = series.length
  const loggedDays = loggedKcal.length

  if (weighInCount < 4 || loggedDays < 7) {
    return {
      tdee: staticTdee,
      source: 'static',
      confidence: 0,
      bmr,
      staticTdee,
      rawAdaptiveTdee: null,
      meanIntakeKcal: loggedDays ? round0(loggedKcal.reduce((s, x) => s + x.kcal, 0) / loggedDays) : null,
      emaStartKg: series.length ? series[0].emaKg : null,
      emaEndKg: series.length ? series[series.length - 1].emaKg : null,
      deltaWeightKg: null,
      spanDays: series.length >= 2 ? daysBetweenISO(series[0].d, series[series.length - 1].d) : 0,
      loggedDays,
      weighInCount,
      dailyEnergyDelta: null,
    }
  }

  const firstPoint = series[0]
  const lastPoint = series[series.length - 1]
  const spanDays = daysBetweenISO(firstPoint.d, lastPoint.d)

  if (spanDays < minDays) {
    return {
      tdee: staticTdee,
      source: 'static',
      confidence: 0,
      bmr,
      staticTdee,
      rawAdaptiveTdee: null,
      meanIntakeKcal: round0(loggedKcal.reduce((s, x) => s + x.kcal, 0) / loggedDays),
      emaStartKg: firstPoint.emaKg,
      emaEndKg: lastPoint.emaKg,
      deltaWeightKg: round2(lastPoint.emaKg - firstPoint.emaKg),
      spanDays,
      loggedDays,
      weighInCount,
      dailyEnergyDelta: null,
    }
  }

  const meanIntakeKcal = round0(loggedKcal.reduce((s, x) => s + x.kcal, 0) / loggedDays)
  const deltaWeightKg = round2(lastPoint.emaKg - firstPoint.emaKg)
  const dailyEnergyDelta = round0((deltaWeightKg * kcalPerKg) / spanDays)
  const rawAdaptiveTdee = round0(meanIntakeKcal - dailyEnergyDelta)

  // Confidence scales from 0 -> 1 as span reaches 21 days and logged nutrition reaches 14 days
  const spanFactor = clamp(spanDays / 21, 0, 1)
  const intakeFactor = clamp(loggedDays / 14, 0, 1)
  const weighFactor = clamp(weighInCount / 8, 0, 1)
  const confidence = round2(spanFactor * intakeFactor * weighFactor)

  const minSafeTdee = Math.max(prof.sex === 'female' ? 1200 : 1400, round0(bmr * 0.85))
  const maxSafeTdee = 6000
  // Clamp adaptive shift rate to ±(maxWeeklyDriftKcal per week, bounded [250..600] kcal) around
  // staticTdee (or prior anchor if supplied) so creatine/sodium water retention never crashes TDEE.
  const weeks = Math.max(1, spanDays / 7)
  const maxShift = clamp(round0(weeks * Math.max(75, Number(maxWeeklyDriftKcal) || 150)), 250, 600)
  const anchor = Number(S?.nutritionProfile?.lastAdaptiveTdee) > 0 ? Number(S.nutritionProfile.lastAdaptiveTdee) : staticTdee
  const rateClamped = clamp(rawAdaptiveTdee, anchor - maxShift, anchor + maxShift)
  const clampedRaw = clamp(rateClamped, minSafeTdee, maxSafeTdee)
  const blended = round0(confidence * clampedRaw + (1 - confidence) * staticTdee)
  const tdee = clamp(blended, minSafeTdee, maxSafeTdee)

  return {
    tdee,
    source: confidence >= 0.75 ? 'adaptive' : confidence > 0 ? 'blended' : 'static',
    confidence,
    bmr,
    staticTdee,
    rawAdaptiveTdee: clampedRaw,
    wasClamped: clampedRaw !== rawAdaptiveTdee,
    meanIntakeKcal,
    emaStartKg: firstPoint.emaKg,
    emaEndKg: lastPoint.emaKg,
    deltaWeightKg,
    spanDays,
    loggedDays,
    weighInCount,
    dailyEnergyDelta,
  }
}

/**
 * Classifies a day's training demand ('rest' | 'light' | 'moderate' | 'high')
 * from completed workouts on isoDate or planned routines for isoDate.
 */
export function classifyDayTrainingLoad(S, iso = todayISO()) {
  const workouts = (Array.isArray(S?.workouts) ? S.workouts : []).filter(w => w?.d === iso)
  const activeToday = S?.active && S.active.d === iso ? [S.active] : []
  const completed = [...workouts, ...activeToday]

  let sets = 0
  let largeMuscleSets = 0
  let volumeKg = 0
  let muscles = {}
  let isPlanned = false

  if (completed.length > 0) {
    muscles = loadOfWorkouts(completed) || {}
    for (let i = 0; i < completed.length; i++) {
      const w = completed[i]
      volumeKg += Number(sessionVolume(w, { bodyweight: [], ...(S || {}) })) || 0
      const entries = Array.isArray(w?.entries) ? w.entries : []
      for (let j = 0; j < entries.length; j++) {
        const e = entries[j]
        const sList = Array.isArray(e?.sets) ? e.sets : []
        for (let k = 0; k < sList.length; k++) {
          const s = sList[k]
          if (s?.done && !s?.warmup && s?.phase !== 'warmup') sets++
        }
      }
    }
  } else {
    const safeS = { dayPlan: {}, week: {}, routines: [], ...(S || {}) }
    const routines = effectiveRoutines(safeS, iso) || []
    if (routines.length > 0) {
      isPlanned = true
      for (let i = 0; i < routines.length; i++) {
        const r = routines[i]
        const rLoad = loadOfRoutine(r, S?.customEx || []) || {}
        for (const [m, val] of Object.entries(rLoad)) {
          muscles[m] = round1((muscles[m] || 0) + val)
        }
        const exList = Array.isArray(r?.ex) ? r.ex : []
        for (let j = 0; j < exList.length; j++) {
          const ex = exList[j]
          const exSets = Math.max(1, Number(ex?.sets) || 3)
          sets += exSets
          const w = Number(ex?.weight) || 0
          const reps = Number(ex?.reps) || 8
          if (w > 0) volumeKg += exSets * w * reps
        }
      }
    }
  }

  for (const [slug, count] of Object.entries(muscles)) {
    if (LARGE_MUSCLES.has(slug)) largeMuscleSets += Number(count) || 0
  }
  largeMuscleSets = round1(largeMuscleSets)
  volumeKg = round0(volumeKg)

  // Check optional sport/cardio activities on iso
  const actMap = isMap(S?.activities) ? S.activities : {}
  const hasActivity = Object.values(actMap).some(a => a && a.d === iso && !a._deleted)

  let tier = 'rest'
  if (sets >= 16 || largeMuscleSets >= 10 || volumeKg >= 10000) {
    tier = 'high'
  } else if (sets >= 8 || largeMuscleSets >= 5) {
    tier = 'moderate'
  } else if (sets > 0 || hasActivity) {
    tier = 'light'
  }

  return {
    tier,
    sets,
    largeMuscleSets,
    volumeKg,
    muscles,
    isPlanned,
  }
}

const RAW_CYCLING_PCT = Object.freeze({
  high: 0.10,
  moderate: 0.03,
  light: 0,
  rest: -0.08,
})

/**
 * Computes Workout-Aware Daily Macro Targets (kcal, protein, carbs, fat) with:
 *   1. Weekly energy-neutral normalization so the 7-day rolling schedule averages 0% hidden drift.
 *   2. Sex- & BMR-aware clinical calorie safety floors and excessive weight-loss rate warnings.
 */
export function computeDailyMacroTargets(S, { date = todayISO(), tdeeResult = null, energyNeutral = true } = {}) {
  const prof = resolveNutritionProfile(S, date)
  const tdeeInfo = tdeeResult || estimateAdaptiveTDEE(S, { today: date })
  const tdee = tdeeInfo.tdee || 2200
  const bmr = tdeeInfo.bmr || mifflinStJeorBMR(prof)
  const safeFloorKcal = Math.max(prof.sex === 'female' ? 1200 : 1500, round0(bmr * 0.80))
  const rawBaseKcal = round0(tdee + prof.targetDeltaKcal)
  const baseKcal = Math.max(safeFloorKcal, rawBaseKcal)
  const floorHit = rawBaseKcal < safeFloorKcal
  const trainingLoad = classifyDayTrainingLoad(S, date)

  // Weekly Energy-Neutral Macro Cycling: normalize today's tier multiplier against the 7-day
  // training week's average raw multiplier so 4-6 training days never silently inflate weekly kcal.
  let rawPct = RAW_CYCLING_PCT[trainingLoad.tier] ?? 0
  let weeklyOffset = 0
  if (energyNeutral && ISO_RE.test(String(date))) {
    const dt = new Date(parseISO(date))
    const dow = dt.getUTCDay() // 0 Sun..6 Sat
    const monDelta = dow === 0 ? -6 : 1 - dow
    const weekStart = shiftISO(date, monDelta)
    let sumPct = 0
    for (let i = 0; i < 7; i++) {
      const iso = shiftISO(weekStart, i)
      const tier = iso === date ? trainingLoad.tier : classifyDayTrainingLoad(S, iso).tier
      sumPct += RAW_CYCLING_PCT[tier] ?? 0
    }
    weeklyOffset = sumPct / 7
  }
  const cyclingPct = energyNeutral ? round2(rawPct - weeklyOffset) : rawPct
  let fatPerKg = prof.fatPerKg
  let proteinPerKg = prof.proteinPerKg

  if (trainingLoad.tier === 'high') {
    fatPerKg = Math.max(0.65, prof.fatPerKg - 0.1)
  } else if (trainingLoad.tier === 'rest') {
    proteinPerKg = prof.proteinPerKg + 0.1
    fatPerKg = Math.min(1.2, prof.fatPerKg + 0.08)
  }

  const cyclingDeltaKcal = round0(baseKcal * cyclingPct)
  const kcal = Math.max(safeFloorKcal, baseKcal + cyclingDeltaKcal)
  const weightKg = tdeeInfo.emaEndKg || prof.weightKg

  // Flag aggressive weekly weight loss rate (> 1.25% body weight per week)
  const projectedWeeklyLossKg = prof.targetDeltaKcal < 0 ? (-prof.targetDeltaKcal * 7) / KCAL_PER_KG : 0
  const maxSafeLossKg = round2(weightKg * 0.0125)
  const aggressiveDeficit = projectedWeeklyLossKg > maxSafeLossKg || prof.deficitClamped
  const safetyWarning = floorHit
    ? ['Calorie target was raised to your safe minimum ({0} kcal).', safeFloorKcal]
    : aggressiveDeficit
      ? ['Selected deficit exceeds safe weekly loss speed (>1.25% body weight/week).']
      : null

  const protein = Math.max(60, round0(weightKg * proteinPerKg))
  const fat = Math.max(35, round0(weightKg * fatPerKg))
  const remainingKcal = kcal - protein * 4 - fat * 9
  const carbs = Math.max(50, round0(remainingKcal / 4))

  let why = ['Rest day macro profile ({0} kcal): lower carbs, steady protein for recovery.', kcal]
  if (trainingLoad.tier === 'high') {
    why = ['High-demand training day ({0} sets): +{1} kcal in carbohydrates to fuel glycogen.', trainingLoad.sets, Math.max(0, cyclingDeltaKcal)]
  } else if (trainingLoad.tier === 'moderate') {
    why = ['Moderate training day ({0} sets): +{1} kcal balanced macro target.', trainingLoad.sets, Math.max(0, cyclingDeltaKcal)]
  } else if (trainingLoad.tier === 'light') {
    why = ['Light activity day ({0} sets): baseline energy target ({1} kcal).', trainingLoad.sets, kcal]
  }

  return {
    date,
    kcal,
    protein,
    carbs,
    fat,
    baseKcal,
    safeFloorKcal,
    safetyWarning,
    hideNumbers: prof.hideNumbers,
    tdee,
    goal: prof.goal,
    trainingLoad: {
      tier: trainingLoad.tier,
      sets: trainingLoad.sets,
      largeMuscleSets: trainingLoad.largeMuscleSets,
      volumeKg: trainingLoad.volumeKg,
    },
    cyclingDeltaKcal,
    why,
  }
}
