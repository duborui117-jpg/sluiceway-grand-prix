[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/duborui117-jpg/sluiceway-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/duborui117-jpg/sluiceway-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

# Sluiceway Grand Prix

**Flood the shortcut, drift the terraces.**

An original pseudo-3D Canvas 2D kart racer set across Mediterranean terraced aqueducts, salt pans, and brass waterworks. Built entirely with static HTML/ES modules and soft procedural Web Audio — zero external assets, fonts, libraries, or network calls.

## Core Mechanism: Live Sluice Gates
Each circuit winds through terraced canal basins spanned by stone-and-brass **Sluice Gate Arches**. At any sluice fork (press **`1` / `2`**, click the **Sluice Decision Card**, drive over the road-shoulder **Sluice Wheel**, or fire a **Sluice Key / Golden Valve**):
- **`1 = OPEN THE SLUICE`** — raises the brass shutter and visibly floods the adjacent canal, floating the cedar **Pontoon Shortcut Ramp** up into track alignment while turning the main road slick (wheel spray plumes, lower lateral grip, faster drift charge).
- **`2 = KEEP IT DRY`** — drains the basin into a dry limestone bed, preserving crisp grip on the worn racing line and opening the opposite-side **Dry Culvert Shortcut** behind a breakable reed fence.

## Content & Systems
- **24 Circuits × 2 Directions × 4 Seasons = 192 Race Variants**, generated from per-circuit seeded spline control points and natural material palettes (*Vernal Terrace*, *High Salt Summer*, *Ochre Harvest*, *Mist & Slate*).
- **144 Unique Named Corners** (6 per circuit), mounted on roadside wooden signboards, top HUD corner banners, and the Circuit Atlas.
- **16 Karts & 16 Named Drivers** with distinct enamel liveries, chassis silhouettes, handling specs, and AI racing temperaments (*apex-hunter*, *sluice-gambler*, *wild-drifter*, *late-braker*, *slipstream-fox*, *steady-artisan*).
- **12 Comeback-Weighted Items**: *Tailwind Bellows*, *Pontoon Plank*, *Sluice Key*, *Copper Anchor*, *Soapstone Slick*, *Kite Sail*, *Magnet Horseshoe*, *Lantern Flare*, *Sandbag Ballast*, *Spring Coil*, *Echo Horn* (with clear pre-hit warning), and *Golden Valve*. Hits spin any kart **exactly once** with post-spin immunity.
- **20-Round Grand Sluice Cup** championship table (12 drivers) + **60 Checkable Medals & Feats**.
- **7-Gauge Brass Cockpit Dashboard**: Speed, Drift Tier, Sluice Water Level, Lap, Position, Item Ready, and Boost/Race Clock.

## Controls
- **`WASD` / Arrow Keys** (or pointer drag): Steer, accelerate, brake
- **`Shift` / `Space`**: Drift through corners (3 charge tiers) → release for boost
- **`E` / Click road or item plaque**: Use held item
- **`1` / `2` (or click Decision Card)**: Open Sluice (pontoon shortcut) / Keep Dry (grip line)
- **`Tab`**: Circuit Atlas (24 circuits, 16 karts/drivers, season/direction toggles)
- **`C`**: Grand Sluice Cup standings & 60-medal gallery
- **`H`**: Racing guide & 12-item visual legend
- **`P` / `Esc`**: Pause · **`R`**: Restart · **`M`**: Mute soft procedural audio

## Local Play & Dossier Build
```bash
node serve.ts
# Open http://localhost:8080

mkdir -p /tmp/kart-out && MAKEFUN_OUTPUT_DIR=/tmp/kart-out node main.ts
```

## Deterministic Shot Queries (`shots.json`)
- `1-grid.jpg` — `?shot=grid&seed=1` (Cover: foreground kart, grid of rivals, item crates, open sluice arch, flooded pontoon shortcut, decision card, 7 gauges)
- `2-drift.jpg` — `?shot=drift&seed=1` (Mid-race Tier-3 corner drift, drained sluice & dry culvert, incoming Echo Horn warning, spun rival)
- `3-atlas.jpg` — `?shot=atlas&seed=1` (24-circuit Atlas with spline minimaps, 16-kart/driver strip, 20-round Cup standings)
- `4-finish.jpg` — `?shot=finish&seed=1` (Crossing finish first under chequered gantry, confetti petals, rivals trailing, Podium & Medals debrief)
