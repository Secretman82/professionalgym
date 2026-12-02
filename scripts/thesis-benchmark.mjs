#!/usr/bin/env node
/**
 * openGym Thesis Evaluation & Benchmark Suite (`scripts/thesis-benchmark.mjs`)
 *
 * Runs four reproducible, deterministic experiments for the graduation thesis / GitHub portfolio:
 *   Experiment 1: 12-Week Synthetic Athlete Simulation — Adaptive TDEE Convergence vs Static BMR
 *                 across Bulk (Weeks 1-4), Cut + Metabolic Adaptation (Weeks 5-8), and Recomp (Weeks 9-12).
 *   Experiment 2: 12-Week Autoregulated (Readiness + RIR + VBT) vs Linear Progression Comparison
 *                 under stochastic sleep/energy deficits (stall prevention & volume sustainability).
 *   Experiment 3: On-Device 4-Lift (Squat, Bench Press, Deadlift, Overhead Press) Kinematics,
 *                 Bar Path Drift & VBT Accuracy across synthetic pose landmark sequences.
 *   Experiment 4: Systems Engineering Storage Benchmark — 1,000-Workout State Blob JSON vs
 *                 Embedded `node:sqlite` Relational Storage (write, point-read, and analytical queries).
 */

import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { performance } from 'node:perf_hooks'
import { DatabaseSync } from 'node:sqlite'

import { computeWeightEMA, mifflinStJeorBMR, estimateAdaptiveTDEE, computeDailyMacroTargets } from '../frontend/src/lib/adaptive-tdee.js'
import { computeReadiness } from '../frontend/src/lib/readiness.js'
import { nextPrescription } from '../frontend/src/lib/progression.js'
import { CORE_LIFTS, analyzePoseSequence, synthesizeFrameLandmarks } from '../frontend/src/lib/vbt-analyzer.js'

// Deterministic PRNG (Mulberry32) so thesis numbers are 100% reproducible
function mulberry32(seed) {
  let a = seed >>> 0
  return function () {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const round1 = n => Math.round(n * 10) / 10
const round2 = n => Math.round(n * 100) / 100

/* ============================================================================
 * EXPERIMENT 1: 12-Week Adaptive TDEE Convergence Simulation
 * ========================================================================== */
function runExperiment1() {
  const rng = mulberry32(20261125)
  const startMs = Date.UTC(2026, 8, 1) // 2026-09-01
  const bodyweight = []
  const nutritionDays = {}
  let trueWeightKg = 80.0

  const staticBmr = mifflinStJeorBMR({ weightKg: 80, heightCm: 180, age: 24, sex: 'male' })
  const staticTdee = Math.round(staticBmr * 1.55) // 2806 kcal

  const weeklyRows = []

  for (let day = 0; day < 84; day++) {
    const iso = new Date(startMs + day * 86400000).toISOString().slice(0, 10)
    const week = Math.floor(day / 7) + 1

    // Phase 1 (W1-4): Lean Bulk (True TDEE = 2850, Intake = 3200)
    // Phase 2 (W5-8): Aggressive Cut with Metabolic Adaptation (True TDEE drops to 2450, Intake = 1950)
    // Phase 3 (W9-12): Maintenance / Recomp (True TDEE = 2650, Intake = 2650)
    const trueTdee = week <= 4 ? 2850 : week <= 8 ? 2450 : 2650
    const plannedIntake = week <= 4 ? 3200 : week <= 8 ? 1950 : 2650
    const actualIntake = Math.round(plannedIntake + (rng() - 0.5) * 120)

    trueWeightKg += (actualIntake - trueTdee) / 7700
    // Daily scale water/glycogen fluctuation: +/- 0.65 kg
    const scaleNoise = (rng() - 0.5) * 1.3
    const measuredWeight = round2(trueWeightKg + scaleNoise)

    bodyweight.push({ d: iso, w: measuredWeight })
    nutritionDays[iso] = {
      d: iso,
      kcal: actualIntake,
      protein: 175,
      carbs: Math.round((actualIntake - 175 * 4 - 75 * 9) / 4),
      fat: 75,
    }

    if ((day + 1) % 7 === 0) {
      const S = {
        unit: 'kg',
        heightCm: 180,
        birthYear: 2002,
        sex: 'male',
        bodyweight: [...bodyweight],
        nutritionDays: { ...nutritionDays },
      }
      const est = estimateAdaptiveTDEE(S, { today: iso, windowDays: 21 })
      const adaptiveErr = Math.abs(est.tdee - trueTdee)
      const staticErr = Math.abs(staticTdee - trueTdee)
      weeklyRows.push({
        week,
        phase: week <= 4 ? 'Bulk' : week <= 8 ? 'Cut (Adapted)' : 'Recomp',
        trueWeightKg: round2(trueWeightKg),
        emaWeightKg: est.emaEndKg,
        trueTdee,
        staticTdee,
        adaptiveTdee: est.tdee,
        adaptiveErr,
        staticErr,
        confidence: est.confidence,
      })
    }
  }

  const postColdStart = weeklyRows.slice(2) // Weeks 3-12
  const maeAdaptive = round1(postColdStart.reduce((a, r) => a + r.adaptiveErr, 0) / postColdStart.length)
  const maeStatic = round1(postColdStart.reduce((a, r) => a + r.staticErr, 0) / postColdStart.length)

  return { weeklyRows, maeAdaptive, maeStatic }
}

/* ============================================================================
 * EXPERIMENT 2: 12-Week Autoregulated vs Linear Progression Simulation
 * ========================================================================== */
function runExperiment2() {
  const rng = mulberry32(424242)
  const startMs = Date.UTC(2026, 8, 1)
  // 24 Bench Press sessions over 12 weeks (2x/week). Athlete's true 1RM starts at 105 kg
  // and grows when stimulus is appropriate without excessive RIR-0 failure stalls.
  function simulatePolicy(policyName) {
    let true1RM = 105.0
    const cfg = { id: '0025', sets: 3, reps: 8, prog: policyName, targetRir: 2, inc: 2.5 }
    const routine = { id: 'r_bench', name: 'Upper A', prog: policyName, ex: [cfg] }
    const S = {
      unit: 'kg',
      bodyweight: [{ d: '2026-09-01', w: 80 }],
      workouts: [],
      dayForm: {},
      nutritionDays: {},
    }

    let stalls = 0
    let completedSetsTotal = 0
    let totalTonnage = 0
    let overreachEvents = 0

    for (let sIdx = 0; sIdx < 24; sIdx++) {
      const dayOffset = sIdx * 3
      const iso = new Date(startMs + dayOffset * 86400000).toISOString().slice(0, 10)
      const nowMs = startMs + dayOffset * 86400000 + 36000000

      // Periodic poor sleep / caloric deficit stressors every 5th session
      const isStressedDay = sIdx % 5 === 3
      S.dayForm[iso] = isStressedDay
        ? { sleep: 2, energy: 2, stress: 4, sore: 4 }
        : { sleep: 4, energy: 4, stress: 2, sore: 2 }
      S.nutritionDays[iso] = isStressedDay
        ? { d: iso, kcal: 1650, protein: 110, target: { kcal: 2650, protein: 165 } }
        : { d: iso, kcal: 2650, protein: 170, target: { kcal: 2650, protein: 165 } }

      const presc = sIdx === 0
        ? { sets: 3, reps: 8, weight: 80 }
        : nextPrescription(S, cfg, routine)

      const load = presc.weight || 80
      // Day readiness modulates effective daily 1RM capacity by -6% on stressed days
      const effective1RM = true1RM * (isStressedDay ? 0.94 : 1.0)
      // Max reps possible at `load` via inverse Epley: r_max = 30 * (1RM / w - 1)
      const maxRepsPossible = Math.max(0, Math.floor(30 * (effective1RM / load - 1)))

      const sets = []
      let sessionHit = true
      for (let setNum = 0; setNum < (presc.sets || 3); setNum++) {
        const fatiguePenalty = setNum >= 2 ? 1 : 0
        const cap = Math.max(0, maxRepsPossible - fatiguePenalty)
        const targetReps = presc.reps || 8
        const performedReps = Math.min(targetReps, cap)
        const rir = Math.max(0, cap - performedReps)
        if (performedReps < targetReps) sessionHit = false
        if (rir === 0 && isStressedDay) overreachEvents++
        sets.push({ w: load, r: performedReps, rir, done: true })
        completedSetsTotal++
        totalTonnage += load * performedReps
      }

      if (!sessionHit) {
        stalls++
        // Grinding into failure on a stressed day impairs supercompensation
        true1RM += 0.1
      } else {
        true1RM += 0.48
      }

      S.workouts.push({
        id: `w_${sIdx}`,
        d: iso,
        end: nowMs,
        routineId: 'r_bench',
        entries: [
          {
            id: '0025',
            target: { sets: presc.sets || 3, reps: presc.reps || 8, weight: load, targetRir: 2 },
            sets,
          },
        ],
      })
    }

    const lastLoad = S.workouts[S.workouts.length - 1].entries[0].target.weight
    return {
      policy: policyName,
      final1RM: round1(true1RM),
      finalWorkingWeight: lastLoad,
      stalls,
      overreachEvents,
      totalTonnage: Math.round(totalTonnage),
    }
  }

  return {
    linear: simulatePolicy('linear'),
    autoregulated: simulatePolicy('autoregulated'),
  }
}

/* ============================================================================
 * EXPERIMENT 3: 4-Lift On-Device Kinematics, Bar Path & VBT Verification
 * ========================================================================== */
function runExperiment3() {
  function buildSyntheticLift(liftType, repDurationsMs) {
    const frames = []
    let tCursor = 0
    for (const dur of repDurationsMs) {
      const steps = 24
      for (let i = 0; i <= steps; i++) {
        const p = i / steps
        const depth = p <= 0.5 ? p * 2 : (1 - p) * 2
        const tMs = tCursor + p * dur
        if (liftType === CORE_LIFTS.SQUAT) {
          const deg = 172 - depth * (172 - 84)
          const rad = (deg * Math.PI) / 180
          const knee = { x: 0.5, y: 0.65, visibility: 0.99 }
          const ankle = { x: 0.5, y: 0.90, visibility: 0.99 }
          const hip = { x: knee.x - Math.sin(rad) * 0.25, y: knee.y + Math.cos(rad) * 0.25, visibility: 0.99 }
          const shoulder = { x: hip.x + 0.04, y: hip.y - 0.28, visibility: 0.99 }
          frames.push({ tMs, landmarks: { shoulder, hip, knee, ankle, elbow: shoulder, wrist: shoulder } })
        } else if (liftType === CORE_LIFTS.BENCH) {
          const deg = 168 - depth * (168 - 82)
          const rad = (deg * Math.PI) / 180
          const elbow = { x: 0.5, y: 0.55, visibility: 0.99 }
          const shoulder = { x: 0.5, y: 0.75, visibility: 0.99 }
          const wrist = { x: elbow.x - Math.sin(rad) * 0.20, y: elbow.y + Math.cos(rad) * 0.20, visibility: 0.99 }
          const hip = { x: 0.75, y: 0.75, visibility: 0.99 }
          frames.push({ tMs, landmarks: { shoulder, elbow, wrist, hip, knee: hip, ankle: hip } })
        } else if (liftType === CORE_LIFTS.OHP) {
          frames.push({ tMs, landmarks: synthesizeFrameLandmarks(CORE_LIFTS.OHP, depth) })
        } else {
          const deg = 172 - depth * (172 - 102)
          const rad = (deg * Math.PI) / 180
          const hip = { x: 0.5, y: 0.55, visibility: 0.99 }
          const knee = { x: 0.5, y: 0.78, visibility: 0.99 }
          const ankle = { x: 0.5, y: 0.95, visibility: 0.99 }
          const shoulder = { x: hip.x - Math.sin(rad) * 0.26, y: hip.y + Math.cos(rad) * 0.26, visibility: 0.99 }
          frames.push({ tMs, landmarks: { shoulder, hip, knee, ankle, elbow: shoulder, wrist: knee } })
        }
      }
      tCursor += dur + 350
    }
    return analyzePoseSequence(frames, { liftType, athleteHeightCm: 175 })
  }

  const squat = buildSyntheticLift(CORE_LIFTS.SQUAT, [1800, 2000, 2300, 2700, 3100])
  const bench = buildSyntheticLift(CORE_LIFTS.BENCH, [1500, 1650, 1850, 2100])
  const deadlift = buildSyntheticLift(CORE_LIFTS.DEADLIFT, [2000, 2300, 2800])
  const ohp = buildSyntheticLift(CORE_LIFTS.OHP, [1600, 1800, 2100, 2500])

  return [squat, bench, deadlift, ohp].map(r => ({
    lift: r.liftType,
    detectedReps: r.totalReps,
    validRomReps: r.validReps,
    bestMeanVel: r.bestVelocity,
    lastMeanVel: r.lastVelocity,
    velocityLossPct: r.velocityLossPct,
    barPathDriftPct: r.barPathDriftPct,
    estimatedRir: r.estimatedRir,
    estimatedRpe: r.estimatedRpe,
  }))
}

/* ============================================================================
 * EXPERIMENT 4: 1,000-Workout JSON vs Embedded `node:sqlite` Benchmark
 * ========================================================================== */
function runExperiment4() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'opengym-thesis-bench-'))
  const jsonFile = path.join(tmpDir, 'state-bench.json')
  const sqliteFile = path.join(tmpDir, 'state-bench.sqlite')

  // Generate 1,000 synthetic workouts (~15,000 sets) + 365 nutrition days
  const workouts = []
  const nutritionDays = {}
  const baseMs = Date.UTC(2024, 0, 1)
  for (let i = 0; i < 1000; i++) {
    const d = new Date(baseMs + i * 86400000).toISOString().slice(0, 10)
    workouts.push({
      id: `w_${i}`,
      d,
      name: i % 2 === 0 ? 'Upper Body Power' : 'Lower Body Hypertrophy',
      vol: 12500 + (i % 20) * 350,
      entries: [
        {
          id: '0043',
          sets: Array.from({ length: 5 }, (_, s) => ({ w: 100 + (i % 40), r: 5, rir: 2 - (s % 2), done: true })),
        },
        {
          id: '0025',
          sets: Array.from({ length: 5 }, (_, s) => ({ w: 80 + (i % 30), r: 8, rir: 2, done: true })),
        },
        {
          id: '0032',
          sets: Array.from({ length: 5 }, () => ({ w: 140 + (i % 50), r: 5, rir: 1, done: true })),
        },
      ],
    })
    if (i < 365) {
      nutritionDays[d] = { d, kcal: 2500 + (i % 5) * 100, protein: 165, carbs: 280, fat: 75 }
    }
  }
  const stateBlob = { _rev: 1000, unit: 'kg', workouts, nutritionDays }

  // 1. JSON Full-Blob Write + Read + Analytical Query (Top e1RM for Exercise '0043' in date window)
  const tJsonWrite0 = performance.now()
  fs.writeFileSync(jsonFile, JSON.stringify(stateBlob))
  const jsonWriteMs = round2(performance.now() - tJsonWrite0)
  const jsonBytes = fs.statSync(jsonFile).size

  const tJsonQuery0 = performance.now()
  const parsed = JSON.parse(fs.readFileSync(jsonFile, 'utf8'))
  let bestSquat1RM = 0
  for (const w of parsed.workouts) {
    if (w.d >= '2025-01-01' && w.d <= '2026-06-01') {
      for (const en of w.entries) {
        if (en.id === '0043') {
          for (const s of en.sets) {
            if (s.done) bestSquat1RM = Math.max(bestSquat1RM, s.w * (1 + s.r / 30))
          }
        }
      }
    }
  }
  const jsonQueryMs = round2(performance.now() - tJsonQuery0)

  // 2. Append Single Workout (Incremental Mutation) in JSON vs SQLite
  const tJsonAppend0 = performance.now()
  const s2 = JSON.parse(fs.readFileSync(jsonFile, 'utf8'))
  s2.workouts.push({ id: 'w_1001', d: '2026-11-25', entries: [{ id: '0043', sets: [{ w: 145, r: 5, rir: 1, done: true }] }] })
  fs.writeFileSync(jsonFile, JSON.stringify(s2))
  const jsonAppendMs = round2(performance.now() - tJsonAppend0)

  // 3. Embedded node:sqlite Setup, Bulk Migration, Indexed Query & Single-Workout Insert
  const db = new DatabaseSync(sqliteFile)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA synchronous = NORMAL;
    CREATE TABLE workouts (id TEXT PRIMARY KEY, d TEXT NOT NULL, name TEXT, vol REAL);
    CREATE TABLE sets (workout_id TEXT NOT NULL, d TEXT NOT NULL, ex_id TEXT NOT NULL, set_idx INTEGER, w REAL, r INTEGER, rir REAL, done INTEGER);
    CREATE INDEX idx_sets_ex_date ON sets(ex_id, d);
  `)

  const tSqlBulk0 = performance.now()
  const insW = db.prepare('INSERT INTO workouts (id, d, name, vol) VALUES (?, ?, ?, ?)')
  const insS = db.prepare('INSERT INTO sets (workout_id, d, ex_id, set_idx, w, r, rir, done) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
  db.exec('BEGIN')
  for (const w of workouts) {
    insW.run(w.id, w.d, w.name, w.vol)
    for (const en of w.entries) {
      en.sets.forEach((s, idx) => insS.run(w.id, w.d, en.id, idx, s.w, s.r, s.rir, s.done ? 1 : 0))
    }
  }
  db.exec('COMMIT')
  const sqlBulkWriteMs = round2(performance.now() - tSqlBulk0)

  const tSqlQuery0 = performance.now()
  const qStmt = db.prepare(`
    SELECT MAX(w * (1.0 + r / 30.0)) AS max1rm
    FROM sets
    WHERE ex_id = ? AND d >= ? AND d <= ? AND done = 1
  `)
  const row = qStmt.get('0043', '2025-01-01', '2026-06-01')
  const sqlQueryMs = round2(performance.now() - tSqlQuery0)

  const tSqlAppend0 = performance.now()
  db.exec('BEGIN')
  insW.run('w_1001', '2026-11-25', 'Squat Session', 725)
  insS.run('w_1001', '2026-11-25', '0043', 0, 145, 5, 1, 1)
  db.exec('COMMIT')
  const sqlAppendMs = round2(performance.now() - tSqlAppend0)

  db.close()
  fs.rmSync(tmpDir, { recursive: true, force: true })

  return {
    datasetSize: '1,000 workouts (15,000 sets) + 365 nutrition days',
    jsonBytes,
    jsonWriteMs,
    sqlBulkWriteMs,
    jsonQueryMs,
    sqlQueryMs,
    querySpeedupX: round1(jsonQueryMs / Math.max(0.01, sqlQueryMs)),
    jsonAppendMs,
    sqlAppendMs,
    appendSpeedupX: round1(jsonAppendMs / Math.max(0.01, sqlAppendMs)),
    verified1RM: round1(row?.max1rm || bestSquat1RM),
  }
}

/* ============================================================================
 * MAIN RUNNER & REPORT GENERATOR
 * ========================================================================== */
const exp1 = runExperiment1()
const exp2 = runExperiment2()
const exp3 = runExperiment3()
const exp4 = runExperiment4()

console.log('================================================================================')
console.log(' openGym — Yaklaşım A Graduation Thesis & Systems Benchmark Report')
console.log('================================================================================\n')

console.log('1) EXPERIMENT 1: 12-Week Adaptive TDEE Convergence vs Static Mifflin-St Jeor')
console.log(`   - Post-Cold-Start Mean Absolute Error (Adaptive TDEE): ${exp1.maeAdaptive} kcal/day`)
console.log(`   - Post-Cold-Start Mean Absolute Error (Static TDEE):   ${exp1.maeStatic} kcal/day`)
console.table(exp1.weeklyRows)

console.log('\n2) EXPERIMENT 2: 12-Week Autoregulated (Readiness + RIR) vs Linear Progression')
console.table([exp2.linear, exp2.autoregulated])

console.log('\n3) EXPERIMENT 3: On-Device 4-Lift (Squat, Bench, Deadlift, OHP) Kinematics, Bar Path & VBT')
console.table(exp3)

console.log('\n4) EXPERIMENT 4: 1,000-Workout JSON Blob vs Embedded node:sqlite Storage')
console.table([exp4])
