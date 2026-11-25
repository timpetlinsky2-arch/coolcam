// Builds the lunar environment: terrain, sky, the Selene-1 habitat and all
// exterior equipment. Returns handles the game logic needs to animate things.
import * as THREE from 'three';

// ---------------------------------------------------------------- noise ----
function hash(x, z) { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, z) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export function fbm(x, z, oct = 4) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * (vnoise(x * f, z * f) * 2 - 1); f *= 2.03; a *= 0.5; }
  return s;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
let seed = 1337;
export function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }

const CRATERS = [
  { x: 10, z: 150, r: 72, d: 24 }, { x: -95, z: -70, r: 24, d: 7 }, { x: 75, z: -85, r: 30, d: 9 },
  { x: -45, z: 85, r: 15, d: 4 }, { x: 140, z: 45, r: 42, d: 12 }, { x: -170, z: 25, r: 36, d: 10 },
  { x: 38, z: 48, r: 7, d: 2 }, { x: -32, z: -48, r: 6, d: 1.8 }, { x: 55, z: 20, r: 9, d: 2.5 },
  { x: -70, z: 40, r: 10, d: 3 }, { x: 20, z: -45, r: 5, d: 1.5 }, { x: -110, z: -15, r: 12, d: 3.5 },
  { x: 260, z: -160, r: 70, d: 18 }, { x: -240, z: 200, r: 60, d: 15 }, { x: 200, z: 260, r: 50, d: 14 },
];
const FLATS = [{ x: 0, z: 0, r: 22, b: 22 }, { x: -52, z: 0, r: 12, b: 14 }];

export function terrainHeight(x, z) {
  let h = fbm(x * 0.012, z * 0.012, 4) * 3.2 + fbm(x * 0.0025 + 7, z * 0.0025, 3) * 14 + fbm(x * 0.09, z * 0.09, 2) * 0.3;
  for (const c of CRATERS) {
    const dx = x - c.x, dz = z - c.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > c.r * c.r * 3.4) continue;
    const q = Math.sqrt(d2) / c.r;
    if (q < 1) h -= c.d * (1 - q * q);
    h += c.d * 0.32 * Math.exp(-(((q - 1) / 0.22) ** 2));
  }
  const dist = Math.hypot(x, z);
  if (dist > 700) h += (dist - 700) * 0.04 * (0.55 + 0.45 * fbm(x * 0.0016, z * 0.0016, 3) + 0.25);
  for (const f of FLATS) h *= smooth(f.r, f.r + f.b, Math.hypot(x - f.x, z - f.z));
  return h;
}

// ------------------------------------------------------------ helpers ----
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 2;
  return t;
}
const lam = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });

export function setLayer(obj, layer) { obj.traverse(o => o.layers.set(layer)); }

// orient a unit cylinder (height 1 along Y) between two points
const _up = new THREE.Vector3(0, 1, 0), _v = new THREE.Vector3(), _q = new THREE.Quaternion();
export function placeBetween(mesh, a, b) {
  _v.subVectors(b, a);
  const len = _v.length();
  mesh.position.copy(a).addScaledVector(_v, 0.5);
  mesh.scale.set(1, len, 1);
  _q.setFromUnitVectors(_up, _v.normalize());
  mesh.quaternion.copy(_q);
}

export function buildWorld(scene) {
  const W = { colliders: [], circles: [], sparks: [], blinkers: [], anim: [] };
  const box = (w, h, d, mat, x, y, z, parent = scene, cast = true) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z); m.castShadow = cast; m.receiveShadow = true;
    parent.add(m); return m;
  };
  const cyl = (rt, rb, h, mat, x, y, z, parent = scene, seg = 12) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
    m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true;
    parent.add(m); return m;
  };
  const collider = (cx, cz, w, d) => W.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  W.collider = collider;

  // ----------------------------------------------------------- lights ----
  const sunDir = new THREE.Vector3(0.55, 0.42, 0.85).normalize();
  W.sunDir = sunDir;
  const sun = new THREE.DirectionalLight(0xfff3e6, 4.2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera; sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04;
  scene.add(sun, sun.target);
  W.sun = sun;
  const hemi = new THREE.HemisphereLight(0x6f7c99, 0x1a1a1a, 0.35);
  scene.add(hemi);
  W.hemi = hemi;

  // -------------------------------------------------------------- sky ----
  const skyGeo = new THREE.SphereGeometry(7600, 32, 16);
  skyGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyGeo.attributes.position.count * 3), 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
  scene.add(sky);
  W.setSkyGlow = (dir, color, strength) => {
    const p = skyGeo.attributes.position, c = skyGeo.attributes.color;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const horizon = Math.exp(-Math.abs(v.y) * 7);
      const toward = Math.max(0, v.x * dir.x + v.z * dir.z);
      const g = strength * horizon * (0.25 + 0.75 * toward ** 3);
      const base = 0.004 + horizon * 0.012;
      c.setXYZ(i, base + color.r * g, base + color.g * g, base * 1.3 + color.b * g);
    }
    c.needsUpdate = true;
  };
  W.setSkyGlow(new THREE.Vector3(1, 0, 0), new THREE.Color(0, 0, 0), 0);

  // stars
  {
    const N = 1700, pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
    const bandN = new THREE.Vector3(0.3, 0.6, 0.74).normalize();
    for (let i = 0; i < N; i++) {
      let v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
      if (i < N * 0.45) { // milky way band
        const d = v.dot(bandN);
        v.addScaledVector(bandN, -d * 0.92).normalize();
      }
      if (v.y < -0.05) v.y = -v.y;
      v.multiplyScalar(7000);
      pos.set([v.x, v.y, v.z], i * 3);
      const b = 0.18 + rnd() ** 4 * 1.1, tint = rnd();
      col.set([b * (tint > 0.8 ? 1 : 0.85), b * 0.9, b * (tint < 0.2 ? 1.2 : 1)], i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const stars = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.1, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
    stars.renderOrder = 10; // drawn after opaque geometry so nothing shows stars through it
    scene.add(stars);
    W.stars = stars;
  }

  // Earth (lit by the sun, so it shows a phase)
  {
    const tex = canvasTex(512, 256, (ctx, w, h) => {
      const img = ctx.createImageData(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const lat = Math.abs(y / h - 0.5) * 2;
        const land = fbm(x * 0.025, y * 0.035, 5) + 0.05 > 0.08;
        const cloud = Math.max(0, fbm(x * 0.03 + 50, y * 0.08, 5)) * 2.4;
        let r = 20, g = 50, b = 140;
        if (land) { r = 90 + 40 * lat; g = 110 - 20 * lat; b = 60; }
        if (lat > 0.82) { r = g = b = 235; }
        const cl = Math.min(1, cloud);
        r = r * (1 - cl) + 240 * cl; g = g * (1 - cl) + 240 * cl; b = b * (1 - cl) + 245 * cl;
        const i = (y * w + x) * 4;
        img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
    });
    const earth = new THREE.Mesh(new THREE.SphereGeometry(150, 32, 16), new THREE.MeshLambertMaterial({ map: tex, fog: false, emissive: 0x050a18 }));
    W.earthDir = new THREE.Vector3(-0.72, 0.34, -0.5).normalize();
    earth.position.copy(W.earthDir).multiplyScalar(6200);
    earth.rotation.z = 0.4;
    scene.add(earth);
    W.earth = earth;
  }
  // sun disc
  {
    const tex = canvasTex(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
      g.addColorStop(0, 'rgba(255,255,250,1)'); g.addColorStop(0.18, 'rgba(255,250,235,1)');
      g.addColorStop(0.3, 'rgba(255,230,190,0.35)'); g.addColorStop(1, 'rgba(255,220,180,0)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128);
    });
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.position.copy(sunDir).multiplyScalar(6800); s.scale.set(900, 900, 1);
    scene.add(s);
  }

  // ---------------------------------------------------------- terrain ----
  const regolith = canvasTex(256, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const n = 150 + fbm(x * 0.06, y * 0.06, 4) * 60 + (Math.random() - 0.5) * 50;
      const i = (y * w + x) * 4;
      img.data[i] = n; img.data[i + 1] = n * 0.98; img.data[i + 2] = n * 0.95; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (let k = 0; k < 140; k++) { // pebbles & micro craters
      const x = Math.random() * w, y = Math.random() * h, r = Math.random() * 3 + 0.5;
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(40,40,40,0.35)' : 'rgba(255,255,255,0.25)';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }, 140);

  function makeTerrain(size, segs, sink, sinkR) {
    const g = new THREE.PlaneGeometry(size, size, segs, segs);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = terrainHeight(x, z);
      if (sink && Math.hypot(x, z) < sinkR) y -= sink;
      p.setY(i, y);
      const c = 0.5 + fbm(x * 0.004 + 3, z * 0.004, 3) * 0.14 + fbm(x * 0.05, z * 0.05, 2) * 0.05;
      col.set([c, c * 0.985, c * 0.96], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const near = new THREE.Mesh(makeTerrain(900, 200), new THREE.MeshLambertMaterial({ map: regolith, vertexColors: true }));
  near.receiveShadow = true;
  scene.add(near);
  const far = new THREE.Mesh(makeTerrain(9000, 120, 25, 500), new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xd8d8d8 }));
  scene.add(far);

  // rocks
  {
    const geos = [0, 1, 2].map(k => {
      const g = new THREE.IcosahedronGeometry(1, k === 2 ? 1 : 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const n = 1 + fbm(x * 1.7 + k * 9, z * 1.7 + y * 2.3, 2) * 0.55;
        p.setXYZ(i, x * n, y * n * 0.7, z * n);
      }
      g.computeVertexNormals();
      return g;
    });
    const mat = lam(0x8a8783);
    const per = 70;
    const dummy = new THREE.Object3D();
    geos.forEach((g, k) => {
      const im = new THREE.InstancedMesh(g, mat, per);
      im.castShadow = true; im.receiveShadow = true;
      let n = 0, guard = 0;
      while (n < per && guard++ < 5000) {
        const r = 14 + rnd() ** 1.4 * 260, a = rnd() * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (Math.hypot(x, z) < 26 || Math.hypot(x + 52, z) < 16) continue;
        if (Math.abs(z) < 5 && x < -8 && x > -50) continue; // path to pad
        const s = (0.25 + rnd() ** 3 * 2.2) * (k === 2 ? 1.6 : 1);
        dummy.position.set(x, terrainHeight(x, z) - s * 0.25, z);
        dummy.rotation.set(rnd() * 0.4, rnd() * 6.28, rnd() * 0.4);
        dummy.scale.setScalar(s);
        dummy.updateMatrix();
        im.setMatrixAt(n++, dummy.matrix);
        if (s > 0.7 && r < 120) W.circles.push({ x, z, r: s * 0.85 });
      }
      im.count = n;
      scene.add(im);
    });
  }

  // ---------------------------------------------------------- habitat ----
  const hull = lam(0xd9d6cf);
  const hullDark = lam(0x8d8a84);
  const interiorWall = lam(0xb9b6ae);
  const floorMat = lam(0x5a5c5e, {
    map: canvasTex(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#8a8a8a'; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#555'; ctx.lineWidth = 3; ctx.strokeRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) { ctx.fillStyle = '#777'; ctx.fillRect(Math.random() * w, Math.random() * h, 3, 3); }
    }, 1),
  });
  floorMat.map.repeat.set(7, 4); floorMat.map.wrapS = floorMat.map.wrapT = THREE.RepeatWrapping;
  const hab = new THREE.Group(); scene.add(hab);
  W.hab = hab;
  const HX = 7, HZ = 4, HH = 3, T = 0.25;
  box(HX * 2, 0.12, HZ * 2, floorMat, 0, 0.04, 0, hab, false);
  // walls
  box(HX * 2, HH, T, interiorWall, 0, HH / 2, -HZ + T / 2, hab); collider(0, -HZ + T / 2, HX * 2, T);
  box(HX * 2, HH, T, interiorWall, 0, HH / 2, HZ - T / 2, hab); collider(0, HZ - T / 2, HX * 2, T);
  box(T, HH, HZ * 2, interiorWall, -HX + T / 2, HH / 2, 0, hab); collider(-HX + T / 2, 0, T, HZ * 2);
  // east wall with big window (z -2.5..2.5, y 1..2.4)
  box(T, HH, 1.5, interiorWall, HX - T / 2, HH / 2, -3.25, hab);
  box(T, HH, 1.5, interiorWall, HX - T / 2, HH / 2, 3.25, hab);
  box(T, 1.0, 5, interiorWall, HX - T / 2, 0.5, 0, hab);
  box(T, 0.6, 5, interiorWall, HX - T / 2, 2.7, 0, hab);
  collider(HX - T / 2, 0, T, HZ * 2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4), new THREE.MeshLambertMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false }));
  glass.rotation.y = Math.PI / 2; glass.position.set(HX - T / 2, 1.7, 0); hab.add(glass);
  // window frame
  for (const [y, h] of [[1.0, 0.08], [2.4, 0.08]]) box(0.35, h, 5.1, hullDark, HX - T / 2, y, 0, hab, false);
  for (const z of [-2.5, -0.85, 0.85, 2.5]) box(0.35, 1.45, 0.08, hullDark, HX - T / 2, 1.7, z, hab, false);
  // arched roof
  const ARCH = (HZ + 0.15) * 0.45;
  W.ARCH = ARCH;
  {
    const g = new THREE.CylinderGeometry(HZ + 0.15, HZ + 0.15, HX * 2 + 0.3, 24, 1, true, 0, Math.PI);
    g.rotateZ(Math.PI / 2);
    g.scale(1, 0.45, 1);
    const roof = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: 0xd9d6cf, side: THREE.DoubleSide }));
    roof.position.set(0, HH, 0);
    roof.castShadow = true; roof.receiveShadow = true;
    hab.add(roof);
    const capShape = new THREE.Shape();
    capShape.absarc(0, 0, HZ + 0.15, 0, Math.PI, false);
    const capGeo = new THREE.ShapeGeometry(capShape, 16);
    capGeo.scale(1, 0.45, 1);
    for (const sx of [-1, 1]) {
      const cap = new THREE.Mesh(capGeo, new THREE.MeshLambertMaterial({ color: 0xc9c6bf, side: THREE.DoubleSide }));
      cap.rotation.y = Math.PI / 2; cap.position.set(sx * (HX + 0.15), HH, 0);
      cap.castShadow = true;
      hab.add(cap);
    }
    W.roof = roof;
  }
  // exterior ribs (outside faces only)
  for (let x = -6; x <= 6; x += 3) {
    for (const sz of [-1, 1]) box(0.2, HH, 0.12, hullDark, x, HH / 2, sz * (HZ + 0.06), hab);
  }
  // signage on south wall
  {
    const tex = canvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#d9d6cf'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#20232a'; ctx.font = 'bold 84px Arial, sans-serif'; ctx.fillText('SELENE-1', 20, 92);
      ctx.fillStyle = '#b02020'; ctx.fillRect(400, 30, 90, 14); ctx.fillStyle = '#1d3d8a'; ctx.fillRect(400, 52, 90, 14);
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), new THREE.MeshLambertMaterial({ map: tex }));
    s.position.set(-2.5, 2, HZ + 0.17); hab.add(s);
  }
  // roof beacon
  {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2200 }));
    m.position.set(4, HH + ARCH * 0.93 + 0.45, 0); hab.add(m);
    cyl(0.04, 0.04, 0.6, hullDark, 4, HH + ARCH * 0.93 + 0.15, 0, hab, 6);
    W.blinkers.push({ mesh: m, rate: 1.1, on: 0xff2200, off: 0x220000 });
  }

  // airlock vestibule (west)
  box(2.5, 2.6, 2.6, hull, -8.25, 1.3, 0, hab); collider(-8.25, 0, 2.5, 2.6);
  const outerDoor = box(0.1, 2.0, 1.3, lam(0x6f6c66), -9.53, 1.05, 0, hab, false);
  box(0.12, 0.25, 0.25, lam(0x222222, { emissive: 0x00ff44 }), -9.56, 1.5, 0.85, hab, false);
  const innerDoor = box(0.08, 2.1, 1.3, lam(0x6f6c66), -HX + T + 0.02, 1.05, 0, hab, false);
  box(0.1, 0.22, 0.22, lam(0x222222, { emissive: 0x00ff44 }), -HX + T + 0.05, 1.5, 0.85, hab, false);
  W.outerDoor = outerDoor; W.innerDoor = innerDoor;
  // claw scratches (day 3+)
  {
    const g = new THREE.Group();
    const m = lam(0x1a1714);
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.9, 0.035), m);
      s.position.set(0, 1.5 - i * 0.05, -0.36 + i * 0.13); s.rotation.x = 0.35;
      g.add(s);
    }
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7, 0.03), m);
      s.position.set(0, 0.9 - i * 0.04, 0.2 + i * 0.1); s.rotation.x = -0.5;
      g.add(s);
    }
    g.position.set(-9.6, 0, 0); g.visible = false; hab.add(g);
    W.scratches = g;
  }

  // ----------------------------------------------------- interior props ----
  const metal = lam(0x77797c), dark = lam(0x2b2d30), white = lam(0xe8e6e0);
  // bunk
  box(2.2, 0.45, 1.0, metal, -5.4, 0.25, -3.2, hab); collider(-5.4, -3.2, 2.2, 1.0);
  box(2.1, 0.18, 0.92, lam(0x3a4a66), -5.4, 0.55, -3.2, hab);
  box(0.5, 0.14, 0.7, white, -6.15, 0.7, -3.2, hab);
  box(2.2, 0.06, 1.0, metal, -5.4, 2.0, -3.2, hab, false); // upper shelf
  // photo of family above bunk
  {
    const tex = canvasTex(64, 48, (ctx) => {
      ctx.fillStyle = '#c9b48f'; ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = '#6a8fb0'; ctx.fillRect(4, 4, 56, 24);
      ctx.fillStyle = '#3d3020'; [14, 30, 44].forEach((x, i) => { ctx.beginPath(); ctx.arc(x, 26, 5 - i * 0.6, 0, 7); ctx.fill(); ctx.fillRect(x - 4, 30, 8, 14); });
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), new THREE.MeshLambertMaterial({ map: tex }));
    p.position.set(-5.4, 1.4, -HZ + T + 0.01); hab.add(p);
  }
  // hydroponics rack
  const hydro = new THREE.Group(); hydro.position.set(-0.5, 0, -3.35); hab.add(hydro);
  collider(-0.5, -3.35, 4.2, 0.8);
  box(4.2, 0.06, 0.7, metal, 0, 0.7, 0, hydro); box(4.2, 0.06, 0.7, metal, 0, 1.55, 0, hydro);
  box(4.2, 0.06, 0.7, metal, 0, 2.4, 0, hydro, false);
  for (const x of [-2.05, 2.05]) box(0.06, 2.45, 0.7, metal, x, 1.22, 0, hydro);
  box(4.0, 0.12, 0.6, lam(0x3b2a1e), 0, 0.79, 0, hydro); box(4.0, 0.12, 0.6, lam(0x3b2a1e), 0, 1.64, 0, hydro);
  // grow light strips
  const growMat = new THREE.MeshBasicMaterial({ color: 0xff55dd });
  box(3.9, 0.04, 0.1, growMat, 0, 1.5, 0.1, hydro, false); box(3.9, 0.04, 0.1, growMat, 0, 2.35, 0.1, hydro, false);
  W.growMat = growMat;
  const growLight = new THREE.PointLight(0xff60e0, 2.5, 5, 1.5); growLight.position.set(-0.5, 1.9, -2.6); hab.add(growLight);
  W.growLight = growLight;
  // plants
  W.leafMat = lam(0x4fa34a);
  W.leafMat2 = lam(0x3d8a3a);
  W.veinMat = lam(0x161a14);
  W.spotMat = lam(0x8a8a78);
  W.plants = [];
  const leafGeo = new THREE.SphereGeometry(0.12, 6, 4); leafGeo.scale(1, 0.25, 0.55);
  for (let tier = 0; tier < 2; tier++) {
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Group();
      const x = -1.7 + i * 0.56, y = tier ? 1.7 : 0.85;
      p.position.set(x, y, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.3, 4), W.leafMat2); stem.position.y = 0.15; p.add(stem);
      const leaves = [];
      for (let k = 0; k < 6; k++) {
        const l = new THREE.Mesh(leafGeo, k % 2 ? W.leafMat : W.leafMat2);
        const a = k * 1.1;
        l.position.set(Math.cos(a) * 0.09, 0.12 + k * 0.04, Math.sin(a) * 0.09);
        l.rotation.set(0.3, -a, 0.5);
        p.add(l); leaves.push(l);
      }
      hydro.add(p);
      W.plants.push({ group: p, leaves, tier });
    }
  }
  // potatoes with teeth (hidden until day 5)
  W.teeth = [];
  {
    const tub = lam(0x8a6a44), tooth = lam(0xf2efe4);
    for (let i = 0; i < 6; i++) {
      const t = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 5), tub);
      t.scale.set(1.3, 0.8, 1);
      t.position.set(-1.6 + i * 0.6, 0.9, 0.22); hydro.add(t);
      const tg = new THREE.Group();
      for (let k = 0; k < 5; k++) {
        const tt = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.03, 0.02), tooth);
        tt.position.set(-0.04 + k * 0.02, 0.05, 0.06); tg.add(tt);
      }
      tg.visible = false; t.add(tg); W.teeth.push(tg);
    }
  }
  // grey filaments (day 6)
  W.filaments = new THREE.Group();
  {
    const fm = lam(0x9a968c, { emissive: 0x111111 });
    for (let i = 0; i < 40; i++) {
      const f = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.5 + rnd() * 0.9, 3), fm);
      f.position.set(-2 + rnd() * 4, 0.9 + rnd() * 1.4, -0.3 + rnd() * 0.5);
      f.rotation.set(rnd() * 3, rnd() * 3, rnd() * 3);
      W.filaments.add(f);
    }
    W.filaments.visible = false; hydro.add(W.filaments);
  }
  W.hydro = hydro;

  // O2 scrubber
  const o2 = new THREE.Group(); o2.position.set(5.1, 0, -3.35); hab.add(o2);
  collider(5.1, -3.35, 1.8, 0.8);
  box(1.8, 2.3, 0.7, lam(0x9aa0a4), 0, 1.15, 0, o2);
  for (let i = 0; i < 6; i++) box(1.4, 0.05, 0.05, dark, 0, 1.4 + i * 0.12, 0.36, o2, false);
  const o2Lamp = box(0.14, 0.14, 0.05, new THREE.MeshBasicMaterial({ color: 0x00ff66 }), 0.6, 0.8, 0.37, o2, false);
  W.o2Lamp = o2Lamp;
  // pipe from O2 to ceiling
  cyl(0.08, 0.08, 0.8, metal, 4.5, 2.65, -3.4, hab, 8);

  // hull breach (day 5)
  {
    const g = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.32, 9), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    g.add(hole);
    const jag = lam(0x55524c);
    for (let i = 0; i < 9; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.28, 0.06), jag);
      const a = i / 9 * Math.PI * 2;
      s.position.set(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.04);
      s.rotation.z = a + 0.4; g.add(s);
    }
    // finger-like protrusions to suggest a hand shape
    for (let i = 0; i < 4; i++) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.3, 0.05), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      s.position.set(-0.2 + i * 0.13, 0.42, 0.005); s.rotation.z = (i - 1.5) * -0.15; g.add(s);
    }
    g.position.set(2.8, 1.75, -HZ + T + 0.02);
    g.visible = false; hab.add(g);
    W.breach = g;
    const patch = box(1.1, 1.2, 0.05, lam(0x6d6f72), 2.8, 1.8, -HZ + T + 0.05, hab, false);
    patch.visible = false;
    W.patch = patch;
  }

  // lab bench + microscope
  box(3.2, 0.08, 0.75, white, -2.6, 0.95, 3.3, hab); collider(-2.6, 3.3, 3.2, 0.8);
  for (const x of [-4.1, -1.1]) box(0.06, 0.95, 0.7, metal, x, 0.47, 3.3, hab, false);
  {
    const mic = new THREE.Group(); mic.position.set(-2.4, 0.99, 3.35); hab.add(mic);
    box(0.3, 0.05, 0.35, dark, 0, 0.03, 0, mic);
    box(0.06, 0.45, 0.06, dark, 0, 0.25, -0.12, mic);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.3, 8), dark);
    tube.position.set(0, 0.42, -0.02); tube.rotation.x = 0.5; mic.add(tube);
    box(0.2, 0.02, 0.2, metal, 0, 0.18, 0, mic);
  }
  // sample container
  {
    const c = new THREE.Group(); c.position.set(-3.6, 0.99, 3.3); hab.add(c);
    const m = new THREE.MeshLambertMaterial({ color: 0xaad4e0, transparent: true, opacity: 0.45 });
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 10), m); jar.position.y = 0.11; c.add(jar);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.04, 10), dark); lid.position.y = 0.24; c.add(lid);
    const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06, 0), lam(0x555555)); rock.position.y = 0.07; c.add(rock);
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.2, 0.205), lam(0x111111)); crack.position.set(0.09, 0.11, 0); crack.rotation.x = 0.3; crack.visible = false; c.add(crack);
    W.container = { group: c, rock, crack, lid };
  }

  // console with monitors
  box(3.6, 0.08, 0.8, metal, 3.1, 0.95, 3.3, hab); collider(3.1, 3.3, 3.6, 0.85);
  box(3.4, 0.9, 0.6, dark, 3.1, 0.47, 3.35, hab, false);
  W.monitors = [];
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.62), new THREE.MeshBasicMaterial({ map: tex }));
    const x = 1.9 + i * 1.2;
    box(0.95, 0.72, 0.06, dark, x, 1.45, 3.62, hab, false);
    scr.position.set(x, 1.45, 3.58); scr.rotation.y = Math.PI; hab.add(scr);
    W.monitors.push({ canvas: c, ctx: c.getContext('2d'), tex });
  }
  const consoleLight = new THREE.PointLight(0x66ffaa, 1.2, 3.5, 1.5); consoleLight.position.set(3.1, 1.5, 2.9); hab.add(consoleLight);
  W.consoleLight = consoleLight;
  // comm handset light
  const commLamp = box(0.08, 0.08, 0.08, new THREE.MeshBasicMaterial({ color: 0xffaa00 }), 1.3, 1.03, 3.1, hab, false);
  W.commLamp = commLamp;

  // table, chair, crates, suit rack
  box(1.2, 0.06, 0.8, metal, 0.5, 0.78, 0.6, hab); cyl(0.05, 0.05, 0.75, metal, 0.5, 0.4, 0.6, hab, 6); collider(0.5, 0.6, 1.2, 0.8);
  box(0.45, 0.06, 0.45, dark, 0.5, 0.48, 1.35, hab); cyl(0.03, 0.03, 0.45, metal, 0.5, 0.24, 1.35, hab, 6);
  const mug = cyl(0.04, 0.035, 0.09, white, 0.3, 0.86, 0.5, hab, 8); mug.castShadow = false;
  box(0.9, 0.7, 0.7, lam(0x6b6340), -6.1, 0.35, 3.2, hab); box(0.7, 0.5, 0.6, lam(0x7a7048), -6.1, 0.95, 3.2, hab);
  box(0.8, 0.6, 0.6, lam(0x6b6340), -5.2, 0.3, 3.3, hab); collider(-5.7, 3.25, 1.9, 0.8);
  // spare suit hanging near the door
  {
    const s = new THREE.Group(); s.position.set(-6.45, 0, -1.4); hab.add(s);
    const sm = lam(0xe8e4dc);
    box(0.25, 0.75, 0.5, sm, 0, 1.35, 0, s); box(0.2, 0.3, 0.3, sm, 0, 1.92, 0, s);
    const helm = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), lam(0xd8d4cc)); helm.position.set(0.02, 2.05, 0); s.add(helm);
    const visor = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI), lam(0xa8823a)); visor.position.set(0.08, 2.05, 0); visor.rotation.y = Math.PI / 2; s.add(visor);
    box(0.2, 0.8, 0.18, sm, 0, 0.55, -0.13, s); box(0.2, 0.8, 0.18, sm, 0, 0.55, 0.13, s);
    collider(-6.45, -1.4, 0.4, 0.6);
  }
  // ceiling light panels
  const ceilMat = new THREE.MeshBasicMaterial({ color: 0xfff2dd });
  W.ceilMat = ceilMat;
  for (const x of [-3.5, 0, 3.5]) box(1.2, 0.04, 0.4, ceilMat, x, HH + ARCH - 0.05, 0, hab, false);
  W.habLights = [];
  for (const x of [-3.6, 3.4]) {
    const l = new THREE.PointLight(0xffe6c8, 7, 11, 1.6); l.position.set(x, 2.8, 0); hab.add(l);
    W.habLights.push(l);
  }
  const alarmLight = new THREE.PointLight(0xff1a0a, 0, 14, 1.4); alarmLight.position.set(0, 2.7, 0); hab.add(alarmLight);
  W.alarmLight = alarmLight;
  const alarmLamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0x330000 }));
  alarmLamp.position.set(0, HH + 0.6, -1); hab.add(alarmLamp);
  W.alarmLamp = alarmLamp;

  // ------------------------------------------------------- exterior kit ----
  const panelTex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0d1a3a'; ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#6f86b8'; ctx.lineWidth = 2;
    for (let i = 0; i <= 8; i++) { ctx.beginPath(); ctx.moveTo(i * 16, 0); ctx.lineTo(i * 16, h); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, i * 16); ctx.lineTo(w, i * 16); ctx.stroke(); }
  });
  const crackTex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.drawImage(panelTex.image, 0, 0);
    ctx.strokeStyle = '#dfe8ff'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(20 + i * 22, 6); ctx.lineTo(34 + i * 22, 122); ctx.stroke(); }
    ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillRect(14, 0, 100, 128);
  });
  const panelMat = lam(0xffffff, { map: panelTex }), crackMat = lam(0xffffff, { map: crackTex });
  W.solarPanels = [];
  const SOLAR = { x: -24, z: -14 };
  W.SOLAR = SOLAR;
  for (let i = 0; i < 3; i++) {
    const z = SOLAR.z - 4.5 + i * 4.5;
    cyl(0.08, 0.1, 1.6, metal, SOLAR.x, 0.8, z, scene, 6);
    const pg = new THREE.Group(); pg.position.set(SOLAR.x, 1.6, z); scene.add(pg);
    const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 3.6), panelMat);
    p.rotation.z = -0.5; p.castShadow = true; p.receiveShadow = true; pg.add(p);
    W.solarPanels.push({ group: pg, mesh: p });
    W.circles.push({ x: SOLAR.x, z, r: 1.3 });
  }
  W.panelMat = panelMat; W.crackMat = crackMat;
  // cable from array to hab
  {
    const pts = [new THREE.Vector3(-24, 0.05, -14), new THREE.Vector3(-16, 0.05, -10), new THREE.Vector3(-7, 0.05, -4)];
    const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.05, 4), dark);
    scene.add(tube);
  }

  // comms dish
  const DISH = { x: -16, z: 15 };
  W.DISH = DISH;
  cyl(0.15, 0.2, 4, metal, DISH.x, 2, DISH.z, scene, 8);
  W.circles.push({ x: DISH.x, z: DISH.z, r: 0.6 });
  {
    const dg = new THREE.Group(); dg.position.set(DISH.x, 4, DISH.z); scene.add(dg);
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.8, 16, 8, 0, Math.PI * 2, 0, 0.9), new THREE.MeshLambertMaterial({ color: 0xe8e6e0, side: THREE.DoubleSide }));
    dish.rotation.x = Math.PI; dish.position.y = 1.2; dish.castShadow = true;
    const holder = new THREE.Group(); holder.add(dish);
    const feed = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.4, 4), metal); feed.position.y = 0.3; holder.add(feed);
    holder.rotation.set(0.9, 0, 0.5);
    dg.add(holder);
    W.dish = holder;
    W.dishRest = holder.rotation.clone();
  }

  // generator (RTG housing)
  const GEN = { x: 6, z: -14 };
  W.GEN = GEN;
  {
    const g = new THREE.Group(); g.position.set(GEN.x, 0, GEN.z); scene.add(g);
    box(2.2, 1.6, 1.6, lam(0x8d8f8a), 0, 0.8, 0, g);
    for (let i = 0; i < 7; i++) box(0.05, 1.3, 2.0, hullDark, -0.9 + i * 0.3, 0.75, 0, g);
    const lamp = box(0.2, 0.2, 0.2, new THREE.MeshBasicMaterial({ color: 0x00ff55 }), 0, 1.7, 0.6, g, false);
    W.genLamp = lamp;
    const torn = box(1.4, 0.8, 0.05, new THREE.MeshBasicMaterial({ color: 0x050505 }), 0, 0.9, 0.82, g, false);
    torn.visible = false; W.genTorn = torn;
    collider(GEN.x, GEN.z, 2.4, 2.1);
    const pts = [new THREE.Vector3(GEN.x, 0.05, GEN.z + 1), new THREE.Vector3(4, 0.05, -8), new THREE.Vector3(3, 0.05, -4.2)];
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.05, 4), dark));
  }

  // rover
  {
    const r = new THREE.Group(); r.position.set(-15, 0, 5); r.rotation.y = 0.6; scene.add(r);
    box(3.2, 0.5, 1.8, lam(0xbdb9b0), 0, 0.85, 0, r);
    box(0.8, 0.6, 1.4, dark, -0.6, 1.3, 0, r);
    for (const x of [-1.2, 0, 1.2]) for (const z of [-1.0, 1.0]) {
      const w = cyl(0.42, 0.42, 0.3, lam(0x3d3d3d), x, 0.42, z, r, 10); w.rotation.x = Math.PI / 2;
    }
    cyl(0.02, 0.02, 1.2, metal, 1.2, 1.7, 0.6, r, 4);
    collider(-15, 5, 3.4, 3.0);
  }

  // flag
  {
    const tex = canvasTex(96, 64, (ctx) => {
      for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#e8e8e8' : '#b02028'; ctx.fillRect(0, i * 64 / 7, 96, 64 / 7 + 1); }
      ctx.fillStyle = '#23336b'; ctx.fillRect(0, 0, 40, 32);
    });
    cyl(0.03, 0.03, 2.4, metal, -4, 1.2, 7, scene, 5);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.8), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
    f.position.set(-3.4, 2.0, 7); scene.add(f);
    cyl(0.015, 0.015, 1.2, metal, -3.4, 2.4, 7, scene, 4).rotation.z = Math.PI / 2;
  }

  // landing pad
  const PAD = { x: -55, z: 0 };
  W.PAD = PAD;
  {
    const tex = canvasTex(256, 256, (ctx, w) => {
      ctx.fillStyle = '#5c5c5c'; ctx.fillRect(0, 0, w, w);
      ctx.strokeStyle = '#d8c84a'; ctx.lineWidth = 10; ctx.beginPath(); ctx.arc(128, 128, 100, 0, 7); ctx.stroke();
      ctx.fillStyle = '#d8d8d8'; ctx.font = 'bold 120px Arial'; ctx.fillText('1', 96, 170);
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.3, 0.2, 40), [lam(0x555555), lam(0xffffff, { map: tex }), lam(0x555555)]);
    pad.position.set(PAD.x, 0.1, PAD.z); pad.receiveShadow = true; scene.add(pad);
    W.padLights = [];
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 4), new THREE.MeshBasicMaterial({ color: 0x331100 }));
      m.position.set(PAD.x + Math.cos(a) * 9.4, 0.25, PAD.z + Math.sin(a) * 9.4);
      scene.add(m); W.padLights.push(m);
    }
    // beacon pylon near the pad, facing base
    const BEACON = { x: -45, z: 2.5 };
    W.BEACON = BEACON;
    cyl(0.12, 0.16, 2.4, metal, BEACON.x, 1.2, BEACON.z, scene, 8);
    box(0.5, 0.5, 0.5, lam(0x9a3020), BEACON.x, 1.0, BEACON.z, scene);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), new THREE.MeshBasicMaterial({ color: 0x330000 }));
    lamp.position.set(BEACON.x, 2.55, BEACON.z); scene.add(lamp);
    W.beaconLamp = lamp;
    const bl = new THREE.PointLight(0xff3010, 0, 60, 1.2); bl.position.set(BEACON.x, 3, BEACON.z); scene.add(bl);
    W.beaconLight = bl;
    W.circles.push({ x: BEACON.x, z: BEACON.z, r: 0.5 });
    // path markers between hab and pad
    for (let x = -14; x > -44; x -= 6) {
      const m = cyl(0.05, 0.05, 0.6, lam(0xdd7722), x, 0.3, 2.2, scene, 4);
      const m2 = cyl(0.05, 0.05, 0.6, lam(0xdd7722), x, 0.3, -2.2, scene, 4);
      m.castShadow = m2.castShadow = false;
    }
  }

  // security cameras
  W.secCams = [];
  const mkCam = (name, x, y, z, look, pole = true, fov = 62) => {
    if (pole) {
      cyl(0.06, 0.08, y, metal, x, y / 2, z, scene, 6);
      const head = box(0.25, 0.2, 0.4, dark, x, y + 0.1, z, scene, false);
      head.lookAt(look.x, look.y, look.z);
      W.circles.push({ x, z, r: 0.3 });
    }
    const cam = new THREE.PerspectiveCamera(fov, 4 / 3, 0.1, 9000);
    cam.position.set(x, y + 0.1, z); cam.lookAt(look); cam.layers.enable(1);
    W.secCams.push({ name, cam });
  };
  mkCam('CAM 01 — SOLAR ARRAY', -18, 3.2, -6, new THREE.Vector3(-25, 0.5, -15));
  mkCam('CAM 02 — HAB EAST', 14, 3.2, 9, new THREE.Vector3(2, 1, -1));
  mkCam('CAM 03 — HAB INTERIOR', -6.4, 2.75, -3.4, new THREE.Vector3(4, 0.9, 2.6), false, 48);
  mkCam('CAM 04 — PAD ROAD', -10, 3.2, -6, new THREE.Vector3(-50, 0.5, 3));
  // little interior camera body
  box(0.18, 0.14, 0.25, dark, -6.45, 2.8, -3.45, hab, false).lookAt(4, 0.7, 3.2);

  // survey points (tripods)
  W.survey = {};
  const mkSurvey = (id, x, z, look) => {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.45, 4), metal);
      leg.position.set(Math.cos(a) * 0.25, 0.68, Math.sin(a) * 0.25);
      leg.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      g.add(leg);
    }
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.18, 0.18), dark); head.position.y = 1.45; g.add(head);
    head.lookAt(look);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0x00ff88 }));
    lamp.position.y = 1.6; g.add(lamp);
    const cam = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 9000);
    cam.position.set(x, y + 1.5, z);
    cam.position.addScaledVector(new THREE.Vector3().subVectors(look, cam.position).normalize(), 0.45);
    cam.lookAt(look); cam.layers.enable(1);
    W.survey[id] = { x, z, y, cam, lamp, look };
    W.circles.push({ x, z, r: 0.35 });
  };
  mkSurvey('A', 8, 76, new THREE.Vector3(9, -20, 145));
  mkSurvey('B', 17, -3, new THREE.Vector3(300, 20, 40));

  // sample sites
  W.sites = {};
  const siteDefs = { A: [-22, -36], B: [26, 30], C: [44, -14], D: [-38, 28] };
  for (const [id, [x, z]] of Object.entries(siteDefs)) {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 4), metal); pole.position.y = 0.9; g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.45, 0.3), new THREE.MeshBasicMaterial({ color: 0xff6a00, side: THREE.DoubleSide }));
    flag.position.set(0.23, 1.62, 0); g.add(flag);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff8800 }));
    lamp.position.y = 1.85; g.add(lamp);
    W.blinkers.push({ mesh: lamp, rate: 2, on: 0xffaa00, off: 0x221100 });
    const rockMat = lam(0x6e6a66);
    const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rockMat);
    rock.position.set(0.7, 0.25, 0.4); rock.scale.set(1, 0.6, 0.8); rock.castShadow = true; g.add(rock);
    g.visible = false;
    W.sites[id] = { x, z, y, group: g, rock, rockMat };
  }

  // sparks particle helper
  W.makeSparks = (pos, parent = scene) => {
    const N = 24;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    const pts = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd27a, size: 2.5, sizeAttenuation: false, fog: false }));
    pts.position.copy(pos); pts.frustumCulled = false;
    parent.add(pts);
    const s = { pts, vel: new Float32Array(N * 3), life: new Float32Array(N), active: false, timer: 0 };
    s.pts.visible = false;
    W.sparks.push(s);
    return s;
  };
  W.solarSparks = W.makeSparks(new THREE.Vector3(SOLAR.x, 1.7, SOLAR.z));
  W.o2Sparks = W.makeSparks(new THREE.Vector3(5.1, 1.9, -2.95));
  W.hullSparks = W.makeSparks(new THREE.Vector3(2.8, 1.75, -3.6));
  W.genSparks = W.makeSparks(new THREE.Vector3(GEN.x, 1.4, GEN.z + 0.9));
  W.dishSparks = W.makeSparks(new THREE.Vector3(DISH.x, 4.2, DISH.z));

  W.updateSparks = (dt, audio) => {
    for (const s of W.sparks) {
      if (!s.active) { s.pts.visible = false; continue; }
      s.pts.visible = true;
      s.timer -= dt;
      const p = s.pts.geometry.attributes.position;
      if (s.timer <= 0) {
        s.timer = 0.6 + Math.random() * 1.6;
        for (let i = 0; i < p.count; i++) {
          p.setXYZ(i, 0, 0, 0); s.life[i] = 0.4 + Math.random() * 0.5;
          s.vel.set([(Math.random() - 0.5) * 3, Math.random() * 2.5, (Math.random() - 0.5) * 3], i * 3);
        }
        if (audio && s.near) audio.spark();
      }
      for (let i = 0; i < p.count; i++) {
        s.life[i] -= dt;
        if (s.life[i] <= 0) { p.setXYZ(i, 0, -999, 0); continue; }
        s.vel[i * 3 + 1] -= 3 * dt;
        p.setXYZ(i, p.getX(i) + s.vel[i * 3] * dt, p.getY(i) + s.vel[i * 3 + 1] * dt, p.getZ(i) + s.vel[i * 3 + 2] * dt);
      }
      p.needsUpdate = true;
    }
  };

  return W;
}
