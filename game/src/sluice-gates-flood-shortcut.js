// Central world mechanism: SLUICE GATES, FLOODED SHORTCUT PONTOONS & DRY CULVERTS.
// Opening a sluice gate raises water in the adjacent terraced channel, floats the cedar
// pontoon shortcut ramp up into deck alignment, creates slick wet tarmac (faster drift
// charge + wheel spray), and lifts the overhead brass sluice paddle. Draining the basin
// lowers the pontoon, preserves crisp dry tarmac grip, and exposes the dry culvert shortcut.

import { SLUICE_CONFIG } from './config-palette-physics.js';
import { clamp, wrapIndex } from './rng-seeded-deterministic.js';

/** Initialize live sluice runtime wrapper around a track's sluiceZones. */
export function createSluiceSystem(track) {
  return {
    zones: track.sluiceZones,
    activeDecisionZoneId: 0,
    decisionCardVisible: true,
    decisionBannerTimer: 0,
    lastActionText: 'SLUICE OPEN · PONTOON RAISED',
    globalFloodPulse: 0,
  };
}

/** Toggle or explicitly set a sluice basin's flood state ('flood' | 'dry' | 'toggle'). */
export function triggerSluiceGate(sluiceSystem, zoneId, mode = 'toggle', actorIsPlayer = false, stats = null) {
  const zone = sluiceSystem.zones[zoneId];
  if (!zone) return null;

  const nextFlooded = mode === 'toggle' ? !zone.targetFlooded : mode === 'flood';
  const changed = zone.targetFlooded !== nextFlooded || !zone.decisionMade;
  zone.targetFlooded = nextFlooded;
  zone.decisionMade = true;
  zone.lastChoice = nextFlooded ? 'flood' : 'dry';

  if (actorIsPlayer && stats) {
    stats.sluiceDecisions += 1;
    if (nextFlooded) stats.sluicesOpened += 1;
    else stats.sluicesDrained += 1;
  }

  sluiceSystem.decisionBannerTimer = 2.4;
  sluiceSystem.lastActionText = nextFlooded
    ? 'SLUICE OPENED · PONTOON SHORTCUT RAISED'
    : 'CHANNEL DRAINED · DRY GRIP + CULVERT OPEN';

  return { zone, flooded: nextFlooded, changed };
}

/** Player presses 1 (OPEN THE SLUICE) or 2 (KEEP IT DRY) on the compact decision card. */
export function chooseSluiceDecision(sluiceSystem, choice, stats = null) {
  const zoneId = sluiceSystem.activeDecisionZoneId >= 0 ? sluiceSystem.activeDecisionZoneId : 0;
  const mode = choice === 1 ? 'flood' : 'dry';
  return triggerSluiceGate(sluiceSystem, zoneId, mode, true, stats);
}

/** Flood every sluice basin across the circuit (used by Golden Valve comeback item). */
export function floodAllSluiceGates(sluiceSystem) {
  for (let i = 0; i < sluiceSystem.zones.length; i += 1) {
    const zone = sluiceSystem.zones[i];
    zone.targetFlooded = true;
    zone.lastChoice = 'flood';
  }
  sluiceSystem.globalFloodPulse = 4.5;
  sluiceSystem.decisionBannerTimer = 3.2;
  sluiceSystem.lastActionText = 'GOLDEN VALVE · ALL PONTOONS RAISED';
}

/** Advance water levels, brass gate lifts, floating pontoons, and decision card proximity. */
export function updateSluiceSystem(sluiceSystem, track, playerSegIndex, dt) {
  if (sluiceSystem.decisionBannerTimer > 0) {
    sluiceSystem.decisionBannerTimer = Math.max(0, sluiceSystem.decisionBannerTimer - dt);
  }
  if (sluiceSystem.globalFloodPulse > 0) {
    sluiceSystem.globalFloodPulse = Math.max(0, sluiceSystem.globalFloodPulse - dt);
  }

  for (let i = 0; i < sluiceSystem.zones.length; i += 1) {
    const z = sluiceSystem.zones[i];
    const targetWater = z.targetFlooded ? 1.0 : 0.06;
    const rate = z.targetFlooded ? SLUICE_CONFIG.riseRate : SLUICE_CONFIG.drainRate;

    if (z.waterLevel < targetWater) {
      z.waterLevel = Math.min(targetWater, z.waterLevel + rate * dt);
    } else if (z.waterLevel > targetWater) {
      z.waterLevel = Math.max(targetWater, z.waterLevel - rate * dt);
    }

    // Pontoon deck floats buoyantly with the rising canal water level.
    const targetPontoon = clamp((z.waterLevel - 0.16) / 0.72, 0, 1);
    z.pontoonHeight += (targetPontoon - z.pontoonHeight) * Math.min(1, dt * 6.5);

    // Overhead sluice gate brass shutter lifts open when flooding.
    const targetGate = z.targetFlooded ? 1.0 : 0.0;
    z.gateLift += (targetGate - z.gateLift) * Math.min(1, dt * 5.2);
  }

  // Pick the nearest upcoming or active sluice basin for the player's decision card.
  let bestZoneId = 0;
  let bestDist = Infinity;
  let insideAny = false;
  for (let i = 0; i < sluiceSystem.zones.length; i += 1) {
    const z = sluiceSystem.zones[i];
    const seg = track.segments[wrapIndex(playerSegIndex, track.totalSegments)];
    if (seg.sluiceZoneId === z.id) {
      bestZoneId = z.id;
      bestDist = 0;
      insideAny = true;
      break;
    }
    const dist = wrapIndex(z.startSeg - playerSegIndex, track.totalSegments);
    if (dist < bestDist) {
      bestDist = dist;
      bestZoneId = z.id;
    }
  }

  sluiceSystem.activeDecisionZoneId = bestZoneId;
  // Keep decision card visible whenever approaching a sluice gate or inside a basin so players can flip lines live.
  sluiceSystem.decisionCardVisible = insideAny || bestDist <= SLUICE_CONFIG.decisionApproachSegments;
}

/**
 * Evaluate exact road/canal/shortcut surface under a kart at (seg, lateral x).
 * Lateral x in [-1, 1] is main paved road; outside |x| > 1 is canal / pontoon / culvert / grass verge.
 */
export function getSurfaceAtPosition(track, sluiceSystem, seg, kartX, hasPontoonPlank = false) {
  const zone = seg.sluiceZoneId >= 0 ? sluiceSystem.zones[seg.sluiceZoneId] : null;
  const waterLevel = zone ? zone.waterLevel : 0;
  const isWet = zone ? waterLevel >= SLUICE_CONFIG.pontoonThreshold : false;
  const pontoonRaised = zone ? zone.pontoonHeight >= SLUICE_CONFIG.pontoonThreshold : false;
  const culvertDry = zone ? waterLevel <= SLUICE_CONFIG.culvertDryThreshold : false;

  // Check if kart is riding the raised floating pontoon shortcut deck beside the road.
  if (seg.isPontoonSpan && zone) {
    const side = seg.pontoonSide;
    const onPontoonBand = side > 0
      ? (kartX >= 0.86 && kartX <= 1.56)
      : (kartX <= -0.86 && kartX >= -1.56);
    if (onPontoonBand) {
      if (pontoonRaised || hasPontoonPlank) {
        return {
          kind: 'pontoon',
          zone,
          isWet: true,
          waterLevel,
          grip: 0.96,
          speedMult: 1.12,
          driftChargeMult: 1.28,
          sprayIntensity: 0.95,
        };
      }
      // Sunken pontoon -> deep canal water drag!
      return {
        kind: 'canal-water',
        zone,
        isWet: true,
        waterLevel: Math.max(0.35, waterLevel),
        grip: 0.58,
        speedMult: 0.52,
        driftChargeMult: 0.5,
        sprayIntensity: 1.0,
      };
    }
  }

  // Check if kart takes the dry culvert shortcut behind the breakable reed fence.
  if (seg.isCulvertSpan && zone) {
    const side = seg.culvertSide;
    const onCulvertBand = side > 0
      ? (kartX >= 0.88 && kartX <= 1.48)
      : (kartX <= -0.88 && kartX >= -1.48);
    if (onCulvertBand) {
      if (culvertDry) {
        return {
          kind: 'culvert',
          zone,
          isWet: false,
          waterLevel,
          grip: 1.04,
          speedMult: 1.09,
          driftChargeMult: 1.15,
          sprayIntensity: 0.0,
        };
      }
      return {
        kind: 'canal-water',
        zone,
        isWet: true,
        waterLevel,
        grip: 0.60,
        speedMult: 0.56,
        driftChargeMult: 0.5,
        sprayIntensity: 0.85,
      };
    }
  }

  // Main paved road surface (dry limestone asphalt vs slick flooded sluice deck).
  if (Math.abs(kartX) <= 1.02) {
    if (isWet) {
      return {
        kind: 'wet-road',
        zone,
        isWet: true,
        waterLevel,
        grip: 0.76,
        speedMult: 1.0,
        driftChargeMult: 1.46,
        sprayIntensity: 0.82,
      };
    }
    return {
      kind: 'dry-road',
      zone,
      isWet: false,
      waterLevel,
      grip: 1.02,
      speedMult: 1.0,
      driftChargeMult: 1.16,
      sprayIntensity: 0.0,
    };
  }

  // Temporary Pontoon Plank item lets the kart skim smoothly over any verge or canal bank.
  if (hasPontoonPlank) {
    return {
      kind: 'pontoon',
      zone,
      isWet,
      waterLevel,
      grip: 0.94,
      speedMult: 1.05,
      driftChargeMult: 1.1,
      sprayIntensity: isWet ? 0.6 : 0.1,
    };
  }

  // Canal edge on the sluice side outside road.
  if (zone && Math.sign(kartX) === zone.canalSide && waterLevel > 0.25) {
    return {
      kind: 'canal-water',
      zone,
      isWet: true,
      waterLevel,
      grip: 0.55,
      speedMult: 0.5,
      driftChargeMult: 0.4,
      sprayIntensity: 1.0,
    };
  }

  // Standard terrace grass / limestone verge drag.
  return {
    kind: 'grass',
    zone,
    isWet: false,
    waterLevel: 0,
    grip: 0.72,
    speedMult: 0.62,
    driftChargeMult: 0.5,
    sprayIntensity: 0.0,
  };
}

/** Check whether a kart's lateral position hits a sluice wheel trigger pad on this segment. */
export function evaluateSluiceWheelTrigger(track, sluiceSystem, kart, seg, stats = null) {
  if (!seg.hasWheelPad || seg.sluiceZoneId < 0) return null;
  if (kart.lastWheelZoneId === seg.sluiceZoneId && kart.wheelCooldown > 0) return null;

  if (Math.abs(kart.x - seg.wheelPadX) <= SLUICE_CONFIG.wheelPadWidth) {
    kart.lastWheelZoneId = seg.sluiceZoneId;
    kart.wheelCooldown = 2.6;
    if (kart.isPlayer && stats) {
      stats.sluiceWheelTriggers += 1;
    }
    return triggerSluiceGate(sluiceSystem, seg.sluiceZoneId, 'toggle', kart.isPlayer, stats);
  }
  return null;
}
