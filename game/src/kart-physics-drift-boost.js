// Kart arcade physics, deliberate corner drift with 3-tier boost charges,
// wet/dry surface handling, sluice shortcut interaction, single-spin recovery,
// kart-to-kart bumping, and checkpoint-validated lap counting.

import { PHYSICS_CONFIG, ROAD_CONFIG } from './config-palette-physics.js';
import { clamp, wrapIndex } from './rng-seeded-deterministic.js';
import { sampleTrackSegment } from './track-generator-seeded-splines.js';
import { getSurfaceAtPosition, evaluateSluiceWheelTrigger } from './sluice-gates-flood-shortcut.js';
import { shortestWrappedDelta } from './items-comeback-arsenal.js';

/** Instantiate a racing kart bound to a driver and kart catalog spec. */
export function createKartEntity(index, driver, kartSpec, isPlayer, trackLength) {
  // Staggered 2-column starting grid behind the start/finish gantry.
  const gridRow = Math.floor(index / 2);
  const gridCol = index % 2;
  const startOffsetZ = (trackLength - (gridRow * 320 + (gridCol === 0 ? 150 : 280))) % trackLength;
  const startX = gridCol === 0 ? -0.42 : 0.42;

  return {
    id: `kart-${index}-${driver.id}`,
    index,
    isPlayer,
    driver,
    spec: kartSpec,
    z: startOffsetZ,
    x: startX,
    zHeight: 0,
    zVelocity: 0,
    speed: 0,
    steerVisual: 0,
    bodyTilt: 0,
    drifting: false,
    driftDir: 0,
    driftCharge: 0,
    driftTier: 0,
    boostTimer: 0,
    boostPower: 1.0,
    pontoonPlankTimer: 0,
    kiteSailTimer: 0,
    magnetTimer: 0,
    shieldTimer: 0,
    ballastTimer: 0,
    slickSlideTimer: 0,
    dazzleTimer: 0,
    spinTimer: 0,
    spinGraceTimer: 0,
    spinDirection: 1,
    spinCount: 0,
    lastHitLabel: '',
    heldItem: null,
    rouletteTimer: 0,
    rouletteCycle: 0,
    itemCooldown: 0,
    wheelCooldown: 0,
    lastWheelZoneId: -1,
    surfaceKind: 'dry-road',
    sprayIntensity: 0,
    lap: 1,
    checkpointHalfway: false,
    lapStartTime: 0,
    bestLapTime: Infinity,
    totalProgress: -gridRow * 320,
    rank: index + 1,
    finished: false,
    finishTime: 0,
    aiTargetX: startX,
    aiMistakeTimer: 0,
    aiDecisionCooldown: 0,
    wasInPontoon: false,
    wasInCulvert: false,
    visitedCorners: new Set(),
  };
}

/** Step one kart's full arcade physics by fixed dt using normalized controls. */
export function stepKartPhysics(state, kart, controls, dt) {
  const track = state.track;
  const trackLen = track.trackLength;
  const segLen = ROAD_CONFIG.segmentLength;
  const seasonGrip = track.palette.gripMod;

  // Tick temporary timers.
  if (kart.boostTimer > 0) {
    kart.boostTimer = Math.max(0, kart.boostTimer - dt);
    if (kart.boostTimer <= 0) kart.boostPower = 1.0;
  }
  if (kart.pontoonPlankTimer > 0) kart.pontoonPlankTimer = Math.max(0, kart.pontoonPlankTimer - dt);
  if (kart.kiteSailTimer > 0) kart.kiteSailTimer = Math.max(0, kart.kiteSailTimer - dt);
  if (kart.magnetTimer > 0) kart.magnetTimer = Math.max(0, kart.magnetTimer - dt);
  if (kart.shieldTimer > 0) kart.shieldTimer = Math.max(0, kart.shieldTimer - dt);
  if (kart.ballastTimer > 0) kart.ballastTimer = Math.max(0, kart.ballastTimer - dt);
  if (kart.slickSlideTimer > 0) kart.slickSlideTimer = Math.max(0, kart.slickSlideTimer - dt);
  if (kart.dazzleTimer > 0) kart.dazzleTimer = Math.max(0, kart.dazzleTimer - dt);
  if (kart.spinGraceTimer > 0) kart.spinGraceTimer = Math.max(0, kart.spinGraceTimer - dt);
  if (kart.wheelCooldown > 0) kart.wheelCooldown = Math.max(0, kart.wheelCooldown - dt);

  // Vertical hop arc (Spring Coil).
  if (kart.zHeight > 0 || kart.zVelocity !== 0) {
    kart.zHeight += kart.zVelocity * dt;
    kart.zVelocity -= PHYSICS_CONFIG.gravity * dt;
    if (kart.zHeight <= 0) {
      kart.zHeight = 0;
      kart.zVelocity = 0;
    }
  }

  const seg = sampleTrackSegment(track, kart.z);
  const surface = getSurfaceAtPosition(
    track,
    state.sluice,
    seg,
    kart.x,
    kart.pontoonPlankTimer > 0 || kart.kiteSailTimer > 0,
  );
  kart.surfaceKind = surface.kind;
  kart.sprayIntensity = surface.sprayIntensity * clamp(kart.speed / 2200, 0, 1);

  // Track shortcut usage & breakable reed fence in dry culverts.
  if (surface.kind === 'pontoon') {
    if (!kart.wasInPontoon && kart.isPlayer) {
      state.raceStats.pontoonsUsed += 1;
      if (state.audio) state.audio.playWaterSplash();
    }
    kart.wasInPontoon = true;
  } else {
    kart.wasInPontoon = false;
  }

  if (surface.kind === 'culvert') {
    if (surface.zone && !surface.zone.fenceBroken) {
      const segDelta = Math.abs(seg.index - surface.zone.fenceSeg);
      if (segDelta <= 3) {
        surface.zone.fenceBroken = true;
        spawnReedSplinters(state, kart.x, kart.z);
        if (kart.isPlayer && state.audio) state.audio.playWoodenClunk();
      }
    }
    if (!kart.wasInCulvert && kart.isPlayer) {
      state.raceStats.culvertsUsed += 1;
    }
    kart.wasInCulvert = true;
  } else {
    kart.wasInCulvert = false;
  }

  // Trigger sluice wheel pad if driven over.
  const wheelEvent = evaluateSluiceWheelTrigger(track, state.sluice, kart, seg, kart.isPlayer ? state.raceStats : null);
  if (wheelEvent && kart.isPlayer && state.audio) {
    state.audio.playSluiceShift();
  }

  // If spinning from a hit, rotate smoothly through exactly 1 full spin then recover immediately.
  if (kart.spinTimer > 0) {
    kart.spinTimer = Math.max(0, kart.spinTimer - dt);
    kart.speed = Math.max(PHYSICS_CONFIG.minCruiseSpeed * 0.65, kart.speed - 1050 * dt);
    kart.x = clamp(kart.x + kart.spinDirection * 0.18 * dt, -1.55, 1.55);
    advanceKartAlongTrack(state, kart, dt);
    return;
  }

  // Slipstream bonus when trailing closely behind another kart on the same line.
  const slipstream = computeSlipstreamBonus(state, kart);

  // Compute effective max speed for this frame.
  let maxSpeed = PHYSICS_CONFIG.maxBaseSpeed * kart.spec.topSpeed;
  if (kart.boostTimer > 0) maxSpeed *= kart.boostPower;
  if (kart.kiteSailTimer > 0) maxSpeed *= 1.12;
  if (kart.magnetTimer > 0) maxSpeed *= 1.07;
  maxSpeed *= slipstream;

  const offTrackIgnored = kart.kiteSailTimer > 0 || kart.pontoonPlankTimer > 0 || kart.boostTimer > 0.2;
  if (!offTrackIgnored) {
    maxSpeed *= surface.speedMult;
  } else if (surface.speedMult > 1.0) {
    maxSpeed *= surface.speedMult;
  }

  // Longitudinal acceleration / braking / coasting.
  const accel = PHYSICS_CONFIG.accelRate * kart.spec.accel * (kart.boostTimer > 0 ? 1.75 : 1.0);
  if (controls.throttle > 0) {
    kart.speed += accel * controls.throttle * dt;
  } else if (controls.brake > 0) {
    kart.speed -= PHYSICS_CONFIG.brakeRate * controls.brake * dt;
  } else {
    kart.speed -= PHYSICS_CONFIG.coastDecel * dt;
  }

  // Off-track / canal water drag if exceeding surface max speed.
  if (kart.speed > maxSpeed) {
    const drag = surface.kind === 'canal-water'
      ? PHYSICS_CONFIG.waterDrag
      : (surface.kind === 'grass' ? PHYSICS_CONFIG.offTrackDrag : 1550);
    kart.speed = Math.max(maxSpeed, kart.speed - drag * dt);
  }
  kart.speed = clamp(kart.speed, 0, PHYSICS_CONFIG.maxBaseSpeed * 1.48);

  if (kart.isPlayer) {
    const kmh = Math.round((kart.speed / PHYSICS_CONFIG.maxBaseSpeed) * 116);
    if (kmh > state.raceStats.peakSpeedKmh) state.raceStats.peakSpeedKmh = kmh;
    if (surface.kind === 'grass' || surface.kind === 'canal-water') {
      state.raceStats.offTrackSeconds += dt;
    }
  }

  const speedRatio = clamp(kart.speed / PHYSICS_CONFIG.maxBaseSpeed, 0, 1.35);

  // Drift initiation, charge accumulation, and release boost.
  const wantsDrift = controls.drift && speedRatio >= PHYSICS_CONFIG.driftMinSpeedRatio && surface.kind !== 'canal-water';
  if (wantsDrift) {
    if (!kart.drifting) {
      const initialDir = Math.abs(controls.steer) > 0.12
        ? Math.sign(controls.steer)
        : (Math.abs(seg.curve) > 0.4 ? Math.sign(seg.curve) : 0);
      if (initialDir !== 0) {
        kart.drifting = true;
        kart.driftDir = initialDir;
        kart.driftCharge = 0;
        kart.driftTier = 0;
      }
    }
    if (kart.drifting) {
      const chargeRate = kart.spec.driftCharge * surface.driftChargeMult * (0.78 + 0.44 * Math.abs(controls.steer));
      kart.driftCharge += dt * chargeRate;
      const prevTier = kart.driftTier;
      kart.driftTier = computeDriftTier(kart.driftCharge);
      if (kart.isPlayer && kart.driftTier > prevTier && state.audio) {
        state.audio.playChime(440 + kart.driftTier * 110);
      }
      if (kart.isPlayer && seg.cornerIndex >= 0) {
        kart.visitedCorners.add(seg.cornerIndex);
      }
    }
  } else if (kart.drifting) {
    triggerDriftReleaseBoost(state, kart, surface.isWet);
  }

  // Lateral steering + centrifugal curve pull + wet grip & magnet racing-line assist.
  const gripBase = surface.grip * seasonGrip * kart.spec.wetGrip * (kart.ballastTimer > 0 ? 1.24 : 1.0);
  const effectiveGrip = clamp(gripBase, 0.56, 1.28);
  let lateralDelta = 0;

  if (kart.drifting) {
    const carveBias = kart.driftDir * (0.72 + PHYSICS_CONFIG.driftSteerBonus);
    const fineAdjust = controls.steer * 0.95;
    lateralDelta = (carveBias + fineAdjust) * PHYSICS_CONFIG.steerRate * 0.72 * speedRatio * dt;
  } else {
    lateralDelta = controls.steer * PHYSICS_CONFIG.steerRate * effectiveGrip * speedRatio * dt;
  }

  // Centrifugal force pushes toward the outside of bends; drifting or ballast counters it cleanly.
  const driftCounter = kart.drifting ? 0.64 : 1.0;
  const wetSlipExtra = surface.isWet && kart.ballastTimer <= 0 ? 1.22 : 1.0;
  const centrifugal = seg.curve * PHYSICS_CONFIG.centrifugalForce * speedRatio * speedRatio * driftCounter * wetSlipExtra * dt;
  lateralDelta -= centrifugal;

  // Soapstone slick wobble.
  if (kart.slickSlideTimer > 0) {
    lateralDelta += Math.sin(state.raceTime * 22) * 1.45 * dt;
  }

  // Magnet Horseshoe pulls smoothly onto the worn optimal racing line.
  if (kart.magnetTimer > 0) {
    const pull = clamp((seg.racingLineX - kart.x) * 3.8, -2.2, 2.2);
    lateralDelta += pull * dt;
  }

  kart.x = clamp(kart.x + lateralDelta, -1.62, 1.62);

  // Smooth visual steer angle and chassis lean for responsive arcade feel.
  const targetSteerVisual = kart.drifting
    ? clamp(kart.driftDir * 0.78 + controls.steer * 0.35, -1, 1)
    : clamp(controls.steer, -1, 1);
  kart.steerVisual += (targetSteerVisual - kart.steerVisual) * Math.min(1, dt * 11);
  const targetTilt = kart.drifting ? kart.driftDir * 0.14 : controls.steer * 0.055;
  kart.bodyTilt += (targetTilt - kart.bodyTilt) * Math.min(1, dt * 9);

  advanceKartAlongTrack(state, kart, dt);
}

export function computeDriftTier(chargeSeconds) {
  const [t1, t2, t3] = PHYSICS_CONFIG.driftTierTimes;
  if (chargeSeconds >= t3) return 3;
  if (chargeSeconds >= t2) return 2;
  if (chargeSeconds >= t1) return 1;
  return 0;
}

/** Release drift and fire tiered boost surge if charge crossed Tier 1/2/3. */
export function triggerDriftReleaseBoost(state, kart, wasWet = false) {
  const tier = kart.driftTier;
  kart.drifting = false;
  kart.driftDir = 0;
  kart.driftCharge = 0;
  kart.driftTier = 0;

  if (tier <= 0) return;

  const idx = clamp(tier - 1, 0, 2);
  const duration = PHYSICS_CONFIG.driftBoostDurations[idx];
  const mult = PHYSICS_CONFIG.driftBoostMultipliers[idx];
  kart.boostTimer = Math.max(kart.boostTimer, duration);
  kart.boostPower = Math.max(kart.boostPower, mult);

  if (kart.isPlayer) {
    state.raceStats.driftBoosts += 1;
    if (tier >= 2) state.raceStats.tier2Boosts += 1;
    if (tier >= 3) state.raceStats.tier3Boosts += 1;
    if (wasWet && tier >= 3) state.raceStats.wetTier3Boost = true;
    if (!wasWet) state.raceStats.dryDriftBoosts += 1;
    if (state.audio) state.audio.playBoost(tier);
  }
}

/** Advance kart Z coordinate, validate halfway checkpoint, and handle lap & finish line crossings. */
function advanceKartAlongTrack(state, kart, dt) {
  const trackLen = state.track.trackLength;
  const prevZ = kart.z;
  const deltaZ = kart.speed * dt;
  kart.z = (kart.z + deltaZ) % trackLen;

  // Mark halfway checkpoint once kart passes 42%..65% of the lap.
  if (kart.z > trackLen * 0.42 && kart.z < trackLen * 0.72) {
    kart.checkpointHalfway = true;
  }

  // Detect start/finish line crossing with checkpoint verified.
  if (prevZ > trackLen * 0.78 && kart.z < trackLen * 0.22 && kart.checkpointHalfway) {
    kart.checkpointHalfway = false;
    const lapTime = state.raceTime - kart.lapStartTime;
    if (lapTime > 4 && lapTime < kart.bestLapTime) {
      kart.bestLapTime = lapTime;
    }
    kart.lapStartTime = state.raceTime;

    if (kart.isPlayer && kart.rank === 1) {
      state.raceStats.lapsLed += 1;
    }

    if (kart.lap >= PHYSICS_CONFIG.totalLaps) {
      if (!kart.finished) {
        kart.finished = true;
        kart.finishTime = state.raceTime;
        if (kart.isPlayer) {
          state.raceStats.finishedUnderBoost = kart.boostTimer > 0;
          const anyFlooded = state.sluice.zones.some((z) => z.waterLevel >= 0.5);
          state.raceStats.finishedWithFlood = anyFlooded;
          state.raceStats.finishedAllDry = !anyFlooded;
          if (state.audio) state.audio.playFinishFanfare();
        }
      }
    } else {
      kart.lap += 1;
      if (kart.isPlayer && state.audio) {
        state.audio.playLapChime(kart.lap === PHYSICS_CONFIG.totalLaps);
      }
    }
  }

  kart.totalProgress = computeLapProgress(kart, trackLen);
}

/** Continuous monotonic distance progress used for live 1-12 position ranking. */
export function computeLapProgress(kart, trackLen) {
  if (kart.finished) {
    // Earlier finish time always ranks strictly ahead of later finish times.
    return (PHYSICS_CONFIG.totalLaps + 2) * trackLen - kart.finishTime * 1000;
  }
  const normalizedZ = (kart.lap === 1 && !kart.checkpointHalfway && kart.z > trackLen * 0.75)
    ? kart.z - trackLen
    : kart.z;
  return (kart.lap - 1) * trackLen + normalizedZ;
}

/** Mild slipstream boost when tucked closely behind another kart. */
function computeSlipstreamBonus(state, kart) {
  const trackLen = state.track.trackLength;
  for (let i = 0; i < state.karts.length; i += 1) {
    const other = state.karts[i];
    if (other.id === kart.id) continue;
    const dz = (other.z - kart.z + trackLen) % trackLen;
    if (dz > 180 && dz < 950 && Math.abs(other.x - kart.x) < 0.26) {
      return PHYSICS_CONFIG.slipstreamGain;
    }
  }
  return 1.0;
}

/** Resolve gentle kart-to-kart bumping without chain-stunning or tunneling. */
export function resolveKartCollisions(state) {
  const trackLen = state.track.trackLength;
  const karts = state.karts;

  for (let i = 0; i < karts.length; i += 1) {
    const a = karts[i];
    for (let j = i + 1; j < karts.length; j += 1) {
      const b = karts[j];
      const dz = shortestWrappedDelta(a.z, b.z, trackLen);
      if (Math.abs(dz) < 165) {
        const dx = a.x - b.x;
        if (Math.abs(dx) < 0.30) {
          const pushDir = dx >= 0 ? 1 : -1;
          const overlap = (0.30 - Math.abs(dx)) * 0.55;
          const weightRatio = b.spec.weight / (a.spec.weight + b.spec.weight);
          a.x = clamp(a.x + pushDir * overlap * weightRatio * 1.8, -1.58, 1.58);
          b.x = clamp(b.x - pushDir * overlap * (1 - weightRatio) * 1.8, -1.58, 1.58);

          // Slight momentum exchange on rear bumper tap.
          if (dz < 0 && a.speed > b.speed) {
            const diff = (a.speed - b.speed) * 0.22;
            a.speed -= diff;
            b.speed += diff * 0.7;
          } else if (dz > 0 && b.speed > a.speed) {
            const diff = (b.speed - a.speed) * 0.22;
            b.speed -= diff;
            a.speed += diff * 0.7;
          }
        }
      }
    }
  }
}

/** Add decorative splinter particles when smashing through a dry culvert reed fence. */
function spawnReedSplinters(state, x, z) {
  if (!state.particles) return;
  for (let i = 0; i < 12; i += 1) {
    state.particles.push({
      kind: 'reed',
      x: x + (state.rng.next() - 0.5) * 0.3,
      z: z + state.rng.range(-40, 80),
      vx: (state.rng.next() - 0.5) * 1.6,
      vy: state.rng.range(120, 290),
      life: 0.75,
      maxLife: 0.75,
    });
  }
}
