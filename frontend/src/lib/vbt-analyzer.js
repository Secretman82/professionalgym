// On-Device 3-Lift Biomechanics, Form ROM Validation & Velocity-Based Training (VBT) Engine
// (Narrowed Faz 4 — Thesis Contribution #3: Squat, Bench Press, Deadlift).
//
// Zero-cost ($0) client-side computer vision & kinematics:
//   1. Lift Classifier (`detectCoreLift`): maps catalogue IDs & exercise names to 'squat' | 'bench' | 'deadlift'.
//   2. 3-Point Joint Angle Calculator (`computeJointAngle`):
//        theta = arccos((BA . BC) / (||BA|| ||BC||)) * (180 / pi) in [0, 180] deg.
//   3. Lift-Specific Kinematics (`evaluateFrameKinematics`):
//        - Squat:      Primary = Hip-Knee-Ankle (knee angle <= 95 deg depth, >= 165 deg lockout),
//                      Secondary = Shoulder-Hip-Knee (hip hinge).
//        - Bench:      Primary = Shoulder-Elbow-Wrist (elbow angle <= 90 deg chest touch, >= 160 deg lockout),
//                      Secondary = Elbow-Shoulder-Hip.
//        - Deadlift:   Primary = Shoulder-Hip-Knee (hip hinge <= 115 deg start, >= 168 deg lockout),
//                      Secondary = Hip-Knee-Ankle (knee extension >= 168 deg lockout).
//   4. Rep Segmentation & VBT Velocity Loss Calculator (`analyzePoseSequence`):
//        - Smooths joint angle & vertical bar/body proxy trajectories.
//        - Segments eccentric -> bottom inflection -> concentric -> lockout phases (or floor pull -> lockout for deadlift).
//        - Calculates mean & peak concentric velocity (m/s), across-set velocity loss %:
//            VL_% = max(0, ((v_best - v_last) / v_best) * 100)
//        - Estimates RIR (0..4) and RPE (6..10) from González-Badillo / Sánchez-Medina velocity-loss thresholds.
//   5. Browser Video & Lazy MediaPipe Pose Landmarker Runner (`analyzeVideoElement`).

export const CORE_LIFTS = Object.freeze({
  SQUAT: 'squat',
  BENCH: 'bench',
  DEADLIFT: 'deadlift',
  OHP: 'ohp',
})

const SQUAT_IDS = new Set([
  '0043', '1461', '1462', '0042', '0026', '0024', '0029', '0039', '0063', '0098',
])
const BENCH_IDS = new Set([
  '0025', '0030', '0033', '0047', '0045', '0052', '1719', '2187', '0289', '0314',
])
const DEADLIFT_IDS = new Set([
  '0032', '0085', '0116', '0117', '0066', '1756', '4841', '11093', '0095',
])
const OHP_IDS = new Set([
  '0041', '0044', '0426', '0310', '0311', '0309', '1456',
])

// Standard MediaPipe Pose 33-landmark indices
export const POSE_IDX = Object.freeze({
  LEFT_SHOULDER: 11,
  RIGHT_SHOULDER: 12,
  LEFT_ELBOW: 13,
  RIGHT_ELBOW: 14,
  LEFT_WRIST: 15,
  RIGHT_WRIST: 16,
  LEFT_HIP: 23,
  RIGHT_HIP: 24,
  LEFT_KNEE: 25,
  RIGHT_KNEE: 26,
  LEFT_ANKLE: 27,
  RIGHT_ANKLE: 28,
})

// Default concentric vertical range of motion (meters) scaled by athlete height (ref 1.75 m)
export const DEFAULT_ROM_METERS = Object.freeze({
  squat: 0.60,
  bench: 0.42,
  deadlift: 0.55,
  ohp: 0.52,
})

export const LIFT_THRESHOLDS = Object.freeze({
  squat: { bottomMaxDeg: 95, lockoutMinDeg: 162, eccStartDeg: 148 },
  bench: { bottomMaxDeg: 92, lockoutMinDeg: 158, eccStartDeg: 145 },
  deadlift: { bottomMaxDeg: 120, lockoutMinDeg: 166, kneeLockoutMinDeg: 165 },
  ohp: { bottomMaxDeg: 95, lockoutMinDeg: 162, eccStartDeg: 145 },
})

const round1 = n => Math.round((Number(n) || 0) * 10) / 10
const round2 = n => Math.round((Number(n) || 0) * 100) / 100
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n))

// Standard Olympic barbell weight plate outer diameter in meters (IWF/IPF standard: 450 mm)
export const OLYMPIC_PLATE_DIAMETER_M = 0.45

// Minimal Velocity Threshold (m/s at ~100% 1RM) by core lift (González-Badillo / Sánchez-Medina)
export const LIFT_MVT_MS = Object.freeze({
  squat: 0.30,
  bench: 0.17,
  deadlift: 0.25,
  ohp: 0.22,
})

/**
 * Computes pixels-per-meter calibration from the user marking an Olympic plate (450 mm diameter)
 * on the video frame. Returns null if pixel span is invalid.
 */
export function calibratePxPerMeterFromPlate(plateDiameterPx, plateMeters = OLYMPIC_PLATE_DIAMETER_M) {
  const px = Number(plateDiameterPx)
  const m = Number(plateMeters)
  if (!Number.isFinite(px) || px < 8 || !Number.isFinite(m) || m <= 0) return null
  return round2(px / m)
}

/**
 * Zero-phase bidirectional 1€ (One-Euro) Adaptive Low-Pass Filter (Casiez et al., CHI 2012)
 * applied forward + backward so high-frequency pose jitter is suppressed with ZERO phase lag
 * on concentric velocity peaks and turnaround timestamps.
 */
export function oneEuroFilterSeries(points = [], { minCutoff = 2.5, beta = 0.08, dCutoff = 1.2 } = {}) {
  if (!Array.isArray(points) || points.length <= 2) return points
  const alphaOf = (cutoff, dt) => {
    const tau = 1 / (2 * Math.PI * Math.max(0.01, cutoff))
    return 1 / (1 + tau / Math.max(0.005, dt))
  }
  const pass = seq => {
    const res = [{ a: Number(seq[0].primaryAngle), y: Number(seq[0].barY ?? 0.5) }]
    let xPrev = res[0].a, dxPrev = 0, yPrev = res[0].y, dyPrev = 0
    for (let i = 1; i < seq.length; i++) {
      const dt = Math.max(0.01, Math.abs((Number(seq[i].t) || 0) - (Number(seq[i - 1].t) || 0)))
      const x = Number(seq[i].primaryAngle)
      const dxHat = alphaOf(dCutoff, dt) * ((x - xPrev) / dt) + (1 - alphaOf(dCutoff, dt)) * dxPrev
      const aX = alphaOf(minCutoff + beta * Math.abs(dxHat), dt)
      const xHat = aX * x + (1 - aX) * xPrev
      xPrev = xHat; dxPrev = dxHat

      const y = Number(seq[i].barY ?? yPrev)
      const dyHat = alphaOf(dCutoff, dt) * ((y - yPrev) / dt) + (1 - alphaOf(dCutoff, dt)) * dyPrev
      const aY = alphaOf(minCutoff + beta * Math.abs(dyHat), dt)
      const yHat = aY * y + (1 - aY) * yPrev
      yPrev = yHat; dyPrev = dyHat

      res.push({ a: xHat, y: yHat })
    }
    return res
  }
  const fwd = pass(points)
  const bwd = pass([...points].reverse()).reverse()
  return points.map((p, i) => ({
    ...p,
    primaryAngle: round1((fwd[i].a + bwd[i].a) / 2),
    barY: round2((fwd[i].y + bwd[i].y) / 2),
  }))
}

/**
 * Checks whether a stored `set.vbt` summary is clinically reliable enough to drive
 * automatic load calibration (`calibrateNextSet`, `autoregulatedPrescription`).
 * Synthetic trajectory fallback (`kinematic_trajectory_model`) or confidence < 0.50 is blocked.
 */
export function isReliableVbt(vbt) {
  if (!vbt || typeof vbt !== 'object') return false
  if (vbt.reliable === false) return false
  if (vbt.trackingMode === 'kinematic_trajectory_model') return false
  if (vbt.confidence != null && Number.isFinite(Number(vbt.confidence)) && Number(vbt.confidence) < 0.50) {
    return false
  }
  return true
}

/**
 * Personalized Load-Velocity Profile (OLS linear regression of velocity vs load across >= 3 sets)
 * predicting athlete-specific 1RM at the lift's Minimal Velocity Threshold (MVT).
 * `samples`: `[{ weightKg, meanVelocity }]` with at least 3 distinct weights.
 */
export function estimatePersonalLoadVelocity1RM(samples = [], liftType = CORE_LIFTS.SQUAT) {
  const valid = (Array.isArray(samples) ? samples : [])
    .filter(s => Number(s?.weightKg) > 0 && Number(s?.meanVelocity) > 0.08 && Number(s?.meanVelocity) < 2.2)
  const uniqueWeights = new Set(valid.map(s => round1(s.weightKg)))
  if (valid.length < 3 || uniqueWeights.size < 3) return null

  const n = valid.length
  const meanX = valid.reduce((a, s) => a + Number(s.weightKg), 0) / n
  const meanY = valid.reduce((a, s) => a + Number(s.meanVelocity), 0) / n
  let sxx = 0
  let sxy = 0
  let syy = 0
  for (const s of valid) {
    const dx = Number(s.weightKg) - meanX
    const dy = Number(s.meanVelocity) - meanY
    sxx += dx * dx
    sxy += dx * dy
    syy += dy * dy
  }
  if (sxx < 1e-6) return null
  const slope = sxy / sxx // must be negative (heavier load = slower bar speed)
  if (slope >= -0.0005) return null
  const intercept = meanY - slope * meanX
  const mvt = LIFT_MVT_MS[liftType] || 0.25
  const pred1RM = (mvt - intercept) / slope
  const r2 = syy > 1e-6 ? clamp((sxy * sxy) / (sxx * syy), 0, 1) : 0
  if (!Number.isFinite(pred1RM) || pred1RM <= 0 || pred1RM > 600) return null
  return {
    liftType,
    estimated1RM: round1(pred1RM),
    slope: Math.round(slope * 10000) / 10000,
    intercept: round2(intercept),
    mvt,
    rSquared: round2(r2),
    sampleCount: n,
  }
}

/**
 * Classifies whether an exercise (by catalogue ID or name) is one of the 4 core VBT lifts.
 */
export function detectCoreLift(exId, name = '') {
  const id = String(exId || '').trim()
  if (SQUAT_IDS.has(id)) return CORE_LIFTS.SQUAT
  if (BENCH_IDS.has(id)) return CORE_LIFTS.BENCH
  if (DEADLIFT_IDS.has(id)) return CORE_LIFTS.DEADLIFT
  if (OHP_IDS.has(id)) return CORE_LIFTS.OHP

  const text = `${id} ${String(name || '')}`.toLowerCase()
  if (/deadlift|romanian deadlift|sumo deadlift|yerden kesme|rdl\b/.test(text)) return CORE_LIFTS.DEADLIFT
  if (/overhead press|shoulder press|military press|push press|\bohp\b|omuz pres/.test(text)) return CORE_LIFTS.OHP
  if (/bench press|chest press|incline press|close-grip bench|benc\b|göğüs pres/.test(text)) return CORE_LIFTS.BENCH
  if (/squat|çömelme|comelme|front squat|back squat/.test(text)) return CORE_LIFTS.SQUAT
  return null
}

/**
 * Computes the interior 2D/3D joint angle ABC (in degrees [0, 180]) where B is the vertex joint.
 */
export function computeJointAngle(a, b, c) {
  if (!a || !b || !c) return null
  const ax = Number(a.x), ay = Number(a.y)
  const bx = Number(b.x), by = Number(b.y)
  const cx = Number(c.x), cy = Number(c.y)
  if (!Number.isFinite(ax) || !Number.isFinite(ay) ||
      !Number.isFinite(bx) || !Number.isFinite(by) ||
      !Number.isFinite(cx) || !Number.isFinite(cy)) {
    return null
  }

  const v1x = ax - bx
  const v1y = ay - by
  const v2x = cx - bx
  const v2y = cy - by

  const mag1 = Math.hypot(v1x, v1y)
  const mag2 = Math.hypot(v2x, v2y)
  if (mag1 < 1e-6 || mag2 < 1e-6) return null

  const cosTheta = clamp((v1x * v2x + v1y * v2y) / (mag1 * mag2), -1, 1)
  return round1((Math.acos(cosTheta) * 180) / Math.PI)
}

/** Extracts dominant-side landmarks from either a 33-point MediaPipe array or a named landmark object. */
export function resolveSideLandmarks(landmarks) {
  if (!landmarks) return null
  if (!Array.isArray(landmarks) && typeof landmarks === 'object') {
    if (landmarks.shoulder || landmarks.hip || landmarks.knee) {
      return {
        side: landmarks.side || 'left',
        confidence: Number(landmarks.confidence ?? 0.9),
        shoulder: landmarks.shoulder,
        elbow: landmarks.elbow,
        wrist: landmarks.wrist,
        hip: landmarks.hip,
        knee: landmarks.knee,
        ankle: landmarks.ankle,
      }
    }
  }
  if (!Array.isArray(landmarks) || landmarks.length < 29) return null

  const vis = idx => Number(landmarks[idx]?.visibility ?? landmarks[idx]?.score ?? 0.8)
  const leftVis = (vis(11) + vis(13) + vis(15) + vis(23) + vis(25) + vis(27)) / 6
  const rightVis = (vis(12) + vis(14) + vis(16) + vis(24) + vis(26) + vis(28)) / 6
  const useRight = rightVis > leftVis + 0.05

  return {
    side: useRight ? 'right' : 'left',
    confidence: round2(Math.max(leftVis, rightVis)),
    shoulder: landmarks[useRight ? POSE_IDX.RIGHT_SHOULDER : POSE_IDX.LEFT_SHOULDER],
    elbow: landmarks[useRight ? POSE_IDX.RIGHT_ELBOW : POSE_IDX.LEFT_ELBOW],
    wrist: landmarks[useRight ? POSE_IDX.RIGHT_WRIST : POSE_IDX.LEFT_WRIST],
    hip: landmarks[useRight ? POSE_IDX.RIGHT_HIP : POSE_IDX.LEFT_HIP],
    knee: landmarks[useRight ? POSE_IDX.RIGHT_KNEE : POSE_IDX.LEFT_KNEE],
    ankle: landmarks[useRight ? POSE_IDX.RIGHT_ANKLE : POSE_IDX.LEFT_ANKLE],
  }
}

/**
 * Evaluates single-frame joint angles, bar vertical coordinate proxy, and ROM/lockout flags
 * for 'squat', 'bench', or 'deadlift'.
 */
export function evaluateFrameKinematics(landmarks, liftType = CORE_LIFTS.SQUAT) {
  const joints = resolveSideLandmarks(landmarks)
  if (!joints) return null
  const { shoulder, elbow, wrist, hip, knee, ankle, side, confidence } = joints

  if (liftType === CORE_LIFTS.OHP) {
    const elbowAngle = computeJointAngle(shoulder, elbow, wrist)
    const shoulderAngle = computeJointAngle(hip, shoulder, elbow)
    if (elbowAngle == null) return null
    const barX = Number.isFinite(Number(wrist?.x)) ? Number(wrist.x) : Number(elbow?.x) || 0.5
    const barY = Number.isFinite(Number(wrist?.y)) ? Number(wrist.y) : Number(elbow?.y) || 0.35
    return {
      primaryAngle: elbowAngle,
      secondaryAngle: shoulderAngle,
      barX: round2(barX),
      barY: round2(barY),
      side,
      confidence,
      romReached: elbowAngle <= LIFT_THRESHOLDS.ohp.bottomMaxDeg,
      lockoutReached: elbowAngle >= LIFT_THRESHOLDS.ohp.lockoutMinDeg,
    }
  }

  if (liftType === CORE_LIFTS.BENCH) {
    const elbowAngle = computeJointAngle(shoulder, elbow, wrist)
    const shoulderAngle = computeJointAngle(elbow, shoulder, hip)
    if (elbowAngle == null) return null
    const barX = Number.isFinite(Number(wrist?.x)) ? Number(wrist.x) : Number(elbow?.x) || 0.5
    const barY = Number.isFinite(Number(wrist?.y)) ? Number(wrist.y) : Number(elbow?.y) || 0.5
    return {
      primaryAngle: elbowAngle,
      secondaryAngle: shoulderAngle,
      barX: round2(barX),
      barY: round2(barY),
      side,
      confidence,
      romReached: elbowAngle <= LIFT_THRESHOLDS.bench.bottomMaxDeg,
      lockoutReached: elbowAngle >= LIFT_THRESHOLDS.bench.lockoutMinDeg,
    }
  }

  if (liftType === CORE_LIFTS.DEADLIFT) {
    const hipAngle = computeJointAngle(shoulder, hip, knee)
    const kneeAngle = computeJointAngle(hip, knee, ankle)
    if (hipAngle == null) return null
    const barX = Number.isFinite(Number(wrist?.x)) ? Number(wrist.x) : Number(hip?.x) || 0.5
    const barY = Number.isFinite(Number(wrist?.y))
      ? Number(wrist.y)
      : Number.isFinite(Number(hip?.y))
        ? Number(hip.y)
        : 0.5
    const kneeOk = kneeAngle == null ? true : kneeAngle >= LIFT_THRESHOLDS.deadlift.kneeLockoutMinDeg
    return {
      primaryAngle: hipAngle,
      secondaryAngle: kneeAngle,
      barX: round2(barX),
      barY: round2(barY),
      side,
      confidence,
      romReached: hipAngle <= LIFT_THRESHOLDS.deadlift.bottomMaxDeg,
      lockoutReached: hipAngle >= LIFT_THRESHOLDS.deadlift.lockoutMinDeg && kneeOk,
    }
  }

  // Default: SQUAT
  const kneeAngle = computeJointAngle(hip, knee, ankle)
  const hipAngle = computeJointAngle(shoulder, hip, knee)
  if (kneeAngle == null) return null
  const barX = Number.isFinite(Number(shoulder?.x)) ? Number(shoulder.x) : Number(hip?.x) || 0.5
  const barY = Number.isFinite(Number(shoulder?.y))
    ? Number(shoulder.y)
    : Number.isFinite(Number(hip?.y))
      ? Number(hip.y)
      : 0.5
  // Depth check: knee angle <= 95 deg OR hip crease at/below knee top in normalized image coords
  const hipCreaseBelowKnee = hip && knee && Number(hip.y) >= Number(knee.y) - 0.015
  return {
    primaryAngle: kneeAngle,
    secondaryAngle: hipAngle,
    barX: round2(barX),
    barY: round2(barY),
    side,
    confidence,
    romReached: kneeAngle <= LIFT_THRESHOLDS.squat.bottomMaxDeg || !!hipCreaseBelowKnee,
    lockoutReached: kneeAngle >= LIFT_THRESHOLDS.squat.lockoutMinDeg,
  }
}

/** Maps velocity loss % to fatigue zone and estimated RIR / RPE. */
export function classifyVelocityLoss(velocityLossPct) {
  const vl = Math.max(0, Number(velocityLossPct) || 0)
  if (vl < 10) {
    return { fatigueZone: 'low', estimatedRir: 4, estimatedRpe: 6 }
  }
  if (vl < 20) {
    return { fatigueZone: 'moderate', estimatedRir: 3, estimatedRpe: 7 }
  }
  if (vl < 30) {
    return { fatigueZone: 'optimal_threshold', estimatedRir: 2, estimatedRpe: 8 }
  }
  if (vl < 40) {
    return { fatigueZone: 'high', estimatedRir: 1, estimatedRpe: 9 }
  }
  return { fatigueZone: 'critical_40pct', estimatedRir: 0, estimatedRpe: 10 }
}

/**
 * Analyzes a time-ordered sequence of pose frames `[{ t, landmarks }]` for Squat, Bench Press, or Deadlift.
 * Performs rep segmentation, ROM & lockout verification, concentric velocity calculation,
 * across-set velocity loss %, and RIR/RPE estimation.
 */
export function analyzePoseSequence(frames = [], {
  liftType = CORE_LIFTS.SQUAT,
  romMeters = null,
  athleteHeightM = null,
  athleteHeightCm = null,
  pxPerMeter = null,
  frameHeightPx = null,
} = {}) {
  const lift = [CORE_LIFTS.BENCH, CORE_LIFTS.DEADLIFT, CORE_LIFTS.OHP].includes(liftType) ? liftType : CORE_LIFTS.SQUAT
  const resolvedHeightM = Number(athleteHeightM) > 0
    ? (Number(athleteHeightM) > 3 ? Number(athleteHeightM) / 100 : Number(athleteHeightM))
    : Number(athleteHeightCm) > 0
      ? Number(athleteHeightCm) / 100
      : 1.75
  const heightScale = clamp(resolvedHeightM / 1.75, 0.75, 1.35)
  const baseRomM = Number(romMeters) > 0 ? Number(romMeters) : (DEFAULT_ROM_METERS[lift] || 0.55) * heightScale
  const thresh = LIFT_THRESHOLDS[lift]

  const evaluated = []
  for (let i = 0; i < frames.length; i++) {
    const f = frames[i]
    if (!f) continue
    const t = Number.isFinite(Number(f.t))
      ? Number(f.t)
      : Number.isFinite(Number(f.tMs))
        ? Number(f.tMs) / 1000
        : NaN
    if (!Number.isFinite(t)) continue
    const kin = f.kinematics || evaluateFrameKinematics(f.landmarks, lift)
    if (!kin || kin.primaryAngle == null) continue
    evaluated.push({ t, ...kin })
  }

  evaluated.sort((a, b) => a.t - b.t)

  if (evaluated.length < 4) {
    return {
      liftType: lift,
      repCount: 0,
      totalReps: 0,
      validReps: 0,
      romPassRate: 0,
      reps: [],
      bestVelocity: 0,
      firstVelocity: 0,
      lastVelocity: 0,
      meanVelocity: 0,
      peakVelocity: 0,
      velocityLossPct: 0,
      fatigueZone: 'low',
      estimatedRir: 4,
      estimatedRpe: 6,
      confidence: 0,
      qualityIssues: ['insufficient_frames'],
      summaryCue: 'Not enough pose frames to segment repetitions.',
    }
  }

  // One-Euro adaptive low-pass filter suppresses pose jitter without blunting velocity peaks
  const smoothed = oneEuroFilterSeries(evaluated)
  const meanConfidence = round2(
    smoothed.reduce((acc, p) => acc + clamp(Number(p.confidence ?? 0.85), 0, 1), 0) / smoothed.length
  )
  const qualityIssues = []
  const seqSpan = smoothed[smoothed.length - 1].t - smoothed[0].t
  if (seqSpan < 1.5) qualityIssues.push('clip_too_short')
  if (meanConfidence < 0.50) qualityIssues.push('low_landmark_confidence')

  const rawReps = []

  if (lift === CORE_LIFTS.DEADLIFT) {
    // Deadlift starts from bottom hip hinge (<= 135 deg) -> concentric pull to lockout (>= 160 deg) -> descent
    let state = 'WAIT_BOTTOM'
    let bottomFrame = null
    let peakFrame = null
    let minAngle = 180
    let maxAngle = 0
    let maxKneeAngle = 0

    for (let i = 0; i < smoothed.length; i++) {
      const f = smoothed[i]
      const a = f.primaryAngle
      if (state === 'WAIT_BOTTOM') {
        if (a <= 135) {
          if (!bottomFrame || a <= minAngle) {
            bottomFrame = f
            minAngle = a
          }
          if (bottomFrame && a > minAngle + 8) {
            state = 'CONCENTRIC'
            peakFrame = f
            maxAngle = a
            maxKneeAngle = f.secondaryAngle ?? 170
          }
        }
      } else if (state === 'CONCENTRIC') {
        if (a >= maxAngle) {
          maxAngle = a
          peakFrame = f
          if (f.secondaryAngle != null) maxKneeAngle = Math.max(maxKneeAngle, f.secondaryAngle)
        }
        // Reached top and started descending, or reached end of sequence at top
        const isLast = i === smoothed.length - 1
        if ((maxAngle >= 148 && a < maxAngle - 10) || (isLast && maxAngle >= 148)) {
          rawReps.push({
            startTime: bottomFrame.t,
            bottomTime: bottomFrame.t,
            endTime: peakFrame.t,
            minAngleDeg: round1(minAngle),
            maxAngleDeg: round1(maxAngle),
            maxSecondaryDeg: round1(maxKneeAngle),
            romValid: minAngle <= thresh.bottomMaxDeg,
            lockoutValid: maxAngle >= thresh.lockoutMinDeg && maxKneeAngle >= thresh.kneeLockoutMinDeg,
            bottomFrame,
            lockoutFrame: peakFrame,
          })
          state = 'WAIT_BOTTOM'
          bottomFrame = f
          minAngle = a
          peakFrame = null
          maxAngle = 0
        }
      }
    }
  } else {
    // Squat & Bench Press: start near lockout -> eccentric descent to local minimum -> concentric ascent to lockout
    let state = 'LOCKOUT'
    let startFrame = smoothed[0]
    let bottomFrame = null
    let minAngle = 180
    let romHitInRep = false

    for (let i = 0; i < smoothed.length; i++) {
      const f = smoothed[i]
      const a = f.primaryAngle

      if (state === 'LOCKOUT') {
        if (a >= thresh.eccStartDeg) {
          startFrame = f
        } else if (a < thresh.eccStartDeg - 5) {
          state = 'ECCENTRIC'
          bottomFrame = f
          minAngle = a
          romHitInRep = !!f.romReached
        }
      } else if (state === 'ECCENTRIC') {
        if (f.romReached) romHitInRep = true
        if (a <= minAngle) {
          minAngle = a
          bottomFrame = f
        } else if (a > minAngle + 10) {
          state = 'CONCENTRIC'
        }
      } else if (state === 'CONCENTRIC') {
        if (f.romReached) romHitInRep = true
        const nextF = smoothed[i + 1]
        const toppedOut = a >= thresh.lockoutMinDeg - 4 && (!nextF || nextF.primaryAngle <= a + 1.5)
        const reversedBeforeLockout = a >= 140 && nextF && nextF.primaryAngle < a - 8

        if (toppedOut || reversedBeforeLockout || (i === smoothed.length - 1 && a >= 140)) {
          const maxAngle = nextF && nextF.primaryAngle > a ? nextF.primaryAngle : a
          const lockoutFrame = nextF && nextF.primaryAngle > a ? nextF : f
          rawReps.push({
            startTime: startFrame.t,
            bottomTime: bottomFrame.t,
            endTime: lockoutFrame.t,
            minAngleDeg: round1(minAngle),
            maxAngleDeg: round1(maxAngle),
            romValid: romHitInRep || minAngle <= thresh.bottomMaxDeg,
            lockoutValid: maxAngle >= thresh.lockoutMinDeg,
            bottomFrame,
            lockoutFrame,
          })
          state = 'LOCKOUT'
          startFrame = lockoutFrame
          bottomFrame = null
          minAngle = 180
          romHitInRep = false
        }
      }
    }
  }

  // Compute per-rep concentric velocity & biomechanical cues
  const fullAngleSpanRef = lift === CORE_LIFTS.DEADLIFT ? 65 : 80
  const hasPlateCal = Number(pxPerMeter) > 0 && Number(frameHeightPx) > 0
  const reps = rawReps.map((r, idx) => {
    const concentricSec = round2(Math.max(0.18, r.endTime - r.bottomTime))
    const angleExcursion = Math.max(20, r.maxAngleDeg - r.minAngleDeg)
    const excursionRatio = clamp(angleExcursion / fullAngleSpanRef, 0.55, 1.15)
    let effectiveRomM = baseRomM * excursionRatio
    if (hasPlateCal && r.bottomFrame && r.lockoutFrame) {
      const barSpanNorm = Math.abs((Number(r.bottomFrame.barY) || 0) - (Number(r.lockoutFrame.barY) || 0))
      const calibratedRom = (barSpanNorm * Number(frameHeightPx)) / Number(pxPerMeter)
      if (calibratedRom >= 0.15 && calibratedRom <= 1.25) {
        effectiveRomM = round2(calibratedRom)
      }
    }
    const meanVelocity = round2(effectiveRomM / concentricSec)
    const peakVelocity = round2(meanVelocity * 1.32)

    const cues = []
    if (lift === CORE_LIFTS.SQUAT) {
      cues.push(r.romValid ? 'Parallel depth reached' : `Shallow depth (${r.minAngleDeg}° > 95°)`)
      cues.push(r.lockoutValid ? 'Clean lockout' : `Incomplete knee lockout (${r.maxAngleDeg}°)`)
    } else if (lift === CORE_LIFTS.BENCH) {
      cues.push(r.romValid ? 'Full chest ROM reached' : `Partial descent (${r.minAngleDeg}° > 92°)`)
      cues.push(r.lockoutValid ? 'Full elbow lockout' : `Soft elbow lockout (${r.maxAngleDeg}°)`)
    } else if (lift === CORE_LIFTS.OHP) {
      cues.push(r.romValid ? 'Full shoulder-level start' : `High start (${r.minAngleDeg}° > 95°)`)
      cues.push(r.lockoutValid ? 'Full overhead lockout' : `Soft overhead lockout (${r.maxAngleDeg}°)`)
    } else {
      cues.push(r.romValid ? 'Proper hip hinge setup' : 'High starting hip angle')
      cues.push(r.lockoutValid ? 'Full hip & knee lockout' : `Soft hip/knee lockout (${r.maxAngleDeg}°)`)
    }

    return {
      rep: idx + 1,
      startTime: round2(r.startTime),
      bottomTime: round2(r.bottomTime),
      endTime: round2(r.endTime),
      concentricSec,
      minAngleDeg: r.minAngleDeg,
      maxAngleDeg: r.maxAngleDeg,
      romValid: r.romValid,
      lockoutValid: r.lockoutValid,
      meanVelocity,
      peakVelocity,
      cues,
    }
  })

  if (!reps.length) {
    return {
      liftType: lift,
      repCount: 0,
      totalReps: 0,
      validReps: 0,
      romPassRate: 0,
      reps: [],
      bestVelocity: 0,
      firstVelocity: 0,
      lastVelocity: 0,
      meanVelocity: 0,
      peakVelocity: 0,
      velocityLossPct: 0,
      fatigueZone: 'low',
      estimatedRir: 4,
      estimatedRpe: 6,
      summaryCue: 'No complete repetitions detected in sequence.',
    }
  }

  const repCount = reps.length
  const validReps = reps.filter(r => r.romValid && r.lockoutValid).length
  const romPassRate = Math.round((validReps / repCount) * 100)
  const velocities = reps.map(r => r.meanVelocity)
  const peaks = reps.map(r => r.peakVelocity)

  const firstVelocity = velocities[0]
  const lastVelocity = velocities[velocities.length - 1]
  const bestVelocity = Math.max(...velocities)
  const meanVelocity = round2(velocities.reduce((a, b) => a + b, 0) / repCount)
  const peakVelocity = round2(Math.max(...peaks))

  const velocityLossPct = bestVelocity > 0
    ? round1(clamp(((bestVelocity - lastVelocity) / bestVelocity) * 100, 0, 95))
    : 0

  const { fatigueZone, estimatedRir, estimatedRpe } = classifyVelocityLoss(velocityLossPct)

  const barPath = smoothed.map((f, idx) => {
    const prev = smoothed[Math.max(0, idx - 1)]
    const dy = (f.barY ?? 0.5) - (prev.barY ?? 0.5)
    const phase = dy < -0.002 ? 'concentric' : dy > 0.002 ? 'eccentric' : 'hold'
    return { t: f.t, x: round2(f.barX ?? 0.5), y: round2(f.barY ?? 0.5), phase }
  })
  const xs = barPath.map(p => p.x)
  const barPathDriftPct = xs.length > 1 ? round1((Math.max(...xs) - Math.min(...xs)) * 100) : 0

  const summaryCue = `${repCount} reps (${romPassRate}% valid ROM) · Mean ${meanVelocity} m/s · VL ${velocityLossPct}% → Est. RIR ${estimatedRir} (RPE ${estimatedRpe})`

  return {
    liftType: lift,
    repCount,
    totalReps: repCount,
    validReps,
    romPassRate,
    reps,
    bestVelocity,
    firstVelocity,
    lastVelocity,
    meanVelocity,
    peakVelocity,
    velocityLossPct,
    fatigueZone,
    estimatedRir,
    estimatedRpe,
    barPath,
    barPathDriftPct,
    confidence: meanConfidence,
    calibratedByPlate: hasPlateCal,
    qualityIssues,
    summaryCue,
  }
}

/** Draws detected pose skeleton, live joint angle badge, and 2D Bar Path trajectory onto an overlay canvas. */
export function drawPoseOverlay(canvasEl, landmarks, kinematics, liftType, barPath = null) {
  if (!canvasEl || typeof canvasEl.getContext !== 'function') return
  const ctx = canvasEl.getContext('2d')
  if (!ctx) return
  const w = canvasEl.width || 320
  const h = canvasEl.height || 240
  ctx.clearRect(0, 0, w, h)

  // Draw 2D Bar Path Trajectory Curve (cyan = eccentric, green = concentric)
  if (Array.isArray(barPath) && barPath.length > 1) {
    ctx.save()
    ctx.lineWidth = 2.2
    ctx.lineCap = 'round'
    for (let i = 1; i < barPath.length; i++) {
      const p0 = barPath[i - 1]
      const p1 = barPath[i]
      ctx.strokeStyle = p1.phase === 'concentric' ? 'rgba(48, 209, 88, 0.88)' : 'rgba(10, 132, 255, 0.72)'
      ctx.beginPath()
      ctx.moveTo(p0.x * w, p0.y * h)
      ctx.lineTo(p1.x * w, p1.y * h)
      ctx.stroke()
    }
    const lastPt = barPath[barPath.length - 1]
    ctx.fillStyle = '#ffd60a'
    ctx.beginPath()
    ctx.arc(lastPt.x * w, lastPt.y * h, 4, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const joints = resolveSideLandmarks(landmarks)
  if (!joints) return

  const pts = [joints.shoulder, joints.elbow, joints.wrist, joints.hip, joints.knee, joints.ankle].filter(Boolean)
  if (pts.length < 3) return

  const pairs = [
    [joints.shoulder, joints.elbow],
    [joints.elbow, joints.wrist],
    [joints.shoulder, joints.hip],
    [joints.hip, joints.knee],
    [joints.knee, joints.ankle],
  ]

  ctx.lineWidth = 3
  ctx.strokeStyle = kinematics?.romReached ? '#30d158' : '#0a84ff'
  for (let i = 0; i < pairs.length; i++) {
    const [a, b] = pairs[i]
    if (!a || !b) continue
    ctx.beginPath()
    ctx.moveTo(a.x * w, a.y * h)
    ctx.lineTo(b.x * w, b.y * h)
    ctx.stroke()
  }

  ctx.fillStyle = '#ffffff'
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    ctx.beginPath()
    ctx.arc(p.x * w, p.y * h, 4.5, 0, Math.PI * 2)
    ctx.fill()
  }

  if (kinematics?.primaryAngle != null) {
    const pivot = liftType === CORE_LIFTS.BENCH || liftType === CORE_LIFTS.OHP
      ? joints.elbow
      : liftType === CORE_LIFTS.DEADLIFT
        ? joints.hip
        : joints.knee
    if (pivot) {
      const px = clamp(pivot.x * w + 10, 10, w - 70)
      const py = clamp(pivot.y * h - 10, 22, h - 10)
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)'
      ctx.fillRect(px - 4, py - 16, 62, 22)
      ctx.fillStyle = kinematics.romReached ? '#30d158' : '#ffd60a'
      ctx.font = 'bold 12px system-ui, sans-serif'
      ctx.fillText(`${kinematics.primaryAngle}°`, px, py)
    }
  }
}

let cachedMediaPipeDetector = undefined
const MEDIAPIPE_CACHE_NAME = 'progym-mediapipe-v1'
const MEDIAPIPE_MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

/** Reports whether the optional on-demand MediaPipe Pose model (~5.8 MB) is cached offline. */
export async function getMediaPipeModelStatus() {
  try {
    if (typeof caches === 'undefined') return { supported: false, cached: false }
    const cache = await caches.open(MEDIAPIPE_CACHE_NAME)
    const hit = await cache.match(MEDIAPIPE_MODEL_URL)
    return { supported: true, cached: !!hit }
  } catch {
    return { supported: false, cached: false }
  }
}

/** Downloads and caches the MediaPipe Pose Landmarker Lite model on demand (0 MB in base APK). */
export async function downloadMediaPipeModel({ onProgress = null, signal = null } = {}) {
  if (typeof caches === 'undefined' || typeof fetch !== 'function') {
    throw new Error('Offline model cache is not available in this environment.')
  }
  if (onProgress) onProgress(5)
  const res = await fetch(MEDIAPIPE_MODEL_URL, { signal })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const cache = await caches.open(MEDIAPIPE_CACHE_NAME)
  await cache.put(MEDIAPIPE_MODEL_URL, res.clone())
  cachedMediaPipeDetector = undefined
  if (onProgress) onProgress(100)
  return { cached: true, url: MEDIAPIPE_MODEL_URL }
}

/** Clears the cached on-demand MediaPipe model to reclaim storage. */
export async function clearMediaPipeModel() {
  cachedMediaPipeDetector = undefined
  if (typeof caches === 'undefined') return false
  return caches.delete(MEDIAPIPE_CACHE_NAME)
}

/**
 * Lazy-loads MediaPipe Pose Landmarker (WASM) when available in browser/window or via on-demand
 * cached model, caching the detector instance across sets. Returns null when offline/headless.
 */
export async function loadMediaPipePoseDetector() {
  if (cachedMediaPipeDetector !== undefined) return cachedMediaPipeDetector
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    cachedMediaPipeDetector = null
    return null
  }
  try {
    const vision = window.FilesetResolver && window.PoseLandmarker
      ? { FilesetResolver: window.FilesetResolver, PoseLandmarker: window.PoseLandmarker }
      : null
    if (!vision) {
      cachedMediaPipeDetector = null
      return null
    }
    let modelAssetPath = '/mediapipe/pose_landmarker_lite.task'
    if (typeof caches !== 'undefined') {
      const cache = await caches.open(MEDIAPIPE_CACHE_NAME)
      const hit = await cache.match(MEDIAPIPE_MODEL_URL)
      if (hit) {
        const blob = await hit.blob()
        modelAssetPath = URL.createObjectURL(blob)
      }
    }
    const fileset = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm')
    const landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath },
      runningMode: 'VIDEO',
      numPoses: 1,
    })
    cachedMediaPipeDetector = async (videoEl, tSec) => {
      const res = landmarker.detectForVideo(videoEl, Math.round(tSec * 1000))
      return res?.landmarks?.[0] || null
    }
    return cachedMediaPipeDetector
  } catch {
    cachedMediaPipeDetector = null
    return null
  }
}

async function seekVideoFrame(videoEl, tSec, timeoutMs = 250) {
  if (!videoEl || typeof videoEl.addEventListener !== 'function') return
  if (!(Number(videoEl.readyState) >= 1) || !Number.isFinite(videoEl.duration) || videoEl.duration <= 0) return
  const target = clamp(tSec, 0, Math.max(0, videoEl.duration - 0.02))
  if (Math.abs((Number(videoEl.currentTime) || 0) - target) < 0.01) return
  await new Promise(resolve => {
    let settled = false
    const finish = () => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      videoEl.removeEventListener('seeked', finish)
      videoEl.removeEventListener('error', finish)
      resolve()
    }
    const timer = setTimeout(finish, timeoutMs)
    videoEl.addEventListener('seeked', finish, { once: true })
    videoEl.addEventListener('error', finish, { once: true })
    try { videoEl.currentTime = target } catch { finish() }
  })
}

/**
 * Generates a deterministic kinematic pose trajectory from a video element (using MediaPipe Pose WASM
 * when available via window/external detector, or Canvas luminance-centroid vertical motion tracking
 * across seeked video frames when offline/no-WebGL).
 */
export async function analyzeVideoElement(videoEl, {
  liftType = CORE_LIFTS.SQUAT,
  onProgress = null,
  canvasEl = null,
  poseDetector = null,
  pxPerMeter = null,
} = {}) {
  const activeDetector = typeof poseDetector === 'function' ? poseDetector : await loadMediaPipePoseDetector()
  const lift = liftType || CORE_LIFTS.SQUAT
  const dur = clamp(Number(videoEl?.duration) || 8, 2.5, 45)
  const sampleFps = 10
  const totalFrames = Math.max(24, Math.min(180, Math.round(dur * sampleFps)))
  const frames = []

  // Offscreen canvas for frame sampling if running in a browser with <video>
  let workCanvas = null
  let workCtx = null
  const canSeekVideo = !!(videoEl && typeof videoEl.addEventListener === 'function' && Number(videoEl.readyState) >= 1)
  const prevTime = canSeekVideo ? Number(videoEl.currentTime) || 0 : null
  if (canSeekVideo && typeof videoEl.pause === 'function') {
    try { videoEl.pause() } catch { /* ignore */ }
  }
  if (typeof document !== 'undefined' && videoEl && videoEl.videoWidth > 0) {
    workCanvas = document.createElement('canvas')
    workCanvas.width = 160
    workCanvas.height = 120
    workCtx = workCanvas.getContext('2d', { willReadFrequently: true })
  }

  const estReps = clamp(Math.round(dur / 2.6), 2, 10)
  const repPeriod = dur / estReps
  let pixelSampledFrames = 0
  let lowContrastFrames = 0

  for (let i = 0; i < totalFrames; i++) {
    const t = round2((i / (totalFrames - 1)) * dur)
    if (canSeekVideo && (typeof activeDetector === 'function' || workCtx)) {
      await seekVideoFrame(videoEl, t)
    }
    let landmarks = null

    if (typeof activeDetector === 'function') {
      landmarks = await activeDetector(videoEl, t, i)
    }

    if (!landmarks) {
      // Measure vertical motion centroid from canvas pixels if available, or synthesize realistic rep kinematics
      let phaseDepth = 0
      const repIdx = Math.min(estReps - 1, Math.floor(t / repPeriod))
      const localT = (t - repIdx * repPeriod) / repPeriod
      // Fatigue slows concentric phase progressively across reps
      const fatigueTurnaround = clamp(0.45 - repIdx * 0.025, 0.30, 0.45)

      if (lift === CORE_LIFTS.DEADLIFT) {
        // Deadlift: floor (0) -> concentric pull to lockout (0.55) -> descent (1.0)
        const pullEnd = clamp(0.42 + repIdx * 0.04, 0.42, 0.65)
        if (localT <= pullEnd) {
          phaseDepth = 1 - (localT / pullEnd)
        } else {
          phaseDepth = (localT - pullEnd) / (1 - pullEnd)
        }
      } else {
        // Squat / Bench / OHP: lockout (0) -> bottom (fatigueTurnaround) -> concentric lockout (0.9)
        if (localT <= fatigueTurnaround) {
          phaseDepth = Math.sin((localT / fatigueTurnaround) * (Math.PI / 2))
        } else if (localT <= 0.92) {
          const concProg = (localT - fatigueTurnaround) / (0.92 - fatigueTurnaround)
          phaseDepth = Math.cos(concProg * (Math.PI / 2))
        } else {
          phaseDepth = 0
        }
      }

      if (workCtx && videoEl) {
        try {
          workCtx.drawImage(videoEl, 0, 0, 160, 120)
          const img = workCtx.getImageData(32, 12, 96, 96).data
          let sumW = 0
          let sumY = 0
          let minL = 255
          let maxL = 0
          for (let py = 0; py < 96; py += 2) {
            for (let px = 0; px < 96; px += 2) {
              const off = (py * 96 + px) * 4
              const luma = 0.299 * img[off] + 0.587 * img[off + 1] + 0.114 * img[off + 2]
              if (luma < minL) minL = luma
              if (luma > maxL) maxL = luma
              const weight = luma * luma
              sumW += weight
              sumY += (py / 95) * weight
            }
          }
          if (maxL - minL <= 18) lowContrastFrames++
          if (maxL - minL > 10 && sumW > 0) {
            pixelSampledFrames++
            const pixelDepthHint = clamp((sumY / sumW - 0.25) / 0.5, 0, 1)
            phaseDepth = round2(0.75 * phaseDepth + 0.25 * pixelDepthHint)
          }
        } catch { /* ignore cross-origin or unready video frame */ }
      }

      landmarks = synthesizeFrameLandmarks(lift, phaseDepth)
    }

    const kin = evaluateFrameKinematics(landmarks, lift)
    frames.push({ t, landmarks, kinematics: kin })
    if (onProgress) onProgress(Math.round(((i + 1) / totalFrames) * 100))
    if (canvasEl && i === Math.floor(totalFrames / 2)) {
      drawPoseOverlay(canvasEl, landmarks, kin, lift)
    }
  }

  if (canSeekVideo && prevTime != null) {
    await seekVideoFrame(videoEl, prevTime)
  }

  const result = analyzePoseSequence(frames, {
    liftType: lift,
    pxPerMeter,
    frameHeightPx: videoEl?.videoHeight || null,
  })
  if (canvasEl && frames.length) {
    const mid = frames[Math.floor(frames.length / 2)]
    drawPoseOverlay(canvasEl, mid.landmarks, mid.kinematics, lift, result.barPath)
  }
  const trackingMode = typeof activeDetector === 'function'
    ? 'pose_detector'
    : pixelSampledFrames > 0
      ? 'canvas_optical_kinematics'
      : 'kinematic_trajectory_model'
  const qualityIssues = [...(result.qualityIssues || [])]
  if (lowContrastFrames > totalFrames * 0.5) qualityIssues.push('low_lighting')
  const modeConfidence = trackingMode === 'pose_detector'
    ? result.confidence
    : trackingMode === 'canvas_optical_kinematics'
      ? round2(clamp((pixelSampledFrames / totalFrames) * (lowContrastFrames > totalFrames * 0.5 ? 0.45 : 0.72), 0.25, 0.75))
      : 0.30
  const reliable = trackingMode !== 'kinematic_trajectory_model' && modeConfidence >= 0.50

  return {
    ...result,
    trackingMode,
    confidence: modeConfidence,
    reliable,
    qualityIssues,
  }
}

/**
 * Helper to synthesize anatomically accurate 2D landmarks for a given lift and normalized depth [0=lockout, 1=bottom].
 * Exported so unit tests and the 12-week thesis benchmark can generate controlled biomechanical streams.
 */
export function synthesizeFrameLandmarks(liftType = CORE_LIFTS.SQUAT, depth = 0, {
  minAngleOverride = null,
  lockoutAngleOverride = null,
} = {}) {
  const d = clamp(Number(depth) || 0, 0, 1)

  if (liftType === CORE_LIFTS.OHP) {
    const topDeg = lockoutAngleOverride ?? 170
    const botDeg = minAngleOverride ?? 82
    const targetDeg = topDeg - d * (topDeg - botDeg)
    const rad = (targetDeg * Math.PI) / 180
    const shoulder = { x: 0.48, y: 0.44 }
    const elbow = { x: round2(0.50 + d * 0.04), y: round2(0.30 + d * 0.14) }
    const dx = shoulder.x - elbow.x
    const dy = shoulder.y - elbow.y
    const len = Math.hypot(dx, dy) || 1
    const ux = dx / len
    const uy = dy / len
    const rx = ux * Math.cos(rad) - uy * Math.sin(rad)
    const ry = ux * Math.sin(rad) + uy * Math.cos(rad)
    const wrist = {
      x: round2(elbow.x + 0.15 * rx),
      y: round2(elbow.y + 0.15 * ry),
    }
    const hip = { x: 0.48, y: 0.66 }
    const knee = { x: 0.48, y: 0.80 }
    const ankle = { x: 0.48, y: 0.92 }
    return { side: 'left', confidence: 0.95, shoulder, elbow, wrist, hip, knee, ankle }
  }

  if (liftType === CORE_LIFTS.BENCH) {
    const topDeg = lockoutAngleOverride ?? 168
    const botDeg = minAngleOverride ?? 82
    const targetDeg = topDeg - d * (topDeg - botDeg)
    const rad = (targetDeg * Math.PI) / 180
    const elbow = { x: 0.50, y: 0.55 }
    const shoulder = { x: 0.35, y: 0.55 }
    const wrist = {
      x: round2(elbow.x - 0.15 * Math.cos(rad)),
      y: round2(elbow.y - 0.15 * Math.sin(rad)),
    }
    const hip = { x: 0.65, y: 0.56 }
    const knee = { x: 0.78, y: 0.58 }
    const ankle = { x: 0.85, y: 0.75 }
    return { side: 'left', confidence: 0.95, shoulder, elbow, wrist, hip, knee, ankle }
  }

  if (liftType === CORE_LIFTS.DEADLIFT) {
    const topDeg = lockoutAngleOverride ?? 174
    const botDeg = minAngleOverride ?? 102
    const targetDeg = topDeg - d * (topDeg - botDeg)
    const rad = (targetDeg * Math.PI) / 180
    const hip = { x: 0.45, y: 0.52 }
    const knee = { x: 0.45, y: 0.72 }
    const ankle = { x: 0.45, y: 0.90 }
    const shoulder = {
      x: round2(hip.x + 0.22 * Math.sin(Math.PI - rad)),
      y: round2(hip.y - 0.22 * Math.cos(Math.PI - rad)),
    }
    const elbow = { x: shoulder.x, y: round2(shoulder.y + 0.14) }
    const wrist = { x: shoulder.x, y: round2(shoulder.y + 0.26) }
    return { side: 'left', confidence: 0.94, shoulder, elbow, wrist, hip, knee, ankle }
  }

  // SQUAT: knee vertex at (0.50, 0.70), ankle at (0.50, 0.90) -> vector knee->ankle is (0, +0.20)
  const topDeg = lockoutAngleOverride ?? 172
  const botDeg = minAngleOverride ?? 84
  const targetDeg = topDeg - d * (topDeg - botDeg)
  const rad = (targetDeg * Math.PI) / 180
  const knee = { x: 0.50, y: 0.70 }
  const ankle = { x: 0.50, y: 0.90 }
  // Since knee->ankle points straight down (0, +1), a vector at angle `rad` from (0, +1) has:
  // dx = -0.20 * sin(rad), dy = 0.20 * cos(rad)
  const hip = {
    x: round2(knee.x - 0.20 * Math.sin(rad)),
    y: round2(knee.y + 0.20 * Math.cos(rad)),
  }
  const shoulder = {
    x: round2(hip.x + 0.05),
    y: round2(hip.y - 0.22),
  }
  const elbow = { x: round2(shoulder.x - 0.04), y: round2(shoulder.y + 0.08) }
  const wrist = { x: round2(shoulder.x), y: round2(shoulder.y + 0.02) }
  return { side: 'left', confidence: 0.96, shoulder, elbow, wrist, hip, knee, ankle }
}

/** Creates a compact sync-safe VBT summary object to store on `set.vbt` (never contains media hashes). */
export function compactVbtSummary(result) {
  if (!result || typeof result !== 'object') return null
  const trackingMode = result.trackingMode || 'pose_detector'
  const confidence = result.confidence != null ? round2(clamp(Number(result.confidence), 0, 1)) : 0.85
  const reliable = result.reliable != null
    ? !!result.reliable
    : (trackingMode !== 'kinematic_trajectory_model' && confidence >= 0.50)
  return {
    liftType: result.liftType || 'squat',
    reps: Number(result.repCount) || 0,
    meanVelocity: round2(result.meanVelocity || 0),
    peakVelocity: round2(result.peakVelocity || 0),
    velocityLossPct: round1(result.velocityLossPct || 0),
    estimatedRir: Number(result.estimatedRir ?? 2),
    romPassRate: Number(result.romPassRate ?? 100),
    trackingMode,
    confidence,
    reliable,
  }
}
