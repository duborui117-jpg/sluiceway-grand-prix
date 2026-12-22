// Comeback-weighted item arsenal for Sluiceway Grand Prix (12 original canal/workshop items).
// Handles crate pickup & respawn, roulette spin weighted by live race rank, deployed hazards
// (Copper Anchor, Soapstone Slick), aimed projectiles with readable pre-hit telegraph warnings
// (Echo Horn, Lantern Flare), sluice remote keys, and exact single-spin hit resolution.

import { ROAD_CONFIG, PHYSICS_CONFIG } from './config-palette-physics.js';
import { pickWeighted, clamp, wrapIndex } from './rng-seeded-deterministic.js';
import { triggerSluiceGate, floodAllSluiceGates } from './sluice-gates-flood-shortcut.js';

export const ITEMS_CATALOG = [
  { id: 'tailwind-bellows', name: 'Tailwind Bellows', shortName: 'BELLOWS', tag: 'BOOST', color: '#c48f3d', accent: '#efe0be', desc: 'Brass bellows jet burst forward', weights: { front: 3, mid: 14, back: 20 } },
  { id: 'pontoon-plank', name: 'Pontoon Plank', shortName: 'PONTOON', tag: 'BRIDGE', color: '#9e6c3d', accent: '#dec8a4', desc: 'Skim canals and verges at full pace for 5.5s', weights: { front: 6, mid: 12, back: 12 } },
  { id: 'sluice-key', name: 'Sluice Key', shortName: 'SLUICE KEY', tag: 'GATE', color: '#2f7880', accent: '#d9ebe5', desc: 'Flip nearest sluice gate remotely + short surge', weights: { front: 12, mid: 13, back: 8 } },
  { id: 'copper-anchor', name: 'Copper Anchor', shortName: 'ANCHOR', tag: 'TRAP', color: '#a35634', accent: '#e8c488', desc: 'Drop tethered copper anchor behind to spin pursuers once', weights: { front: 22, mid: 11, back: 2 } },
  { id: 'soapstone-slick', name: 'Soapstone Slick', shortName: 'SLICK', tag: 'TRAP', color: '#9aa49e', accent: '#f0ece1', desc: 'Lay chalky soapstone behind to break rivals traction', weights: { front: 20, mid: 10, back: 2 } },
  { id: 'kite-sail', name: 'Kite Sail', shortName: 'KITE SAIL', tag: 'GLIDE', color: '#d8c7a0', accent: '#b4593a', desc: 'Deploy linen sail to glide swiftly over wet basins & grass', weights: { front: 2, mid: 10, back: 18 } },
  { id: 'magnet-horseshoe', name: 'Magnet Horseshoe', shortName: 'MAGNET', tag: 'APEX', color: '#5c666d', accent: '#c7643b', desc: 'Auto-tracks the optimal worn racing line with speed bonus', weights: { front: 4, mid: 11, back: 14 } },
  { id: 'lantern-flare', name: 'Lantern Flare', shortName: 'FLARE', tag: 'DAZZLE', color: '#d1983f', accent: '#fff2cf', desc: 'Warm amber flare dazzles nearby rivals ahead', weights: { front: 7, mid: 10, back: 9 } },
  { id: 'sandbag-ballast', name: 'Sandbag Ballast', shortName: 'BALLAST', tag: 'GRIP', color: '#7d694b', accent: '#e6d8bc', desc: 'Iron-sand ballast grants max wet grip + spin shield for 6s', weights: { front: 18, mid: 10, back: 4 } },
  { id: 'spring-coil', name: 'Spring Coil', shortName: 'SPRING', tag: 'HOP', color: '#6b7e53', accent: '#e7d5a3', desc: 'Leaf-spring vault over anchors, slicks, and low fences', weights: { front: 11, mid: 10, back: 7 } },
  { id: 'echo-horn', name: 'Echo Horn', shortName: 'ECHO HORN', tag: 'BLAST', color: '#b66335', accent: '#f4e0b2', desc: 'Telegraphed brass horn wave spins the rival ahead once', weights: { front: 2, mid: 12, back: 17 } },
  { id: 'golden-valve', name: 'Golden Valve', shortName: 'GOLD VALVE', tag: 'SUPER', color: '#d4a33b', accent: '#fff4cf', desc: 'Floods all sluice gates into pontoons + long turbo shield', weights: { front: 0, mid: 3, back: 16 } },
];

export function getItemById(id) {
  return ITEMS_CATALOG.find((item) => item.id === id) || ITEMS_CATALOG[0];
}

/** Create runtime container for active hazards, projectiles, flares, and item particles. */
export function createItemSystem() {
  return {
    hazards: [],
    projectiles: [],
    nextEntityId: 1,
    flareBlindTimer: 0,
    incomingWarning: null,
  };
}

/** Draw an item weighted by live race rank (1..12) so back-of-pack racers earn strong comebacks. */
export function rollComebackItem(rank, gridSize, rng) {
  const ratio = clamp((rank - 1) / Math.max(1, gridSize - 1), 0, 1);
  const bucket = ratio < 0.28 ? 'front' : (ratio < 0.65 ? 'mid' : 'back');
  const entries = ITEMS_CATALOG.map((item) => ({
    item,
    weight: item.weights[bucket],
  }));
  return pickWeighted(entries, rng) || ITEMS_CATALOG[0];
}

/** Apply an exact single 360-degree spin to a kart, with grace immunity preventing any chain stun. */
export function applySingleSpinHit(kart, sourceLabel = 'HAZARD', audio = null) {
  if (kart.spinTimer > 0 || kart.spinGraceTimer > 0 || kart.shieldTimer > 0 || kart.zHeight > 52) {
    return false;
  }
  kart.spinTimer = PHYSICS_CONFIG.spinDuration;
  kart.spinGraceTimer = PHYSICS_CONFIG.spinDuration + PHYSICS_CONFIG.spinGraceDuration;
  kart.spinDirection = kart.x >= 0 ? -1 : 1;
  kart.speed *= 0.54;
  kart.drifting = false;
  kart.driftCharge = 0;
  kart.driftTier = 0;
  kart.lastHitLabel = sourceLabel;
  kart.spinCount += 1;
  if (audio && kart.isPlayer) {
    audio.playSpinHit();
  }
  return true;
}

/** Activate the kart's currently held item. Returns an event summary for HUD/audio/medals. */
export function activateHeldItem(state, kart) {
  if (!kart.heldItem || kart.rouletteTimer > 0) return null;
  const item = kart.heldItem;
  kart.heldItem = null;
  kart.itemCooldown = 1.25;

  const isPlayer = kart.isPlayer;
  const stats = isPlayer ? state.raceStats : null;
  if (stats) stats.itemsUsed += 1;

  const track = state.track;
  const segLen = ROAD_CONFIG.segmentLength;

  switch (item.id) {
    case 'tailwind-bellows': {
      kart.boostTimer = Math.max(kart.boostTimer, 1.9);
      kart.boostPower = Math.max(kart.boostPower, 1.32);
      if (isPlayer && state.audio) state.audio.playBoost(2);
      break;
    }
    case 'pontoon-plank': {
      kart.pontoonPlankTimer = 5.5;
      kart.boostTimer = Math.max(kart.boostTimer, 0.85);
      kart.boostPower = Math.max(kart.boostPower, 1.15);
      if (isPlayer && state.audio) state.audio.playWoodenClunk();
      break;
    }
    case 'sluice-key': {
      const targetZoneId = state.sluice.activeDecisionZoneId >= 0 ? state.sluice.activeDecisionZoneId : 0;
      triggerSluiceGate(state.sluice, targetZoneId, 'toggle', isPlayer, stats);
      kart.boostTimer = Math.max(kart.boostTimer, 1.0);
      kart.boostPower = Math.max(kart.boostPower, 1.18);
      if (isPlayer && state.audio) state.audio.playSluiceShift();
      break;
    }
    case 'copper-anchor': {
      const dropZ = (kart.z - segLen * 1.4 + track.trackLength) % track.trackLength;
      state.items.hazards.push({
        id: state.items.nextEntityId++,
        kind: 'copper-anchor',
        ownerId: kart.id,
        z: dropZ,
        x: kart.x,
        ttl: 26,
        radiusX: 0.25,
        radiusZ: 190,
      });
      if (isPlayer && state.audio) state.audio.playWoodenClunk();
      break;
    }
    case 'soapstone-slick': {
      const dropZ = (kart.z - segLen * 1.3 + track.trackLength) % track.trackLength;
      state.items.hazards.push({
        id: state.items.nextEntityId++,
        kind: 'soapstone-slick',
        ownerId: kart.id,
        z: dropZ,
        x: kart.x,
        ttl: 24,
        radiusX: 0.34,
        radiusZ: 240,
      });
      if (isPlayer && state.audio) state.audio.playWaterSplash();
      break;
    }
    case 'kite-sail': {
      kart.kiteSailTimer = 5.2;
      kart.boostTimer = Math.max(kart.boostTimer, 1.4);
      kart.boostPower = Math.max(kart.boostPower, 1.24);
      if (stats) stats.usedKiteSail = true;
      if (isPlayer && state.audio) state.audio.playBoost(1);
      break;
    }
    case 'magnet-horseshoe': {
      kart.magnetTimer = 5.4;
      kart.boostTimer = Math.max(kart.boostTimer, 1.15);
      kart.boostPower = Math.max(kart.boostPower, 1.20);
      if (stats) stats.usedMagnet = true;
      if (isPlayer && state.audio) state.audio.playChime(520);
      break;
    }
    case 'lantern-flare': {
      const target = findNearestKartAhead(state, kart, 18);
      state.items.projectiles.push({
        id: state.items.nextEntityId++,
        kind: 'lantern-flare',
        ownerId: kart.id,
        targetId: target ? target.id : null,
        z: (kart.z + segLen * 1.4) % track.trackLength,
        x: kart.x,
        speed: Math.max(kart.speed + 1600, 4500),
        ttl: 3.4,
        telegraphTimer: 0.65,
      });
      if (isPlayer && state.audio) state.audio.playChime(660);
      break;
    }
    case 'sandbag-ballast': {
      kart.shieldTimer = 6.0;
      kart.ballastTimer = 6.0;
      if (isPlayer && state.audio) state.audio.playWoodenClunk();
      break;
    }
    case 'spring-coil': {
      kart.zVelocity = PHYSICS_CONFIG.springHopVelocity;
      kart.zHeight = Math.max(kart.zHeight, 4);
      kart.boostTimer = Math.max(kart.boostTimer, 0.8);
      kart.boostPower = Math.max(kart.boostPower, 1.18);
      if (stats) stats.usedSpringCoil = true;
      if (isPlayer && state.audio) state.audio.playWoodenClunk();
      break;
    }
    case 'echo-horn': {
      const target = findNearestKartAhead(state, kart, 26);
      state.items.projectiles.push({
        id: state.items.nextEntityId++,
        kind: 'echo-horn',
        ownerId: kart.id,
        targetId: target ? target.id : null,
        z: (kart.z + segLen * 1.5) % track.trackLength,
        x: kart.x,
        speed: Math.max(kart.speed + 1750, 4750),
        ttl: 4.2,
        telegraphTimer: 0.85,
      });
      if (isPlayer && state.audio) state.audio.playHornBlast();
      break;
    }
    case 'golden-valve': {
      floodAllSluiceGates(state.sluice);
      kart.boostTimer = Math.max(kart.boostTimer, 3.6);
      kart.boostPower = Math.max(kart.boostPower, 1.38);
      kart.shieldTimer = Math.max(kart.shieldTimer, 4.5);
      kart.pontoonPlankTimer = Math.max(kart.pontoonPlankTimer, 4.5);
      if (stats) stats.usedGoldenValve = true;
      if (isPlayer && state.audio) {
        state.audio.playSluiceShift();
        state.audio.playBoost(3);
      }
      break;
    }
    default:
      break;
  }

  return item;
}

/** Find the closest kart ahead within maxSegs segments along the loop. */
function findNearestKartAhead(state, shooter, maxSegs) {
  const trackLen = state.track.trackLength;
  const maxDist = maxSegs * ROAD_CONFIG.segmentLength;
  let best = null;
  let bestDist = Infinity;

  for (let i = 0; i < state.karts.length; i += 1) {
    const other = state.karts[i];
    if (other.id === shooter.id || other.finished) continue;
    const dz = (other.z - shooter.z + trackLen) % trackLen;
    if (dz > 120 && dz < maxDist && dz < bestDist) {
      bestDist = dz;
      best = other;
    }
  }
  return best;
}

/** Update crates, item roulettes, deployed hazards, projectiles, and pre-hit warnings. */
export function updateItemSystem(state, dt) {
  const track = state.track;
  const trackLen = track.trackLength;
  const segLen = ROAD_CONFIG.segmentLength;
  const itemSys = state.items;

  if (itemSys.flareBlindTimer > 0) {
    itemSys.flareBlindTimer = Math.max(0, itemSys.flareBlindTimer - dt);
  }

  // Respawn picked-up crates smoothly after 6.5 seconds.
  for (let r = 0; r < track.crateRows.length; r += 1) {
    const row = track.crateRows[r];
    for (let c = 0; c < row.crates.length; c += 1) {
      const crate = row.crates[c];
      crate.bobPhase += dt * 3.1;
      if (!crate.active) {
        crate.respawnTimer -= dt;
        if (crate.respawnTimer <= 0) {
          crate.active = true;
          crate.respawnTimer = 0;
        }
      }
    }
  }

  // Check crate pickups and advance item roulettes for every kart.
  for (let i = 0; i < state.karts.length; i += 1) {
    const kart = state.karts[i];
    if (kart.itemCooldown > 0) kart.itemCooldown = Math.max(0, kart.itemCooldown - dt);

    if (kart.rouletteTimer > 0) {
      kart.rouletteTimer -= dt;
      kart.rouletteCycle = (kart.rouletteCycle + dt * 16) % ITEMS_CATALOG.length;
      if (kart.rouletteTimer <= 0) {
        kart.rouletteTimer = 0;
        kart.heldItem = rollComebackItem(kart.rank, state.karts.length, state.rng);
        if (kart.isPlayer && state.audio) {
          state.audio.playChime(740);
        }
      }
    }

    if (!kart.heldItem && kart.rouletteTimer <= 0 && !kart.finished) {
      const kartSeg = wrapIndex(Math.floor(kart.z / segLen), track.totalSegments);
      for (let r = 0; r < track.crateRows.length; r += 1) {
        const row = track.crateRows[r];
        const segDelta = Math.abs(row.segIndex - kartSeg);
        if (segDelta <= 1 || segDelta >= track.totalSegments - 1) {
          for (let c = 0; c < row.crates.length; c += 1) {
            const crate = row.crates[c];
            if (!crate.active) continue;
            if (Math.abs(kart.x - crate.x) < 0.28) {
              crate.active = false;
              crate.respawnTimer = 6.5;
              kart.rouletteTimer = kart.isPlayer ? 0.85 : 0.45;
              if (kart.isPlayer) {
                state.raceStats.cratesCollected += 1;
                if (state.audio) state.audio.playChime(580);
              }
              break;
            }
          }
        }
      }
    }
  }

  // Update hazards and check kart collisions.
  for (let h = itemSys.hazards.length - 1; h >= 0; h -= 1) {
    const haz = itemSys.hazards[h];
    haz.ttl -= dt;
    if (haz.ttl <= 0) {
      itemSys.hazards.splice(h, 1);
      continue;
    }

    let consumed = false;
    for (let k = 0; k < state.karts.length; k += 1) {
      const kart = state.karts[k];
      if (kart.id === haz.ownerId && haz.ttl > 24.5) continue;
      const dz = Math.abs(shortestWrappedDelta(kart.z, haz.z, trackLen));
      if (dz <= haz.radiusZ && Math.abs(kart.x - haz.x) <= haz.radiusX) {
        if (kart.zHeight > 45) continue; // Hopped cleanly over the hazard!
        if (haz.kind === 'copper-anchor') {
          const spun = applySingleSpinHit(kart, 'COPPER ANCHOR', state.audio);
          if (spun && haz.ownerId === state.player.id) {
            state.raceStats.anchorHits += 1;
          }
          consumed = true;
          break;
        }
        if (haz.kind === 'soapstone-slick') {
          if (kart.shieldTimer <= 0) {
            kart.slickSlideTimer = 1.1;
            kart.speed *= 0.82;
            kart.x += (kart.x >= haz.x ? 1 : -1) * 0.14;
            if (kart.isPlayer && state.audio) state.audio.playWaterSplash();
          }
          consumed = true;
          break;
        }
      }
    }
    if (consumed) {
      itemSys.hazards.splice(h, 1);
    }
  }

  // Update incoming projectiles and compute readable player incoming warning.
  let bestPlayerWarning = null;
  for (let p = itemSys.projectiles.length - 1; p >= 0; p -= 1) {
    const proj = itemSys.projectiles[p];
    proj.ttl -= dt;
    if (proj.ttl <= 0) {
      itemSys.projectiles.splice(p, 1);
      continue;
    }

    proj.z = (proj.z + proj.speed * dt) % trackLen;
    const target = state.karts.find((k) => k.id === proj.targetId);
    if (target) {
      proj.x += clamp(target.x - proj.x, -2.4 * dt, 2.4 * dt);
    }

    // Track incoming warning for the player before projectile impacts.
    if (proj.ownerId !== state.player.id) {
      const distToPlayer = shortestWrappedDelta(state.player.z, proj.z, trackLen);
      if (distToPlayer > 0 && distToPlayer < segLen * 22) {
        const urgency = 1 - clamp(distToPlayer / (segLen * 22), 0, 1);
        if (!bestPlayerWarning || urgency > bestPlayerWarning.urgency) {
          bestPlayerWarning = {
            kind: proj.kind,
            label: proj.kind === 'echo-horn' ? 'INCOMING · ECHO HORN' : 'INCOMING · LANTERN FLARE',
            urgency,
            side: clamp(proj.x - state.player.x, -1, 1),
            distanceMeters: Math.max(2, Math.round(distToPlayer / 24)),
          };
        }
      }
    }

    let hit = false;
    for (let k = 0; k < state.karts.length; k += 1) {
      const kart = state.karts[k];
      if (kart.id === proj.ownerId) continue;
      const dz = Math.abs(shortestWrappedDelta(kart.z, proj.z, trackLen));
      if (dz < 210 && Math.abs(kart.x - proj.x) < 0.34) {
        if (proj.kind === 'echo-horn') {
          const spun = applySingleSpinHit(kart, 'ECHO HORN', state.audio);
          if (spun && proj.ownerId === state.player.id) {
            state.raceStats.hornHits += 1;
          }
        } else if (proj.kind === 'lantern-flare') {
          if (kart.isPlayer && kart.shieldTimer <= 0) {
            itemSys.flareBlindTimer = 1.6;
          } else if (!kart.isPlayer && kart.shieldTimer <= 0) {
            kart.speed *= 0.78;
            kart.dazzleTimer = 1.8;
          }
        }
        hit = true;
        break;
      }
    }
    if (hit) {
      itemSys.projectiles.splice(p, 1);
    }
  }

  itemSys.incomingWarning = bestPlayerWarning;
}

export function shortestWrappedDelta(a, b, period) {
  let d = (a - b) % period;
  if (d > period * 0.5) d -= period;
  if (d < -period * 0.5) d += period;
  return d;
}
