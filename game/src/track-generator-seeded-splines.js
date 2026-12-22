// Seeded spline-based track generator for Sluiceway Grand Prix.
// Converts any of the 24 circuit definitions + direction (forward/reverse) + season into
// smooth pseudo-3D road segments, worn racing line coordinates, 6 named corner zones,
// sluice gate basins with pontoon & dry culvert shortcuts, item crate rows, dense
// architectural scenery, and a closed 2D minimap outline.

import { ROAD_CONFIG, SEASON_PALETTES } from './config-palette-physics.js';
import { createSeededRng, clamp, lerp, smoothstep, wrapIndex } from './rng-seeded-deterministic.js';

/** Build a smooth closed track from a circuit entry, direction index (0|1), season index (0..3), and seed. */
export function buildTrackFromCircuit(circuit, directionIndex = 0, seasonIndex = 0, seed = 1) {
  const reverse = directionIndex === 1;
  const palette = SEASON_PALETTES[seasonIndex % SEASON_PALETTES.length];
  const rng = createSeededRng(`${circuit.id}-${directionIndex}-${seasonIndex}-${seed}`);

  // Clone and optionally reverse spline sections (flipping curve & hill signs for upstream runs).
  const rawSections = reverse
    ? [...circuit.spline].reverse().map((s) => ({
        len: s.len,
        curve: -s.curve,
        hill: -s.hill,
        sluice: Boolean(s.sluice),
      }))
    : circuit.spline.map((s) => ({ ...s }));

  const segments = [];
  const segLen = ROAD_CONFIG.segmentLength;
  let currentY = 0;

  // Expand spline control sections with eased transitions so hills and corners flow smoothly.
  for (let sIdx = 0; sIdx < rawSections.length; sIdx += 1) {
    const sec = rawSections[sIdx];
    const nextSec = rawSections[(sIdx + 1) % rawSections.length];
    const enterLen = Math.max(6, Math.floor(sec.len * 0.24));
    const exitLen = Math.max(6, Math.floor(sec.len * 0.24));
    const holdLen = Math.max(8, sec.len - enterLen - exitLen);
    const sectionTargetCurve = sec.curve + rng.range(-0.14, 0.14);
    const sectionHillPeak = sec.hill * 2400;

    for (let i = 0; i < sec.len; i += 1) {
      let curve = sectionTargetCurve;
      if (i < enterLen) {
        curve = lerp(0, sectionTargetCurve, smoothstep(0, enterLen, i));
      } else if (i >= enterLen + holdLen) {
        const t = smoothstep(0, exitLen, i - (enterLen + holdLen));
        curve = lerp(sectionTargetCurve, nextSec.curve * 0.18, t);
      }

      const hillPhase = Math.sin((i / sec.len) * Math.PI);
      const nextY = currentY + (sectionHillPeak / sec.len) * (0.4 + 0.8 * hillPhase);
      const index = segments.length;

      segments.push({
        index,
        p1: { world: { x: 0, y: currentY, z: index * segLen }, camera: {}, screen: {} },
        p2: { world: { x: 0, y: nextY, z: (index + 1) * segLen }, camera: {}, screen: {} },
        curve,
        sectionIndex: sIdx,
        rumbleDark: Math.floor(index / ROAD_CONFIG.rumbleLength) % 2 === 0,
        roadDark: Math.floor(index / 2) % 2 === 0,
        racingLineX: 0,
        cornerIndex: -1,
        cornerName: '',
        cornerDir: 0,
        sluiceZoneId: -1,
        canalSide: 0,
        isPontoonSpan: false,
        pontoonSide: 0,
        isCulvertSpan: false,
        culvertSide: 0,
        isStartFinish: index < 4,
        isSluiceArch: false,
        hasWheelPad: false,
        wheelPadX: 0,
        sprites: [],
        crateRowId: -1,
      });
      currentY = nextY;
    }
  }

  // Close elevation smoothly across the final 28 segments so lap wrap has zero vertical seam.
  const totalSegs = segments.length;
  const endY = segments[totalSegs - 1].p2.world.y;
  const blendCount = Math.min(34, Math.floor(totalSegs * 0.12));
  for (let k = 0; k < blendCount; k += 1) {
    const seg = segments[totalSegs - blendCount + k];
    const t0 = smoothstep(0, blendCount, k);
    const t1 = smoothstep(0, blendCount, k + 1);
    seg.p1.world.y -= endY * t0;
    seg.p2.world.y -= endY * t1;
  }
  segments[totalSegs - 1].p2.world.y = 0;

  // Compute subtle worn racing line (outside -> inside apex -> outside exit).
  for (let i = 0; i < totalSegs; i += 1) {
    const prev = segments[wrapIndex(i - 6, totalSegs)].curve;
    const curr = segments[i].curve;
    const ahead = segments[wrapIndex(i + 8, totalSegs)].curve;
    const apexPull = clamp(-curr * 0.24, -0.62, 0.62);
    const entrySetup = clamp(ahead * 0.14 - prev * 0.08, -0.35, 0.35);
    segments[i].racingLineX = clamp(apexPull + entrySetup, -0.68, 0.68);
  }

  // Assign the 6 named corners evenly along the circuit's highest-curvature zones.
  const cornerOrder = reverse ? [...circuit.corners].reverse() : [...circuit.corners];
  const corners = [];
  const sliceSize = Math.floor((totalSegs - 20) / 6);
  for (let c = 0; c < 6; c += 1) {
    const startSeg = 14 + c * sliceSize;
    const endSeg = Math.min(totalSegs - 6, startSeg + sliceSize - 4);
    let peakCurve = 0;
    for (let s = startSeg; s <= endSeg; s += 1) {
      if (Math.abs(segments[s].curve) > Math.abs(peakCurve)) {
        peakCurve = segments[s].curve;
      }
    }
    const dir = peakCurve >= 0 ? 1 : -1;
    const cornerInfo = {
      index: c,
      number: c + 1,
      name: cornerOrder[c],
      startSeg,
      endSeg,
      dir,
      severity: Math.min(3, Math.max(1, Math.round(Math.abs(peakCurve) * 0.85))),
    };
    corners.push(cornerInfo);

    for (let s = startSeg; s <= endSeg; s += 1) {
      segments[s].cornerIndex = c;
      segments[s].cornerName = cornerInfo.name;
      segments[s].cornerDir = dir;
    }

    // Mount a crisp wooden corner signboard on the outside of the corner entry.
    const boardSeg = wrapIndex(startSeg - 2, totalSegs);
    const boardSide = dir >= 0 ? -1.48 : 1.48;
    segments[boardSeg].sprites.push({
      kind: 'corner-board',
      offset: boardSide,
      cornerNumber: c + 1,
      cornerName: cornerInfo.name,
      dir,
      scale: 1.0,
    });
  }

  // Build 2-3 interactive sluice gate basins per circuit.
  // Basin 0 sits shortly past the start straight (segments 14..58) so the cover shot & opening
  // corner immediately showcase the open sluice gate arch, rising water channel, and pontoon ramp!
  const sluiceZones = [];
  const sluiceAnchors = [
    { start: 11, span: 44, side: reverse ? -circuit.sluiceSide : circuit.sluiceSide },
    { start: Math.floor(totalSegs * 0.44), span: 48, side: reverse ? circuit.sluiceSide : -circuit.sluiceSide },
    { start: Math.floor(totalSegs * 0.74), span: 42, side: reverse ? -circuit.sluiceSide : circuit.sluiceSide },
  ];

  for (let z = 0; z < sluiceAnchors.length; z += 1) {
    const anchor = sluiceAnchors[z];
    const startSeg = wrapIndex(anchor.start, totalSegs);
    const archSeg = wrapIndex(anchor.start + 8, totalSegs);
    const wheelSeg = wrapIndex(anchor.start + 2, totalSegs);
    const pontoonStart = wrapIndex(anchor.start + 3, totalSegs);
    const pontoonEnd = wrapIndex(anchor.start + 26, totalSegs);
    const culvertStart = wrapIndex(anchor.start + 10, totalSegs);
    const culvertEnd = wrapIndex(anchor.start + 30, totalSegs);
    const fenceSeg = wrapIndex(anchor.start + 12, totalSegs);

    const zone = {
      id: z,
      name: z === 0 ? 'Primary Sluice Gate' : (z === 1 ? 'Mid-Terrace Lock' : 'Lower Spillway Gate'),
      startSeg,
      endSeg: wrapIndex(anchor.start + anchor.span, totalSegs),
      span: anchor.span,
      archSeg,
      wheelSeg,
      wheelX: anchor.side * 0.62,
      canalSide: anchor.side,
      pontoonStart,
      pontoonEnd,
      pontoonSide: anchor.side,
      culvertStart,
      culvertEnd,
      culvertSide: -anchor.side,
      fenceSeg,
      fenceBroken: false,
      // Basin 0 starts open/flooded so the world mechanism is immediately active and visible on grid!
      targetFlooded: z === 0,
      waterLevel: z === 0 ? 0.92 : 0.08,
      pontoonHeight: z === 0 ? 0.94 : 0.05,
      gateLift: z === 0 ? 1.0 : 0.0,
      decisionPrompted: false,
      decisionMade: false,
      lastChoice: z === 0 ? 'flood' : 'dry',
    };
    sluiceZones.push(zone);

    for (let offset = 0; offset < anchor.span; offset += 1) {
      const seg = segments[wrapIndex(anchor.start + offset, totalSegs)];
      seg.sluiceZoneId = z;
      seg.canalSide = anchor.side;
      if (offset >= 3 && offset <= 26) {
        seg.isPontoonSpan = true;
        seg.pontoonSide = anchor.side;
      }
      if (offset >= 10 && offset <= 30) {
        seg.isCulvertSpan = true;
        seg.culvertSide = -anchor.side;
      }
    }

    segments[archSeg].isSluiceArch = true;
    segments[archSeg].sprites.push({
      kind: 'sluice-arch',
      offset: 0,
      zoneId: z,
      canalSide: anchor.side,
      scale: 1.0,
    });

    segments[wheelSeg].hasWheelPad = true;
    segments[wheelSeg].wheelPadX = zone.wheelX;
    segments[wheelSeg].sprites.push({
      kind: 'sluice-wheel-post',
      offset: anchor.side * 1.24,
      zoneId: z,
      scale: 1.0,
    });

    segments[fenceSeg].sprites.push({
      kind: 'reed-fence',
      offset: -anchor.side * 1.08,
      zoneId: z,
      scale: 1.0,
    });
  }

  // Place item crate rows at 4 scenic points (including right ahead of the starting grid!).
  const crateRowIndices = [
    12,
    Math.floor(totalSegs * 0.30),
    Math.floor(totalSegs * 0.56),
    Math.floor(totalSegs * 0.82),
  ];
  const crateRows = [];
  for (let r = 0; r < crateRowIndices.length; r += 1) {
    const segIdx = wrapIndex(crateRowIndices[r], totalSegs);
    segments[segIdx].crateRowId = r;
    const laneOffsets = [-0.66, -0.22, 0.22, 0.66];
    const crates = laneOffsets.map((x, idx) => ({
      id: `${r}-${idx}`,
      rowId: r,
      segIndex: segIdx,
      x,
      active: true,
      respawnTimer: 0,
      bobPhase: r * 1.3 + idx * 0.9,
    }));
    crateRows.push({ rowId: r, segIndex: segIdx, crates });
  }

  // Start/finish chequered gantry + festive banners + grandstands at grid.
  segments[1].sprites.push({ kind: 'finish-gantry', offset: 0, scale: 1.0 });
  segments[3].sprites.push({ kind: 'grandstand', offset: -2.05, side: -1, scale: 1.0 });
  segments[5].sprites.push({ kind: 'grandstand', offset: 2.05, side: 1, scale: 1.0 });
  segments[9].sprites.push({ kind: 'banner-arch', offset: 0, label: circuit.name.toUpperCase(), scale: 1.0 });

  // Populate dense architectural and botanical scenery along every segment for 60+ visible elements.
  populateCircuitScenery(segments, circuit, rng);

  // Build normalized closed 2D minimap outline directly from the spline curves.
  const minimapPoints = buildMinimapOutline(segments);

  return {
    circuit,
    directionIndex,
    reverse,
    seasonIndex,
    palette,
    seed,
    segments,
    totalSegments: totalSegs,
    trackLength: totalSegs * segLen,
    corners,
    sluiceZones,
    crateRows,
    minimapPoints,
  };
}

/** Populate dense, composed roadside furniture: aqueduct arches, waterwheels, villas, trees, lamps, banners. */
function populateCircuitScenery(segments, circuit, rng) {
  const total = segments.length;
  const theme = circuit.theme;

  for (let i = 0; i < total; i += 1) {
    const seg = segments[i];
    const hasCanalLeft = seg.canalSide === -1;
    const hasCanalRight = seg.canalSide === 1;

    // Brass canal lamps every 8 segments on alternating or dual sides.
    if (i % 7 === 0 && !seg.isStartFinish) {
      if (!hasCanalLeft) {
        seg.sprites.push({ kind: 'brass-lamp', offset: -1.32, scale: 0.95 });
      }
      if (!hasCanalRight) {
        seg.sprites.push({ kind: 'brass-lamp', offset: 1.32, scale: 0.95 });
      }
    }

    // Overhead festive pennants / aqueduct viaduct arches at scenic intervals.
    if (i > 16 && i % 44 === 0 && !seg.isSluiceArch) {
      seg.sprites.push({
        kind: i % 88 === 0 ? 'aqueduct-arch' : 'banner-arch',
        offset: 0,
        label: seg.cornerName ? seg.cornerName.toUpperCase() : circuit.region.toUpperCase(),
        scale: 1.0,
      });
    }

    // Trees, cypresses, olive groves, hedges along both verges.
    if (i % 3 === 0) {
      const leftDist = hasCanalLeft ? -2.35 : -1.62 - rng.range(0, 0.9);
      const rightDist = hasCanalRight ? 2.35 : 1.62 + rng.range(0, 0.9);
      const leftTree = pickThemeTree(theme, rng);
      const rightTree = pickThemeTree(theme, rng);
      seg.sprites.push({ kind: leftTree, offset: leftDist, scale: rng.range(0.86, 1.24) });
      seg.sprites.push({ kind: rightTree, offset: rightDist, scale: rng.range(0.86, 1.24) });
    }

    // Farther backdrop structures: terracotta villas, windmills, waterwheels, aqueduct pillars.
    if (i % 9 === 2) {
      const side = (i % 18 === 2) ? -1 : 1;
      const pushOut = (side === seg.canalSide) ? 2.85 : 2.25;
      const landmark = pickThemeLandmark(theme, rng, side === seg.canalSide);
      seg.sprites.push({
        kind: landmark,
        offset: side * (pushOut + rng.range(0, 0.65)),
        side,
        scale: rng.range(0.92, 1.2),
      });
    }

    // Extra stone mileposts, barrels, amphorae, and low shrubs close to track edge for speed sensation.
    if (i % 5 === 1 && !seg.isPontoonSpan && !seg.isCulvertSpan) {
      const side = rng.chance(0.5) ? -1 : 1;
      if (side !== seg.canalSide) {
        seg.sprites.push({
          kind: rng.chance(0.55) ? 'stone-bollard' : 'terracotta-urn',
          offset: side * 1.22,
          scale: rng.range(0.85, 1.08),
        });
      }
    }

    // Waterwheels hugging the canal edge in sluice basins.
    if (seg.sluiceZoneId >= 0 && i % 11 === 4) {
      seg.sprites.push({
        kind: 'waterwheel',
        offset: seg.canalSide * 2.02,
        side: seg.canalSide,
        zoneId: seg.sluiceZoneId,
        scale: 1.05,
      });
    }
  }
}

function pickThemeTree(theme, rng) {
  if (theme === 'orchard') return rng.chance(0.55) ? 'olive-tree' : 'cypress-tree';
  if (theme === 'saltpan') return rng.chance(0.6) ? 'reed-clump' : 'cypress-tree';
  if (theme === 'marsh') return rng.chance(0.65) ? 'reed-clump' : 'olive-tree';
  return rng.chance(0.52) ? 'cypress-tree' : 'olive-tree';
}

function pickThemeLandmark(theme, rng, onCanalSide) {
  if (onCanalSide && rng.chance(0.55)) return 'waterwheel';
  if (theme === 'mill') return rng.chance(0.55) ? 'windmill' : 'waterwheel';
  if (theme === 'aqueduct') return rng.chance(0.6) ? 'aqueduct-pillar' : 'terracotta-villa';
  if (theme === 'village') return rng.chance(0.68) ? 'terracotta-villa' : 'grandstand';
  if (theme === 'saltpan') return rng.chance(0.52) ? 'windmill' : 'salt-mound';
  return rng.chance(0.5) ? 'terracotta-villa' : 'aqueduct-pillar';
}

/** Integrate segment curvature into a closed, normalized 2D minimap polyline. */
export function buildMinimapOutline(segments) {
  const n = segments.length;
  const raw = [];
  let heading = -Math.PI * 0.5;
  let x = 0;
  let y = 0;

  // Scale curvature so the total integrated turn closes near 2*PI while preserving unique circuit shape.
  let sumCurve = 0;
  for (let i = 0; i < n; i += 1) sumCurve += segments[i].curve;
  const targetTurn = sumCurve >= 0 ? Math.PI * 2 : -Math.PI * 2;
  const turnScale = Math.abs(sumCurve) > 4 ? targetTurn / sumCurve : (Math.PI * 2) / n;

  for (let i = 0; i < n; i += 1) {
    raw.push({ x, y, sluiceZoneId: segments[i].sluiceZoneId, isPontoon: segments[i].isPontoonSpan });
    const dTheta = segments[i].curve * turnScale * 0.72 + (targetTurn / n) * 0.28;
    heading += dTheta;
    x += Math.cos(heading);
    y += Math.sin(heading);
  }

  // Linearly distribute closure error across loop so start & end meet seamlessly.
  const errX = x;
  const errY = y;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < n; i += 1) {
    const f = i / n;
    raw[i].x -= errX * f;
    raw[i].y -= errY * f;
    if (raw[i].x < minX) minX = raw[i].x;
    if (raw[i].x > maxX) maxX = raw[i].x;
    if (raw[i].y < minY) minY = raw[i].y;
    if (raw[i].y > maxY) maxY = raw[i].y;
  }

  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const span = Math.max(1, Math.max(maxX - minX, maxY - minY));
  const inv = 1.82 / span;

  // Downsample to ~72 crisp points while retaining segment index mapping.
  const out = [];
  const step = Math.max(1, Math.floor(n / 72));
  for (let i = 0; i < n; i += step) {
    out.push({
      segIndex: i,
      x: (raw[i].x - cx) * inv,
      y: (raw[i].y - cy) * inv,
      sluiceZoneId: raw[i].sluiceZoneId,
      isPontoon: raw[i].isPontoon,
    });
  }
  return out;
}

/** Sample segment at world Z coordinate, wrapping cleanly around trackLength. */
export function sampleTrackSegment(track, z) {
  const segLen = ROAD_CONFIG.segmentLength;
  const rawIndex = Math.floor(z / segLen);
  const idx = wrapIndex(rawIndex, track.totalSegments);
  return track.segments[idx];
}

/** Lookup the active or next approaching named corner for HUD display. */
export function getCornerAtSegment(track, segIndex) {
  const seg = track.segments[wrapIndex(segIndex, track.totalSegments)];
  if (seg.cornerIndex >= 0) {
    return track.corners[seg.cornerIndex];
  }
  // Look ahead up to 18 segments so the corner board reads cleanly before turn-in.
  for (let k = 1; k <= 18; k += 1) {
    const ahead = track.segments[wrapIndex(segIndex + k, track.totalSegments)];
    if (ahead.cornerIndex >= 0) {
      return track.corners[ahead.cornerIndex];
    }
  }
  return track.corners[0];
}

/** Lookup the sluice zone overlapping or immediately ahead of segIndex. */
export function getSluiceZoneAtSegment(track, segIndex) {
  const wrapped = wrapIndex(segIndex, track.totalSegments);
  const seg = track.segments[wrapped];
  if (seg.sluiceZoneId >= 0) {
    return { zone: track.sluiceZones[seg.sluiceZoneId], distanceSegs: 0 };
  }
  let best = null;
  let bestDist = Infinity;
  for (let i = 0; i < track.sluiceZones.length; i += 1) {
    const zone = track.sluiceZones[i];
    const dist = wrapIndex(zone.startSeg - wrapped, track.totalSegments);
    if (dist < bestDist) {
      bestDist = dist;
      best = zone;
    }
  }
  return { zone: best, distanceSegs: bestDist };
}
