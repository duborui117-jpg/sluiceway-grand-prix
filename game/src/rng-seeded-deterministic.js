// Deterministic seeded pseudorandom utilities and math helpers for Sluiceway Grand Prix.
// All track spline variations, item roulette draws, rival variance, and shot scenes derive
// strictly from seeded Mulberry32 streams so any seed reproduces identical frames.

/** Hash an arbitrary string or number into a non-zero unsigned 32-bit seed (FNV-1a). */
export function hashStringSeed(input) {
  const str = String(input ?? 'sluiceway-1');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h === 0 ? 1 : h;
}

/** Create a deterministic Mulberry32 RNG stream with convenience sampling methods. */
export function createSeededRng(seedInput = 1) {
  let state = typeof seedInput === 'number' && Number.isFinite(seedInput)
    ? ((seedInput >>> 0) || 1)
    : hashStringSeed(seedInput);

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    next,
    range(min, max) {
      return min + (max - min) * next();
    },
    int(min, maxInclusive) {
      return Math.floor(min + (maxInclusive - min + 1) * next());
    },
    chance(probability) {
      return next() < probability;
    },
    pick(list) {
      if (!list || list.length === 0) return undefined;
      return list[Math.floor(next() * list.length)];
    },
    fork(salt) {
      const mixed = (state ^ hashStringSeed(salt)) >>> 0;
      return createSeededRng(mixed || 1);
    },
    getState() {
      return state;
    },
  };
}

/** Select an item from [{ item, weight }] using a seeded RNG stream. */
export function pickWeighted(entries, rng) {
  let total = 0;
  for (let i = 0; i < entries.length; i += 1) {
    total += Math.max(0, entries[i].weight);
  }
  if (total <= 0) return entries[0]?.item;
  let roll = rng.next() * total;
  for (let i = 0; i < entries.length; i += 1) {
    roll -= Math.max(0, entries[i].weight);
    if (roll <= 0) return entries[i].item;
  }
  return entries[entries.length - 1]?.item;
}

export function clamp(value, min, max) {
  return value < min ? min : (value > max ? max : value);
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1), 0, 1);
  return t * t * (3 - 2 * t);
}

export function wrapIndex(index, length) {
  const m = index % length;
  return m < 0 ? m + length : m;
}

export function formatRaceTime(seconds) {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe * 10) % 10);
  return `${mins}:${secs < 10 ? '0' : ''}${secs}.${tenths}`;
}

export function formatOrdinal(rank) {
  const n = Math.max(1, Math.round(rank));
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}TH`;
  if (n % 10 === 1) return `${n}ST`;
  if (n % 10 === 2) return `${n}ND`;
  if (n % 10 === 3) return `${n}RD`;
  return `${n}TH`;
}
