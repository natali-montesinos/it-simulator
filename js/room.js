// The room: floor, three walls (the front is cut away so the camera can look
// in, like a diorama), a door in a side wall, and the lights. The floor spans
// x 0..width (left to right) and z 0..depth (back wall to the open front).
import * as THREE from '../vendor/three.module.min.js';
import { part, merge, mat } from './geo.js';
import { makeFloorTexture } from './textures.js';
import { damp } from './util.js';

const B = (w, h, d, c, x = 0, y = 0, z = 0) => part(new THREE.BoxGeometry(w, h, d), c, mat(x, y, z));
// box from corner (x0, y0, z0) to (x1, y1, z1)
const BOX = (x0, y0, z0, x1, y1, z1, c) => B(x1 - x0, y1 - y0, z1 - z0, c, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);

export function buildRoom(spec = {}) {
  const W = spec.width ?? 6.5, D = spec.depth ?? 5, H = spec.height ?? 2.7, T = 0.12;
  const wall = spec.wallColor || '#dfe4ea';
  const trim = '#f4f4f0', cap = '#7d8896';
  const doorSpec = { wall: 'left', at: D - 1, width: 0.95, ...(spec.door || {}) };
  const dw = doorSpec.width, dh = 2.1, dz0 = doorSpec.at - dw / 2, dz1 = doorSpec.at + dw / 2;
  const left = doorSpec.wall !== 'right';
  const group = new THREE.Group();

  // floor
  const f = makeFloorTexture(spec.floor || 'carpet', spec.floorColor || '#5f6f80');
  f.tex.repeat.set(W / f.tile, D / f.tile);
  f.tex.wrapS = f.tex.wrapT = THREE.RepeatWrapping;
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, D), new THREE.MeshLambertMaterial({ map: f.tex }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(W / 2, 0, D / 2);
  floor.receiveShadow = true;
  floor.userData.floor = true;
  group.add(floor);

  // diorama base and the bit of hallway outside the door
  const hall = left ? [-T - 1.5, -T] : [W + T, W + T + 1.5];
  const base = new THREE.Mesh(
    merge([
      BOX(-T - 0.06, -0.32, -T - 0.06, W + T + 0.06, -0.002, D + 0.06, '#27313f'),
      BOX(hall[0], -0.32, dz0 - 0.5, hall[1], -0.002, dz1 + 0.5, '#27313f'),
      BOX(hall[0], -0.002, dz0 - 0.5, hall[1], 0, dz1 + 0.5, '#9aa3ae'),
    ]),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  base.receiveShadow = true;
  group.add(base);

  // walls
  const parts = [BOX(-T, 0, -T, W + T, H, 0, wall)];
  const side = (x0, x1, door) => {
    if (!door) return [BOX(x0, 0, 0, x1, H, D, wall)];
    return [BOX(x0, 0, 0, x1, H, dz0, wall), BOX(x0, 0, dz1, x1, H, D, wall), BOX(x0, dh, dz0, x1, H, dz1, wall)];
  };
  parts.push(...side(-T, 0, left), ...side(W, W + T, !left));
  // dark caps on the cut wall tops, and on the cut front edges
  parts.push(BOX(-T, H, -T, W + T, H + 0.02, 0, cap), BOX(-T, H, 0, 0, H + 0.02, D, cap), BOX(W, H, 0, W + T, H + 0.02, D, cap));
  parts.push(BOX(-T, 0, D, 0, H + 0.02, D + 0.01, cap), BOX(W, 0, D, W + T, H + 0.02, D + 0.01, cap));
  // baseboards
  parts.push(BOX(0, 0, 0, W, 0.09, 0.015, trim));
  const board = (x0, x1, door) =>
    door ? [BOX(x0, 0, 0, x1, 0.09, dz0, trim), BOX(x0, 0, dz1, x1, 0.09, D, trim)] : [BOX(x0, 0, 0, x1, 0.09, D, trim)];
  parts.push(...board(0, 0.015, left), ...board(W - 0.015, W, !left));
  // door frame
  const fx0 = left ? 0 : W - 0.035, fx1 = left ? 0.035 : W;
  parts.push(BOX(fx0, 0, dz0 - 0.07, fx1, dh + 0.07, dz0, trim), BOX(fx0, 0, dz1, fx1, dh + 0.07, dz1 + 0.07, trim), BOX(fx0, dh, dz0 - 0.07, fx1, dh + 0.07, dz1 + 0.07, trim));
  const walls = new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true }));
  walls.receiveShadow = true;
  walls.castShadow = true;
  group.add(walls);

  // door on a hinge at the front edge of the opening; it swings into the room
  const hinge = new THREE.Group();
  hinge.position.set(left ? -T / 2 : W + T / 2, 0, dz1);
  const pw = dw - 0.02;
  const doorMesh = new THREE.Mesh(
    merge([
      B(0.045, dh - 0.02, pw, spec.doorColor || '#a47c55', 0, (dh - 0.02) / 2, -pw / 2),
      B(0.05, 0.05, 0.05, '#d9d9d9', left ? 0.05 : -0.05, 1.0, -pw + 0.09),
      B(0.05, 0.05, 0.05, '#d9d9d9', left ? -0.05 : 0.05, 1.0, -pw + 0.09),
    ]),
    new THREE.MeshLambertMaterial({ vertexColors: true }),
  );
  doorMesh.castShadow = true;
  doorMesh.receiveShadow = true;
  hinge.add(doorMesh);
  group.add(hinge);
  let doorTarget = 0;
  const openAngle = left ? -1.45 : 1.45;

  // lights
  const hemi = new THREE.HemisphereLight('#ffffff', '#8a7d70', 1.5);
  const sun = new THREE.DirectionalLight('#fff4e2', 2.1);
  sun.position.set(W * 0.2, 9, D + 5);
  sun.target.position.set(W / 2, 0, D / 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 2, far: 26 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.025;

  return {
    group,
    floor,
    lights: [hemi, sun, sun.target],
    W,
    D,
    H,
    door: {
      side: left ? 'left' : 'right',
      z: doorSpec.at,
      outside: [left ? -0.75 : W + 0.75, doorSpec.at],
      inside: [left ? 0.85 : W - 0.85, doorSpec.at],
      // floor area the open door panel covers (for the walk grid)
      panel: { cx: left ? pw / 2 : W - pw / 2, cz: dz1 - 0.06, hw: pw / 2, hd: 0.04 },
      open(k = 1) {
        doorTarget = k;
      },
    },
    update(dt) {
      hinge.rotation.y = damp(hinge.rotation.y, doorTarget * openAngle, 3.5, dt);
    },
  };
}
