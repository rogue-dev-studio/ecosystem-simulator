import * as T from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { seeded } from './sim.js';

const PI = Math.PI;
const clamp = T.MathUtils.clamp;
const smoothstep = T.MathUtils.smoothstep;
const normAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
const GAZEBO_CENTER = { x: 2.6, z: -6.2 };

function toGazeboLocal(x, z, gazeboNav) {
  const dx = x - gazeboNav.cx;
  const dz = z - gazeboNav.cz;
  return {
    lx: dx * gazeboNav.cosY + dz * gazeboNav.sinY,
    lz: -dx * gazeboNav.sinY + dz * gazeboNav.cosY
  };
}

export function isGazeboSolidWall(x, z, gazeboNav, margin = 0.24) {
  if (!gazeboNav) return false;
  const { lx, lz } = toGazeboLocal(x, z, gazeboNav);
  const hw = gazeboNav.halfW;
  const hd = gazeboNav.halfD;
  // Low tea table footprint inside gazebo.
  if (lx > -0.34 && lx < 0.46 && lz > -0.14 && lz < 0.50) return true;
  // Back, left, and right closed balustrade walls (front +z remains fully open).
  const inZBand = lz >= -hd - margin && lz <= hd + margin;
  if (inZBand && Math.abs(lx - -hw) < margin) return true;
  if (inZBand && Math.abs(lx - hw) < margin) return true;
  if (Math.abs(lz - -hd) < margin && lx >= -hw - margin && lx <= hw + margin) return true;
  return false;
}

export function sampleSurfaceY(x, z, gazeboAnchors, groundHeightAt, walkableSurfaces = []) {
  const groundH = groundHeightAt ? groundHeightAt(x, z) : 0;
  let h = groundH;

  const gn = gazeboAnchors?.gazeboNav;
  if (gn) {
    const { lx, lz } = toGazeboLocal(x, z, gn);
    if (Math.abs(lx) <= gn.halfW + 0.06 && Math.abs(lz) <= gn.halfD + 0.06) {
      h = Math.max(h, gn.deckY);
    } else if (Math.abs(lx) <= 0.80 && lz > gn.halfD && lz <= gn.halfD + 0.82) {
      const t = clamp((lz - gn.halfD) / 0.80, 0, 1);
      h = Math.max(h, T.MathUtils.lerp(gn.deckY, groundH, t));
    }
  } else if (gazeboAnchors) {
    const { deckExit, stepsBottom, benchSeat, deckAisle, deckY } = gazeboAnchors;
    if (
      Math.hypot(x - benchSeat.x, z - benchSeat.z) < 1.35 ||
      (deckAisle && Math.hypot(x - deckAisle.x, z - deckAisle.z) < 1.15)
    ) {
      h = Math.max(h, deckY);
    } else {
      const sx = stepsBottom.x - deckExit.x;
      const sz = stepsBottom.z - deckExit.z;
      const sLenSq = sx * sx + sz * sz;
      if (sLenSq > 1e-4) {
        const t = ((x - deckExit.x) * sx + (z - deckExit.z) * sz) / sLenSq;
        if (t >= -0.25 && t <= 1.05) {
          const px = deckExit.x + sx * clamp(t, 0, 1);
          const pz = deckExit.z + sz * clamp(t, 0, 1);
          if (Math.hypot(x - px, z - pz) < 0.78) {
            h = Math.max(h, t <= 0 ? deckY : T.MathUtils.lerp(deckY, Math.max(groundH, stepsBottom.y), clamp(t, 0, 1)));
          }
        }
      }
    }
  }

  for (const s of walkableSurfaces) {
    const rx = Math.max(0.08, s.rx || s.r || 0.3);
    const rz = Math.max(0.08, s.rz || s.r || 0.3);
    const d = Math.hypot((x - s.x) / rx, (z - s.z) / rz);
    if (d < 1.15) {
      // Smooth walkable dome blend so Lin steps up onto rocks naturally.
      const w = 1 - smoothstep(d, 0.15, 1.15);
      h = Math.max(h, T.MathUtils.lerp(groundH, s.topY, w));
    }
  }
  return h;
}

export function sampleCaretakerY(x, z, gazeboAnchors, groundHeightAt, walkableSurfaces = []) {
  return sampleSurfaceY(x, z, gazeboAnchors, groundHeightAt, walkableSurfaces);
}

export function pushClearOfObstacles(x, z, obstacles = [], { rAtFn, isInsideGazebo, gazeboNav = null, gazeboCenter = GAZEBO_CENTER, allowGazebo = false, skipTraversable = false, margin = 0.06 } = {}) {
  let px = clamp(x, -24, 24);
  let pz = clamp(z, -22, 22);
  for (let pass = 0; pass < 4; pass++) {
    for (const ob of obstacles) {
      if (skipTraversable && ob.traversable) continue;
      const minD = ob.r + margin;
      const dx = px - ob.x;
      const dz = pz - ob.z;
      const d = Math.hypot(dx, dz);
      if (d < minD) {
        const ux = d > 1e-4 ? dx / d : 1;
        const uz = d > 1e-4 ? dz / d : 0;
        const candX = ob.x + ux * (minD + 0.02);
        const candZ = ob.z + uz * (minD + 0.02);
        if (rAtFn && rAtFn(candX, candZ) < 1.10) {
          const tx = -uz, tz = ux;
          const aX = ob.x + tx * (minD + 0.02), aZ = ob.z + tz * (minD + 0.02);
          const bX = ob.x - tx * (minD + 0.02), bZ = ob.z - tz * (minD + 0.02);
          if (rAtFn(aX, aZ) >= rAtFn(bX, bZ)) { px = aX; pz = aZ; }
          else { px = bX; pz = bZ; }
        } else {
          px = candX;
          pz = candZ;
        }
      }
    }
    if (!allowGazebo) {
      if (gazeboNav) {
        if (isGazeboSolidWall(px, pz, gazeboNav, 0.24)) {
          const { lx, lz } = toGazeboLocal(px, pz, gazeboNav);
          const pushLx = lx >= 0 ? gazeboNav.halfW + 0.34 : -gazeboNav.halfW - 0.34;
          const pushLz = lz < -gazeboNav.halfD + 0.3 ? -gazeboNav.halfD - 0.34 : lz;
          const c = Math.cos(gazeboNav.yaw), s = Math.sin(gazeboNav.yaw);
          px = gazeboNav.cx + pushLx * c + pushLz * s;
          pz = gazeboNav.cz - pushLx * s + pushLz * c;
        }
      } else if (isInsideGazebo?.(px, pz, 2.28)) {
        const dx = px - gazeboCenter.x;
        const dz = pz - gazeboCenter.z;
        const d = Math.hypot(dx, dz);
        const ux = d > 1e-4 ? dx / d : 0;
        const uz = d > 1e-4 ? dz / d : 1;
        px = gazeboCenter.x + ux * 2.34;
        pz = gazeboCenter.z + uz * 2.34;
      }
    }
    if (rAtFn) {
      const r = rAtFn(px, pz);
      if (r < 1.10) {
        const sc = 1.10 / Math.max(0.05, r);
        px *= sc;
        pz *= sc;
      }
    }
    px = clamp(px, -24, 24);
    pz = clamp(pz, -22, 22);
  }
  return { x: px, z: pz };
}

export function detectObstacleAhead(pos, dirX, dirZ, obstacles = [], { lookAhead = 0.85 } = {}) {
  let best = null;
  let bestScore = Infinity;
  for (const ob of obstacles) {
    const dx = ob.x - pos.x;
    const dz = ob.z - pos.z;
    const fwd = dx * dirX + dz * dirZ;
    if (fwd < -0.1 || fwd > ob.r + lookAhead) continue;
    const perp = Math.abs(dx * -dirZ + dz * dirX);
    if (perp >= ob.r + 0.26) continue;
    const dist = Math.hypot(dx, dz) - ob.r;
    if (dist < bestScore) {
      bestScore = dist;
      best = ob;
    }
  }
  return best;
}

export function planTraversal(pos, dirX, dirZ, ob, { rAtFn, isInsideGazebo, gazeboNav = null, obstacles = [], groundHeightAt, walkableSurfaces = [], carryingBowl = false } = {}) {
  const startX = pos.x;
  const startZ = pos.z;
  const startY = Number.isFinite(pos.y) ? pos.y : sampleSurfaceY(startX, startZ, { gazeboNav }, groundHeightAt, walkableSurfaces);

  if (ob.traversable) {
    const endX = ob.x + dirX * (ob.r + 0.44);
    const endZ = ob.z + dirZ * (ob.r + 0.44);
    const landWet = rAtFn && rAtFn(endX, endZ) < 1.10;
    const landWall = gazeboNav ? isGazeboSolidWall(endX, endZ, gazeboNav, 0.24) : isInsideGazebo?.(endX, endZ, 2.25);
    const landBlocked = obstacles.some(other => other !== ob && !other.traversable && Math.hypot(endX - other.x, endZ - other.z) < other.r + 0.14);
    if (!landWet && !landWall && !landBlocked) {
      const endY = sampleSurfaceY(endX, endZ, { gazeboNav }, groundHeightAt, walkableSurfaces);
      const useVault = !carryingBowl && (ob.h ?? 0.35) >= 0.44;
      const peakClear = (ob.topY ?? (startY + 0.35)) - Math.min(startY, endY) + 0.24;
      return {
        type: useVault ? 'vault' : 'jump',
        startX, startZ, startY,
        endX, endZ, endY,
        arcHeight: Math.max(0.36, peakClear),
        dur: useVault ? 0.78 : 0.68,
        dirX, dirZ
      };
    }
  }

  // Tall solid tree trunk: athletic lateral sidestep dodge.
  const px = -dirZ, pz = dirX;
  const latDist = ob.r + 0.65;
  const scoreSide = side => {
    const ex = ob.x + px * side * latDist + dirX * 0.55;
    const ez = ob.z + pz * side * latDist + dirZ * 0.55;
    const wet = rAtFn && rAtFn(ex, ez) < 1.12;
    const wall = gazeboNav ? isGazeboSolidWall(ex, ez, gazeboNav, 0.24) : isInsideGazebo?.(ex, ez, 2.25);
    const hit = obstacles.some(other => other !== ob && !other.traversable && Math.hypot(ex - other.x, ez - other.z) < other.r + 0.12);
    const score = (wet ? 10 : 0) + (wall ? 10 : 0) + (hit ? 6 : 0) + (rAtFn ? Math.max(0, 1.3 - rAtFn(ex, ez)) : 0);
    return { side, ex, ez, score };
  };
  const left = scoreSide(1);
  const right = scoreSide(-1);
  const chosen = left.score <= right.score ? left : right;
  const safe = pushClearOfObstacles(chosen.ex, chosen.ez, obstacles, { rAtFn, isInsideGazebo, gazeboNav, skipTraversable: true, margin: 0.08 });
  const endY = sampleSurfaceY(safe.x, safe.z, { gazeboNav }, groundHeightAt, walkableSurfaces);
  return {
    type: chosen.side > 0 ? 'dodgeLeft' : 'dodgeRight',
    startX, startZ, startY,
    endX: safe.x, endZ: safe.z, endY,
    arcHeight: 0.05,
    dur: 0.66,
    dirX, dirZ
  };
}

function isSpotBlocked(x, z, obstacles = [], rAtFn, isInsideGazebo, gazeboNav = null, margin = 0.08) {
  if (rAtFn && rAtFn(x, z) < 1.09) return true;
  if (gazeboNav) {
    if (isGazeboSolidWall(x, z, gazeboNav, 0.26)) return true;
    const { lx, lz } = toGazeboLocal(x, z, gazeboNav);
    if (Math.abs(lx) < gazeboNav.halfW && Math.abs(lz) < gazeboNav.halfD) return true;
  } else if (isInsideGazebo?.(x, z, 2.28)) {
    return true;
  }
  for (const ob of obstacles) {
    if (!ob.traversable && Math.hypot(x - ob.x, z - ob.z) < ob.r + margin) return true;
    if (ob.traversable && Math.hypot(x - ob.x, z - ob.z) < ob.r * 0.7) return true;
  }
  return false;
}

export function computeShoreSpot(targetX, targetZ, { rimFn, rAtFn, isInsideGazebo, gazeboNav = null, obstacles = [], ratio = 1.18 } = {}) {
  const rx = 4.47, rz = 3.05;
  const baseAng = Math.atan2(targetZ / rz, targetX / rx);
  const ratios = [ratio, ratio + 0.14, ratio + 0.30];
  for (const rr of ratios) {
    for (let step = 0; step <= 22; step++) {
      const dirs = step === 0 ? [0] : [1, -1];
      for (const dir of dirs) {
        const a = baseAng + dir * step * 0.14;
        const [cx, cz] = rimFn ? rimFn(a, rr) : [Math.cos(a) * rx * rr, Math.sin(a) * rz * rr];
        if (!isSpotBlocked(cx, cz, obstacles, rAtFn, isInsideGazebo, gazeboNav, 0.1)) {
          return { x: cx, z: cz, angle: a };
        }
      }
    }
  }
  const [fx, fz] = rimFn ? rimFn(baseAng, ratio + 0.35) : [Math.cos(baseAng) * rx * (ratio + 0.35), Math.sin(baseAng) * rz * (ratio + 0.35)];
  const safe = pushClearOfObstacles(fx, fz, obstacles, { rAtFn, isInsideGazebo, gazeboNav, skipTraversable: true, margin: 0.1 });
  return { x: safe.x, z: safe.z, angle: baseAng };
}

function segmentCrossesBlocked(ax, az, bx, bz, rAtFn, isInsideGazebo, gazeboNav, obstacles = [], allowGazebo = false) {
  const samples = 12;
  for (let i = 1; i < samples; i++) {
    const t = i / samples;
    const x = ax + (bx - ax) * t;
    const z = az + (bz - az) * t;
    if (rAtFn && rAtFn(x, z) < 1.09) return true;
    if (!allowGazebo) {
      if (gazeboNav ? isGazeboSolidWall(x, z, gazeboNav, 0.24) : isInsideGazebo?.(x, z, 2.22)) return true;
    }
    for (const ob of obstacles) {
      if (!ob.traversable && Math.hypot(x - ob.x, z - ob.z) < ob.r + 0.04) return true;
    }
  }
  return false;
}

export function buildDryPath(fromPos, toPos, { gazeboAnchors, rimFn, rAtFn, isInsideGazebo, obstacles = [], exitGazebo = false, enterGazebo = false } = {}) {
  const rx = 4.47, rz = 3.05;
  const pts = [];
  const gazeboNav = gazeboAnchors?.gazeboNav || null;
  let curX = fromPos.x, curZ = fromPos.z;
  const entryAnchor = gazeboAnchors?.stepsEntry || gazeboAnchors?.stepsBottom;

  if (exitGazebo && gazeboAnchors) {
    if (gazeboAnchors.deckAisle) {
      pts.push({ x: gazeboAnchors.deckAisle.x, z: gazeboAnchors.deckAisle.z, zone: 'deck' });
    }
    pts.push({ x: gazeboAnchors.deckExit.x, z: gazeboAnchors.deckExit.z, zone: 'deck' });
    pts.push({ x: gazeboAnchors.stepsBottom.x, z: gazeboAnchors.stepsBottom.z, zone: 'steps_bottom' });
    if (gazeboAnchors.stepsEntry) {
      pts.push({ x: gazeboAnchors.stepsEntry.x, z: gazeboAnchors.stepsEntry.z, zone: 'steps_entry' });
    }
    curX = entryAnchor.x;
    curZ = entryAnchor.z;
  }

  let endX = toPos.x, endZ = toPos.z;
  if (enterGazebo && gazeboAnchors) {
    endX = entryAnchor.x;
    endZ = entryAnchor.z;
  } else {
    const safeEnd = pushClearOfObstacles(endX, endZ, obstacles, { rAtFn, isInsideGazebo, gazeboNav, skipTraversable: true, margin: 0.08 });
    endX = safeEnd.x;
    endZ = safeEnd.z;
  }

  if (Math.hypot(endX - curX, endZ - curZ) > 0.2) {
    if (segmentCrossesBlocked(curX, curZ, endX, endZ, rAtFn, isInsideGazebo, gazeboNav, obstacles, false)) {
      const a0 = Math.atan2(curZ / rz, curX / rx);
      const a1 = Math.atan2(endZ / rz, endX / rx);
      const diff = normAngle(a1 - a0);
      const steps = Math.max(4, Math.ceil(Math.abs(diff) / 0.28));
      for (let i = 1; i <= steps; i++) {
        const a = a0 + diff * (i / steps);
        let [wx, wz] = rimFn ? rimFn(a, 1.24) : [Math.cos(a) * rx * 1.24, Math.sin(a) * rz * 1.24];
        const safe = pushClearOfObstacles(wx, wz, obstacles, { rAtFn, isInsideGazebo, gazeboNav, skipTraversable: true, margin: 0.08 });
        pts.push({ x: safe.x, z: safe.z, zone: 'ground' });
      }
    }
    pts.push({ x: endX, z: endZ, zone: enterGazebo ? 'steps_entry' : 'ground' });
  }

  if (enterGazebo && gazeboAnchors) {
    if (gazeboAnchors.stepsEntry) {
      pts.push({ x: gazeboAnchors.stepsBottom.x, z: gazeboAnchors.stepsBottom.z, zone: 'steps_bottom' });
    }
    pts.push({ x: gazeboAnchors.deckExit.x, z: gazeboAnchors.deckExit.z, zone: 'deck' });
    if (gazeboAnchors.deckAisle) {
      pts.push({ x: gazeboAnchors.deckAisle.x, z: gazeboAnchors.deckAisle.z, zone: 'deck' });
    }
    pts.push({ x: gazeboAnchors.benchSeat.x, z: gazeboAnchors.benchSeat.z, zone: 'bench' });
  }

  return pts;
}

export function resolveStepCollision(pos, targetX, targetZ, dt, speed, { obstacles = [], rAtFn, isInsideGazebo, gazeboNav = null, inGazebo = false } = {}) {
  const dx = targetX - pos.x;
  const dz = targetZ - pos.z;
  const dist = Math.hypot(dx, dz) || 1;
  let dirX = dx / dist;
  let dirZ = dz / dist;

  if (!inGazebo) {
    let steerX = 0, steerZ = 0;
    for (const ob of obstacles) {
      if (ob.traversable) continue;
      const ox = pos.x - ob.x;
      const oz = pos.z - ob.z;
      const od = Math.hypot(ox, oz);
      const buffer = ob.r + 0.55;
      if (od > 1e-4 && od < buffer) {
        const weight = (buffer - od) / 0.55;
        const rx = ox / od, rz = oz / od;
        const tx = -rz, tz = rx;
        const side = (dirX * tx + dirZ * tz) >= 0 ? 1 : -1;
        steerX += (rx * 0.72 + tx * side * 0.96) * weight;
        steerZ += (rz * 0.72 + tz * side * 0.96) * weight;
      }
    }
    const sx = dirX + steerX * 0.85;
    const sz = dirZ + steerZ * 0.85;
    const sl = Math.hypot(sx, sz);
    if (sl > 1e-4) {
      dirX = sx / sl;
      dirZ = sz / sl;
    }
  }

  const move = Math.min(dist, speed * dt);
  let nx = pos.x + dirX * move;
  let nz = pos.z + dirZ * move;
  if (!inGazebo) {
    const safe = pushClearOfObstacles(nx, nz, obstacles, { rAtFn, isInsideGazebo, gazeboNav, skipTraversable: true, margin: 0.06 });
    nx = safe.x;
    nz = safe.z;
  }
  return { x: nx, z: nz, dirX, dirZ };
}

export function isLinBedtime(lighting, simTime, nowDate = new Date()) {
  if (lighting === 'day') return false;
  let d = nowDate instanceof Date ? nowDate : new Date(nowDate);
  if (lighting === 'night' && Number.isFinite(simTime)) {
    d = new Date(simTime);
  }
  const h = d.getHours() + d.getMinutes() / 60;
  return h >= 20.5 || h < 6.0;
}

export function isRainingWeather(weatherState) {
  if (!weatherState) return false;
  const rain = weatherState.rain ?? 0;
  if (rain >= 0.15) return true;
  return ['drizzle', 'rain', 'heavy', 'storm'].includes(weatherState.id);
}

const UMB_RADIUS = 0.62;
const UMB_RIM_Y = 0.56;
const UMB_APEX_Y = 0.78;
const UMB_RUNNER_Y = 0.48;
const domeR = t => UMB_RADIUS * t;
const domeY = t => UMB_APEX_Y - (UMB_APEX_Y - UMB_RIM_Y) * Math.pow(t, 1.65);

const Q_UMB_LARM = new T.Quaternion(-0.34, 0.14, 0.44, -0.82).normalize();
const Q_UMB_LFORE = new T.Quaternion(0.74, -0.08, -0.029, 0.667).normalize();
const Q_UMB_LHAND = new T.Quaternion(0.05, 0.12, -0.08, 0.99).normalize();
const Q_BOWL_LARM = new T.Quaternion(-0.358, -0.179, 0.378, -0.835).normalize();
const Q_BOWL_LFORE = new T.Quaternion(0.528, 0.057, -0.035, 0.846).normalize();
const Q_BOWL_RARM = new T.Quaternion(0.358, -0.179, 0.378, 0.835).normalize();
const Q_BOWL_RFORE = new T.Quaternion(0.528, 0.057, 0.035, 0.846).normalize();
const Q_FINGER_GRIP = new T.Quaternion().setFromEuler(new T.Euler(0.85, 0, 0));
const Q_FINGER_CUP = new T.Quaternion().setFromEuler(new T.Euler(0.42, 0, 0));

function addAlignedCylinder(parent, p0, p1, radius, mat, radialSegs = 6) {
  const diff = new T.Vector3().subVectors(p1, p0);
  const len = diff.length();
  if (len < 1e-4) return null;
  const mesh = new T.Mesh(new T.CylinderGeometry(radius, radius, len, radialSegs), mat);
  mesh.position.addVectors(p0, p1).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), diff.multiplyScalar(1 / len));
  parent.add(mesh);
  return mesh;
}

function createUmbrella() {
  const group = new T.Group();
  const shaftMat = new T.MeshStandardMaterial({ color: '#6e4b2e', roughness: 0.62 });
  const gripMat = new T.MeshStandardMaterial({ color: '#533720', roughness: 0.56 });
  const ribMat = new T.MeshStandardMaterial({ color: '#3b3732', roughness: 0.52, metalness: 0.42 });
  const canopyMat = new T.MeshStandardMaterial({
    color: '#dce6df',
    roughness: 0.68,
    metalness: 0.04,
    side: T.DoubleSide
  });

  // Curved wooden J-handle & grip sleeve anchored at hand grip origin (0, 0, 0).
  const grip = new T.Mesh(new T.CylinderGeometry(0.015, 0.014, 0.11, 8), gripMat);
  grip.position.y = 0.015;
  grip.castShadow = true;
  const hook = new T.Mesh(new T.TorusGeometry(0.042, 0.011, 8, 12, PI), gripMat);
  hook.position.set(0.042, -0.02, 0);
  hook.rotation.z = PI;

  // Continuous central shaft from grip (0) straight into the apex notch (UMB_APEX_Y).
  const shaftLen = UMB_APEX_Y + 0.02;
  const shaft = new T.Mesh(new T.CylinderGeometry(0.009, 0.010, shaftLen, 8), shaftMat);
  shaft.position.y = shaftLen / 2 - 0.02;
  shaft.castShadow = true;

  // Top notch collar, sliding runner collar, and ferrule tip.
  const notch = new T.Mesh(new T.CylinderGeometry(0.024, 0.024, 0.024, 10), ribMat);
  notch.position.y = UMB_APEX_Y - 0.008;
  const runner = new T.Mesh(new T.CylinderGeometry(0.021, 0.021, 0.036, 10), ribMat);
  runner.position.y = UMB_RUNNER_Y;
  const ferrule = new T.Mesh(new T.CylinderGeometry(0.006, 0.011, 0.08, 6), shaftMat);
  ferrule.position.y = UMB_APEX_Y + 0.04;
  ferrule.castShadow = true;

  // Parametric LatheGeometry canopy sharing exact domeR(t) / domeY(t) curve with ribs.
  const profile = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    profile.push(new T.Vector2(domeR(t), domeY(t)));
  }
  const canopy = new T.Mesh(new T.LatheGeometry(profile, 16), canopyMat);
  canopy.castShadow = true;
  canopy.receiveShadow = true;

  // 8 precision curved ribs + 8 articulated diagonal stretchers meeting the exact rib mid-joint.
  const ribStops = [0, 0.28, 0.56, 0.80, 1.0];
  const tipGeo = new T.SphereGeometry(0.009, 6, 5);
  const runnerOrigin = new T.Vector3(0, UMB_RUNNER_Y, 0);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * PI * 2;
    const ca = Math.cos(a), sa = Math.sin(a);
    const pts = ribStops.map(t => new T.Vector3(domeR(t) * ca, domeY(t) - 0.005, domeR(t) * sa));
    for (let s = 0; s < pts.length - 1; s++) {
      addAlignedCylinder(group, pts[s], pts[s + 1], 0.0048, ribMat, 6);
    }
    const tip = new T.Mesh(tipGeo, ribMat);
    tip.position.copy(pts[pts.length - 1]);
    group.add(tip);
    const midJoint = new T.Vector3(pts[2].x, pts[2].y - 0.001, pts[2].z);
    addAlignedCylinder(group, runnerOrigin, midJoint, 0.0042, ribMat, 6);
  }

  group.add(grip, hook, shaft, notch, runner, ferrule, canopy);
  group.visible = false;
  return group;
}

function createFoodBowl() {
  const group = new T.Group();
  const bowlMat = new T.MeshStandardMaterial({ color: '#7c5333', roughness: 0.72, side: T.DoubleSide });
  const rimMat = new T.MeshStandardMaterial({ color: '#5c3b22', roughness: 0.64 });
  const pelletMat = new T.MeshStandardMaterial({ color: '#b57b3c', roughness: 0.86 });
  const pelletDarkMat = new T.MeshStandardMaterial({ color: '#8f5d2a', roughness: 0.88 });

  // Upright hollowed wooden bowl (origin at bottom center, opening strictly toward +Y).
  const profile = [
    new T.Vector2(0.0, 0.0),
    new T.Vector2(0.052, 0.0),
    new T.Vector2(0.068, 0.014),
    new T.Vector2(0.088, 0.036),
    new T.Vector2(0.098, 0.068),
    new T.Vector2(0.095, 0.074),
    new T.Vector2(0.087, 0.072),
    new T.Vector2(0.078, 0.042),
    new T.Vector2(0.058, 0.020),
    new T.Vector2(0.0, 0.014)
  ];
  const body = new T.Mesh(new T.LatheGeometry(profile, 18), bowlMat);
  body.castShadow = true;
  body.receiveShadow = true;

  const lip = new T.Mesh(new T.TorusGeometry(0.092, 0.006, 6, 18), rimMat);
  lip.rotation.x = PI / 2;
  lip.position.y = 0.072;

  const mound = new T.Mesh(new T.SphereGeometry(0.078, 12, 8), pelletMat);
  mound.scale.set(1, 0.28, 1);
  mound.position.y = 0.052;

  const pelletGeo = new T.SphereGeometry(0.0075, 6, 5);
  const rng = seeded(8821);
  for (let i = 0; i < 14; i++) {
    const r = Math.sqrt(rng()) * 0.062;
    const a = rng() * PI * 2;
    const p = new T.Mesh(pelletGeo, i % 3 === 0 ? pelletDarkMat : pelletMat);
    p.position.set(Math.cos(a) * r, 0.062 + (1 - r / 0.078) * 0.011, Math.sin(a) * r);
    group.add(p);
  }

  group.add(body, lip, mound);
  group.visible = false;
  return group;
}

function pickClip(clips, patterns) {
  for (const pat of patterns) {
    const found = clips.find(c => c.name.trim().toLowerCase() === pat.toLowerCase());
    if (found) return found;
  }
  for (const pat of patterns) {
    const found = clips.find(c => c.name.toLowerCase().includes(pat.toLowerCase()));
    if (found) return found;
  }
  return null;
}

export class CaretakerSystem {
  constructor(scene, {
    gazeboAnchors,
    rimFn,
    rAtFn,
    groundHeightAt,
    isInsideGazebo,
    obstacles = [],
    walkableSurfaces = [],
    getWildlifePos,
    onFeedThrow,
    onWave,
    onSpeak,
    onReady,
    lowQuality = false
  } = {}) {
    this.scene = scene;
    this.gazeboAnchors = gazeboAnchors;
    this.gazeboNav = gazeboAnchors?.gazeboNav || null;
    this.rimFn = rimFn;
    this.rAtFn = rAtFn;
    this.groundHeightAt = groundHeightAt;
    this.isInsideGazebo = isInsideGazebo;
    this.obstacles = obstacles;
    this.walkableSurfaces = walkableSurfaces;
    this.getWildlifePos = getWildlifePos;
    this.onFeedThrow = onFeedThrow;
    this.onWave = onWave;
    this.onSpeak = onSpeak;
    this.onReady = onReady;
    this.lowQuality = lowQuality;

    this.rng = seeded(3191);
    this.root = null;
    this.mixer = null;
    this.actions = {};
    this.activeAction = null;
    this.activeKey = null;
    this.rightHand = null;
    this.leftHand = null;
    this.headBone = null;
    this.bones = null;
    this.leftFingers = [];
    this.rightFingers = [];
    this.foodBowl = createFoodBowl();
    this.foodBowl.rotation.order = 'YXZ';
    this.scene?.add?.(this.foodBowl);
    this.umbrella = createUmbrella();
    this.scene?.add?.(this.umbrella);
    this.hasUmbrella = false;
    this.umbrellaPoseWeight = 0;
    this.bowlPoseWeight = 0;
    this.userCommandOverrideTimer = 0;
    this.dryTimer = 0;
    this.currentWeather = { id: 'clear', rain: 0 };
    this.umbrellaPos = new T.Vector3();
    this.tmpLeftHandPos = new T.Vector3();
    this.tmpRightHandPos = new T.Vector3();
    this.tmpMidPos = new T.Vector3();
    this.ready = false;
    this.failed = false;

    this.state = 'loading';
    this.stateTimer = 0;
    this.inGazebo = true;
    this.pos = new T.Vector3(
      gazeboAnchors?.benchSeat?.x ?? 2.6,
      gazeboAnchors?.deckY ?? 0.4,
      gazeboAnchors?.benchSeat?.z ?? -6.2
    );
    this.yaw = gazeboAnchors?.facingYaw ?? 0;
    this.curSpeed = 0;
    this.waypoints = [];
    this.pendingSpotScenario = null;
    this.lastScenario = 'gazebo_rest';
    this.shelterMode = null; // null | 'drizzle' | 'rain' | 'storm' | 'night'
    this.sleepAfterReturn = false;
    this.manualSleep = false;
    this.pendingCommand = null;
    this.danceSwitched = false;
    this.lastWeatherId = 'clear';
    this.lightningReactCooldown = 0;
    this.targetWater = null;
    this.wildlifeTarget = null;
    this.onDeliver = null;
    this.queuedFeed = null;
    this.feedThrown = false;
    this.feedDur = 1.4;
    this.feedElapsed = 0;
    this.stretchSwitched = false;
    this.waveReturnState = 'admire';
    this.bestWpDist = Infinity;
    this.stallTimer = 0;
    this.traversal = null;
    this.traversalCooldown = 0;
    this.tmpHandPos = new T.Vector3();
    this.tmpHeadPos = new T.Vector3();

    this.loadModel();
  }

  loadModel() {
    const url = this.lowQuality ? './assets/Lin_GameKit/Lin_LOD2.glb' : './assets/Lin_GameKit/Lin_LOD1.glb';
    const loader = new GLTFLoader();
    loader.load(
      url,
      gltf => {
        const root = gltf.scene;
        root.name = 'LinCaretaker';
        root.userData.selectionId = 'character:lin';
        root.rotation.order = 'YXZ';
        root.traverse(obj => {
          if (!obj.isMesh) return;
          obj.castShadow = true;
          obj.receiveShadow = true;
          obj.userData.caretaker = true;
          if (obj.isSkinnedMesh) obj.frustumCulled = false;
          const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.transparent && /eyebrow|eyelash|skin details/i.test(m.name || '')) {
              m.depthWrite = false;
            }
          }
        });

        this.root = root;
        this.scene.add(root);
        this.mixer = new T.AnimationMixer(root);

        const clips = gltf.animations || [];
        const clipMap = {
          idle: ['Idle', 'breathing'],
          look: ['Look around', 'Idle'],
          walk: ['Walk'],
          run: ['Run', 'Walk'],
          carryWalk: ['Carry walk', 'Walk'],
          carryIdle: ['Carry idle', 'Idle'],
          sitDown: ['Sit down (chair)', 'Idle'],
          sitIdle: ['Sit idle (chair)', 'Idle'],
          standUp: ['Stand up (chair)', 'Idle'],
          toss: ['Use / press', 'Point'],
          tossAlt: ['Point', 'Use / press'],
          wave: ['Wave', 'Idle'],
          crouch: ['Crouch idle', 'Idle'],
          stretch: ['stretch', 'warmup', 'Idle'],
          warmup: ['warmup', 'stretch', 'Idle'],
          talk: ['Talk with gestures', 'Idle'],
          cheer: ['Cheer', 'Clap', 'Wave'],
          clap: ['Clap', 'Cheer', 'Wave'],
          jump: ['Running jump', 'Jump'],
          jumpStart: ['Jump start', 'Running jump', 'Jump'],
          jumpLand: ['Jump land', 'Idle'],
          vault: ['Vault over obstacle', 'Running jump', 'Jump'],
          dodgeLeft: ['Side dodge left', 'Strafe left', 'Walk'],
          dodgeRight: ['Side dodge right', 'Strafe right', 'Walk'],
          climbLedge: ['Climb up ledge', 'Jump'],
          shrug: ['shrug', 'Look around', 'Idle'],
          balance: ['balance', 'Look around', 'Idle'],
          lieDown: ['Lie down', 'Sit down (chair)', 'Idle'],
          sleep: ['Sleep', 'Lie down', 'Sit idle (chair)'],
          wakeUp: ['Get up (from back)', 'Get up (from front)', 'Stand up (chair)'],
          dance: ['dance_sway', 'dance_groove', 'dance_wave', 'Cheer'],
          danceAlt: ['dance_groove', 'dance_wave', 'dance_sway', 'Cheer']
        };
        for (const [key, pats] of Object.entries(clipMap)) {
          const clip = pickClip(clips, pats);
          if (clip) this.actions[key] = this.mixer.clipAction(clip);
        }

        this.rightHand = root.getObjectByName('RightHand') || null;
        this.leftHand = root.getObjectByName('LeftHand') || null;
        this.headBone = root.getObjectByName('Head') || null;
        this.bones = {
          leftArm: root.getObjectByName('LeftArm') || null,
          leftForeArm: root.getObjectByName('LeftForeArm') || null,
          leftHand: this.leftHand,
          rightArm: root.getObjectByName('RightArm') || null,
          rightForeArm: root.getObjectByName('RightForeArm') || null,
          rightHand: this.rightHand
        };
        this.leftFingers = [];
        this.rightFingers = [];
        root.traverse(obj => {
          if (/^LeftHand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(obj.name)) this.leftFingers.push(obj);
          else if (/^RightHand(Thumb|Index|Middle|Ring|Pinky)[123]$/.test(obj.name)) this.rightFingers.push(obj);
        });

        this.pos.set(
          this.gazeboAnchors.benchSeat.x,
          this.gazeboAnchors.deckY,
          this.gazeboAnchors.benchSeat.z
        );
        this.yaw = this.gazeboAnchors.facingYaw;
        this.inGazebo = true;
        this.syncTransform();
        this.ready = true;

        this.state = 'sitting';
        this.stateTimer = 8 + this.rng() * 8;
        this.playAction('sitIdle', { loop: true, fade: 0 });
        this.mixer.update(0.016);

        if (this.queuedFeed) {
          const q = this.queuedFeed;
          this.queuedFeed = null;
          this.startFeedSequence(q.target, q.onDeliver);
        } else {
          this.onSpeak?.('gazebo_rest', { priority: false });
        }
        this.onReady?.();
      },
      undefined,
      err => {
        console.warn('Lin_GameKit gagal dimuat, kembali ke pakan instan:', err);
        this.failed = true;
        if (this.queuedFeed) {
          const q = this.queuedFeed;
          this.queuedFeed = null;
          const fallbackFrom = new T.Vector3(q.target.x, 1.2, q.target.z);
          this.onFeedThrow?.(fallbackFrom, q.target, q.onDeliver);
        }
      }
    );
  }

  isReady() {
    return this.ready;
  }

  isBusyFeeding() {
    return this.state === 'walk_to_feed' || this.state === 'feeding' || (this.state === 'standing_up' && !!this.targetWater);
  }

  getInteractiveObjects() {
    return this.ready && this.root ? [this.root] : [];
  }

  getCameraAnchor() {
    if (this.headBone && this.root) {
      this.root.updateMatrixWorld(true);
      this.headBone.getWorldPosition(this.tmpHeadPos);
    } else {
      this.tmpHeadPos.set(this.pos.x, this.pos.y + 1.52, this.pos.z);
    }
    return {
      pos: this.pos.clone(),
      headPos: this.tmpHeadPos.clone(),
      yaw: this.yaw,
      state: this.state,
      focusPoint: { x: this.pos.x, y: this.pos.y + 1.15, z: this.pos.z }
    };
  }

  playAction(key, { loop = true, fade = 0.25, speed = 1.0, clampEnd = false } = {}) {
    const next = this.actions[key];
    if (!next) return 1.0;
    if (this.activeAction === next && loop) {
      next.timeScale = speed;
      return next.getClip().duration / Math.max(0.1, speed);
    }
    next.reset();
    next.setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = clampEnd;
    next.timeScale = speed;
    if (this.activeAction && this.activeAction !== next) {
      this.activeAction.crossFadeTo(next, fade, false);
    }
    next.play();
    this.activeAction = next;
    this.activeKey = key;
    return next.getClip().duration / Math.max(0.1, speed);
  }

  syncTransform() {
    if (!this.root) return;
    this.root.position.copy(this.pos);
    this.root.rotation.y = this.yaw;
  }

  setBowlVisible(show) {
    if (this.foodBowl) {
      this.foodBowl.visible = !!show;
      if (show) this.updateFoodBowlTransform(0, true);
    }
  }

  applyHoldingArmPoses(dt, time = 0) {
    const wantUmb = this.hasUmbrella ? 1 : 0;
    const wantBowl = (this.foodBowl && this.foodBowl.visible) ? 1 : 0;
    const k = dt <= 0 ? 1 : 1 - Math.exp(-dt * 9);
    this.umbrellaPoseWeight += (wantUmb - this.umbrellaPoseWeight) * k;
    this.bowlPoseWeight += (wantBowl - this.bowlPoseWeight) * k;
    if (!this.bones) return;

    const uw = this.umbrellaPoseWeight;
    const bw = this.bowlPoseWeight;
    const sway = Math.sin(time * 2.1) * 0.015;

    if (uw > 0.01 && this.bones.leftArm) {
      this.bones.leftArm.quaternion.slerp(Q_UMB_LARM, uw);
      if (this.bones.leftForeArm) this.bones.leftForeArm.quaternion.slerp(Q_UMB_LFORE, uw);
      if (this.bones.leftHand) this.bones.leftHand.quaternion.slerp(Q_UMB_LHAND, uw);
      this.bones.leftArm.rotation.x += sway * uw;
      for (const f of this.leftFingers) f.quaternion.slerp(Q_FINGER_GRIP, uw);
    }

    if (bw > 0.01 && this.bones.rightArm) {
      const tossing = this.state === 'feeding' && this.feedElapsed < this.feedDur;
      if (tossing) {
        if (!this.hasUmbrella && this.bones.leftArm) {
          this.bones.leftArm.quaternion.slerp(Q_BOWL_LARM, bw);
          if (this.bones.leftForeArm) this.bones.leftForeArm.quaternion.slerp(Q_BOWL_LFORE, bw);
          for (const f of this.leftFingers) f.quaternion.slerp(Q_FINGER_CUP, bw);
        } else if (this.hasUmbrella) {
          this.bones.rightArm.quaternion.slerp(Q_BOWL_RARM, bw * 0.35);
        }
      } else {
        this.bones.rightArm.quaternion.slerp(Q_BOWL_RARM, bw);
        if (this.bones.rightForeArm) this.bones.rightForeArm.quaternion.slerp(Q_BOWL_RFORE, bw);
        for (const f of this.rightFingers) f.quaternion.slerp(Q_FINGER_CUP, bw);
        if (!this.hasUmbrella && this.bones.leftArm) {
          this.bones.leftArm.quaternion.slerp(Q_BOWL_LARM, bw);
          if (this.bones.leftForeArm) this.bones.leftForeArm.quaternion.slerp(Q_BOWL_LFORE, bw);
          for (const f of this.leftFingers) f.quaternion.slerp(Q_FINGER_CUP, bw);
        }
      }
    }
  }

  equipUmbrella(show, speak = false) {
    const want = !!show;
    const changed = this.hasUmbrella !== want;
    this.hasUmbrella = want;
    this.dryTimer = 0;
    if (this.umbrella) this.umbrella.visible = want;
    if (want) {
      this.updateUmbrellaTransform(0, this.currentWeather, true);
      if (changed && speak) {
        this.onSpeak?.('weather_umbrella', { priority: true });
      }
    }
  }

  updateUmbrellaTransform(dt, weatherState = {}, snap = false) {
    if (!this.umbrella || !this.hasUmbrella || !this.root) return;
    this.root.updateMatrixWorld(true);
    if (this.leftHand) {
      this.leftHand.getWorldPosition(this.tmpLeftHandPos);
    } else {
      const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
      this.tmpLeftHandPos.set(this.pos.x + rx * 0.14, this.pos.y + 1.24, this.pos.z + rz * 0.14);
    }
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const targetX = this.tmpLeftHandPos.x + fx * 0.025;
    const targetY = this.tmpLeftHandPos.y + 0.01;
    const targetZ = this.tmpLeftHandPos.z + fz * 0.025;
    const k = snap || dt <= 0 ? 1 : 1 - Math.exp(-dt * 18);
    this.umbrella.position.x += (targetX - this.umbrella.position.x) * k;
    this.umbrella.position.y += (targetY - this.umbrella.position.y) * k;
    this.umbrella.position.z += (targetZ - this.umbrella.position.z) * k;

    const rain = weatherState?.rain ?? 0;
    // Slight backward/inward lean centers the 0.62 m canopy right over Lin's head.
    const backLean = -clamp(0.08 + rain * 0.04, 0.06, 0.14);
    this.umbrella.rotation.order = 'YXZ';
    this.umbrella.rotation.y = this.yaw;
    this.umbrella.rotation.x += (backLean - this.umbrella.rotation.x) * k;
    this.umbrella.rotation.z += (0.06 - this.umbrella.rotation.z) * k;
    this.umbrellaPos.set(this.umbrella.position.x, this.umbrella.position.y + (UMB_RIM_Y + UMB_APEX_Y) * 0.5, this.umbrella.position.z);
  }

  updateFoodBowlTransform(dt, snap = false) {
    if (!this.foodBowl || !this.foodBowl.visible || !this.root) return;
    this.root.updateMatrixWorld(true);
    const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw);
    const tossing = this.state === 'feeding' && this.feedElapsed < this.feedDur;
    if (this.leftHand) this.leftHand.getWorldPosition(this.tmpLeftHandPos);
    else this.tmpLeftHandPos.set(this.pos.x + Math.cos(this.yaw) * 0.10, this.pos.y + 1.00, this.pos.z - Math.sin(this.yaw) * 0.10);
    if (this.rightHand) this.rightHand.getWorldPosition(this.tmpRightHandPos);
    else this.tmpRightHandPos.set(this.pos.x - Math.cos(this.yaw) * 0.10, this.pos.y + 1.00, this.pos.z + Math.sin(this.yaw) * 0.10);

    if (!this.hasUmbrella && !tossing) {
      this.tmpMidPos.addVectors(this.tmpLeftHandPos, this.tmpRightHandPos).multiplyScalar(0.5);
      this.tmpMidPos.y -= 0.015;
      this.tmpMidPos.x += fx * 0.035;
      this.tmpMidPos.z += fz * 0.035;
    } else if (!this.hasUmbrella && tossing) {
      this.tmpMidPos.copy(this.tmpLeftHandPos);
      this.tmpMidPos.y -= 0.01;
      this.tmpMidPos.x += fx * 0.04;
      this.tmpMidPos.z += fz * 0.04;
    } else {
      this.tmpMidPos.copy(this.tmpRightHandPos);
      this.tmpMidPos.y -= 0.015;
      this.tmpMidPos.x += fx * 0.03;
      this.tmpMidPos.z += fz * 0.03;
    }

    const k = snap || dt <= 0 ? 1 : 1 - Math.exp(-dt * 18);
    this.foodBowl.position.lerp(this.tmpMidPos, k);

    const pourWindow = tossing && this.hasUmbrella && this.feedElapsed >= this.feedDur * 0.30 && this.feedElapsed <= this.feedDur * 0.62;
    const targetTilt = pourWindow ? 0.38 : 0;
    this.foodBowl.rotation.order = 'YXZ';
    this.foodBowl.rotation.y = this.yaw;
    this.foodBowl.rotation.z = 0;
    this.foodBowl.rotation.x += (targetTilt - this.foodBowl.rotation.x) * k;
  }

  getRainColliders() {
    if (this.headBone && this.root) {
      this.root.updateMatrixWorld(true);
      this.headBone.getWorldPosition(this.tmpHeadPos);
    } else {
      this.tmpHeadPos.set(this.pos.x, this.pos.y + 1.52, this.pos.z);
    }
    return {
      umbrella: {
        active: !!(this.ready && this.hasUmbrella),
        x: this.umbrellaPos.x,
        y: this.umbrellaPos.y,
        rimY: this.umbrellaPos.y - (UMB_APEX_Y - UMB_RIM_Y) * 0.5,
        apexY: this.umbrellaPos.y + (UMB_APEX_Y - UMB_RIM_Y) * 0.5,
        z: this.umbrellaPos.z,
        r: UMB_RADIUS + 0.02
      },
      body: {
        active: !!(this.ready && !this.inGazebo),
        x: this.pos.x,
        z: this.pos.z,
        baseY: this.pos.y,
        topY: Math.max(this.pos.y + 1.56, this.tmpHeadPos.y + 0.14),
        r: 0.30
      }
    };
  }

  turnToward(tx, tz, dt, rate = 5.2) {
    const want = Math.atan2(tx - this.pos.x, tz - this.pos.z);
    const diff = normAngle(want - this.yaw);
    this.yaw += clamp(diff, -dt * rate, dt * rate);
    return Math.abs(diff);
  }

  setWaypoints(pts) {
    this.waypoints = pts;
    this.bestWpDist = Infinity;
    this.stallTimer = 0;
  }

  sampleGround(x, z) {
    return sampleSurfaceY(x, z, this.gazeboAnchors, this.groundHeightAt, this.walkableSurfaces);
  }

  smoothY(targetY, dt, rate = 12) {
    const k = dt <= 0 ? 1 : 1 - Math.exp(-dt * rate);
    this.pos.y += (targetY - this.pos.y) * k;
  }

  startTraversal(plan) {
    this.traversal = { ...plan, elapsed: 0 };
    const animSpeed = plan.type === 'vault' ? 1.48 : plan.type === 'jump' ? 1.28 : 1.32;
    this.playAction(plan.type, { loop: false, fade: 0.16, speed: animSpeed, clampEnd: false });
    if (plan.type === 'jump' || plan.type === 'vault') {
      this.onSpeak?.('hop_obstacle', { priority: false });
    }
  }

  stepTraversal(dt, resumeClipKey = 'walk') {
    const tr = this.traversal;
    if (!tr) return false;
    tr.elapsed += dt;
    const u = clamp(tr.elapsed / Math.max(0.1, tr.dur), 0, 1);
    // Smooth sine horizontal ease + soft parabolic physical arc.
    const eu = 0.5 - 0.5 * Math.cos(u * PI);
    this.pos.x = T.MathUtils.lerp(tr.startX, tr.endX, eu);
    this.pos.z = T.MathUtils.lerp(tr.startZ, tr.endZ, eu);
    const arc = 4 * u * (1 - u) * tr.arcHeight;
    this.pos.y = T.MathUtils.lerp(tr.startY, tr.endY, eu) + arc;
    this.turnToward(tr.endX + tr.dirX * 0.4, tr.endZ + tr.dirZ * 0.4, dt, 7.5);
    if (u >= 1) {
      this.pos.y = this.sampleGround(this.pos.x, this.pos.z);
      this.traversal = null;
      this.traversalCooldown = 0.5;
      this.bestWpDist = Infinity;
      this.stallTimer = 0;
      const spd = resumeClipKey === 'carryWalk' ? 1.15 : resumeClipKey === 'run' ? 1.05 : 0.96;
      this.playAction(resumeClipKey, { loop: true, fade: 0.22, speed: spd });
    }
    return true;
  }

  stepAlongWaypoints(dt, targetSpeed, resumeClipKey = 'walk') {
    if (this.traversalCooldown > 0) this.traversalCooldown = Math.max(0, this.traversalCooldown - dt);
    if (this.traversal) {
      this.stepTraversal(dt, resumeClipKey);
      return false;
    }
    if (!this.waypoints.length) {
      this.curSpeed = Math.max(0, this.curSpeed - 4.0 * dt);
      return true;
    }

    let wp = this.waypoints[0];
    let dx = wp.x - this.pos.x;
    let dz = wp.z - this.pos.z;
    let dist = Math.hypot(dx, dz);
    const isFinal = this.waypoints.length === 1;
    // Pure-pursuit corner rounding on intermediate outdoor waypoints prevents stiff snapping.
    const reachRadius = (!isFinal && wp.zone === 'ground') ? 0.44 : Math.max(0.14, targetSpeed * dt * 1.1);

    if (dist <= reachRadius) {
      if (isFinal) {
        this.pos.x = wp.x;
        this.pos.z = wp.z;
        this.smoothY(this.sampleGround(this.pos.x, this.pos.z), dt, 16);
      }
      if (wp.zone === 'deck' || wp.zone === 'bench' || wp.zone === 'steps_bottom') this.inGazebo = true;
      else if (wp.zone === 'steps_entry' || wp.zone === 'ground') this.inGazebo = false;
      this.waypoints.shift();
      this.bestWpDist = Infinity;
      this.stallTimer = 0;
      if (!this.waypoints.length) {
        this.curSpeed = 0;
        return true;
      }
      wp = this.waypoints[0];
      dx = wp.x - this.pos.x;
      dz = wp.z - this.pos.z;
      dist = Math.hypot(dx, dz);
    }

    const allowInside = this.inGazebo || wp.zone === 'deck' || wp.zone === 'bench' || wp.zone === 'steps_bottom';
    const dirX = dx / (dist || 1);
    const dirZ = dz / (dist || 1);
    const carryingBowl = !!(this.foodBowl && this.foodBowl.visible);

    // Smooth acceleration & gentle arrival deceleration.
    const arrivalCap = isFinal && dist < 0.9 ? Math.max(0.42, targetSpeed * (dist / 0.9)) : targetSpeed;
    const accel = arrivalCap > this.curSpeed ? 3.4 : 4.2;
    this.curSpeed += clamp(arrivalCap - this.curSpeed, -accel * dt, accel * dt);

    // Match stride playback rate to real ground velocity to prevent stiff foot-sliding.
    if (this.activeAction && this.activeKey === resumeClipKey) {
      const refSpeed = resumeClipKey === 'run' ? 2.25 : resumeClipKey === 'carryWalk' ? 1.55 : 1.25;
      this.activeAction.timeScale = clamp(this.curSpeed / refSpeed, 0.55, 1.35);
    }

    if (!allowInside && this.traversalCooldown <= 0) {
      const ob = detectObstacleAhead(this.pos, dirX, dirZ, this.obstacles, { lookAhead: 0.85 });
      if (ob) {
        const plan = planTraversal(this.pos, dirX, dirZ, ob, {
          rAtFn: this.rAtFn,
          isInsideGazebo: this.isInsideGazebo,
          gazeboNav: this.gazeboNav,
          obstacles: this.obstacles,
          groundHeightAt: this.groundHeightAt,
          walkableSurfaces: this.walkableSurfaces,
          carryingBowl
        });
        this.startTraversal(plan);
        return false;
      }
    }

    if (dist < this.bestWpDist - 0.015) {
      this.bestWpDist = dist;
      this.stallTimer = 0;
    } else {
      this.stallTimer += dt;
      if (this.stallTimer > 0.9 && wp.zone === 'ground') {
        const nearby = detectObstacleAhead(this.pos, dirX, dirZ, this.obstacles, { lookAhead: 1.15 });
        if (nearby && this.traversalCooldown <= 0) {
          const plan = planTraversal(this.pos, dirX, dirZ, nearby, {
            rAtFn: this.rAtFn,
            isInsideGazebo: this.isInsideGazebo,
            gazeboNav: this.gazeboNav,
            obstacles: this.obstacles,
            groundHeightAt: this.groundHeightAt,
            walkableSurfaces: this.walkableSurfaces,
            carryingBowl
          });
          this.startTraversal(plan);
          return false;
        }
        this.waypoints.shift();
        this.bestWpDist = Infinity;
        this.stallTimer = 0;
        return !this.waypoints.length;
      }
    }

    const res = resolveStepCollision(this.pos, wp.x, wp.z, dt, this.curSpeed, {
      obstacles: this.obstacles,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      gazeboNav: this.gazeboNav,
      inGazebo: allowInside
    });
    this.pos.x = res.x;
    this.pos.z = res.z;
    this.smoothY(this.sampleGround(this.pos.x, this.pos.z), dt, 12);
    this.turnToward(this.pos.x + res.dirX, this.pos.z + res.dirZ, dt, 6.2);
    return false;
  }

  reactToLightning() {
    if (!this.ready || this.lightningReactCooldown > 0) return false;
    this.lightningReactCooldown = 10.0;
    this.onSpeak?.('weather_thunder', { priority: true });
    if (!this.isBusyFeeding() && !this.traversal && this.state !== 'sitting' && this.state !== 'sitting_down' && this.state !== 'returning') {
      this.playAction('shrug', { loop: false, fade: 0.16, speed: 1.25 });
      this.state = 'weather_react';
      this.stateTimer = 1.65;
    }
    return true;
  }

  updateWeatherAwareness(weatherState, isNight, dt) {
    if (this.lightningReactCooldown > 0) {
      this.lightningReactCooldown = Math.max(0, this.lightningReactCooldown - dt);
    }
    const wId = weatherState?.id || 'clear';
    const rain = weatherState?.rain ?? 0;
    const prev = this.lastWeatherId;
    if (wId === prev) return;
    this.lastWeatherId = wId;

    const wasWet = prev === 'drizzle' || prev === 'rain' || prev === 'heavy' || prev === 'storm';
    if (wId === 'clear' && wasWet && !isNight) {
      this.onSpeak?.('weather_clear', { priority: false });
      if (this.state === 'sitting') this.stateTimer = Math.min(this.stateTimer, 1.8);
    } else if (wId === 'windy' && !this.inGazebo && !this.isBusyFeeding() && !this.traversal) {
      this.onSpeak?.('weather_windy', { priority: false });
      if (this.state === 'admire' || this.state === 'stroll' || this.state === 'inspect_water') {
        this.state = 'weather_react';
        this.stateTimer = 2.6;
        this.playAction('balance', { loop: true, fade: 0.28, speed: 0.9 });
      }
    } else if ((wId === 'drizzle' || wId === 'rain' || wId === 'heavy' || wId === 'storm' || (weatherState?.lightning ?? 0) > 0.35 || rain >= 0.15) && !this.hasUmbrella) {
      const reason = wId === 'storm' || (weatherState?.lightning ?? 0) > 0.35
        ? 'storm'
        : rain >= 0.42 || wId === 'rain' || wId === 'heavy'
          ? 'rain'
          : 'drizzle';
      if (!this.inGazebo && this.state !== 'returning') {
        this.startReturnToGazebo(reason);
      } else if (this.inGazebo && reason === 'storm') {
        this.onSpeak?.('weather_storm', { priority: true });
      }
    }
  }

  requestFeed(targetWater, onDeliver) {
    if (this.failed) return false;
    const target = targetWater || { x: (this.rng() - 0.5) * 1.6, z: (this.rng() - 0.5) * 1.1 };
    if (!this.ready) {
      this.queuedFeed = { target, onDeliver };
      return true;
    }
    if (this.state === 'feeding' && !this.feedThrown) {
      this.targetWater = target;
      this.onDeliver = onDeliver;
      return true;
    }
    if (this.state === 'feeding' && this.feedThrown) {
      this.queuedFeed = { target, onDeliver };
      return true;
    }
    this.startFeedSequence(target, onDeliver);
    return true;
  }

  getStatusLabel() {
    if (this.failed) return 'Nonaktif';
    if (!this.ready) return 'Memuat Lin...';
    const labels = {
      sitting: 'Duduk di gubuk',
      sitting_down: 'Duduk di gubuk',
      standing_up: 'Berdiri',
      lying_down: 'Rebahan',
      sleeping: 'Tidur di gubuk',
      waking_up: 'Bangun tidur',
      walk_to_feed: 'Menuju kolam (pakan)',
      feeding: 'Memberi pakan',
      walk_to_spot: 'Berjalan di taman',
      stroll: 'Jalan tepi kolam',
      admire: 'Menikmati kolam',
      inspect_water: 'Memeriksa air',
      stretch: 'Peregangan',
      talk_fish: 'Mengobrol ke ikan',
      wildlife_greet: 'Menyapa satwa',
      dance: 'Menari',
      wave: 'Melambai',
      weather_react: this.lastWeatherId === 'windy' ? 'Menahan angin' : 'Terkejut petir',
      returning: (this.shelterMode === 'storm' || this.shelterMode === 'rain' || this.shelterMode === 'drizzle') && !this.hasUmbrella ? 'Lari berteduh' : this.sleepAfterReturn ? 'Pulang tidur' : 'Ke gubuk'
    };
    const base = labels[this.state] || 'Aktif';
    return this.hasUmbrella ? `${base} · Payung` : base;
  }

  beginLyingDown(isBedtime = false) {
    this.equipUmbrella(false);
    const sp = this.gazeboAnchors?.sleepSpot || this.gazeboAnchors?.benchSeat;
    if (sp) {
      this.pos.set(sp.x, this.gazeboAnchors.deckY, sp.z);
    }
    this.yaw = this.gazeboAnchors?.sleepYaw ?? this.gazeboAnchors?.facingYaw ?? 0;
    this.inGazebo = true;
    this.curSpeed = 0;
    this.sleepAfterReturn = false;
    this.state = 'lying_down';
    const dur = this.playAction('lieDown', { loop: false, fade: 0.28, speed: 1.0, clampEnd: true });
    this.stateTimer = Math.min(dur, 2.5);
    this.onSpeak?.('night_sleep', { priority: true });
    this.lastScenario = 'sleep';
    void isBedtime;
  }

  beginWakingUp(nextCommand = null, fast = false) {
    if (nextCommand) this.pendingCommand = nextCommand;
    this.manualSleep = false;
    this.curSpeed = 0;
    this.state = 'waking_up';
    const dur = this.playAction('wakeUp', { loop: false, fade: 0.24, speed: fast ? 1.45 : 1.0, clampEnd: true });
    this.stateTimer = Math.min(dur, fast ? 1.55 : 2.1);
    if (!nextCommand) this.onSpeak?.('wake_up', { priority: false });
  }

  startDance() {
    this.pendingSpotScenario = null;
    this.shelterMode = null;
    this.sleepAfterReturn = false;
    this.lastScenario = 'dance';
    if (this.inGazebo) {
      if (isRainingWeather(this.currentWeather)) this.equipUmbrella(true, true);
      const ang = (this.rng() - 0.5) * 0.8 + 1.25;
      const lawn = computeShoreSpot(Math.cos(ang) * 6.0, Math.sin(ang) * 4.5, {
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        gazeboNav: this.gazeboNav,
        obstacles: this.obstacles,
        ratio: 1.38
      });
      this.pendingSpotScenario = 'dance';
      this.setWaypoints(buildDryPath(this.pos, lawn, {
        gazeboAnchors: this.gazeboAnchors,
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        obstacles: this.obstacles,
        exitGazebo: true,
        enterGazebo: false
      }));
      this.state = 'walk_to_spot';
      this.playAction('walk', { loop: true, fade: 0.24, speed: 1.05 });
      return;
    }
    this.state = 'dance';
    this.danceSwitched = false;
    this.stateTimer = 5.8;
    this.curSpeed = 0;
    this.playAction('dance', { loop: true, fade: 0.24, speed: 1.0 });
    this.onSpeak?.('dance', { priority: true });
  }

  commandAction(action) {
    if (!this.ready || this.failed) return false;
    this.traversal = null;
    if (action === 'sleep') {
      this.userCommandOverrideTimer = 0;
      this.manualSleep = true;
      this.targetWater = null;
      this.pendingCommand = null;
      this.setBowlVisible(false);
      if (this.state === 'sleeping' || this.state === 'lying_down') return true;
      if (this.inGazebo) {
        this.beginLyingDown(false);
      } else {
        this.startReturnToGazebo(null, { sleepOnArrive: true });
      }
      return true;
    }

    // All non-sleep commands wake Lin up if she is currently sleeping/lying down.
    this.manualSleep = false;
    this.sleepAfterReturn = false;
    this.userCommandOverrideTimer = (action === 'rest' || action === 'auto') ? 0 : 45;

    if (this.state === 'sleeping' || this.state === 'lying_down') {
      this.beginWakingUp(action, true);
      return true;
    }
    if (this.state === 'waking_up') {
      this.pendingCommand = action;
      return true;
    }

    if (action === 'rest') {
      this.setBowlVisible(false);
      this.targetWater = null;
      if (this.inGazebo) {
        if (this.state === 'sitting' || this.state === 'sitting_down') return true;
        this.state = 'sitting_down';
        this.pos.set(
          this.gazeboAnchors.benchSeat.x,
          this.gazeboAnchors.deckY,
          this.gazeboAnchors.benchSeat.z
        );
        const dur = this.playAction('sitDown', { loop: false, fade: 0.22, speed: 1.15, clampEnd: true });
        this.stateTimer = Math.min(dur, 1.9);
        return true;
      }
      this.startReturnToGazebo(null, { sleepOnArrive: false });
      return true;
    }
    if (action === 'wave') {
      if (this.state === 'sitting' || this.state === 'sitting_down') {
        this.pendingCommand = 'wave';
        this.state = 'standing_up';
        const dur = this.playAction('standUp', { loop: false, fade: 0.2, speed: 1.35, clampEnd: true });
        this.stateTimer = Math.min(dur, 1.45);
        return true;
      }
      if (this.state === 'standing_up') {
        this.pendingCommand = 'wave';
        return true;
      }
      return this.handleTouch();
    }
    if (action === 'dance' || action === 'stroll' || action === 'inspect' || action === 'stretch' || action === 'auto') {
      this.setBowlVisible(false);
      this.targetWater = null;
      if (this.state === 'standing_up') {
        this.pendingCommand = action;
        return true;
      }
      if (this.state === 'sitting' || this.state === 'sitting_down') {
        this.pendingCommand = action;
        this.state = 'standing_up';
        const dur = this.playAction('standUp', { loop: false, fade: 0.2, speed: 1.35, clampEnd: true });
        this.stateTimer = Math.min(dur, 1.45);
        return true;
      }
      if (action === 'dance') this.startDance();
      else if (action === 'stroll') this.startStroll();
      else if (action === 'inspect') this.startAutonomousScenario('inspect_water');
      else if (action === 'stretch') this.startAutonomousScenario('stretch');
      else this.startAutonomousScenario();
      return true;
    }
    return false;
  }

  startFeedSequence(target, onDeliver) {
    this.targetWater = { x: target.x, z: target.z };
    this.pendingSpotScenario = null;
    this.pendingCommand = null;
    this.shelterMode = null;
    this.sleepAfterReturn = false;
    this.manualSleep = false;
    this.userCommandOverrideTimer = 45;
    this.onDeliver = onDeliver;
    this.feedThrown = false;
    this.setBowlVisible(true);
    this.lastScenario = 'feed';
    this.onSpeak?.('feed_start', { priority: true });

    if (this.state === 'sleeping' || this.state === 'lying_down') {
      this.beginWakingUp(null, true);
      return;
    }
    if (this.state === 'waking_up') return;
    if (this.state === 'sitting' || this.state === 'sitting_down') {
      this.state = 'standing_up';
      const dur = this.playAction('standUp', { loop: false, fade: 0.2, speed: 1.5, clampEnd: true });
      this.stateTimer = Math.min(dur, 1.35);
      return;
    }
    if (this.state === 'standing_up') return;
    this.beginWalkToFeed();
  }

  beginWalkToFeed() {
    if (this.inGazebo && isRainingWeather(this.currentWeather)) {
      this.equipUmbrella(true, true);
    }
    const shore = computeShoreSpot(this.targetWater.x, this.targetWater.z, {
      rimFn: this.rimFn,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      gazeboNav: this.gazeboNav,
      obstacles: this.obstacles,
      ratio: 1.18
    });
    this.setWaypoints(buildDryPath(this.pos, shore, {
      gazeboAnchors: this.gazeboAnchors,
      rimFn: this.rimFn,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      obstacles: this.obstacles,
      exitGazebo: this.inGazebo,
      enterGazebo: false
    }));
    this.state = 'walk_to_feed';
    this.playAction('carryWalk', { loop: true, fade: 0.22, speed: 1.12 });
  }

  chooseNextScenario() {
    const wPos = this.getWildlifePos?.();
    const candidates = this.inGazebo
      ? ['stroll_admire', 'inspect_water', 'stretch']
      : ['stroll_admire', 'inspect_water', 'stretch', 'talk_fish'];
    if (wPos && !this.inGazebo) candidates.push('wildlife_greet');
    const filtered = candidates.filter(c => c !== this.lastScenario);
    const pool = filtered.length ? filtered : candidates;
    const pick = pool[Math.floor(this.rng() * pool.length)];
    this.lastScenario = pick;
    return pick;
  }

  startAutonomousScenario(scenario = null) {
    const kind = scenario || this.chooseNextScenario();
    this.shelterMode = null;

    if (kind === 'wildlife_greet') {
      const wPos = this.getWildlifePos?.();
      if (wPos) {
        this.wildlifeTarget = wPos;
        this.state = 'wildlife_greet';
        this.stateTimer = 3.2;
        this.playAction(this.rng() < 0.5 ? 'cheer' : 'wave', { loop: false, fade: 0.22, speed: 0.95 });
        this.onSpeak?.('wildlife_greet', { priority: false });
        return;
      }
    }

    if (kind === 'talk_fish' && !this.inGazebo && this.rAtFn && this.rAtFn(this.pos.x, this.pos.z) < 1.55) {
      this.state = 'talk_fish';
      this.stateTimer = 4.5 + this.rng() * 1.5;
      this.playAction('talk', { loop: true, fade: 0.25, speed: 1.0 });
      this.onSpeak?.('talk_fish', { priority: false });
      return;
    }

    if (kind === 'stretch') {
      const ang = this.rng() * PI * 2;
      const lawn = computeShoreSpot(Math.cos(ang) * 6.5, Math.sin(ang) * 5.0, {
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        gazeboNav: this.gazeboNav,
        obstacles: this.obstacles,
        ratio: 1.48
      });
      this.pendingSpotScenario = 'stretch';
      if (this.inGazebo && isRainingWeather(this.currentWeather)) {
        this.equipUmbrella(true, true);
      }
      this.setWaypoints(buildDryPath(this.pos, lawn, {
        gazeboAnchors: this.gazeboAnchors,
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        obstacles: this.obstacles,
        exitGazebo: this.inGazebo,
        enterGazebo: false
      }));
      this.state = 'walk_to_spot';
      this.playAction('walk', { loop: true, fade: 0.24, speed: 0.95 });
      return;
    }

    if (kind === 'inspect_water' || kind === 'talk_fish') {
      const angles = [0.22, 0.98, 1.85, 2.65, 3.45, 5.65];
      const ang = angles[Math.floor(this.rng() * angles.length)] + (this.rng() - 0.5) * 0.24;
      const [tx, tz] = this.rimFn ? this.rimFn(ang, 1.18) : [Math.cos(ang) * 5.1, Math.sin(ang) * 3.6];
      const spot = computeShoreSpot(tx, tz, {
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        gazeboNav: this.gazeboNav,
        obstacles: this.obstacles,
        ratio: 1.18
      });
      this.pendingSpotScenario = kind;
      if (this.inGazebo && isRainingWeather(this.currentWeather)) {
        this.equipUmbrella(true, true);
      }
      this.setWaypoints(buildDryPath(this.pos, spot, {
        gazeboAnchors: this.gazeboAnchors,
        rimFn: this.rimFn,
        rAtFn: this.rAtFn,
        isInsideGazebo: this.isInsideGazebo,
        obstacles: this.obstacles,
        exitGazebo: this.inGazebo,
        enterGazebo: false
      }));
      this.state = 'walk_to_spot';
      this.playAction('walk', { loop: true, fade: 0.24, speed: 0.95 });
      return;
    }

    this.startStroll();
  }

  startStroll() {
    const angles = [0.25, 0.95, 1.75, 2.55, 3.45, 5.65];
    const ang = angles[Math.floor(this.rng() * angles.length)] + (this.rng() - 0.5) * 0.25;
    const [tx, tz] = this.rimFn ? this.rimFn(ang, 1.24) : [Math.cos(ang) * 5.2, Math.sin(ang) * 3.8];
    const dest = computeShoreSpot(tx, tz, {
      rimFn: this.rimFn,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      gazeboNav: this.gazeboNav,
      obstacles: this.obstacles,
      ratio: 1.24
    });
    this.pendingSpotScenario = null;
    this.lastScenario = 'stroll_admire';
    if (this.inGazebo && isRainingWeather(this.currentWeather)) {
      this.equipUmbrella(true, true);
    }
    this.setWaypoints(buildDryPath(this.pos, dest, {
      gazeboAnchors: this.gazeboAnchors,
      rimFn: this.rimFn,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      obstacles: this.obstacles,
      exitGazebo: this.inGazebo,
      enterGazebo: false
    }));
    this.state = 'stroll';
    this.playAction('walk', { loop: true, fade: 0.25, speed: 0.92 });
  }

  startReturnToGazebo(shelterReason = null, { sleepOnArrive = false } = {}) {
    if (!this.gazeboAnchors) return;
    this.pendingSpotScenario = null;
    this.shelterMode = shelterReason === true ? 'rain' : (shelterReason || null);
    this.sleepAfterReturn = !!sleepOnArrive;
    this.lastScenario = sleepOnArrive ? 'sleep' : 'gazebo_rest';
    const dest = sleepOnArrive ? (this.gazeboAnchors.sleepSpot || this.gazeboAnchors.benchSeat) : this.gazeboAnchors.benchSeat;
    this.setWaypoints(buildDryPath(this.pos, dest, {
      gazeboAnchors: this.gazeboAnchors,
      rimFn: this.rimFn,
      rAtFn: this.rAtFn,
      isInsideGazebo: this.isInsideGazebo,
      obstacles: this.obstacles,
      exitGazebo: false,
      enterGazebo: true
    }));
    this.state = 'returning';
    if (this.shelterMode === 'storm' && !this.hasUmbrella) {
      this.onSpeak?.('weather_storm', { priority: true });
      this.playAction('run', { loop: true, fade: 0.2, speed: 1.08 });
    } else if ((this.shelterMode === 'rain' || this.shelterMode === 'drizzle') && !this.hasUmbrella) {
      this.onSpeak?.(this.shelterMode === 'drizzle' ? 'weather_drizzle' : 'rain_shelter', { priority: true });
      this.playAction('run', { loop: true, fade: 0.2, speed: 1.04 });
    } else if (this.shelterMode === 'night') {
      this.onSpeak?.('night_rest', { priority: false });
      this.playAction('walk', { loop: true, fade: 0.24, speed: 0.94 });
    } else {
      this.playAction('walk', { loop: true, fade: 0.25, speed: 0.94 });
    }
  }

  handleTouch() {
    if (!this.ready || this.isBusyFeeding()) return false;
    this.userCommandOverrideTimer = 45;
    this.onSpeak?.('wave_user', { priority: true });
    if (this.state === 'sitting' || this.state === 'sitting_down' || this.state === 'standing_up') {
      this.onWave?.();
      return true;
    }
    this.waveReturnState = this.inGazebo ? 'gazebo_sit' : 'admire';
    this.state = 'wave';
    const dur = this.playAction('wave', { loop: false, fade: 0.2, speed: 1.0, clampEnd: false });
    this.stateTimer = Math.max(1.5, dur);
    this.onWave?.();
    return true;
  }

  getThrowOrigin() {
    if (this.hasUmbrella && this.foodBowl?.visible) {
      return new T.Vector3(this.foodBowl.position.x, this.foodBowl.position.y + 0.08, this.foodBowl.position.z);
    }
    if (this.rightHand) {
      this.root?.updateMatrixWorld(true);
      this.rightHand.getWorldPosition(this.tmpHandPos);
      return this.tmpHandPos.clone();
    }
    return new T.Vector3(this.pos.x + Math.sin(this.yaw) * 0.35, this.pos.y + 1.18, this.pos.z + Math.cos(this.yaw) * 0.35);
  }

  update(dt, _time, weatherState = {}, isNight = false, paused = false, isBedtime = isNight) {
    if (!this.ready || paused) return;
    if (this.userCommandOverrideTimer > 0) {
      this.userCommandOverrideTimer = Math.max(0, this.userCommandOverrideTimer - dt);
    }
    const rain = weatherState?.rain ?? 0;
    const wId = weatherState?.id || (rain > 0.85 ? 'storm' : rain > 0.42 ? 'rain' : rain > 0.15 ? 'drizzle' : 'clear');
    this.currentWeather = { ...weatherState, id: wId, rain };
    const shelterReason = wId === 'storm' || (weatherState?.lightning ?? 0) > 0.35
      ? 'storm'
      : rain >= 0.42 || wId === 'rain' || wId === 'heavy'
        ? 'rain'
        : rain >= 0.15 || wId === 'drizzle'
          ? 'drizzle'
          : null;
    const isRaining = !!shelterReason;
    // User-triggered commands temporarily override automatic bedtime so actions always execute.
    const effectiveBedtime = isBedtime && this.userCommandOverrideTimer <= 0;
    // Only force-run back to gazebo when outdoors WITHOUT an umbrella.
    const needRunShelter = isRaining && !this.hasUmbrella && !this.inGazebo;
    const mustReturnNow = needRunShelter || effectiveBedtime;

    if (this.hasUmbrella && !isRaining) {
      this.dryTimer += dt;
      if (this.dryTimer >= 1.2) {
        this.equipUmbrella(false);
      }
    } else {
      this.dryTimer = 0;
    }

    this.updateWeatherAwareness(this.currentWeather, isNight, dt);
    this.mixer?.update(dt);
    this.applyHoldingArmPoses(dt, _time);

    const finishTick = () => {
      this.syncTransform();
      this.updateUmbrellaTransform(dt, this.currentWeather);
      this.updateFoodBowlTransform(dt);
    };

    if (this.state === 'sitting') {
      this.curSpeed = 0;
      this.yaw = this.gazeboAnchors.facingYaw;
      if (effectiveBedtime && !this.targetWater && !this.manualSleep) {
        this.beginLyingDown(true);
        finishTick();
        return;
      }
      this.stateTimer -= dt;
      const canVenture = !effectiveBedtime && (!isRaining || (wId !== 'storm' && this.rng() < 0.48));
      if (this.stateTimer <= 0 && canVenture) {
        this.targetWater = null;
        this.state = 'standing_up';
        const dur = this.playAction('standUp', { loop: false, fade: 0.24, speed: 1.1, clampEnd: true });
        this.stateTimer = Math.min(dur, 1.9);
      } else if (this.stateTimer <= 0) {
        this.stateTimer = 11 + this.rng() * 10;
        const key = shelterReason === 'storm' ? 'weather_storm' : isNight ? 'night_rest' : 'gazebo_rest';
        this.onSpeak?.(key, { priority: false });
      }
      finishTick();
      return;
    }

    if (this.state === 'lying_down') {
      this.curSpeed = 0;
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'sleeping';
        this.inGazebo = true;
        this.playAction('sleep', { loop: true, fade: 0.3 });
      }
      finishTick();
      return;
    }

    if (this.state === 'sleeping') {
      this.curSpeed = 0;
      if (!isBedtime && !this.manualSleep) {
        this.beginWakingUp(null, false);
      }
      finishTick();
      return;
    }

    if (this.state === 'waking_up') {
      this.curSpeed = 0;
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'idle';
        if (this.targetWater) {
          this.pendingCommand = null;
          this.beginWalkToFeed();
        } else if (this.pendingCommand) {
          const cmd = this.pendingCommand;
          this.pendingCommand = null;
          this.commandAction(cmd);
        } else if (shelterReason === 'storm') {
          this.state = 'sitting';
          this.stateTimer = 10;
          this.playAction('sitIdle', { loop: true, fade: 0.25 });
        } else {
          this.startAutonomousScenario();
        }
      }
      finishTick();
      return;
    }

    if (this.state === 'standing_up') {
      this.curSpeed = 0;
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        this.state = 'idle';
        if (this.targetWater) {
          this.pendingCommand = null;
          this.beginWalkToFeed();
        } else if (this.pendingCommand) {
          const cmd = this.pendingCommand;
          this.pendingCommand = null;
          this.commandAction(cmd);
        } else {
          this.startAutonomousScenario();
        }
      }
      finishTick();
      return;
    }

    if (this.state === 'sitting_down') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 4.0);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (effectiveBedtime || this.manualSleep) {
          this.beginLyingDown(effectiveBedtime);
        } else {
          this.state = 'sitting';
          this.inGazebo = true;
          this.shelterMode = null;
          this.stateTimer = 9 + this.rng() * 9;
          this.playAction('sitIdle', { loop: true, fade: 0.25 });
          const key = shelterReason === 'storm' ? 'weather_storm' : isNight ? 'night_rest' : 'gazebo_rest';
          this.onSpeak?.(key, { priority: false });
        }
      }
      finishTick();
      return;
    }

    if (this.state === 'dance') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 2.2);
      this.stateTimer -= dt;
      if (!this.danceSwitched && this.stateTimer < 2.9) {
        this.danceSwitched = true;
        this.playAction('danceAlt', { loop: true, fade: 0.28, speed: 1.0 });
      }
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stateTimer <= 0) {
        this.state = 'admire';
        this.stateTimer = 4.5 + this.rng() * 4.0;
        this.playAction('look', { loop: true, fade: 0.25 });
      }
      finishTick();
      return;
    }

    if (this.state === 'weather_react') {
      this.curSpeed = Math.max(0, this.curSpeed - 4 * dt);
      this.turnToward(0, 0, dt, 2.5);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (needRunShelter) this.startReturnToGazebo(shelterReason);
        else {
          this.state = 'admire';
          this.stateTimer = 4.5 + this.rng() * 4.0;
          this.playAction('look', { loop: true, fade: 0.25 });
        }
      }
      this.syncTransform();
      this.updateUmbrellaTransform(dt, this.currentWeather);
      return;
    }

    if (this.state === 'walk_to_feed') {
      if (this.stepAlongWaypoints(dt, 1.78, 'carryWalk')) {
        this.state = 'feeding';
        this.feedThrown = false;
        this.feedDur = this.playAction('toss', { loop: false, fade: 0.18, speed: 1.15, clampEnd: false });
        this.feedElapsed = 0;
        this.stateTimer = this.feedDur + 1.85;
      }
      finishTick();
      return;
    }

    if (this.state === 'feeding') {
      this.curSpeed = 0;
      if (this.targetWater) this.turnToward(this.targetWater.x, this.targetWater.z, dt, 6.2);
      this.feedElapsed += dt;
      this.stateTimer -= dt;
      if (!this.feedThrown && this.feedElapsed >= this.feedDur * 0.44) {
        this.feedThrown = true;
        this.onSpeak?.('feed_throw', { priority: true });
        const fromPos = this.getThrowOrigin();
        const target = this.targetWater || { x: 0, z: 0 };
        const deliver = this.onDeliver;
        this.onDeliver = null;
        this.onFeedThrow?.(fromPos, target, deliver);
      }
      if (this.feedThrown && this.feedElapsed >= this.feedDur && this.activeKey !== 'carryIdle') {
        this.playAction('carryIdle', { loop: true, fade: 0.24 });
      }
      if (this.stateTimer <= 0) {
        this.setBowlVisible(false);
        this.targetWater = null;
        if (this.queuedFeed) {
          const q = this.queuedFeed;
          this.queuedFeed = null;
          this.startFeedSequence(q.target, q.onDeliver);
        } else if (mustReturnNow) {
          this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
        } else {
          this.state = 'admire';
          this.stateTimer = 5.0 + this.rng() * 4.5;
          this.playAction('look', { loop: true, fade: 0.28 });
        }
      }
      finishTick();
      return;
    }

    if (this.state === 'walk_to_spot') {
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stepAlongWaypoints(dt, 1.24, 'walk')) {
        const nextKind = this.pendingSpotScenario;
        this.pendingSpotScenario = null;
        if (nextKind === 'inspect_water') {
          this.state = 'inspect_water';
          this.stateTimer = 5.2 + this.rng() * 2.0;
          this.playAction('crouch', { loop: true, fade: 0.26, speed: 1.0 });
          this.onSpeak?.('inspect_water', { priority: false });
        } else if (nextKind === 'stretch') {
          this.state = 'stretch';
          this.stretchSwitched = false;
          this.stateTimer = 5.2;
          this.playAction('stretch', { loop: true, fade: 0.25, speed: 1.0 });
          this.onSpeak?.('stretch', { priority: false });
        } else if (nextKind === 'talk_fish') {
          this.state = 'talk_fish';
          this.stateTimer = 4.6 + this.rng() * 1.4;
          this.playAction('talk', { loop: true, fade: 0.25, speed: 1.0 });
          this.onSpeak?.('talk_fish', { priority: false });
        } else if (nextKind === 'dance') {
          this.startDance();
        } else {
          this.state = 'admire';
          this.stateTimer = 5.5 + this.rng() * 5.0;
          this.playAction('look', { loop: true, fade: 0.28 });
        }
      }
      this.syncTransform();
      this.updateUmbrellaTransform(dt, this.currentWeather);
      return;
    }

    if (this.state === 'inspect_water' || this.state === 'talk_fish') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 3.0);
      this.stateTimer -= dt;
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stateTimer <= 0) {
        if (this.rng() < 0.52) this.startAutonomousScenario();
        else this.startReturnToGazebo(null);
      }
      finishTick();
      return;
    }

    if (this.state === 'stretch') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 2.0);
      this.stateTimer -= dt;
      if (!this.stretchSwitched && this.stateTimer < 2.6) {
        this.stretchSwitched = true;
        this.playAction('warmup', { loop: true, fade: 0.25, speed: 1.0 });
      }
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stateTimer <= 0) {
        if (this.rng() < 0.55) this.startAutonomousScenario();
        else this.startReturnToGazebo(null);
      }
      finishTick();
      return;
    }

    if (this.state === 'wildlife_greet') {
      this.curSpeed = 0;
      if (this.wildlifeTarget) this.turnToward(this.wildlifeTarget.x, this.wildlifeTarget.z, dt, 4.5);
      this.stateTimer -= dt;
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stateTimer <= 0) {
        this.wildlifeTarget = null;
        this.state = 'admire';
        this.stateTimer = 4.5 + this.rng() * 4.0;
        this.playAction('look', { loop: true, fade: 0.25 });
      }
      finishTick();
      return;
    }

    if (this.state === 'stroll') {
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stepAlongWaypoints(dt, 1.18, 'walk')) {
        this.state = 'admire';
        this.stateTimer = 6.0 + this.rng() * 6.0;
        this.playAction(this.rng() < 0.65 ? 'look' : 'idle', { loop: true, fade: 0.28 });
        this.onSpeak?.('stroll_admire', { priority: false });
      }
      finishTick();
      return;
    }

    if (this.state === 'admire') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 2.2);
      this.stateTimer -= dt;
      if (mustReturnNow) {
        this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
      } else if (this.stateTimer <= 0) {
        if (this.rng() < 0.62) this.startAutonomousScenario();
        else this.startReturnToGazebo(null);
      }
      finishTick();
      return;
    }

    if (this.state === 'returning') {
      const fastShelter = (this.shelterMode === 'rain' || this.shelterMode === 'storm' || this.shelterMode === 'drizzle') && !this.hasUmbrella;
      const spd = fastShelter ? 2.35 : 1.24;
      const clipKey = fastShelter ? 'run' : 'walk';
      if (this.stepAlongWaypoints(dt, spd, clipKey)) {
        this.inGazebo = true;
        this.equipUmbrella(false);
        this.shelterMode = null;
        if (this.sleepAfterReturn || effectiveBedtime || this.manualSleep) {
          this.beginLyingDown(effectiveBedtime);
        } else {
          this.state = 'sitting_down';
          this.pos.set(
            this.gazeboAnchors.benchSeat.x,
            this.gazeboAnchors.deckY,
            this.gazeboAnchors.benchSeat.z
          );
          const dur = this.playAction('sitDown', { loop: false, fade: 0.22, speed: 1.15, clampEnd: true });
          this.stateTimer = Math.min(dur, 1.9);
        }
      }
      finishTick();
      return;
    }

    if (this.state === 'wave') {
      this.curSpeed = 0;
      this.turnToward(0, 0, dt, 4.5);
      this.stateTimer -= dt;
      if (this.stateTimer <= 0) {
        if (mustReturnNow) this.startReturnToGazebo(needRunShelter ? shelterReason : 'night', { sleepOnArrive: effectiveBedtime });
        else if (this.waveReturnState === 'gazebo_sit' && this.inGazebo) {
          this.state = 'sitting_down';
          this.pos.set(
            this.gazeboAnchors.benchSeat.x,
            this.gazeboAnchors.deckY,
            this.gazeboAnchors.benchSeat.z
          );
          const dur = this.playAction('sitDown', { loop: false, fade: 0.22, speed: 1.15, clampEnd: true });
          this.stateTimer = Math.min(dur, 1.9);
        } else {
          this.state = this.waveReturnState || 'admire';
          this.stateTimer = 4.5 + this.rng() * 4.0;
          this.playAction('look', { loop: true, fade: 0.25 });
        }
      }
      finishTick();
    }
  }
}
