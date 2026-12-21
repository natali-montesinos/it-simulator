// Office props, all built from simple shapes (no model files). Each prop type
// listed in catalog.js has a builder here. A prop knows its footprint, the
// anchor points cables plug into, and how to show its state (a printer's
// display, a monitor's screen, a heater's glow...).
import * as THREE from '../vendor/three.module.min.js';
import { part, merge, mat, ell, cylBetween, V } from './geo.js';
import {
  makeCanvas,
  canvasTexture,
  drawScreen,
  drawPrinterDisplay,
  drawWhiteboard,
  drawPoster,
  drawClockFace,
  drawSticky,
  makeGlowTexture,
} from './textures.js';
import { mulberry32, hashString } from './util.js';
import { PROP_TYPES } from './catalog.js';

// Shape helpers: centered position (x, y, z) and rotation (rx, ry, rz).
const B = (w, h, d, c, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  part(new THREE.BoxGeometry(w, h, d), c, mat(x, y, z, rx, ry, rz));
const CY = (rt, rb, h, c, x = 0, y = 0, z = 0, seg = 16, rx = 0, ry = 0, rz = 0) =>
  part(new THREE.CylinderGeometry(rt, rb, h, seg), c, mat(x, y, z, rx, ry, rz));
const EL = (a, b, cc, col, x = 0, y = 0, z = 0) => part(ell(a, b, cc), col, mat(x, y, z));
// A shape stretched along its local y axis, pointed along dir and centered at pos.
function along(geo, color, dir, pos) {
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.clone().normalize());
  return part(geo, color, new THREE.Matrix4().compose(pos, q, V(1, 1, 1)));
}

let glowTex = null;
const glowTexture = () => glowTex || (glowTex = makeGlowTexture());

// Hover highlight that brightens a surface's own colour. A plain emissive adds one flat tint,
// which turns dark navy into khaki; here the shader scales it by the surface colour instead.
export const HIGHLIGHT = [0.5, 0.45, 0.35];
export function highlightable(m) {
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n\ttotalEmissiveRadiance *= diffuseColor.rgb + 0.12;',
    );
  };
  return m;
}

export class Prop {
  constructor(def, env) {
    const info = PROP_TYPES[def.type];
    this.def = def;
    this.env = env;
    this.id = def.id;
    this.type = def.type;
    this.name = def.name || info.name;
    this.group = new THREE.Group();
    this.group.name = def.id;
    this.size = [0.5, 0.5, 0.5]; // width (x), height (y), depth (z) in its own frame
    this.top = 0; // height of the surface other props can sit on
    this.blocks = !def.on && !info.wall;
    this.anchors = {};
    this.lit = []; // lit materials: tinted on hover
    this.mats = []; // every material: faded when the camera looks through the prop
    this.state = {};
    this.focus = {};
    this.time = 0;
  }

  material({ flat = false, double = false } = {}) {
    const m = highlightable(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: flat, side: double ? THREE.DoubleSide : THREE.FrontSide }));
    this.lit.push(m);
    this.mats.push(m);
    return m;
  }

  solid(parts, opts = {}) {
    const mesh = new THREE.Mesh(merge(parts), this.material(opts));
    mesh.castShadow = opts.cast !== false;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  // Unlit mesh for screens and lights.
  glowMesh(geo, params) {
    const m = new THREE.MeshBasicMaterial(params);
    this.mats.push(m);
    const mesh = new THREE.Mesh(geo, m);
    this.group.add(mesh);
    return mesh;
  }

  // Lit mesh with a texture (posters, boards, clock face).
  texMesh(geo, map, { transparent = false } = {}) {
    const m = highlightable(new THREE.MeshLambertMaterial({ map, transparent }));
    this.lit.push(m);
    this.mats.push(m);
    const mesh = new THREE.Mesh(geo, m);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  // fixed: the cable is permanently attached here (no plug drawn).
  anchor(name, x, y, z, dx, dy, dz, fixed = false) {
    this.anchors[name] = { p: V(x, y, z), d: V(dx, dy, dz).normalize(), fixed };
  }

  anchorWorld(name) {
    const a = this.anchors[name];
    if (!a) return null;
    this.group.updateMatrixWorld(true);
    const q = new THREE.Quaternion();
    this.group.getWorldQuaternion(q);
    return { p: a.p.clone().applyMatrix4(this.group.matrixWorld), d: a.d.clone().applyQuaternion(q), fixed: a.fixed };
  }

  get forward() {
    return V(0, 0, 1).applyQuaternion(this.group.quaternion);
  }

  setState(patch = {}) {
    Object.assign(this.state, patch);
    this.onState(patch);
  }
  onState() {}
  onTime() {}
  update() {}

  setHighlight(k) {
    for (const m of this.lit) m.emissive.setRGB(HIGHLIGHT[0] * k, HIGHLIGHT[1] * k, HIGHLIGHT[2] * k);
  }

  setFade(a) {
    for (const m of this.mats) {
      if (m.userData.base === undefined) m.userData.base = { opacity: m.opacity, transparent: m.transparent, depthWrite: m.depthWrite };
      const faded = a < 0.999;
      m.transparent = faded || m.userData.base.transparent;
      m.opacity = m.userData.base.opacity * a;
      // keep writing depth while faded so a ghosted object shows only its nearest surface, not its insides
      m.depthWrite = faded || m.userData.base.depthWrite;
      m.needsUpdate = true;
    }
    this.group.traverse((o) => {
      if (o.isMesh) o.castShadow = a < 0.999 ? false : o.userData.castShadow ?? o.castShadow;
    });
  }
}

// ------------------------------------------------------------------ furniture

const BUILD = {
  desk(p, d) {
    const W = d.width ?? 1.6, D = d.depth ?? 0.75, H = 0.75;
    const top = d.color || '#c49a6c', body = d.bodyColor || '#9a7552', front = '#ab8662';
    const pw = 0.42, px = -W / 2 + pw / 2, fz = (D - 0.04) / 2;
    const parts = [B(W, 0.04, D, top, 0, H - 0.02, 0), B(pw, H - 0.04, D - 0.04, body, px, (H - 0.04) / 2, 0)];
    for (let i = 0; i < 3; i++) {
      const y = 0.13 + i * 0.205;
      parts.push(B(pw - 0.04, 0.18, 0.012, front, px, y, fz + 0.006), B(0.12, 0.016, 0.016, '#d8d8d8', px, y + 0.05, fz + 0.018));
    }
    parts.push(B(0.04, H - 0.04, D - 0.04, body, W / 2 - 0.02, (H - 0.04) / 2, 0));
    const m0 = -W / 2 + pw, m1 = W / 2 - 0.04;
    parts.push(B(m1 - m0, 0.3, 0.02, body, (m0 + m1) / 2, H - 0.19, -D / 2 + 0.05)); // modesty panel (cables pass under it)
    p.solid(parts);
    p.size = [W, H, D];
    p.top = H;
    p.focus = { dist: 1.8, height: 1.1 };
  },

  chair(p, d) {
    const c = d.color || '#353a4c', dark = '#1f2128';
    const seat = 0.42;
    const parts = [
      B(0.5, 0.07, 0.48, c, 0, seat - 0.035, 0.02),
      B(0.46, 0.5, 0.06, c, 0, seat + 0.33, -0.23, -0.08, 0, 0),
      B(0.06, 0.22, 0.04, dark, 0, seat + 0.06, -0.22),
      CY(0.026, 0.026, seat - 0.11, '#8d9199', 0, (seat - 0.11) / 2 + 0.06, 0, 10),
    ];
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + 0.3;
      parts.push(B(0.045, 0.035, 0.29, dark, Math.sin(a) * 0.145, 0.07, Math.cos(a) * 0.145, 0, a, 0));
      parts.push(CY(0.03, 0.03, 0.03, '#111214', Math.sin(a) * 0.28, 0.03, Math.cos(a) * 0.28, 10, 0, a, Math.PI / 2));
    }
    for (const s of [-1, 1]) parts.push(B(0.05, 0.03, 0.28, dark, s * 0.27, seat + 0.2, 0.01), B(0.035, 0.18, 0.035, dark, s * 0.27, seat + 0.1, -0.06));
    p.solid(parts);
    p.size = [0.62, 0.95, 0.62];
    p.seat = seat;
    p.top = seat;
  },

  cabinet(p, d) {
    const W = d.width ?? 0.62, H = d.height ?? 0.62, D = d.depth ?? 0.5, c = d.color || '#d3cdc3';
    const parts = [B(W, H - 0.025, D, c, 0, (H - 0.025) / 2, 0), B(W + 0.02, 0.025, D + 0.02, '#b8b1a5', 0, H - 0.0125, 0)];
    for (const s of [-1, 1]) {
      parts.push(B(W / 2 - 0.02, H - 0.08, 0.012, '#c3bcb1', (s * W) / 4, (H - 0.025) / 2, D / 2 + 0.006));
      parts.push(B(0.015, 0.08, 0.015, '#8a8a8a', s * 0.035, H * 0.58, D / 2 + 0.018));
    }
    p.solid(parts);
    p.size = [W, H, D];
    p.top = H;
  },

  filecabinet(p, d) {
    const W = 0.46, H = d.height ?? 1.0, D = 0.55, c = d.color || '#9aa4ae';
    const parts = [B(W, H, D, c, 0, H / 2, 0)];
    const n = d.drawers ?? 3, dh = (H - 0.04) / n;
    for (let i = 0; i < n; i++) {
      const y = 0.02 + dh * (i + 0.5);
      parts.push(
        B(W - 0.04, dh - 0.03, 0.012, '#aab4be', 0, y, D / 2 + 0.006),
        B(0.15, 0.022, 0.022, '#5b6570', 0, y + dh * 0.18, D / 2 + 0.02),
        B(0.07, 0.035, 0.004, '#f2f2ec', 0, y + dh * 0.33, D / 2 + 0.014),
      );
    }
    p.solid(parts);
    p.size = [W, H, D];
    p.top = H;
  },

  bookshelf(p, d) {
    const W = d.width ?? 0.9, H = d.height ?? 1.8, D = 0.32, c = d.color || '#8b6a4c';
    const rng = mulberry32(hashString(p.id));
    const parts = [
      B(0.03, H, D, c, -W / 2 + 0.015, H / 2, 0),
      B(0.03, H, D, c, W / 2 - 0.015, H / 2, 0),
      B(W, 0.03, D, c, 0, H - 0.015, 0),
      B(W, 0.06, D, c, 0, 0.03, 0),
      B(W, H, 0.015, '#755840', 0, H / 2, -D / 2 + 0.0075),
    ];
    const cols = ['#c0392b', '#2e86de', '#27ae60', '#f1c40f', '#8e44ad', '#e67e22', '#16a085', '#ecf0f1', '#34495e', '#d35400'];
    const shelves = 4, sh = (H - 0.09) / shelves;
    for (let s = 0; s < shelves; s++) {
      const y0 = 0.06 + s * sh;
      if (s > 0) parts.push(B(W - 0.06, 0.025, D - 0.02, c, 0, y0, 0.005));
      let x = -W / 2 + 0.045;
      while (x < W / 2 - 0.09) {
        const bw = 0.025 + rng() * 0.035, bh = Math.min(sh - 0.06, 0.17 + rng() * 0.12);
        if (rng() < 0.1) {
          x += bw + 0.03;
          continue;
        }
        const tilt = rng() < 0.08 ? 0.18 : 0;
        parts.push(B(bw, bh, 0.2 + rng() * 0.06, cols[Math.floor(rng() * cols.length)], x + bw / 2, y0 + 0.0125 + bh / 2, 0, 0, 0, tilt));
        x += bw + 0.004;
      }
    }
    p.solid(parts);
    p.size = [W, H, D];
  },

  // ---------------------------------------------------------------- equipment

  pc(p, d) {
    const W = 0.2, H = 0.44, D = 0.45;
    const parts = [B(W, H, D, d.color || '#2c3038', 0, H / 2, 0), B(W - 0.02, H - 0.02, 0.01, '#1e2128', 0, H / 2, D / 2 + 0.004)];
    for (let i = 0; i < 5; i++) parts.push(B(0.12, 0.006, 0.004, '#121418', 0, 0.1 + i * 0.026, D / 2 + 0.01));
    parts.push(B(0.11, 0.035, 0.004, '#121418', 0, H - 0.12, D / 2 + 0.01));
    p.solid(parts);
    p.led = p.glowMesh(new THREE.CylinderGeometry(0.014, 0.014, 0.008, 16), { color: '#2bd46a' });
    p.led.rotation.x = Math.PI / 2;
    p.led.position.set(0, H - 0.055, D / 2 + 0.012);
    p.anchor('power', 0, 0.36, -D / 2, 0, 0, -1);
    p.anchor('usb', 0.05, 0.26, -D / 2, 0, 0, -1);
    p.anchor('net', -0.05, 0.22, -D / 2, 0, 0, -1);
    p.size = [W, H, D];
    p.top = H;
    p.focus = { dist: 1.0, height: 0.45 };
    p.onState = () => p.led.material.color.set(p.state.on === false ? '#1b1d21' : '#2bd46a');
  },

  monitor(p) {
    const dark = '#1c1e23';
    p.solid([B(0.24, 0.02, 0.18, dark, 0, 0.01, 0), B(0.05, 0.3, 0.035, dark, 0, 0.17, -0.04), B(0.6, 0.37, 0.035, dark, 0, 0.43, 0)]);
    const [c, g] = makeCanvas(512, 304);
    const tex = canvasTexture(c);
    p.screen = p.glowMesh(new THREE.PlaneGeometry(0.56, 0.33), { map: tex, toneMapped: false });
    p.screen.position.set(0, 0.43, 0.0182);
    p.clockText = '';
    p.redraw = () => {
      drawScreen(g, 512, 304, p.state.screen || {}, p.clockText);
      tex.needsUpdate = true;
    };
    p.onState = () => p.redraw();
    p.onTime = (text) => {
      if (text === p.clockText) return;
      p.clockText = text;
      p.redraw();
    };
    p.anchor('power', 0.12, 0.36, -0.018, 0, 0, -1);
    p.size = [0.6, 0.62, 0.18];
    p.blocks = false;
    p.focus = { dist: 1.15, height: 0.2, up: 0.1 };
  },

  keyboard(p) {
    p.solid([B(0.44, 0.022, 0.15, '#dfe2e6', 0, 0.011, 0), B(0.41, 0.008, 0.12, '#aeb3bb', 0, 0.025, 0.005)], { cast: false });
    p.size = [0.44, 0.03, 0.15];
    p.blocks = false;
  },

  mouse(p) {
    p.solid([EL(0.032, 0.018, 0.05, '#dfe2e6', 0, 0.012, 0)], { cast: false });
    p.size = [0.07, 0.03, 0.1];
    p.blocks = false;
  },

  printer(p, d) {
    const W = 0.44, H = 0.3, D = 0.4;
    const tilt = 0.5; // control panel slope (radians)
    const pc = V(W / 2 - 0.085, H + 0.012, D / 2 - 0.055); // panel center
    const n = V(0, Math.cos(tilt), Math.sin(tilt)); // panel top normal
    p.solid([
      B(W, H, D, d.color || '#e8e8e3', 0, H / 2, 0),
      B(W - 0.03, 0.006, 0.004, '#b5b5ae', 0, 0.085, D / 2 + 0.002),
      B(0.13, 0.02, 0.006, '#9a9a93', 0, 0.045, D / 2 + 0.003),
      B(W - 0.15, 0.008, D - 0.13, '#3b3e45', -0.045, H + 0.004, -0.015),
      B(W - 0.17, 0.03, 0.03, '#2a2c31', -0.045, H + 0.02, -D / 2 + 0.06),
      B(0.15, 0.03, 0.09, '#d6d6d0', pc.x, pc.y, pc.z, tilt, 0, 0),
    ]);
    const [c, g] = makeCanvas(160, 64);
    const tex = canvasTexture(c);
    const disp = p.glowMesh(new THREE.PlaneGeometry(0.085, 0.034), { map: tex, toneMapped: false });
    disp.rotation.x = -(Math.PI / 2 - tilt);
    disp.position.copy(pc).addScaledVector(n, 0.0156).add(V(-0.022, 0, 0));
    p.btn = p.glowMesh(new THREE.CylinderGeometry(0.009, 0.009, 0.006, 14), { color: '#222428' });
    p.btn.rotation.x = tilt;
    p.btn.position.copy(pc).addScaledVector(n, 0.016).add(V(0.048, 0, 0));
    const paper = new THREE.MeshLambertMaterial({ color: '#fbfbf7' });
    p.lit.push(paper);
    p.mats.push(paper);
    p.stack = new THREE.Mesh(new THREE.BoxGeometry(0.21, 1, 0.28), paper);
    p.stack.position.set(-0.045, H + 0.008, 0);
    p.stack.visible = false;
    p.sheet = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.003, 0.28), paper);
    p.sheet.visible = false;
    p.group.add(p.stack, p.sheet);
    p.anchor('power', 0.15, 0.07, -D / 2, 0, 0, -1);
    p.anchor('usb', -0.12, 0.11, -D / 2, 0, 0, -1);
    p.anchor('net', -0.06, 0.11, -D / 2, 0, 0, -1);
    p.size = [W, H + 0.05, D];
    p.top = H;
    p.focus = { dist: 1.3, height: 0.6 };

    const SHEET_T = 0.8; // seconds per job sliding out
    const thick = d.jobThickness ?? 0.006;
    p.queue = 0;
    p.boot = 0;
    p.feed = 0;
    p.printed = 0;
    p.jobTotal = 0;
    p.pages = 0;
    p.wasOn = false;
    let shown = null;
    const stackH = () => Math.min(0.08, p.pages * thick);
    p.refresh = () => {
      const on = p.state.power === 'on';
      const blink = p.boot > 0 && Math.sin(p.time * 12) > 0;
      p.btn.material.color.set(on ? (blink ? '#1d3a26' : '#36e27a') : '#222428');
      const text = !on
        ? ''
        : p.boot > 0
          ? 'Warming up…'
          : p.queue > 0 || p.feed > 0
            ? `Printing ${Math.min(p.jobTotal, p.printed + 1)}/${p.jobTotal}`
            : p.state.display || 'Ready';
      const key = `${on}|${text}`;
      if (key !== shown) {
        shown = key;
        drawPrinterDisplay(g, 160, 64, text, on);
        tex.needsUpdate = true;
      }
      const h = stackH();
      p.stack.visible = p.pages > 0;
      p.stack.scale.y = Math.max(0.001, h);
      p.stack.position.y = H + 0.008 + h / 2;
    };
    p.onState = (patch) => {
      if ('power' in patch) {
        const on = patch.power === 'on';
        if (on && !p.wasOn && !p.init) {
          p.boot = d.warmup ?? 2.2;
          p.env.sfx?.whir();
        }
        if (!on) {
          p.boot = 0;
          p.queue = 0;
        }
        p.wasOn = on;
      }
      if ('pages' in patch) p.pages = patch.pages;
      if (patch.print) {
        p.jobTotal = p.queue + patch.print;
        p.printed = 0;
        p.queue += patch.print;
        delete p.state.print;
      }
      p.refresh();
    };
    p.update = (dt) => {
      if (p.state.power !== 'on') return;
      if (p.boot > 0) {
        p.boot -= dt;
        p.refresh();
        return;
      }
      if (p.feed > 0) {
        p.feed -= dt;
        const k = 1 - Math.max(0, p.feed) / SHEET_T;
        p.sheet.visible = true;
        p.sheet.position.set(-0.045, H + 0.012 + stackH() + (1 - k) * 0.025, -0.15 + k * 0.15);
        if (p.feed <= 0) {
          p.sheet.visible = false;
          p.pages++;
          p.printed++;
          p.state.pages = p.pages;
          p.refresh();
        }
        return;
      }
      if (p.queue > 0) {
        p.queue--;
        p.feed = SHEET_T;
        p.env.sfx?.feed();
        p.refresh();
      }
    };
  },

  powerstrip(p, d) {
    const L = 0.36, H = 0.045, D = 0.075, c = d.color || '#eeede7';
    const parts = [B(L, H, D, c, 0, H / 2, 0), B(0.03, 0.03, 0.05, c, -L / 2 - 0.012, 0.02, 0)];
    [-0.135, -0.08, -0.025, 0.03, 0.085].forEach((x, i) => {
      parts.push(
        B(0.036, 0.003, 0.036, '#cfcec6', x, H + 0.0015, 0),
        B(0.004, 0.004, 0.012, '#26282d', x - 0.007, H + 0.003, 0),
        B(0.004, 0.004, 0.012, '#26282d', x + 0.007, H + 0.003, 0),
      );
      p.anchor(`s${i + 1}`, x, H + 0.003, 0, 0, 1, 0);
    });
    p.solid(parts);
    p.sw = p.glowMesh(new THREE.BoxGeometry(0.03, 0.014, 0.03), { color: '#ff3b30' });
    p.sw.position.set(0.145, H + 0.007, 0);
    p.anchor('cord', -L / 2 - 0.028, 0.02, 0, -1, 0, 0, true);
    p.size = [L + 0.05, H, D];
    p.top = H;
    p.blocks = false;
    p.focus = { dist: 0.9, height: 0.45 };
    p.onState = () => {
      const on = p.state.on !== false;
      p.sw.material.color.set(on ? '#ff3b30' : '#5b1d19');
      p.sw.rotation.z = on ? 0.25 : -0.25;
    };
  },

  outlet(p, d) {
    const parts = [B(0.085, 0.13, 0.012, d.color || '#f3f1ea', 0, 0, 0.006)];
    for (const [i, y] of [[1, 0.028], [2, -0.028]]) {
      parts.push(
        B(0.04, 0.036, 0.004, '#dddad0', 0, y, 0.013),
        B(0.005, 0.013, 0.004, '#2a2c31', -0.008, y + 0.002, 0.015),
        B(0.005, 0.013, 0.004, '#2a2c31', 0.008, y + 0.002, 0.015),
      );
      p.anchor(`s${i}`, 0, y, 0.015, 0, 0, 1);
    }
    p.solid(parts, { cast: false });
    p.size = [0.085, 0.13, 0.02];
    p.blocks = false;
    p.focus = { dist: 0.8, height: 0.25 };
  },

  jack(p) {
    p.solid(
      [B(0.075, 0.115, 0.012, '#f3f1ea', 0, 0, 0.006), B(0.026, 0.022, 0.004, '#202227', 0, -0.012, 0.013), B(0.04, 0.012, 0.003, '#2f6fd6', 0, 0.03, 0.013)],
      { cast: false },
    );
    p.anchor('port', 0, -0.012, 0.015, 0, 0, 1);
    p.size = [0.075, 0.115, 0.02];
    p.blocks = false;
    p.focus = { dist: 0.8, height: 0.25 };
  },

  heater(p, d) {
    const W = 0.3, H = 0.42, D = 0.2, c = d.color || '#ece7dd', dark = '#4a4d55';
    const parts = [B(W, H - 0.03, D, c, 0, (H - 0.03) / 2 + 0.03, 0)];
    for (const s of [-1, 1]) parts.push(B(0.05, 0.03, D + 0.05, dark, s * 0.1, 0.015, 0), B(0.02, 0.03, 0.03, dark, s * 0.07, H + 0.01, 0));
    parts.push(B(0.16, 0.022, 0.045, dark, 0, H + 0.03, 0), CY(0.022, 0.022, 0.02, '#3a3d44', 0.105, H - 0.05, D / 2 + 0.006, 14, Math.PI / 2, 0, 0));
    p.solid(parts);
    const [cv, g] = makeCanvas(64, 96);
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 64, 96);
    g.fillStyle = '#2a1a10';
    for (let y = 2; y < 96; y += 12) g.fillRect(0, y, 64, 4);
    p.grille = p.glowMesh(new THREE.PlaneGeometry(0.22, 0.27), { map: canvasTexture(cv), color: '#ff7b22', toneMapped: false });
    p.grille.position.set(-0.02, 0.23, D / 2 + 0.002);
    p.glow = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff8a3c', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0.5 }),
    );
    p.glow.scale.set(0.75, 0.75, 1);
    p.glow.position.set(-0.02, 0.23, D / 2 + 0.1);
    p.group.add(p.glow);
    p.light = new THREE.PointLight('#ff8a3c', 0, 2.4, 2);
    p.light.position.set(0, 0.25, 0.4);
    p.group.add(p.light);
    p.anchor('cord', 0.08, 0.05, -D / 2, 0, 0, -1, true);
    p.size = [W, H + 0.04, D];
    p.top = H;
    p.onState = () => {
      const on = p.state.on !== false;
      p.grille.material.color.set(on ? '#ff7b22' : '#4a4a4a');
      p.glow.visible = on;
      p.light.intensity = on ? 1.2 : 0;
    };
    p.update = () => {
      if (p.state.on === false) return;
      const f = 0.88 + Math.sin(p.time * 7.3) * 0.06 + Math.sin(p.time * 17.1) * 0.04;
      p.glow.material.opacity = 0.45 * f;
      p.light.intensity = 1.2 * f;
    };
  },

  lamp(p, d) {
    const c = d.color || '#2b2e36';
    const a = V(0, 0.025, -0.03), b = V(0, 0.34, -0.07), e = V(0, 0.4, 0.09);
    p.solid(
      [
        CY(0.075, 0.085, 0.025, c, 0, 0.0125, 0, 20),
        part(cylBetween(a, b, 0.012, 0.012, 8), c),
        part(cylBetween(b, e, 0.01, 0.01, 8), c),
        part(new THREE.CylinderGeometry(0.032, 0.085, 0.11, 18, 1, true), c, mat(0, 0.35, 0.13, 0.35, 0, 0)),
      ],
      { double: true },
    );
    p.bulb = p.glowMesh(new THREE.SphereGeometry(0.03, 12, 8), { color: '#fff3c4' });
    p.bulb.position.set(0, 0.315, 0.145);
    p.light = new THREE.PointLight('#ffe2a8', 0.6, 1.6, 2);
    p.light.position.set(0, 0.24, 0.17);
    p.group.add(p.light);
    p.anchor('cord', 0, 0.012, -0.085, 0, 0, -1, true);
    p.size = [0.18, 0.44, 0.26];
    p.blocks = false;
    p.onState = () => {
      const on = p.state.on !== false;
      p.bulb.material.color.set(on ? '#fff3c4' : '#8a8a80');
      p.light.intensity = on ? 0.6 : 0;
    };
  },

  phone(p, d) {
    const c = d.color || '#2b2d33';
    const parts = [
      B(0.21, 0.05, 0.18, c, 0, 0.025, 0),
      B(0.055, 0.035, 0.2, '#22242a', -0.06, 0.068, -0.005),
      B(0.065, 0.04, 0.05, '#22242a', -0.06, 0.062, 0.075),
      B(0.065, 0.04, 0.05, '#22242a', -0.06, 0.062, -0.085),
    ];
    for (let r = 0; r < 4; r++) for (let k = 0; k < 3; k++) parts.push(B(0.018, 0.006, 0.015, '#c9ccd2', 0.02 + k * 0.025, 0.053, 0.055 - r * 0.024));
    p.solid(parts);
    const lcd = p.glowMesh(new THREE.PlaneGeometry(0.07, 0.025), { color: '#9fd7b6' });
    lcd.rotation.x = -Math.PI / 2;
    lcd.position.set(0.045, 0.0505, -0.06);
    p.size = [0.21, 0.09, 0.2];
    p.blocks = false;
    p.focus = { dist: 0.8, height: 0.4 };
  },

  // ---------------------------------------------------------------- decor

  plant(p, d) {
    const rng = mulberry32(hashString(p.id));
    const parts = [
      CY(0.17, 0.13, 0.3, '#b8643a', 0, 0.15, 0, 14),
      CY(0.185, 0.185, 0.045, '#a5562f', 0, 0.3, 0, 14),
      CY(0.16, 0.16, 0.02, '#3b2a1d', 0, 0.315, 0, 14),
    ];
    const greens = ['#3f8f4a', '#4fa35a', '#2f7a3d', '#5cb067'];
    const n = d.leaves ?? 12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rng() * 0.5, tilt = 0.2 + rng() * 0.6, len = 0.3 + rng() * 0.35;
      const dir = V(Math.cos(a) * Math.sin(tilt), Math.cos(tilt), Math.sin(a) * Math.sin(tilt));
      const base = V(Math.cos(a) * 0.03, 0.32, Math.sin(a) * 0.03);
      const tip = base.clone().addScaledVector(dir, len);
      parts.push(part(cylBetween(base, tip, 0.01, 0.007, 5), '#356b35'));
      parts.push(along(ell(0.06, 0.15, 0.02, 8, 5), greens[i % greens.length], dir, tip.clone().addScaledVector(dir, 0.08)));
    }
    p.solid(parts, { flat: true });
    p.size = [0.45, 1.05, 0.45];
  },

  trash(p, d) {
    p.solid(
      [
        part(new THREE.CylinderGeometry(0.14, 0.11, 0.32, 16, 1, true), d.color || '#4a505a', mat(0, 0.16, 0)),
        CY(0.11, 0.11, 0.01, '#3c4149', 0, 0.005, 0, 16),
        EL(0.05, 0.045, 0.05, '#f4f4ef', 0.02, 0.29, 0.01),
        EL(0.04, 0.04, 0.04, '#f4f4ef', -0.05, 0.28, -0.03),
      ],
      { double: true, flat: true },
    );
    p.size = [0.3, 0.34, 0.3];
  },

  mug(p, d) {
    const c = d.color || '#e63946';
    p.solid([CY(0.04, 0.036, 0.095, c, 0, 0.0475, 0, 16), CY(0.034, 0.034, 0.004, '#3b2416', 0, 0.091, 0, 16), part(new THREE.TorusGeometry(0.026, 0.008, 6, 12), c, mat(0.045, 0.05, 0))], {
      cast: false,
    });
    p.size = [0.1, 0.1, 0.08];
    p.blocks = false;
  },

  papers(p, d) {
    const rng = mulberry32(hashString(p.id));
    const parts = [];
    for (let i = 0; i < (d.count ?? 4); i++) parts.push(B(0.21, 0.006, 0.297, i % 2 ? '#f4f4ee' : '#ffffff', (rng() - 0.5) * 0.02, 0.003 + i * 0.006, (rng() - 0.5) * 0.02, 0, (rng() - 0.5) * 0.3, 0));
    p.solid(parts, { cast: false });
    p.size = [0.25, 0.03, 0.32];
    p.blocks = false;
  },

  sticky(p, d) {
    const [c, g] = makeCanvas(128, 128);
    drawSticky(g, 128, 128, d.text || '', d.color);
    const m = p.texMesh(new THREE.PlaneGeometry(0.075, 0.075), canvasTexture(c));
    m.position.set(0, 0.04, 0);
    p.size = [0.075, 0.08, 0.01];
    p.blocks = false;
  },

  // ---------------------------------------------------------------- wall mounted

  clock(p) {
    const R = 0.16;
    p.solid([CY(R, R, 0.04, '#2c2f36', 0, 0, 0.02, 32, Math.PI / 2, 0, 0)], { cast: false });
    const [c, g] = makeCanvas(256, 256);
    drawClockFace(g, 256);
    const face = p.texMesh(new THREE.CircleGeometry(R * 0.9, 32), canvasTexture(c));
    face.position.z = 0.0405;
    const handMat = new THREE.MeshBasicMaterial({ color: '#1b1b1f' });
    p.mats.push(handMat);
    const hand = (len, w) => {
      const geo = new THREE.BoxGeometry(w, len, 0.004);
      geo.translate(0, len / 2 - 0.012, 0);
      const m = new THREE.Mesh(geo, handMat);
      m.position.z = 0.046;
      p.group.add(m);
      return m;
    };
    p.hourHand = hand(R * 0.5, 0.013);
    p.minHand = hand(R * 0.76, 0.008);
    p.onTime = (text, minutes) => {
      p.minHand.rotation.z = -((minutes % 60) / 60) * Math.PI * 2;
      p.hourHand.rotation.z = -((minutes % 720) / 720) * Math.PI * 2;
    };
    p.size = [2 * R, 2 * R, 0.05];
    p.blocks = false;
  },

  whiteboard(p, d) {
    const W = d.width ?? 1.2, H = d.height ?? 0.8;
    p.solid([B(W + 0.04, H + 0.04, 0.025, '#b8bec6', 0, 0, 0.0125), B(W * 0.5, 0.02, 0.06, '#9aa1aa', 0, -H / 2 - 0.02, 0.04)], { cast: false });
    const [c, g] = makeCanvas(512, Math.round((512 * H) / W));
    drawWhiteboard(g, 512, c.height, d.lines || []);
    const board = p.texMesh(new THREE.PlaneGeometry(W, H), canvasTexture(c));
    board.position.z = 0.026;
    p.size = [W + 0.04, H + 0.04, 0.06];
    p.blocks = false;
    p.focus = { dist: 1.5, height: 0.1 };
  },

  poster(p, d) {
    const W = d.width ?? 0.5, H = d.height ?? 0.68;
    p.solid([B(W + 0.03, H + 0.03, 0.02, '#20232a', 0, 0, 0.01)], { cast: false });
    const [c, g] = makeCanvas(256, Math.round((256 * H) / W));
    drawPoster(g, 256, c.height, d);
    const m = p.texMesh(new THREE.PlaneGeometry(W, H), canvasTexture(c));
    m.position.z = 0.021;
    p.size = [W, H, 0.03];
    p.blocks = false;
  },

  window(p, d) {
    const W = d.width ?? 1.2, H = d.height ?? 1.0, f = '#f4f4f0';
    p.solid(
      [
        B(W + 0.08, 0.05, 0.05, f, 0, H / 2 + 0.025, 0.025),
        B(W + 0.08, 0.05, 0.05, f, 0, -H / 2 - 0.025, 0.025),
        B(0.05, H, 0.05, f, -W / 2 - 0.025, 0, 0.025),
        B(0.05, H, 0.05, f, W / 2 + 0.025, 0, 0.025),
        B(0.035, H, 0.03, f, 0, 0, 0.02),
        B(W, 0.035, 0.03, f, 0, 0, 0.02),
        B(W + 0.16, 0.035, 0.12, '#e5e2da', 0, -H / 2 - 0.06, 0.06),
      ],
      { cast: false },
    );
    const [c, g] = makeCanvas(256, 256);
    const sky = g.createLinearGradient(0, 0, 0, 256);
    sky.addColorStop(0, '#7cc4f2');
    sky.addColorStop(1, '#dff2ff');
    g.fillStyle = sky;
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = 'rgba(255,255,255,0.9)';
    for (const [x, y, r] of [[60, 60, 22], [84, 54, 26], [108, 62, 20], [180, 100, 16], [198, 94, 20]]) {
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = '#9fb3c4';
    for (let x = 0; x < 256; x += 28) {
      const h = 40 + ((x * 37) % 70);
      g.fillRect(x, 256 - h, 24, h);
    }
    const glass = p.glowMesh(new THREE.PlaneGeometry(W, H), { map: canvasTexture(c), toneMapped: false });
    glass.position.z = 0.006;
    p.size = [W + 0.16, H + 0.1, 0.12];
    p.blocks = false;
  },
};

const DEFAULT_STATE = {
  pc: { on: true },
  monitor: { screen: { mode: 'desktop' } },
  printer: { power: 'on', display: 'Ready', pages: 0 },
  powerstrip: { on: true },
  heater: { on: true },
  lamp: { on: true },
};

export function createProp(def, env) {
  if (!PROP_TYPES[def.type] || !BUILD[def.type]) throw new Error(`Unknown prop type "${def.type}" (prop "${def.id}")`);
  const p = new Prop(def, env);
  BUILD[def.type](p, def);
  if (def.blocks !== undefined) p.blocks = def.blocks;
  p.group.traverse((o) => {
    if (o.isMesh || o.isSprite) {
      o.userData.prop = p;
      o.userData.castShadow = o.castShadow;
    }
  });
  p.init = true; // the starting state shows as-is (no warm-up animations)
  p.setState({ ...(DEFAULT_STATE[def.type] || {}), ...(def.state || {}) });
  p.init = false;
  return p;
}

export const BUILDERS = BUILD;
