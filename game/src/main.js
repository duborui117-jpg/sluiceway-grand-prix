// Entry point & main loop for Sluiceway Grand Prix.
// Bootstraps the 1280x800 Canvas 2D renderer, soft procedural audio, keyboard/mouse input,
// deterministic ?shot= preview states, and fixed-timestep 60Hz racing simulation.

import { VIEWPORT, SCREEN_MODES, PHYSICS_CONFIG } from './config-palette-physics.js';
import { CUP_ROUNDS_CATALOG, DRIVERS_CATALOG } from './catalog-24-circuits-144-corners.js';
import { createAudioEngine } from './audio-soft-foley.js';
import { createInputController } from './input-keyboard-mouse.js';
import { createGameState, startRace, stepRaceSimulation, advanceCupRound } from './state-race-cup.js';
import { chooseSluiceDecision } from './sluice-gates-flood-shortcut.js';
import { activateHeldItem } from './items-comeback-arsenal.js';
import { renderPseudo3DRoad } from './render-pseudo3d-road.js';
import { renderTrackSpritesAndKarts } from './render-karts-items-scenery.js';
import { renderRaceHUD } from './render-hud-gauges-decision.js';
import {
  renderAtlasScreen,
  renderCupStandingsScreen,
  renderPodiumOverlay,
  renderPauseOverlay,
  renderHelpOverlay,
} from './render-screens-atlas-podium.js';
import { parseShotQuery, applyDeterministicShotState } from './shots.js';

function bootSluicewayGrandPrix() {
  const canvas = document.getElementById('game');
  const statusEl = document.getElementById('status');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Responsive crisp 1280x800 fit maintaining exact 16:10 aspect ratio on any desktop window.
  function fitCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = VIEWPORT.width * dpr;
    canvas.height = VIEWPORT.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const scale = Math.min(vw / VIEWPORT.width, vh / VIEWPORT.height);
    canvas.style.width = `${Math.floor(VIEWPORT.width * scale)}px`;
    canvas.style.height = `${Math.floor(VIEWPORT.height * scale)}px`;
  }
  fitCanvas();
  window.addEventListener('resize', fitCanvas);

  const query = parseShotQuery(window.location.search);
  const audio = createAudioEngine();
  const state = createGameState(query.seed, audio);
  const isShotMode = Boolean(query.shot && applyDeterministicShotState(state, query.shot));

  function announce(message) {
    if (statusEl) statusEl.textContent = message;
  }

  function handleAction(actionId) {
    if (actionId === 'audio-unlock') {
      audio.unlock();
      return;
    }

    audio.unlock();

    if (actionId === 'toggle-mute') {
      state.audioMuted = !state.audioMuted;
      audio.setMuted(state.audioMuted);
      announce(state.audioMuted ? 'Audio muted' : 'Audio enabled');
      return;
    }

    if (actionId === 'decision-1' && state.screen === SCREEN_MODES.RACE) {
      const res = chooseSluiceDecision(state.sluice, 1, state.raceStats);
      if (res) {
        audio.playSluiceShift();
        announce('Sluice gate opened: pontoon shortcut raised');
      }
      return;
    }

    if (actionId === 'decision-2' && state.screen === SCREEN_MODES.RACE) {
      const res = chooseSluiceDecision(state.sluice, 2, state.raceStats);
      if (res) {
        audio.playWoodenClunk();
        announce('Channel drained: dry grip line active');
      }
      return;
    }

    if (actionId === 'use-item' && state.screen === SCREEN_MODES.RACE) {
      const used = activateHeldItem(state, state.player);
      if (used) announce(`Used ${used.name}`);
      return;
    }

    if (actionId === 'tab-atlas' || actionId === 'toggle-atlas' || actionId === 'pause-atlas' || actionId === 'podium-atlas') {
      state.screen = state.screen === SCREEN_MODES.ATLAS ? SCREEN_MODES.RACE : SCREEN_MODES.ATLAS;
      return;
    }

    if (actionId === 'tab-cup' || actionId === 'toggle-cup') {
      state.screen = state.screen === SCREEN_MODES.CUP ? SCREEN_MODES.RACE : SCREEN_MODES.CUP;
      return;
    }

    if (actionId === 'tab-help' || actionId === 'toggle-help') {
      state.screen = state.screen === SCREEN_MODES.HELP ? SCREEN_MODES.RACE : SCREEN_MODES.HELP;
      return;
    }

    if (actionId === 'toggle-pause' || actionId === 'pause-resume') {
      if (state.screen === SCREEN_MODES.RACE) state.screen = SCREEN_MODES.PAUSE;
      else if (state.screen === SCREEN_MODES.PAUSE || state.screen === SCREEN_MODES.HELP) {
        state.screen = SCREEN_MODES.RACE;
      }
      return;
    }

    if (actionId === 'help-close' || actionId === 'atlas-close' || actionId === 'cup-close') {
      state.screen = SCREEN_MODES.RACE;
      return;
    }

    if (actionId === 'restart-race' || actionId === 'pause-restart' || actionId === 'podium-restart') {
      startRace(state, {
        circuitIndex: state.selectedCircuitIndex,
        directionIndex: state.selectedDirectionIndex,
        seasonIndex: state.selectedSeasonIndex,
        inCupMode: state.cup.inCupMode,
      });
      announce('Race restarted');
      return;
    }

    if (actionId === 'podium-next-cup' || actionId === 'cup-play-next' || actionId === 'atlas-start-cup') {
      if (actionId === 'podium-next-cup') {
        advanceCupRound(state);
      } else {
        const rd = CUP_ROUNDS_CATALOG[state.cup.currentRound] || CUP_ROUNDS_CATALOG[0];
        startRace(state, {
          circuitIndex: rd.circuitIndex,
          directionIndex: rd.directionIndex,
          seasonIndex: rd.seasonIndex,
          inCupMode: true,
        });
      }
      announce(`Started Cup Round ${state.cup.currentRound + 1}`);
      return;
    }

    if (actionId === 'atlas-launch-race') {
      startRace(state, {
        circuitIndex: state.selectedCircuitIndex,
        directionIndex: state.selectedDirectionIndex,
        seasonIndex: state.selectedSeasonIndex,
        inCupMode: false,
      });
      announce(`Racing ${state.track.circuit.name}`);
      return;
    }

    if (actionId === 'confirm-primary') {
      if (state.screen === SCREEN_MODES.PODIUM) {
        advanceCupRound(state);
      } else if (state.screen === SCREEN_MODES.ATLAS) {
        startRace(state, {
          circuitIndex: state.selectedCircuitIndex,
          directionIndex: state.selectedDirectionIndex,
          seasonIndex: state.selectedSeasonIndex,
          inCupMode: false,
        });
      } else if (state.screen === SCREEN_MODES.PAUSE) {
        state.screen = SCREEN_MODES.RACE;
      }
      return;
    }

    // Atlas selector clicks (circuits, seasons, directions, drivers).
    if (actionId.startsWith('atlas-circuit-')) {
      const idx = Number(actionId.slice('atlas-circuit-'.length));
      if (Number.isInteger(idx)) state.selectedCircuitIndex = idx;
      audio.playChime(520);
    } else if (actionId.startsWith('atlas-season-')) {
      const idx = Number(actionId.slice('atlas-season-'.length));
      if (Number.isInteger(idx)) state.selectedSeasonIndex = idx;
      audio.playChime(580);
    } else if (actionId.startsWith('atlas-dir-')) {
      const idx = Number(actionId.slice('atlas-dir-'.length));
      if (Number.isInteger(idx)) state.selectedDirectionIndex = idx;
      audio.playChime(620);
    } else if (actionId.startsWith('atlas-driver-')) {
      const idx = Number(actionId.slice('atlas-driver-'.length));
      if (Number.isInteger(idx) && idx >= 0 && idx < DRIVERS_CATALOG.length) {
        state.selectedDriverIndex = idx;
        state.usedKartIds.add(DRIVERS_CATALOG[idx].kartId);
      }
      audio.playChime(660);
    }
  }

  const input = createInputController(canvas, handleAction);

  function renderFrame() {
    ctx.clearRect(0, 0, VIEWPORT.width, VIEWPORT.height);
    let hitTargets = [];

    if (state.screen === SCREEN_MODES.ATLAS) {
      hitTargets = renderAtlasScreen(ctx, state);
    } else if (state.screen === SCREEN_MODES.CUP) {
      hitTargets = renderCupStandingsScreen(ctx, state);
    } else {
      // Live pseudo-3D world + sprites + HUD beneath any overlay.
      const roadFrame = renderPseudo3DRoad(ctx, state);
      renderTrackSpritesAndKarts(ctx, state, roadFrame);
      hitTargets = renderRaceHUD(ctx, state);

      if (state.screen === SCREEN_MODES.PODIUM) {
        hitTargets = hitTargets.concat(renderPodiumOverlay(ctx, state));
      } else if (state.screen === SCREEN_MODES.PAUSE) {
        hitTargets = renderPauseOverlay(ctx, state);
      } else if (state.screen === SCREEN_MODES.HELP) {
        hitTargets = renderHelpOverlay(ctx, state);
      }
    }

    input.setHitTargets(hitTargets);
  }

  // Deterministic ?shot= mode renders the exact composed frame immediately and freezes.
  if (isShotMode) {
    renderFrame();
    announce(`Sluiceway Grand Prix shot ${query.shot} ready`);
    return;
  }

  // Fixed-timestep 60Hz loop for silky smooth live racing.
  let lastTimestamp = performance.now();
  let accumulator = 0;

  function tick(now) {
    const rawDt = Math.min(0.1, Math.max(0, (now - lastTimestamp) / 1000));
    lastTimestamp = now;
    accumulator += rawDt;

    const controls = input.sampleDriveControls();
    const fixedDt = PHYSICS_CONFIG.fixedDt;
    while (accumulator >= fixedDt) {
      stepRaceSimulation(state, controls, fixedDt);
      accumulator -= fixedDt;
    }

    const p = state.player;
    audio.updateContinuous(
      p.speed / PHYSICS_CONFIG.maxBaseSpeed,
      p.drifting,
      p.sprayIntensity,
      p.boostTimer > 0,
      state.screen !== SCREEN_MODES.RACE,
    );

    renderFrame();
    window.requestAnimationFrame(tick);
  }

  announce('Sluiceway Grand Prix ready to race');
  renderFrame();
  window.requestAnimationFrame(tick);
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSluicewayGrandPrix);
  } else {
    bootSluicewayGrandPrix();
  }
}
