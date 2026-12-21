// Walkable-floor grid with A* pathfinding. The room floor spans x 0..w, z 0..d.
// Obstacles are inflated by the walker's radius, so a free cell is a place the
// character's center can stand.

class Heap {
  constructor() {
    this.a = [];
  }
  get size() {
    return this.a.length;
  }
  push(item, pri) {
    const a = this.a;
    a.push([pri, item]);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p][0] <= a[i][0]) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }
  pop() {
    const a = this.a;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1, r = l + 1;
        let m = i;
        if (l < a.length && a[l][0] < a[m][0]) m = l;
        if (r < a.length && a[r][0] < a[m][0]) m = r;
        if (m === i) break;
        [a[m], a[i]] = [a[i], a[m]];
        i = m;
      }
    }
    return top[1];
  }
}

export class NavGrid {
  constructor(w, d, { cell = 0.1, radius = 0.22 } = {}) {
    this.w = w;
    this.d = d;
    this.cell = cell;
    this.r = radius;
    this.cols = Math.ceil(w / cell);
    this.rows = Math.ceil(d / cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let j = 0; j < this.rows; j++) {
      for (let i = 0; i < this.cols; i++) {
        const [x, z] = this.center(i, j);
        if (x < radius || x > w - radius || z < radius || z > d - radius) this.blocked[j * this.cols + i] = 1;
      }
    }
  }

  center(i, j) {
    return [(i + 0.5) * this.cell, (j + 0.5) * this.cell];
  }

  cellOf(x, z) {
    return [Math.floor(x / this.cell), Math.floor(z / this.cell)];
  }

  inside(i, j) {
    return i >= 0 && j >= 0 && i < this.cols && j < this.rows;
  }

  freeCell(i, j) {
    return this.inside(i, j) && !this.blocked[j * this.cols + i];
  }

  free(x, z) {
    const [i, j] = this.cellOf(x, z);
    return this.freeCell(i, j);
  }

  // Oriented rectangle: center, half sizes along its own axes, yaw (radians).
  blockRect(cx, cz, hw, hd, yaw = 0, pad = this.r) {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const ex = Math.abs(c) * hw + Math.abs(s) * hd + pad;
    const ez = Math.abs(s) * hw + Math.abs(c) * hd + pad;
    const [i0, j0] = this.cellOf(cx - ex, cz - ez);
    const [i1, j1] = this.cellOf(cx + ex, cz + ez);
    for (let j = Math.max(0, j0); j <= Math.min(this.rows - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(this.cols - 1, i1); i++) {
        const [x, z] = this.center(i, j);
        const dx = x - cx, dz = z - cz;
        // into the rectangle's frame (three.js yaw: local +z maps to (sin, cos))
        const lx = dx * c - dz * s;
        const lz = dx * s + dz * c;
        const ox = Math.max(0, Math.abs(lx) - hw), oz = Math.max(0, Math.abs(lz) - hd);
        if (ox * ox + oz * oz <= pad * pad) this.blocked[j * this.cols + i] = 1;
      }
    }
  }

  blockCircle(cx, cz, rad, pad = this.r) {
    const R = rad + pad;
    const [i0, j0] = this.cellOf(cx - R, cz - R);
    const [i1, j1] = this.cellOf(cx + R, cz + R);
    for (let j = Math.max(0, j0); j <= Math.min(this.rows - 1, j1); j++) {
      for (let i = Math.max(0, i0); i <= Math.min(this.cols - 1, i1); i++) {
        const [x, z] = this.center(i, j);
        if ((x - cx) ** 2 + (z - cz) ** 2 <= R * R) this.blocked[j * this.cols + i] = 1;
      }
    }
  }

  nearestFree(x, z, maxR = 3) {
    if (this.free(x, z)) return [x, z];
    const [ci, cj] = this.cellOf(x, z);
    const steps = Math.ceil(maxR / this.cell);
    let best = null, bestD = Infinity;
    for (let r = 1; r <= steps; r++) {
      for (let j = cj - r; j <= cj + r; j++) {
        for (let i = ci - r; i <= ci + r; i++) {
          if (Math.max(Math.abs(i - ci), Math.abs(j - cj)) !== r || !this.freeCell(i, j)) continue;
          const [px, pz] = this.center(i, j);
          const d = (px - x) ** 2 + (pz - z) ** 2;
          if (d < bestD) {
            bestD = d;
            best = [px, pz];
          }
        }
      }
      if (best) return best;
    }
    return null;
  }

  lineFree(ax, az, bx, bz) {
    const len = Math.hypot(bx - ax, bz - az);
    const n = Math.max(1, Math.ceil(len / (this.cell * 0.5)));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      if (!this.free(ax + (bx - ax) * t, az + (bz - az) * t)) return false;
    }
    return true;
  }

  // Returns waypoints [[x, z], ...] ending at the goal (or the closest reachable
  // free spot to it), or null if the start is boxed in.
  findPath(ax, az, bx, bz) {
    const start = this.free(ax, az) ? [ax, az] : this.nearestFree(ax, az);
    const goal = this.free(bx, bz) ? [bx, bz] : this.nearestFree(bx, bz);
    if (!start || !goal) return null;
    const [si, sj] = this.cellOf(start[0], start[1]);
    const [gi, gj] = this.cellOf(goal[0], goal[1]);
    const C = this.cols;
    const sIdx = sj * C + si, gIdx = gj * C + gi;
    const g = new Float32Array(C * this.rows).fill(Infinity);
    const from = new Int32Array(C * this.rows).fill(-1);
    const closed = new Uint8Array(C * this.rows);
    const h = (i, j) => {
      const dx = Math.abs(i - gi), dz = Math.abs(j - gj);
      return Math.max(dx, dz) + 0.4142 * Math.min(dx, dz);
    };
    const open = new Heap();
    g[sIdx] = 0;
    open.push(sIdx, h(si, sj));
    let reached = -1, bestIdx = sIdx, bestH = h(si, sj);
    while (open.size) {
      const cur = open.pop();
      if (closed[cur]) continue;
      closed[cur] = 1;
      if (cur === gIdx) {
        reached = cur;
        break;
      }
      const ci = cur % C, cj = (cur / C) | 0;
      const hc = h(ci, cj);
      if (hc < bestH) {
        bestH = hc;
        bestIdx = cur;
      }
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const ni = ci + di, nj = cj + dj;
          if (!this.freeCell(ni, nj)) continue;
          if (di && dj && (!this.freeCell(ci + di, cj) || !this.freeCell(ci, cj + dj))) continue; // no corner cutting
          const n = nj * C + ni;
          if (closed[n]) continue;
          const ng = g[cur] + (di && dj ? 1.4142 : 1);
          if (ng < g[n]) {
            g[n] = ng;
            from[n] = cur;
            open.push(n, ng + h(ni, nj));
          }
        }
      }
    }
    const end = reached >= 0 ? reached : bestIdx;
    const cells = [];
    for (let c = end; c !== -1; c = from[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map((c) => this.center(c % C, (c / C) | 0));
    pts[0] = start;
    if (reached >= 0) pts[pts.length - 1] = goal;
    return this.smooth(pts);
  }

  // String-pulling: skip waypoints that have a clear straight line past them.
  smooth(pts) {
    if (pts.length <= 2) return pts.slice(1).length ? pts.slice(1) : pts;
    const out = [];
    let a = 0;
    while (a < pts.length - 1) {
      let b = pts.length - 1;
      while (b > a + 1 && !this.lineFree(pts[a][0], pts[a][1], pts[b][0], pts[b][1])) b--;
      out.push(pts[b]);
      a = b;
    }
    return out;
  }
}
