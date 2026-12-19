const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

export const WEATHER_MODES = ['auto', 'clear', 'windy', 'drizzle', 'rain', 'heavy', 'storm'];
export const ASPECT_RATIOS = ['free', '16:9', '9:16', '1:1', '4:3'];

export function computeAspectSize(stageW, stageH, aspect = 'free') {
  const sw = Math.max(1, Number.isFinite(stageW) ? stageW : 1);
  const sh = Math.max(1, Number.isFinite(stageH) ? stageH : 1);
  if (aspect === 'free' || !aspect || !aspect.includes(':')) {
    return { width: Math.round(sw), height: Math.round(sh), constrained: false };
  }
  const [rw, rh] = aspect.split(':').map(Number);
  if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 0 || rh <= 0) {
    return { width: Math.round(sw), height: Math.round(sh), constrained: false };
  }
  const target = rw / rh;
  let width = sw;
  let height = width / target;
  if (height > sh) {
    height = sh;
    width = height * target;
  }
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    constrained: true
  };
}

export const WEATHER_PROFILES = {
  clear: { id: 'clear', label: 'Cerah', rain: 0, windScale: 0.45, gustBoost: 0, windTone: 0, clouds: 0, sunGlow: 1, fogBoost: 0, birds: 1, crickets: 1, frogs: 0.8, thunder: 0, lightning: 0 },
  windy: { id: 'windy', label: 'Berangin', rain: 0, windScale: 1.95, gustBoost: 0.65, windTone: 1, clouds: 0.25, sunGlow: 0.65, fogBoost: 0.003, birds: 0.6, crickets: 0.65, frogs: 0.7, thunder: 0, lightning: 0 },
  drizzle: { id: 'drizzle', label: 'Gerimis', rain: 0.28, windScale: 0.82, gustBoost: 0.12, windTone: 0.18, clouds: 0.56, sunGlow: 0.15, fogBoost: 0.009, birds: 0.3, crickets: 0.3, frogs: 1.15, thunder: 0, lightning: 0 },
  rain: { id: 'rain', label: 'Hujan', rain: 0.62, windScale: 1.18, gustBoost: 0.28, windTone: 0.45, clouds: 0.78, sunGlow: 0, fogBoost: 0.016, birds: 0.05, crickets: 0.05, frogs: 1.35, thunder: 0, lightning: 0 },
  heavy: { id: 'heavy', label: 'Hujan lebat', rain: 0.92, windScale: 1.55, gustBoost: 0.48, windTone: 0.75, clouds: 0.92, sunGlow: 0, fogBoost: 0.024, birds: 0, crickets: 0, frogs: 1.45, thunder: 0, lightning: 0 },
  storm: { id: 'storm', label: 'Badai petir', rain: 1, windScale: 1.85, gustBoost: 0.68, windTone: 0.95, clouds: 1, sunGlow: 0, fogBoost: 0.03, birds: 0, crickets: 0, frogs: 1.3, thunder: 1, lightning: 1 }
};

const AUTO_SEGMENTS = [
  { id: 'clear', start: 0, end: 75 },
  { id: 'windy', start: 75, end: 125 },
  { id: 'drizzle', start: 125, end: 165 },
  { id: 'rain', start: 165, end: 210 },
  { id: 'heavy', start: 210, end: 250 },
  { id: 'storm', start: 250, end: 300 }
];
const WEATHER_CYCLE_SECONDS = 300;
const WEATHER_KEYS = ['rain', 'windScale', 'gustBoost', 'windTone', 'clouds', 'sunGlow', 'fogBoost', 'birds', 'crickets', 'frogs', 'thunder', 'lightning'];

export function resolveWeatherState(mode = 'auto', visualTime = 0) {
  if (mode !== 'auto' && WEATHER_PROFILES[mode]) {
    return { ...WEATHER_PROFILES[mode], isAuto: false };
  }
  const tRaw = Number.isFinite(visualTime) ? visualTime : 0;
  const t = ((tRaw % WEATHER_CYCLE_SECONDS) + WEATHER_CYCLE_SECONDS) % WEATHER_CYCLE_SECONDS;

  let idx = 0;
  for (let i = 0; i < AUTO_SEGMENTS.length; i++) {
    if (t >= AUTO_SEGMENTS[i].start && t < AUTO_SEGMENTS[i].end) {
      idx = i;
      break;
    }
  }
  const seg = AUTO_SEGMENTS[idx];
  const nextSeg = AUTO_SEGMENTS[(idx + 1) % AUTO_SEGMENTS.length];
  const cur = WEATHER_PROFILES[seg.id];
  const nxt = WEATHER_PROFILES[nextSeg.id];

  const fadeDur = 8;
  const remaining = seg.end - t;
  const blend = remaining < fadeDur ? 0.5 - 0.5 * Math.cos(((fadeDur - remaining) / fadeDur) * Math.PI) : 0;

  const out = {
    id: blend > 0.5 ? nxt.id : cur.id,
    label: blend > 0.5 ? nxt.label : cur.label,
    isAuto: true
  };
  for (const k of WEATHER_KEYS) {
    out[k] = cur[k] + (nxt[k] - cur[k]) * blend;
  }
  return out;
}

export function computeRainParams(rainIntensity = 0, windStrength = 0.5) {
  const r = clamp(Number.isFinite(rainIntensity) ? rainIntensity : 0, 0, 1);
  const w = clamp(Number.isFinite(windStrength) ? windStrength : 0.5, 0.1, 2.0);
  if (r <= 0.01) {
    return { count: 0, speed: 0, length: 0, opacity: 0, slant: 0, rippleProb: 0, splashProb: 0 };
  }
  return {
    count: Math.round(1200 * Math.pow(r, 0.9)),
    speed: 4.8 + r * 10.7,
    length: 0.14 + r * 0.64,
    opacity: clamp(0.18 + r * 0.46, 0.18, 0.64),
    slant: w * (0.14 + r * 0.16),
    rippleProb: clamp(0.08 + r * 0.34, 0, 0.45),
    splashProb: clamp(r > 0.25 ? (r - 0.2) * 0.16 : 0, 0, 0.16)
  };
}

export function computeLightningOrigin(camPos, targetPos, rng = Math.random) {
  const cx = Number.isFinite(camPos?.x) ? camPos.x : 1.6;
  const cz = Number.isFinite(camPos?.z) ? camPos.z : 6.5;
  const tx = Number.isFinite(targetPos?.x) ? targetPos.x : 0;
  const tz = Number.isFinite(targetPos?.z) ? targetPos.z : 0;
  const dx = tx - cx;
  const dz = tz - cz;
  const hDist = Math.hypot(dx, dz);

  if (hDist < 0.8) {
    const a = rng() * Math.PI * 2;
    const r = 1.2 + rng() * 3.0;
    return {
      x: tx + Math.cos(a) * r,
      z: tz + Math.sin(a) * r,
      topY: 5.5,
      botY: 0.25,
      isTopDown: true
    };
  }

  const baseAngle = Math.atan2(dz, dx);
  const spread = (rng() - 0.5) * 0.76;
  const angle = baseAngle + spread;
  const forwardDist = 8.5 + rng() * 5.0;
  return {
    x: tx + Math.cos(angle) * forwardDist,
    z: tz + Math.sin(angle) * forwardDist,
    topY: 8.8 + rng() * 1.7,
    botY: 0.2,
    isTopDown: false
  };
}

export function computeWildlifeAvailability(weather = null, isNight = false) {
  const rain = weather && Number.isFinite(weather.rain) ? clamp(weather.rain, 0, 1) : 0;
  const windScale = weather && Number.isFinite(weather.windScale) ? clamp(weather.windScale, 0.3, 2.2) : 0.5;
  const butterflies = !isNight && rain < 0.08 ? clamp(1 - Math.max(0, windScale - 0.9) * 0.45, 0.22, 1) : 0;
  const dragonflies = !isNight && rain < 0.25 ? clamp(1 - rain * 3.0, 0.2, 1) : 0;
  const birds = !isNight && rain < 0.4 ? clamp(1 - rain * 2.1, 0.15, 1) : 0;
  const frogs = isNight ? 1 : clamp(0.18 + rain * 0.95, 0.18, 1);
  const owl = isNight ? (rain > 0.8 ? 0 : rain > 0.35 ? 0.5 : 1.0) : 0;
  const fireflies = isNight ? (rain > 0.8 ? 0 : rain > 0.35 ? 0.5 : 1.0) : 0;
  return { butterflies, dragonflies, birds, frogs, owl, fireflies };
}

export function computeWindState(time = 0, weather = null) {
  const t = Number.isFinite(time) ? time : 0;
  const windScale = weather && Number.isFinite(weather.windScale) ? clamp(weather.windScale, 0.3, 2.2) : 1;
  const gustBoost = weather && Number.isFinite(weather.gustBoost) ? clamp(weather.gustBoost, 0, 1) : 0;
  const swell =
    0.5 +
    0.22 * Math.sin(t * 0.19) +
    0.16 * Math.sin(t * 0.43 + 1.1) +
    0.09 * Math.sin(t * 0.11 + 2.4) +
    0.08 * Math.sin(t * 0.71 + 0.6);
  const baseGust = clamp((swell - 0.18) / 0.78, 0, 1);
  const gust = clamp(baseGust + gustBoost * 0.55, 0, 1);
  const strength = weather
    ? clamp((0.25 + gust * 0.75) * windScale, 0.16, 1.85)
    : clamp(0.25 + gust * 0.75, 0.25, 1);

  const angle = 0.56 + Math.sin(t * 0.083) * 0.34 + Math.sin(t * 0.17 + 1.9) * 0.14;
  const dirX = Math.cos(angle);
  const dirZ = Math.sin(angle);
  return { strength, gust, dirX, dirZ, angle };
}

export function stepTouchSpring(state, dt = 0.016) {
  if (!state) return { strength: 0, vel: 0, radius: 1.15, x: 99, z: 99 };
  const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1);
  const stiffness = 24;
  const damping = 6.2;
  const force = -stiffness * state.strength - damping * state.vel;
  let vel = (state.vel + force * step) * Math.exp(-1.5 * step);
  let strength = state.strength + vel * step;
  if (!Number.isFinite(strength) || !Number.isFinite(vel)) {
    strength = 0;
    vel = 0;
  }
  if (Math.abs(strength) < 0.004 && Math.abs(vel) < 0.02) {
    strength = 0;
    vel = 0;
  } else {
    strength = clamp(strength, -0.45, 1.35);
    vel = clamp(vel, -8, 8);
  }
  state.strength = strength;
  state.vel = vel;
  return state;
}

export function computeFishInteraction(fishPos, touchPos, hunger = 30) {
  if (!fishPos || !touchPos) return null;
  const dx = fishPos.x - touchPos.x;
  const dz = fishPos.z - touchPos.z;
  const dist = Math.hypot(dx, dz);
  if (!Number.isFinite(dist)) return null;

  if (dist < 1.35) {
    const awayAngle = dist > 1e-4 ? Math.atan2(dz, dx) : Math.atan2(-fishPos.z, -fishPos.x);
    return {
      kind: 'startle',
      angle: awayAngle,
      excite: clamp(0.9 - dist * 0.25, 0.55, 0.95),
      duration: 0.95
    };
  }
  if (dist <= 3.3 && hunger > 20) {
    return {
      kind: 'curious',
      angle: Math.atan2(-dz, -dx),
      excite: clamp(0.45 - (dist - 1.35) * 0.1, 0.22, 0.45),
      duration: 2.2
    };
  }
  return null;
}
