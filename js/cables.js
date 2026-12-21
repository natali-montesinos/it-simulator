// Cables between prop anchors ("printer.power" -> "strip.s5"). A cable drops
// from each end to the floor and runs along it, so cords tuck behind desks the
// way real ones do. If a cable is unplugged, its far end lies on the floor at
// "loose": [x, z] with the plug showing.
import * as THREE from '../vendor/three.module.min.js';
import { part, merge, mat, V } from './geo.js';
import { mulberry32, hashString } from './util.js';

const STYLE = {
  power: { color: '#1e2024', r: 0.0085, plug: 'power' },
  usb: { color: '#8e949c', r: 0.0055, plug: 'usb' },
  ethernet: { color: '#2f6fd6', r: 0.006, plug: 'ethernet' },
  hdmi: { color: '#1e2024', r: 0.007, plug: 'usb' },
};

const FLOOR_Y = 0.012;

// Plug shapes. Local +z is the way the cable leaves the plug; prongs point -z.
function plugGeometry(kind, color) {
  if (kind === 'usb')
    return {
      geo: merge([part(new THREE.BoxGeometry(0.018, 0.009, 0.034), '#34373d', mat(0, 0, 0.017)), part(new THREE.BoxGeometry(0.013, 0.005, 0.012), '#c4c8cc', mat(0, 0, -0.006))]),
      len: 0.034,
    };
  if (kind === 'ethernet')
    return {
      geo: merge([part(new THREE.BoxGeometry(0.016, 0.013, 0.03), '#a9cbff', mat(0, 0, 0.015)), part(new THREE.BoxGeometry(0.008, 0.003, 0.012), '#a9cbff', mat(0, 0.008, 0.012))]),
      len: 0.03,
    };
  return {
    geo: merge([
      part(new THREE.BoxGeometry(0.036, 0.03, 0.046), color, mat(0, 0, 0.023)),
      part(new THREE.BoxGeometry(0.004, 0.012, 0.018), '#c9a95c', mat(-0.008, 0, -0.009)),
      part(new THREE.BoxGeometry(0.004, 0.012, 0.018), '#c9a95c', mat(0.008, 0, -0.009)),
    ]),
    len: 0.046,
  };
}

// Path from exit point EA (leaving along dA) to exit point EB (leaving along dB).
function route(EA, dA, EB, dB, rng) {
  const landing = (E, d, other) => {
    if (Math.abs(d.y) > 0.7) {
      // straight up or down out of a socket: step sideways toward the other end
      const h = V(other.x - E.x, 0, other.z - E.z);
      if (h.lengthSq() < 1e-6) h.set(1, 0, 0);
      h.normalize();
      return V(E.x + h.x * 0.09, FLOOR_Y, E.z + h.z * 0.09);
    }
    return V(E.x + d.x * 0.1, FLOOR_Y, E.z + d.z * 0.1);
  };
  const fa = landing(EA, dA, EB), fb = landing(EB, dB, EA);
  const a1 = EA.clone().addScaledVector(dA, 0.035);
  const b1 = EB.clone().addScaledVector(dB, 0.035);
  const pts = [EA.clone(), a1];
  if (EA.y > 0.25) pts.push(V(fa.x, EA.y - 0.04, fa.z), V(fa.x, (EA.y + FLOOR_Y) * 0.45, fa.z));
  else if (EA.y > 0.06) pts.push(V((a1.x + fa.x) / 2, (EA.y + FLOOR_Y) / 2, (a1.z + fa.z) / 2));
  pts.push(fa);
  const run = fa.distanceTo(fb);
  const n = Math.floor(run / 0.45);
  const side = V(-(fb.z - fa.z), 0, fb.x - fa.x);
  if (side.lengthSq() > 1e-8) side.normalize();
  for (let i = 1; i <= n; i++) {
    const q = fa.clone().lerp(fb, i / (n + 1)).addScaledVector(side, (rng() - 0.5) * 0.08);
    q.y = FLOOR_Y;
    pts.push(q);
  }
  pts.push(fb);
  if (EB.y > 0.25) pts.push(V(fb.x, (EB.y + FLOOR_Y) * 0.45, fb.z), V(fb.x, EB.y - 0.04, fb.z));
  else if (EB.y > 0.06) pts.push(V((b1.x + fb.x) / 2, (EB.y + FLOOR_Y) / 2, (b1.z + fb.z) / 2));
  pts.push(b1, EB.clone());
  // drop points that sit on top of each other (they upset the curve)
  const out = [pts[0]];
  for (const p of pts.slice(1)) if (p.distanceTo(out[out.length - 1]) > 0.006) out.push(p);
  return out;
}

export class Cable {
  constructor(def, props) {
    this.def = def;
    this.id = def.id;
    this.props = props;
    const st = STYLE[def.type || 'power'] || STYLE.power;
    this.style = { ...st, color: def.color || st.color };
    this.state = { from: def.from, to: def.to, plugged: def.plugged !== false, loose: def.loose, looseAngle: def.looseAngle };
    this.group = new THREE.Group();
    this.group.name = `cable:${def.id}`;
    this.mat = new THREE.MeshLambertMaterial({ color: this.style.color });
    this.plugMat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.seed = hashString(def.id);
    this.rebuild();
  }

  end(spec) {
    const [pid, anchor] = String(spec).split('.');
    const prop = this.props.get(pid);
    const a = prop && prop.anchorWorld(anchor);
    if (!a) throw new Error(`Cable "${this.id}": can't find anchor "${spec}"`);
    return a;
  }

  setState(patch) {
    Object.assign(this.state, patch);
    this.rebuild();
  }

  addPlug(kind, at, dir) {
    const { geo, len } = plugGeometry(kind, this.style.color);
    const m = new THREE.Mesh(geo, this.plugMat);
    m.position.copy(at);
    m.quaternion.setFromUnitVectors(V(0, 0, 1), dir);
    m.castShadow = true;
    this.group.add(m);
    return len;
  }

  rebuild() {
    for (const c of [...this.group.children]) {
      this.group.remove(c);
      c.geometry.dispose();
    }
    const rng = mulberry32(this.seed);
    const A = this.end(this.state.from);
    let Bp, Bd, Bfixed = false;
    if (this.state.plugged) {
      const b = this.end(this.state.to);
      Bp = b.p;
      Bd = b.d;
      Bfixed = b.fixed;
    } else {
      const [x, z] = this.state.loose || [A.p.x + 0.3, A.p.z + 0.3];
      Bp = V(x, 0.016, z);
      if (this.state.looseAngle != null) {
        const ang = (this.state.looseAngle * Math.PI) / 180;
        Bd = V(Math.sin(ang), 0, Math.cos(ang));
      } else {
        Bd = V(A.p.x - x, 0, A.p.z - z);
        if (Bd.lengthSq() < 1e-6) Bd.set(1, 0, 0);
        Bd.normalize().applyAxisAngle(V(0, 1, 0), 0.6);
      }
    }
    const lenA = A.fixed ? 0 : this.addPlug(this.style.plug, A.p, A.d);
    const lenB = Bfixed ? 0 : this.addPlug(this.style.plug, Bp, Bd);
    const EA = A.p.clone().addScaledVector(A.d, lenA);
    const EB = Bp.clone().addScaledVector(Bd, lenB);
    const curve = new THREE.CatmullRomCurve3(route(EA, A.d, EB, Bd, rng), false, 'centripetal');
    const segs = Math.max(24, Math.ceil(curve.getLength() * 60));
    const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, segs, this.style.r, 6, false), this.mat);
    tube.receiveShadow = true;
    this.group.add(tube);
  }
}
