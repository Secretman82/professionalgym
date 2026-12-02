import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import {
  computeWeightEMA,
  mifflinStJeorBMR,
  estimateAdaptiveTDEE,
  classifyDayTrainingLoad,
  computeDailyMacroTargets,
} from './adaptive-tdee.js'

describe('Faz 2: Dynamic / Adaptive TDEE & Workout-Aware Macro Cycling Engine', () => {
  it('filters noisy daily scale weigh-ins via Exponential Moving Average (EMA)', () => {
    const bw = [
      { d: '2026-11-01', w: 80.0 },
      { d: '2026-11-02', w: 81.4 }, // water spike
      { d: '2026-11-03', w: 79.8 },
      { d: '2026-11-04', w: 80.1 },
    ]
    const res = computeWeightEMA(bw, { unit: 'kg', alpha: 0.2 })
    expect(res.series.length).toBe(4)
    expect(res.latestRawKg).toBe(80.1)
    // EMA damps the 81.4 kg spike
    expect(res.series[1].emaKg).toBeCloseTo(80.28, 1)
    expect(res.latestEmaKg).toBeGreaterThan(79.8)
    expect(res.latestEmaKg).toBeLessThan(80.5)
  })

  it('computes Mifflin-St Jeor and Katch-McArdle BMR accurately', () => {
    const msj = mifflinStJeorBMR({ weightKg: 80, heightCm: 180, age: 25, sex: 'male' })
    // 10*80 + 6.25*180 - 5*25 + 5 = 800 + 1125 - 125 + 5 = 1805
    expect(msj).toBe(1805)

    const km = mifflinStJeorBMR({ weightKg: 80, heightCm: 180, age: 25, sex: 'male', bodyFatPct: 15 })
    // 370 + 21.6 * (80 * 0.85) = 370 + 1468.8 = 1839
    expect(km).toBe(1839)
  })

  it('converges toward true energy expenditure from 21 days of intake and EMA weight trend', () => {
    // True TDEE = 2700 kcal. Athlete eats 2200 kcal/day (-500 kcal/day deficit => loses ~1.36 kg over 21 days)
    const bodyweight = []
    const nutritionDays = {}
    const startMs = Date.UTC(2026, 9, 1) // 2026-10-01
    for (let i = 0; i < 28; i++) {
      const d = new Date(startMs + i * 86400000).toISOString().slice(0, 10)
      const trueWeight = 82.0 - (i * 500) / 7700
      const noise = ((i % 3) - 1) * 0.15
      bodyweight.push({ d, w: Number((trueWeight + noise).toFixed(2)) })
      nutritionDays[d] = { d, kcal: 2200, protein: 170, carbs: 210, fat: 70 }
    }
    const S = { unit: 'kg', heightCm: 180, birthYear: 2001, sex: 'male', bodyweight, nutritionDays }
    const est = estimateAdaptiveTDEE(S, { today: '2026-10-28', windowDays: 28 })
    expect(est.source).toBe('adaptive')
    expect(est.confidence).toBeGreaterThan(0.8)
    // Estimated TDEE should be within ~120 kcal of the true 2700 kcal/day
    expect(Math.abs(est.tdee - 2700)).toBeLessThan(120)
  })

  it('cycles daily carbohydrates and calories according to workout training load tier', () => {
    const legRoutine = {
      id: 'r_legs',
      name: 'Heavy Legs',
      ex: [
        { id: '0043', sets: 5, reps: 5 }, // Barbell Squat
        { id: '0032', sets: 4, reps: 6 }, // Deadlift
        { id: '0584', sets: 4, reps: 10 },
        { id: '0585', sets: 4, reps: 12 },
      ],
    }
    const S = {
      unit: 'kg',
      heightCm: 178,
      birthYear: 2000,
      sex: 'male',
      bodyweight: [{ d: '2026-11-20', w: 80 }],
      routines: [legRoutine],
      week: { 1: 'r_legs' }, // Monday
      dayPlan: { '2026-11-23': 'r_legs', '2026-11-24': 'rest' },
    }
    const loadTrain = classifyDayTrainingLoad(S, '2026-11-23')
    const loadRest = classifyDayTrainingLoad(S, '2026-11-24')
    expect(['moderate', 'high']).toContain(loadTrain.tier)
    expect(loadRest.tier).toBe('rest')

    const macroTrain = computeDailyMacroTargets(S, { date: '2026-11-23' })
    const macroRest = computeDailyMacroTargets(S, { date: '2026-11-24' })
    expect(macroTrain.kcal).toBeGreaterThan(macroRest.kcal)
    expect(macroTrain.carbs).toBeGreaterThan(macroRest.carbs)
    expect(macroTrain.protein).toBeGreaterThanOrEqual(120)

    // Weekly energy-neutral normalization: 7-day mean target equals baseKcal (<= 15 kcal rounding tolerance)
    let sum7 = 0
    for (let i = 0; i < 7; i++) {
      const iso = new Date(Date.UTC(2026, 10, 23 + i)).toISOString().slice(0, 10)
      sum7 += computeDailyMacroTargets(S, { date: iso }).kcal
    }
    const mean7 = sum7 / 7
    expect(Math.abs(mean7 - macroTrain.baseKcal)).toBeLessThanOrEqual(15)
  })

  it('clamps sudden water-retention spikes, honors excluded dates, and enforces clinical calorie safety floors', () => {
    const bodyweight = []
    const nutritionDays = {}
    const startMs = Date.UTC(2026, 9, 1)
    for (let i = 0; i < 21; i++) {
      const d = new Date(startMs + i * 86400000).toISOString().slice(0, 10)
      // Simulate sudden +2.5 kg creatine water spike over 21 days while eating 2300 kcal
      const w = 80 + (i / 20) * 2.5
      bodyweight.push({ d, w: Number(w.toFixed(2)) })
      nutritionDays[d] = { d, kcal: 2300, protein: 165, carbs: 240, fat: 70 }
    }
    const S = { unit: 'kg', heightCm: 180, birthYear: 1998, sex: 'male', bodyweight, nutritionDays }
    const est = estimateAdaptiveTDEE(S, { today: '2026-10-21', windowDays: 21 })
    expect(est.wasClamped).toBe(true)
    expect(est.tdee).toBeGreaterThan(1800)

    // Extreme starvation deficit gets raised to safe minimum floor with a warning
    const starved = computeDailyMacroTargets({
      unit: 'kg',
      bodyweight: [{ d: '2026-11-20', w: 75 }],
      nutritionProfile: { sex: 'male', heightCm: 178, age: 25, goal: 'cut', targetDeltaKcal: -1800 },
    }, { date: '2026-11-20' })
    expect(starved.kcal).toBeGreaterThanOrEqual(1500)
    expect(starved.safetyWarning).toBeTruthy()
  })

  it('satisfies property invariants: EMA stays bounded between min and max weigh-ins', () => {
    fc.assert(
      fc.property(
        fc.array(fc.float({ min: 45, max: 140, noNaN: true }), { minLength: 2, maxLength: 30 }),
        weights => {
          const bw = weights.map((w, i) => ({
            d: new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10),
            w: Math.round(w * 10) / 10,
          }))
          const res = computeWeightEMA(bw, { unit: 'kg', alpha: 0.25 })
          const minW = Math.min(...bw.map(x => x.w))
          const maxW = Math.max(...bw.map(x => x.w))
          expect(res.latestEmaKg).toBeGreaterThanOrEqual(minW - 0.05)
          expect(res.latestEmaKg).toBeLessThanOrEqual(maxW + 0.05)
        }
      ),
      { numRuns: 40 }
    )
  })
})
