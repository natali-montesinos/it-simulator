// The game: loads a scenario file, builds the room, and runs the loop of
// walking over to things, picking actions, and watching the clock.
import * as THREE from '../vendor/three.module.min.js';
import { ScenarioRun } from './scenario.js';
import { createProp } from './props.js';
import { Cable } from './cables.js';
import { Character } from './character.js';
import { buildRoom } from './room.js';
import { NavGrid } from './nav.js';
import { PROP_TYPES } from './catalog.js';
import { clamp, damp, DEG, sleep } from './util.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const WALK_SPEED = 2.1; // m/s
const PLAYER_LOOK = {
  skin: '#d9a77f',
  hair: '#3a2618',
  hairStyle: 'short',
  shirt: '#24476b',
  collar: '#2f5d8a',
  pants: '#b39b78',
  shoes: '#3b2f2a',
  badge: true,
};
const MOVE_KEYS = { w: [0, -1], arrowup: [0, -1], s: [0, 1], arrowdown: [0, 1], a: [-1, 0], arrowleft: [-1, 0], d: [1, 0], arrowright: [1, 0] };

export class Game {
  constructor({ canvas, ui, sfx }) {
    this.canvas = canvas;
    this.ui = ui;
    this.sfx = sfx;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    this.camera = new THREE.PerspectiveCamera(36, 2, 0.05, 80);
    this.ray = new THREE.Raycaster();
    this.pointer = new THREE.Vector2(-9, -9);
    this.pointerPx = [0, 0];
    this.pointerIn = false;
    this.mode = 'empty'; // empty | attract | intro | play | busy | ended
    this.time = 0;
    this.last = performance.now();
    this.cam = { pos: V(3, 6, 12), look: V(3, 0.5, 2), shot: null, lambda: 3 };
    this.keys = new Set();
    this.lastKeyT = -99;
    this.faded = new Set();
    this.hover = null;
    this.menuTarget = null;
    this.path = null;
    this.onArrive = null;
    this.onQuit = null;
    this.bindInput();
    ui.on('notes', () => this.run && ui.openNotes(this.run, this.def));
    ui.on('look', () => this.lookAround());
    ui.on('pause', () => this.pause());
    ui.on('ticket', () => this.def && ui.showTicket(this.def));
    window.addEventListener('resize', () => this.resize());
    this.resize();
    requestAnimationFrame(this.loop);
  }

  // ------------------------------------------------------------ loading

  async load(url) {
    const res = await fetch(url, { cache: 'no-cache' });
    if (!res.ok) throw new Error(`Couldn't load ${url} (HTTP ${res.status})`);
    const def = await res.json();
    this.build(def);
    return def;
  }

  build(def) {
    this.dispose();
    this.def = def;
    this.run = new ScenarioRun(def);
    const scene = (this.scene = new THREE.Scene());
    this.env = { sfx: this.sfx };
    this.room = buildRoom(def.room || {});
    scene.add(this.room.group, ...this.room.lights);
    this.W = this.room.W;
    this.D = this.room.D;

    this.props = new Map();
    for (const pd of def.props || []) {
      const p = createProp(pd, this.env);
      this.place(p, pd);
      this.props.set(p.id, p);
      scene.add(p.group);
    }
    this.cables = new Map();
    for (const cd of def.cables || []) {
      const c = new Cable(cd, this.props);
      this.cables.set(c.id, c);
      scene.add(c.group);
    }

    this.player = new Character(def.player?.look || PLAYER_LOOK, { voice: 0.9 });
    this.player.onStep = () => this.sfx.step();
    scene.add(this.player.root);
    this.player.root.visible = false;
    const cl = def.client || {};
    this.client = new Character(cl.look || {}, { voice: cl.voice ?? 1.25 });
    this.client.setExpression(cl.mood || 'neutral');
    scene.add(this.client.root);
    this.placeClient();

    this.nav = new NavGrid(this.W, this.D);
    for (const p of this.props.values()) {
      if (!p.blocks) continue;
      const [w, d] = p.def.footprint || [p.size[0], p.size[2]];
      this.nav.blockRect(p.group.position.x, p.group.position.z, w / 2, d / 2, p.group.rotation.y);
    }
    const cp = this.client.root.position;
    this.nav.blockCircle(cp.x, cp.z, 0.28);
    const dp = this.room.door.panel;
    this.nav.blockRect(dp.cx, dp.cz, dp.hw, dp.hd);

    // things you can click
    this.targets = [];
    this.pickables = [this.room.floor];
    this.fadeables = [];
    for (const p of this.props.values()) {
      // "partOf": clicking this prop counts as clicking another (keyboard -> computer)
      const own = this.run.hasActions(p.id) ? p.id : null;
      const t = own || (p.def.partOf && this.run.hasActions(p.def.partOf) ? p.def.partOf : null);
      if (own) this.targets.push(own);
      p.group.traverse((o) => {
        if (!o.isMesh) return;
        o.userData.target = t;
        this.pickables.push(o);
        this.fadeables.push(o);
      });
    }
    const ct = this.run.hasActions('client') ? 'client' : null;
    if (ct) this.targets.push(ct);
    for (const m of this.client.meshes) {
      m.userData.target = ct;
      this.pickables.push(m);
      this.fadeables.push(m);
    }
    this.fadeables.push(...this.player.meshes);

    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.12, 0.17, 24), new THREE.MeshBasicMaterial({ color: '#2ec4b6', transparent: true, opacity: 0, depthWrite: false }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.01;
    scene.add(this.marker);

    this.path = null;
    this.onArrive = null;
    this.menuTarget = null;
    this.hover = null;
    this.faded.clear();
    this.timeProps(0);
    this.mode = 'loaded';
    const v = this.roomView();
    this.cam.pos.copy(v.pos);
    this.cam.look.copy(v.look);
    this.cam.shot = null;
  }

  dispose() {
    if (!this.scene) return;
    this.scene.traverse((o) => {
      o.geometry?.dispose?.();
      const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
      for (const m of ms) {
        m.map?.dispose?.();
        m.dispose();
      }
    });
    this.scene = null;
  }

  place(p, pd) {
    const info = PROP_TYPES[pd.type];
    let x = 0, z = 0, y = pd.y ?? 0, rot = (pd.rot ?? 0) * DEG;
    if (pd.wall) {
      const at = pd.at ?? 1;
      y = pd.y ?? info.y ?? 1;
      if (pd.wall === 'back') [x, z, rot] = [at, 0, 0];
      else if (pd.wall === 'left') [x, z, rot] = [0, at, 90 * DEG];
      else [x, z, rot] = [this.W, at, -90 * DEG];
    } else if (pd.pos) [x, z] = pd.pos;
    if (pd.on) {
      const base = this.props.get(pd.on);
      if (!base) throw new Error(`Prop "${pd.id}" sits on "${pd.on}", which isn't listed before it.`);
      y = base.group.position.y + base.top + (pd.y ?? 0);
    }
    p.group.position.set(x, y, z);
    p.group.rotation.y = rot;
  }

  placeClient() {
    const cl = this.def.client || {};
    const yaw = (cl.rot ?? 180) * DEG;
    const seat = cl.seat ? this.props.get(cl.seat) : null;
    this.client.homeYaw = yaw;
    this.client.root.rotation.y = yaw;
    this.client.targetYaw = yaw;
    this.client.seatProp = seat;
    if (seat) {
      this.client.setPose('sit', seat.seat ?? 0.42);
      seat.group.rotation.y = yaw;
      this.seatClient();
    } else {
      const [x, z] = cl.pos || [this.W / 2, this.D / 2];
      this.client.root.position.set(x, 0, z);
      this.client.setPose(cl.pose || 'stand');
    }
  }

  // keep a seated client on their (swiveling) chair
  seatClient() {
    const seat = this.client.seatProp;
    const yaw = this.client.root.rotation.y;
    seat.group.rotation.y = yaw;
    const c = seat.group.position;
    this.client.root.position.set(c.x - Math.sin(yaw) * 0.06, 0, c.z - Math.cos(yaw) * 0.06);
  }

  // ------------------------------------------------------------ flow

  attract() {
    this.mode = 'attract';
    this.player.root.visible = false;
    this.client.setAction('type');
  }

  async start() {
    const def = this.def;
    this.mode = 'intro';
    this.ui.hideAll();
    this.client.setAction('type');
    await this.ui.ticket(def);
    this.ui.hud(def, this.run);
    this.room.door.open(1);
    this.sfx.door();
    const [ox, oz] = this.room.door.outside;
    const [ix, iz] = this.room.door.inside;
    this.player.root.position.set(ox, 0, oz);
    this.player.root.rotation.y = Math.atan2(ix - ox, iz - oz);
    this.player.targetYaw = this.player.root.rotation.y;
    this.player.root.visible = true;
    await sleep(350);
    await new Promise((res) => {
      this.path = [[ix, iz]];
      this.onArrive = res;
    });
    this.client.setAction(null);
    this.clientFace(this.player.root.position);
    this.faceTarget('client');
    await sleep(300);
    if (def.client?.greeting) {
      this.shotTwo();
      await this.speak(def.client.greeting);
    }
    this.roomShot();
    this.mode = 'play';
    this.ui.toast(
      `<span class="ico">👆</span><span><b>Click</b> anything to walk over and inspect it. <b>Click ${escapeHtml(def.client?.name || 'the client')}</b> to ask questions. Every action costs time.</span>`,
      { ms: 7000, kind: 'hint' },
    );
  }

  restart() {
    this.ui.hideAll();
    this.build(this.def);
    this.start();
  }

  quit() {
    this.ui.hideAll();
    this.build(this.def);
    this.attract();
    this.onQuit?.();
  }

  pause() {
    if (this.mode !== 'play') return;
    this.ui.closeMenu();
    this.ui.pause({ onRestart: () => this.restart(), onQuit: () => this.quit() });
  }

  async speak(text, prompt = null) {
    this.client.talking = true;
    this.client.setAction('talk');
    await this.ui.dialog({ kind: 'speech', name: this.def.client?.name || '', text, prompt, voice: this.client.voice });
    this.client.talking = false;
    this.client.setAction(null);
  }

  // ------------------------------------------------------------ actions

  openMenu(target) {
    if (this.mode !== 'play') return;
    this.menuTarget = target;
    this.targetObj(target)?.setHighlight(0.5);
    if (target === 'client') this.clientFace(this.player.root.position);
    const cl = this.def.client || {};
    // on wide screens the menu sits beside what you clicked instead of on top of it
    // (judged from the room view, where the camera is heading, so it doesn't flip after a close-up)
    const obj = this.targetObj(target);
    const at = target === 'client' ? this.client.headPos : new THREE.Box3().setFromObject(obj.group).getCenter(V());
    const rv = this.roomView();
    const cam = this.camera.clone();
    cam.position.copy(rv.pos);
    cam.lookAt(rv.look);
    cam.updateMatrixWorld();
    this.ui.openMenu({
      title: target === 'client' ? `Talk to ${cl.name}` : this.targetName(target),
      subtitle: target === 'client' ? cl.title || '' : '',
      side: at.project(cam).x > 0 ? 'left' : 'right',
      items: this.run.available(target),
      onPick: (id) => this.perform(target, id),
      onClose: () => {
        this.targetObj(target)?.setHighlight(this.hover === target ? 1 : 0);
        if (this.menuTarget === target) this.menuTarget = null;
      },
    });
  }

  async perform(target, id) {
    if (this.mode !== 'play') return;
    const plan = this.run.perform(target, id);
    if (!plan) return;
    this.mode = 'busy';
    this.ui.closeMenu(true);
    this.setHover(null);
    this.ui.tip(null);
    const isClient = target === 'client';
    const prop = this.props.get(target);
    this.faceTarget(target);

    const anim = plan.anim || (isClient ? 'talk' : this.guessAnim(prop));
    if (anim === 'crouch') this.player.setPose('crouch');
    else if (anim !== 'talk') this.player.setAction(anim);
    if (isClient) {
      this.clientFace(this.player.root.position);
      this.shotTwo();
    } else if (plan.focus !== false) this.shotFocus(plan.focus || target);
    if (plan.face) this.client.setExpression(plan.face);
    if (!plan.repeated) {
      if (plan.sound) this.sfx.play(plan.sound);
      else if (anim === 'type') this.sfx.typing();
      else if (anim === 'phone') this.sfx.phone();
      else if (!isClient) this.sfx.rummage();
    }
    await sleep(plan.repeated ? 250 : 700);

    this.applyWorld(plan);
    if (plan.minutes > 0) {
      this.sfx.tick(plan.minutes);
      this.ui.advanceClock(this.run, plan.minutes, (m) => this.timeProps(m));
    }
    if (plan.clue) {
      this.ui.clue(plan.clue, this.run.clues.length);
      this.sfx.note();
    }
    if (plan.result) await this.ui.dialog({ kind: 'narration', text: plan.result, prompt: isClient ? plan.ask : null, repeated: plan.repeated });
    if (plan.say) {
      this.clientFace(this.player.root.position);
      if (!isClient) this.shotTwo();
      await this.speak(plan.say, isClient && !plan.result ? plan.ask : null);
    }
    this.player.setPose('stand');
    this.player.setAction(null);
    this.roomShot();
    if (this.run.ending) {
      await this.finish();
      return;
    }
    this.mode = 'play';
    this.openMenu(target);
  }

  guessAnim(prop) {
    if (!prop) return 'use';
    const top = prop.group.position.y + prop.size[1];
    return top < 0.35 ? 'crouch' : 'use';
  }

  applyWorld(plan) {
    for (const [id, patch] of Object.entries(plan.props || {})) this.props.get(id)?.setState(patch);
    for (const [id, patch] of Object.entries(plan.cables || {})) {
      const c = this.cables.get(id);
      if (!c) continue;
      c.setState(patch);
      this.sfx.plug();
    }
  }

  timeProps(m) {
    const { text } = this.run.clock(m);
    const total = this.run.start + m;
    for (const p of this.props.values()) p.onTime(text, total);
  }

  async finish() {
    this.mode = 'ended';
    this.ui.closeMenu(true);
    this.ui.kbdPrompt(null);
    this.setHover(null);
    const sum = this.run.summary();
    if (sum.success) {
      this.client.setExpression('happy');
      this.sfx.chime();
    } else {
      this.client.setExpression('annoyed');
      this.sfx.fail();
    }
    this.saveBest(sum);
    await sleep(600);
    await this.ui.ending(sum);
    this.ui.debrief(sum, this.def, this.run, { onReplay: () => this.restart(), onMenu: () => this.quit() });
  }

  saveBest(sum) {
    if (!sum.success || !this.def.id) return;
    const key = `itsim-best:${this.def.id}`;
    let best = null;
    try {
      best = JSON.parse(localStorage.getItem(key));
    } catch (_) {
      /* ignore */
    }
    if (!best || sum.stars > best.stars || (sum.stars === best.stars && sum.minutes < best.minutes)) {
      localStorage.setItem(key, JSON.stringify({ stars: sum.stars, minutes: sum.minutes }));
    }
  }

  // ------------------------------------------------------------ moving around

  targetObj(id) {
    return id === 'client' ? this.client : this.props.get(id);
  }

  targetName(id) {
    return id === 'client' ? this.def.client?.name || 'Client' : this.props.get(id)?.name || id;
  }

  walkTo(x, z, onArrive = null) {
    const pos = this.player.root.position;
    const path = this.nav.findPath(pos.x, pos.z, x, z);
    this.onArrive = null;
    if (!path || !path.length) {
      this.path = null;
      onArrive?.();
      return;
    }
    const end = path[path.length - 1];
    if (path.length === 1 && Math.hypot(end[0] - pos.x, end[1] - pos.z) < 0.06) {
      this.path = null;
      onArrive?.();
      return;
    }
    this.path = path;
    this.onArrive = onArrive;
  }

  approach(target) {
    if (this.mode !== 'play') return;
    this.ui.closeMenu();
    const [x, z] = target === 'client' ? this.clientSpot() : this.standSpot(target);
    this.walkTo(x, z, () => {
      this.faceTarget(target);
      this.openMenu(target);
    });
  }

  standSpot(target) {
    const p = this.props.get(target);
    if (p.def.stand) return p.def.stand;
    const pos = this.player.root.position;
    const c = p.group.position, yaw = p.group.rotation.y;
    const fwd = p.forward;
    const [w, , d] = p.size;
    const prefD = p.wall ? 0.45 : d / 2 + 0.42;
    const pref = [c.x + fwd.x * prefD, c.z + fwd.z * prefD];
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    let best = null;
    for (const m of [0.36, 0.5, 0.66, 0.85, 1.1, 1.4]) {
      let bs = Infinity;
      for (let k = 0; k < 48; k++) {
        const a = (k / 48) * Math.PI * 2;
        const lx = Math.sin(a), lz = Math.cos(a);
        const s = Math.min((w / 2 + m) / Math.max(Math.abs(lx), 1e-6), (d / 2 + m) / Math.max(Math.abs(lz), 1e-6));
        const x = c.x + lx * s * cs + lz * s * sn, z = c.z - lx * s * sn + lz * s * cs;
        if (!this.nav.free(x, z)) continue;
        const score = Math.hypot(x - pref[0], z - pref[1]) + 0.2 * Math.hypot(x - pos.x, z - pos.z);
        if (score < bs) {
          bs = score;
          best = [x, z];
        }
      }
      if (best) return best;
    }
    return this.nav.nearestFree(pref[0], pref[1]) || [pos.x, pos.z];
  }

  clientSpot() {
    const c = this.client.root.position, pos = this.player.root.position;
    for (const r of [0.8, 0.95, 1.15, 1.4]) {
      let best = null, bs = Infinity;
      for (let k = 0; k < 32; k++) {
        const a = (k / 32) * Math.PI * 2;
        const x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r;
        if (!this.nav.free(x, z)) continue;
        const score = Math.hypot(x - pos.x, z - pos.z) * 0.4 + (c.z + r - z) * 0.7;
        if (score < bs) {
          bs = score;
          best = [x, z];
        }
      }
      if (best) return best;
    }
    return [pos.x, pos.z];
  }

  faceTarget(target) {
    const o = this.targetObj(target);
    if (!o) return;
    const c = target === 'client' ? this.client.root.position : new THREE.Box3().setFromObject(o.group).getCenter(V());
    const p = this.player.root.position;
    if (Math.hypot(c.x - p.x, c.z - p.z) > 0.05) this.player.targetYaw = Math.atan2(c.x - p.x, c.z - p.z);
  }

  clientFace(pt) {
    const c = this.client.root.position;
    this.client.targetYaw = Math.atan2(pt.x - c.x, pt.z - c.z);
    this.clientIdle = 0;
  }

  updatePlayer(dt) {
    const pl = this.player, pos = pl.root.position;
    let moving = false;
    if (this.path && this.path.length) {
      const [tx, tz] = this.path[0];
      const dx = tx - pos.x, dz = tz - pos.z, dist = Math.hypot(dx, dz);
      const step = WALK_SPEED * dt;
      if (dist <= step) {
        pos.x = tx;
        pos.z = tz;
        this.path.shift();
        if (!this.path.length) {
          this.path = null;
          const cb = this.onArrive;
          this.onArrive = null;
          cb?.();
        }
      } else {
        pos.x += (dx / dist) * step;
        pos.z += (dz / dist) * step;
        pl.targetYaw = Math.atan2(dx, dz);
      }
      moving = true;
    } else if (this.mode === 'play' && this.keys.size) {
      let ix = 0, iz = 0;
      for (const k of this.keys) {
        const m = MOVE_KEYS[k];
        if (m) {
          ix += m[0];
          iz += m[1];
        }
      }
      const len = Math.hypot(ix, iz);
      if (len > 0) {
        const vx = (ix / len) * WALK_SPEED * dt, vz = (iz / len) * WALK_SPEED * dt;
        if (this.nav.free(pos.x + vx, pos.z + vz)) {
          pos.x += vx;
          pos.z += vz;
        } else if (this.nav.free(pos.x + vx, pos.z)) pos.x += vx;
        else if (this.nav.free(pos.x, pos.z + vz)) pos.z += vz;
        pl.targetYaw = Math.atan2(ix, iz);
        moving = true;
      }
    }
    pl.speed = damp(pl.speed, moving ? WALK_SPEED : 0, 14, dt);
  }

  nearbyTarget() {
    const p = this.player.root.position;
    let best = null, bd = 0.85;
    for (const id of this.targets) {
      let d;
      if (id === 'client') d = Math.hypot(this.client.root.position.x - p.x, this.client.root.position.z - p.z) - 0.35;
      else {
        const o = this.props.get(id);
        const box = new THREE.Box3().setFromObject(o.group);
        const cx = clamp(p.x, box.min.x, box.max.x), cz = clamp(p.z, box.min.z, box.max.z);
        d = Math.hypot(cx - p.x, cz - p.z);
      }
      if (d < bd) {
        bd = d;
        best = id;
      }
    }
    return best;
  }

  // ------------------------------------------------------------ input

  bindInput() {
    const cv = this.canvas;
    const setPointer = (e) => {
      const r = cv.getBoundingClientRect();
      this.pointerPx = [e.clientX, e.clientY];
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    };
    cv.addEventListener('pointermove', (e) => {
      this.pointerIn = e.pointerType === 'mouse';
      setPointer(e);
    });
    cv.addEventListener('pointerleave', () => {
      this.pointerIn = false;
      this.setHover(null);
      this.ui.tip(null);
    });
    cv.addEventListener('pointerdown', (e) => {
      setPointer(e);
      this.down = [e.clientX, e.clientY];
    });
    cv.addEventListener('pointerup', (e) => {
      if (!this.down) return;
      const [x, y] = this.down;
      this.down = null;
      if (Math.hypot(e.clientX - x, e.clientY - y) > 12) return;
      setPointer(e);
      this.click();
    });
    window.addEventListener('keydown', (e) => this.onKey(e, true));
    window.addEventListener('keyup', (e) => this.onKey(e, false));
    window.addEventListener('blur', () => this.keys.clear());
  }

  onKey(e, down) {
    const k = e.key.toLowerCase();
    if (!down) {
      this.keys.delete(k);
      return;
    }
    if (e.repeat && !MOVE_KEYS[k]) return;
    if (this.ui.handleKey(e)) return;
    if (this.mode !== 'play') return;
    if (MOVE_KEYS[k]) {
      e.preventDefault();
      this.keys.add(k);
      this.lastKeyT = this.time;
      if (this.path || this.ui.menuOpen) {
        this.path = null;
        this.onArrive = null;
        this.ui.closeMenu();
      }
      return;
    }
    if (k === 'e' || k === 'enter') {
      const t = this.nearbyTarget();
      if (t) {
        e.preventDefault();
        this.approach(t);
      }
    } else if (k === 'q') this.lookAround();
    else if (k === 'n') this.ui.openNotes(this.run, this.def);
    else if (k === 'escape') this.pause();
  }

  pick() {
    this.ray.setFromCamera(this.pointer, this.camera);
    for (const h of this.ray.intersectObjects(this.pickables, false)) {
      if (!h.object.visible) continue;
      if (h.object.userData.target) return { target: h.object.userData.target, point: h.point };
      return { floor: true, point: h.point };
    }
    return null;
  }

  click() {
    if (this.mode !== 'play') return;
    const hit = this.pick();
    if (!hit) return;
    this.sfx.click();
    if (hit.target) {
      this.approach(hit.target);
      return;
    }
    this.ui.closeMenu();
    const [x, z] = this.nav.nearestFree(hit.point.x, hit.point.z) || [hit.point.x, hit.point.z];
    this.walkTo(x, z);
    this.marker.position.set(x, 0.01, z);
    this.marker.material.opacity = 0.9;
    this.marker.scale.setScalar(1);
  }

  setHover(target) {
    if (target === this.hover) return;
    if (this.hover) this.targetObj(this.hover)?.setHighlight(this.hover === this.menuTarget ? 0.5 : 0);
    this.hover = target;
    if (target) {
      this.targetObj(target)?.setHighlight(1);
      this.sfx.hover();
    }
    this.canvas.style.cursor = target ? 'pointer' : 'default';
  }

  updateHover() {
    if (this.mode !== 'play' || !this.pointerIn) {
      if (this.hover) this.setHover(null);
      this.ui.tip(null);
      return;
    }
    const hit = this.pick();
    const t = hit && hit.target ? hit.target : null;
    this.setHover(t);
    this.ui.tip(t ? this.targetName(t) : null, this.pointerPx[0], this.pointerPx[1]);
  }

  lookAround() {
    if (this.mode !== 'play') return;
    const items = [];
    for (const id of this.targets) {
      const o = this.targetObj(id);
      o.setHighlight(0.8);
      let pos;
      if (id === 'client') pos = this.client.headPos.add(V(0, 0.38, 0));
      else {
        const box = new THREE.Box3().setFromObject(o.group);
        pos = V((box.min.x + box.max.x) / 2, box.max.y + 0.1, (box.min.z + box.max.z) / 2);
      }
      items.push({ text: this.targetName(id), pos });
    }
    this.ui.showLabels(items, 3000);
    clearTimeout(this.lookT);
    this.lookT = setTimeout(() => {
      for (const id of this.targets) this.targetObj(id)?.setHighlight(id === this.hover ? 1 : id === this.menuTarget ? 0.5 : 0);
    }, 3000);
  }

  // ------------------------------------------------------------ camera

  narrowK() {
    const a = this.camera.aspect;
    return a < 1.45 ? clamp(Math.pow(1.45 / a, 0.9), 1, 2.5) : 1;
  }

  roomView() {
    const W = this.W, D = this.D;
    const s = Math.max(W / 6.5, D / 5);
    const look = V(W / 2, 0.4, D * 0.46);
    const playing = this.mode === 'play' || this.mode === 'busy' || this.mode === 'intro';
    if (playing && this.player) {
      const p = this.player.root.position;
      look.x += clamp(p.x - W / 2, -3, 3) * 0.2;
      look.z += clamp(p.z - D / 2, -3, 3) * 0.1;
    }
    const off = V(0, 5.7, 7.3).multiplyScalar(s * this.narrowK());
    if (this.mode === 'attract' || this.mode === 'loaded') off.applyAxisAngle(V(0, 1, 0), Math.sin(this.time * 0.13) * 0.2);
    return { pos: look.clone().add(off), look };
  }

  clampShot(pos) {
    pos.x = clamp(pos.x, 0.15, this.W - 0.15);
    pos.z = Math.max(0.2, pos.z);
    pos.y = Math.max(0.12, pos.y);
    return pos;
  }

  shotFocus(spec) {
    const s = typeof spec === 'string' ? { target: spec } : { ...spec };
    const prop = this.props.get(s.target);
    if (!prop) return;
    const box = new THREE.Box3().setFromObject(prop.group);
    const center = box.getCenter(V()), size = box.getSize(V());
    const r = Math.max(size.x, size.y, size.z);
    const f = prop.focus || {};
    const dist = (s.dist ?? f.dist ?? clamp(r * 2.2, 0.8, 3)) * this.narrowK();
    const height = s.height ?? f.height ?? dist * 0.45;
    const dir = prop.forward.setY(0);
    if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1);
    dir.normalize();
    const toCam = this.roomView().pos.sub(center).setY(0).normalize();
    dir.lerp(toCam, 0.3).normalize();
    if (s.yaw) dir.applyAxisAngle(V(0, 1, 0), s.yaw * DEG);
    const look = center.clone();
    look.y += f.up || 0;
    if (s.lookY != null) look.y = s.lookY;
    const pos = look.clone().addScaledVector(dir, dist);
    pos.y = look.y + height;
    // landscape: the dialog box covers the bottom of the screen, so aim a little low and the subject sits higher.
    // portrait: the HUD and toasts take the top, so keep the subject centred.
    if (this.camera.aspect >= 1) look.y -= dist * 0.1;
    this.setShot({ pos: this.clampShot(pos), look, subject: prop });
  }

  shotTwo() {
    const a = this.player.headPos, b = this.client.headPos;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const d = V(b.x - a.x, 0, b.z - a.z);
    const len = Math.max(0.5, d.length());
    d.normalize();
    const perp = V(-d.z, 0, d.x);
    if (perp.z < 0) perp.negate();
    perp.lerp(V(0, 0, 1), 0.4).normalize();
    const dist = (2.2 + len * 0.9) * this.narrowK();
    const pos = mid.clone().addScaledVector(perp, dist);
    pos.y += 0.7;
    this.setShot({ pos: this.clampShot(pos), look: mid.clone().add(V(0, -0.12, 0)), subject: null, keep: [this.player, this.client] });
  }

  setShot(shot) {
    this.cam.shot = shot;
    this.cam.lambda = 3.2;
    this.updateFades();
  }

  roomShot() {
    this.cam.shot = null;
    this.cam.lambda = 2.6;
    this.updateFades();
  }

  updateFades() {
    const want = new Set();
    const shot = this.cam.shot;
    if (shot) {
      for (const o of [[0, 0, 0], [0.12, 0.05, 0], [-0.12, 0.05, 0], [0, 0.15, 0], [0, -0.05, 0]]) {
        const tgt = shot.look.clone().add(V(...o));
        const dir = tgt.clone().sub(shot.pos);
        const dist = dir.length();
        dir.normalize();
        this.ray.set(shot.pos, dir);
        this.ray.far = Math.max(0.01, dist - 0.08);
        for (const h of this.ray.intersectObjects(this.fadeables, false)) {
          const owner = h.object.userData.prop || h.object.userData.char;
          if (!owner || owner === shot.subject || (shot.keep && shot.keep.includes(owner))) continue;
          want.add(owner);
        }
      }
      this.ray.far = Infinity;
    }
    for (const o of [...this.faded]) {
      if (want.has(o)) continue;
      o.setFade(1);
      this.faded.delete(o);
    }
    for (const o of want) {
      if (this.faded.has(o)) continue;
      o.setFade(o.ghost ?? 0.15);
      this.faded.add(o);
    }
  }

  updateCamera(dt) {
    const t = this.cam.shot || this.roomView();
    const l = this.cam.lambda;
    this.cam.pos.set(damp(this.cam.pos.x, t.pos.x, l, dt), damp(this.cam.pos.y, t.pos.y, l, dt), damp(this.cam.pos.z, t.pos.z, l, dt));
    this.cam.look.set(damp(this.cam.look.x, t.look.x, l, dt), damp(this.cam.look.y, t.look.y, l, dt), damp(this.cam.look.z, t.look.z, l, dt));
    this.camera.position.copy(this.cam.pos);
    this.camera.lookAt(this.cam.look);
  }

  // ------------------------------------------------------------ loop

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  loop = (now) => {
    requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.last) / 1000));
    this.last = now;
    this.time += dt;
    if (!this.scene) return;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  };

  update(dt) {
    this.updatePlayer(dt);
    this.player.update(dt, this.time);
    const cl = this.client;
    if (this.mode === 'play' && this.menuTarget !== 'client' && !cl.talking) {
      this.clientIdle = (this.clientIdle || 0) + dt;
      if (this.clientIdle > 2.5 && cl.targetYaw !== cl.homeYaw) {
        cl.targetYaw = cl.homeYaw;
        if (cl.seatProp) cl.setAction('type');
      }
    }
    if (cl.targetYaw !== cl.homeYaw && cl.action === 'type') cl.setAction(null);
    cl.update(dt, this.time);
    if (cl.seatProp) this.seatClient();
    for (const p of this.props.values()) {
      p.time += dt;
      p.update(dt);
    }
    this.room.update(dt);
    if (this.marker.material.opacity > 0) {
      this.marker.material.opacity = Math.max(0, this.marker.material.opacity - dt * 1.6);
      this.marker.scale.setScalar(1 + (0.9 - this.marker.material.opacity) * 0.5);
    }
    this.updateCamera(dt);
    this.updateHover();
    this.ui.updateLabels(this.camera, window.innerWidth, window.innerHeight);
    const near = this.mode === 'play' && this.time - this.lastKeyT < 8 && !this.ui.menuOpen ? this.nearbyTarget() : null;
    this.ui.kbdPrompt(near ? `<kbd>E</kbd> ${escapeHtml(near === 'client' ? `Talk to ${this.targetName(near)}` : this.targetName(near))}` : null);
  }
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}
