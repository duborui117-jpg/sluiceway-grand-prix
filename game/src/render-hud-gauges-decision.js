// Theme-bound HUD for Sluiceway Grand Prix:
// - Top narrative title ribbon, big LAP & POS brass plaques, named corner banner
// - Framed minimap with live spline outline, flooded canal highlight, and kart dots
// - Compact clickable SLUICE DECISION CARD (1 = OPEN THE SLUICE / 2 = KEEP IT DRY)
// - Held item emblem + readable pre-hit INCOMING ITEM WARNING alert
// - Sculpted bottom mahogany-and-brass dashboard housing 7 LARGE round brass-rimmed gauges

import { VIEWPORT, PHYSICS_CONFIG, ROAD_CONFIG, HUD_THEME } from './config-palette-physics.js';
import { clamp, formatRaceTime, formatOrdinal, wrapIndex } from './rng-seeded-deterministic.js';
import { getCornerAtSegment } from './track-generator-seeded-splines.js';
import { ITEMS_CATALOG } from './items-comeback-arsenal.js';
import { drawItemMiniGlyph } from './render-karts-items-scenery.js';
import { roundRect } from './render-pseudo3d-road.js';

/** Render complete in-race HUD and return interactive canvas hit targets for mouse clicks. */
export function renderRaceHUD(ctx, state) {
  const pal = state.track.palette;
  const player = state.player;
  const hitTargets = [];

  // 1. Compact top title ribbon + clickable navigation tabs (no default HTML buttons).
  drawTopTitleRibbon(ctx, state, pal, hitTargets);

  // 2. Large high-contrast LAP and POS brass plaques (upper-left, readable when shrunk).
  drawLapAndPositionPlaques(ctx, state, player, pal);

  // 3. Active Named Corner banner (top-center; hidden while Podium debrief is open so panels never collide).
  if (state.screen !== 'podium') {
    const playerSegIdx = wrapIndex(Math.floor(player.z / ROAD_CONFIG.segmentLength), state.track.totalSegments);
    const corner = getCornerAtSegment(state.track, playerSegIdx);
    drawNamedCornerBanner(ctx, corner, state.track, pal);

    // 4. Framed Minimap showing full track outline, flooded sluices, and kart dots (upper-right).
    drawMinimap(ctx, state, pal);
  }

  // 5. Held Item Emblem plaque (mid-left).
  drawHeldItemEmblem(ctx, state, player, pal, hitTargets);

  // 6. Readable pre-hit Incoming Item Warning banner (upper-center below corner board).
  if (state.items.incomingWarning) {
    drawIncomingItemWarning(ctx, state.items.incomingWarning, state.raceTime, pal);
  }

  // 7. Compact SLUICE DECISION CARD (mid-right, clickable or press 1/2).
  if (state.sluice.decisionCardVisible && !player.finished) {
    drawDecisionCard(ctx, state, pal, hitTargets);
  }

  // 8. Transient sluice / boost status toast when flipping a gate.
  if (state.sluice.decisionBannerTimer > 0 && !player.finished) {
    drawSluiceToast(ctx, state.sluice.lastActionText, state.sluice.decisionBannerTimer, pal);
  }

  // 9. Sculpted bottom dashboard with 7 LARGE round brass-rimmed gauges + controls strip.
  drawGaugeDashboard(ctx, state, player, pal);
  drawControlsFooter(ctx, state, pal);

  return hitTargets;
}

function drawTopTitleRibbon(ctx, state, pal, hitTargets) {
  const w = VIEWPORT.width;
  ctx.fillStyle = 'rgba(38, 29, 21, 0.90)';
  ctx.fillRect(0, 0, w, 40);
  ctx.fillStyle = HUD_THEME.brassRim;
  ctx.fillRect(0, 39, w, 2);

  // Title & narrative descriptor on left.
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('SLUICEWAY GRAND PRIX', 16, 20);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = '12px Georgia, serif';
  ctx.fillText('· 24 circuits · 144 corners · flood the shortcut', 246, 20);

  // Active circuit + season + cup round descriptor in middle-right.
  const circuit = state.track.circuit;
  const dirShort = state.track.reverse ? 'REV' : 'FWD';
  const shortTitle = circuit.name.split(' ').slice(0, 2).join(' ').toUpperCase();
  const meta = `#${String(circuit.number).padStart(2, '0')} ${shortTitle} · ${pal.shortName} · ${dirShort} · R${state.cup.currentRound + 1}/20`;
  ctx.fillStyle = HUD_THEME.mutedText;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(meta, 952, 20);

  // 4 custom brass-framed canvas tabs on right.
  const tabs = [
    { id: 'tab-atlas', label: 'ATLAS', x: 964, w: 72 },
    { id: 'tab-cup', label: 'CUP', x: 1042, w: 62 },
    { id: 'tab-help', label: 'HELP', x: 1110, w: 66 },
    { id: 'tab-mute', label: state.audioMuted ? 'MUTED' : 'AUDIO', x: 1182, w: 80 },
  ];

  for (let i = 0; i < tabs.length; i += 1) {
    const t = tabs[i];
    ctx.fillStyle = t.id === 'tab-mute' && state.audioMuted ? HUD_THEME.copperAccent : 'rgba(72, 54, 38, 0.95)';
    roundRect(ctx, t.x, 7, t.w, 26, 4);
    ctx.fill();
    ctx.strokeStyle = HUD_THEME.brassRim;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = HUD_THEME.creamText;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(t.label, t.x + t.w * 0.5, 20);

    hitTargets.push({ id: t.id, x: t.x, y: 7, w: t.w, h: 26 });
  }
}

function drawLapAndPositionPlaques(ctx, state, player, pal) {
  // Big LAP plaque (top-left).
  const lx = 18;
  const ly = 50;
  const lw = 170;
  const lh = 66;
  drawBrassPlaque(ctx, lx, ly, lw, lh, HUD_THEME.panelBg);

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 11.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('LAP COUNTER', lx + 12, ly + 8);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 31px Georgia, serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`LAP ${Math.min(player.lap, PHYSICS_CONFIG.totalLaps)}/${PHYSICS_CONFIG.totalLaps}`, lx + 12, ly + lh - 7);

  // Big POSITION plaque right beside LAP plaque.
  const px = lx + lw + 12;
  const py = ly;
  const pw = 152;
  const ph = lh;
  drawBrassPlaque(ctx, px, py, pw, ph, player.rank === 1 ? 'rgba(46, 98, 102, 0.92)' : HUD_THEME.panelBg);

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 11.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('POSITION', px + 12, py + 8);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 31px Georgia, serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(`${formatOrdinal(player.rank)}`, px + 12, py + ph - 7);

  ctx.fillStyle = HUD_THEME.mutedText;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(`/ ${state.karts.length}`, px + pw - 12, py + ph - 11);
}

function drawNamedCornerBanner(ctx, corner, track, pal) {
  if (!corner) return;
  const bw = 388;
  const bh = 48;
  const bx = (VIEWPORT.width - bw) * 0.5;
  const by = 50;

  drawBrassPlaque(ctx, bx, by, bw, bh, HUD_THEME.panelLightBg);

  const arrow = corner.dir >= 0 ? '>>>' : '<<<';
  ctx.fillStyle = HUD_THEME.copperAccent;
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(`CORNER ${corner.number} OF 6   ${arrow}   ${track.circuit.region.toUpperCase()}`, bx + bw * 0.5, by + 6);

  ctx.fillStyle = HUD_THEME.inkText;
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textBaseline = 'bottom';
  ctx.fillText(corner.name.toUpperCase(), bx + bw * 0.5, by + bh - 6);
}

function drawMinimap(ctx, state, pal) {
  const mx = 1106;
  const my = 50;
  const mw = 156;
  const mh = 154;
  drawBrassPlaque(ctx, mx, my, mw, mh, HUD_THEME.panelBg);

  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText('CIRCUIT MAP', mx + mw * 0.5, my + 7);

  const pts = state.track.minimapPoints;
  if (!pts || pts.length < 3) return;
  const cx = mx + mw * 0.5;
  const cy = my + mh * 0.56;
  const rad = 52;

  // Base outline shadow & road path.
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.strokeStyle = 'rgba(20, 16, 12, 0.7)';
  ctx.lineWidth = 9;
  traceLoop(ctx, pts, cx, cy, rad);
  ctx.stroke();

  ctx.strokeStyle = pal.limestone;
  ctx.lineWidth = 5;
  traceLoop(ctx, pts, cx, cy, rad);
  ctx.stroke();

  // Highlight flooded sluice zones in bright teal along the minimap outline!
  for (let i = 0; i < pts.length; i += 1) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    if (a.sluiceZoneId >= 0) {
      const zone = state.sluice.zones[a.sluiceZoneId];
      if (zone && zone.waterLevel >= 0.45) {
        ctx.strokeStyle = '#5bb8be';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(cx + a.x * rad, cy + a.y * rad);
        ctx.lineTo(cx + b.x * rad, cy + b.y * rad);
        ctx.stroke();
      }
    }
  }

  // Start/finish gold pip on point 0.
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.fillRect(cx + pts[0].x * rad - 4, cy + pts[0].y * rad - 4, 8, 8);

  // Rival dots + prominent player dot.
  const totalSegs = state.track.totalSegments;
  const segLen = ROAD_CONFIG.segmentLength;
  for (let k = 0; k < state.karts.length; k += 1) {
    const kart = state.karts[k];
    if (kart.isPlayer) continue;
    const p = sampleMinimapPoint(pts, kart.z, totalSegs, segLen);
    ctx.fillStyle = kart.spec.primary;
    ctx.beginPath();
    ctx.arc(cx + p.x * rad, cy + p.y * rad, 3.6, 0, Math.PI * 2);
    ctx.fill();
  }

  const pp = sampleMinimapPoint(pts, state.player.z, totalSegs, segLen);
  ctx.fillStyle = '#fff6dc';
  ctx.beginPath();
  ctx.arc(cx + pp.x * rad, cy + pp.y * rad, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = state.player.spec.primary;
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.restore();
}

function drawHeldItemEmblem(ctx, state, player, pal, hitTargets) {
  const ix = 18;
  const iy = 128;
  const iw = 192;
  const ih = 86;
  drawBrassPlaque(ctx, ix, iy, iw, ih, HUD_THEME.panelBg);

  const isSpinning = player.rouletteTimer > 0;
  const shownItem = isSpinning
    ? ITEMS_CATALOG[Math.floor(player.rouletteCycle) % ITEMS_CATALOG.length]
    : player.heldItem;

  // Icon medallion on left.
  const iconCx = ix + 40;
  const iconCy = iy + ih * 0.5;
  ctx.fillStyle = shownItem ? shownItem.color : 'rgba(84, 70, 56, 0.55)';
  ctx.beginPath();
  ctx.arc(iconCx, iconCy, 28, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassRim;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  if (shownItem) {
    drawItemMiniGlyph(ctx, shownItem.id, iconCx, iconCy, 19, pal);
  } else {
    ctx.fillStyle = HUD_THEME.mutedText;
    ctx.font = 'bold 20px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('—', iconCx, iconCy);
  }

  ctx.textAlign = 'left';
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textBaseline = 'top';
  ctx.fillText(isSpinning ? 'ROULETTE...' : (shownItem ? `ITEM · ${shownItem.tag}` : 'NO ITEM HELD'), ix + 76, iy + 12);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.fillText(shownItem ? shownItem.shortName : 'GRAB CRATE', ix + 76, iy + 32);

  ctx.fillStyle = HUD_THEME.mutedText;
  ctx.font = '12px Georgia, serif';
  ctx.fillText(shownItem ? '[E] or Click Use' : 'Hit ? Crate Row', ix + 76, iy + 56);

  if (shownItem && !isSpinning) {
    hitTargets.push({ id: 'use-item', x: ix, y: iy, w: iw, h: ih });
  }
}

function drawIncomingItemWarning(ctx, warning, time, pal) {
  const pulse = 0.5 + 0.5 * Math.sin(time * 16);
  const bw = 372;
  const bh = 46;
  const bx = (VIEWPORT.width - bw) * 0.5;
  const by = 108;

  ctx.save();
  ctx.fillStyle = pulse > 0.5 ? 'rgba(156, 54, 38, 0.94)' : 'rgba(116, 42, 30, 0.94)';
  roundRect(ctx, bx, by, bw, bh, 7);
  ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassHighlight;
  ctx.lineWidth = 2.4;
  ctx.stroke();

  // Warning triangle badge on left.
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.beginPath();
  ctx.moveTo(bx + 26, by + 10);
  ctx.lineTo(bx + 42, by + 36);
  ctx.lineTo(bx + 10, by + 36);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = HUD_THEME.inkText;
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('!', bx + 26, by + 27);

  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(`${warning.label}  ·  ${warning.distanceMeters}m`, bx + 54, by + 23);
  ctx.restore();
}

/**
 * Compact interactive SLUICE DECISION CARD (mandatory cover & gameplay mechanism):
 * 1 = OPEN THE SLUICE (pontoon shortcut, slick)
 * 2 = KEEP IT DRY (grip line, +drift charge)
 */
function drawDecisionCard(ctx, state, pal, hitTargets) {
  const zone = state.sluice.zones[state.sluice.activeDecisionZoneId] || state.sluice.zones[0];
  const isFlooded = zone ? zone.targetFlooded : true;

  const cx = 928;
  const cy = 216;
  const cw = 334;
  const ch = 132;
  drawBrassPlaque(ctx, cx, cy, cw, ch, 'rgba(39, 30, 22, 0.93)');

  // Card header.
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.font = 'bold 11.5px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  const zName = (zone ? zone.name : 'BASIN 1').slice(0, 19).toUpperCase();
  ctx.fillText(`SLUICE · ${zName}`, cx + 12, cy + 9);

  // Live state pill on top-right of card.
  ctx.fillStyle = isFlooded ? HUD_THEME.tealAccent : HUD_THEME.copperAccent;
  roundRect(ctx, cx + cw - 86, cy + 6, 76, 20, 4);
  ctx.fill();
  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 11px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(isFlooded ? 'FLOODED' : 'DRAINED', cx + cw - 48, cy + 16);

  // Option 1: OPEN THE SLUICE
  const opt1Y = cy + 32;
  const optH = 42;
  drawDecisionButton(
    ctx,
    cx + 10,
    opt1Y,
    cw - 20,
    optH,
    '1',
    'OPEN THE SLUICE',
    'pontoon shortcut · slick spray',
    isFlooded,
    HUD_THEME.tealAccent,
  );
  hitTargets.push({ id: 'decision-1', x: cx + 10, y: opt1Y, w: cw - 20, h: optH });

  // Option 2: KEEP IT DRY
  const opt2Y = cy + 80;
  drawDecisionButton(
    ctx,
    cx + 10,
    opt2Y,
    cw - 20,
    optH,
    '2',
    'KEEP IT DRY',
    'grip line · +drift · culvert',
    !isFlooded,
    HUD_THEME.copperAccent,
  );
  hitTargets.push({ id: 'decision-2', x: cx + 10, y: opt2Y, w: cw - 20, h: optH });
}

function drawDecisionButton(ctx, x, y, w, h, keyNum, title, subtitle, active, accentColor) {
  ctx.fillStyle = active ? accentColor : 'rgba(66, 52, 38, 0.90)';
  roundRect(ctx, x, y, w, h, 5);
  ctx.fill();
  ctx.strokeStyle = active ? HUD_THEME.brassHighlight : HUD_THEME.brassRim;
  ctx.lineWidth = active ? 2.2 : 1.2;
  ctx.stroke();

  // Key badge [1] / [2].
  ctx.fillStyle = HUD_THEME.panelLightBg;
  roundRect(ctx, x + 7, y + 7, 28, h - 14, 4);
  ctx.fill();
  ctx.fillStyle = HUD_THEME.inkText;
  ctx.font = 'bold 16px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(keyNum, x + 21, y + h * 0.5);

  ctx.textAlign = 'left';
  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 14px Georgia, serif';
  ctx.textBaseline = 'top';
  ctx.fillText(title, x + 44, y + 5);

  ctx.fillStyle = active ? '#f6ebd2' : HUD_THEME.mutedText;
  ctx.font = '12px Georgia, serif';
  ctx.fillText(subtitle, x + 44, y + 23);

  if (active) {
    ctx.fillStyle = HUD_THEME.brassHighlight;
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('ACTIVE', x + w - 10, y + h * 0.5);
  }
}

function drawSluiceToast(ctx, text, timer, pal) {
  const alpha = clamp(timer / 0.6, 0, 1);
  ctx.save();
  ctx.globalAlpha = alpha;
  const w = 360;
  const h = 30;
  const x = (VIEWPORT.width - w) * 0.5;
  const y = 162;
  drawBrassPlaque(ctx, x, y, w, h, 'rgba(42, 74, 78, 0.92)');
  ctx.fillStyle = HUD_THEME.creamText;
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x + w * 0.5, y + h * 0.5);
  ctx.restore();
}

/**
 * Bottom mahogany-and-brass vehicle cockpit instrument strip with 7 LARGE round gauges:
 * 1. SPEED · 2. DRIFT · 3. SLUICE · 4. LAP · 5. POS · 6. ITEM · 7. BOOST / TIME
 * Positioned cleanly along y=672..782 so it frames—never hides—the foreground player kart!
 */
export function drawGaugeDashboard(ctx, state, player, pal) {
  const y0 = VIEWPORT.dashboardTopY;
  const h = VIEWPORT.controlsBarY - y0;
  const w = VIEWPORT.width;

  // Sculpted dark walnut & riveted brass instrument sill.
  const bgGrad = ctx.createLinearGradient(0, y0, 0, y0 + h);
  bgGrad.addColorStop(0, '#443222');
  bgGrad.addColorStop(0.2, '#34261a');
  bgGrad.addColorStop(1, '#221810');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, y0, w, h);

  // Top double brass rail molding.
  ctx.fillStyle = HUD_THEME.brassRim;
  ctx.fillRect(0, y0, w, 4);
  ctx.fillStyle = HUD_THEME.brassHighlight;
  ctx.fillRect(0, y0 + 1, w, 1.5);

  // Subtle decorative brass rivets between gauges.
  const cy = y0 + h * 0.52;
  const r = 46;
  const centers = [104, 282, 460, 640, 820, 998, 1176];

  for (let i = 0; i < centers.length - 1; i += 1) {
    const rx = (centers[i] + centers[i + 1]) * 0.5;
    ctx.fillStyle = HUD_THEME.brassShadow;
    ctx.beginPath();
    ctx.arc(rx, y0 + 16, 3.5, 0, Math.PI * 2);
    ctx.arc(rx, y0 + h - 14, 3.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = HUD_THEME.brassHighlight;
    ctx.beginPath();
    ctx.arc(rx - 0.8, y0 + 15.2, 1.5, 0, Math.PI * 2);
    ctx.arc(rx - 0.8, y0 + h - 14.8, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gauge 1: SPEED (km/h analog needle + big numeral).
  const kmh = Math.round((player.speed / PHYSICS_CONFIG.maxBaseSpeed) * 116);
  const speedFrac = clamp(kmh / 150, 0, 1);
  drawRoundBrassDial(ctx, centers[0], cy, r, {
    label: 'SPEED',
    value: String(kmh),
    sub: 'KM/H',
    arcFrac: speedFrac,
    arcColor: player.boostTimer > 0 ? '#d88b3a' : HUD_THEME.copperAccent,
    needle: true,
  });

  // Gauge 2: DRIFT CHARGE (tier color arc + tier readout).
  const maxDrift = PHYSICS_CONFIG.driftTierTimes[2];
  const driftFrac = clamp(player.driftCharge / maxDrift, 0, 1);
  const driftColor = player.driftTier === 3 ? '#4ea39b' : (player.driftTier === 2 ? '#cf7738' : '#d2a246');
  const driftVal = player.driftTier > 0 ? `T${player.driftTier}` : (player.boostTimer > 0 ? 'GO!' : '0%');
  drawRoundBrassDial(ctx, centers[1], cy, r, { label: 'DRIFT', value: driftVal, sub: player.driftTier > 0 ? 'BOOST RDY' : 'SHIFT', arcFrac: player.boostTimer > 0 ? 1 : driftFrac, arcColor: driftColor, needle: true });

  // Gauge 3: SLUICE WATER LEVEL (teal fill + OPEN/DRY state).
  const zone = state.sluice.zones[state.sluice.activeDecisionZoneId] || state.sluice.zones[0];
  const wl = zone ? zone.waterLevel : 0;
  drawRoundBrassDial(ctx, centers[2], cy, r, { label: 'SLUICE', value: `${Math.round(wl * 100)}%`, sub: wl >= 0.48 ? 'OPEN' : 'DRY', arcFrac: wl, arcColor: wl >= 0.48 ? '#4aa3aa' : '#b48d56', waterFill: wl });

  // Gauge 4: LAP COUNTER dial.
  const lapFrac = clamp(player.z / state.track.trackLength, 0, 1);
  drawRoundBrassDial(ctx, centers[3], cy, r, { label: 'LAP', value: `${Math.min(player.lap, PHYSICS_CONFIG.totalLaps)}/${PHYSICS_CONFIG.totalLaps}`, sub: `${Math.round(lapFrac * 100)}%`, arcFrac: lapFrac, arcColor: HUD_THEME.brassRim });

  // Gauge 5: POSITION dial (1/12).
  const posFrac = clamp(1 - (player.rank - 1) / Math.max(1, state.karts.length - 1), 0.08, 1);
  drawRoundBrassDial(ctx, centers[4], cy, r, { label: 'POS', value: `${player.rank}/${state.karts.length}`, sub: formatOrdinal(player.rank), arcFrac: posFrac, arcColor: player.rank <= 3 ? '#4c9684' : HUD_THEME.copperAccent });

  // Gauge 6: ITEM READY / COOLDOWN dial with mini icon!
  const itemReady = Boolean(player.heldItem && player.rouletteTimer <= 0);
  const itemFrac = itemReady ? 1 : (player.rouletteTimer > 0 ? 0.65 : clamp(1 - player.itemCooldown / 1.25, 0, 0.35));
  drawRoundBrassDial(ctx, centers[5], cy, r, { label: 'ITEM', value: itemReady ? '' : (player.rouletteTimer > 0 ? '...' : 'NONE'), sub: itemReady ? player.heldItem.shortName.slice(0, 7) : 'CRATE', arcFrac: itemFrac, arcColor: itemReady ? player.heldItem.color : '#7b6c5c', itemIcon: itemReady ? player.heldItem : null, pal });

  // Gauge 7: BOOST / RACE TIME dial.
  const boostFrac = clamp(player.boostTimer / 2.4, 0, 1);
  drawRoundBrassDial(ctx, centers[6], cy, r, { label: player.boostTimer > 0 ? 'BOOST' : 'TIME', value: formatRaceTime(state.raceTime), sub: player.boostTimer > 0 ? 'SURGE' : 'CLOCK', arcFrac: player.boostTimer > 0 ? boostFrac : ((state.raceTime % 60) / 60), arcColor: player.boostTimer > 0 ? '#d88b3a' : HUD_THEME.brassRim, smallValue: true });
}

function drawRoundBrassDial(ctx, cx, cy, r, cfg) {
  ctx.save();
  const rimGrad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rimGrad.addColorStop(0, HUD_THEME.brassHighlight); rimGrad.addColorStop(0.5, HUD_THEME.brassRim); rimGrad.addColorStop(1, HUD_THEME.brassShadow);
  ctx.fillStyle = rimGrad; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();

  const innerR = r - 5.5;
  ctx.fillStyle = '#f2e8d2'; ctx.beginPath(); ctx.arc(cx, cy, innerR, 0, Math.PI * 2); ctx.fill();

  if (typeof cfg.waterFill === 'number') {
    ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, innerR - 1, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = 'rgba(56, 134, 140, 0.34)';
    ctx.fillRect(cx - innerR, cy + innerR - cfg.waterFill * innerR * 1.8, innerR * 2, innerR * 2);
    ctx.restore();
  }

  const startA = Math.PI * 0.78, spanA = Math.PI * 1.44;
  ctx.strokeStyle = 'rgba(56, 44, 32, 0.16)'; ctx.lineWidth = 6.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(cx, cy, innerR - 5.5, startA, startA + spanA); ctx.stroke();
  if (cfg.arcFrac > 0.01) {
    ctx.strokeStyle = cfg.arcColor; ctx.beginPath(); ctx.arc(cx, cy, innerR - 5.5, startA, startA + spanA * clamp(cfg.arcFrac, 0, 1)); ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(42, 33, 24, 0.38)'; ctx.lineWidth = 1.2;
  for (let t = 0; t <= 8; t += 1) {
    const a = startA + (t / 8) * spanA;
    ctx.beginPath(); ctx.moveTo(cx + Math.cos(a) * (innerR - 10), cy + Math.sin(a) * (innerR - 10)); ctx.lineTo(cx + Math.cos(a) * (innerR - 2), cy + Math.sin(a) * (innerR - 2)); ctx.stroke();
  }

  if (cfg.needle) {
    const na = startA + clamp(cfg.arcFrac, 0, 1) * spanA;
    ctx.strokeStyle = HUD_THEME.copperAccent; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(cx - Math.cos(na) * 6, cy - Math.sin(na) * 6); ctx.lineTo(cx + Math.cos(na) * (innerR - 11), cy + Math.sin(na) * (innerR - 11)); ctx.stroke();
  }

  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#5a4632'; ctx.font = 'bold 9.5px Georgia, serif'; ctx.fillText(cfg.label, cx, cy - 22);
  if (cfg.itemIcon) {
    ctx.fillStyle = cfg.itemIcon.color; ctx.beginPath(); ctx.arc(cx, cy + 1, 14, 0, Math.PI * 2); ctx.fill();
    drawItemMiniGlyph(ctx, cfg.itemIcon.id, cx, cy + 1, 10, cfg.pal);
  } else {
    ctx.fillStyle = HUD_THEME.inkText; ctx.font = `bold ${cfg.smallValue ? 15 : 21}px Georgia, serif`; ctx.fillText(cfg.value, cx, cy + 2);
  }
  ctx.fillStyle = '#6c563f'; ctx.font = 'bold 9px Georgia, serif'; ctx.fillText(cfg.sub, cx, cy + 24);
  ctx.restore();
}

function drawControlsFooter(ctx) {
  const y = VIEWPORT.controlsBarY;
  ctx.fillStyle = '#1b140e'; ctx.fillRect(0, y, VIEWPORT.width, VIEWPORT.height - y);
  ctx.fillStyle = HUD_THEME.mutedText; ctx.font = '11px Georgia, serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('WASD / Arrows Steer & Drive  ·  Shift / Space Drift & Boost  ·  E / Click Use Item  ·  1 Open Sluice / 2 Keep Dry  ·  Tab Atlas  ·  C Cup  ·  P Pause  ·  R Restart  ·  M Mute', VIEWPORT.width * 0.5, y + 9);
}

function drawBrassPlaque(ctx, x, y, w, h, bg) {
  ctx.fillStyle = bg; roundRect(ctx, x, y, w, h, 7); ctx.fill();
  ctx.strokeStyle = HUD_THEME.brassRim; ctx.lineWidth = 2; ctx.stroke();
}

function traceLoop(ctx, pts, cx, cy, rad) {
  ctx.beginPath();
  for (let i = 0; i < pts.length; i += 1) {
    const px = cx + pts[i].x * rad, py = cy + pts[i].y * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function sampleMinimapPoint(pts, z, totalSegs, segLen) {
  const frac = ((z / (totalSegs * segLen)) % 1 + 1) % 1;
  return pts[Math.floor(frac * pts.length) % pts.length];
}
