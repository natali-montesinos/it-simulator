// Blocky characters: box body parts on pivots (hips, knees, shoulders, neck),
// a face drawn on a canvas, and simple procedural animation: walking,
// sitting, crouching, using things, typing, talking, blinking.
import * as THREE from '../vendor/three.module.min.js';
import { part, merge, mat } from './geo.js';
import { makeCanvas, canvasTexture, drawFace } from './textures.js';
import { highlightable, HIGHLIGHT } from './props.js';
import { clamp, damp, dampAngle } from './util.js';

const THIGH = 0.33, SHIN = 0.33, HIP = THIGH + SHIN;
const TORSO_H = 0.54, TORSO_W = 0.44, TORSO_D = 0.24;
const ARM = 0.52, SHOULDER_Y = 0.47, SHOULDER_X = 0.295;
const HEAD = 0.36, NECK = 0.04, T = NECK + HEAD; // T: top of the head (neck frame)
export const HEIGHT = HIP + TORSO_H + T;

const B = (w, h, d, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => part(new THREE.BoxGeometry(w, h, d), c, mat(x, y, z, rx, ry, rz));

const HAIR = {
  none: () => [],
  buzz: (c) => [B(0.37, 0.025, 0.36, c, 0, T + 0.005, 0)],
  short: (c) => [
    B(0.38, 0.07, 0.38, c, 0, T + 0.025, 0),
    B(0.38, 0.22, 0.05, c, 0, T - 0.09, -0.175),
    B(0.035, 0.12, 0.3, c, -0.19, T - 0.05, -0.02),
    B(0.035, 0.12, 0.3, c, 0.19, T - 0.05, -0.02),
    B(0.38, 0.05, 0.04, c, 0, T - 0.01, 0.175),
  ],
  bob: (c) => [
    B(0.4, 0.08, 0.4, c, 0, T + 0.03, 0),
    B(0.4, 0.34, 0.06, c, 0, T - 0.15, -0.18),
    B(0.05, 0.3, 0.36, c, -0.195, T - 0.13, -0.01),
    B(0.05, 0.3, 0.36, c, 0.195, T - 0.13, -0.01),
    B(0.4, 0.07, 0.04, c, 0, T - 0.02, 0.18),
  ],
  long: (c) => [
    B(0.4, 0.08, 0.4, c, 0, T + 0.03, 0),
    B(0.4, 0.52, 0.06, c, 0, T - 0.24, -0.18),
    B(0.05, 0.44, 0.3, c, -0.195, T - 0.2, -0.04),
    B(0.05, 0.44, 0.3, c, 0.195, T - 0.2, -0.04),
    B(0.4, 0.07, 0.04, c, 0, T - 0.02, 0.18),
  ],
  bun: (c) => [...HAIR.short(c), B(0.17, 0.14, 0.15, c, 0, T + 0.1, -0.1)],
  curly: (c) => [
    B(0.46, 0.16, 0.44, c, 0, T + 0.05, -0.01),
    B(0.07, 0.22, 0.36, c, -0.21, T - 0.08, -0.02),
    B(0.07, 0.22, 0.36, c, 0.21, T - 0.08, -0.02),
    B(0.44, 0.28, 0.08, c, 0, T - 0.1, -0.19),
  ],
};

export class Character {
  constructor(look = {}, { voice = 1 } = {}) {
    const L = (this.look = { skin: '#d9a77f', hair: '#3a2618', hairStyle: 'short', shirt: '#2f5fa7', pants: '#2d3142', shoes: '#22242a', ...look });
    this.voice = voice;
    this.ghost = 0; // opacity when blocking a camera shot (see Game.updateFades)
    this.meshes = [];
    this.mat = highlightable(new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.root = new THREE.Group();
    this.hips = new THREE.Group();
    this.hips.position.y = HIP;
    this.root.add(this.hips);
    this.torso = new THREE.Group();
    this.hips.add(this.torso);

    const fz = TORSO_D / 2;
    const torso = [B(TORSO_W, TORSO_H - 0.07, TORSO_D, L.shirt, 0, 0.07 + (TORSO_H - 0.07) / 2, 0), B(TORSO_W + 0.006, 0.07, TORSO_D + 0.006, L.belt || L.pants, 0, 0.035, 0)];
    if (L.inner) torso.push(B(0.13, TORSO_H - 0.1, 0.01, L.inner, 0, 0.085 + (TORSO_H - 0.1) / 2, fz + 0.002));
    if (L.collar) torso.push(B(0.2, 0.035, 0.04, L.collar, 0, TORSO_H - 0.015, fz - 0.005), B(0.05, 0.12, 0.01, L.collar, 0, TORSO_H - 0.08, fz + 0.002));
    if (L.badge) {
      for (const s of [-1, 1]) torso.push(B(0.022, 0.25, 0.008, '#c1121f', s * 0.06, TORSO_H - 0.13, fz + 0.006, 0, 0, s * 0.22));
      torso.push(
        B(0.085, 0.11, 0.01, '#ffffff', 0, TORSO_H - 0.3, fz + 0.008),
        B(0.04, 0.04, 0.004, '#3a86ff', 0, TORSO_H - 0.285, fz + 0.014),
        B(0.06, 0.01, 0.004, '#8d99ae', 0, TORSO_H - 0.33, fz + 0.014),
      );
    }
    this.add(this.torso, torso);

    this.head = new THREE.Group();
    this.head.position.y = TORSO_H;
    this.torso.add(this.head);
    this.add(this.head, [B(0.15, NECK + 0.03, 0.13, L.skin, 0, NECK / 2, 0), B(HEAD, HEAD, HEAD - 0.02, L.skin, 0, NECK + HEAD / 2, 0), ...(HAIR[L.hairStyle] || HAIR.short)(L.hair)]);
    const [c, g] = makeCanvas(128, 128);
    this.faceG = g;
    this.faceTex = canvasTexture(c);
    this.faceMat = highlightable(new THREE.MeshLambertMaterial({ map: this.faceTex, transparent: true }));
    const face = new THREE.Mesh(new THREE.PlaneGeometry(HEAD * 0.96, HEAD * 0.96), this.faceMat);
    face.position.set(0, NECK + HEAD / 2, (HEAD - 0.02) / 2 + 0.0015);
    face.userData.char = this;
    this.head.add(face);
    this.meshes.push(face);

    const sleeve = L.sleeve || L.shirt;
    this.arms = [-1, 1].map((s) => {
      const pivot = new THREE.Group();
      pivot.position.set(s * SHOULDER_X, SHOULDER_Y, 0);
      this.torso.add(pivot);
      this.add(pivot, [B(0.15, ARM - 0.11, 0.16, sleeve, 0, -(ARM - 0.11) / 2, 0), B(0.13, 0.11, 0.14, L.skin, 0, -ARM + 0.055, 0)]);
      return pivot;
    });
    this.legs = [-1, 1].map((s) => {
      const thigh = new THREE.Group();
      thigh.position.set(s * 0.105, 0, 0);
      this.hips.add(thigh);
      this.add(thigh, [B(0.19, THIGH, 0.21, L.pants, 0, -THIGH / 2, 0)]);
      const knee = new THREE.Group();
      knee.position.y = -THIGH;
      thigh.add(knee);
      this.add(knee, [B(0.185, SHIN - 0.07, 0.2, L.pants, 0, -(SHIN - 0.07) / 2, 0), B(0.2, 0.075, 0.26, L.shoes, 0, -SHIN + 0.0375, 0.025)]);
      return { thigh, knee };
    });

    this.pose = 'stand';
    this.seatY = 0.42;
    this.action = null;
    this.expr = 'neutral';
    this.talking = false;
    this.speed = 0;
    this.phase = 0;
    this.targetYaw = null;
    this.blinkT = 1.5 + Math.random() * 2;
    this.blink = false;
    this.mouth = false;
    this.onStep = null;
    this.redrawFace();
  }

  add(parent, parts) {
    const m = new THREE.Mesh(merge(parts), this.mat);
    m.castShadow = true;
    m.receiveShadow = true;
    m.userData.char = this;
    parent.add(m);
    this.meshes.push(m);
  }

  get headPos() {
    const v = new THREE.Vector3(0, NECK + HEAD * 0.55, 0);
    this.root.updateMatrixWorld(true);
    return this.head.localToWorld(v);
  }

  setPose(pose, seatY) {
    this.pose = pose || 'stand';
    if (seatY != null) this.seatY = seatY;
  }

  setAction(a) {
    this.action = a || null;
  }

  setExpression(e) {
    if (!e || e === this.expr) return;
    this.expr = e;
    this.redrawFace();
  }

  redrawFace() {
    drawFace(this.faceG, 128, this.expr, this.mouth, !!this.look.glasses, this.blink);
    this.faceTex.needsUpdate = true;
  }

  setHighlight(k) {
    for (const m of [this.mat, this.faceMat]) m.emissive.setRGB(HIGHLIGHT[0] * k, HIGHLIGHT[1] * k, HIGHLIGHT[2] * k);
  }

  setFade(a) {
    // a character in the way of a close-up is hidden outright: a see-through blocky ghost is just noise
    this.root.visible = a > 0.001;
    for (const m of [this.mat, this.faceMat]) {
      if (m.userData.base === undefined) m.userData.base = { transparent: m.transparent };
      const faded = a < 0.999;
      m.transparent = faded || m.userData.base.transparent;
      m.opacity = a;
      // depth stays on so the ghost shows its nearest surface only (no lanyard showing through the back)
      m.depthWrite = true;
      m.needsUpdate = true;
    }
    for (const m of this.meshes) if (m.material === this.mat) m.castShadow = a >= 0.999;
  }

  update(dt, t) {
    if (this.targetYaw != null) this.root.rotation.y = dampAngle(this.root.rotation.y, this.targetYaw, 9, dt);
    const walking = this.speed > 0.05 && this.pose === 'stand';
    const prev = this.phase;
    if (walking) this.phase += dt * (3.4 + this.speed * 2.6);
    if (walking && Math.floor(prev / Math.PI) !== Math.floor(this.phase / Math.PI)) this.onStep?.();
    const w = walking ? clamp(this.speed / 1.8, 0, 1) : 0;
    const s = Math.sin(this.phase);

    let hipY = HIP, lean = 0, headX = 0, headY = 0;
    const th = [0, 0], kn = [0, 0], ax = [0, 0], az = [0, 0];
    if (this.pose === 'sit') {
      hipY = this.seatY + 0.1;
      th[0] = th[1] = -1.5;
      kn[0] = kn[1] = 1.45;
      lean = -0.04;
      ax[0] = ax[1] = -0.35;
    } else if (this.pose === 'crouch') {
      hipY = 0.38;
      th[0] = -1.35;
      th[1] = -1.2;
      kn[0] = 1.75;
      kn[1] = 1.6;
      lean = 0.38;
      headX = 0.2;
      ax[0] = ax[1] = -0.9;
    } else {
      hipY = HIP + Math.abs(Math.cos(this.phase)) * 0.03 * w + Math.sin(t * 2.1) * 0.004;
      th[0] = s * 0.6 * w;
      th[1] = -s * 0.6 * w;
      kn[0] = Math.max(0, s) * 0.9 * w;
      kn[1] = Math.max(0, -s) * 0.9 * w;
      ax[0] = -th[0] * 0.8;
      ax[1] = -th[1] * 0.8;
      lean = 0.06 * w;
    }
    switch (this.action) {
      case 'use':
        ax[0] = -1.2 + Math.sin(t * 6) * 0.08;
        ax[1] = -1.2 + Math.sin(t * 6 + 1.5) * 0.08;
        lean += 0.12;
        headX += 0.25;
        break;
      case 'type':
        ax[0] = -1.05 + Math.sin(t * 15) * 0.06;
        ax[1] = -1.05 + Math.sin(t * 15 + 2) * 0.06;
        headX += 0.1;
        break;
      case 'phone':
        ax[0] = -2.75;
        az[0] = -0.5;
        headY = 0.15;
        break;
      case 'look':
        headX += 0.3;
        lean += 0.15;
        break;
      case 'point':
        ax[0] = -1.5;
        break;
      case 'think':
        ax[0] = -2.4;
        az[0] = -0.55;
        headX -= 0.12;
        break;
      case 'talk':
        ax[0] = -0.45 + Math.sin(t * 3.1) * 0.2;
        ax[1] = -0.25 + Math.sin(t * 2.3 + 1) * 0.15;
        break;
    }
    if (this.talking) headX += Math.sin(t * 7) * 0.04;

    const k = 16;
    this.hips.position.y = damp(this.hips.position.y, hipY, k, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, lean, k, dt);
    this.head.rotation.x = damp(this.head.rotation.x, headX, k, dt);
    this.head.rotation.y = damp(this.head.rotation.y, headY, k, dt);
    const limb = walking ? 30 : k;
    for (let i = 0; i < 2; i++) {
      this.legs[i].thigh.rotation.x = damp(this.legs[i].thigh.rotation.x, th[i], limb, dt);
      this.legs[i].knee.rotation.x = damp(this.legs[i].knee.rotation.x, kn[i], limb, dt);
      this.arms[i].rotation.x = damp(this.arms[i].rotation.x, ax[i], limb, dt);
      this.arms[i].rotation.z = damp(this.arms[i].rotation.z, az[i], k, dt);
    }

    this.blinkT -= dt;
    let blink = false;
    if (this.blinkT < 0) {
      blink = true;
      if (this.blinkT < -0.13) this.blinkT = 2 + Math.random() * 3;
    }
    const mouth = this.talking && Math.sin(t * 17) > -0.2;
    if (blink !== this.blink || mouth !== this.mouth) {
      this.blink = blink;
      this.mouth = mouth;
      this.redrawFace();
    }
  }
}
