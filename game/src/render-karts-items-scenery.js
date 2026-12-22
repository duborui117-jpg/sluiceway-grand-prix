// Depth-sorted world sprites, sluice gate arches, corner signboards, item crates,
// hazards, projectiles, rival karts, LARGE foreground player kart, wheel spray,
// restrained drift sparks, single-spin brass stars, and finish confetti petals.

import { VIEWPORT, ROAD_CONFIG } from './config-palette-physics.js';
import { clamp, wrapIndex } from './rng-seeded-deterministic.js';
import { roundRect } from './render-pseudo3d-road.js';

/** Render all trackside scenery, arches, crates, hazards, rivals, and foreground player kart. */
export function renderTrackSpritesAndKarts(ctx, state, roadFrame) {
  const { projected, baseIndex } = roadFrame;
  const track = state.track;
  const pal = track.palette;
  const segLen = ROAD_CONFIG.segmentLength;
  const totalSegs = track.totalSegments;

  // Map dynamic world entities (rivals, crates, hazards, projectiles) onto segment indices.
  const segBuckets = new Map();
  const addBucket = (segIdx, item) => {
    let list = segBuckets.get(segIdx);
    if (!list) {
      list = [];
      segBuckets.set(segIdx, list);
    }
    list.push(item);
  };

  // Item crates.
  for (let r = 0; r < track.crateRows.length; r += 1) {
    const row = track.crateRows[r];
    for (let c = 0; c < row.crates.length; c += 1) {
      const crate = row.crates[c];
      if (!crate.active) continue;
      addBucket(row.segIndex, { type: 'crate', crate });
    }
  }

  // Deployed hazards.
  for (let h = 0; h < state.items.hazards.length; h += 1) {
    const haz = state.items.hazards[h];
    const segIdx = wrapIndex(Math.floor(haz.z / segLen), totalSegs);
    addBucket(segIdx, { type: 'hazard', haz });
  }

  // Active projectiles (Echo Horn sound rings / Lantern Flares).
  for (let p = 0; p < state.items.projectiles.length; p += 1) {
    const proj = state.items.projectiles[p];
    const segIdx = wrapIndex(Math.floor(proj.z / segLen), totalSegs);
    addBucket(segIdx, { type: 'projectile', proj });
  }

  // Rival karts.
  for (let k = 0; k < state.karts.length; k += 1) {
    const kart = state.karts[k];
    if (kart.isPlayer) continue;
    const segIdx = wrapIndex(Math.floor(kart.z / segLen), totalSegs);
    addBucket(segIdx, { type: 'rival', kart });
  }

  // Walk projected segments back-to-front (painter's algorithm) with hill & near-plane culling!
  for (let i = projected.length - 1; i >= 1; i -= 1) {
    const entry = projected[i];
    const seg = entry.seg;
    const p1 = seg.p1.screen;
    const camZ = seg.p1.camera ? seg.p1.camera.z : 0;
    // Critically cull near-camera / behind-lens segments so close arches never explode across the frame!
    if (!p1 || p1.scale <= 0 || camZ < 580 || p1.y < 40 || p1.y > VIEWPORT.dashboardTopY + 95 || p1.w > 780) {
      continue;
    }

    const clipY = entry.clipY;
    const baseScale = p1.scale * VIEWPORT.width * 0.5;
    if (baseScale < 0.015) continue;

    // 1. Static roadside & overhead sprites attached to this segment.
    for (let s = 0; s < seg.sprites.length; s += 1) {
      const sp = seg.sprites[s];
      drawTrackSceneryProp(ctx, state, sp, p1, clipY, pal);
    }

    // 2. Dynamic entities on this segment (crates, hazards, projectiles, rivals).
    const dynamic = segBuckets.get(seg.index);
    if (dynamic) {
      for (let d = 0; d < dynamic.length; d += 1) {
        const obj = dynamic[d];
        if (obj.type === 'crate') {
          const sx = p1.x + obj.crate.x * p1.w;
          const size = clamp(p1.w * 0.24, 8, 84);
          if (p1.y - size * 1.4 < clipY) {
            drawItemCrate(ctx, sx, p1.y, size, obj.crate.bobPhase, pal, clipY);
          }
        } else if (obj.type === 'hazard') {
          const sx = p1.x + obj.haz.x * p1.w;
          const size = clamp(p1.w * 0.26, 8, 88);
          drawHazardSprite(ctx, obj.haz.kind, sx, p1.y, size, pal, clipY);
        } else if (obj.type === 'projectile') {
          const sx = p1.x + obj.proj.x * p1.w;
          const size = clamp(p1.w * 0.30, 12, 108);
          drawProjectileSprite(ctx, obj.proj.kind, sx, p1.y, size, state.raceTime, pal, clipY);
        } else if (obj.type === 'rival') {
          const kart = obj.kart;
          const sx = p1.x + kart.x * p1.w;
          const kartWidth = clamp(p1.w * 0.48, 16, 206);
          const hopPx = kart.zHeight * p1.scale * 260;
          if (p1.y - kartWidth * 0.9 < clipY) {
            drawKartDetailed(ctx, kart, sx, p1.y - hopPx, kartWidth, false, state.raceTime, pal, clipY);
            // Floating crisp name + position tag for nearby visible rivals.
            if (kartWidth >= 34 && p1.y - kartWidth * 0.95 < clipY) {
              drawRivalNameTag(ctx, kart, sx, p1.y - hopPx - kartWidth * 0.78, kartWidth, pal);
            }
          }
        }
      }
    }
  }

  // 3. LARGE foreground player kart (rear 3/4 view, unobstructed above the 7-gauge dashboard).
  const player = state.player;
  const playerScreenX = VIEWPORT.width * 0.5 + player.steerVisual * 26;
  const bounce = Math.sin(state.raceTime * (14 + (player.speed / 1000))) * (player.speed > 500 ? 1.8 : 0.4);
  const playerScreenY = VIEWPORT.playerScreenY - player.zHeight * 0.42 + bounce;
  const playerKartWidth = 238;

  drawKartDetailed(ctx, player, playerScreenX, playerScreenY, playerKartWidth, true, state.raceTime, pal, VIEWPORT.dashboardTopY + 18);

  // 4. Foreground reed splinters & finish celebration confetti petals.
  drawParticlesAndConfetti(ctx, state, pal);

  // 5. Warm amber Lantern Flare dazzle veil (subtle restrained golden wash if hit).
  if (state.items.flareBlindTimer > 0) {
    const a = clamp(state.items.flareBlindTimer * 0.28, 0, 0.42);
    const flareGrad = ctx.createRadialGradient(VIEWPORT.width * 0.5, VIEWPORT.height * 0.35, 30, VIEWPORT.width * 0.5, VIEWPORT.height * 0.35, 580);
    flareGrad.addColorStop(0, `rgba(255, 240, 198, ${(a * 1.25).toFixed(3)})`);
    flareGrad.addColorStop(1, `rgba(218, 165, 86, ${(a * 0.35).toFixed(3)})`);
    ctx.fillStyle = flareGrad;
    ctx.fillRect(0, 0, VIEWPORT.width, VIEWPORT.dashboardTopY);
  }
}

/** Paint a static trackside or overhead prop clipped cleanly against hill horizons. */
function drawTrackSceneryProp(ctx, state, sp, p1, clipY, pal) {
  const x = p1.x + sp.offset * p1.w;
  const y = p1.y;
  const unit = p1.w * (sp.scale || 1.0);
  if (unit < 10 || p1.w > 640) return;
  const isOverhead = sp.kind === 'sluice-arch' || sp.kind === 'finish-gantry' || sp.kind === 'banner-arch' || sp.kind === 'aqueduct-arch';
  if (isOverhead && p1.w > 540) return;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEWPORT.width, clipY);
  ctx.clip();

  const zone = sp.zoneId !== undefined ? state.sluice.zones[sp.zoneId] : null;
  if (sp.kind === 'sluice-arch') drawSluiceGateArch(ctx, p1.x, y, p1.w, zone || state.sluice.zones[0], state.raceTime, pal);
  else if (sp.kind === 'finish-gantry') drawFinishGantry(ctx, p1.x, y, p1.w, state.raceTime, pal);
  else if (sp.kind === 'banner-arch') drawBannerArch(ctx, p1.x, y, p1.w, sp.label || 'SLUICEWAY', pal);
  else if (sp.kind === 'aqueduct-arch') drawAqueductOverpass(ctx, p1.x, y, p1.w, pal);
  else if (sp.kind === 'corner-board') drawCornerSignboard(ctx, x, y, unit * 0.56, sp.cornerNumber, sp.cornerName, sp.dir, pal);
  else if (sp.kind === 'sluice-wheel-post') drawSluiceWheelPost(ctx, x, y, unit * 0.42, zone, state.raceTime, pal);
  else if (sp.kind === 'reed-fence' && (!zone || !zone.fenceBroken)) drawReedFence(ctx, x, y, unit * 0.46, pal);
  else if (sp.kind === 'waterwheel') drawWaterwheel(ctx, x, y, unit * 0.62, state.raceTime * (zone ? 0.4 + zone.waterLevel * 2.2 : 1.0), pal);
  else if (sp.kind === 'windmill') drawWindmill(ctx, x, y, unit * 0.72, state.raceTime, pal);
  else if (sp.kind === 'terracotta-villa') drawTerracottaVilla(ctx, x, y, unit * 0.76, pal);
  else if (sp.kind === 'grandstand') drawGrandstand(ctx, x, y, unit * 0.94, sp.side || 1, state.raceTime, pal);
  else if (sp.kind === 'aqueduct-pillar') drawAqueductPillar(ctx, x, y, unit * 0.68, pal);
  else if (sp.kind === 'cypress-tree') drawCypressTree(ctx, x, y, unit * 0.48, pal);
  else if (sp.kind === 'olive-tree') drawOliveTree(ctx, x, y, unit * 0.46, pal);
  else if (sp.kind === 'reed-clump') drawReedClump(ctx, x, y, unit * 0.34, pal);
  else if (sp.kind === 'brass-lamp') drawBrassLamp(ctx, x, y, unit * 0.34, pal);
  else if (sp.kind === 'stone-bollard') drawStoneBollard(ctx, x, y, unit * 0.16, pal);
  else if (sp.kind === 'terracotta-urn') drawTerracottaUrn(ctx, x, y, unit * 0.18, pal);
  else if (sp.kind === 'salt-mound') drawSaltMound(ctx, x, y, unit * 0.54, pal);

  ctx.restore();
}

/** Iconic overhead Sluice Gate Arch with moving brass shutter, spoked wheel, and pouring water curtain! */
export function drawSluiceGateArch(ctx, cx, y, roadW, zone, time, pal) {
  const span = roadW * 1.18;
  const pillarW = Math.max(8, roadW * 0.19);
  const archH = roadW * 0.94;
  const leftX = cx - span - pillarW;
  const rightX = cx + span;
  const topY = y - archH;

  // Dressed limestone piers flanking the road.
  ctx.fillStyle = pal.limestone;
  ctx.fillRect(leftX, topY, pillarW, archH);
  ctx.fillRect(rightX, topY, pillarW, archH);
  ctx.strokeStyle = pal.walnut;
  ctx.lineWidth = Math.max(1, roadW * 0.008);
  ctx.strokeRect(leftX, topY, pillarW, archH);
  ctx.strokeRect(rightX, topY, pillarW, archH);

  // Masonry lintel beam spanning the track.
  const beamH = archH * 0.24;
  ctx.fillStyle = pal.creamPlaster;
  ctx.fillRect(leftX - pillarW * 0.15, topY, (rightX + pillarW) - leftX + pillarW * 0.3, beamH);
  ctx.fillStyle = pal.terracotta;
  ctx.fillRect(leftX - pillarW * 0.18, topY - beamH * 0.18, (rightX + pillarW) - leftX + pillarW * 0.36, beamH * 0.22);

  // Overhead brass sluice gate shutter (rises cleanly when OPEN, lowers partway when DRY).
  const gateLift = zone ? zone.gateLift : 1;
  const shutterDrop = (1 - gateLift) * archH * 0.16;
  const shutterH = beamH * 0.42;
  ctx.fillStyle = pal.brass;
  ctx.fillRect(cx - span * 0.86, topY + beamH + shutterDrop - shutterH * 0.3, span * 1.72, shutterH);
  ctx.fillStyle = pal.brassDark;
  for (let r = -3; r <= 3; r += 1) {
    ctx.fillRect(cx + r * span * 0.22 - 2, topY + beamH + shutterDrop - shutterH * 0.3, 4, shutterH);
  }

  // Cascading water chute pouring from the sluice side of the arch into the canal when flooded!
  if (zone && zone.waterLevel > 0.38) {
    const side = zone.canalSide || 1;
    const chuteX = cx + side * (span + pillarW * 0.45);
    const chuteW = Math.max(6, pillarW * 1.15 * zone.waterLevel);
    const chuteTop = topY + beamH * 0.85;
    const chuteGrad = ctx.createLinearGradient(chuteX, chuteTop, chuteX, y + 4);
    chuteGrad.addColorStop(0, 'rgba(190, 232, 228, 0.90)');
    chuteGrad.addColorStop(0.5, 'rgba(63, 144, 150, 0.85)');
    chuteGrad.addColorStop(1, 'rgba(225, 244, 239, 0.94)');
    ctx.fillStyle = chuteGrad;
    ctx.fillRect(chuteX - chuteW * 0.5, chuteTop, chuteW, y - chuteTop + 6);

    // Animated falling water streaks + splash cloud at base.
    ctx.fillStyle = pal.waterFoam;
    for (let st = 0; st < 4; st += 1) {
      const sy = chuteTop + ((time * 130 + st * 37) % Math.max(12, y - chuteTop));
      ctx.fillRect(chuteX - chuteW * 0.35 + st * (chuteW * 0.22), sy, Math.max(2, chuteW * 0.14), Math.max(6, (y - chuteTop) * 0.16));
    }
    ctx.beginPath();
    ctx.ellipse(chuteX, y + 2, chuteW * 0.92, Math.max(4, chuteW * 0.32), 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Center brass plaque naming SLUICE OPEN / SLUICE DRY clearly.
  const plaqueW = span * 1.16;
  const plaqueH = beamH * 0.68;
  const px = cx - plaqueW * 0.5;
  const py = topY + beamH * 0.16;
  const isOpen = zone ? zone.targetFlooded : true;
  ctx.fillStyle = isOpen ? pal.waterDeep : pal.walnut;
  ctx.fillRect(px, py, plaqueW, plaqueH);
  ctx.strokeStyle = pal.brass;
  ctx.lineWidth = Math.max(1.2, roadW * 0.01);
  ctx.strokeRect(px, py, plaqueW, plaqueH);

  if (plaqueW >= 72) {
    ctx.fillStyle = pal.parchment;
    ctx.font = `bold ${clamp(Math.floor(plaqueH * 0.44), 9, 20)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(isOpen ? 'SLUICE OPEN · PONTOON UP' : 'SLUICE DRY · GRIP LINE', cx, py + plaqueH * 0.52);
  }
}

/** Chequered limestone-and-timber Start/Finish Gantry. */
function drawFinishGantry(ctx, cx, y, roadW, time, pal) {
  const span = roadW * 1.16;
  const pillarW = Math.max(7, roadW * 0.14);
  const archH = roadW * 0.88;
  const topY = y - archH;

  ctx.fillStyle = pal.walnut;
  ctx.fillRect(cx - span - pillarW, topY, pillarW, archH);
  ctx.fillRect(cx + span, topY, pillarW, archH);

  const bannerH = archH * 0.22;
  const bx = cx - span - pillarW * 0.4;
  const bw = (span + pillarW * 0.4) * 2;
  ctx.fillStyle = pal.parchment;
  ctx.fillRect(bx, topY, bw, bannerH);

  // Chequered top & bottom trim rows.
  const cols = 16;
  const cellW = bw / cols;
  const trimH = bannerH * 0.24;
  for (let c = 0; c < cols; c += 1) {
    ctx.fillStyle = c % 2 === 0 ? pal.walnut : pal.parchment;
    ctx.fillRect(bx + c * cellW, topY, cellW + 0.5, trimH);
    ctx.fillStyle = c % 2 === 1 ? pal.walnut : pal.parchment;
    ctx.fillRect(bx + c * cellW, topY + bannerH - trimH, cellW + 0.5, trimH);
  }

  ctx.fillStyle = pal.terracotta;
  ctx.fillRect(bx, topY + trimH, bw, bannerH - trimH * 2);
  if (bw >= 110) {
    ctx.fillStyle = pal.parchment;
    ctx.font = `bold ${clamp(Math.floor(bannerH * 0.36), 9, 24)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('SLUICEWAY GRAND PRIX · FINISH', cx, topY + bannerH * 0.52);
  }

  // Fluttering silk pennants atop both towers.
  const wave = Math.sin(time * 5.2) * Math.max(2, pillarW * 0.28);
  for (const px of [cx - span - pillarW * 0.5, cx + span + pillarW * 0.5]) {
    ctx.strokeStyle = pal.brass;
    ctx.lineWidth = Math.max(1.5, pillarW * 0.12);
    ctx.beginPath();
    ctx.moveTo(px, topY);
    ctx.lineTo(px, topY - bannerH * 0.85);
    ctx.stroke();

    ctx.fillStyle = pal.brass;
    ctx.beginPath();
    ctx.moveTo(px, topY - bannerH * 0.85);
    ctx.lineTo(px + pillarW * 1.2, topY - bannerH * 0.65 + wave);
    ctx.lineTo(px, topY - bannerH * 0.44);
    ctx.closePath();
    ctx.fill();
  }
}

function drawBannerArch(ctx, cx, y, roadW, label, pal) {
  const span = roadW * 1.15;
  const postW = Math.max(4, roadW * 0.06);
  const h = roadW * 0.72;
  const topY = y - h;
  ctx.fillStyle = pal.walnutLight;
  ctx.fillRect(cx - span - postW, topY, postW, h);
  ctx.fillRect(cx + span, topY, postW, h);

  const bh = h * 0.18;
  ctx.fillStyle = pal.creamPlaster;
  ctx.fillRect(cx - span, topY + 2, span * 2, bh);
  ctx.strokeStyle = pal.terracotta;
  ctx.lineWidth = Math.max(1.5, roadW * 0.012);
  ctx.strokeRect(cx - span, topY + 2, span * 2, bh);

  if (span * 2 >= 120) {
    ctx.fillStyle = pal.ink;
    ctx.font = `bold ${clamp(Math.floor(bh * 0.48), 8, 18)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, cx, topY + 2 + bh * 0.52);
  }
}

function drawAqueductOverpass(ctx, cx, y, roadW, pal) {
  const span = roadW * 1.24;
  const pierW = Math.max(8, roadW * 0.24);
  const h = roadW * 0.96;
  const topY = y - h;
  ctx.fillStyle = pal.limestone;
  ctx.fillRect(cx - span - pierW, topY, pierW, h);
  ctx.fillRect(cx + span, topY, pierW, h);
  ctx.fillRect(cx - span - pierW, topY, (span + pierW) * 2, h * 0.24);
  ctx.fillStyle = pal.terraceWall;
  ctx.fillRect(cx - span - pierW, topY + h * 0.22, (span + pierW) * 2, h * 0.05);
}

/** Wooden corner signboard with brass frame showing one of the 144 named corners + turn chevron. */
function drawCornerSignboard(ctx, x, y, size, cornerNumber, cornerName, dir, pal) {
  const bw = clamp(size * 1.45, 22, 186);
  const bh = bw * 0.44;
  const postH = bw * 0.65;
  const topY = y - postH - bh;

  ctx.fillStyle = pal.walnut;
  ctx.fillRect(x - bw * 0.06, y - postH, bw * 0.12, postH);

  ctx.fillStyle = pal.walnut;
  ctx.fillRect(x - bw * 0.5, topY, bw, bh);
  ctx.strokeStyle = pal.brass;
  ctx.lineWidth = Math.max(1.5, bw * 0.028);
  ctx.strokeRect(x - bw * 0.5, topY, bw, bh);

  // Inner parchment strip
  ctx.fillStyle = pal.parchment;
  ctx.fillRect(x - bw * 0.46, topY + bh * 0.1, bw * 0.92, bh * 0.8);

  if (bw >= 56) {
    const arrow = dir >= 0 ? '>>>' : '<<<';
    ctx.fillStyle = pal.terracotta;
    ctx.font = `bold ${clamp(Math.floor(bh * 0.28), 8, 14)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`CORNER ${cornerNumber}  ${arrow}`, x, topY + bh * 0.34);

    ctx.fillStyle = pal.ink;
    ctx.font = `bold ${clamp(Math.floor(bh * 0.27), 8, 13)}px Georgia, serif`;
    ctx.fillText(cornerName.toUpperCase(), x, topY + bh * 0.68);
  }
}

function drawSluiceWheelPost(ctx, x, y, size, zone, time, pal) {
  const h = size * 1.1, r = size * 0.34, wy = y - h * 0.78;
  ctx.fillStyle = pal.walnut; ctx.fillRect(x - size * 0.08, y - h, size * 0.16, h);
  ctx.save(); ctx.translate(x, wy); ctx.rotate(time * (zone && zone.targetFlooded ? 2.4 : 0.4));
  ctx.strokeStyle = pal.brass; ctx.lineWidth = Math.max(2, r * 0.18);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 4; i += 1) { const a = (i * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(-Math.cos(a) * r, -Math.sin(a) * r); ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r); ctx.stroke(); }
  ctx.restore();
}

function drawReedFence(ctx, x, y, size, pal) {
  const fw = size * 1.15, fh = size * 0.52;
  ctx.fillStyle = '#b49556'; ctx.fillRect(x - fw * 0.5, y - fh, fw, fh);
  ctx.strokeStyle = pal.walnut; ctx.lineWidth = Math.max(1, size * 0.03);
  for (let i = -3; i <= 3; i += 1) { const rx = x + (i / 3.5) * (fw * 0.48); ctx.beginPath(); ctx.moveTo(rx, y); ctx.lineTo(rx, y - fh); ctx.stroke(); }
  ctx.fillStyle = pal.walnutLight;
  ctx.fillRect(x - fw * 0.52, y - fh * 0.72, fw * 1.04, fh * 0.12);
  ctx.fillRect(x - fw * 0.52, y - fh * 0.28, fw * 1.04, fh * 0.12);
}

function drawWaterwheel(ctx, x, y, size, phase, pal) {
  const r = size * 0.55;
  ctx.save(); ctx.translate(x, y - r * 0.78); ctx.rotate(phase);
  ctx.strokeStyle = pal.walnutLight; ctx.lineWidth = Math.max(2, r * 0.14);
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.stroke();
  for (let i = 0; i < 8; i += 1) { const a = (i * Math.PI) / 4; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12); ctx.stroke(); }
  ctx.fillStyle = pal.brass; ctx.beginPath(); ctx.arc(0, 0, r * 0.18, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawWindmill(ctx, x, y, size, time, pal) {
  const bw = size * 0.48, bh = size * 1.25, sailLen = size * 0.72;
  ctx.fillStyle = pal.creamPlaster;
  ctx.beginPath(); ctx.moveTo(x - bw * 0.55, y); ctx.lineTo(x - bw * 0.34, y - bh); ctx.lineTo(x + bw * 0.34, y - bh); ctx.lineTo(x + bw * 0.55, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = pal.terracotta;
  ctx.beginPath(); ctx.moveTo(x - bw * 0.42, y - bh); ctx.lineTo(x, y - bh * 1.26); ctx.lineTo(x + bw * 0.42, y - bh); ctx.closePath(); ctx.fill();
  ctx.save(); ctx.translate(x, y - bh * 0.92); ctx.rotate(time * 0.95);
  ctx.strokeStyle = pal.walnut; ctx.lineWidth = Math.max(1.5, size * 0.04);
  for (let i = 0; i < 4; i += 1) { ctx.rotate(Math.PI * 0.5); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -sailLen); ctx.stroke(); ctx.fillStyle = 'rgba(244, 235, 214, 0.85)'; ctx.fillRect(2, -sailLen * 0.95, sailLen * 0.22, sailLen * 0.72); }
  ctx.restore();
}

function drawTerracottaVilla(ctx, x, y, size, pal) {
  const vw = size * 1.08, vh = size * 0.78;
  ctx.fillStyle = pal.creamPlaster; ctx.fillRect(x - vw * 0.5, y - vh, vw, vh);
  ctx.strokeStyle = pal.terraceWall; ctx.lineWidth = 1; ctx.strokeRect(x - vw * 0.5, y - vh, vw, vh);
  ctx.fillStyle = pal.terracotta;
  ctx.beginPath(); ctx.moveTo(x - vw * 0.58, y - vh); ctx.lineTo(x, y - vh * 1.38); ctx.lineTo(x + vw * 0.58, y - vh); ctx.closePath(); ctx.fill();
  ctx.fillStyle = pal.walnut;
  for (const wx of [-0.26, 0, 0.26]) ctx.fillRect(x + wx * vw - vw * 0.06, y - vh * 0.66, vw * 0.12, vh * 0.28);
}

function drawGrandstand(ctx, x, y, size, side, time, pal) {
  const gw = size * 1.38, gh = size * 0.78, sw = gw / 6;
  ctx.fillStyle = pal.limestone; ctx.fillRect(x - gw * 0.5, y - gh, gw, gh);
  for (let i = 0; i < 6; i += 1) { ctx.fillStyle = i % 2 === 0 ? pal.terracotta : pal.parchment; ctx.fillRect(x - gw * 0.5 + i * sw, y - gh * 1.18, sw + 0.5, gh * 0.22); }
  const crowdColors = [pal.terracotta, pal.waterMid, pal.brass, pal.creamPlaster, pal.hedge];
  for (let row = 0; row < 3; row += 1) {
    const ry = y - gh * (0.24 + row * 0.24);
    for (let col = 0; col < 7; col += 1) {
      ctx.fillStyle = crowdColors[(row * 3 + col) % crowdColors.length];
      ctx.beginPath(); ctx.arc(x - gw * 0.42 + (col / 6) * gw * 0.84, ry + Math.sin(time * 4 + col * 1.3 + row) * 1.5, Math.max(2, gw * 0.032), 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawAqueductPillar(ctx, x, y, size, pal) {
  const pw = size * 0.34, ph = size * 1.32;
  ctx.fillStyle = pal.limestone; ctx.fillRect(x - pw * 0.5, y - ph, pw, ph);
  ctx.fillStyle = pal.terraceWall; ctx.fillRect(x - pw * 0.65, y - ph, pw * 1.3, ph * 0.12); ctx.fillRect(x - pw * 0.62, y - ph * 0.12, pw * 1.24, ph * 0.12);
}

function drawCypressTree(ctx, x, y, size, pal) {
  const th = size * 1.45, tw = size * 0.26;
  ctx.fillStyle = pal.walnut; ctx.fillRect(x - tw * 0.2, y - th * 0.22, tw * 0.4, th * 0.22);
  ctx.fillStyle = pal.hedge; ctx.beginPath(); ctx.ellipse(x, y - th * 0.62, tw, th * 0.46, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.hedgeHighlight; ctx.beginPath(); ctx.ellipse(x - tw * 0.22, y - th * 0.66, tw * 0.48, th * 0.36, 0, 0, Math.PI * 2); ctx.fill();
}

function drawOliveTree(ctx, x, y, size, pal) {
  const th = size * 1.04;
  ctx.fillStyle = pal.walnutLight; ctx.fillRect(x - size * 0.07, y - th * 0.52, size * 0.14, th * 0.52);
  ctx.fillStyle = pal.hedge; ctx.beginPath();
  ctx.arc(x, y - th * 0.72, size * 0.38, 0, Math.PI * 2); ctx.arc(x - size * 0.24, y - th * 0.64, size * 0.28, 0, Math.PI * 2); ctx.arc(x + size * 0.24, y - th * 0.64, size * 0.28, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.hedgeHighlight; ctx.beginPath(); ctx.arc(x - size * 0.1, y - th * 0.8, size * 0.24, 0, Math.PI * 2); ctx.fill();
}

function drawReedClump(ctx, x, y, size, pal) {
  ctx.strokeStyle = pal.hedgeHighlight; ctx.lineWidth = Math.max(1.5, size * 0.055);
  for (let i = -2; i <= 2; i += 1) { ctx.beginPath(); ctx.moveTo(x + i * size * 0.08, y); ctx.quadraticCurveTo(x + i * size * 0.15, y - size * 0.55, x + i * size * 0.24, y - size * 0.95); ctx.stroke(); }
}

function drawBrassLamp(ctx, x, y, size, pal) {
  const h = size * 1.35;
  ctx.fillStyle = pal.walnut; ctx.fillRect(x - size * 0.05, y - h, size * 0.1, h);
  ctx.fillStyle = pal.brass; ctx.fillRect(x - size * 0.14, y - h - size * 0.22, size * 0.28, size * 0.24);
  ctx.fillStyle = '#fbf0cb'; ctx.fillRect(x - size * 0.09, y - h - size * 0.17, size * 0.18, size * 0.14);
}

function drawStoneBollard(ctx, x, y, size, pal) {
  ctx.fillStyle = pal.limestone; ctx.fillRect(x - size * 0.26, y - size * 0.72, size * 0.52, size * 0.72);
  ctx.fillStyle = pal.terracotta; ctx.fillRect(x - size * 0.28, y - size * 0.56, size * 0.56, size * 0.14);
}

function drawTerracottaUrn(ctx, x, y, size, pal) {
  ctx.fillStyle = pal.terracotta; ctx.beginPath(); ctx.ellipse(x, y - size * 0.36, size * 0.3, size * 0.38, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.copper; ctx.fillRect(x - size * 0.18, y - size * 0.76, size * 0.36, size * 0.12);
}

function drawSaltMound(ctx, x, y, size, pal) {
  ctx.fillStyle = pal.parchment; ctx.beginPath(); ctx.moveTo(x - size * 0.72, y); ctx.lineTo(x, y - size * 0.58); ctx.lineTo(x + size * 0.72, y); ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(182, 168, 144, 0.45)'; ctx.beginPath(); ctx.moveTo(x, y - size * 0.58); ctx.lineTo(x + size * 0.72, y); ctx.lineTo(x + size * 0.12, y); ctx.closePath(); ctx.fill();
}

/** Wooden brass-bound item crate bobbing above the road with bold readable `?` emblem. */
export function drawItemCrate(ctx, x, y, size, phase, pal, clipY) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VIEWPORT.width, clipY); ctx.clip();
  const cy = y - size * 0.62 + Math.sin(phase) * size * 0.14, half = size * 0.46;
  ctx.fillStyle = 'rgba(30, 24, 18, 0.34)'; ctx.beginPath(); ctx.ellipse(x, y - 2, size * 0.48, size * 0.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(246, 224, 168, 0.28)'; ctx.beginPath(); ctx.arc(x, cy, size * 0.72, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = pal.pontoonWood; ctx.fillRect(x - half, cy - half, half * 2, half * 2);
  ctx.strokeStyle = pal.brass; ctx.lineWidth = Math.max(1.5, size * 0.085); ctx.strokeRect(x - half, cy - half, half * 2, half * 2);
  ctx.fillStyle = pal.parchment; ctx.beginPath(); ctx.arc(x, cy, half * 0.62, 0, Math.PI * 2); ctx.fill();
  if (size >= 14) {
    ctx.fillStyle = pal.terracotta; ctx.font = `bold ${clamp(Math.floor(size * 0.52), 10, 40)}px Georgia, serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('?', x, cy + 1);
  }
  ctx.restore();
}

function drawHazardSprite(ctx, kind, x, y, size, pal, clipY) {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, VIEWPORT.width, clipY); ctx.clip();
  if (kind === 'copper-anchor') {
    ctx.fillStyle = 'rgba(26, 20, 14, 0.35)'; ctx.beginPath(); ctx.ellipse(x, y, size * 0.44, size * 0.14, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pal.copper; ctx.lineWidth = Math.max(2.5, size * 0.14);
    ctx.beginPath(); ctx.moveTo(x, y - size * 0.85); ctx.lineTo(x, y - size * 0.12); ctx.moveTo(x - size * 0.3, y - size * 0.62); ctx.lineTo(x + size * 0.3, y - size * 0.62); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y - size * 0.25, size * 0.36, 0.25, Math.PI - 0.25); ctx.stroke();
    ctx.fillStyle = pal.brass; ctx.beginPath(); ctx.arc(x, y - size * 0.9, size * 0.14, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(232, 238, 232, 0.78)'; ctx.beginPath(); ctx.ellipse(x, y - size * 0.08, size * 0.68, size * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = pal.waterMid; ctx.lineWidth = Math.max(1.2, size * 0.05); ctx.stroke();
  }
  ctx.restore();
}

function drawProjectileSprite(ctx, kind, x, y, size, time, pal, clipY) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEWPORT.width, clipY);
  ctx.clip();

  const cy = y - size * 0.55;
  if (kind === 'echo-horn') {
    // Concentric brass & terracotta sonic warning rings that read clearly before impact!
    for (let ring = 0; ring < 3; ring += 1) {
      const pulse = ((time * 3.4 + ring * 0.33) % 1);
      const r = size * (0.28 + pulse * 0.58);
      ctx.strokeStyle = ring % 2 === 0 ? pal.terracotta : pal.brass;
      ctx.globalAlpha = 1 - pulse * 0.65;
      ctx.lineWidth = Math.max(2, size * 0.09);
      ctx.beginPath();
      ctx.arc(x, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = pal.brass;
    ctx.beginPath();
    ctx.arc(x, cy, size * 0.22, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Lantern Flare amber orb.
    const grad = ctx.createRadialGradient(x, cy, size * 0.06, x, cy, size * 0.6);
    grad.addColorStop(0, '#fff7dc');
    grad.addColorStop(0.5, 'rgba(218, 158, 56, 0.85)');
    grad.addColorStop(1, 'rgba(218, 158, 56, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, cy, size * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Draw a detailed rear-3/4 artisan kart (scaled smoothly for both distant rivals and
 * the LARGE foreground player kart), complete with driver, fluttering scarf, number roundel,
 * visible held item, water spray plumes, restrained drift sparks, and single-spin stars!
 */
export function drawKartDetailed(ctx, kart, cx, groundY, w, isForeground, time, pal, clipY) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEWPORT.width, clipY);
  ctx.clip();

  const h = w * 0.64;
  const spec = kart.spec;
  const driver = kart.driver;
  const spinFrac = kart.spinTimer > 0 ? (1 - kart.spinTimer / 0.72) : 0;
  const spinAngle = kart.spinTimer > 0 ? spinFrac * Math.PI * 2 * kart.spinDirection : 0;
  const driftYaw = kart.drifting ? kart.driftDir * 0.16 : 0;

  // Ground drop shadow.
  ctx.fillStyle = 'rgba(28, 22, 16, 0.38)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY - h * 0.02, w * 0.50, h * 0.16, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wet surface wheel spray plumes erupting behind rear tires!
  if (kart.sprayIntensity > 0.12 && w >= 42) {
    drawWheelWaterSpray(ctx, cx, groundY, w, h, kart.sprayIntensity, time, pal);
  }

  // Restrained natural-material drift sparks (Tier 1 amber, Tier 2 copper, Tier 3 verdigris).
  if (kart.drifting && kart.driftTier >= 1 && w >= 46) {
    drawDriftSparks(ctx, cx, groundY, w, h, kart.driftTier, kart.driftDir, time);
  }

  ctx.translate(cx, groundY - h * 0.34);
  // Subtle single-spin squash/rotate effect + corner lean.
  if (kart.spinTimer > 0) {
    ctx.rotate(Math.sin(spinAngle) * 0.28);
    ctx.scale(Math.cos(spinAngle) * 0.35 + 0.65 * Math.sign(Math.cos(spinAngle) || 1), 1);
  } else {
    ctx.rotate(kart.bodyTilt + driftYaw * 0.35);
  }

  // Boost exhaust puff / Kite Sail canopy behind kart.
  if (kart.kiteSailTimer > 0) {
    drawKiteSailCanopy(ctx, w, h, time, pal);
  }
  if (kart.boostTimer > 0) {
    drawBoostExhaustFlame(ctx, w, h, time);
  }

  // Front steered wheels peeking past chassis nose.
  const steerPx = kart.steerVisual * w * 0.09;
  ctx.fillStyle = '#26211b';
  ctx.fillRect(-w * 0.44 + steerPx * 0.5, -h * 0.04, w * 0.16, h * 0.28);
  ctx.fillRect(w * 0.28 + steerPx * 0.5, -h * 0.04, w * 0.16, h * 0.28);

  // Rear axle & brass suspension struts.
  ctx.fillStyle = pal.brassDark;
  ctx.fillRect(-w * 0.45, h * 0.08, w * 0.90, h * 0.10);

  // Wide treaded rear rubber tires with brass hubs.
  const tireW = w * 0.21;
  const tireH = h * 0.42;
  for (const side of [-1, 1]) {
    const tx = side < 0 ? -w * 0.49 : w * 0.49 - tireW;
    ctx.fillStyle = '#24201c';
    roundRect(ctx, tx, -h * 0.02, tireW, tireH, w * 0.03);
    ctx.fill();
    // Tread grooves
    ctx.fillStyle = '#38322c';
    const treadShift = ((time * 24) % 1) * tireH * 0.25;
    for (let t = 0; t < 3; t += 1) {
      ctx.fillRect(tx + tireW * 0.14, -h * 0.01 + ((t * tireH * 0.3 + treadShift) % (tireH * 0.85)), tireW * 0.72, h * 0.04);
    }
    // Outer brass rim glint
    ctx.fillStyle = spec.trim;
    ctx.fillRect(side < 0 ? tx : tx + tireW * 0.82, h * 0.10, tireW * 0.18, tireH * 0.42);
  }

  // Sculpted chassis bodywork (varies subtly by chassis archetype).
  ctx.fillStyle = spec.primary;
  ctx.beginPath();
  if (spec.chassis === 'wedge') {
    ctx.moveTo(-w * 0.36, h * 0.26);
    ctx.lineTo(-w * 0.28, -h * 0.26);
    ctx.lineTo(w * 0.28, -h * 0.26);
    ctx.lineTo(w * 0.36, h * 0.26);
  } else if (spec.chassis === 'boat') {
    ctx.moveTo(-w * 0.38, h * 0.24);
    ctx.quadraticCurveTo(-w * 0.40, -h * 0.20, -w * 0.22, -h * 0.28);
    ctx.lineTo(w * 0.22, -h * 0.28);
    ctx.quadraticCurveTo(w * 0.40, -h * 0.20, w * 0.38, h * 0.24);
  } else {
    ctx.moveTo(-w * 0.37, h * 0.25);
    ctx.quadraticCurveTo(-w * 0.36, -h * 0.28, 0, -h * 0.30);
    ctx.quadraticCurveTo(w * 0.36, -h * 0.28, w * 0.37, h * 0.25);
  }
  ctx.closePath();
  ctx.fill();

  // Enamel highlight & walnut/brass trim line.
  ctx.strokeStyle = spec.trim;
  ctx.lineWidth = Math.max(1.4, w * 0.02);
  ctx.stroke();

  // Secondary racing stripe along rear cowling.
  ctx.fillStyle = spec.secondary;
  ctx.fillRect(-w * 0.12, -h * 0.25, w * 0.24, h * 0.48);

  // Dual copper exhaust pipes flanking rear cowl.
  for (const ex of [-w * 0.24, w * 0.17]) {
    ctx.fillStyle = pal.copper;
    roundRect(ctx, ex, h * 0.08, w * 0.075, h * 0.18, 3);
    ctx.fill();
    ctx.fillStyle = '#241b15';
    ctx.beginPath();
    ctx.arc(ex + w * 0.037, h * 0.21, w * 0.026, 0, Math.PI * 2);
    ctx.fill();
  }

  // Crisp cream Number Roundel on rear cowling!
  const roundelR = w * 0.125;
  ctx.fillStyle = pal.parchment;
  ctx.beginPath();
  ctx.arc(0, h * 0.06, roundelR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.walnut;
  ctx.lineWidth = Math.max(1, w * 0.014);
  ctx.stroke();

  if (w >= 44) {
    ctx.fillStyle = pal.ink;
    ctx.font = `bold ${clamp(Math.floor(w * 0.125), 9, 28)}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(spec.number, 0, h * 0.07);
  }

  // Rear deck brass cowling louver + padded leather bucket seat & roll-hoop.
  const driverLean = kart.steerVisual * w * 0.055;
  ctx.fillStyle = '#2d2118';
  roundRect(ctx, -w * 0.25, -h * 0.28, w * 0.50, h * 0.16, w * 0.04);
  ctx.fill();
  ctx.strokeStyle = spec.trim;
  ctx.lineWidth = Math.max(1.4, w * 0.016);
  ctx.beginPath();
  ctx.arc(0, -h * 0.26, w * 0.22, Math.PI, 0);
  ctx.stroke();

  // Visible gloved hands + steering wheel arc peeking ahead of shoulders.
  const wheelShift = kart.steerVisual * w * 0.04;
  ctx.strokeStyle = '#3a2b1e';
  ctx.lineWidth = Math.max(1.8, w * 0.022);
  ctx.beginPath();
  ctx.arc(driverLean * 0.4 + wheelShift, -h * 0.34, w * 0.17, Math.PI * 1.08, Math.PI * 1.92);
  ctx.stroke();

  // Broad hunched racing jacket torso & sleeves tucked snugly into the bucket seat.
  ctx.fillStyle = '#473425';
  ctx.beginPath();
  ctx.moveTo(-w * 0.21 + driverLean * 0.45, -h * 0.18);
  ctx.quadraticCurveTo(-w * 0.24 + driverLean * 0.7, -h * 0.41, -w * 0.10 + driverLean * 0.8, -h * 0.43);
  ctx.lineTo(w * 0.10 + driverLean * 0.8, -h * 0.43);
  ctx.quadraticCurveTo(w * 0.24 + driverLean * 0.7, -h * 0.41, w * 0.21 + driverLean * 0.45, -h * 0.18);
  ctx.closePath();
  ctx.fill();
  // Jacket harness straps in cream/brass.
  ctx.fillStyle = spec.secondary;
  ctx.fillRect(-w * 0.11 + driverLean * 0.6, -h * 0.40, w * 0.042, h * 0.20);
  ctx.fillRect(w * 0.068 + driverLean * 0.6, -h * 0.40, w * 0.042, h * 0.20);

  // Wind-swept layered linen scarf streaming off the collar.
  const scarfWave = Math.sin(time * 13 + kart.index) * w * 0.035;
  ctx.fillStyle = driver.scarfColor;
  ctx.beginPath();
  ctx.moveTo(-w * 0.08 + driverLean * 0.85, -h * 0.41);
  ctx.lineTo(w * 0.10 + driverLean * 0.85, -h * 0.42);
  ctx.quadraticCurveTo(w * 0.26 + driverLean, -h * 0.45 + scarfWave, w * 0.35 + driverLean, -h * 0.33 + scarfWave);
  ctx.quadraticCurveTo(w * 0.22 + driverLean, -h * 0.29 + scarfWave * 0.6, w * 0.08 + driverLean * 0.85, -h * 0.35);
  ctx.closePath();
  ctx.fill();

  // Low-profile sculpted teardrop racing helmet seated directly on the collar (no lollipop silhouette).
  const hx = driverLean * 0.92;
  const hy = -h * 0.51;
  const hrx = w * 0.125;
  const hry = h * 0.155;
  // Dark wrap-around visor edge peeking on left/right sides.
  ctx.fillStyle = '#1e2124';
  ctx.beginPath();
  ctx.ellipse(hx, hy + hry * 0.12, hrx * 1.06, hry * 0.58, 0, 0, Math.PI * 2);
  ctx.fill();
  // Main painted helmet shell with contoured base.
  ctx.fillStyle = driver.helmetColor;
  ctx.beginPath();
  ctx.ellipse(hx, hy, hrx, hry, 0, Math.PI * 0.92, Math.PI * 2.08);
  ctx.quadraticCurveTo(hx + hrx * 0.92, hy + hry * 0.96, hx, hy + hry * 0.88);
  ctx.quadraticCurveTo(hx - hrx * 0.92, hy + hry * 0.96, hx - hrx, hy + hry * 0.18);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = spec.trim;
  ctx.lineWidth = Math.max(1.1, w * 0.012);
  ctx.stroke();
  // Subtle curved racing band & specular dome glint inside helmet shell.
  ctx.fillStyle = pal.parchment;
  ctx.beginPath();
  ctx.ellipse(hx, hy - hry * 0.12, hrx * 0.20, hry * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255, 248, 230, 0.34)';
  ctx.beginPath();
  ctx.ellipse(hx - hrx * 0.36, hy - hry * 0.34, hrx * 0.28, hry * 0.22, -0.35, 0, Math.PI * 2);
  ctx.fill();
  // Leather goggle strap & brass buckle across rear of helmet.
  ctx.fillStyle = '#2d2219';
  ctx.fillRect(hx - hrx * 0.96, hy + hry * 0.08, hrx * 1.92, hry * 0.24);
  ctx.fillStyle = pal.brass;
  ctx.fillRect(hx - hrx * 0.16, hy + hry * 0.06, hrx * 0.32, hry * 0.28);

  // Brass-rimmed protective shield glow when Sandbag Ballast or Golden Valve is active.
  if (kart.shieldTimer > 0) {
    ctx.strokeStyle = 'rgba(218, 178, 86, 0.72)';
    ctx.lineWidth = Math.max(2, w * 0.025);
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.12, w * 0.54, h * 0.62, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Visible held item mounted on a brass sidepod bracket beside the player/rival kart!
  if (kart.heldItem && w >= 68) {
    drawMountedHeldItem(ctx, kart.heldItem, w * 0.39, -h * 0.26, w * 0.15, pal);
  }

  ctx.restore();

  // Orbiting brass stars above kart during its single-spin recovery!
  if (kart.spinTimer > 0 && w >= 28) {
    drawSpinStars(ctx, cx, groundY - h * 1.12, w * 0.38, time, pal);
  }
}

function drawWheelWaterSpray(ctx, cx, groundY, w, h, intensity, time, pal) {
  ctx.save();
  for (const side of [-1, 1]) {
    const baseX = cx + side * w * 0.40;
    const baseY = groundY - h * 0.05;
    for (let p = 0; p < 5; p += 1) {
      const phase = ((time * 9 + p * 0.21 + (side > 0 ? 0.5 : 0)) % 1);
      const px = baseX + side * (w * 0.08 + phase * w * 0.24);
      const py = baseY - Math.sin(phase * Math.PI) * h * 0.48 * intensity + phase * h * 0.14;
      const rad = w * (0.042 + (1 - phase) * 0.048) * intensity;
      ctx.fillStyle = p % 2 === 0 ? 'rgba(222, 241, 237, 0.78)' : 'rgba(132, 192, 194, 0.55)';
      ctx.beginPath();
      ctx.arc(px, py, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function drawDriftSparks(ctx, cx, groundY, w, h, tier, driftDir, time) {
  // Restrained natural spark colours: Tier 1 warm limestone amber, Tier 2 burnished copper, Tier 3 verdigris teal.
  const colors = tier === 3
    ? ['#4ea39b', '#d9f0ea']
    : (tier === 2 ? ['#cf7738', '#f4d9a0'] : ['#d9ae54', '#f7eccb']);

  ctx.save();
  for (const side of [-1, 1]) {
    const ox = cx + side * w * 0.39;
    const oy = groundY - h * 0.04;
    for (let s = 0; s < 5; s += 1) {
      const phase = ((time * 12 + s * 0.23) % 1);
      const angle = (driftDir >= 0 ? Math.PI * 0.85 : Math.PI * 0.15) + (s - 2) * 0.18;
      const dist = phase * w * (0.28 + tier * 0.08);
      const sx = ox + Math.cos(angle) * dist;
      const sy = oy - Math.abs(Math.sin(phase * Math.PI)) * h * (0.22 + tier * 0.06);
      ctx.strokeStyle = colors[s % 2];
      ctx.lineWidth = Math.max(1.8, w * 0.016);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx - Math.cos(angle) * w * 0.06, sy + h * 0.04);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawBoostExhaustFlame(ctx, w, h, time) {
  const pulse = 0.82 + Math.sin(time * 42) * 0.22;
  for (const ex of [-w * 0.20, w * 0.20]) {
    ctx.fillStyle = 'rgba(214, 134, 56, 0.85)';
    ctx.beginPath(); ctx.moveTo(ex - w * 0.04, h * 0.22); ctx.lineTo(ex, h * (0.48 * pulse)); ctx.lineTo(ex + w * 0.04, h * 0.22); ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(252, 238, 198, 0.92)';
    ctx.beginPath(); ctx.moveTo(ex - w * 0.02, h * 0.22); ctx.lineTo(ex, h * (0.36 * pulse)); ctx.lineTo(ex + w * 0.02, h * 0.22); ctx.closePath(); ctx.fill();
  }
}

function drawKiteSailCanopy(ctx, w, h, time, pal) {
  const flutter = Math.sin(time * 10) * h * 0.04;
  ctx.strokeStyle = pal.walnut; ctx.lineWidth = Math.max(1.5, w * 0.014);
  ctx.beginPath(); ctx.moveTo(-w * 0.16, -h * 0.24); ctx.lineTo(-w * 0.44, -h * 1.10); ctx.moveTo(w * 0.16, -h * 0.24); ctx.lineTo(w * 0.44, -h * 1.10); ctx.stroke();
  ctx.fillStyle = pal.parchment; ctx.strokeStyle = pal.terracotta; ctx.lineWidth = Math.max(1.5, w * 0.016);
  ctx.beginPath(); ctx.moveTo(-w * 0.48, -h * 1.06 + flutter); ctx.quadraticCurveTo(0, -h * 1.38 + flutter, w * 0.48, -h * 1.06 + flutter);
  ctx.lineTo(w * 0.34, -h * 0.86); ctx.quadraticCurveTo(0, -h * 1.06, -w * 0.34, -h * 0.86); ctx.closePath(); ctx.fill(); ctx.stroke();
}

function drawMountedHeldItem(ctx, item, x, y, r, pal) {
  ctx.save(); ctx.translate(x, y);
  ctx.fillStyle = pal.walnut; ctx.beginPath(); ctx.arc(0, 0, r * 1.08, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = item.color; ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = pal.brass; ctx.lineWidth = Math.max(1.5, r * 0.16); ctx.stroke();
  drawItemMiniGlyph(ctx, item.id, 0, 0, r * 0.62, pal);
  ctx.restore();
}

/** Shared mini vector glyph for all 12 items (used on kart rack, HUD emblem, and help card). */
export function drawItemMiniGlyph(ctx, itemId, cx, cy, r, pal) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = pal.parchment; ctx.strokeStyle = pal.parchment;
  ctx.lineWidth = Math.max(1.8, r * 0.22); ctx.lineCap = 'round'; ctx.lineJoin = 'round';

  if (itemId === 'tailwind-bellows') {
    ctx.beginPath(); ctx.moveTo(-r * 0.75, -r * 0.52); ctx.lineTo(r * 0.75, 0); ctx.lineTo(-r * 0.75, r * 0.52); ctx.closePath(); ctx.fill();
  } else if (itemId === 'pontoon-plank') {
    ctx.fillRect(-r * 0.75, -r * 0.34, r * 1.5, r * 0.68);
  } else if (itemId === 'sluice-key') {
    ctx.beginPath(); ctx.arc(-r * 0.34, 0, r * 0.36, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(r * 0.78, 0); ctx.lineTo(r * 0.78, r * 0.32); ctx.stroke();
  } else if (itemId === 'copper-anchor') {
    ctx.beginPath(); ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.68); ctx.moveTo(-r * 0.48, -r * 0.25); ctx.lineTo(r * 0.48, -r * 0.25); ctx.stroke();
    ctx.beginPath(); ctx.arc(0, r * 0.22, r * 0.54, 0.2, Math.PI - 0.2); ctx.stroke();
  } else if (itemId === 'soapstone-slick') {
    ctx.beginPath(); ctx.ellipse(0, r * 0.1, r * 0.76, r * 0.42, 0, 0, Math.PI * 2); ctx.fill();
  } else if (itemId === 'kite-sail') {
    ctx.beginPath(); ctx.moveTo(0, -r * 0.78); ctx.lineTo(r * 0.72, 0); ctx.lineTo(0, r * 0.76); ctx.lineTo(-r * 0.72, 0); ctx.closePath(); ctx.fill();
  } else if (itemId === 'magnet-horseshoe') {
    ctx.beginPath(); ctx.arc(0, -r * 0.1, r * 0.56, Math.PI, 0); ctx.lineTo(r * 0.56, r * 0.65); ctx.moveTo(-r * 0.56, -r * 0.1); ctx.lineTo(-r * 0.56, r * 0.65); ctx.stroke();
  } else if (itemId === 'lantern-flare') {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.44, 0, Math.PI * 2); ctx.fill();
    for (let i = 0; i < 6; i += 1) { const a = (i * Math.PI) / 3; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62); ctx.lineTo(Math.cos(a) * r * 0.88, Math.sin(a) * r * 0.88); ctx.stroke(); }
  } else if (itemId === 'sandbag-ballast') {
    ctx.beginPath(); ctx.arc(0, r * 0.18, r * 0.56, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(-r * 0.28, -r * 0.66, r * 0.56, r * 0.34);
  } else if (itemId === 'spring-coil') {
    ctx.beginPath(); ctx.moveTo(-r * 0.55, -r * 0.65); ctx.lineTo(r * 0.55, -r * 0.22); ctx.lineTo(-r * 0.55, r * 0.22); ctx.lineTo(r * 0.55, r * 0.65); ctx.stroke();
  } else if (itemId === 'echo-horn') {
    ctx.beginPath(); ctx.moveTo(-r * 0.72, -r * 0.2); ctx.lineTo(r * 0.45, -r * 0.65); ctx.lineTo(r * 0.45, r * 0.65); ctx.lineTo(-r * 0.72, r * 0.2); ctx.closePath(); ctx.fill();
  } else {
    ctx.beginPath(); ctx.arc(0, 0, r * 0.68, 0, Math.PI * 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-r * 0.68, 0); ctx.lineTo(r * 0.68, 0); ctx.moveTo(0, -r * 0.68); ctx.lineTo(0, r * 0.68); ctx.stroke();
  }
  ctx.restore();
}

function drawSpinStars(ctx, cx, cy, rx, time, pal) {
  ctx.save();
  for (let i = 0; i < 4; i += 1) {
    const a = time * 8.5 + (i * Math.PI) / 2, sx = cx + Math.cos(a) * rx, sy = cy + Math.sin(a) * rx * 0.32;
    ctx.fillStyle = i % 2 === 0 ? pal.brass : pal.parchment; ctx.beginPath();
    for (let p = 0; p < 8; p += 1) {
      const r = p % 2 === 0 ? Math.max(4, rx * 0.22) : Math.max(2, rx * 0.09), pa = (p * Math.PI) / 4;
      if (p === 0) ctx.moveTo(sx + Math.cos(pa) * r, sy + Math.sin(pa) * r); else ctx.lineTo(sx + Math.cos(pa) * r, sy + Math.sin(pa) * r);
    }
    ctx.closePath(); ctx.fill();
  }
  ctx.restore();
}

function drawRivalNameTag(ctx, kart, x, y, kartW, pal) {
  const label = `${kart.rank} · ${kart.driver.shortName}`, fontSize = clamp(Math.floor(kartW * 0.12), 10, 14);
  ctx.save(); ctx.font = `bold ${fontSize}px Georgia, serif`;
  const tw = ctx.measureText(label).width + 14, th = fontSize + 8;
  ctx.fillStyle = 'rgba(42, 33, 24, 0.84)'; roundRect(ctx, x - tw * 0.5, y - th, tw, th, 4); ctx.fill();
  ctx.strokeStyle = kart.spec.primary; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = pal.parchment; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(label, x, y - th * 0.48);
  ctx.restore();
}

function drawParticlesAndConfetti(ctx, state) {
  if (!state.confetti || state.confetti.length === 0) return;
  ctx.save();
  for (let i = 0; i < state.confetti.length; i += 1) {
    const c = state.confetti[i];
    ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.rot); ctx.fillStyle = c.color; ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h); ctx.restore();
  }
  ctx.restore();
}
