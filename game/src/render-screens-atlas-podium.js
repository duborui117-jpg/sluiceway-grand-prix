// Compartmented full-screen & overlay renderers for Sluiceway Grand Prix:
// - Circuit Atlas (24 ordered circuit cards with real generated minimap outlines,
//   season/direction selectors, 16-kart/driver strip, and 20-round cup table)
// - Grand Sluice Cup Standings & 60-Medal Gallery
// - Crossing-Finish Podium & Debrief Panel (times, newly earned medals, cup points)
// - Pause & Compact Item/Controls Help Overlays

import { VIEWPORT, SEASON_PALETTES, HUD_THEME } from './config-palette-physics.js';
import {
  CIRCUITS_CATALOG,
  DIRECTIONS_CATALOG,
  DRIVERS_CATALOG,
  CUP_ROUNDS_CATALOG,
  MEDALS_CATALOG,
  getKartById,
} from './catalog-24-circuits-144-corners.js';
import { ITEMS_CATALOG } from './items-comeback-arsenal.js';
import { drawItemMiniGlyph } from './render-karts-items-scenery.js';
import { roundRect } from './render-pseudo3d-road.js';
import { formatRaceTime, formatOrdinal } from './rng-seeded-deterministic.js';

/** Render the richly ordered 24-Circuit Atlas screen (?shot=atlas&seed=1 or Tab). */
export function renderAtlasScreen(ctx, state) {
  const pal = SEASON_PALETTES[state.selectedSeasonIndex % SEASON_PALETTES.length];
  const hitTargets = [];

  // Warm illustrated parchment & walnut backdrop.
  const bg = ctx.createLinearGradient(0, 0, 0, VIEWPORT.height);
  bg.addColorStop(0, '#2c2218');
  bg.addColorStop(1, '#201811');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);

  // Subtle decorative aqueduct silhouette band across top header.
  drawAtlasHeader(ctx, state, pal, hitTargets);

  // Compartment A (Left/Main): 6 x 4 ordered grid of all 24 circuits with real spline outlines!
  drawTwentyFourCircuitCards(ctx, state, pal, hitTargets);

  // Compartment B (Right): 20-Round Grand Sluice Cup Table + Selected Circuit Inspector.
  drawAtlasCupPanel(ctx, state, pal, hitTargets);

  // Compartment C (Bottom): 16 Karts & Drivers illustrated selection strip!
  drawSixteenKartsDriversStrip(ctx, state, pal, hitTargets);

  return hitTargets;
}

function drawAtlasHeader(ctx, state, pal, hitTargets) {
  const hx = 16;
  const hy = 12;
  const hw = VIEWPORT.width - 32;
  const hh = 66;

  drawFramedPanel(ctx, hx, hy, hw, hh, '#35281c');

  // Illustrated aqueduct motif watermark on left.
  ctx.save();
  ctx.fillStyle = 'rgba(201, 155, 73, 0.12)';
  ctx.strokeStyle = 'rgba(201, 155, 73, 0.16)';
  ctx.lineWidth = 2;
  for (let a = 0; a < 9; a += 1) {
    const ax = hx + 12 + a * 44;
    ctx.fillRect(ax, hy + 12, 8, 44);
    ctx.beginPath();
    ctx.arc(ax + 26, hy + 24, 18, Math.PI, 0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('SLUICEWAY GRAND PRIX — CIRCUIT ATLAS', hx + 18, hy + 10);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = '13px Georgia, serif';
  ctx.fillText('24 Circuits · 2 Directions · 4 Seasons = 192 Variants · 144 Corners · 16 Karts · 60 Medals', hx + 18, hy + 40);

  // Season selector pills (4).
  const sxStart = 736;
  for (let s = 0; s < SEASON_PALETTES.length; s += 1) {
    const sp = SEASON_PALETTES[s];
    const bx = sxStart + s * 66;
    const by = hy + 10;
    const active = state.selectedSeasonIndex === s;
    drawPillButton(ctx, bx, by, 61, 22, sp.shortName, active, active ? sp.waterMid : '#4a3828');
    hitTargets.push({ id: `atlas-season-${s}`, x: bx, y: by, w: 61, h: 22 });
  }

  // Direction selector pills (FWD / REV).
  for (let d = 0; d < DIRECTIONS_CATALOG.length; d += 1) {
    const dir = DIRECTIONS_CATALOG[d];
    const bx = sxStart + d * 132;
    const by = hy + 36;
    const active = state.selectedDirectionIndex === d;
    const label = d === 0 ? 'FWD · DOWNSTREAM' : 'REV · UPSTREAM';
    drawPillButton(ctx, bx, by, 126, 22, label, active, active ? HUD_THEME.copperAccent : '#4a3828', 10);
    hitTargets.push({ id: `atlas-dir-${d}`, x: bx, y: by, w: 126, h: 22 });
  }

  // Primary Race Launch & Return buttons on right.
  drawPillButton(ctx, 1012, hy + 10, 126, 46, 'RACE CIRCUIT', true, '#2f7880', 14);
  hitTargets.push({ id: 'atlas-launch-race', x: 1012, y: hy + 10, w: 126, h: 46 });

  drawPillButton(ctx, 1146, hy + 10, 102, 46, 'RESUME', false, '#58422d', 13);
  hitTargets.push({ id: 'atlas-close', x: 1146, y: hy + 10, w: 102, h: 46 });
}

function drawTwentyFourCircuitCards(ctx, state, pal, hitTargets) {
  const panelX = 16;
  const panelY = 86;
  const panelW = 928;
  const panelH = 548;
  drawFramedPanel(ctx, panelX, panelY, panelW, panelH, '#2e2319');

  const cols = 6;
  const rows = 4;
  const padX = 10;
  const padY = 10;
  const gap = 8;
  const cardW = Math.floor((panelW - padX * 2 - gap * (cols - 1)) / cols);
  const cardH = Math.floor((panelH - padY * 2 - gap * (rows - 1)) / rows);

  for (let i = 0; i < CIRCUITS_CATALOG.length; i += 1) {
    const circuit = CIRCUITS_CATALOG[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = panelX + padX + col * (cardW + gap);
    const y = panelY + padY + row * (cardH + gap);
    const selected = state.selectedCircuitIndex === i;
    const completed = state.completedCircuits.has(circuit.id);

    ctx.fillStyle = selected ? '#f5ebd5' : '#eadfc8';
    roundRect(ctx, x, y, cardW, cardH, 6);
    ctx.fill();
    ctx.strokeStyle = selected ? '#2f7880' : HUD_THEME.brassRim;
    ctx.lineWidth = selected ? 3 : 1.4;
    ctx.stroke();

    // Header band inside card.
    ctx.fillStyle = selected ? '#2f7880' : '#423223';
    roundRect(ctx, x + 2, y + 2, cardW - 4, 21, 4);
    ctx.fill();

    ctx.fillStyle = HUD_THEME.creamText;
    ctx.font = 'bold 10.5px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${String(circuit.number).padStart(2, '0')} ${circuit.name.slice(0, 15)}`, x + 6, y + 12.5);

    if (completed) {
      ctx.fillStyle = HUD_THEME.brassHighlight;
      ctx.beginPath();
      ctx.arc(x + cardW - 10, y + 12.5, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Real generated spline minimap outline inside every single card!
    const outline = state.atlasOutlines[i];
    if (outline && outline.length > 2) {
      const mcx = x + cardW * 0.5;
      const mcy = y + 54;
      const mrad = 24;
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#3c2e21';
      ctx.lineWidth = 4;
      ctx.beginPath();
      for (let p = 0; p < outline.length; p += 1) {
        const px = mcx + outline[p].x * mrad;
        const py = mcy + outline[p].y * mrad;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.stroke();

      // Highlight sluice channel stretches in canal teal.
      for (let p = 0; p < outline.length; p += 1) {
        const a = outline[p];
        const b = outline[(p + 1) % outline.length];
        if (a.sluiceZoneId >= 0) {
          ctx.strokeStyle = '#3c8d94';
          ctx.lineWidth = 3.2;
          ctx.beginPath();
          ctx.moveTo(mcx + a.x * mrad, mcy + a.y * mrad);
          ctx.lineTo(mcx + b.x * mrad, mcy + b.y * mrad);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // Featured named corners + par time footer.
    ctx.fillStyle = '#4e3c2b';
    ctx.font = '9.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(circuit.corners[0], x + cardW * 0.5, y + 83);
    ctx.fillText(circuit.corners[3], x + cardW * 0.5, y + 95);

    ctx.fillStyle = '#7e4830';
    ctx.font = 'bold 9.5px Georgia, serif';
    ctx.fillText(`PAR ${formatRaceTime(circuit.parTimeSec)} · 6 CORNERS`, x + cardW * 0.5, y + 111);

    hitTargets.push({ id: `atlas-circuit-${i}`, x, y, w: cardW, h: cardH });
  }
}

function drawAtlasCupPanel(ctx, state, pal, hitTargets) {
  const px = 954;
  const py = 86;
  const pw = 310;
  const ph = 548;
  drawFramedPanel(ctx, px, py, pw, ph, '#35281c');

  // Selected Circuit 6-Corner Manifesto.
  const sel = CIRCUITS_CATALOG[state.selectedCircuitIndex] || CIRCUITS_CATALOG[0];
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`SELECTED: #${sel.number} ${sel.name.toUpperCase()}`, px + 12, py + 10);

  ctx.fillStyle = HUD_THEME.mutedText;
  ctx.font = '11px Georgia, serif';
  ctx.fillText(`${sel.region} · 6 Corners · ${'★'.repeat(sel.difficulty)}`, px + 12, py + 28);

  // 2-column listing of all 6 named corners for the selected circuit.
  ctx.fillStyle = '#261d14';
  roundRect(ctx, px + 10, py + 46, pw - 20, 74, 5);
  ctx.fill();
  ctx.font = '11px Georgia, serif';
  for (let c = 0; c < 6; c += 1) {
    const col = c % 2;
    const row = Math.floor(c / 2);
    ctx.fillStyle = HUD_THEME.creamText;
    ctx.fillText(`${c + 1}. ${sel.corners[c]}`, px + 18 + col * 142, py + 54 + row * 21);
  }

  // Grand Sluice Cup Standings (20 rounds).
  const cupY = py + 132;
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.fillText(`GRAND SLUICE CUP · ROUND ${state.cup.currentRound + 1}/20`, px + 12, cupY);

  const nextRound = CUP_ROUNDS_CATALOG[state.cup.currentRound] || CUP_ROUNDS_CATALOG[0];
  ctx.fillStyle = HUD_THEME.mutedText;
  ctx.font = '11px Georgia, serif';
  ctx.fillText(`Next: ${nextRound.title}`, px + 12, cupY + 18);

  // Standings table (top 10 drivers).
  const standings = getSortedCupTable(state);
  const tableY = cupY + 38;
  for (let i = 0; i < Math.min(10, standings.length); i += 1) {
    const row = standings[i];
    const ry = tableY + i * 28;
    ctx.fillStyle = row.isPlayer ? '#2f7880' : (i % 2 === 0 ? '#423325' : '#2d2218');
    roundRect(ctx, px + 10, ry, pw - 20, 24, 4);
    ctx.fill();

    ctx.fillStyle = row.kart.primary;
    ctx.fillRect(px + 16, ry + 5, 10, 14);

    ctx.fillStyle = HUD_THEME.creamText;
    ctx.font = row.isPlayer ? 'bold 12px Georgia, serif' : '12px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${i + 1}. ${row.driver.name}`, px + 34, ry + 12);

    ctx.fillStyle = HUD_THEME.brassHighlight;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${row.points} PTS`, px + pw - 18, ry + 12);
  }

  // Medals counter + Cup launch button.
  const footY = py + ph - 82;
  ctx.fillStyle = '#261d14';
  roundRect(ctx, px + 10, footY, pw - 20, 32, 5);
  ctx.fill();
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`MEDALS EARNED: ${state.unlockedMedals.size} / ${MEDALS_CATALOG.length}`, px + pw * 0.5, footY + 16);

  drawPillButton(ctx, px + 10, py + ph - 42, pw - 20, 32, `PLAY CUP ROUND ${state.cup.currentRound + 1}`, true, HUD_THEME.copperAccent, 13);
  hitTargets.push({ id: 'atlas-start-cup', x: px + 10, y: py + ph - 42, w: pw - 20, h: 32 });
}

function drawSixteenKartsDriversStrip(ctx, state, pal, hitTargets) {
  const sx = 16;
  const sy = 642;
  const sw = VIEWPORT.width - 32;
  const sh = 146;
  drawFramedPanel(ctx, sx, sy, sw, sh, '#35281c');

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('16 KARTS & DRIVERS GARAGE · CLICK TO SELECT YOUR CHASSIS & DRIVER', sx + 12, sy + 7);

  const cols = 8;
  const rows = 2;
  const gap = 6;
  const cardW = Math.floor((sw - 24 - gap * (cols - 1)) / cols);
  const cardH = 54;

  for (let i = 0; i < DRIVERS_CATALOG.length; i += 1) {
    const driver = DRIVERS_CATALOG[i];
    const kart = getKartById(driver.kartId);
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = sx + 12 + col * (cardW + gap);
    const cy = sy + 26 + row * (cardH + gap);
    const selected = state.selectedDriverIndex === i;

    ctx.fillStyle = selected ? '#f5ebd5' : '#e6d8be';
    roundRect(ctx, cx, cy, cardW, cardH, 5);
    ctx.fill();
    ctx.strokeStyle = selected ? '#2f7880' : HUD_THEME.brassRim;
    ctx.lineWidth = selected ? 2.6 : 1.1;
    ctx.stroke();

    // Livery swatch + number roundel on left.
    ctx.fillStyle = kart.primary;
    roundRect(ctx, cx + 5, cy + 6, 30, 42, 4);
    ctx.fill();
    ctx.fillStyle = '#f5ebd5';
    ctx.beginPath();
    ctx.arc(cx + 20, cy + 27, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 10px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(kart.number, cx + 20, cy + 27.5);

    ctx.textAlign = 'left';
    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 10.5px Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillText(driver.name, cx + 40, cy + 6);

    ctx.fillStyle = '#5c4632';
    ctx.font = '9.5px Georgia, serif';
    ctx.fillText(kart.name, cx + 40, cy + 20);

    // Compact speed/drift/wet mini stat bars.
    drawMiniStatBar(ctx, cx + 40, cy + 36, 32, (kart.topSpeed - 0.94) / 0.14, '#b85c3c');
    drawMiniStatBar(ctx, cx + 76, cy + 36, 32, (kart.driftCharge - 0.94) / 0.16, '#c99b49');
    drawMiniStatBar(ctx, cx + 112, cy + 36, 30, (kart.wetGrip - 0.94) / 0.18, '#2f7880');

    hitTargets.push({ id: `atlas-driver-${i}`, x: cx, y: cy, w: cardW, h: cardH });
  }
}

function drawMiniStatBar(ctx, x, y, w, frac, color) {
  ctx.fillStyle = 'rgba(42, 33, 24, 0.2)';
  ctx.fillRect(x, y, w, 6);
  ctx.fillStyle = color;
  ctx.fillRect(x, y, Math.max(3, Math.min(w, w * frac)), 6);
}

/** Full Cup Standings & 20-Round Schedule screen (press C or click CUP tab). */
export function renderCupStandingsScreen(ctx, state) {
  const hitTargets = [];
  ctx.fillStyle = '#241b13';
  ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);

  drawFramedPanel(ctx, 20, 18, VIEWPORT.width - 40, 62, '#35281c');
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 24px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText(`GRAND SLUICE CUP CHAMPIONSHIP · ROUND ${state.cup.currentRound + 1} OF 20`, 40, 49);

  drawPillButton(ctx, 976, 30, 146, 38, 'NEXT CUP RACE', true, '#2f7880', 13);
  hitTargets.push({ id: 'cup-play-next', x: 976, y: 30, w: 146, h: 38 });
  drawPillButton(ctx, 1132, 30, 108, 38, 'BACK', false, '#5a432f', 13);
  hitTargets.push({ id: 'cup-close', x: 1132, y: 30, w: 108, h: 38 });

  // Left: Full 12-Driver Championship Table.
  drawFramedPanel(ctx, 20, 92, 460, 686, '#31251a');
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('CHAMPIONSHIP TABLE (12 DRIVERS)', 38, 108);

  const standings = getSortedCupTable(state);
  for (let i = 0; i < standings.length; i += 1) {
    const row = standings[i];
    const ry = 142 + i * 50;
    ctx.fillStyle = row.isPlayer ? 'rgba(47, 120, 128, 0.78)' : '#e9dec7';
    roundRect(ctx, 34, ry, 432, 42, 5);
    ctx.fill();

    ctx.fillStyle = row.kart.primary;
    ctx.fillRect(42, ry + 7, 14, 28);

    ctx.fillStyle = row.isPlayer ? HUD_THEME.creamText : HUD_THEME.inkText;
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${formatOrdinal(i + 1)}  ${row.driver.name}`, 66, ry + 15);
    ctx.font = '11px Georgia, serif';
    ctx.fillText(`${row.kart.name} · ${row.driver.title}`, 66, ry + 31);

    ctx.fillStyle = row.isPlayer ? HUD_THEME.brassHighlight : HUD_THEME.copperAccent;
    ctx.font = 'bold 18px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(`${row.points} PTS`, 452, ry + 21);
    ctx.textAlign = 'left';
  }

  // Right-top: 20-Round Calendar grid.
  drawFramedPanel(ctx, 496, 92, 764, 388, '#31251a');
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('20-ROUND GRAND SLUICE CALENDAR', 514, 108);

  for (let r = 0; r < CUP_ROUNDS_CATALOG.length; r += 1) {
    const rd = CUP_ROUNDS_CATALOG[r];
    const circuit = CIRCUITS_CATALOG[rd.circuitIndex];
    const col = r % 4;
    const row = Math.floor(r / 4);
    const rx = 512 + col * 184;
    const ry = 138 + row * 66;
    const done = r < state.cup.currentRound;
    const current = r === state.cup.currentRound;

    ctx.fillStyle = current ? '#2f7880' : (done ? '#4d3b2b' : '#eadfc8');
    roundRect(ctx, rx, ry, 176, 58, 5);
    ctx.fill();
    ctx.strokeStyle = current ? HUD_THEME.brassHighlight : HUD_THEME.brassRim;
    ctx.lineWidth = current ? 2.4 : 1.1;
    ctx.stroke();

    ctx.fillStyle = current || done ? HUD_THEME.creamText : HUD_THEME.inkText;
    ctx.font = 'bold 11px Georgia, serif';
    ctx.fillText(`R${rd.round} · ${rd.title.slice(0, 18)}`, rx + 8, ry + 8);
    ctx.font = '10px Georgia, serif';
    ctx.fillText(circuit.name.slice(0, 22), rx + 8, ry + 25);
    ctx.fillStyle = current ? HUD_THEME.brassHighlight : (done ? '#a5d2c8' : '#7a5036');
    ctx.fillText(done ? 'COMPLETED' : `${SEASON_PALETTES[rd.seasonIndex].shortName} · ${rd.directionIndex ? 'REV' : 'FWD'}`, rx + 8, ry + 41);
  }

  // Right-bottom: 60 Medals & Feats progress summary.
  drawFramedPanel(ctx, 496, 492, 764, 286, '#31251a');
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText(`MEDALS & FEATS GALLERY (${state.unlockedMedals.size} / ${MEDALS_CATALOG.length})`, 514, 508);

  const cats = ['Speed', 'Drift', 'Sluice', 'Items', 'Cup', 'Atlas'];
  for (let c = 0; c < cats.length; c += 1) {
    const cat = cats[c];
    const items = MEDALS_CATALOG.filter((m) => m.category === cat);
    const got = items.filter((m) => state.unlockedMedals.has(m.id)).length;
    const bx = 514 + (c % 3) * 246;
    const by = 540 + Math.floor(c / 3) * 110;

    ctx.fillStyle = '#eadfc8';
    roundRect(ctx, bx, by, 234, 98, 6);
    ctx.fill();
    ctx.strokeStyle = HUD_THEME.brassRim;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 13px Georgia, serif';
    ctx.fillText(`${cat.toUpperCase()} FEATS`, bx + 10, by + 9);
    ctx.fillStyle = '#2f7880';
    ctx.textAlign = 'right';
    ctx.fillText(`${got} / ${items.length}`, bx + 224, by + 9);
    ctx.textAlign = 'left';

    for (let m = 0; m < Math.min(3, items.length); m += 1) {
      const med = items[m];
      const unlocked = state.unlockedMedals.has(med.id);
      ctx.fillStyle = unlocked ? '#2c686e' : '#7b6c5a';
      ctx.font = unlocked ? 'bold 10.5px Georgia, serif' : '10.5px Georgia, serif';
      ctx.fillText(`${unlocked ? '★' : '○'} ${med.name}`, bx + 10, by + 32 + m * 20);
    }
  }

  return hitTargets;
}

/** Framed Podium & Debrief panel layered cleanly over the crossing-the-finish celebration! */
export function renderPodiumOverlay(ctx, state) {
  const hitTargets = [];
  const player = state.player;
  const result = state.lastFinishResult || {
    rank: player.rank,
    raceTime: state.raceTime,
    bestLap: player.bestLapTime,
    pointsEarned: 15,
    newMedals: [],
    topThree: state.karts.slice(0, 3),
  };

  // Framed right-hand Podium Debrief panel (keeps the chequered gantry, player kart, & confetti visible!).
  const px = 716;
  const py = 54;
  const pw = 544;
  const ph = 598;
  drawFramedPanel(ctx, px, py, pw, ph, 'rgba(39, 30, 22, 0.94)');

  // Ribbon crest header.
  const isWin = result.rank === 1;
  ctx.fillStyle = isWin ? '#2f7880' : HUD_THEME.copperAccent;
  roundRect(ctx, px + 14, py + 14, pw - 28, 72, 6);
  ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassHighlight;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`${state.track.circuit.name.toUpperCase()} · CHEQUERED FLAG`, px + pw * 0.5, py + 22);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillText(isWin ? '1ST PLACE · VICTORY!' : `${formatOrdinal(result.rank)} PLACE FINISH`, px + pw * 0.5, py + 42);

  // Top 3 Podium Steps compartment.
  const podY = py + 100;
  ctx.fillStyle = '#2b2117';
  roundRect(ctx, px + 14, podY, pw - 28, 128, 6);
  ctx.fill();

  const order = [1, 0, 2]; // 2nd left, 1st center tall, 3rd right
  const stepHeights = [54, 76, 42];
  const stepLabels = ['2ND', '1ST', '3RD'];
  for (let idx = 0; idx < 3; idx += 1) {
    const rankIdx = order[idx];
    const k = result.topThree[rankIdx];
    const sx = px + 36 + idx * 168;
    const sh = stepHeights[idx];
    const sy = podY + 118 - sh;

    ctx.fillStyle = idx === 1 ? HUD_THEME.brassRim : '#8c765a';
    roundRect(ctx, sx, sy, 140, sh, 5);
    ctx.fill();

    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 18px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(stepLabels[idx], sx + 70, sy + sh * 0.5);

    if (k) {
      ctx.fillStyle = k.spec.primary;
      ctx.beginPath();
      ctx.arc(sx + 22, sy - 18, 11, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = HUD_THEME.creamText;
      ctx.font = 'bold 13px Georgia, serif';
      ctx.textAlign = 'left';
      ctx.fillText(k.driver.name, sx + 38, sy - 22);
      ctx.fillStyle = HUD_THEME.mutedText;
      ctx.font = '11px Georgia, serif';
      ctx.fillText(k.spec.name, sx + 38, sy - 8);
    }
  }

  // Race Telemetry & Times compartment.
  const statY = py + 240;
  const cols = [
    { label: 'TOTAL TIME', val: formatRaceTime(result.raceTime) },
    { label: 'BEST LAP', val: Number.isFinite(result.bestLap) ? formatRaceTime(result.bestLap) : formatRaceTime(result.raceTime / 3) },
    { label: 'CUP POINTS', val: `+${result.pointsEarned} PTS` },
    { label: 'DRIFT BOOSTS', val: String(state.raceStats.driftBoosts) },
    { label: 'SHORTCUTS', val: String(state.raceStats.pontoonsUsed + state.raceStats.culvertsUsed) },
    { label: 'PEAK SPEED', val: `${state.raceStats.peakSpeedKmh} KM/H` },
  ];

  for (let i = 0; i < cols.length; i += 1) {
    const c = cols[i];
    const col = i % 3;
    const row = Math.floor(i / 3);
    const bx = px + 14 + col * 176;
    const by = statY + row * 62;
    ctx.fillStyle = '#eadfc8';
    roundRect(ctx, bx, by, 164, 54, 5);
    ctx.fill();
    ctx.strokeStyle = HUD_THEME.brassRim;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#6c563f';
    ctx.font = 'bold 10.5px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(c.label, bx + 82, by + 8);

    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.fillText(c.val, bx + 82, by + 24);
  }

  // Earned Brass Medals compartment.
  const medY = py + 374;
  ctx.fillStyle = '#2b2117';
  roundRect(ctx, px + 14, medY, pw - 28, 146, 6);
  ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassRim;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(`MEDALS & FEATS UNLOCKED (${state.unlockedMedals.size} / ${MEDALS_CATALOG.length} TOTAL)`, px + 26, medY + 10);

  const shownMedals = result.newMedals.length > 0
    ? result.newMedals.slice(0, 4)
    : MEDALS_CATALOG.filter((m) => state.unlockedMedals.has(m.id)).slice(0, 4);

  for (let m = 0; m < shownMedals.length; m += 1) {
    const med = shownMedals[m];
    const col = m % 2;
    const row = Math.floor(m / 2);
    const mx = px + 24 + col * 250;
    const my = medY + 34 + row * 52;

    ctx.fillStyle = '#f2e8d2';
    roundRect(ctx, mx, my, 240, 44, 5);
    ctx.fill();

    // Brass medallion icon.
    ctx.fillStyle = HUD_THEME.brassRim;
    ctx.beginPath();
    ctx.arc(mx + 22, my + 22, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('★', mx + 22, my + 22);

    ctx.textAlign = 'left';
    ctx.fillStyle = HUD_THEME.inkText;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textBaseline = 'top';
    ctx.fillText(med.name, mx + 42, my + 7);
    ctx.fillStyle = '#5c4936';
    ctx.font = '10px Georgia, serif';
    ctx.fillText(med.desc.slice(0, 32), mx + 42, my + 24);
  }

  // Action plaques along bottom of panel.
  const btnY = py + ph - 62;
  drawPillButton(ctx, px + 14, btnY, 186, 46, 'NEXT CUP ROUND', true, '#2f7880', 14);
  hitTargets.push({ id: 'podium-next-cup', x: px + 14, y: btnY, w: 186, h: 46 });

  drawPillButton(ctx, px + 210, btnY, 152, 46, 'RACE AGAIN', false, HUD_THEME.copperAccent, 14);
  hitTargets.push({ id: 'podium-restart', x: px + 210, y: btnY, w: 152, h: 46 });

  drawPillButton(ctx, px + 372, btnY, 158, 46, 'CIRCUIT ATLAS', false, '#59432d', 14);
  hitTargets.push({ id: 'podium-atlas', x: px + 372, y: btnY, w: 158, h: 46 });

  return hitTargets;
}

/** Compact Pause overlay. */
export function renderPauseOverlay(ctx, state) {
  const hitTargets = [], w = 420, h = 300, x = (VIEWPORT.width - w) * 0.5, y = (VIEWPORT.height - h) * 0.5 - 30;
  ctx.fillStyle = 'rgba(22, 16, 11, 0.56)'; ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);
  drawFramedPanel(ctx, x, y, w, h, 'rgba(42, 32, 23, 0.96)');
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillStyle = HUD_THEME.brassHighlight; ctx.font = 'bold 26px Georgia, serif'; ctx.fillText('RACE PAUSED', x + w * 0.5, y + 24);
  ctx.fillStyle = HUD_THEME.mutedText; ctx.font = '13px Georgia, serif'; ctx.fillText(`${state.track.circuit.name} · Lap ${state.player.lap}/3`, x + w * 0.5, y + 60);
  const buttons = [
    { id: 'pause-resume', label: 'RESUME RACE (P)', color: '#2f7880' },
    { id: 'pause-restart', label: 'RESTART RACE (R)', color: HUD_THEME.copperAccent },
    { id: 'pause-atlas', label: 'OPEN CIRCUIT ATLAS (TAB)', color: '#59432d' },
  ];
  for (let i = 0; i < buttons.length; i += 1) {
    const b = buttons[i], by = y + 102 + i * 58;
    drawPillButton(ctx, x + 44, by, w - 88, 44, b.label, i === 0, b.color, 14);
    hitTargets.push({ id: b.id, x: x + 44, y: by, w: w - 88, h: 44 });
  }
  return hitTargets;
}

/** Compact Help & 12-Item Legend overlay. */
export function renderHelpOverlay(ctx, state) {
  const hitTargets = [], w = 880, h = 580, x = (VIEWPORT.width - w) * 0.5, y = (VIEWPORT.height - h) * 0.5 - 16, pal = state.track.palette;
  ctx.fillStyle = 'rgba(22, 16, 11, 0.65)'; ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.height);
  drawFramedPanel(ctx, x, y, w, h, 'rgba(42, 32, 23, 0.97)');
  ctx.textAlign = 'left'; ctx.textBaseline = 'top';
  ctx.fillStyle = HUD_THEME.brassHighlight; ctx.font = 'bold 22px Georgia, serif';
  ctx.fillText('SLUICEWAY GRAND PRIX — RACING GUIDE & 12-ITEM ARSENAL', x + 22, y + 18);
  drawPillButton(ctx, x + w - 122, y + 14, 100, 32, 'CLOSE', true, HUD_THEME.copperAccent, 12);
  hitTargets.push({ id: 'help-close', x: x + w - 122, y: y + 14, w: 100, h: 32 });
  ctx.fillStyle = HUD_THEME.creamText; ctx.font = '13px Georgia, serif';
  ctx.fillText('• Drive with WASD / Arrows. Hold SHIFT or SPACE in corners to drift through 3 boost tiers, then release for a speed surge.', x + 22, y + 58);
  ctx.fillText('• Press 1 (OPEN SLUICE) to flood the canal & float the Pontoon Shortcut ramp (slick tarmac, faster drift charge).', x + 22, y + 80);
  ctx.fillText('• Press 2 (KEEP DRY) to drain the canal for crisp dry grip & open the Dry Culvert shortcut behind the reed fence.', x + 22, y + 102);

  for (let i = 0; i < ITEMS_CATALOG.length; i += 1) {
    const item = ITEMS_CATALOG[i], ix = x + 22 + (i % 3) * 282, iy = y + 136 + Math.floor(i / 3) * 102;
    ctx.fillStyle = '#eadfc8'; roundRect(ctx, ix, iy, 270, 90, 6); ctx.fill();
    ctx.strokeStyle = HUD_THEME.brassRim; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = item.color; ctx.beginPath(); ctx.arc(ix + 30, iy + 45, 20, 0, Math.PI * 2); ctx.fill();
    drawItemMiniGlyph(ctx, item.id, ix + 30, iy + 45, 13, pal);
    ctx.fillStyle = HUD_THEME.inkText; ctx.font = 'bold 13px Georgia, serif'; ctx.fillText(item.name, ix + 58, iy + 14);
    ctx.fillStyle = '#7e4830'; ctx.font = 'bold 10px Georgia, serif'; ctx.fillText(item.tag, ix + 58, iy + 32);
    ctx.fillStyle = '#4c3b2a'; ctx.font = '11px Georgia, serif'; wrapSmallText(ctx, item.desc, ix + 58, iy + 49, 200, 14);
  }
  return hitTargets;
}

function getSortedCupTable(state) {
  return state.cup.standings
    .map((entry) => {
      const driver = DRIVERS_CATALOG[entry.driverIndex];
      return { ...entry, driver, kart: getKartById(driver.kartId), isPlayer: entry.driverIndex === state.selectedDriverIndex };
    })
    .sort((a, b) => b.points - a.points || a.driverIndex - b.driverIndex);
}

function drawFramedPanel(ctx, x, y, w, h, fill) {
  ctx.fillStyle = fill; roundRect(ctx, x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassRim; ctx.lineWidth = 2.2; ctx.stroke();
}

function drawPillButton(ctx, x, y, w, h, label, primary, bg, fontSize = 11) {
  ctx.fillStyle = bg; roundRect(ctx, x, y, w, h, 5); ctx.fill();
  ctx.strokeStyle = primary ? HUD_THEME.brassHighlight : HUD_THEME.brassRim; ctx.lineWidth = primary ? 2 : 1.2; ctx.stroke();
  ctx.fillStyle = HUD_THEME.creamText; ctx.font = `bold ${fontSize}px Georgia, serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x + w * 0.5, y + h * 0.5);
}

function wrapSmallText(ctx, text, x, y, maxW, lineH) {
  const words = text.split(' '); let line = ''; let cy = y;
  for (let i = 0; i < words.length; i += 1) {
    const test = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(test).width > maxW && line) { ctx.fillText(line, x, cy); line = words[i]; cy += lineH; }
    else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
}
