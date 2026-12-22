// Rival AI racing-line controller for Sluiceway Grand Prix.
// Drives 11 named rivals using each driver's catalog temperament (apex-hunter,
// sluice-gambler, wild-drifter, late-braker, slipstream-fox, steady-artisan),
// corner lookahead drifting, sluice shortcut opportunistic routing, mild fair
// rubber-banding, slick-basin mistakes, and tactical item usage.

import { ROAD_CONFIG } from './config-palette-physics.js';
import { clamp, wrapIndex } from './rng-seeded-deterministic.js';
import { activateHeldItem } from './items-comeback-arsenal.js';

/** Compute normalized control inputs { throttle, brake, steer, drift } for an AI rival kart. */
export function updateRivalAI(state, kart, dt) {
  const track = state.track;
  const totalSegs = track.totalSegments;
  const segLen = ROAD_CONFIG.segmentLength;
  const driver = kart.driver;
  const curIdx = wrapIndex(Math.floor(kart.z / segLen), totalSegs);
  const seg = track.segments[curIdx];
  const look1 = track.segments[wrapIndex(curIdx + 6, totalSegs)];
  const look2 = track.segments[wrapIndex(curIdx + 14, totalSegs)];

  if (kart.aiDecisionCooldown > 0) kart.aiDecisionCooldown = Math.max(0, kart.aiDecisionCooldown - dt);
  if (kart.aiMistakeTimer > 0) kart.aiMistakeTimer = Math.max(0, kart.aiMistakeTimer - dt);

  // Target lateral racing line based on worn line + temperament + active shortcuts.
  let desiredX = look1.racingLineX;

  // Sluice-gambler and high-wet-skill rivals actively take raised pontoon shortcuts or hit sluice wheels.
  if (look1.sluiceZoneId >= 0) {
    const zone = state.sluice.zones[look1.sluiceZoneId];
    if (zone) {
      if (look1.isPontoonSpan && zone.pontoonHeight >= 0.5 && driver.sluiceBias > 0.52) {
        desiredX = zone.pontoonSide * 1.18;
      } else if (look1.isCulvertSpan && zone.waterLevel <= 0.40 && driver.sluiceBias < 0.55) {
        desiredX = zone.culvertSide * 1.14;
      } else if (look1.hasWheelPad && driver.temperament === 'sluice-gambler' && kart.aiDecisionCooldown <= 0) {
        desiredX = look1.wheelPadX;
        kart.aiDecisionCooldown = 5.0;
      }
    }
  }

  // Steer subtly toward an active item crate if holding nothing.
  if (!kart.heldItem && kart.rouletteTimer <= 0 && look1.crateRowId >= 0) {
    const row = track.crateRows[look1.crateRowId];
    if (row) {
      let bestCrate = null;
      let bestDist = Infinity;
      for (let i = 0; i < row.crates.length; i += 1) {
        const c = row.crates[i];
        if (!c.active) continue;
        const d = Math.abs(c.x - kart.x);
        if (d < bestDist) {
          bestDist = d;
          bestCrate = c;
        }
      }
      if (bestCrate && bestDist < 0.65) {
        desiredX = bestCrate.x;
      }
    }
  }

  // Dodge nearby Copper Anchors / Soapstone Slicks ahead.
  for (let h = 0; h < state.items.hazards.length; h += 1) {
    const haz = state.items.hazards[h];
    const dz = (haz.z - kart.z + track.trackLength) % track.trackLength;
    if (dz > 60 && dz < segLen * 7 && Math.abs(haz.x - desiredX) < 0.34) {
      desiredX = haz.x >= 0 ? Math.max(-0.78, haz.x - 0.52) : Math.min(0.78, haz.x + 0.52);
    }
  }

  // Occasional realistic slip mistake on slick flooded basins for lower wet-skill drivers.
  if (kart.surfaceKind === 'wet-road' && kart.aiMistakeTimer <= 0) {
    const slipChance = (1.02 - driver.wetSkill) * 0.22 * dt;
    if (state.rng.chance(slipChance)) {
      kart.aiMistakeTimer = 0.65;
    }
  }
  if (kart.aiMistakeTimer > 0) {
    desiredX += (seg.curve >= 0 ? -0.35 : 0.35);
  }

  // Temperament lateral offset variation so packs spread naturally across the road.
  const laneSpread = ((kart.index % 5) - 2) * 0.06;
  desiredX = clamp(desiredX + laneSpread, -1.26, 1.26);
  kart.aiTargetX += (desiredX - kart.aiTargetX) * Math.min(1, dt * 4.5);

  const steerError = kart.aiTargetX - kart.x;
  const steer = clamp(steerError * 2.15 + seg.curve * 0.08, -1, 1);

  // Corner drifting for skilled drivers on moderate-to-sharp curves.
  const upcomingCurve = Math.abs(look1.curve) * 0.6 + Math.abs(look2.curve) * 0.4;
  const driftThreshold = driver.temperament === 'wild-drifter' ? 1.4 : 2.15;
  const wantsDrift = upcomingCurve > driftThreshold
    && kart.driftCharge < (driver.driftSkill > 0.88 ? 1.65 : 1.05)
    && Math.abs(kart.x) < 0.92;

  // Mild fair rubber-banding so races stay exciting without unnatural teleportation.
  const progressDelta = kart.totalProgress - state.player.totalProgress;
  let pace = 0.88 + driver.driftSkill * 0.09 + (state.track.circuit.difficulty - 1) * 0.015;
  if (progressDelta > segLen * 28) {
    pace *= 0.91;
  } else if (progressDelta < -segLen * 32) {
    pace *= 1.05;
  }
  if (kart.dazzleTimer > 0) pace *= 0.84;
  if (kart.finished) pace *= 0.78;

  const throttle = clamp(pace, 0.65, 1.04);
  const brake = (upcomingCurve > 3.6 && driver.temperament !== 'late-braker' && kart.speed > 2750) ? 0.35 : 0;

  // Tactical item usage when holding an item.
  evaluateRivalItemUse(state, kart, dt);

  return { throttle, brake, steer, drift: wantsDrift };
}

/** Decide when an AI rival fires its held item based on driver temperament and race context. */
export function evaluateRivalItemUse(state, kart, dt) {
  if (!kart.heldItem || kart.rouletteTimer > 0 || kart.finished) return;
  const item = kart.heldItem;
  const useChance = (0.35 + kart.driver.itemTiming * 0.45) * dt;
  if (!state.rng.chance(useChance)) return;

  // Use defensive traps when someone trails behind; use horn/flare when chasing someone ahead.
  if (item.id === 'copper-anchor' || item.id === 'soapstone-slick') {
    if (kart.rank <= 6 || state.rng.chance(0.4)) {
      activateHeldItem(state, kart);
    }
    return;
  }
  if (item.id === 'echo-horn' || item.id === 'lantern-flare') {
    if (kart.rank > 1) {
      activateHeldItem(state, kart);
    }
    return;
  }
  activateHeldItem(state, kart);
}
