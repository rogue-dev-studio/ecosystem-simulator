import {resolveWeatherState} from './effects.js';

const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

function createSoftClipCurve(samples = 256) {
  const curve = new Float32Array(samples);
  for (let i = 0; i < samples; i++) {
    const x = (i / (samples - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * 1.65) / Math.tanh(1.65);
  }
  return curve;
}

export function resolveAudioPhase(lighting = 'day', hour = new Date().getHours()) {
  if (lighting === 'night') return 'night';
  if (lighting === 'real') {
    if (hour < 6 || hour >= 18) return 'night';
    if (hour === 6 || hour === 17) return 'twilight';
  }
  return 'day';
}

export function createNoiseSamples(type, length, rng = Math.random) {
  const n = Math.max(64, Math.floor(length));
  const fade = Math.max(16, Math.floor(n * 0.05));
  const total = n + fade;
  const raw = new Float32Array(total);

  if (type === 'brown') {
    let acc = 0;
    let mean = 0;
    for (let i = 0; i < total; i++) {
      const white = rng() * 2 - 1;
      acc = (acc + 0.024 * white) / 1.024;
      raw[i] = acc;
      mean += acc;
    }
    mean /= total;
    for (let i = 0; i < total; i++) raw[i] -= mean;
  } else {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < total; i++) {
      const white = rng() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      raw[i] = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
    }
  }

  let peak = 0;
  for (let i = 0; i < total; i++) {
    const a = Math.abs(raw[i]);
    if (a > peak) peak = a;
  }
  const scale = peak > 1e-6 ? 0.85 / peak : 1;
  for (let i = 0; i < total; i++) raw[i] *= scale;

  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = raw[i];
  for (let i = 0; i < fade; i++) {
    const t = i / (fade - 1);
    const wTail = Math.cos(t * Math.PI * 0.5);
    const wHead = Math.sin(t * Math.PI * 0.5);
    out[i] = clamp(raw[n + i] * wTail + raw[i] * wHead, -1, 1);
  }
  return out;
}

export const DEFAULT_AUDIO_CHANNELS = {
  lin: { enabled: true, volume: 0.85 },
  water: { enabled: true, volume: 1 },
  weather: { enabled: true, volume: 1 },
  wildlife: { enabled: true, volume: 1 },
  sfx: { enabled: true, volume: 1 }
};

export function channelGain(channels, key) {
  const ch = channels?.[key];
  if (!ch) return 1;
  if (ch.enabled === false) return 0;
  return Number.isFinite(ch.volume) ? clamp(ch.volume, 0, 1) : 1;
}

export function computeSoundMix(state, cameraDist = 10, cameraMode = 'orbit', hour = new Date().getHours(), windGust = 0.4, weather = null) {
  const settings = state?.settings || {};
  const enabled = settings.sound !== false;
  const volume = Number.isFinite(settings.volume) ? clamp(settings.volume, 0, 1) : 0.65;
  const channels = settings.audioChannels;
  const waterGain = channelGain(channels, 'water');
  const weatherGain = channelGain(channels, 'weather');
  const wildlifeGain = channelGain(channels, 'wildlife');
  const sfxGain = channelGain(channels, 'sfx');
  const paused = !!settings.paused;
  const phase = resolveAudioPhase(settings.lighting || 'day', hour);
  const gust = Number.isFinite(windGust) ? clamp(windGust, 0, 1) : 0.4;
  const w = weather || resolveWeatherState(settings.weather || 'clear', 0);
  const rainI = clamp(Number.isFinite(w.rain) ? w.rain : 0, 0, 1);
  const wScale = clamp(Number.isFinite(w.windScale) ? w.windScale : 1, 0.35, 2.2);
  const wTone = clamp(Number.isFinite(w.windTone) ? w.windTone : (wScale > 1.1 ? (wScale - 1.1) : 0), 0, 1);
  const wBirds = clamp(Number.isFinite(w.birds) ? w.birds : 1, 0, 1);
  const wCrickets = clamp(Number.isFinite(w.crickets) ? w.crickets : 1, 0, 1);
  const wFrogs = clamp(Number.isFinite(w.frogs) ? w.frogs : 1, 0, 2);
  const wThunder = clamp(Number.isFinite(w.thunder) ? w.thunder : 0, 0, 1);
  const wLightning = clamp(Number.isFinite(w.lightning) ? w.lightning : 0, 0, 1);

  const dist = Number.isFinite(cameraDist) ? cameraDist : 10;
  let waterProx = clamp(1.22 - (dist - 4) * 0.035, 0.72, 1.24);
  let airProx = clamp(0.88 + (dist - 6) * 0.028, 0.8, 1.18);

  if (cameraMode === 'water' || cameraMode === 'follow') {
    waterProx = clamp(waterProx * 1.12, 0.85, 1.28);
    airProx = clamp(airProx * 0.9, 0.74, 1.08);
  } else if (cameraMode === 'top') {
    waterProx = clamp(waterProx * 0.82, 0.68, 1.0);
    airProx = clamp(airProx * 1.12, 0.92, 1.22);
  }

  const pauseDuck = paused ? 0.32 : 1.0;

  let birds = 0, crickets = 0, frogs = 0, windPhase = 1.0;
  if (phase === 'day') {
    birds = 1.0;
    crickets = 0;
    frogs = 0;
    windPhase = 1.0;
  } else if (phase === 'twilight') {
    birds = 0.75;
    crickets = 0.45;
    frogs = 0.35;
    windPhase = 0.9;
  } else {
    birds = 0;
    crickets = 1.0;
    frogs = 0.9;
    windPhase = 0.78;
  }

  const airCalm = wTone > 0.001 ? wTone * 0.22 * (0.68 + gust * 0.48) : 0;
  const windWhoosh = wTone * (0.45 + gust * 0.75) * 0.2 * airProx * (paused ? 0.45 : 1);
  const windFoliage = wTone * (0.4 + gust * 0.8) * 0.22 * airProx * (paused ? 0.45 : 1);
  const windWhistle = wTone > 0.45 && gust > 0.35
    ? clamp((wTone - 0.45) * 1.4, 0, 1) * clamp((gust - 0.35) * 1.5, 0, 1) * 0.06 * airProx * (paused ? 0.35 : 1)
    : 0;
  const rainHeavy = clamp((rainI - 0.5) * 2, 0, 1) * 0.22 * airProx * (paused ? 0.45 : 1);

  const rippleAmt = wTone > 0.001 || rainI > 0.001
    ? (wTone * 0.13 * (0.7 + gust * 0.5) + rainI * 0.18) * waterProx * pauseDuck
    : 0;

  return {
    master: enabled ? volume : 0,
    waterGain,
    weatherGain,
    wildlifeGain,
    sfxGain,
    water: 0.032 * waterProx * (paused ? 0.42 : 1) * waterGain,
    ripple: rippleAmt * waterGain,
    wind: airCalm * airProx * windPhase * (paused ? 0.55 : 1) * weatherGain,
    windWhoosh: windWhoosh * weatherGain,
    windFoliage: windFoliage * weatherGain,
    windWhistle: windWhistle * weatherGain,
    windTone: wTone,
    rainBed: rainI * 0.28 * airProx * (paused ? 0.45 : 1) * weatherGain,
    rainWater: rainI * 0.22 * waterProx * (paused ? 0.38 : 1) * weatherGain,
    rainHeavy: rainHeavy * weatherGain,
    filter: settings.filter ? 0.038 * waterProx * pauseDuck * waterGain : 0,
    aerator: settings.aerator ? 0.04 * waterProx * pauseDuck * waterGain : 0,
    birds: birds * wBirds * airProx * (paused ? 0.65 : 1) * wildlifeGain,
    crickets: crickets * wCrickets * airProx * (paused ? 0.7 : 1) * wildlifeGain,
    frogs: Math.max(frogs, rainI * 0.42) * wFrogs * waterProx * (paused ? 0.6 : 1) * wildlifeGain,
    rainIntensity: rainI,
    thunder: wThunder * weatherGain,
    lightning: wLightning,
    windScale: wScale,
    weather: w.id || 'clear',
    phase
  };
}

function seededLocal(seed) {
  let a = seed >>> 0;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randBetween = (a, b) => a + Math.random() * (b - a);

export class NatureAudio {
  constructor() {
    this.ctx = null;
    this.nodes = null;
    this.enabled = true;
    this.volume = 0.65;
    this.mix = computeSoundMix({ settings: { sound: true, volume: 0.65, filter: true, aerator: true, lighting: 'day' } });
    this.lastMixUpdate = 0;
    this.suspendTimer = null;
    this.cooldowns = { feed: 0, bite: 0, add: 0, hatch: 0, water: 0, waterSkim: 0, fishTouch: 0, grass: 0, grassBrush: 0, leaf: 0, thunder: 0, birdVisit: 0, frogJump: 0, owlHoot: 0 };
    this.timers = {
      bubble: randBetween(0.08, 0.25),
      filterDrop: randBetween(0.6, 1.5),
      droplet: randBetween(1.4, 3.8),
      bird: randBetween(1.8, 4.5),
      cricketL: randBetween(0.9, 2.6),
      cricketR: randBetween(1.5, 3.4),
      frog: randBetween(3.5, 8.5),
      fishSwish: randBetween(8, 16),
      raindrop: randBetween(0.08, 0.24),
      thunder: randBetween(14, 28),
      windGustSwish: randBetween(3.5, 7.5)
    };
    this.paused = false;
    this.fishCount = 12;
  }

  isSupported() {
    return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
  }

  isPlaying() {
    return Boolean(this.ctx && this.ctx.state === 'running' && this.enabled && this.volume > 0);
  }

  isWaitingGesture() {
    if (!this.isSupported() || !this.enabled || this.volume <= 0) return false;
    return !this.ctx || this.ctx.state !== 'running';
  }

  getMix() {
    return { ...this.mix };
  }

  ensureContext() {
    if (!this.isSupported()) return false;
    if (this.ctx) return true;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    try {
      this.ctx = new AudioCtx();
    } catch {
      return false;
    }
    this.buildGraph();
    return true;
  }

  createStereoBuffer(type, seconds, seedBase) {
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * seconds);
    const buffer = this.ctx.createBuffer(2, length, sr);
    buffer.copyToChannel(createNoiseSamples(type, length, seededLocal(seedBase)), 0);
    buffer.copyToChannel(createNoiseSamples(type, length, seededLocal(seedBase + 997)), 1);
    return buffer;
  }

  createOutdoorImpulse(seconds = 0.75) {
    const sr = this.ctx.sampleRate;
    const length = Math.floor(sr * seconds);
    const ir = this.ctx.createBuffer(2, length, sr);
    const onset = Math.floor(sr * 0.01);
    for (let ch = 0; ch < 2; ch++) {
      const rng = seededLocal(4049 + ch * 1733);
      const data = ir.getChannelData(ch);
      for (let i = 0; i < length; i++) {
        const env = i < onset ? i / Math.max(1, onset) : Math.pow(1 - i / length, 2.75);
        data[i] = (rng() * 2 - 1) * env;
      }
    }
    return ir;
  }

  createLfo(freq, amount, target) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = amount;
    osc.connect(gain);
    gain.connect(target);
    osc.start();
    return { osc, gain };
  }

  createLoopSource(buffer, offset = 0) {
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.start(0, offset % buffer.duration);
    return src;
  }

  buildGraph() {
    const ctx = this.ctx;

    const masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 3;
    compressor.attack.value = 0.01;
    compressor.release.value = 0.25;

    masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // Ambient bed bus so close thunderclaps can momentarily duck rain/wind.
    const ambientBus = ctx.createGain();
    ambientBus.gain.value = 1;
    ambientBus.connect(masterGain);

    // Interaction SFX bus so users can mute/balance splash, touch, feeding & rustle separately.
    const sfxBus = ctx.createGain();
    sfxBus.gain.value = 1;
    sfxBus.connect(masterGain);

    // Dedicated thunder bus with soft-clipper bypassing the rain-saturated compressor.
    const thunderBus = ctx.createGain();
    thunderBus.gain.value = 0;
    const thunderShaper = ctx.createWaveShaper();
    thunderShaper.curve = createSoftClipCurve(256);
    thunderShaper.oversample = '2x';
    thunderBus.connect(thunderShaper);
    thunderShaper.connect(ctx.destination);

    const reverb = ctx.createConvolver();
    reverb.buffer = this.createOutdoorImpulse(0.75);
    const reverbFilter = ctx.createBiquadFilter();
    reverbFilter.type = 'lowpass';
    reverbFilter.frequency.value = 2800;
    const reverbGain = ctx.createGain();
    reverbGain.gain.value = 0.18;
    reverb.connect(reverbFilter);
    reverbFilter.connect(reverbGain);
    reverbGain.connect(masterGain);

    const pinkBuffer = this.createStereoBuffer('pink', 8, 1201);
    const brownBuffer = this.createStereoBuffer('brown', 8, 3307);

    // Pond water body (deep soft brown noise)
    const waterSrc = this.createLoopSource(brownBuffer, 0.2);
    const waterFilter = ctx.createBiquadFilter();
    waterFilter.type = 'lowpass';
    waterFilter.frequency.value = 210;
    waterFilter.Q.value = 0.7;
    const waterGain = ctx.createGain();
    waterGain.gain.value = 0;
    waterSrc.connect(waterFilter);
    waterFilter.connect(waterGain);
    waterGain.connect(ambientBus);

    // Surface ripple & lapping
    const rippleSrc = this.createLoopSource(pinkBuffer, 1.3);
    const rippleFilter = ctx.createBiquadFilter();
    rippleFilter.type = 'bandpass';
    rippleFilter.frequency.value = 950;
    rippleFilter.Q.value = 0.85;
    const rippleSwell = ctx.createGain();
    rippleSwell.gain.value = 0.85;
    const rippleGain = ctx.createGain();
    rippleGain.gain.value = 0;
    rippleSrc.connect(rippleFilter);
    rippleFilter.connect(rippleSwell);
    rippleSwell.connect(rippleGain);
    rippleGain.connect(ambientBus);
    rippleGain.connect(reverb);
    this.createLfo(0.053, 240, rippleFilter.frequency);
    this.createLfo(0.063, 0.22, rippleSwell.gain);

    // Garden breeze & reeds
    const windSrc = this.createLoopSource(pinkBuffer, 4.1);
    const windBP = ctx.createBiquadFilter();
    windBP.type = 'bandpass';
    windBP.frequency.value = 720;
    windBP.Q.value = 0.75;
    const windLP = ctx.createBiquadFilter();
    windLP.type = 'lowpass';
    windLP.frequency.value = 2600;
    const windSwell = ctx.createGain();
    windSwell.gain.value = 0.82;
    const windGain = ctx.createGain();
    windGain.gain.value = 0;
    windSrc.connect(windBP);
    windBP.connect(windLP);
    windLP.connect(windSwell);
    windSwell.connect(windGain);
    windGain.connect(ambientBus);
    this.createLfo(0.09, 260, windBP.frequency);
    this.createLfo(0.037, 0.28, windSwell.gain);

    // Low-mid gusting wind body (silent in calm clear weather, swells in windy/storm)
    const whooshSrc = this.createLoopSource(brownBuffer, 1.9);
    const whooshBP = ctx.createBiquadFilter();
    whooshBP.type = 'bandpass';
    whooshBP.frequency.value = 310;
    whooshBP.Q.value = 1.3;
    const windWhooshGain = ctx.createGain();
    windWhooshGain.gain.value = 0;
    whooshSrc.connect(whooshBP);
    whooshBP.connect(windWhooshGain);
    windWhooshGain.connect(ambientBus);
    this.createLfo(0.061, 140, whooshBP.frequency);

    // Subtle resonant reed/eave air whistle (only in strong gusts)
    const whistleSrc = this.createLoopSource(pinkBuffer, 4.8);
    const whistleBP = ctx.createBiquadFilter();
    whistleBP.type = 'bandpass';
    whistleBP.frequency.value = 680;
    whistleBP.Q.value = 5.5;
    const windWhistleGain = ctx.createGain();
    windWhistleGain.gain.value = 0;
    whistleSrc.connect(whistleBP);
    whistleBP.connect(windWhistleGain);
    windWhistleGain.connect(ambientBus);
    windWhistleGain.connect(reverb);
    this.createLfo(0.083, 170, whistleBP.frequency);

    // Stronger foliage wind rush (reeds/leaves opening during windy/rainy weather)
    const windFolSrc = this.createLoopSource(pinkBuffer, 6.2);
    const windFolBP = ctx.createBiquadFilter();
    windFolBP.type = 'bandpass';
    windFolBP.frequency.value = 1650;
    windFolBP.Q.value = 1.0;
    const windFolLP = ctx.createBiquadFilter();
    windFolLP.type = 'lowpass';
    windFolLP.frequency.value = 3600;
    const windFoliageGain = ctx.createGain();
    windFoliageGain.gain.value = 0;
    windFolSrc.connect(windFolBP);
    windFolBP.connect(windFolLP);
    windFolLP.connect(windFoliageGain);
    windFoliageGain.connect(ambientBus);
    this.createLfo(0.071, 420, windFolBP.frequency);

    // Rain curtain sheet (broad pink noise shaped by dynamic lowpass)
    const rainBedSrc = this.createLoopSource(pinkBuffer, 3.4);
    const rainHP = ctx.createBiquadFilter();
    rainHP.type = 'highpass';
    rainHP.frequency.value = 320;
    const rainToneFilter = ctx.createBiquadFilter();
    rainToneFilter.type = 'lowpass';
    rainToneFilter.frequency.value = 3200;
    const rainSwell = ctx.createGain();
    rainSwell.gain.value = 0.88;
    const rainBedGain = ctx.createGain();
    rainBedGain.gain.value = 0;
    rainBedSrc.connect(rainHP);
    rainHP.connect(rainToneFilter);
    rainToneFilter.connect(rainSwell);
    rainSwell.connect(rainBedGain);
    rainBedGain.connect(ambientBus);
    rainBedGain.connect(reverb);
    this.createLfo(0.047, 0.16, rainSwell.gain);

    // Rain hitting pond water surface & lily pads
    const rainWaterSrc = this.createLoopSource(pinkBuffer, 5.7);
    const rainWaterBP = ctx.createBiquadFilter();
    rainWaterBP.type = 'bandpass';
    rainWaterBP.frequency.value = 2450;
    rainWaterBP.Q.value = 0.9;
    const rainWaterGain = ctx.createGain();
    rainWaterGain.gain.value = 0;
    rainWaterSrc.connect(rainWaterBP);
    rainWaterBP.connect(rainWaterGain);
    rainWaterGain.connect(ambientBus);
    rainWaterGain.connect(reverb);
    this.createLfo(0.13, 340, rainWaterBP.frequency);

    // Deep pouring heavy rain body (activates during heavy rain / thunderstorm)
    const rainHeavySrc = this.createLoopSource(brownBuffer, 4.2);
    const rainHeavyBP = ctx.createBiquadFilter();
    rainHeavyBP.type = 'bandpass';
    rainHeavyBP.frequency.value = 650;
    rainHeavyBP.Q.value = 0.7;
    const rainHeavyGain = ctx.createGain();
    rainHeavyGain.gain.value = 0;
    rainHeavySrc.connect(rainHeavyBP);
    rainHeavyBP.connect(rainHeavyGain);
    rainHeavyGain.connect(ambientBus);

    // Water filter flow (panned slightly left)
    const filterSrc = this.createLoopSource(pinkBuffer, 2.7);
    const filterBP = ctx.createBiquadFilter();
    filterBP.type = 'bandpass';
    filterBP.frequency.value = 1150;
    filterBP.Q.value = 3.2;
    const filterPan = ctx.createStereoPanner();
    filterPan.pan.value = -0.38;
    const filterGain = ctx.createGain();
    filterGain.gain.value = 0;
    filterSrc.connect(filterBP);
    filterBP.connect(filterPan);
    filterPan.connect(filterGain);
    filterGain.connect(ambientBus);
    this.createLfo(0.21, 200, filterBP.frequency);

    // Aerator diffuser bed (panned slightly right)
    const aeratorSrc = this.createLoopSource(brownBuffer, 5.1);
    const aeratorBP = ctx.createBiquadFilter();
    aeratorBP.type = 'bandpass';
    aeratorBP.frequency.value = 240;
    aeratorBP.Q.value = 1.1;
    const aeratorPan = ctx.createStereoPanner();
    aeratorPan.pan.value = 0.32;
    const aeratorGain = ctx.createGain();
    aeratorGain.gain.value = 0;
    aeratorSrc.connect(aeratorBP);
    aeratorBP.connect(aeratorPan);
    aeratorPan.connect(aeratorGain);
    aeratorGain.connect(ambientBus);

    this.nodes = {
      masterGain,
      ambientBus,
      sfxBus,
      thunderBus,
      reverb,
      waterGain,
      rippleGain,
      windGain,
      windBP,
      windWhooshGain,
      windWhistleGain,
      windFoliageGain,
      rainBedGain,
      rainWaterGain,
      rainHeavyGain,
      rainToneFilter,
      filterGain,
      aeratorGain,
      pinkBuffer,
      brownBuffer
    };
  }

  async unlock() {
    if (!this.isSupported()) return false;
    if (!this.ensureContext()) return false;
    clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
    try {
      if (this.ctx.state !== 'running') {
        await this.ctx.resume();
      }
      this.applyMixTargets(true);
      return this.ctx.state === 'running';
    } catch {
      return false;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.ctx || !this.nodes) return;
    if (!this.enabled) {
      const now = this.ctx.currentTime;
      this.nodes.masterGain.gain.setTargetAtTime(0, now, 0.08);
      this.nodes.thunderBus.gain.setTargetAtTime(0, now, 0.08);
      clearTimeout(this.suspendTimer);
      this.suspendTimer = setTimeout(() => {
        if (!this.enabled && this.ctx && this.ctx.state === 'running') {
          this.ctx.suspend().catch(() => {});
        }
      }, 240);
    } else {
      clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
      this.applyMixTargets(false);
    }
  }

  setVolume(vol) {
    this.volume = Number.isFinite(vol) ? clamp(vol, 0, 1) : 0.65;
    if (this.ctx && this.nodes) {
      const now = this.ctx.currentTime;
      const target = this.enabled ? this.volume : 0;
      const wg = this.mix?.weatherGain ?? 1;
      this.nodes.masterGain.gain.setTargetAtTime(target, now, 0.08);
      this.nodes.thunderBus.gain.setTargetAtTime(target * wg, now, 0.08);
    }
  }

  applyMixTargets(immediate = false) {
    if (!this.ctx || !this.nodes) return;
    const now = this.ctx.currentTime;
    const tau = immediate ? 0.08 : 0.25;
    const m = this.mix;
    const masterTarget = this.enabled ? this.volume : 0;
    const wg = m.weatherGain ?? 1;
    const sg = m.sfxGain ?? 1;
    this.nodes.masterGain.gain.setTargetAtTime(masterTarget, now, tau);
    this.nodes.sfxBus.gain.setTargetAtTime(sg, now, tau);
    this.nodes.thunderBus.gain.setTargetAtTime(masterTarget * wg, now, tau);
    this.nodes.waterGain.gain.setTargetAtTime(m.water, now, tau);
    this.nodes.rippleGain.gain.setTargetAtTime(m.ripple, now, tau);
    this.nodes.windGain.gain.setTargetAtTime(m.wind, now, tau);
    this.nodes.windBP.frequency.setTargetAtTime(500 + (m.windTone || 0) * 550, now, 0.45);
    this.nodes.windWhooshGain.gain.setTargetAtTime(m.windWhoosh || 0, now, tau);
    this.nodes.windWhistleGain.gain.setTargetAtTime(m.windWhistle || 0, now, 0.35);
    this.nodes.windFoliageGain.gain.setTargetAtTime(m.windFoliage || 0, now, tau);
    this.nodes.rainBedGain.gain.setTargetAtTime(m.rainBed || 0, now, tau);
    this.nodes.rainWaterGain.gain.setTargetAtTime(m.rainWater || 0, now, tau);
    this.nodes.rainHeavyGain.gain.setTargetAtTime(m.rainHeavy || 0, now, tau);
    this.nodes.rainToneFilter.frequency.setTargetAtTime(2800 + (m.rainIntensity || 0) * 2200, now, 0.45);
    this.nodes.filterGain.gain.setTargetAtTime(m.filter, now, tau);
    this.nodes.aeratorGain.gain.setTargetAtTime(m.aerator, now, tau);
  }

  update(state, cameraDist = 10, cameraMode = 'orbit', dt = 0, windGust = 0.4, weather = null) {
    if (state?.settings) {
      if (typeof state.settings.sound === 'boolean') this.enabled = state.settings.sound;
      if (Number.isFinite(state.settings.volume)) this.volume = clamp(state.settings.volume, 0, 1);
      this.paused = !!state.settings.paused;
    }
    this.fishCount = Array.isArray(state?.fish) ? state.fish.length : 0;
    this.mix = computeSoundMix(state, cameraDist, cameraMode, new Date().getHours(), windGust, weather);

    if (!this.ctx || !this.nodes) return;
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (dt === 0 || nowMs - this.lastMixUpdate > 150) {
      this.lastMixUpdate = nowMs;
      this.applyMixTargets(false);
    }

    if (dt > 0 && this.isPlaying()) {
      this.tick(Math.min(dt, 0.15));
    }
  }

  tick(dt) {
    const m = this.mix;

    if (m.aerator > 0.01) {
      this.timers.bubble -= dt;
      if (this.timers.bubble <= 0) {
        this.spawnBubble(m.aerator * 3.2);
        this.timers.bubble = randBetween(0.09, 0.28);
      }
    }

    if (m.filter > 0.01 && !this.paused) {
      this.timers.filterDrop -= dt;
      if (this.timers.filterDrop <= 0) {
        this.spawnFilterTrickle();
        this.timers.filterDrop = randBetween(0.75, 1.9);
      }
    }

    if (!this.paused && m.water > 0.001) {
      this.timers.droplet -= dt;
      if (this.timers.droplet <= 0) {
        this.spawnDroplet(m.water);
        this.timers.droplet = randBetween(1.6, 5.2);
      }
    }

    if (m.birds > 0.05) {
      this.timers.bird -= dt;
      if (this.timers.bird <= 0) {
        this.spawnBird(m.birds);
        this.timers.bird = m.phase === 'twilight' ? randBetween(2.5, 7.5) : randBetween(3.5, 10.5);
      }
    }

    if (m.crickets > 0.05) {
      this.timers.cricketL -= dt;
      if (this.timers.cricketL <= 0) {
        this.spawnCricket(-0.65, m.crickets);
        this.timers.cricketL = randBetween(1.6, 4.0);
      }
      this.timers.cricketR -= dt;
      if (this.timers.cricketR <= 0) {
        this.spawnCricket(0.62, m.crickets * 0.9);
        this.timers.cricketR = randBetween(1.9, 4.4);
      }
    }

    if (m.frogs > 0.05) {
      this.timers.frog -= dt;
      if (this.timers.frog <= 0) {
        const pan = randBetween(-0.72, 0.72);
        this.spawnFrog(pan, m.frogs);
        if (Math.random() < 0.42) {
          const replyDelay = randBetween(0.9, 1.7);
          const replyPan = -pan * randBetween(0.65, 1.0);
          setTimeout(() => {
            if (this.isPlaying() && this.mix.frogs > 0.05) {
              this.spawnFrog(clamp(replyPan, -0.85, 0.85), this.mix.frogs * 0.72);
            }
          }, replyDelay * 1000);
        }
        this.timers.frog = randBetween(5.5, 15);
      }
    }

    if (!this.paused && this.fishCount > 0 && (m.sfxGain ?? 1) > 0.01 && m.water > 0.001) {
      this.timers.fishSwish -= dt;
      if (this.timers.fishSwish <= 0) {
        this.spawnSplashNoise(randBetween(-0.65, 0.65), 0.045, 0.28, 720);
        this.timers.fishSwish = randBetween(9, 22);
      }
    }

    if ((m.rainIntensity || 0) > 0.04 && (m.weatherGain ?? 1) > 0.01 && !this.paused) {
      this.timers.raindrop -= dt;
      if (this.timers.raindrop <= 0) {
        this.spawnRaindropDetail(m.rainIntensity * (m.weatherGain ?? 1));
        const minGap = 0.08 + (1 - m.rainIntensity) * 0.16;
        const maxGap = 0.22 + (1 - m.rainIntensity) * 0.4;
        this.timers.raindrop = randBetween(minGap, maxGap);
      }
    }

    if ((m.windTone || 0) > 0.55 && (m.weatherGain ?? 1) > 0.01 && !this.paused) {
      this.timers.windGustSwish -= dt;
      if (this.timers.windGustSwish <= 0) {
        this.spawnWindGustSwish(m.windTone * (m.weatherGain ?? 1));
        this.timers.windGustSwish = randBetween(3.2, 7.2);
      }
    }
  }

  spawnWindGustSwish(intensity = 0.8) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = randBetween(1.4, 2.5);
    const src = ctx.createBufferSource();
    src.buffer = this.nodes.pinkBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(680, now);
    bp.frequency.exponentialRampToValueAtTime(2200, now + dur * 0.42);
    bp.frequency.exponentialRampToValueAtTime(760, now + dur);
    bp.Q.value = 1.2;
    const gain = ctx.createGain();
    const peak = Math.min(0.085, 0.045 + intensity * 0.035);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + dur * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    src.connect(bp);
    bp.connect(gain);
    this.connectOutput(gain, randBetween(-0.6, 0.6), 0.32);
    src.start(now, randBetween(0, 4));
    src.stop(now + dur + 0.03);
  }

  spawnRaindropDetail(intensity) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const pan = randBetween(-0.85, 0.85);
    if (Math.random() < 0.62) {
      const dur = randBetween(0.025, 0.05);
      const f0 = randBetween(620, 920);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, now);
      osc.frequency.exponentialRampToValueAtTime(f0 * randBetween(1.6, 2.1), now + dur);

      const gain = ctx.createGain();
      const peak = Math.min(0.032, (0.01 + intensity * 0.022) * randBetween(0.6, 1.1));
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(peak, now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      this.connectOutput(gain, pan, 0.38);
      osc.start(now);
      osc.stop(now + dur + 0.01);
    } else {
      const dur = 0.024;
      const src = ctx.createBufferSource();
      src.buffer = this.nodes.pinkBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = randBetween(1600, 2400);
      bp.Q.value = 1.6;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.018 * (0.5 + intensity * 0.5), now + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(bp);
      bp.connect(gain);
      this.connectOutput(gain, pan, 0.25);
      src.start(now, randBetween(0, 4));
      src.stop(now + dur + 0.01);
    }
  }

  connectThunder(node, panValue = 0, sendReverb = 0.55) {
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = clamp(panValue, -1, 1);
    node.connect(pan);
    pan.connect(this.nodes.thunderBus);
    if (sendReverb > 0) {
      const rv = this.ctx.createGain();
      rv.gain.value = sendReverb;
      pan.connect(rv);
      rv.connect(this.nodes.reverb);
    }
    return pan;
  }

  spawnThunderRumble(intensity = 1.0, pan = null, startOffset = 0.08) {
    const ctx = this.ctx;
    const now = ctx.currentTime + Math.max(0.02, startOffset);
    const level = clamp(intensity, 0.5, 1.35);
    const pVal = pan == null ? randBetween(-0.45, 0.45) : clamp(pan, -0.75, 0.75);

    // Briefly duck ambient rain/wind so the close thunderclap bursts realistically over the storm.
    const amb = this.nodes.ambientBus.gain;
    amb.cancelScheduledValues(now);
    amb.setValueAtTime(1, now);
    amb.linearRampToValueAtTime(0.58, now + 0.06);
    amb.linearRampToValueAtTime(1, now + 1.45);

    // Layer 1: Close electric whip-crack (3 jagged staggered snaps).
    for (const [offset, gainMul, dur] of [[0, 1.25, 0.42], [0.065, 0.95, 0.36], [0.16, 0.72, 0.48]]) {
      const t = now + offset;
      const crack = ctx.createBufferSource();
      crack.buffer = this.nodes.pinkBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 180;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(5200, t);
      lp.frequency.exponentialRampToValueAtTime(520, t + dur);
      const cGain = ctx.createGain();
      cGain.gain.setValueAtTime(0.0001, t);
      cGain.gain.linearRampToValueAtTime(gainMul * level, t + 0.01);
      cGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      crack.connect(hp);
      hp.connect(lp);
      lp.connect(cGain);
      this.connectThunder(cGain, pVal, 0.55);
      crack.start(t, randBetween(0, 4));
      crack.stop(t + dur + 0.05);
    }

    // Layer 2: Close shockwave impact boom (tangible chest/speaker punch).
    const boom = ctx.createOscillator();
    boom.type = 'triangle';
    boom.frequency.setValueAtTime(125, now);
    boom.frequency.exponentialRampToValueAtTime(42, now + 0.45);
    const boomGain = ctx.createGain();
    boomGain.gain.setValueAtTime(0.0001, now);
    boomGain.gain.linearRampToValueAtTime(0.52 * level, now + 0.01);
    boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
    boom.connect(boomGain);
    this.connectThunder(boomGain, pVal, 0.35);
    boom.start(now);
    boom.stop(now + 0.5);

    // Layer 3: Loud mid-bass thunder roar (full body on laptop speakers & headphones).
    const midDur = randBetween(3.8, 5.4);
    const midPeak = 1.05 * level;
    const mid = ctx.createBufferSource();
    mid.buffer = this.nodes.pinkBuffer;
    const midLP = ctx.createBiquadFilter();
    midLP.type = 'lowpass';
    midLP.Q.value = 1.3;
    midLP.frequency.setValueAtTime(620, now);
    midLP.frequency.exponentialRampToValueAtTime(130, now + midDur);
    const midGain = ctx.createGain();
    midGain.gain.setValueAtTime(0.0001, now);
    midGain.gain.linearRampToValueAtTime(midPeak, now + 0.05);
    midGain.gain.linearRampToValueAtTime(midPeak * 0.48, now + 0.55);
    midGain.gain.linearRampToValueAtTime(midPeak * 0.92, now + 1.05);
    midGain.gain.linearRampToValueAtTime(midPeak * 0.58, now + 1.95);
    midGain.gain.exponentialRampToValueAtTime(0.0001, now + midDur);
    mid.connect(midLP);
    midLP.connect(midGain);
    this.connectThunder(midGain, pVal, 0.55);
    mid.start(now, randBetween(0, 4));
    mid.stop(now + midDur + 0.05);

    // Layer 4: Deep sub-bass rolling tail.
    const subDur = randBetween(4.2, 6.0);
    const subPeak = 0.85 * level;
    const sub = ctx.createBufferSource();
    sub.buffer = this.nodes.brownBuffer;
    const subLP = ctx.createBiquadFilter();
    subLP.type = 'lowpass';
    subLP.frequency.setValueAtTime(160, now);
    subLP.frequency.exponentialRampToValueAtTime(42, now + subDur);
    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.0001, now);
    subGain.gain.linearRampToValueAtTime(subPeak, now + 0.18);
    subGain.gain.linearRampToValueAtTime(subPeak * 0.52, now + 1.0);
    subGain.gain.linearRampToValueAtTime(subPeak * 0.88, now + 1.75);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + subDur);
    sub.connect(subLP);
    subLP.connect(subGain);
    this.connectThunder(subGain, pVal, 0.48);
    sub.start(now, randBetween(0, 3));
    sub.stop(now + subDur + 0.05);
  }

  playThunder(pan = 0, intensity = 0.95, delaySec = 0.2) {
    if ((this.mix?.weatherGain ?? 1) <= 0.01) return;
    if (!this.canTrigger('thunder', 1200)) return;
    this.spawnThunderRumble(intensity, pan, delaySec);
  }

  playOwlHoot(pan = 0) {
    const wg = this.mix?.wildlifeGain ?? 1;
    if (wg <= 0.01 || !this.canTrigger('owlHoot', 4500)) return;
    const ctx = this.ctx;
    const base = ctx.currentTime + 0.04;
    const notes = [[0, 0.34, 392, 366, 0.055], [0.56, 0.22, 396, 382, 0.045], [0.88, 0.48, 388, 342, 0.06]];
    for (const [off, dur, f0, f1, peak] of notes) {
      const t = base + off;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur);
      const tri = ctx.createOscillator();
      tri.type = 'triangle';
      tri.frequency.setValueAtTime(f0 * 0.5, t);
      tri.frequency.exponentialRampToValueAtTime(f1 * 0.5, t + dur);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 620;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(peak * wg, t + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(lp);
      tri.connect(lp);
      lp.connect(gain);
      this.connectOutput(gain, pan, 0.62);
      osc.start(t);
      tri.start(t);
      osc.stop(t + dur + 0.03);
      tri.stop(t + dur + 0.03);
    }
  }

  playBirdVisit(pan = 0) {
    const wg = this.mix?.wildlifeGain ?? 1;
    if (wg <= 0.01 || !this.canTrigger('birdVisit', 2500)) return;
    if (Math.random() < 0.6) this.spawnWarbler(pan, 0.95 * wg);
    else this.spawnSparrow(pan, 0.95 * wg);
  }

  playFrogJump(pan = 0) {
    const wg = this.mix?.wildlifeGain ?? 1;
    if (wg <= 0.01 || !this.canTrigger('frogJump', 450)) return;
    this.spawnFrog(pan, 0.65 * wg);
    this.spawnSplashNoise(pan, 0.065, 0.24, 920);
  }

  connectOutput(node, panValue = 0, sendReverb = 0.22, targetBus = null) {
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = clamp(panValue, -1, 1);
    node.connect(pan);
    pan.connect(targetBus || this.nodes.masterGain);
    if (sendReverb > 0) {
      const rv = this.ctx.createGain();
      rv.gain.value = sendReverb;
      pan.connect(rv);
      rv.connect(this.nodes.reverb);
    }
    return pan;
  }

  connectSfx(node, panValue = 0, sendReverb = 0.22) {
    return this.connectOutput(node, panValue, sendReverb, this.nodes.sfxBus || this.nodes.masterGain);
  }

  spawnBubble(level) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = randBetween(0.03, 0.055);
    const f0 = randBetween(250, 380);
    const f1 = f0 * randBetween(1.65, 2.2);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);

    const gain = ctx.createGain();
    const peak = Math.min(0.038, level * randBetween(0.09, 0.16));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    this.connectOutput(gain, 0.32 + randBetween(-0.14, 0.14), 0.15);
    osc.start(now);
    osc.stop(now + dur + 0.01);
  }

  spawnFilterTrickle() {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = randBetween(0.035, 0.068);
    const f0 = randBetween(560, 780);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f0 * randBetween(1.45, 1.9), now + dur);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(randBetween(0.018, 0.032), now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    this.connectOutput(gain, -0.38 + randBetween(-0.12, 0.12), 0.25);
    osc.start(now);
    osc.stop(now + dur + 0.012);
  }

  spawnDroplet(level) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = randBetween(0.045, 0.085);
    const f0 = randBetween(470, 620);
    const f1 = f0 * randBetween(1.85, 2.35);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);

    const gain = ctx.createGain();
    const peak = Math.min(0.055, Math.max(0.018, level * randBetween(0.11, 0.2)));
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.007);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    this.connectOutput(gain, randBetween(-0.7, 0.7), 0.42);
    osc.start(now);
    osc.stop(now + dur + 0.015);
  }

  spawnBird(level) {
    const pan = randBetween(-0.78, 0.78);
    const r = Math.random();
    if (r < 0.42) {
      this.spawnWarbler(pan, level);
    } else if (r < 0.72) {
      this.spawnDoveCoo(pan, level);
    } else {
      this.spawnSparrow(pan, level);
    }
  }

  spawnWarbler(pan, level) {
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.02;
    const notes = 2 + Math.floor(Math.random() * 3);
    const baseGain = Math.min(0.048, level * randBetween(0.026, 0.042));
    for (let i = 0; i < notes; i++) {
      const dur = randBetween(0.09, 0.17);
      const f0 = randBetween(2400, 3450);
      const f1 = f0 * randBetween(0.84, 1.24);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.65);
      osc.frequency.exponentialRampToValueAtTime(f0 * randBetween(0.92, 1.12), t + dur);

      const vib = ctx.createOscillator();
      const vibG = ctx.createGain();
      vib.frequency.value = randBetween(16, 26);
      vibG.gain.value = randBetween(28, 52);
      vib.connect(vibG);
      vibG.connect(osc.frequency);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(baseGain * randBetween(0.75, 1.1), t + dur * 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      this.connectOutput(gain, pan, 0.55);
      osc.start(t);
      vib.start(t);
      osc.stop(t + dur + 0.02);
      vib.stop(t + dur + 0.02);

      t += dur + randBetween(0.055, 0.16);
    }
  }

  spawnDoveCoo(pan, level) {
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.02;
    const pulses = [0.22, 0.18, 0.34];
    const baseFreq = randBetween(470, 560);
    const amp = Math.min(0.052, level * 0.036);

    for (let i = 0; i < pulses.length; i++) {
      const dur = pulses[i];
      const f = baseFreq * (i === 1 ? 1.07 : i === 2 ? 0.96 : 1);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f * 0.96, t);
      osc.frequency.exponentialRampToValueAtTime(f, t + dur * 0.35);
      osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + dur * 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      const breath = ctx.createBufferSource();
      breath.buffer = this.nodes.pinkBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = f * 1.1;
      bp.Q.value = 3.5;
      const bGain = ctx.createGain();
      bGain.gain.setValueAtTime(0.0001, t);
      bGain.gain.linearRampToValueAtTime(amp * 0.26, t + dur * 0.25);
      bGain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      breath.connect(bp);
      bp.connect(bGain);
      this.connectOutput(gain, pan, 0.65);
      this.connectOutput(bGain, pan, 0.65);

      osc.start(t);
      osc.stop(t + dur + 0.02);
      breath.start(t, randBetween(0, 4));
      breath.stop(t + dur + 0.02);

      t += dur + (i === 0 ? 0.09 : 0.12);
    }
  }

  spawnSparrow(pan, level) {
    const ctx = this.ctx;
    let t = ctx.currentTime + 0.02;
    const count = Math.random() < 0.55 ? 2 : 1;
    const amp = Math.min(0.036, level * randBetween(0.02, 0.032));
    for (let i = 0; i < count; i++) {
      const dur = randBetween(0.06, 0.1);
      const f0 = randBetween(3300, 4200);
      const f1 = f0 * randBetween(1.12, 1.32);

      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.55);
      osc.frequency.exponentialRampToValueAtTime(f0 * 0.96, t + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + dur * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      this.connectOutput(gain, pan, 0.48);
      osc.start(t);
      osc.stop(t + dur + 0.015);
      t += dur + randBetween(0.07, 0.13);
    }
  }

  spawnCricket(pan, level) {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.01;
    const pulses = 3 + Math.floor(Math.random() * 3);
    const pulseDur = 0.042;
    const gap = 0.032;
    const baseFreq = randBetween(4140, 4230);
    const amp = Math.min(0.022, level * randBetween(0.011, 0.019));

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200;
    this.connectOutput(lp, pan, 0.35);

    for (let i = 0; i < pulses; i++) {
      const t = now + i * (pulseDur + gap);
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.value = baseFreq;
      osc2.frequency.value = baseFreq + randBetween(38, 52);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(amp, t + 0.007);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + pulseDur);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(lp);
      osc1.start(t);
      osc2.start(t);
      osc1.stop(t + pulseDur + 0.01);
      osc2.stop(t + pulseDur + 0.01);
    }
  }

  spawnFrog(pan, level) {
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.02;
    const dur = randBetween(0.24, 0.36);
    const amp = Math.min(0.072, level * randBetween(0.042, 0.068));

    const osc = ctx.createOscillator();
    osc.type = Math.random() < 0.5 ? 'triangle' : 'sawtooth';
    osc.frequency.setValueAtTime(randBetween(128, 148), now);
    osc.frequency.exponentialRampToValueAtTime(randBetween(180, 212), now + dur * 0.45);
    osc.frequency.exponentialRampToValueAtTime(randBetween(136, 158), now + dur);

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = randBetween(650, 850);
    bp.Q.value = 3.2;

    const throatMod = ctx.createOscillator();
    throatMod.type = 'sine';
    throatMod.frequency.value = randBetween(26, 34);
    const modGain = ctx.createGain();
    modGain.gain.value = amp * 0.42;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(amp, now + 0.045);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    throatMod.connect(modGain);
    modGain.connect(env.gain);

    osc.connect(bp);
    bp.connect(env);
    this.connectOutput(env, pan, 0.5);

    osc.start(now);
    throatMod.start(now);
    osc.stop(now + dur + 0.02);
    throatMod.stop(now + dur + 0.02);
  }

  spawnSplashNoise(pan, peak, dur, centerFreq = 900) {
    if (!this.isPlaying() || (this.mix?.sfxGain ?? 1) <= 0.01) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.nodes.pinkBuffer;

    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(centerFreq * 1.25, now);
    bp.frequency.exponentialRampToValueAtTime(centerFreq * 0.55, now + dur);
    bp.Q.value = 1.2;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    this.connectSfx(gain, pan, 0.35);
    src.start(now, randBetween(0, 4));
    src.stop(now + dur + 0.02);
  }

  canTrigger(key, cooldownMs) {
    if (!this.isPlaying()) return false;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - this.cooldowns[key] < cooldownMs) return false;
    this.cooldowns[key] = now;
    return true;
  }

  playFeed(pan = 0) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('feed', 850)) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    const drops = 5 + Math.floor(Math.random() * 3);
    for (let i = 0; i < drops; i++) {
      const t = base + (i / drops) * 0.32 + randBetween(0, 0.03);
      const dur = randBetween(0.028, 0.052);
      const f0 = randBetween(680, 1080);
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.85, t + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(randBetween(0.024, 0.044), t + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      this.connectSfx(gain, pan + randBetween(-0.18, 0.18), 0.32);
      osc.start(t);
      osc.stop(t + dur + 0.01);
    }
    this.spawnSplashNoise(pan, 0.075, 0.34, 880);
  }

  playBite(pan = 0) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('bite', 220)) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = 0.11;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(380, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.042);
    osc.frequency.exponentialRampToValueAtTime(520, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.058, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    this.connectSfx(gain, pan, 0.3);
    osc.start(now);
    osc.stop(now + dur + 0.015);
    this.spawnSplashNoise(pan, 0.042, 0.16, 1050);
  }

  playAddFish(count = 1) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('add', 400)) return;
    const entries = Math.min(3, Math.max(1, count));
    for (let i = 0; i < entries; i++) {
      const delay = i * 160;
      setTimeout(() => {
        if (!this.isPlaying() || (this.mix?.sfxGain ?? 1) <= 0.01) return;
        const p = randBetween(-0.45, 0.45);
        this.spawnSplashNoise(p, 0.09, 0.38, 680);
        this.spawnDroplet(0.28);
      }, delay);
    }
  }

  playHatch() {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('hatch', 2500)) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    for (let i = 0; i < 6; i++) {
      const t = base + i * 0.085 + randBetween(0, 0.025);
      const dur = randBetween(0.04, 0.07);
      const f0 = 360 + i * 95;
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t);
      osc.frequency.exponentialRampToValueAtTime(f0 * 1.9, t + dur);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.032, t + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

      osc.connect(gain);
      this.connectSfx(gain, randBetween(-0.35, 0.35), 0.48);
      osc.start(t);
      osc.stop(t + dur + 0.015);
    }
  }

  playWaterTouch(pan = 0, intensity = 1) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01) return;
    const level = clamp(Number.isFinite(intensity) ? intensity : 1, 0.2, 1.2);
    const key = level < 0.65 ? 'waterSkim' : 'water';
    const cooldown = key === 'waterSkim' ? 260 : 140;
    if (!this.canTrigger(key, cooldown)) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = randBetween(0.06, 0.11);
    const f0 = randBetween(390, 470);
    const f1 = f0 * randBetween(1.85, 2.2);

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(f1, now + dur);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.048 * level, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(gain);
    this.connectSfx(gain, pan, 0.4);
    osc.start(now);
    osc.stop(now + dur + 0.015);

    this.spawnSplashNoise(pan, 0.055 * level, 0.22 + level * 0.12, 860);
  }

  playFishTouch(pan = 0) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('fishTouch', 260)) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const dur = 0.24;

    const src = ctx.createBufferSource();
    src.buffer = this.nodes.pinkBuffer;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(180, now);
    bp.frequency.exponentialRampToValueAtTime(460, now + dur * 0.65);
    bp.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.075, now + 0.03);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(bp);
    bp.connect(gain);
    this.connectSfx(gain, pan, 0.35);
    src.start(now, randBetween(0, 4));
    src.stop(now + dur + 0.02);

    this.spawnSplashNoise(pan, 0.068, 0.28, 1080);
    this.spawnDroplet(0.24);
  }

  playGrassRustle(pan = 0, intensity = 1) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01) return;
    const level = clamp(Number.isFinite(intensity) ? intensity : 1, 0.2, 1.2);
    const key = level < 0.65 ? 'grassBrush' : 'grass';
    const cooldown = key === 'grassBrush' ? 320 : 180;
    if (!this.canTrigger(key, cooldown)) return;
    const ctx = this.ctx;
    const base = ctx.currentTime;
    const pulses = level < 0.65 ? 1 : 2;

    for (let i = 0; i < pulses; i++) {
      const t = base + i * 0.085;
      const dur = randBetween(0.14, 0.22);
      for (const [freq, q, peak] of [[1750, 1.4, 0.036], [3900, 1.8, 0.022]]) {
        const src = ctx.createBufferSource();
        src.buffer = this.nodes.pinkBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(freq * randBetween(0.92, 1.08), t);
        bp.Q.value = q;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.linearRampToValueAtTime(peak * level * (i === 1 ? 0.72 : 1), t + 0.028);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);

        src.connect(bp);
        bp.connect(gain);
        this.connectSfx(gain, pan + randBetween(-0.1, 0.1), 0.2);
        src.start(t, randBetween(0, 4));
        src.stop(t + dur + 0.02);
      }
    }
  }

  playLeafTap(pan = 0, intensity = 1) {
    if ((this.mix?.sfxGain ?? 1) <= 0.01 || !this.canTrigger('leaf', 200)) return;
    const level = clamp(Number.isFinite(intensity) ? intensity : 1, 0.2, 1.2);
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const thump = ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(190, now);
    thump.frequency.exponentialRampToValueAtTime(110, now + 0.09);
    const tGain = ctx.createGain();
    tGain.gain.setValueAtTime(0.0001, now);
    tGain.gain.linearRampToValueAtTime(0.052 * level, now + 0.008);
    tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    thump.connect(tGain);
    this.connectSfx(tGain, pan, 0.25);
    thump.start(now);
    thump.stop(now + 0.12);

    const drop = ctx.createOscillator();
    drop.type = 'sine';
    drop.frequency.setValueAtTime(650, now + 0.03);
    drop.frequency.exponentialRampToValueAtTime(1200, now + 0.085);
    const dGain = ctx.createGain();
    dGain.gain.setValueAtTime(0.0001, now + 0.03);
    dGain.gain.linearRampToValueAtTime(0.026 * level, now + 0.036);
    dGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
    drop.connect(dGain);
    this.connectSfx(dGain, pan, 0.35);
    drop.start(now + 0.03);
    drop.stop(now + 0.1);
  }
}
