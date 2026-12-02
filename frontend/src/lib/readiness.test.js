import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import { computeReadiness, sleepSubScore, recoverySubScore, nutritionSubScore } from './readiness.js'
import { nextPrescription, calibrateNextSet, POLICIES } from './progression.js'

describe('Faz 3: Holistic Readiness Score & RPE/RIR Autoregulated Progression', () => {
  it('includes autoregulated in progression POLICIES', () => {
    expect(POLICIES).toContain('autoregulated')
  })

  it('computes high readiness (prime) when sleep, recovery, and 48h nutrition are optimal', () => {
    const today = '2026-11-20'
    const S = {
      unit: 'kg',
      bodyweight: [{ d: today, w: 80 }],
      dayForm: {
        [today]: { sleep: 5, energy: 5, stress: 1, sore: 1 },
      },
      nutritionDays: {
        '2026-11-19': { d: '2026-11-19', kcal: 2600, protein: 170, carbs: 280, fat: 80, target: { kcal: 2600, protein: 160 } },
        [today]: { d: today, kcal: 2550, protein: 165, carbs: 270, fat: 78, target: { kcal: 2600, protein: 160 } },
      },
      workouts: [],
    }
    const r = computeReadiness(S, { today, now: Date.parse('2026-11-20T10:00:00Z') })
    expect(r.score).toBeGreaterThanOrEqual(80)
    expect(r.status).toBe('prime')
    expect(r.loadMultiplier).toBeGreaterThanOrEqual(1.0)
  })

  it('computes low readiness and protective load/set reduction under sleep deprivation and energy deficit', () => {
    const today = '2026-11-20'
    const S = {
      unit: 'kg',
      bodyweight: [{ d: today, w: 80 }],
      dayForm: {
        [today]: { sleep: 1, energy: 1, stress: 5, sore: 5 },
      },
      nutritionDays: {
        '2026-11-19': { d: '2026-11-19', kcal: 1100, protein: 55, carbs: 100, fat: 40, target: { kcal: 2600, protein: 160 } },
        [today]: { d: today, kcal: 1000, protein: 50, carbs: 90, fat: 35, target: { kcal: 2600, protein: 160 } },
      },
      workouts: [
        {
          id: 'w1',
          d: '2026-11-19',
          end: Date.parse('2026-11-19T18:00:00Z'),
          entries: [{ id: '0043', sets: Array.from({ length: 8 }, () => ({ w: 120, r: 8, done: true, rir: 0 })) }],
        },
      ],
    }
    const routine = { id: 'r1', name: 'Legs', ex: [{ id: '0043', sets: 4, reps: 8 }] }
    const r = computeReadiness(S, { today, now: Date.parse('2026-11-20T09:00:00Z'), routine })
    expect(r.score).toBeLessThan(45)
    expect(['low', 'moderate']).toContain(r.status)
    expect(r.loadMultiplier).toBeLessThan(1.0)
  })

  it('autoregulates next-session working weight upward on high RIR reserve and downward on RIR 0 / grinder sets', () => {
    const cfg = { id: '0025', sets: 3, reps: 8, prog: 'autoregulated', targetRir: 2, inc: 2.5 }
    const routine = { id: 'r_push', name: 'Push', prog: 'autoregulated', ex: [cfg] }

    // Case A: Athlete hit 100kg x 8 with RIR 3.5 (easier than target RIR 2) -> +1.5 step (+3.75 or +2.5/+5kg)
    const easyS = {
      unit: 'kg',
      workouts: [
        {
          id: 'w_easy',
          d: '2026-11-15',
          routineId: 'r_push',
          entries: [
            {
              id: '0025',
              target: { sets: 3, reps: 8, weight: 100 },
              sets: [
                { w: 100, r: 8, rir: 4, done: true },
                { w: 100, r: 8, rir: 3.5, done: true },
                { w: 100, r: 8, rir: 3.5, done: true },
              ],
            },
          ],
        },
      ],
    }
    const pEasy = nextPrescription(easyS, cfg, routine)
    expect(pEasy.weight).toBeGreaterThan(100)

    // Case B: Athlete ground out 100kg x 8 at RIR 0 with moderate readiness -> load scaled down
    const hardS = {
      unit: 'kg',
      dayForm: {
        [new Date().toISOString().slice(0, 10)]: { sleep: 2, energy: 2, stress: 4, sore: 3 },
      },
      workouts: [
        {
          id: 'w_hard',
          d: '2026-11-15',
          routineId: 'r_push',
          entries: [
            {
              id: '0025',
              target: { sets: 3, reps: 8, weight: 100 },
              sets: [
                { w: 100, r: 8, rir: 0, done: true },
                { w: 100, r: 8, rir: 0, done: true },
                { w: 100, r: 8, rir: 0, done: true },
              ],
            },
          ],
        },
      ],
    }
    const pHard = nextPrescription(hardS, cfg, routine)
    expect(pHard.weight).toBeLessThan(100)
  })

  it('calibrates intra-session next set load when completed set deviates from target RIR or exceeds VBT velocity loss', () => {
    const entry = {
      id: '0043',
      target: { sets: 3, reps: 5, weight: 120, targetRir: 2 },
      sets: [
        { w: 120, r: 5, rir: 0, done: true, vbt: { velocityLossPct: 38 } },
        { w: 120, r: 5, done: false },
      ],
    }
    const cal = calibrateNextSet(entry, 0, { step: 2.5, unit: 'kg', targetRir: 2 })
    expect(cal.adjusted).toBe(true)
    expect(cal.nextWeight).toBeLessThan(120)
    expect(cal.delta).toBeLessThan(0)

    // Synthetic / unreliable VBT must NOT trigger automatic weight changes in calibrateNextSet
    const synthEntry = {
      id: '0043',
      target: { sets: 3, reps: 5, weight: 120, targetRir: 2 },
      sets: [
        { w: 120, r: 5, done: true, vbt: { velocityLossPct: 45, estimatedRir: 0, trackingMode: 'kinematic_trajectory_model', confidence: 0.30, reliable: false } },
        { w: 120, r: 5, done: false },
      ],
    }
    const calSynth = calibrateNextSet(synthEntry, 0, { step: 2.5, unit: 'kg', targetRir: 2 })
    expect(calSynth.adjusted).toBe(false)
    expect(calSynth.nextWeight).toBe(120)
  })

  it('enforces joint pain load lock (>6/10) and autoregulation -12.5% under-loading floor', async () => {
    const { jointPainCheckForExercise, computeWeeklyCheckIn } = await import('./readiness.js')
    const painfulS = {
      unit: 'kg',
      jointPain: { knee: 8 },
      workouts: [
        { d: '2026-11-18', entries: [{ id: '0043', target: { sets: 3, reps: 5, weight: 100 }, sets: [{ w: 100, r: 5, rir: 2, done: true }, { w: 100, r: 5, rir: 2, done: true }, { w: 100, r: 5, rir: 2, done: true }] }] }
      ],
      bodyweight: [{ d: '2026-11-19', w: 80 }],
    }
    expect(jointPainCheckForExercise(painfulS, '0043')?.locked).toBe(true)
    const rxPain = nextPrescription(painfulS, { id: '0043', sets: 3, reps: 5, prog: 'autoregulated' }, null)
    expect(rxPain.kind).toBe('hold')
    expect(rxPain.weight).toBe(100)

    const weekly = computeWeeklyCheckIn(painfulS, { today: '2026-11-20' })
    expect(weekly.tdee).toBeGreaterThan(1500)
    expect(Array.isArray(weekly.headline)).toBe(true)
  })

  it('satisfies property invariants: readiness bounds and non-negative calibrateNextSet outputs', () => {
    const today = '2026-11-20'
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 1, max: 5 }),
        fc.integer({ min: 800, max: 4500 }),
        fc.integer({ min: 40, max: 260 }),
        (sleep, energy, stress, sore, kcal, protein) => {
          const S = {
            unit: 'kg',
            bodyweight: [{ d: today, w: 80 }],
            dayForm: { [today]: { sleep, energy, stress, sore } },
            nutritionDays: { [today]: { d: today, kcal, protein, target: { kcal: 2500, protein: 160 } } },
            workouts: [],
          }
          const r = computeReadiness(S, { today, now: Date.parse('2026-11-20T10:00:00Z') })
          expect(r.score).toBeGreaterThanOrEqual(0)
          expect(r.score).toBeLessThanOrEqual(100)
          expect(['prime', 'good', 'moderate', 'low']).toContain(r.status)
          expect(r.loadMultiplier).toBeGreaterThanOrEqual(0.9)
          expect(r.loadMultiplier).toBeLessThanOrEqual(1.025)
        }
      ),
      { numRuns: 100 }
    )

    fc.assert(
      fc.property(
        fc.integer({ min: 20, max: 250 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 1, max: 12 }),
        (w, rir, targetRir, r) => {
          const entry = {
            id: '0043',
            target: { sets: 3, reps: 8, weight: w, targetRir },
            sets: [{ w, r, rir, done: true }, { w, r: 8, done: false }],
          }
          const cal = calibrateNextSet(entry, 0, { step: 2.5, unit: 'kg', targetRir })
          expect(cal.nextWeight).toBeGreaterThanOrEqual(0)
          if (!cal.adjusted) expect(cal.delta).toBe(0)
        }
      ),
      { numRuns: 100 }
    )
  })
})
