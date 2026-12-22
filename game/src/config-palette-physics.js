// Core viewport layout, restrained natural material season palettes, road geometry constants,
// and arcade kart physics / sluice mechanic parameters for Sluiceway Grand Prix.

export const VIEWPORT = {
  width: 1280, height: 800, horizonBaseY: 286,
  dashboardTopY: 672, controlsBarY: 782, playerScreenY: 626, playerScaleBase: 1.0,
};

export const SCREEN_MODES = {
  RACE: 'race', ATLAS: 'atlas', CUP: 'cup', PODIUM: 'podium', PAUSE: 'pause', HELP: 'help',
};

export const ROAD_CONFIG = {
  segmentLength: 200, roadHalfWidth: 860, drawDistance: 132,
  cameraHeight: 760, cameraDepth: 0.84, fovDegrees: 94,
  rumbleLength: 3, lanes: 3, canalWidth: 680, pontoonWidth: 460, culvertWidth: 430,
};

export const PHYSICS_CONFIG = {
  fixedDt: 1 / 60, totalLaps: 3, gridSize: 12,
  maxBaseSpeed: 2680, minCruiseSpeed: 480, accelRate: 1520, brakeRate: 2500, coastDecel: 680,
  offTrackDrag: 1550, offTrackMaxRatio: 0.56, waterDrag: 1850, waterMaxRatio: 0.48,
  steerRate: 2.35, centrifugalForce: 0.34, driftSteerBonus: 0.52, driftSlipDamping: 0.91,
  driftMinSpeedRatio: 0.44, driftTierTimes: [0.55, 1.3, 2.2],
  driftBoostDurations: [0.75, 1.35, 2.1], driftBoostMultipliers: [1.14, 1.24, 1.36],
  pontoonSpeedBonus: 1.12, culvertSpeedBonus: 1.09, slipstreamGain: 1.08,
  spinDuration: 0.72, spinGraceDuration: 1.75, springHopVelocity: 690, gravity: 1950,
  wetGripFactor: 0.72, wetDriftChargeBonus: 1.48, dryDriftChargeBonus: 1.18,
};

export const SLUICE_CONFIG = {
  riseRate: 0.85, drainRate: 0.78, pontoonThreshold: 0.48,
  culvertDryThreshold: 0.42, decisionApproachSegments: 54, wheelPadWidth: 0.42,
};

/** Restrained natural material palettes for all 4 seasons: cream skies, teal water, terracotta, limestone, brass. */
export const SEASON_PALETTES = [
  {
    id: 'spring', name: 'Vernal Terrace', shortName: 'SPRING', gripMod: 1.0, wetSprayTint: '#d8efe9',
    skyTop: '#d7e3dc', skyMid: '#efe7d2', skyHorizon: '#f6ebd0', sunColor: '#fbf2d4', sunHalo: 'rgba(246, 224, 174, 0.42)',
    hillFar: '#8ea294', hillMid: '#6b8571', hillNear: '#4d6c53', terraceWall: '#cbbba0',
    roadLight: '#6b675e', roadDark: '#615d55', roadWetLight: '#495a5a', roadWetDark: '#405051',
    racingLine: 'rgba(43, 39, 34, 0.24)', kerbLight: '#ebe2cc', kerbDark: '#b85c3c',
    grassLight: '#668454', grassDark: '#597649', hedge: '#385738', hedgeHighlight: '#50724c',
    waterDeep: '#2e6b73', waterMid: '#3f858b', waterFoam: '#d9ece7', dryBedLight: '#b9a686', dryBedDark: '#a79372',
    pontoonWood: '#a57343', pontoonPlank: '#8c5d33', terracotta: '#b9593a', creamPlaster: '#eadfc8',
    limestone: '#d7ccb4', brass: '#c49746', brassDark: '#7c5c22', copper: '#9e5d3b',
    walnut: '#3b2b1e', walnutLight: '#594230', parchment: '#f3ead6', ink: '#29221a',
  },
  {
    id: 'summer', name: 'High Salt Summer', shortName: 'SUMMER', gripMod: 1.04, wetSprayTint: '#e3f1ec',
    skyTop: '#c9dce0', skyMid: '#efe4c5', skyHorizon: '#f8e6bd', sunColor: '#fff5d6', sunHalo: 'rgba(248, 212, 144, 0.48)',
    hillFar: '#a89f86', hillMid: '#8a8567', hillNear: '#69724e', terraceWall: '#dac8a4',
    roadLight: '#777064', roadDark: '#6c655a', roadWetLight: '#4f6262', roadWetDark: '#455757',
    racingLine: 'rgba(46, 40, 32, 0.24)', kerbLight: '#f4ecd8', kerbDark: '#c25e36',
    grassLight: '#828b51', grassDark: '#737c46', hedge: '#465d34', hedgeHighlight: '#617a48',
    waterDeep: '#27727c', waterMid: '#3b8f96', waterFoam: '#e4f3ee', dryBedLight: '#ccb993', dryBedDark: '#baa67f',
    pontoonWood: '#ae7944', pontoonPlank: '#916134', terracotta: '#c55b38', creamPlaster: '#f1e5ca',
    limestone: '#dfd3b8', brass: '#cb9c42', brassDark: '#805e1f', copper: '#a55d37',
    walnut: '#3d2c1c', walnutLight: '#5c442d', parchment: '#f6ecd7', ink: '#2a2118',
  },
  {
    id: 'autumn', name: 'Ochre Harvest', shortName: 'AUTUMN', gripMod: 0.96, wetSprayTint: '#dceae5',
    skyTop: '#d3cfc4', skyMid: '#ebd8b8', skyHorizon: '#f0cfa5', sunColor: '#f8e2b8', sunHalo: 'rgba(232, 179, 114, 0.45)',
    hillFar: '#9b8672', hillMid: '#7d6952', hillNear: '#62563d', terraceWall: '#c9ad8a',
    roadLight: '#696259', roadDark: '#5e5850', roadWetLight: '#495658', roadWetDark: '#3f4c4e',
    racingLine: 'rgba(40, 34, 28, 0.25)', kerbLight: '#eee1c6', kerbDark: '#a84f34',
    grassLight: '#887b4a', grassDark: '#786c40', hedge: '#4d5331', hedgeHighlight: '#6e6a3c',
    waterDeep: '#2f5f68', waterMid: '#437981', waterFoam: '#dce9e4', dryBedLight: '#b99f7b', dryBedDark: '#a58b69',
    pontoonWood: '#9c683b', pontoonPlank: '#81522c', terracotta: '#b35234', creamPlaster: '#e9dac0',
    limestone: '#d2c2a6', brass: '#bf8e3e', brassDark: '#75531f', copper: '#995335',
    walnut: '#39281c', walnutLight: '#563e2c', parchment: '#f0e3cc', ink: '#291f17',
  },
  {
    id: 'winter', name: 'Mist & Slate', shortName: 'WINTER', gripMod: 0.91, wetSprayTint: '#dce8ec',
    skyTop: '#c4d0d4', skyMid: '#dfe5e2', skyHorizon: '#ece9df', sunColor: '#f5f1e4', sunHalo: 'rgba(220, 224, 214, 0.45)',
    hillFar: '#879598', hillMid: '#68797b', hillNear: '#4d605d', terraceWall: '#beb9ad',
    roadLight: '#636566', roadDark: '#595b5c', roadWetLight: '#42535a', roadWetDark: '#38484f',
    racingLine: 'rgba(34, 38, 40, 0.25)', kerbLight: '#e7e4db', kerbDark: '#9e5642',
    grassLight: '#62745d', grassDark: '#566752', hedge: '#384c3e', hedgeHighlight: '#4f6554',
    waterDeep: '#2a5966', waterMid: '#3d707c', waterFoam: '#dde8ea', dryBedLight: '#afa796', dryBedDark: '#9c9484',
    pontoonWood: '#946b45', pontoonPlank: '#7a5636', terracotta: '#a65740', creamPlaster: '#e4dfd3',
    limestone: '#cbc7bc', brass: '#b9924c', brassDark: '#735828', copper: '#8f5a40',
    walnut: '#2e2721', walnutLight: '#493f36', parchment: '#ece7db', ink: '#23201c',
  },
];

export const HUD_THEME = {
  panelBg: 'rgba(43, 33, 24, 0.92)', panelLightBg: 'rgba(243, 234, 214, 0.95)',
  brassRim: '#c99b49', brassHighlight: '#ebd18d', brassShadow: '#6d4f1d',
  copperAccent: '#b85c3c', tealAccent: '#2f7880', sageAccent: '#4f7349',
  creamText: '#f5ecd9', inkText: '#261f17', mutedText: '#b8a88d',
};

export const CUP_POINTS_TABLE = [15, 12, 10, 8, 7, 6, 5, 4, 3, 2, 1, 0];
