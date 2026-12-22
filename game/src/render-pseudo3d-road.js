// Painterly pseudo-3D road, sky, terraced aqueduct backdrop, sluice canal channels,
// floating pontoon shortcut ramps, and dry culvert bays for Sluiceway Grand Prix.

import { VIEWPORT, ROAD_CONFIG } from './config-palette-physics.js';
import { clamp, lerp, wrapIndex } from './rng-seeded-deterministic.js';

/** Project a world-space point into 1280x800 screen coordinates using classic pseudo-3D perspective. */
export function projectPoint(p, cameraX, cameraY, cameraZ, cameraDepth, width, height, horizonY, roadHalfWidth) {
  const camX = p.world.x - cameraX;
  const camY = p.world.y - cameraY;
  const camZ = Math.max(12, p.world.z - cameraZ);
  const scale = cameraDepth / camZ;

  p.camera.x = camX;
  p.camera.y = camY;
  p.camera.z = camZ;

  p.screen.scale = scale;
  p.screen.x = Math.round(width * 0.5 + scale * camX * width * 0.5);
  p.screen.y = Math.round(horizonY - scale * camY * height * 0.5);
  p.screen.w = Math.round(scale * roadHalfWidth * width * 0.5);
}

/** Draw warm sunlit cream sky, terraced aqueduct hills, cypress ridges, and clouds. */
export function renderWorldBackground(ctx, state, horizonY, skyOffset) {
  const pal = state.track.palette;
  const w = VIEWPORT.width;
  const skyBottom = clamp(horizonY + 12, 160, VIEWPORT.dashboardTopY);

  // Warm cream-to-ochre atmospheric sky gradient (no garish neon).
  const skyGrad = ctx.createLinearGradient(0, 0, 0, skyBottom);
  skyGrad.addColorStop(0, pal.skyTop);
  skyGrad.addColorStop(0.55, pal.skyMid);
  skyGrad.addColorStop(1, pal.skyHorizon);
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, skyBottom + 4);

  // Soft low Mediterranean sun with warm diffused halo.
  const sunX = ((w * 0.74 - skyOffset * 0.14) % (w + 300) + (w + 300)) % (w + 300) - 150;
  const sunY = skyBottom * 0.36;
  const halo = ctx.createRadialGradient(sunX, sunY, 16, sunX, sunY, 175);
  halo.addColorStop(0, pal.sunColor);
  halo.addColorStop(0.35, pal.sunHalo);
  halo.addColorStop(1, 'rgba(246, 235, 208, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 175, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, 34, 0, Math.PI * 2);
  ctx.fill();

  // Layered painterly sunlit cream clouds.
  drawCloudBand(ctx, w, skyBottom, skyOffset * 0.18, pal);

  // Far terraced mountain range.
  drawHillLayer(ctx, w, skyBottom, skyOffset * 0.30, 88, 0.0042, pal.hillFar, 1.3);

  // Distant stone aqueduct viaduct spanning the valley silhouette.
  drawDistantAqueduct(ctx, w, skyBottom - 26, skyOffset * 0.44, pal);

  // Mid olive hills with retaining terrace bands.
  drawHillLayer(ctx, w, skyBottom, skyOffset * 0.56, 56, 0.0068, pal.hillMid, 2.7);
  drawTerraceStripes(ctx, w, skyBottom, skyOffset * 0.56, pal);

  // Near cypress & hillside village ridge.
  drawHillLayer(ctx, w, skyBottom, skyOffset * 0.85, 32, 0.0095, pal.hillNear, 0.6);
  drawHorizonCypressAndVillas(ctx, w, skyBottom, skyOffset * 0.85, pal);

  // Warm ground fill below horizon before road segments paint over.
  ctx.fillStyle = pal.grassDark;
  ctx.fillRect(0, skyBottom - 2, w, VIEWPORT.dashboardTopY - skyBottom + 10);
}

function drawCloudBand(ctx, w, skyBottom, offset, pal) {
  ctx.save();
  ctx.fillStyle = 'rgba(252, 247, 235, 0.62)';
  const span = 340;
  const start = -((offset % span) + span) % span;
  for (let x = start - span; x < w + span; x += span) {
    const baseY = skyBottom * 0.25 + Math.sin(x * 0.015) * 18;
    ctx.beginPath();
    ctx.ellipse(x + 65, baseY, 72, 18, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 115, baseY - 10, 52, 16, 0, 0, Math.PI * 2);
    ctx.ellipse(x + 160, baseY + 2, 58, 14, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawHillLayer(ctx, w, baseY, offset, amp, freq, color, phase) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY + 6);
  for (let x = 0; x <= w; x += 24) {
    const t = (x + offset) * freq + phase;
    const h = Math.sin(t) * amp * 0.58 + Math.sin(t * 2.1 + 1.1) * amp * 0.28 + amp * 0.55;
    ctx.lineTo(x, baseY - h);
  }
  ctx.lineTo(w, baseY + 6);
  ctx.closePath();
  ctx.fill();
}

function drawDistantAqueduct(ctx, w, baseY, offset, pal) {
  ctx.save();
  const archSpan = 42;
  const topY = baseY - 38;
  const start = -((offset % (archSpan * 12)) + archSpan * 12) % (archSpan * 12);

  ctx.fillStyle = pal.limestone;
  ctx.globalAlpha = 0.72;
  ctx.fillRect(0, topY, w, 9);

  for (let x = start - archSpan * 2; x < w + archSpan * 2; x += archSpan) {
    // Pillar legs
    ctx.fillRect(x, topY + 8, 10, 44);
    // Arch spandrel
    ctx.beginPath();
    ctx.moveTo(x + 10, topY + 8);
    ctx.lineTo(x + archSpan, topY + 8);
    ctx.lineTo(x + archSpan, topY + 22);
    ctx.arc(x + 10 + (archSpan - 10) * 0.5, topY + 22, (archSpan - 10) * 0.5, 0, Math.PI, true);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawTerraceStripes(ctx, w, baseY, offset, pal) {
  ctx.save();
  ctx.strokeStyle = pal.terraceWall;
  ctx.globalAlpha = 0.35;
  ctx.lineWidth = 2;
  for (let row = 0; row < 2; row += 1) {
    ctx.beginPath();
    const rowLift = 16 + row * 15;
    for (let x = 0; x <= w; x += 32) {
      const t = (x + offset) * 0.0068 + 2.7;
      const y = baseY - rowLift - Math.sin(t) * 18;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawHorizonCypressAndVillas(ctx, w, baseY, offset, pal) {
  ctx.save();
  const step = 160;
  const start = -((offset % step) + step) % step;
  for (let x = start - step; x < w + step; x += step) {
    const t = (x + offset) * 0.0095 + 0.6;
    const ridgeY = baseY - (Math.sin(t) * 18 + 20);
    // Tiny terraced villa silhouette on hill crest
    ctx.fillStyle = pal.creamPlaster;
    ctx.fillRect(x + 28, ridgeY - 12, 24, 14);
    ctx.fillStyle = pal.terracotta;
    ctx.beginPath();
    ctx.moveTo(x + 25, ridgeY - 11);
    ctx.lineTo(x + 40, ridgeY - 19);
    ctx.lineTo(x + 55, ridgeY - 11);
    ctx.closePath();
    ctx.fill();
    // Slender cypress cluster
    ctx.fillStyle = pal.hedge;
    for (let c = 0; c < 3; c += 1) {
      const cx = x + 64 + c * 9;
      ctx.beginPath();
      ctx.ellipse(cx, ridgeY - 8 - (c === 1 ? 5 : 0), 3.5, 11 + (c === 1 ? 4 : 0), 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/**
 * Project and paint the complete pseudo-3D road surface, kerbs, worn racing line,
 * sluice water canals, floating pontoon shortcut ramps, and dry culvert lanes.
 * Returns metadata needed by the depth-sorted sprite & kart renderer.
 */
export function renderPseudo3DRoad(ctx, state) {
  const track = state.track;
  const pal = track.palette;
  const segments = track.segments;
  const totalSegs = track.totalSegments;
  const segLen = ROAD_CONFIG.segmentLength;
  const player = state.player;
  const width = VIEWPORT.width;
  const height = VIEWPORT.height;

  // Dynamic camera behind the player kart, subtly widening FOV during boost.
  const camOffsetZ = 720;
  const cameraZ = (player.z - camOffsetZ + track.trackLength) % track.trackLength;
  const baseIndex = wrapIndex(Math.floor(cameraZ / segLen), totalSegs);
  const basePercent = (cameraZ % segLen) / segLen;

  const baseSeg = segments[baseIndex];
  const playerSeg = segments[wrapIndex(Math.floor(player.z / segLen), totalSegs)];
  const playerPercent = (player.z % segLen) / segLen;
  const playerY = lerp(playerSeg.p1.world.y, playerSeg.p2.world.y, playerPercent);

  const cameraX = player.x * ROAD_CONFIG.roadHalfWidth * 0.78;
  const cameraY = playerY + ROAD_CONFIG.cameraHeight + player.zHeight * 0.55;
  const boostFovKick = player.boostTimer > 0 ? -0.05 : 0;
  const cameraDepth = ROAD_CONFIG.cameraDepth + boostFovKick;

  // Pitch horizon gently with road slope.
  const slope = (playerSeg.p2.world.y - playerSeg.p1.world.y) / segLen;
  const horizonY = clamp(VIEWPORT.horizonBaseY + slope * 78, 228, 326);

  // Draw painterly sky & terraced aqueduct backdrop first.
  const skyOffset = state.skyScroll || 0;
  renderWorldBackground(ctx, state, horizonY, skyOffset);

  const drawDist = ROAD_CONFIG.drawDistance;
  const projected = [];
  let maxY = VIEWPORT.dashboardTopY + 14;
  let xOffset = 0;
  let dx = -(baseSeg.curve * basePercent);

  // Forward projection pass to compute screen polygons and hill clip heights.
  for (let n = 0; n < drawDist; n += 1) {
    const segIdx = wrapIndex(baseIndex + n, totalSegs);
    const seg = segments[segIdx];
    const looped = segIdx < baseIndex;
    const loopZ = looped ? track.trackLength : 0;

    projectPoint(
      seg.p1,
      cameraX - xOffset,
      cameraY,
      cameraZ - loopZ,
      cameraDepth,
      width,
      height,
      horizonY,
      ROAD_CONFIG.roadHalfWidth,
    );
    projectPoint(
      seg.p2,
      cameraX - xOffset - dx,
      cameraY,
      cameraZ - loopZ,
      cameraDepth,
      width,
      height,
      horizonY,
      ROAD_CONFIG.roadHalfWidth,
    );

    xOffset += dx;
    dx += seg.curve;

    seg.clip = maxY;
    if (seg.p1.camera.z <= 260 || seg.p2.screen.y >= seg.p1.screen.y || seg.p2.screen.y >= maxY) {
      projected.push({ seg, visible: false, clipY: maxY, step: n });
      continue;
    }

    projected.push({ seg, visible: true, clipY: maxY, step: n });
    maxY = seg.p2.screen.y;
  }

  // Paint road polygons back-to-front so nearer hills cleanly mask farther sections.
  const shimmerTime = state.raceTime * 3.4;
  for (let i = projected.length - 1; i >= 0; i -= 1) {
    const entry = projected[i];
    if (!entry.visible) continue;
    const seg = entry.seg;
    const p1 = seg.p1.screen;
    const p2 = seg.p2.screen;
    const x1 = p1.x;
    const y1 = p1.y;
    const w1 = p1.w;
    const x2 = p2.x;
    const y2 = p2.y;
    const w2 = p2.w;

    const zone = seg.sluiceZoneId >= 0 ? state.sluice.zones[seg.sluiceZoneId] : null;
    const waterLevel = zone ? zone.waterLevel : 0;
    const isWet = zone ? waterLevel >= 0.48 : false;

    // 1. Full-width terraced grass / limestone verge band.
    ctx.fillStyle = seg.rumbleDark ? pal.grassDark : pal.grassLight;
    ctx.fillRect(0, y2, width, y1 - y2 + 1);

    // Subtle limestone retaining terrace wall bands on outer hillsides.
    const wallW1 = w1 * 2.55;
    const wallW2 = w2 * 2.55;
    drawQuad(ctx, x1 - wallW1, y1, x1 - w1 * 2.35, y1, x2 - w2 * 2.35, y2, x2 - wallW2, y2, pal.terraceWall);
    drawQuad(ctx, x1 + w1 * 2.35, y1, x1 + wallW1, y1, x2 + wallW2, y2, x2 + w2 * 2.35, y2, pal.terraceWall);

    // 2. Sluice Canal Channel beside the track (visibly flooded teal water vs drained stone bed!).
    if (zone && seg.canalSide !== 0) {
      drawSluiceCanalSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2, shimmerTime);
    }

    // 3. Dry Culvert Shortcut bay on the opposite side of sluice basins!
    if (zone && seg.isCulvertSpan) {
      drawDryCulvertSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2);
    }

    // 4. Crisp terracotta & cream alternating kerbs defining track edges clearly.
    const kerbW1 = w1 * 1.13;
    const kerbW2 = w2 * 1.13;
    const kerbColor = seg.rumbleDark ? pal.kerbDark : pal.kerbLight;
    drawQuad(ctx, x1 - kerbW1, y1, x1 - w1, y1, x2 - w2, y2, x2 - kerbW2, y2, kerbColor);
    drawQuad(ctx, x1 + w1, y1, x1 + kerbW1, y1, x2 + kerbW2, y2, x2 + w2, y2, kerbColor);

    // 5. Main paved limestone road (darkens with teal specular sheen when sluice basin is flooded).
    let roadColor = seg.roadDark ? pal.roadDark : pal.roadLight;
    if (isWet) {
      roadColor = seg.roadDark ? pal.roadWetDark : pal.roadWetLight;
    }
    drawQuad(ctx, x1 - w1, y1, x1 + w1, y1, x2 + w2, y2, x2 - w2, y2, roadColor);

    // Wet surface specular water-film gleam when flooded.
    if (isWet && seg.index % 2 === 0) {
      const gleamAlpha = clamp((waterLevel - 0.4) * 0.34, 0.06, 0.24);
      const gx1 = x1 + Math.sin(seg.index * 0.45 + shimmerTime) * w1 * 0.28;
      const gx2 = x2 + Math.sin((seg.index + 1) * 0.45 + shimmerTime) * w2 * 0.28;
      drawQuad(
        ctx,
        gx1 - w1 * 0.34,
        y1,
        gx1 + w1 * 0.34,
        y1,
        gx2 + w2 * 0.34,
        y2,
        gx2 - w2 * 0.34,
        y2,
        `rgba(182, 224, 220, ${gleamAlpha.toFixed(3)})`,
      );
    }

    // 6. Subtle worn darker racing-line groove teaching players the fastest corner line!
    const nextSeg = segments[wrapIndex(seg.index + 1, totalSegs)];
    const rl1 = x1 + seg.racingLineX * w1;
    const rl2 = x2 + nextSeg.racingLineX * w2;
    drawQuad(ctx, rl1 - w1 * 0.16, y1, rl1 + w1 * 0.16, y1, rl2 + w2 * 0.16, y2, rl2 - w2 * 0.16, y2, pal.racingLine);

    // 7. Crisp cream lane dashes on dry straightaways/curves.
    if (seg.rumbleDark && !seg.isStartFinish) {
      const laneW1 = w1 * 0.024;
      const laneW2 = w2 * 0.024;
      for (const frac of [-0.34, 0.34]) {
        const lx1 = x1 + frac * w1;
        const lx2 = x2 + frac * w2;
        drawQuad(ctx, lx1 - laneW1, y1, lx1 + laneW1, y1, lx2 + laneW2, y2, lx2 - laneW2, y2, 'rgba(241, 232, 212, 0.45)');
      }
    }

    // 8. Painted brass Sluice Wheel Trigger Pad on road shoulder before the sluice arch.
    if (seg.hasWheelPad) {
      const wx1 = x1 + seg.wheelPadX * w1;
      const wx2 = x2 + seg.wheelPadX * w2;
      drawQuad(ctx, wx1 - w1 * 0.24, y1, wx1 + w1 * 0.24, y1, wx2 + w2 * 0.24, y2, wx2 - w2 * 0.24, y2, pal.brass);
      drawQuad(ctx, wx1 - w1 * 0.15, y1, wx1 + w1 * 0.15, y1, wx2 + w2 * 0.15, y2, wx2 - w2 * 0.15, y2, pal.waterMid);
    }

    // 9. Start / Finish chequered limestone stripe!
    if (seg.isStartFinish) {
      const cells = 10;
      const stepW1 = (w1 * 2) / cells;
      const stepW2 = (w2 * 2) / cells;
      for (let c = 0; c < cells; c += 1) {
        const isDark = (c + seg.index) % 2 === 0;
        drawQuad(
          ctx,
          x1 - w1 + c * stepW1,
          y1,
          x1 - w1 + (c + 1) * stepW1,
          y1,
          x2 - w2 + (c + 1) * stepW2,
          y2,
          x2 - w2 + c * stepW2,
          y2,
          isDark ? pal.walnut : pal.parchment,
        );
      }
    }

    // 10. Floating Cedar & Brass Pontoon Shortcut Ramp beside the road when in pontoon span!
    if (zone && seg.isPontoonSpan) {
      drawPontoonShortcutSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2);
    }
  }

  return {
    projected,
    baseIndex,
    cameraX,
    cameraY,
    cameraZ,
    cameraDepth,
    horizonY,
  };
}

/** Paint the terraced stone sluice channel — full shimmering turquoise water vs recessed dry bed. */
function drawSluiceCanalSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2, shimmerTime) {
  const s = seg.canalSide;
  const inner1 = x1 + s * w1 * 1.12;
  const outer1 = x1 + s * w1 * 1.96;
  const inner2 = x2 + s * w2 * 1.12;
  const outer2 = x2 + s * w2 * 1.96;

  // Stone masonry canal parapet edge.
  const bankIn1 = x1 + s * w1 * 1.94;
  const bankOut1 = x1 + s * w1 * 2.12;
  const bankIn2 = x2 + s * w2 * 1.94;
  const bankOut2 = x2 + s * w2 * 2.12;
  drawQuad(ctx, bankIn1, y1, bankOut1, y1, bankOut2, y2, bankIn2, y2, pal.limestone);

  const wl = zone.waterLevel;
  if (wl >= 0.35) {
    // Flooded canal brimming with deep teal water + animated white foam ripples.
    const waterColor = seg.roadDark ? pal.waterDeep : pal.waterMid;
    drawQuad(ctx, inner1, y1, outer1, y1, outer2, y2, inner2, y2, waterColor);

    // Sunlit foam crest lapping against the road masonry wall.
    const foamShift = Math.sin(seg.index * 0.7 + shimmerTime) * 0.04;
    const fIn1 = x1 + s * w1 * (1.14 + foamShift);
    const fOut1 = x1 + s * w1 * (1.26 + foamShift);
    const fIn2 = x2 + s * w2 * (1.14 + foamShift);
    const fOut2 = x2 + s * w2 * (1.26 + foamShift);
    drawQuad(ctx, fIn1, y1, fOut1, y1, fOut2, y2, fIn2, y2, pal.waterFoam);

    // Mid-channel shimmer ripple.
    if (seg.index % 3 === 0) {
      const rIn1 = x1 + s * w1 * 1.56;
      const rOut1 = x1 + s * w1 * 1.88;
      const rIn2 = x2 + s * w2 * 1.56;
      const rOut2 = x2 + s * w2 * 1.88;
      drawQuad(ctx, rIn1, y1, rOut1, y1, rOut2, y2, rIn2, y2, 'rgba(222, 241, 236, 0.38)');
    }
  } else {
    // Drained canal exposing sun-baked stone channel floor + thin central damp trickle.
    const dryColor = seg.roadDark ? pal.dryBedDark : pal.dryBedLight;
    drawQuad(ctx, inner1, y1, outer1, y1, outer2, y2, inner2, y2, dryColor);

    const trickleIn1 = x1 + s * w1 * 1.56;
    const trickleOut1 = x1 + s * w1 * 1.72;
    const trickleIn2 = x2 + s * w2 * 1.56;
    const trickleOut2 = x2 + s * w2 * 1.72;
    drawQuad(ctx, trickleIn1, y1, trickleOut1, y1, trickleOut2, y2, trickleIn2, y2, 'rgba(63, 128, 134, 0.45)');
  }
}

/** Paint the floating cedar-and-brass Pontoon Shortcut deck (raises flush with track when flooded). */
function drawPontoonShortcutSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2) {
  const s = seg.pontoonSide;
  const heightFrac = zone.pontoonHeight;
  const raised = heightFrac >= 0.48;

  // Vertical lift offset so the pontoon visibly sinks into the canal when drained and rises flush when flooded.
  const sinkPx1 = (1 - heightFrac) * Math.min(26, w1 * 0.08);
  const sinkPx2 = (1 - heightFrac) * Math.min(26, w2 * 0.08);

  const pIn1 = x1 + s * w1 * 0.96;
  const pOut1 = x1 + s * w1 * 1.58;
  const pIn2 = x2 + s * w2 * 0.96;
  const pOut2 = x2 + s * w2 * 1.58;

  // Brass flotation rail along outer edge of pontoon.
  const railIn1 = x1 + s * w1 * 1.54;
  const railOut1 = x1 + s * w1 * 1.65;
  const railIn2 = x2 + s * w2 * 1.54;
  const railOut2 = x2 + s * w2 * 1.65;

  const deckColor = raised
    ? (seg.roadDark ? pal.pontoonPlank : pal.pontoonWood)
    : 'rgba(104, 88, 66, 0.62)';

  drawQuad(ctx, pIn1, y1 + sinkPx1, pOut1, y1 + sinkPx1, pOut2, y2 + sinkPx2, pIn2, y2 + sinkPx2, deckColor);
  drawQuad(
    ctx,
    railIn1,
    y1 + sinkPx1,
    railOut1,
    y1 + sinkPx1,
    railOut2,
    y2 + sinkPx2,
    railIn2,
    y2 + sinkPx2,
    raised ? pal.brass : pal.brassDark,
  );

  // Cream chevron planks painted on raised pontoon deck so shortcut reads at a glance!
  if (raised && seg.index % 3 === 0) {
    const cIn1 = x1 + s * w1 * 1.14;
    const cOut1 = x1 + s * w1 * 1.40;
    const cIn2 = x2 + s * w2 * 1.14;
    const cOut2 = x2 + s * w2 * 1.40;
    drawQuad(ctx, cIn1, y1 + sinkPx1, cOut1, y1 + sinkPx1, cOut2, y2 + sinkPx2, cIn2, y2 + sinkPx2, 'rgba(246, 236, 210, 0.72)');
  }
}

/** Paint the dry culvert shortcut lane on the inside verge opposite the canal. */
function drawDryCulvertSegment(ctx, seg, zone, pal, x1, y1, w1, x2, y2, w2) {
  const s = seg.culvertSide;
  const dryOpen = zone.waterLevel <= 0.42;
  const cIn1 = x1 + s * w1 * 1.04;
  const cOut1 = x1 + s * w1 * 1.52;
  const cIn2 = x2 + s * w2 * 1.04;
  const cOut2 = x2 + s * w2 * 1.52;

  const fill = dryOpen
    ? (seg.roadDark ? pal.dryBedDark : pal.limestone)
    : pal.waterDeep;
  drawQuad(ctx, cIn1, y1, cOut1, y1, cOut2, y2, cIn2, y2, fill);

  if (dryOpen && seg.index % 4 === 0) {
    const mIn1 = x1 + s * w1 * 1.18;
    const mOut1 = x1 + s * w1 * 1.36;
    const mIn2 = x2 + s * w2 * 1.18;
    const mOut2 = x2 + s * w2 * 1.36;
    drawQuad(ctx, mIn1, y1, mOut1, y1, mOut2, y2, mIn2, y2, pal.brass);
  }
}

function drawQuad(ctx, x1, y1, x2, y2, x3, y3, x4, y4, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.lineTo(x3, y3);
  ctx.lineTo(x4, y4);
  ctx.closePath();
  ctx.fill();
}

/** Shared rounded-rectangle Canvas 2D path helper used across world, HUD, and screen renderers. */
export function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}
