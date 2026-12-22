// Soft procedural Web Audio foley engine for Sluiceway Grand Prix.
// Strictly avoids harsh square/sawtooth beeps: uses warm filtered triangle/sine hums
// for the engine, soft bandpass-filtered noise for tire drift hiss & canal spray,
// wooden clunks for sluice gates & crates, and muted marimba/brass chimes.

import { clamp } from './rng-seeded-deterministic.js';

export function createAudioEngine() {
  let ctx = null;
  let masterGain = null;
  let engineOsc = null;
  let engineSubOsc = null;
  let engineGain = null;
  let noiseGain = null;
  let noiseFilter = null;
  let muted = false;
  let started = false;

  function ensureStarted() {
    if (started || muted) return;
    const AudioCtor = typeof window !== 'undefined'
      ? (window.AudioContext || window.webkitAudioContext)
      : null;
    if (!AudioCtor) return;

    try {
      ctx = new AudioCtor();
      masterGain = ctx.createGain();
      masterGain.gain.value = muted ? 0 : 0.28;
      masterGain.connect(ctx.destination);

      // Warm low-pass filtered engine purr (triangle + mellow sine sub).
      const engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 340;
      engineFilter.Q.value = 1.2;

      engineGain = ctx.createGain();
      engineGain.gain.value = 0.0001;

      engineOsc = ctx.createOscillator();
      engineOsc.type = 'triangle';
      engineOsc.frequency.value = 68;

      engineSubOsc = ctx.createOscillator();
      engineSubOsc.type = 'sine';
      engineSubOsc.frequency.value = 34;

      engineOsc.connect(engineFilter);
      engineSubOsc.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(masterGain);
      engineOsc.start();
      engineSubOsc.start();

      // Soft filtered noise bed for tire drift scrub and water spray hiss.
      const bufferLen = ctx.sampleRate * 2;
      const noiseBuf = ctx.createBuffer(1, bufferLen, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufferLen; i += 1) {
        data[i] = (Math.random() * 2 - 1) * 0.5;
      }
      const noiseSrc = ctx.createBufferSource();
      noiseSrc.buffer = noiseBuf;
      noiseSrc.loop = true;

      noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.value = 900;
      noiseFilter.Q.value = 0.9;

      noiseGain = ctx.createGain();
      noiseGain.gain.value = 0.0001;

      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(masterGain);
      noiseSrc.start();

      started = true;
    } catch {
      started = false;
    }
  }

  function unlock() {
    ensureStarted();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (masterGain && ctx) {
      masterGain.gain.setTargetAtTime(muted ? 0 : 0.28, ctx.currentTime, 0.04);
    }
  }

  function isMuted() {
    return muted;
  }

  function updateContinuous(speedRatio, drifting, sprayIntensity, boosting, paused) {
    if (!started || !ctx || muted) return;
    const now = ctx.currentTime;
    if (paused) {
      engineGain.gain.setTargetAtTime(0.0001, now, 0.06);
      noiseGain.gain.setTargetAtTime(0.0001, now, 0.06);
      return;
    }

    const baseFreq = 58 + clamp(speedRatio, 0, 1.4) * 112 + (boosting ? 26 : 0);
    engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.05);
    engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.05);
    engineGain.gain.setTargetAtTime(0.11 + clamp(speedRatio, 0, 1.2) * 0.08, now, 0.06);

    const hissLevel = (drifting ? 0.14 : 0) + clamp(sprayIntensity, 0, 1) * 0.16;
    noiseFilter.frequency.setTargetAtTime(sprayIntensity > 0.25 ? 1280 : 820, now, 0.08);
    noiseGain.gain.setTargetAtTime(Math.max(0.0001, hissLevel), now, 0.06);
  }

  function playMutedTone(freqStart, freqEnd, duration, peakGain, type = 'sine') {
    if (!started || !ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = Math.max(freqStart, freqEnd) * 2.2;

    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  return {
    unlock,
    setMuted,
    isMuted,
    updateContinuous,
    playChime(freq = 540) {
      playMutedTone(freq, freq * 1.02, 0.22, 0.16, 'sine');
      playMutedTone(freq * 1.5, freq * 1.5, 0.16, 0.07, 'triangle');
    },
    playWoodenClunk() {
      playMutedTone(195, 92, 0.13, 0.22, 'triangle');
    },
    playWaterSplash() {
      if (!started || !ctx || muted) return;
      playMutedTone(310, 140, 0.22, 0.10, 'sine');
    },
    playSluiceShift() {
      playMutedTone(165, 118, 0.28, 0.20, 'triangle');
      playMutedTone(330, 440, 0.34, 0.11, 'sine');
    },
    playBoost(tier = 1) {
      const f = 220 + tier * 65;
      playMutedTone(f, f * 1.55, 0.34, 0.18, 'triangle');
    },
    playHornBlast() {
      playMutedTone(294, 349, 0.32, 0.16, 'triangle');
      playMutedTone(440, 440, 0.26, 0.09, 'sine');
    },
    playSpinHit() {
      playMutedTone(260, 115, 0.36, 0.20, 'triangle');
    },
    playLapChime(isFinalLap) {
      const notes = isFinalLap ? [440, 554, 659, 880] : [392, 494, 587];
      notes.forEach((n, idx) => {
        setTimeout(() => playMutedTone(n, n, 0.26, 0.14, 'sine'), idx * 85);
      });
    },
    playFinishFanfare() {
      const chord = [392, 494, 587, 784];
      chord.forEach((n, idx) => {
        setTimeout(() => playMutedTone(n, n * 1.005, 0.55, 0.14, 'triangle'), idx * 75);
      });
    },
  };
}
