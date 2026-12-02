import { describe, it, expect } from 'vitest'
import fc from 'fast-check'
import {
  CORE_LIFTS,
  detectCoreLift,
  computeJointAngle,
  classifyVelocityLoss,
  evaluateFrameKinematics,
  analyzePoseSequence,
} from './vbt-analyzer.js'

function makeSquatRepFrames(startMs, durationMs, minKneeDeg = 85) {
  const frames = []
  const steps = 24
  for (let i = 0; i <= steps; i++) {
    const phase = i / steps // 0 -> 0.5 eccentric, 0.5 -> 1.0 concentric
    const tMs = startMs + phase * durationMs
    const depthFactor = phase <= 0.5 ? phase * 2 : (1 - phase) * 2 // 0 at top, 1 at bottom
    const kneeAngle = 172 - depthFactor * (172 - minKneeDeg)
    // Construct hip, knee, ankle in 2D normalized coords matching desired kneeAngle
    const knee = { x: 0.5, y: 0.65, visibility: 0.98 }
    const ankle = { x: 0.5, y: 0.90, visibility: 0.98 }
    const rad = (kneeAngle * Math.PI) / 180
    const thighLen = 0.25
    const hip = {
      x: knee.x - Math.sin(rad) * thighLen,
      y: knee.y + Math.cos(rad) * thighLen,
      visibility: 0.98,
    }
    const shoulder = {
      x: hip.x + 0.05,
      y: hip.y - 0.28,
      visibility: 0.98,
    }
    frames.push({
      tMs,
      landmarks: { shoulder, hip, knee, ankle, elbow: shoulder, wrist: shoulder },
    })
  }
  return frames
}

describe('Faz 4: On-Device 3-Lift Biomechanics & Velocity-Based Training (VBT) Engine', () => {
  it('classifies Squat, Bench Press, Deadlift, and Overhead Press (OHP) by catalogue ID and multilingual names', () => {
    expect(detectCoreLift('0043', 'Barbell Full Squat')).toBe(CORE_LIFTS.SQUAT)
    expect(detectCoreLift('0025', 'Barbell Bench Press')).toBe(CORE_LIFTS.BENCH)
    expect(detectCoreLift('0032', 'Barbell Deadlift')).toBe(CORE_LIFTS.DEADLIFT)
    expect(detectCoreLift('0041', 'Barbell Overhead Press')).toBe(CORE_LIFTS.OHP)
    expect(detectCoreLift('custom_ohp', 'Ayakta Omuz Pres (OHP)')).toBe(CORE_LIFTS.OHP)
    expect(detectCoreLift('custom_1', 'Ön Çömelme (Front Squat)')).toBe(CORE_LIFTS.SQUAT)
    expect(detectCoreLift('custom_2', 'Lateral Raise')).toBeNull()
  })

  it('computes 3-point interior joint angles accurately in [0, 180] degrees', () => {
    // Right angle (90 deg)
    expect(computeJointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(90)
    // Straight line (180 deg)
    expect(computeJointAngle({ x: 0, y: 1 }, { x: 0, y: 0 }, { x: 0, y: -1 })).toBe(180)
    // 60 deg angle
    expect(computeJointAngle({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0.5, y: Math.sqrt(3) / 2 })).toBeCloseTo(60, 1)
  })

  it('evaluates lift kinematics and detects repetitions, velocity loss %, and RIR from pose sequences', () => {
    // 3 Squat reps with progressively slower concentric phases (simulating fatigue / velocity loss)
    const f1 = makeSquatRepFrames(0, 2000, 84)       // fast rep 1
    const f2 = makeSquatRepFrames(2400, 2500, 86)    // medium rep 2
    const f3 = makeSquatRepFrames(5200, 3200, 88)    // slower rep 3 (~35% concentric velocity loss)
    const sequence = [...f1, ...f2, ...f3]

    const res = analyzePoseSequence(sequence, { liftType: CORE_LIFTS.SQUAT, athleteHeightCm: 178 })
    expect(res.liftType).toBe('squat')
    expect(res.totalReps).toBe(3)
    expect(res.validReps).toBe(3)
    expect(res.reps[0].meanVelocity).toBeGreaterThan(res.reps[2].meanVelocity)
    expect(res.velocityLossPct).toBeGreaterThan(15)
    expect(res.estimatedRir).toBeLessThanOrEqual(3)
    expect(res.estimatedRpe).toBeGreaterThanOrEqual(7)
    expect(Array.isArray(res.barPath)).toBe(true)
    expect(res.barPath.length).toBeGreaterThan(10)
    expect(typeof res.barPathDriftPct).toBe('number')
  })

  it('satisfies property invariants: joint angle symmetry [0, 180] and monotonic velocity loss RIR/RPE', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        fc.double({ min: 0.05, max: 0.95, noNaN: true }),
        (ax, ay, bx, by, cx, cy) => {
          fc.pre(Math.hypot(ax - bx, ay - by) > 0.01 && Math.hypot(cx - bx, cy - by) > 0.01)
          const a = { x: ax, y: ay }, b = { x: bx, y: by }, c = { x: cx, y: cy }
          const ang1 = computeJointAngle(a, b, c)
          const ang2 = computeJointAngle(c, b, a)
          expect(ang1).not.toBeNull()
          expect(ang1).toBeGreaterThanOrEqual(0)
          expect(ang1).toBeLessThanOrEqual(180)
          expect(ang1).toBe(ang2)
        }
      ),
      { numRuns: 100 }
    )

    fc.assert(
      fc.property(
        fc.float({ min: 0, max: 100, noNaN: true }),
        fc.float({ min: 0, max: 100, noNaN: true }),
        (vl1, vl2) => {
          const lo = Math.min(vl1, vl2)
          const hi = Math.max(vl1, vl2)
          const cLo = classifyVelocityLoss(lo)
          const cHi = classifyVelocityLoss(hi)
          expect(cHi.estimatedRir).toBeLessThanOrEqual(cLo.estimatedRir)
          expect(cHi.estimatedRpe).toBeGreaterThanOrEqual(cLo.estimatedRpe)
          expect(cLo.estimatedRir).toBeGreaterThanOrEqual(0)
          expect(cLo.estimatedRir).toBeLessThanOrEqual(4)
          expect(cLo.estimatedRpe).toBeGreaterThanOrEqual(6)
          expect(cLo.estimatedRpe).toBeLessThanOrEqual(10)
        }
      ),
      { numRuns: 100 }
    )
  })

  it('enforces VBT reliability gate, 450mm plate calibration, and personalized Load-Velocity 1RM regression', async () => {
    const mod = await import('./vbt-analyzer.js')
    expect(mod.isReliableVbt({ trackingMode: 'kinematic_trajectory_model', confidence: 0.9 })).toBe(false)
    expect(mod.isReliableVbt({ trackingMode: 'canvas_optical_kinematics', confidence: 0.40 })).toBe(false)
    expect(mod.isReliableVbt({ trackingMode: 'pose_detector', confidence: 0.88 })).toBe(true)

    const pxPerM = mod.calibratePxPerMeterFromPlate(90) // 90 px for 0.45 m plate -> 200 px/m
    expect(pxPerM).toBe(200)

    // Personalized Load-Velocity profile across 3 distinct loads
    const lv = mod.estimatePersonalLoadVelocity1RM([
      { weightKg: 80, meanVelocity: 0.85 },
      { weightKg: 100, meanVelocity: 0.65 },
      { weightKg: 120, meanVelocity: 0.45 },
    ], mod.CORE_LIFTS.SQUAT)
    expect(lv).toBeTruthy()
    expect(lv.estimated1RM).toBeCloseTo(135, 0)
    expect(lv.rSquared).toBeGreaterThan(0.95)
  })
})
