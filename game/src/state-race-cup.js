// Central race, 20-round Grand Sluice Cup campaign, 60-medal evaluation,
// and live standings orchestrator for Sluiceway Grand Prix.

import { SCREEN_MODES, PHYSICS_CONFIG, CUP_POINTS_TABLE, VIEWPORT } from './config-palette-physics.js';
import {
  CIRCUITS_CATALOG,
  DRIVERS_CATALOG,
  CUP_ROUNDS_CATALOG,
  MEDALS_CATALOG,
  getKartById,
} from './catalog-24-circuits-144-corners.js';
import { createSeededRng } from './rng-seeded-deterministic.js';
import { buildTrackFromCircuit } from './track-generator-seeded-splines.js';
import { createSluiceSystem, updateSluiceSystem } from './sluice-gates-flood-shortcut.js';
import { createItemSystem, updateItemSystem, getItemById } from './items-comeback-arsenal.js';
import { createKartEntity, stepKartPhysics, resolveKartCollisions } from './kart-physics-drift-boost.js';
import { updateRivalAI } from './rival-ai-racing-line.js';

/** Build initial game state ready to play immediately on frame 1 (no blocking modal). */
export function createGameState(seed = 1, audio = null) {
  // Precompute lightweight minimap spline outlines for all 24 circuits for the Atlas screen.
  const atlasOutlines = CIRCUITS_CATALOG.map((circuit) => {
    const previewTrack = buildTrackFromCircuit(circuit, 0, circuit.defaultSeason, seed);
    return previewTrack.minimapPoints;
  });

  // 12 drivers competing in the 20-round Grand Sluice Cup.
  const cupStandings = [];
  for (let i = 0; i < PHYSICS_CONFIG.gridSize; i += 1) {
    cupStandings.push({ driverIndex: i, points: 0, wins: 0 });
  }

  const state = {
    seed,
    rng: createSeededRng(seed),
    audio,
    audioMuted: false,
    screen: SCREEN_MODES.RACE,
    selectedCircuitIndex: 0,
    selectedDirectionIndex: 0,
    selectedSeasonIndex: 0,
    selectedDriverIndex: 0,
    atlasOutlines,
    completedCircuits: new Set(),
    usedKartIds: new Set([DRIVERS_CATALOG[0].kartId]),
    unlockedMedals: new Set(),
    cup: {
      currentRound: 0,
      winStreak: 0,
      standings: cupStandings,
      inCupMode: true,
    },
    track: null,
    sluice: null,
    items: null,
    karts: [],
    player: null,
    raceTime: 0,
    skyScroll: 0,
    raceFinishedRecorded: false,
    lastFinishResult: null,
    raceStats: createFreshRaceStats(),
    particles: [],
    confetti: [],
  };

  startRace(state, {
    circuitIndex: 0,
    directionIndex: 0,
    seasonIndex: 0,
    inCupMode: true,
  });

  return state;
}

export function createFreshRaceStats() {
  return {
    driftBoosts: 0,
    tier2Boosts: 0,
    tier3Boosts: 0,
    wetTier3Boost: false,
    dryDriftBoosts: 0,
    pontoonsUsed: 0,
    culvertsUsed: 0,
    sluiceDecisions: 0,
    sluicesOpened: 0,
    sluicesDrained: 0,
    sluiceWheelTriggers: 0,
    cratesCollected: 0,
    itemsUsed: 0,
    anchorHits: 0,
    hornHits: 0,
    usedGoldenValve: false,
    usedKiteSail: false,
    usedSpringCoil: false,
    usedMagnet: false,
    peakSpeedKmh: 0,
    offTrackSeconds: 0,
    lapsLed: 0,
    lowestRankReached: 1,
    finishedUnderBoost: false,
    finishedWithFlood: false,
    finishedAllDry: false,
  };
}

/** Initialize a fresh 3-lap race on any circuit / direction / season variant. */
export function startRace(state, opts = {}) {
  const circuitIndex = opts.circuitIndex ?? state.selectedCircuitIndex;
  const directionIndex = opts.directionIndex ?? state.selectedDirectionIndex;
  const seasonIndex = opts.seasonIndex ?? state.selectedSeasonIndex;
  const inCupMode = opts.inCupMode ?? state.cup.inCupMode;

  state.selectedCircuitIndex = circuitIndex;
  state.selectedDirectionIndex = directionIndex;
  state.selectedSeasonIndex = seasonIndex;
  state.cup.inCupMode = inCupMode;

  const circuit = CIRCUITS_CATALOG[circuitIndex % CIRCUITS_CATALOG.length];
  const raceSeed = `${state.seed}-${circuit.id}-${directionIndex}-${seasonIndex}`;
  state.rng = createSeededRng(raceSeed);
  state.track = buildTrackFromCircuit(circuit, directionIndex, seasonIndex, state.seed);
  state.sluice = createSluiceSystem(state.track);
  state.items = createItemSystem();
  state.raceTime = 0;
  state.skyScroll = 0;
  state.raceFinishedRecorded = false;
  state.lastFinishResult = null;
  state.raceStats = createFreshRaceStats();
  state.particles = [];
  state.confetti = [];
  state.screen = SCREEN_MODES.RACE;

  // Assemble the 12-kart grid (player starts P8 on grid for instant exciting overtaking, or P4 on cup opening).
  const rosterIndices = buildGridRoster(state.selectedDriverIndex);
  const karts = [];
  const playerSlot = 7;

  let rosterPtr = 0;
  for (let gridPos = 0; gridPos < PHYSICS_CONFIG.gridSize; gridPos += 1) {
    const isPlayer = gridPos === playerSlot;
    const driverIdx = isPlayer ? state.selectedDriverIndex : rosterIndices[rosterPtr++];
    const driver = DRIVERS_CATALOG[driverIdx];
    const kartSpec = getKartById(driver.kartId);
    const kart = createKartEntity(gridPos, driver, kartSpec, isPlayer, state.track.trackLength);
    // Give player a starter Tailwind Bellows on frame 1 so the kart rack & item button feel immediately alive!
    if (isPlayer) {
      kart.heldItem = getItemById('tailwind-bellows');
      state.usedKartIds.add(kartSpec.id);
    }
    karts.push(kart);
  }

  state.karts = karts;
  state.player = karts[playerSlot];
  updateRaceRankings(state);
}

function buildGridRoster(playerDriverIndex) {
  const rivals = [];
  for (let i = 0; i < DRIVERS_CATALOG.length; i += 1) {
    if (i !== playerDriverIndex) rivals.push(i);
  }
  return rivals.slice(0, PHYSICS_CONFIG.gridSize - 1);
}

/** Step one fixed physics tick (1/60s) of the active race. */
export function stepRaceSimulation(state, playerControls, dt) {
  if (state.screen !== SCREEN_MODES.RACE && state.screen !== SCREEN_MODES.PODIUM) return;

  state.raceTime += dt;
  const player = state.player;
  const track = state.track;

  // Update sluice gate water levels, pontoons, and decision card proximity.
  const playerSegIdx = Math.floor(player.z / 200) % track.totalSegments;
  updateSluiceSystem(state.sluice, track, playerSegIdx, dt);

  // Step player kart (switches to gentle victory cruise autopilot once player finishes).
  const pCtrl = player.finished ? updateRivalAI(state, player, dt) : playerControls;
  stepKartPhysics(state, player, pCtrl, dt);

  // Step all 11 rival karts.
  for (let i = 0; i < state.karts.length; i += 1) {
    const kart = state.karts[i];
    if (kart.isPlayer) continue;
    const aiCtrl = updateRivalAI(state, kart, dt);
    stepKartPhysics(state, kart, aiCtrl, dt);
  }

  // Kart-to-kart collisions & item system updates.
  resolveKartCollisions(state);
  updateItemSystem(state, dt);
  updateRaceRankings(state);

  // Scroll panoramic sky smoothly with corner curvature & player speed.
  const seg = track.segments[((playerSegIdx % track.totalSegments) + track.totalSegments) % track.totalSegments];
  state.skyScroll += seg.curve * (player.speed / PHYSICS_CONFIG.maxBaseSpeed) * 240 * dt;

  // Track lowest rank reached for comeback medal detection.
  if (player.rank > state.raceStats.lowestRankReached) {
    state.raceStats.lowestRankReached = player.rank;
  }

  // Trigger finish celebration & podium debrief as soon as player crosses Lap 3 finish line!
  if (player.finished && !state.raceFinishedRecorded) {
    recordRaceFinish(state);
  }

  // Animate finish confetti petals while on podium celebration.
  if (state.confetti.length > 0) {
    for (let i = 0; i < state.confetti.length; i += 1) {
      const c = state.confetti[i];
      c.y += c.vy * dt;
      c.x += Math.sin(state.raceTime * 3 + c.phase) * 38 * dt;
      c.rot += c.vr * dt;
      if (c.y > VIEWPORT.dashboardTopY + 12) {
        c.y = -16;
        c.x = (c.x + 173) % VIEWPORT.width;
      }
    }
  }
}

/** Sort all 12 karts by monotonic totalProgress and update live 1..12 ranks. */
export function updateRaceRankings(state) {
  const sorted = [...state.karts].sort((a, b) => b.totalProgress - a.totalProgress);
  for (let i = 0; i < sorted.length; i += 1) {
    sorted[i].rank = i + 1;
  }
  return sorted;
}

/** Record race completion, award Cup points, evaluate all 60 medals/feats, and spawn confetti. */
export function recordRaceFinish(state) {
  state.raceFinishedRecorded = true;
  const sorted = updateRaceRankings(state);
  const player = state.player;
  const rank = player.rank;
  const pointsEarned = CUP_POINTS_TABLE[rank - 1] ?? 0;

  state.completedCircuits.add(state.track.circuit.id);

  // Update 12-driver Grand Sluice Cup championship table.
  if (state.cup.inCupMode) {
    for (let i = 0; i < sorted.length; i += 1) {
      const k = sorted[i];
      const driverIdx = DRIVERS_CATALOG.findIndex((d) => d.id === k.driver.id);
      const pts = CUP_POINTS_TABLE[i] ?? 0;
      let row = state.cup.standings.find((s) => s.driverIndex === driverIdx);
      if (!row) {
        row = { driverIndex: driverIdx, points: 0, wins: 0 };
        state.cup.standings.push(row);
      }
      row.points += pts;
      if (i === 0) row.wins += 1;
    }
    if (rank === 1) state.cup.winStreak += 1;
    else state.cup.winStreak = 0;
  }

  const newMedals = evaluateMedalsAndFeats(state, sorted);

  state.lastFinishResult = {
    rank,
    raceTime: player.finishTime || state.raceTime,
    bestLap: player.bestLapTime,
    pointsEarned,
    newMedals,
    topThree: sorted.slice(0, 3),
  };

  spawnFinishConfetti(state);
  state.screen = SCREEN_MODES.PODIUM;
}

/** Advance campaign to the next round of the 20-round Grand Sluice Cup. */
export function advanceCupRound(state) {
  state.cup.currentRound = (state.cup.currentRound + 1) % CUP_ROUNDS_CATALOG.length;
  const next = CUP_ROUNDS_CATALOG[state.cup.currentRound];
  startRace(state, {
    circuitIndex: next.circuitIndex,
    directionIndex: next.directionIndex,
    seasonIndex: next.seasonIndex,
    inCupMode: true,
  });
}

/** Spawn warm natural terracotta/cream/gold/teal confetti petals celebrating a race finish. */
export function spawnFinishConfetti(state) {
  const colors = ['#c99b49', '#b9593a', '#f3ead6', '#3d878d', '#6e8c5a'];
  state.confetti = [];
  for (let i = 0; i < 64; i += 1) {
    state.confetti.push({
      x: state.rng.range(20, VIEWPORT.width - 20),
      y: state.rng.range(-40, VIEWPORT.dashboardTopY - 40),
      w: state.rng.range(7, 13),
      h: state.rng.range(4, 8),
      vy: state.rng.range(52, 118),
      rot: state.rng.range(0, Math.PI * 2),
      vr: state.rng.range(-4, 4),
      phase: state.rng.range(0, Math.PI * 2),
      color: colors[i % colors.length],
    });
  }
}

/** Evaluate all 60 catalog medals/feats against real race telemetry & campaign state. */
export function evaluateMedalsAndFeats(state, sortedKarts) {
  const newlyUnlocked = [];
  const unlock = (id) => {
    if (state.unlockedMedals.has(id)) return;
    const med = MEDALS_CATALOG.find((m) => m.id === id);
    if (med) {
      state.unlockedMedals.add(id);
      newlyUnlocked.push(med);
    }
  };

  const p = state.player;
  const st = state.raceStats;
  const par = state.track.circuit.parTimeSec;
  const finishTime = p.finishTime || state.raceTime;
  const runnerUp = sortedKarts[1];
  const winMargin = runnerUp && runnerUp.finished ? (runnerUp.finishTime - finishTime) : 2.5;

  // Speed & Victories
  unlock('first-finish');
  if (p.rank === 1) unlock('first-victory');
  if (p.rank <= 3) unlock('podium-finish');
  if (finishTime <= par) unlock('under-par');
  if (finishTime <= par - 5) unlock('five-seconds-under');
  if (st.lapsLed >= PHYSICS_CONFIG.totalLaps) unlock('clean-sweep-laps');
  if (p.rank === 1 && winMargin > 0 && winMargin <= 1.2) unlock('photo-finish');
  if (p.rank === 1 && winMargin >= 4.0) unlock('dominant-win');
  if (p.bestLapTime <= 25.0) unlock('sub-25-lap');
  if (st.peakSpeedKmh >= 135) unlock('top-speed-surge');

  // Drift Craft
  if (st.driftBoosts >= 1) unlock('first-drift-boost');
  if (st.tier2Boosts >= 1) unlock('tier2-boost');
  if (st.tier3Boosts >= 1) unlock('tier3-boost');
  if (st.driftBoosts >= 5) unlock('five-drifts-race');
  if (st.driftBoosts >= 10) unlock('ten-drifts-race');
  if (st.wetTier3Boost) unlock('wet-drift-tier3');
  if (st.dryDriftBoosts >= 4) unlock('dry-drift-master');
  if (p.visitedCorners.size >= 6) unlock('corner-collector');
  if (st.finishedUnderBoost) unlock('boost-finish');
  if (st.offTrackSeconds <= 1.2) unlock('zero-offtrack');

  // Sluicecraft & Shortcuts
  if (st.sluicesOpened >= 1) unlock('open-sluice-once');
  if (st.sluicesDrained >= 1) unlock('drain-sluice-once');
  if (st.pontoonsUsed >= 1) unlock('pontoon-cross');
  if (st.pontoonsUsed >= 3) unlock('three-pontoons');
  if (st.culvertsUsed >= 1) unlock('culvert-break');
  if (st.pontoonsUsed >= 1 && st.culvertsUsed >= 1) unlock('both-shortcuts');
  if (st.sluiceDecisions >= 3) unlock('sluice-decision-3');
  if (st.sluiceWheelTriggers >= 1) unlock('sluice-wheel-hit');
  if (p.rank === 1 && st.finishedWithFlood) unlock('wet-victory');
  if (p.rank === 1 && st.finishedAllDry) unlock('dry-victory');

  // Comeback Arsenal / Items
  if (st.cratesCollected >= 1) unlock('first-crate');
  if (st.itemsUsed >= 5) unlock('use-5-items');
  if (st.anchorHits >= 1) unlock('anchor-hit');
  if (st.hornHits >= 1) unlock('horn-hit');
  if (st.usedGoldenValve) unlock('golden-valve-use');
  if (st.usedKiteSail) unlock('kite-glide');
  if (st.usedSpringCoil) unlock('spring-dodge');
  if (st.usedMagnet) unlock('magnet-apex');
  if (st.lowestRankReached >= 8 && p.rank <= 3) unlock('comeback-podium');
  if (p.spinCount === 0) unlock('untouched-race');

  // Cup Progression
  const playerCupRow = state.cup.standings.find((s) => s.driverIndex === state.selectedDriverIndex);
  const cupPts = playerCupRow ? playerCupRow.points : 0;
  const cupTableSorted = [...state.cup.standings].sort((a, b) => b.points - a.points);
  const cupLead = cupTableSorted[0]?.driverIndex === state.selectedDriverIndex;

  if (state.cup.inCupMode) {
    unlock('cup-round-1');
    if (state.cup.currentRound >= 4) unlock('cup-round-5');
    if (state.cup.currentRound >= 9) unlock('cup-round-10');
    if (state.cup.currentRound >= 14) unlock('cup-round-15');
    if (state.cup.currentRound >= 19 && cupLead) unlock('cup-champion');
    if (cupPts >= 50) unlock('cup-50-pts');
    if (cupPts >= 120) unlock('cup-120-pts');
    if (state.cup.winStreak >= 2) unlock('cup-win-streak-2');
    if (state.cup.winStreak >= 4) unlock('cup-win-streak-4');
    if (cupLead && cupPts > 0) unlock('cup-lead-table');
  }

  // Atlas & Exploration
  const seasonId = state.track.palette.id;
  if (seasonId === 'spring') unlock('spring-racer');
  if (seasonId === 'summer') unlock('summer-racer');
  if (seasonId === 'autumn') unlock('autumn-racer');
  if (seasonId === 'winter') unlock('winter-racer');
  if (state.track.reverse && p.rank === 1) unlock('reverse-win');
  if (state.completedCircuits.size >= 3) unlock('three-circuits');
  if (state.completedCircuits.size >= 8) unlock('eight-circuits');
  if (state.completedCircuits.size >= 16) unlock('sixteen-circuits');
  if (state.completedCircuits.size >= 24) unlock('all-24-circuits');
  if (state.usedKartIds.size >= 3) unlock('three-karts');

  return newlyUnlocked;
}
