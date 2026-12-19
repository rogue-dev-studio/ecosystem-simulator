import * as T from '../vendor/three.module.js';
import { GLTFLoader } from '../vendor/GLTFLoader.js';
import { clone as cloneSkeleton } from '../vendor/SkeletonUtils.js';
import { seeded } from './sim.js';
import { computeWildlifeAvailability } from './effects.js';

const TAU = Math.PI * 2;
const randRange = (rng, a, b) => a + rng() * (b - a);

function tagWildlife(group, kind, index) {
  group.userData.wildlife = { kind, index };
  group.traverse(o => {
    if (o.isMesh) {
      o.userData.wildlife = { kind, index };
    }
  });
}

function addSelectionTarget(group, radius) {
  const target = new T.Mesh(
    new T.SphereGeometry(radius, 8, 6),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0, colorWrite: false, depthWrite: false, side: T.DoubleSide })
  );
  target.name = 'WildlifeSelectionTarget';
  target.userData.wildlife = group.userData.wildlife;
  group.add(target);
}

function pickClip(clips = [], patterns = []) {
  for (const pattern of patterns) {
    const clip = clips.find(item => item.name.trim().toLowerCase() === pattern.toLowerCase());
    if (clip) return clip;
  }
  for (const pattern of patterns) {
    const clip = clips.find(item => item.name.toLowerCase().includes(pattern.toLowerCase()));
    if (clip) return clip;
  }
  return null;
}

function makeButterflyWingGeo(side) {
  const s = new T.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(side * 0.04, 0.06, side * 0.14, 0.08, side * 0.16, 0.01);
  s.bezierCurveTo(side * 0.14, -0.05, side * 0.09, -0.08, side * 0.04, -0.09);
  s.bezierCurveTo(side * 0.01, -0.06, 0, -0.03, 0, 0);
  const g = new T.ShapeGeometry(s, 8);
  g.rotateX(-Math.PI / 2);
  return g;
}

function createButterfly(primaryHex, edgeHex, index) {
  const group = new T.Group();
  const bodyMat = new T.MeshStandardMaterial({ color: edgeHex, roughness: 0.7 });
  const body = new T.Mesh(new T.CapsuleGeometry(0.011, 0.075, 4, 6), bodyMat);
  body.rotation.x = Math.PI / 2;
  group.add(body);

  const wingMat = new T.MeshStandardMaterial({
    color: primaryHex,
    emissive: primaryHex,
    emissiveIntensity: 0.14,
    roughness: 0.55,
    side: T.DoubleSide
  });
  const rimMat = new T.MeshStandardMaterial({ color: edgeHex, roughness: 0.65, side: T.DoubleSide });

  const leftPivot = new T.Group();
  const rightPivot = new T.Group();
  const lWing = new T.Mesh(makeButterflyWingGeo(-1), wingMat);
  const rWing = new T.Mesh(makeButterflyWingGeo(1), wingMat);
  const lTip = new T.Mesh(new T.CircleGeometry(0.036, 7), rimMat);
  lTip.rotation.x = -Math.PI / 2;
  lTip.position.set(-0.105, 0.002, 0.01);
  const rTip = lTip.clone();
  rTip.position.x = 0.105;

  leftPivot.add(lWing, lTip);
  rightPivot.add(rWing, rTip);
  group.add(leftPivot, rightPivot);
  group.scale.setScalar(1.35);
  group.rotation.order = 'YXZ';
  tagWildlife(group, 'butterfly', index);
  addSelectionTarget(group, 0.22);
  return { group, leftPivot, rightPivot };
}

function createDragonfly(colorHex, index) {
  const group = new T.Group();
  const bodyMat = new T.MeshPhysicalMaterial({ color: colorHex, roughness: 0.25, metalness: 0.55, clearcoat: 0.85 });
  const abdomen = new T.Mesh(new T.CylinderGeometry(0.007, 0.012, 0.23, 6), bodyMat);
  abdomen.rotation.x = Math.PI / 2;
  abdomen.position.z = -0.09;
  const thorax = new T.Mesh(new T.SphereGeometry(0.022, 8, 6), bodyMat);
  thorax.scale.set(0.9, 0.85, 1.3);
  const head = new T.Mesh(new T.SphereGeometry(0.017, 7, 6), bodyMat);
  head.position.z = 0.04;
  group.add(abdomen, thorax, head);

  const wingMat = new T.MeshPhysicalMaterial({
    color: '#dff6ff',
    transparent: true,
    opacity: 0.58,
    roughness: 0.12,
    side: T.DoubleSide,
    depthWrite: false
  });
  const wingGeo = new T.PlaneGeometry(0.18, 0.034);
  const wings = [];
  for (const side of [-1, 1]) {
    for (const zOff of [0.01, -0.022]) {
      const pivot = new T.Group();
      pivot.position.set(side * 0.01, 0.012, zOff);
      const w = new T.Mesh(wingGeo, wingMat);
      w.position.x = side * 0.09;
      w.rotation.x = -Math.PI / 2;
      pivot.add(w);
      group.add(pivot);
      wings.push({ pivot, side });
    }
  }
  group.scale.setScalar(1.25);
  group.rotation.order = 'YXZ';
  tagWildlife(group, 'dragonfly', index);
  addSelectionTarget(group, 0.24);
  return { group, wings };
}

function createBird(backHex, breastHex, index) {
  const group = new T.Group();
  const backMat = new T.MeshStandardMaterial({ color: backHex, roughness: 0.72 });
  const breastMat = new T.MeshStandardMaterial({ color: breastHex, roughness: 0.78 });
  const beakMat = new T.MeshStandardMaterial({ color: '#c48f3d', roughness: 0.55 });
  const legMat = new T.MeshStandardMaterial({ color: '#5c4a39', roughness: 0.8 });
  const eyeMat = new T.MeshBasicMaterial({ color: '#141714' });

  const body = new T.Mesh(new T.SphereGeometry(0.08, 10, 8), backMat);
  body.scale.set(0.82, 0.78, 1.45);
  const breast = new T.Mesh(new T.SphereGeometry(0.068, 9, 7), breastMat);
  breast.position.set(0, -0.018, 0.02);
  breast.scale.set(0.8, 0.72, 1.15);

  const tailGroup = new T.Group();
  tailGroup.position.set(0, 0.01, -0.09);
  const tail = new T.Mesh(new T.ConeGeometry(0.045, 0.13, 5), backMat);
  tail.rotation.x = -Math.PI * 0.55;
  tail.scale.set(1.2, 1, 0.25);
  tail.position.set(0, 0.01, -0.05);
  tailGroup.add(tail);

  const headGroup = new T.Group();
  headGroup.position.set(0, 0.052, 0.092);
  const head = new T.Mesh(new T.SphereGeometry(0.052, 9, 7), backMat);
  const beak = new T.Mesh(new T.ConeGeometry(0.015, 0.052, 6), beakMat);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.004, 0.063);
  for (const side of [-1, 1]) {
    const eye = new T.Mesh(new T.SphereGeometry(0.009, 6, 5), eyeMat);
    eye.position.set(side * 0.036, 0.012, 0.032);
    headGroup.add(eye);
  }
  headGroup.add(head, beak);

  // Extended flying wings (shown while flying / leaving / landing flare).
  const spreadWings = new T.Group();
  const leftWing = new T.Group();
  const rightWing = new T.Group();
  const wingGeo = new T.BoxGeometry(0.22, 0.012, 0.095);
  const lw = new T.Mesh(wingGeo, backMat);
  lw.position.set(-0.11, 0, -0.01);
  const rw = new T.Mesh(wingGeo, backMat);
  rw.position.set(0.11, 0, -0.01);
  leftWing.position.set(-0.045, 0.025, 0.01);
  rightWing.position.set(0.045, 0.025, 0.01);
  leftWing.add(lw);
  rightWing.add(rw);
  spreadWings.add(leftWing, rightWing);

  // Sleek folded wings tucked along the body flanks (shown ONLY when perched).
  const foldedWings = new T.Group();
  const fGeo = new T.SphereGeometry(0.055, 8, 6);
  for (const side of [-1, 1]) {
    const fw = new T.Mesh(fGeo, backMat);
    fw.scale.set(0.32, 0.72, 1.55);
    fw.position.set(side * 0.056, 0.008, -0.018);
    fw.rotation.set(0.12, side * 0.14, 0);
    foldedWings.add(fw);
  }
  foldedWings.visible = false;

  // Slender perched legs extending downward to rest flush on rocks.
  const legsGroup = new T.Group();
  for (const side of [-1, 1]) {
    const leg = new T.Mesh(new T.CylinderGeometry(0.0055, 0.005, 0.072, 5), legMat);
    leg.position.set(side * 0.024, -0.068, 0.005);
    const foot = new T.Mesh(new T.BoxGeometry(0.018, 0.006, 0.036), legMat);
    foot.position.set(side * 0.024, -0.104, 0.014);
    legsGroup.add(leg, foot);
  }
  legsGroup.visible = false;

  group.add(body, breast, tailGroup, headGroup, spreadWings, foldedWings, legsGroup);
  group.traverse(o => {
    if (o.isMesh) o.castShadow = true;
  });
  group.scale.setScalar(1.22);
  group.rotation.order = 'YXZ';
  tagWildlife(group, 'bird', index);
  addSelectionTarget(group, 0.19);
  return { group, headGroup, tailGroup, spreadWings, foldedWings, legsGroup, leftWing, rightWing };
}

function createFrog(index) {
  const group = new T.Group();
  const skinMat = new T.MeshPhysicalMaterial({ color: '#4f7d3a', roughness: 0.36, clearcoat: 0.55 });
  const throatMat = new T.MeshPhysicalMaterial({ color: '#b7c97e', roughness: 0.42, clearcoat: 0.35 });
  const eyeMat = new T.MeshStandardMaterial({ color: '#d8b44c', roughness: 0.2 });
  const pupilMat = new T.MeshBasicMaterial({ color: '#141714' });

  const body = new T.Mesh(new T.SphereGeometry(0.068, 10, 8), skinMat);
  body.scale.set(1.05, 0.68, 1.22);
  body.position.y = 0.04;
  const throat = new T.Mesh(new T.SphereGeometry(0.042, 8, 6), throatMat);
  throat.position.set(0, 0.028, 0.045);
  throat.scale.set(0.95, 0.62, 0.85);
  group.add(body, throat);

  const hindPivots = [];
  for (const side of [-1, 1]) {
    const hindPivot = new T.Group();
    hindPivot.position.set(side * 0.048, 0.028, -0.025);
    const leg = new T.Mesh(new T.SphereGeometry(0.036, 7, 6), skinMat);
    leg.scale.set(0.72, 0.52, 1.38);
    leg.position.set(side * 0.012, -0.002, -0.018);
    hindPivot.add(leg);
    group.add(hindPivot);
    hindPivots.push(hindPivot);

    const arm = new T.Mesh(new T.CylinderGeometry(0.008, 0.01, 0.055, 5), skinMat);
    arm.position.set(side * 0.048, 0.022, 0.048);
    arm.rotation.set(0.55, 0, -side * 0.4);
    const eye = new T.Mesh(new T.SphereGeometry(0.018, 7, 6), eyeMat);
    eye.position.set(side * 0.033, 0.082, 0.046);
    const pupil = new T.Mesh(new T.SphereGeometry(0.009, 6, 5), pupilMat);
    pupil.position.set(side * 0.036, 0.084, 0.06);
    group.add(arm, eye, pupil);
  }
  group.traverse(o => {
    if (o.isMesh) o.castShadow = true;
  });
  group.scale.setScalar(1.2);
  group.rotation.order = 'YXZ';
  tagWildlife(group, 'frog', index);
  addSelectionTarget(group, 0.19);
  return { group, throat, hindPivots };
}

function createFirefly(index) {
  const group = new T.Group();
  const bodyMat = new T.MeshStandardMaterial({ color: '#383d25', roughness: 0.6 });
  const glowMat = new T.MeshBasicMaterial({ color: '#dfff8f', toneMapped: false });
  const body = new T.Mesh(new T.SphereGeometry(0.027, 8, 6), bodyMat);
  body.scale.set(0.72, 0.72, 1.35);
  const lantern = new T.Mesh(new T.SphereGeometry(0.018, 8, 6), glowMat);
  lantern.position.set(0, -0.01, -0.024);
  const glow = new T.PointLight('#dfff8f', 0.7, 1.6, 2);
  glow.position.copy(lantern.position);
  group.add(body, lantern, glow);
  group.scale.setScalar(1.2);
  tagWildlife(group, 'firefly', index);
  addSelectionTarget(group, 0.15);
  return { group, glow };
}

export class WildlifeSystem {
  constructor(scene, { pads = [], flowers = [], cattails = [], perchRocks = [], treePerches = [], gazeboPerches = [], shrubPerches = [], rimFn, rAtFn, spawnRipple, spawnSplash, onEvent } = {}) {
    this.scene = scene;
    this.pads = pads;
    this.flowers = flowers;
    this.cattails = cattails;
    this.perchRocks = perchRocks;
    this.treePerches = treePerches;
    this.gazeboPerches = gazeboPerches;
    this.shrubPerches = shrubPerches;
    this.lowGazeboPerches = gazeboPerches.filter(p => p.low);
    this.lowTreePerches = treePerches.filter(p => p.topY < 2.3);
    this.rimFn = rimFn || (t => [Math.cos(t) * 4.4, Math.sin(t) * 3.0]);
    this.rAtFn = rAtFn || ((x, z) => Math.hypot(x / 4.4, z / 3.0));
    this.spawnRipple = spawnRipple;
    this.spawnSplash = spawnSplash;
    this.onEvent = onEvent;
    this.rng = seeded(5581);
    this.tmpVec = new T.Vector3();
    this.tmpTip = new T.Vector3();

    const bfColors = [
      ['#f08a28', '#221d1a'],
      ['#f3dc76', '#383226'],
      ['#5bb6e8', '#1f3045']
    ];
    this.butterflies = bfColors.map(([c1, c2], i) => {
      const m = createButterfly(c1, c2, i);
      m.group.visible = false;
      scene.add(m.group);
      return {
        ...m,
        index: i,
        state: 'away',
        timer: randRange(this.rng, i === 0 ? 1.5 : 5, 11 + i * 3),
        pos: new T.Vector3(9, 1.5, 9),
        target: new T.Vector3(0, 0.8, 0),
        perch: null,
        phase: this.rng() * TAU,
        flapSpeed: randRange(this.rng, 11, 14)
      };
    });

    this.dragonflies = ['#2eb8a6', '#4a8fe0'].map((c, i) => {
      const m = createDragonfly(c, i);
      m.group.visible = false;
      scene.add(m.group);
      return {
        ...m,
        index: i,
        state: 'away',
        timer: randRange(this.rng, i === 0 ? 3.5 : 8, 15 + i * 4),
        pos: new T.Vector3(-8, 1.2, 8),
        target: new T.Vector3(0, 0.45, 0),
        hoverTimer: 0,
        perch: null,
        phase: this.rng() * TAU
      };
    });

    const birdColors = [
      ['#7b624d', '#d98952'],
      ['#367d8a', '#e3a259'],
      ['#547849', '#d9c66a']
    ];
    this.birds = birdColors.map(([c1, c2], i) => {
      const m = createBird(c1, c2, i);
      m.group.visible = false;
      scene.add(m.group);
      return {
        ...m,
        index: i,
        state: 'away',
        timer: randRange(this.rng, i === 0 ? 4.5 : 9 + i * 3, 14 + i * 6),
        pos: new T.Vector3(-12, 3.6, -7),
        target: new T.Vector3(0, 0.42, 0),
        perchRock: null,
        hopsLeft: 0,
        phase: this.rng() * TAU
      };
    });

    this.frogs = [0, 1].map(i => {
      const m = createFrog(i);
      m.group.visible = false;
      scene.add(m.group);
      return {
        ...m,
        index: i,
        state: 'hidden',
        timer: randRange(this.rng, i === 0 ? 2 : 7, 12 + i * 4),
        pos: new T.Vector3(0, 0.04, 0),
        hopStart: new T.Vector3(),
        hopEnd: new T.Vector3(),
        hopAge: 0,
        hopDur: 0.65,
        padIdx: -1,
        heading: this.rng() * TAU,
        phase: this.rng() * TAU
      };
    });

    this.fireflies = [0, 1, 2].map(i => {
      const m = createFirefly(i);
      m.group.visible = false;
      scene.add(m.group);
      return {
        ...m,
        index: i,
        state: 'away',
        timer: randRange(this.rng, 1.5 + i * 2, 5 + i * 3),
        pos: new T.Vector3(0, 0.7, 0),
        target: new T.Vector3(0, 0.7, 0),
        phase: this.rng() * TAU
      };
    });

    this.owl = null;
    this.loadOwl();
    this.loadWildlifeAssets();
  }

  loadWildlifeAssets() {
    this.loadSpeciesAsset('./assets/RogueButterfly-v1.0.glb', 'butterfly', this.butterflies, 0.42);
    this.loadSpeciesAsset('./assets/RogueDragonfly-v1.0.glb', 'dragonfly', this.dragonflies, 0.48);
    this.loadSpeciesAsset('./assets/RogueFirefly-v1.0.glb', 'firefly', this.fireflies, 0.16);
    this.loadSpeciesAsset('./assets/RogueMunia-v1.0.glb', 'bird', this.birds.filter((_, i) => i % 2 === 0), 0.34);
    this.loadSpeciesAsset('./assets/RogueSparrow-v1.0.glb', 'bird', this.birds.filter((_, i) => i % 2 === 1), 0.34);
  }

  loadSpeciesAsset(url, kind, actors, targetSize) {
    const loader = new GLTFLoader();
    loader.load(
      url,
      gltf => {
        for (const actor of actors) {
          const model = cloneSkeleton(gltf.scene);
          model.name = `${kind}-${actor.index}-model`;
          model.updateMatrixWorld(true);
          const bounds = new T.Box3().setFromObject(model);
          const size = bounds.getSize(new T.Vector3());
          const span = Math.max(size.x, size.y, size.z);
          if (!Number.isFinite(span) || span <= 0) {
            console.warn(`${url} tidak memiliki ukuran model yang valid.`);
            continue;
          }

          const center = bounds.getCenter(new T.Vector3());
          const scale = targetSize / span;
          model.scale.setScalar(scale);
          model.position.set(-center.x * scale, -bounds.min.y * scale, -center.z * scale);

          const group = new T.Group();
          group.name = `Wildlife-${kind}-${actor.index}`;
          group.add(model);
          group.visible = actor.group.visible;
          tagWildlife(group, kind, actor.index);
          addSelectionTarget(group, targetSize * 0.52);
          group.traverse(part => {
            if (!part.isMesh) return;
            part.castShadow = true;
            part.receiveShadow = true;
            if (part.isSkinnedMesh) part.frustumCulled = false;
          });
          if (actor.glow) {
            actor.glow.position.set(0, targetSize * 0.16, 0);
            group.add(actor.glow);
          }

          this.scene.remove(actor.group);
          actor.group = group;
          actor.asset = true;
          actor.mixer = new T.AnimationMixer(model);
          const actionFor = patterns => {
            const clip = pickClip(gltf.animations, patterns);
            return clip ? actor.mixer.clipAction(clip) : null;
          };
          actor.actions = {
            fly: actionFor(['Forward flight', 'Glide', 'Hover', 'Wing flap']),
            perch: actionFor(['Nectar feed', 'Perch', 'Perch grip', 'Idle']),
            leave: actionFor(['Takeoff', 'Forward flight', 'Glide', 'Wing flap'])
          };
          actor.activeAction = null;
          actor.group.position.copy(actor.pos);
          this.scene.add(group);
        }
      },
      undefined,
      error => console.warn(`Aset satwa gagal dimuat (${url}); model prosedural tetap digunakan.`, error)
    );
  }

  updateActorAnimation(actor, state, dt) {
    actor.mixer?.update(dt);
    if (!actor.asset) return;
    const key = state === 'perched' ? 'perch' : state === 'leaving' ? 'leave' : 'fly';
    const next = actor.actions?.[key];
    if (!next || actor.activeAction === next) return;
    next.reset();
    next.setLoop(key === 'leave' ? T.LoopOnce : T.LoopRepeat, key === 'leave' ? 1 : Infinity);
    next.clampWhenFinished = key === 'leave';
    if (actor.activeAction) actor.activeAction.crossFadeTo(next, 0.2, false);
    next.play();
    actor.activeAction = next;
  }

  loadOwl() {
    if (typeof fetch !== 'function' && typeof XMLHttpRequest === 'undefined') return;
    try {
      const loader = new GLTFLoader();
      loader.load(
        './assets/RogueOwl-v2.0.glb',
        gltf => {
          const root = gltf.scene;
          root.name = 'NightOwl';
          root.scale.setScalar(0.82);
          root.rotation.order = 'YXZ';
          root.visible = false;
          root.traverse(obj => {
            if (!obj.isMesh) return;
            obj.castShadow = true;
            obj.receiveShadow = true;
            if (obj.isSkinnedMesh) obj.frustumCulled = false;
          });
          tagWildlife(root, 'owl', 0);
          this.scene.add(root);

          const mixer = new T.AnimationMixer(root);
          const clips = gltf.animations || [];
          const findClip = name => clips.find(c => c.name.trim().toLowerCase() === name.toLowerCase()) || null;
          const map = {
            idle: 'Idle',
            blink: 'Blink',
            look: 'Look around',
            flap: 'Wing flap',
            takeoff: 'Takeoff',
            glide: 'Glide',
            landing: 'Landing',
            preen: 'Preen',
            perch: 'Perch grip',
            hoot: 'Hoot'
          };
          const actions = {};
          for (const [k, nm] of Object.entries(map)) {
            const c = findClip(nm);
            if (c) actions[k] = mixer.clipAction(c);
          }

          this.owl = {
            group: root,
            mixer,
            actions,
            activeAction: null,
            activeKey: null,
            state: 'away',
            pos: new T.Vector3(-12, 4.8, -8),
            target: new T.Vector3(0, 3.0, 0),
            perch: null,
            timer: 2.2,
            subTimer: 3.5,
            hopsLeft: 0,
            hootCooldown: 0,
            glideToggle: 0
          };
        },
        undefined,
        err => {
          console.warn('RogueOwl-v2.0.glb gagal dimuat:', err);
        }
      );
    } catch {
      // Ignore loader failure in non-browser environments.
    }
  }

  playOwlClip(key, { loop = true, fade = 0.25, speed = 1.0 } = {}) {
    const owl = this.owl;
    if (!owl) return 1.0;
    const next = owl.actions[key] || owl.actions.idle;
    if (!next) return 1.0;
    if (owl.activeAction === next && loop) {
      next.timeScale = speed;
      return next.getClip().duration / Math.max(0.1, speed);
    }
    next.reset();
    next.setLoop(loop ? T.LoopRepeat : T.LoopOnce, loop ? Infinity : 1);
    next.clampWhenFinished = !loop;
    next.timeScale = speed;
    if (owl.activeAction && owl.activeAction !== next) {
      owl.activeAction.crossFadeTo(next, fade, false);
    }
    next.play();
    owl.activeAction = next;
    owl.activeKey = key;
    return next.getClip().duration / Math.max(0.1, speed);
  }

  pickOwlPerch(exclude = null) {
    const highGazebo = this.gazeboPerches.filter(p => !p.low);
    const pool = [...this.treePerches, ...highGazebo];
    const fallback = pool.length ? pool : [...this.gazeboPerches, ...this.perchRocks];
    if (!fallback.length) return { x: 2.6, topY: 3.2, z: -6.2, kind: 'gazebo' };
    for (let i = 0; i < 6; i++) {
      const p = fallback[Math.floor(this.rng() * fallback.length)];
      if (!exclude || fallback.length === 1 || Math.hypot(p.x - exclude.x, p.z - exclude.z) > 0.6) {
        return { x: p.x, topY: p.topY, z: p.z, kind: p.kind || 'tree' };
      }
    }
    return fallback[0];
  }

  updateOwl(dt, _time, avail) {
    const owl = this.owl;
    if (!owl) return;
    owl.mixer.update(dt);
    if (owl.hootCooldown > 0) owl.hootCooldown = Math.max(0, owl.hootCooldown - dt);

    if (owl.state === 'away') {
      owl.group.visible = false;
      if (avail <= 0.05) return;
      owl.timer -= dt * avail;
      if (owl.timer <= 0) {
        owl.perch = this.pickOwlPerch();
        owl.hopsLeft = 2 + (this.rng() < 0.5 ? 1 : 0);
        owl.pos.copy(this.pickRimPoint(2.8, Math.max(4.4, owl.perch.topY + 1.8)));
        owl.target.set(owl.perch.x, owl.perch.topY, owl.perch.z);
        owl.state = 'flying';
        owl.glideToggle = 2.4;
        owl.group.visible = true;
        this.playOwlClip('flap', { loop: true, fade: 0.15, speed: 1.15 });
      }
      return;
    }

    if (avail <= 0.05 && owl.state !== 'leaving') {
      owl.state = 'leaving';
      owl.perch = null;
      owl.hopsLeft = 0;
      owl.target.copy(this.pickRimPoint(3.0, Math.max(4.8, owl.pos.y + 1.8)));
      this.playOwlClip('takeoff', { loop: false, fade: 0.2, speed: 1.1 });
      owl.glideToggle = 0.85;
    }

    if (owl.state === 'perched') {
      owl.timer -= dt;
      owl.subTimer -= dt;
      if (owl.subTimer <= 0) {
        const roll = this.rng();
        let next = 'look';
        if (roll < 0.28 && owl.hootCooldown <= 0 && owl.actions.hoot) {
          next = 'hoot';
          owl.hootCooldown = 14;
          this.onEvent?.('owl-hoot', { x: owl.pos.x, z: owl.pos.z });
        } else if (roll < 0.52 && owl.actions.preen) {
          next = 'preen';
        } else if (roll < 0.72 && owl.actions.blink) {
          next = 'blink';
        } else if (roll < 0.88 && owl.actions.look) {
          next = 'look';
        } else {
          next = 'idle';
        }
        const dur = this.playOwlClip(next, { loop: next === 'idle', fade: 0.28, speed: 1.0 });
        owl.subTimer = Math.max(3.2, dur + 0.6);
      }
      owl.group.position.copy(owl.pos);
      if (owl.timer <= 0) {
        owl.state = 'takeoff';
        const dur = this.playOwlClip('takeoff', { loop: false, fade: 0.2, speed: 1.15 });
        owl.subTimer = Math.min(dur, 1.05);
      }
      return;
    }

    if (owl.state === 'takeoff') {
      owl.subTimer -= dt;
      owl.pos.y += dt * 0.6;
      owl.group.position.copy(owl.pos);
      if (owl.subTimer <= 0) {
        if (owl.hopsLeft > 0 && avail > 0.1) {
          owl.hopsLeft -= 1;
          owl.perch = this.pickOwlPerch(owl.perch);
          owl.target.set(owl.perch.x, owl.perch.topY, owl.perch.z);
          owl.state = 'flying';
        } else {
          owl.state = 'leaving';
          owl.perch = null;
          owl.target.copy(this.pickRimPoint(3.0, Math.max(4.8, owl.pos.y + 1.8)));
        }
        owl.glideToggle = 2.0;
        this.playOwlClip('flap', { loop: true, fade: 0.22, speed: 1.1 });
      }
      return;
    }

    const toT = this.tmpVec.copy(owl.target).sub(owl.pos);
    const dist = toT.length();
    const isLanding = owl.state === 'flying' && dist < 1.25;
    const spd = owl.state === 'leaving' ? 3.2 : isLanding ? Math.max(0.95, dist * 1.4) : 2.55;

    if (dist < (owl.state === 'flying' ? 0.12 : 0.35)) {
      if (owl.state === 'leaving') {
        owl.state = 'away';
        owl.group.visible = false;
        owl.timer = randRange(this.rng, 10, 22);
        return;
      }
      owl.pos.copy(owl.target);
      owl.state = 'perched';
      owl.timer = randRange(this.rng, 12, 22);
      owl.subTimer = randRange(this.rng, 2.2, 4.2);
      owl.group.position.copy(owl.pos);
      owl.group.rotation.set(0, Math.atan2(-owl.pos.x, -owl.pos.z), 0);
      this.playOwlClip(owl.actions.perch ? 'perch' : 'idle', { loop: true, fade: 0.28, speed: 0.95 });
      if (owl.hootCooldown <= 0) {
        owl.hootCooldown = 14;
        this.onEvent?.('owl-hoot', { x: owl.pos.x, z: owl.pos.z });
      }
      return;
    }

    toT.normalize();
    owl.pos.addScaledVector(toT, spd * dt);
    owl.group.position.copy(owl.pos);
    owl.group.rotation.y = Math.atan2(toT.x, toT.z);
    owl.group.rotation.x = isLanding ? -0.18 : 0.08;

    if (isLanding && owl.actions.landing && owl.activeKey !== 'landing') {
      this.playOwlClip('landing', { loop: false, fade: 0.22, speed: 1.0 });
    } else if (!isLanding) {
      owl.glideToggle -= dt;
      if (owl.glideToggle <= 0) {
        const useGlide = owl.activeKey === 'flap' && owl.actions.glide;
        owl.glideToggle = useGlide ? randRange(this.rng, 1.8, 3.0) : randRange(this.rng, 1.4, 2.4);
        this.playOwlClip(useGlide ? 'glide' : 'flap', { loop: true, fade: 0.35, speed: useGlide ? 0.9 : 1.1 });
      }
    }
  }

  pickRandomPad() {
    if (!this.pads.length) return null;
    const idx = Math.floor(this.rng() * this.pads.length);
    return { idx, pad: this.pads[idx] };
  }

  pickButterflyPerch() {
    const opts = [];
    if (this.flowers.length) opts.push({ w: 0.45, fn: () => ({ kind: 'flower', idx: Math.floor(this.rng() * this.flowers.length) }) });
    if (this.pads.length) opts.push({ w: 0.28, fn: () => ({ kind: 'pad', idx: Math.floor(this.rng() * this.pads.length) }) });
    if (this.shrubPerches.length) opts.push({ w: 0.17, fn: () => ({ kind: 'shrub', idx: Math.floor(this.rng() * this.shrubPerches.length) }) });
    if (this.lowGazeboPerches.length) opts.push({ w: 0.10, fn: () => ({ kind: 'gazebo', idx: Math.floor(this.rng() * this.lowGazeboPerches.length) }) });
    if (!opts.length) return null;
    const total = opts.reduce((a, b) => a + b.w, 0);
    let r = this.rng() * total;
    for (const o of opts) {
      r -= o.w;
      if (r <= 0) return o.fn();
    }
    return opts[0].fn();
  }

  getButterflyPerchPos(perch, out) {
    if (!perch) return null;
    if (perch.kind === 'flower') {
      const fl = this.flowers[perch.idx];
      if (!fl) return null;
      return out.set(fl.x, fl.group.position.y + 0.095, fl.z);
    }
    if (perch.kind === 'shrub') {
      const sp = this.shrubPerches[perch.idx];
      if (!sp) return null;
      return out.set(sp.x, sp.topY + 0.025, sp.z);
    }
    if (perch.kind === 'gazebo') {
      const gp = this.lowGazeboPerches[perch.idx];
      if (!gp) return null;
      return out.set(gp.x, gp.topY + 0.025, gp.z);
    }
    const pad = this.pads[perch.idx];
    if (!pad) return null;
    return out.set(pad.x, pad.mesh.position.y + 0.024, pad.z);
  }

  pickDragonflyPerch() {
    const lowPool = [...this.lowGazeboPerches, ...this.lowTreePerches];
    const opts = [];
    if (this.cattails.length) opts.push({ w: 0.55, fn: () => ({ kind: 'cattail', idx: Math.floor(this.rng() * this.cattails.length) }) });
    if (this.pads.length) opts.push({ w: 0.30, fn: () => ({ kind: 'pad', idx: Math.floor(this.rng() * this.pads.length) }) });
    if (lowPool.length) opts.push({ w: 0.15, fn: () => {
      const p = lowPool[Math.floor(this.rng() * lowPool.length)];
      return { kind: 'fixed', pos: p };
    } });
    if (!opts.length) return null;
    const total = opts.reduce((a, b) => a + b.w, 0);
    let r = this.rng() * total;
    for (const o of opts) {
      r -= o.w;
      if (r <= 0) return o.fn();
    }
    return opts[0].fn();
  }

  getDragonflyPerchPos(perch, out) {
    if (!perch) return null;
    if (perch.kind === 'cattail') {
      const c = this.cattails[perch.idx];
      if (!c) return null;
      this.tmpTip.set(0, (c.localH ?? 0.65) + 0.09, 0);
      c.group.localToWorld(this.tmpTip);
      return out.copy(this.tmpTip);
    }
    if (perch.kind === 'fixed' && perch.pos) {
      return out.set(perch.pos.x, perch.pos.topY + 0.03, perch.pos.z);
    }
    const pad = this.pads[perch.idx];
    if (!pad) return null;
    return out.set(pad.x, pad.mesh.position.y + 0.024, pad.z);
  }

  pickBirdPerch(prevPerch = null) {
    const pools = [];
    if (this.treePerches.length) pools.push({ w: 0.48, list: this.treePerches });
    if (this.gazeboPerches.length) pools.push({ w: 0.22, list: this.gazeboPerches });
    if (this.perchRocks.length) pools.push({ w: 0.30, list: this.perchRocks });
    if (!pools.length) {
      const [x, z] = this.rimFn(this.rng() * TAU, 1.03);
      return { x, topY: 0.22, z, kind: 'rock' };
    }
    const total = pools.reduce((a, b) => a + b.w, 0);
    for (let attempt = 0; attempt < 6; attempt++) {
      let r = this.rng() * total;
      let chosen = pools[0].list;
      for (const p of pools) {
        r -= p.w;
        if (r <= 0) { chosen = p.list; break; }
      }
      const item = chosen[Math.floor(this.rng() * chosen.length)];
      if (!prevPerch || chosen.length === 1 || Math.hypot(item.x - prevPerch.x, item.z - prevPerch.z) > 0.25) {
        return { x: item.x, topY: item.topY, z: item.z, kind: item.kind || 'rock' };
      }
    }
    const fallback = pools[0].list[0];
    return { x: fallback.x, topY: fallback.topY, z: fallback.z, kind: fallback.kind || 'rock' };
  }

  pickBirdRock() {
    return this.pickBirdPerch();
  }

  pickRimPoint(ratio = 1.02, y = 0.32) {
    const [x, z] = this.rimFn(this.rng() * TAU, ratio);
    return new T.Vector3(x, y, z);
  }

  pickPondAirPoint(minY = 0.35, maxY = 1.15) {
    const [x, z] = this.rimFn(this.rng() * TAU, 0.25 + this.rng() * 0.85);
    return new T.Vector3(x, randRange(this.rng, minY, maxY), z);
  }

  update(dt, time, weatherState, isNight = false, paused = false) {
    if (paused) return;
    const avail = computeWildlifeAvailability(weatherState, isNight);
    this.updateButterflies(dt, time, avail.butterflies);
    this.updateDragonflies(dt, time, avail.dragonflies);
    this.updateBirds(dt, time, avail.birds);
    this.updateFireflies(dt, time, avail.fireflies ?? 0);
    this.updateFrogs(dt, time, avail.frogs);
    this.updateOwl(dt, time, avail.owl ?? 0);
  }

  updateButterflies(dt, time, avail) {
    for (const b of this.butterflies) {
      if (b.state === 'away') {
        b.group.visible = false;
        if (avail <= 0.05) continue;
        b.timer -= dt * avail;
        if (b.timer <= 0) {
          b.pos.copy(this.pickRimPoint(2.2, randRange(this.rng, 1.4, 2.2)));
          b.target.copy(this.pickPondAirPoint(0.45, 1.15));
          b.state = 'flying';
          b.perch = null;
          b.timer = randRange(this.rng, 4.5, 9.0);
          b.group.visible = true;
        }
        continue;
      }

      this.updateActorAnimation(b, b.state, dt);

      if (avail <= 0.05 && b.state !== 'leaving') {
        b.state = 'leaving';
        b.perch = null;
        b.target.copy(this.pickRimPoint(2.6, 2.8));
      }

      if (b.state === 'perched') {
        const anchor = this.getButterflyPerchPos(b.perch, this.tmpVec);
        if (anchor) b.pos.copy(anchor);
        b.timer -= dt;
        // Authentic upright folded V-pose with slow calm breathing pulse.
        const fold = 1.16 + Math.sin(time * 1.65 + b.phase) * 0.16;
        if (!b.asset) {
          b.leftPivot.rotation.z = -fold;
          b.rightPivot.rotation.z = fold;
        }
        b.group.rotation.x = -0.24;
        b.group.position.copy(b.pos);
        if (b.timer <= 0) {
          b.state = 'flying';
          b.perch = null;
          b.target.copy(this.pickPondAirPoint(0.55, 1.25));
          b.timer = randRange(this.rng, 3.5, 7.5);
        }
        continue;
      }

      if (b.state === 'approaching') {
        const anchor = this.getButterflyPerchPos(b.perch, this.tmpVec);
        if (!anchor) {
          b.state = 'flying';
          b.target.copy(this.pickPondAirPoint(0.45, 1.15));
          continue;
        }
        b.target.copy(anchor);
      }

      const toT = this.tmpVec.copy(b.target).sub(b.pos);
      const dist = toT.length();
      const spd = b.state === 'leaving' ? 2.1 : b.state === 'approaching' ? 0.85 : 1.05;
      if (dist < (b.state === 'approaching' ? 0.06 : 0.22)) {
        if (b.state === 'leaving') {
          b.state = 'away';
          b.group.visible = false;
          b.timer = randRange(this.rng, 8, 16);
          continue;
        }
        if (b.state === 'approaching') {
          b.pos.copy(b.target);
          b.state = 'perched';
          b.timer = randRange(this.rng, 3.0, 6.0);
          b.group.position.copy(b.pos);
          b.group.rotation.x = -0.24;
          continue;
        }
        b.timer -= 1.2;
        if (this.rng() < 0.55) {
          const perch = this.pickButterflyPerch();
          if (perch) {
            b.perch = perch;
            b.state = 'approaching';
            continue;
          }
        }
        if (b.timer <= 0) {
          b.state = 'leaving';
          b.target.copy(this.pickRimPoint(2.6, 2.4));
        } else {
          b.target.copy(this.pickPondAirPoint(0.45, 1.2));
        }
      } else {
        toT.normalize();
        const wobScale = b.state === 'approaching' ? Math.min(1, dist * 2) * 0.16 : 0.35;
        const wobX = Math.sin(time * 3.4 + b.phase) * 0.42;
        const wobY = Math.sin(time * 5.2 + b.phase) * 0.28;
        const wobZ = Math.cos(time * 2.9 + b.phase) * 0.42;
        b.pos.x += (toT.x * spd + wobX * wobScale) * dt;
        b.pos.y = Math.max(0.03, b.pos.y + (toT.y * spd + wobY * wobScale) * dt);
        b.pos.z += (toT.z * spd + wobZ * wobScale) * dt;
        b.group.rotation.y = Math.atan2(toT.x, toT.z);
        b.group.rotation.x = 0.08;
      }

      if (!b.asset) {
        const flap = Math.sin(time * b.flapSpeed + b.phase) * 0.94;
        b.leftPivot.rotation.z = -flap;
        b.rightPivot.rotation.z = flap;
      }
      b.group.position.copy(b.pos);
    }
  }

  updateDragonflies(dt, time, avail) {
    for (const d of this.dragonflies) {
      if (d.state === 'away') {
        d.group.visible = false;
        if (avail <= 0.05) continue;
        d.timer -= dt * avail;
        if (d.timer <= 0) {
          d.pos.copy(this.pickRimPoint(2.1, randRange(this.rng, 0.8, 1.4)));
          d.target.copy(this.pickPondAirPoint(0.28, 0.72));
          d.state = 'dart';
          d.perch = null;
          d.timer = randRange(this.rng, 5.5, 11);
          d.group.visible = true;
        }
        continue;
      }

      this.updateActorAnimation(d, d.state, dt);

      if (avail <= 0.05 && d.state !== 'leaving') {
        d.state = 'leaving';
        d.perch = null;
        d.target.copy(this.pickRimPoint(2.5, 1.9));
      }

      if (d.state === 'perched') {
        const anchor = this.getDragonflyPerchPos(d.perch, this.tmpVec);
        if (anchor) d.pos.copy(anchor);
        // Wings stop buzzing completely and rest still angled gently downward.
        if (!d.asset) for (const w of d.wings) w.pivot.rotation.z = w.side * -0.12;
        d.group.rotation.x = -0.2;
        d.group.position.copy(d.pos);
        d.hoverTimer -= dt;
        if (d.hoverTimer <= 0) {
          d.perch = null;
          d.state = d.timer <= 0 ? 'leaving' : 'dart';
          d.target.copy(d.state === 'leaving' ? this.pickRimPoint(2.5, 1.8) : this.pickPondAirPoint(0.28, 0.78));
        }
        continue;
      }

      if (!d.asset) {
        const buzz = Math.sin(time * 48 + d.phase) * 0.45;
        for (const w of d.wings) w.pivot.rotation.z = w.side * buzz;
      }
      d.group.rotation.x = 0;

      if (d.state === 'hover') {
        d.hoverTimer -= dt;
        d.pos.y += Math.sin(time * 6 + d.phase) * 0.05 * dt;
        if (d.hoverTimer <= 0) {
          if (d.timer > 0 && this.rng() < 0.48) {
            const perch = this.pickDragonflyPerch();
            if (perch) {
              d.perch = perch;
              d.state = 'approaching';
              continue;
            }
          }
          d.state = d.timer <= 0 ? 'leaving' : 'dart';
          d.target.copy(d.state === 'leaving' ? this.pickRimPoint(2.5, 1.8) : this.pickPondAirPoint(0.26, 0.75));
        }
        d.group.position.copy(d.pos);
        continue;
      }

      if (d.state === 'approaching') {
        const anchor = this.getDragonflyPerchPos(d.perch, this.tmpVec);
        if (!anchor) {
          d.state = 'dart';
          d.target.copy(this.pickPondAirPoint(0.28, 0.75));
          continue;
        }
        d.target.copy(anchor);
      }

      d.timer -= dt;
      const toT = this.tmpVec.copy(d.target).sub(d.pos);
      const dist = toT.length();
      const spd = d.state === 'leaving' ? 3.2 : d.state === 'approaching' ? 1.4 : 2.65;
      if (dist < (d.state === 'approaching' ? 0.06 : 0.24)) {
        if (d.state === 'leaving') {
          d.state = 'away';
          d.group.visible = false;
          d.timer = randRange(this.rng, 10, 20);
          continue;
        }
        if (d.state === 'approaching') {
          d.pos.copy(d.target);
          d.state = 'perched';
          d.hoverTimer = randRange(this.rng, 2.8, 5.5);
          d.group.position.copy(d.pos);
          continue;
        }
        d.state = 'hover';
        d.hoverTimer = randRange(this.rng, 1.0, 2.4);
      } else {
        toT.normalize();
        d.pos.addScaledVector(toT, spd * dt);
        d.group.rotation.y = Math.atan2(toT.x, toT.z);
      }
      d.group.position.copy(d.pos);
    }
  }

  updateBirds(dt, time, avail) {
    for (const b of this.birds) {
      if (b.state === 'away') {
        b.group.visible = false;
        if (avail <= 0.05) continue;
        b.timer -= dt * avail;
        if (b.timer <= 0) {
          b.perchRock = this.pickBirdPerch();
          b.hopsLeft = 1 + (this.rng() < 0.55 ? 1 : 0);
          b.pos.copy(this.pickRimPoint(2.7, Math.max(3.6, b.perchRock.topY + 1.5)));
          b.target.set(b.perchRock.x, b.perchRock.topY + 0.125, b.perchRock.z);
          b.state = 'flying';
          b.spreadWings.visible = true;
          b.foldedWings.visible = false;
          b.legsGroup.visible = false;
          b.group.visible = true;
          this.onEvent?.('bird-visit', { x: b.target.x, z: b.target.z });
        }
        continue;
      }

      this.updateActorAnimation(b, b.state, dt);

      if (avail <= 0.05 && b.state !== 'leaving') {
        b.state = 'leaving';
        b.perchRock = null;
        b.hopsLeft = 0;
        b.spreadWings.visible = true;
        b.foldedWings.visible = false;
        b.legsGroup.visible = false;
        b.target.copy(this.pickRimPoint(2.9, Math.max(3.6, b.pos.y + 1.6)));
      }

      if (b.state === 'perched') {
        b.timer -= dt;
        // Distinct perched pose: wings folded tight, legs visible resting flush on branch/eave/stone, upright chest, curious head turns.
        b.spreadWings.visible = false;
        b.foldedWings.visible = true;
        b.legsGroup.visible = true;
        b.group.rotation.x = -0.22;
        b.headGroup.rotation.y = Math.sin(time * 2.1 + b.phase) * 0.42;
        b.headGroup.rotation.x = Math.sin(time * 1.3 + b.phase) * 0.12;
        b.tailGroup.rotation.x = Math.sin(time * 2.8 + b.phase) * 0.14;
        b.group.position.copy(b.pos);
        if (b.timer <= 0) {
          b.headGroup.rotation.set(0, 0, 0);
          b.tailGroup.rotation.x = 0;
          b.spreadWings.visible = true;
          b.foldedWings.visible = false;
          b.legsGroup.visible = false;
          if (b.hopsLeft > 0 && avail > 0.1) {
            b.hopsLeft -= 1;
            b.perchRock = this.pickBirdPerch(b.perchRock);
            b.target.set(b.perchRock.x, b.perchRock.topY + 0.125, b.perchRock.z);
            b.state = 'flying';
          } else {
            b.state = 'leaving';
            b.perchRock = null;
            b.target.copy(this.pickRimPoint(2.9, Math.max(3.6, b.pos.y + 1.6)));
          }
        }
        continue;
      }

      const toT = this.tmpVec.copy(b.target).sub(b.pos);
      const dist = toT.length();
      const flaring = b.state === 'flying' && dist < 0.7;
      const spd = b.state === 'leaving' ? 3.5 : flaring ? Math.max(1.1, dist * 2.6) : 2.9;

      if (dist < (b.state === 'flying' ? 0.09 : 0.25)) {
        if (b.state === 'leaving') {
          b.state = 'away';
          b.group.visible = false;
          b.timer = randRange(this.rng, 14, 28);
          continue;
        }
        b.pos.copy(b.target);
        b.state = 'perched';
        b.timer = randRange(this.rng, 4.0, 7.5);
        b.spreadWings.visible = false;
        b.foldedWings.visible = true;
        b.legsGroup.visible = true;
        b.group.position.copy(b.pos);
        continue;
      }

      toT.normalize();
      b.pos.addScaledVector(toT, spd * dt);
      b.group.rotation.y = Math.atan2(toT.x, toT.z);
      b.group.rotation.x = flaring ? -0.35 : 0.14;
      b.spreadWings.visible = true;
      b.foldedWings.visible = false;
      b.legsGroup.visible = flaring;
      const flapFreq = flaring ? 15.0 : 10.5;
      const flapAmp = flaring ? 0.92 : 0.72;
      const flap = Math.sin(time * flapFreq + b.phase) * flapAmp;
      b.leftWing.rotation.z = flap;
      b.rightWing.rotation.z = -flap;
      b.group.position.copy(b.pos);
    }
  }

  updateFrogs(dt, time, avail) {
    for (const f of this.frogs) {
      if (f.state === 'hidden') {
        f.group.visible = false;
        f.timer -= dt * (0.35 + avail);
        if (f.timer <= 0 && avail > 0.12) {
          const pick = this.pickRandomPad();
          if (pick) {
            f.padIdx = pick.idx;
            f.pos.set(pick.pad.x, pick.pad.mesh.position.y + 0.012, pick.pad.z);
            f.heading = this.rng() * TAU;
            f.state = 'idle';
            f.timer = randRange(this.rng, 5, 11);
            f.group.visible = true;
            this.spawnRipple?.(f.pos.x, f.pos.z, { maxScale: 0.9, speed: 1.0, opacity: 0.35, waveAmp: 0.008 });
          }
        }
        continue;
      }

      const breath = 1 + Math.sin(time * 3.8 + f.phase) * 0.18;
      f.throat.scale.set(0.95 * breath, 0.62 * breath, 0.85 * breath);

      if (f.state === 'hopping') {
        f.hopAge += dt;
        const u = Math.min(1, f.hopAge / f.hopDur);
        f.pos.lerpVectors(f.hopStart, f.hopEnd, u);
        f.pos.y += Math.sin(u * Math.PI) * 0.42;
        f.group.position.copy(f.pos);
        f.group.rotation.y = f.heading;
        f.group.rotation.x = -Math.cos(u * Math.PI) * 0.45;
        const legKick = Math.sin(u * Math.PI) * 0.95;
        for (const hp of f.hindPivots) hp.rotation.x = -legKick;
        if (u >= 1) {
          f.group.rotation.x = 0;
          for (const hp of f.hindPivots) hp.rotation.x = 0;
          if (f.padIdx === -1) {
            this.spawnRipple?.(f.pos.x, f.pos.z, { maxScale: 1.65, speed: 1.35, opacity: 0.62, waveAmp: 0.02 });
            this.spawnSplash?.(f.pos.x, f.pos.z, 7, 0.78);
            this.onEvent?.('frog-jump', { x: f.pos.x, z: f.pos.z });
            f.state = 'hidden';
            f.group.visible = false;
            f.timer = randRange(this.rng, 9, 18);
          } else {
            const p = this.pads[f.padIdx];
            if (p) p.bobVel -= 0.25;
            this.spawnRipple?.(f.pos.x, f.pos.z, { maxScale: 0.95, speed: 1.05, opacity: 0.38, waveAmp: 0.008 });
            f.state = 'idle';
            f.timer = randRange(this.rng, 4.5, 9.5);
          }
        }
        continue;
      }

      // Idle crouching flush on lily pad.
      const pad = this.pads[f.padIdx];
      if (pad) {
        f.pos.set(pad.x, pad.mesh.position.y + 0.012, pad.z);
        f.group.rotation.x = pad.tiltX * 0.6;
        f.group.rotation.z = pad.tiltZ * 0.6;
      }
      for (const hp of f.hindPivots) hp.rotation.x = 0;
      f.group.position.copy(f.pos);
      f.group.rotation.y = f.heading;
      f.timer -= dt;
      if (f.timer <= 0) {
        this.triggerFrogJump(f, this.rng() < 0.55 || avail < 0.2);
      }
    }
  }

  triggerFrogJump(f, intoWater = true) {
    f.hopStart.copy(f.pos);
    f.hopAge = 0;
    f.hopDur = intoWater ? 0.58 : 0.65;
    if (intoWater) {
      const a = this.rng() * TAU;
      let tx = f.pos.x + Math.cos(a) * 0.95;
      let tz = f.pos.z + Math.sin(a) * 0.95;
      if (this.rAtFn(tx, tz) > 0.85) {
        tx = f.pos.x * 0.65;
        tz = f.pos.z * 0.65;
      }
      f.hopEnd.set(tx, -0.04, tz);
      f.padIdx = -1;
    } else {
      const next = this.pickRandomPad();
      if (!next || next.idx === f.padIdx) {
        this.triggerFrogJump(f, true);
        return;
      }
      f.padIdx = next.idx;
      f.hopEnd.set(next.pad.x, next.pad.mesh.position.y + 0.012, next.pad.z);
    }
    f.heading = Math.atan2(f.hopEnd.x - f.hopStart.x, f.hopEnd.z - f.hopStart.z);
    f.state = 'hopping';
  }

  updateFireflies(dt, time, avail) {
    for (const f of this.fireflies) {
      if (f.state === 'away') {
        f.group.visible = false;
        if (avail <= 0.05) continue;
        f.timer -= dt * avail;
        if (f.timer <= 0) {
          f.pos.copy(this.pickRimPoint(1.12 + this.rng() * 1.0, 0.35 + this.rng() * 0.75));
          f.target.copy(this.pickRimPoint(1.08 + this.rng() * 1.15, 0.35 + this.rng() * 0.85));
          f.state = 'flying';
          f.timer = randRange(this.rng, 3.5, 7.5);
          f.group.visible = true;
        }
        continue;
      }

      this.updateActorAnimation(f, f.state, dt);
      if (avail <= 0.05 && f.state !== 'leaving') {
        f.state = 'leaving';
        f.target.copy(this.pickRimPoint(2.5, 2.3));
      }

      f.timer -= dt;
      if (f.timer <= 0 && f.state === 'flying' && avail > 0.05) {
        f.target.copy(this.pickRimPoint(1.08 + this.rng() * 1.15, 0.35 + this.rng() * 0.85));
        f.timer = randRange(this.rng, 2.5, 5.0);
      }
      const direction = this.tmpVec.copy(f.target).sub(f.pos);
      const distance = direction.length();
      if (distance < 0.08) {
        if (f.state === 'leaving') {
          f.state = 'away';
          f.group.visible = false;
          f.timer = randRange(this.rng, 7, 16);
          continue;
        }
        f.target.copy(this.pickRimPoint(1.08 + this.rng() * 1.15, 0.35 + this.rng() * 0.85));
      } else {
        direction.normalize();
        f.pos.addScaledVector(direction, Math.min(0.55, distance * 1.6) * dt);
        f.pos.y += Math.sin(time * 3.2 + f.phase) * 0.035 * dt;
        f.group.rotation.y = Math.atan2(direction.x, direction.z);
      }
      f.group.position.copy(f.pos);
      f.glow.intensity = avail * (0.25 + 0.75 * (0.5 + 0.5 * Math.sin(time * 4.5 + f.phase)));
    }
  }

  getInteractiveObjects() {
    const out = [];
    for (const b of this.butterflies) if (b.group.visible) out.push(b.group);
    for (const d of this.dragonflies) if (d.group.visible) out.push(d.group);
    for (const b of this.birds) if (b.group.visible) out.push(b.group);
    for (const f of this.fireflies) if (f.group.visible) out.push(f.group);
    for (const f of this.frogs) if (f.group.visible) out.push(f.group);
    if (this.owl?.group?.visible) out.push(this.owl.group);
    return out;
  }

  getSelectionId(obj) {
    let current = obj;
    while (current) {
      const info = current.userData?.wildlife;
      if (info) return `wildlife:${info.kind}:${info.index}`;
      current = current.parent;
    }
    return null;
  }

  getSelectionInfo(id) {
    const match = /^wildlife:(butterfly|dragonfly|bird|firefly|frog|owl):(\d+)$/.exec(id || '');
    if (!match) return null;
    const [, kind, indexText] = match;
    const index = Number(indexText);
    const actors = {
      butterfly: this.butterflies,
      dragonfly: this.dragonflies,
      bird: this.birds,
      firefly: this.fireflies,
      frog: this.frogs
    };
    const actor = kind === 'owl' ? (index === 0 ? this.owl : null) : actors[kind]?.[index];
    if (!actor) return null;
    const names = {
      butterfly: 'Kupu-kupu',
      dragonfly: 'Capung',
      bird: index % 2 === 0 ? 'Bondol' : 'Burung gereja',
      firefly: 'Kunang-kunang',
      frog: 'Katak kolam',
      owl: 'Burung hantu'
    };
    const categories = {
      butterfly: 'Serangga taman',
      dragonfly: 'Serangga kolam',
      bird: 'Burung taman',
      firefly: 'Serangga malam',
      frog: 'Satwa kolam',
      owl: 'Burung malam'
    };
    const states = {
      away: 'Tidak terlihat',
      flying: 'Terbang',
      dart: 'Terbang cepat',
      hover: 'Melayang',
      approaching: 'Mendekati tempat hinggap',
      perched: 'Bertengger',
      leaving: 'Menjauh',
      hidden: 'Bersembunyi',
      idle: 'Beristirahat',
      hopping: 'Melompat',
      takeoff: 'Lepas landas',
      gliding: 'Meluncur',
      landing: 'Mendarat'
    };
    return {
      name: `${names[kind]} ${index + 1}`,
      category: categories[kind],
      icon: kind === 'frog' ? 'fish' : ['butterfly', 'dragonfly', 'firefly'].includes(kind) ? 'bug' : 'bird',
      details: [['Aktivitas', states[actor.state] || 'Beraktivitas'], ['Muncul', kind === 'firefly' || kind === 'owl' ? 'Malam hari' : 'Siang hari']],
      position: actor.pos
    };
  }

  handleTouch(obj) {
    let cur = obj;
    let info = null;
    while (cur && !info) {
      info = cur.userData?.wildlife || null;
      cur = cur.parent;
    }
    if (!info) return false;

    if (info.kind === 'firefly') {
      const f = this.fireflies[info.index];
      if (!f) return false;
      f.state = 'leaving';
      f.target.copy(this.pickRimPoint(2.5, 2.3));
      this.onEvent?.('wildlife-touch', { kind: 'firefly', x: f.pos.x, z: f.pos.z });
      return true;
    }
    if (info.kind === 'butterfly') {
      const b = this.butterflies[info.index];
      if (!b) return false;
      b.perch = null;
      b.state = 'flying';
      b.target.copy(this.pickPondAirPoint(0.75, 1.8));
      b.timer = 4;
      this.onEvent?.('wildlife-touch', { kind: 'butterfly', x: b.pos.x, z: b.pos.z });
      return true;
    }
    if (info.kind === 'dragonfly') {
      const d = this.dragonflies[info.index];
      if (!d) return false;
      d.perch = null;
      d.state = 'dart';
      d.target.copy(this.pickPondAirPoint(0.35, 1.15));
      this.onEvent?.('wildlife-touch', { kind: 'dragonfly', x: d.pos.x, z: d.pos.z });
      return true;
    }
    if (info.kind === 'bird') {
      const b = this.birds[info.index];
      if (!b) return false;
      b.perchRock = null;
      b.state = 'leaving';
      if (!b.asset) {
        b.spreadWings.visible = true;
        b.foldedWings.visible = false;
        b.legsGroup.visible = false;
        b.headGroup.rotation.set(0, 0, 0);
        b.tailGroup.rotation.x = 0;
      }
      b.target.copy(this.pickRimPoint(2.9, 3.8));
      this.onEvent?.('wildlife-touch', { kind: 'bird', x: b.pos.x, z: b.pos.z });
      return true;
    }
    if (info.kind === 'frog') {
      const f = this.frogs[info.index];
      if (!f || f.state === 'hopping') return false;
      this.triggerFrogJump(f, true);
      this.onEvent?.('wildlife-touch', { kind: 'frog', x: f.pos.x, z: f.pos.z });
      return true;
    }
    if (info.kind === 'owl') {
      const owl = this.owl;
      if (!owl || owl.state === 'away') return false;
      owl.hootCooldown = 0;
      this.onEvent?.('wildlife-touch', { kind: 'owl', x: owl.pos.x, z: owl.pos.z });
      if (owl.state === 'perched') {
        owl.perch = this.pickOwlPerch(owl.perch);
        owl.target.set(owl.perch.x, owl.perch.topY, owl.perch.z);
        owl.state = 'takeoff';
        const dur = this.playOwlClip('takeoff', { loop: false, fade: 0.18, speed: 1.2 });
        owl.subTimer = Math.min(dur, 0.9);
      }
      return true;
    }
    return false;
  }

  getVisibleNear(pos, maxDist = 9.0) {
    let best = null;
    let bestD = maxDist;
    const scan = (list, kind) => {
      for (const item of list) {
        if (!item.group.visible) continue;
        const d = Math.hypot(item.pos.x - pos.x, item.pos.z - pos.z);
        if (d < bestD) {
          bestD = d;
          best = { kind, x: item.pos.x, z: item.pos.z };
        }
      }
    };
    scan(this.birds, 'bird');
    scan(this.butterflies, 'butterfly');
    scan(this.dragonflies, 'dragonfly');
    scan(this.fireflies, 'firefly');
    if (this.owl?.group?.visible) scan([this.owl], 'owl');
    return best;
  }
}
