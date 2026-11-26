// Builds the lunar environment: terrain, sky, the Selene-1 habitat and all
// exterior equipment. Returns handles the game logic needs to animate things.
//
// Selene-1 sits on the far side of the Moon during the fourteen-day lunar
// night: there is no sun and no Earth in the sky, only stars, the Milky Way,
// the base's own floodlights and whatever you carry.
import * as THREE from 'three';
import { canvasTex, Batch, displace, organTube, fbm3, noise3, mergeGeos } from './kit.js';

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
  { x: -60, z: -110, r: 18, d: 5 }, { x: 95, z: 110, r: 14, d: 4 }, { x: -130, z: 120, r: 22, d: 6 },
];
const FLATS = [{ x: 0, z: 0, r: 22, b: 22 }, { x: -55, z: 0, r: 13, b: 14 }];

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
const lam = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
const phong = (color, o = {}) => new THREE.MeshPhongMaterial({ color, shininess: 30, specular: 0x333333, ...o });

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

// box whose UVs are in metres / texScale, so textures tile instead of stretching
function boxUV(w, h, d, texScale = 1) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const dims = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * dims[f][0] / texScale, uv.getY(i) * dims[f][1] / texScale);
  }
  return g;
}
const UBOX = new THREE.BoxGeometry(1, 1, 1);
const UCYL = new THREE.CylinderGeometry(1, 1, 1, 12);
const UCYL6 = new THREE.CylinderGeometry(1, 1, 1, 6);
const USPH = new THREE.SphereGeometry(1, 10, 8);

// draws a rectangle of panel seams + rivets
function panelGrid(ctx, w, h, cw, ch, seam, rivet) {
  ctx.strokeStyle = seam; ctx.lineWidth = 2;
  for (let x = 0; x <= w; x += cw) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
  for (let y = 0; y <= h; y += ch) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
  if (rivet) {
    ctx.fillStyle = rivet;
    for (let x = 0; x <= w; x += cw) for (let y = 6; y < h; y += 14) ctx.fillRect(x - 5, y, 2, 2), ctx.fillRect(x + 3, y, 2, 2);
  }
}
function noiseFill(ctx, w, h, base, amp, scale = 0.05) {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const n = fbm(x * scale, y * scale, 3) * amp + (Math.random() - 0.5) * amp * 0.3;
    const i = (y * w + x) * 4;
    img.data[i] = base[0] + n; img.data[i + 1] = base[1] + n; img.data[i + 2] = base[2] + n; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}
function label(ctx, text, x, y, size = 14, fg = '#222', bg = null) {
  ctx.font = `bold ${size}px Arial, sans-serif`;
  if (bg) { const w = ctx.measureText(text).width; ctx.fillStyle = bg; ctx.fillRect(x - 3, y - size, w + 6, size + 5); }
  ctx.fillStyle = fg; ctx.fillText(text, x, y);
}
function hazard(ctx, x, y, w, h) {
  ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  ctx.fillStyle = '#d8b21c'; ctx.fillRect(x, y, w, h); ctx.fillStyle = '#1a1a1a';
  for (let k = -h; k < w; k += 16) { ctx.beginPath(); ctx.moveTo(x + k, y + h); ctx.lineTo(x + k + 8, y + h); ctx.lineTo(x + k + 8 + h, y); ctx.lineTo(x + k + h, y); ctx.fill(); }
  ctx.restore();
}

export function buildWorld(scene) {
  const W = { colliders: [], circles: [], sparks: [], blinkers: [], anim: [], floods: [] };
  const collider = (cx, cz, w, d) => W.colliders.push({ minX: cx - w / 2, maxX: cx + w / 2, minZ: cz - d / 2, maxZ: cz + d / 2 });
  W.collider = collider;
  const SB = new Batch(); // static scene decoration, merged at the end
  const box = (B, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) => B.add(UBOX, mat, x, y, z, rx, ry, rz, w, h, d);
  const cyl = (B, r, h, mat, x, y, z, rx = 0, ry = 0, rz = 0, seg = 12) => B.add(seg === 6 ? UCYL6 : UCYL, mat, x, y, z, rx, ry, rz, r, h, r);
  const tube = (B, pts, r, mat, radial = 6) => B.add(organTube(pts, r, { radial, segs: Math.max(2, pts.length * 4) }), mat);
  const V = (x, y, z) => new THREE.Vector3(x, y, z);

  // --------------------------------------------------------- materials ----
  const metal = phong(0x8a8c90, { shininess: 40, specular: 0x555555 });
  const darkMetal = phong(0x34363a, { shininess: 25 });
  const black = lam(0x141416);
  const white = phong(0xe4e2dc, { shininess: 20 });
  const yellow = lam(0xd8b21c);
  const orange = lam(0xd86a1c);
  const red = lam(0xa82020);
  const rubber = lam(0x222222);
  const foil = phong(0xb8902a, { specular: 0xffe08a, shininess: 80, emissive: 0x0c0800 });
  const glowAmber = new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false });
  const hazardMat = lam(0xffffff, { map: canvasTex(64, 16, (ctx) => hazard(ctx, 0, 0, 64, 16), null) });
  W.mats = { metal, darkMetal };

  // ------------------------------------------------------------ lights ----
  // No sun: faint starlight from overhead and a cold ambient fill.
  const sunDir = new THREE.Vector3(-0.25, 1, 0.35).normalize();
  W.sunDir = sunDir;
  const sun = new THREE.DirectionalLight(0x8090c0, 0.13);
  scene.add(sun, sun.target);
  W.sun = sun;
  const hemi = new THREE.HemisphereLight(0x2c3650, 0x08080a, 0.5);
  scene.add(hemi);
  W.hemi = hemi;
  // camera feeds and survey photos use IR illuminators / long exposures
  W.setIR = (k) => {
    sun.intensity = 0.13 + k * 1.5;
    hemi.intensity = 0.5 + k * 5.4;
    hemi.color.setHex(k ? 0x9aa4b4 : 0x2c3650);
  };

  // --------------------------------------------------------------- sky ----
  // Milky Way: the galactic core sits low on the eastern horizon, right where
  // the colossus will rise.
  const bandN = new THREE.Vector3(0, 0.4, 0.92).normalize();
  const coreDir = new THREE.Vector3(1, 0.1, -0.05).normalize();
  {
    const tex = canvasTex(1024, 512, (ctx, w, h) => {
      // diffuse glow at half resolution, then upscaled
      const sw = 384, sh = 192;
      const small = document.createElement('canvas'); small.width = sw; small.height = sh;
      const sctx = small.getContext('2d');
      const img = sctx.createImageData(sw, sh);
      const d = new THREE.Vector3();
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        const th = (y + 0.5) / sh * Math.PI, ph = (x + 0.5) / sw * Math.PI * 2;
        d.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
        const b = d.dot(bandN);
        const n = fbm3(d.x * 5, d.y * 5, d.z * 5, 4);
        const band = Math.exp(-((b / (0.13 + n * 0.04)) ** 2));
        const core = Math.exp(-d.distanceToSquared(coreDir) / 0.07);
        const rift = Math.max(0, 1 - Math.abs(b + n * 0.05) / 0.035) * (0.5 + 0.5 * fbm3(d.x * 9, d.y * 9, d.z * 9, 3)); // dust lane
        let v = band * (0.55 + n * 0.6) * (1 - rift * 0.85) + core * 1.1 * (1 - rift * 0.7);
        v = Math.max(0, v);
        const i = (y * sw + x) * 4;
        img.data[i] = Math.min(255, v * (60 + core * 40)); img.data[i + 1] = Math.min(255, v * (58 + core * 20)); img.data[i + 2] = Math.min(255, v * (72 - core * 10)); img.data[i + 3] = 255;
      }
      sctx.putImageData(img, 0, 0);
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(small, 0, 0, w, h);
      // star dust concentrated in the band
      for (let k = 0; k < 2600; k++) {
        const x = Math.random() * w, y = Math.random() * h;
        const th = y / h * Math.PI, ph = x / w * Math.PI * 2;
        d.set(-Math.cos(ph) * Math.sin(th), Math.cos(th), Math.sin(ph) * Math.sin(th));
        const inBand = Math.exp(-((d.dot(bandN) / 0.16) ** 2));
        if (Math.random() > 0.25 + inBand * 0.75) continue;
        const a = 0.1 + Math.random() * 0.3;
        ctx.fillStyle = `rgba(${200 + Math.random() * 55},${200 + Math.random() * 40},255,${a})`;
        ctx.fillRect(x, y, 1, 1);
      }
    });
    tex.wrapT = THREE.ClampToEdgeWrapping;
    const sky = new THREE.Mesh(new THREE.SphereGeometry(7600, 48, 24), new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.renderOrder = -10;
    scene.add(sky);
    W.sky = sky;
  }
  // additive horizon glow, used on the last days behind the colossus
  const glowGeo = new THREE.SphereGeometry(7400, 32, 16);
  glowGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(glowGeo.attributes.position.count * 3), 3));
  const glowSphere = new THREE.Mesh(glowGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false, transparent: true, blending: THREE.AdditiveBlending }));
  glowSphere.renderOrder = -9;
  scene.add(glowSphere);
  W.setSkyGlow = (dir, color, strength) => {
    const p = glowGeo.attributes.position, c = glowGeo.attributes.color;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).normalize();
      const horizon = Math.exp(-Math.abs(v.y) * 6);
      const toward = Math.max(0, v.x * dir.x + v.z * dir.z);
      const g = strength * horizon * (0.15 + 0.85 * toward ** 3);
      c.setXYZ(i, color.r * g, color.g * g, color.b * g);
    }
    c.needsUpdate = true;
    glowSphere.visible = strength > 0;
  };
  W.setSkyGlow(new THREE.Vector3(1, 0, 0), new THREE.Color(0, 0, 0), 0);

  // stars: no atmosphere, no sun, no Earth. Thousands of them, unblinking.
  {
    const stars = new THREE.Group();
    const mk = (N, size, bright, bandBias) => {
      const pos = new Float32Array(N * 3), col = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize();
        if (rnd() < bandBias) { const d = v.dot(bandN); v.addScaledVector(bandN, -d * 0.9).normalize(); }
        if (v.y < -0.08) v.y = -v.y;
        v.multiplyScalar(7000);
        pos.set([v.x, v.y, v.z], i * 3);
        const b = bright * (0.35 + rnd() ** 3 * 0.9), tint = rnd();
        col.set([b * (tint > 0.85 ? 1.1 : 0.85), b * 0.92, b * (tint < 0.25 ? 1.25 : 1)], i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      const pts = new THREE.Points(g, new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, fog: false, depthWrite: false }));
      pts.renderOrder = 10; // drawn after opaque geometry so nothing shows stars through it
      stars.add(pts);
    };
    mk(1300, 1, 0.55, 0.45);
    mk(150, 2, 0.9, 0.2);
    scene.add(stars);
    W.stars = stars;
  }

  // ----------------------------------------------------------- terrain ----
  // one height field drives both the regolith colour and its bump map
  const RT = 256;
  const rh = new Float32Array(RT * RT);
  {
    for (let y = 0; y < RT; y++) for (let x = 0; x < RT; x++) rh[y * RT + x] = fbm(x * 0.05, y * 0.05, 5) * 0.6 + (Math.random() - 0.5) * 0.25;
    for (let k = 0; k < 55; k++) { // micro craters (wrapping)
      const cx = Math.random() * RT, cy = Math.random() * RT, r = 2 + Math.random() ** 2 * 14;
      for (let y = -r * 1.6; y < r * 1.6; y++) for (let x = -r * 1.6; x < r * 1.6; x++) {
        const q = Math.hypot(x, y) / r;
        const dh = q < 1 ? -(1 - q * q) * 0.9 : Math.exp(-(((q - 1) / 0.25) ** 2)) * 0.35;
        const ix = ((Math.floor(cx + x) % RT) + RT) % RT, iy = ((Math.floor(cy + y) % RT) + RT) % RT;
        rh[iy * RT + ix] += dh * (0.4 + r * 0.03);
      }
    }
    for (let k = 0; k < 260; k++) { // pebbles
      const ix = Math.floor(Math.random() * RT), iy = Math.floor(Math.random() * RT);
      rh[iy * RT + ix] += 1.2; rh[iy * RT + (ix + 1) % RT] += 0.8; rh[((iy + 1) % RT) * RT + ix] += 0.8;
    }
  }
  const regolith = canvasTex(RT, RT, (ctx) => {
    const img = ctx.createImageData(RT, RT);
    for (let i = 0; i < RT * RT; i++) {
      const v = 128 + rh[i] * 55 + (Math.random() - 0.5) * 22;
      img.data.set([v * 1.0, v * 0.985, v * 0.96, 255], i * 4);
    }
    ctx.putImageData(img, 0, 0);
  }, 140);
  const regolithBump = canvasTex(RT, RT, (ctx) => {
    const img = ctx.createImageData(RT, RT);
    for (let i = 0; i < RT * RT; i++) { const v = 128 + rh[i] * 70; img.data.set([v, v, v, 255], i * 4); }
    ctx.putImageData(img, 0, 0);
  }, 140, false);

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
      let c = 0.5 + fbm(x * 0.004 + 3, z * 0.004, 3) * 0.14 + fbm(x * 0.05, z * 0.05, 2) * 0.05;
      // ejecta rays: bright streaks radiating from the big crater
      const dx = x - 10, dz = z - 150, a = Math.atan2(dz, dx), dd = Math.hypot(dx, dz);
      c += Math.max(0, Math.sin(a * 23) * Math.sin(a * 7 + 1) - 0.6) * 0.25 * Math.exp(-dd / 260) * (dd > 70 ? 1 : 0);
      // trampled, darker ground around the base
      c *= 1 - 0.18 * Math.exp(-(x * x + z * z) / 900);
      col.set([c, c * 0.985, c * 0.965], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }
  const near = new THREE.Mesh(makeTerrain(900, 200), new THREE.MeshLambertMaterial({ map: regolith, bumpMap: regolithBump, bumpScale: 2.5, vertexColors: true }));
  near.receiveShadow = true;
  scene.add(near);
  const far = new THREE.Mesh(makeTerrain(9000, 120, 25, 500), new THREE.MeshLambertMaterial({ vertexColors: true, color: 0xd8d8d8 }));
  scene.add(far);
  W.ground = near;

  // rocks: displaced, flattened, a few kinds
  const rockMatBase = new THREE.MeshLambertMaterial({ color: 0x8a8783, map: regolith, bumpMap: regolithBump, bumpScale: 3 });
  const rockGeos = [0, 1, 2, 3].map((k) => {
    const g = displace(new THREE.IcosahedronGeometry(1, k === 3 ? 2 : 1), 1, 1, k, (x, y, z) => {
      const ridge = 1 - Math.abs(fbm3(x * 1.3 + k * 7, y * 1.3, z * 1.3, 3)) * 2;
      return ridge * 0.28 + fbm3(x * 4 + k, y * 4, z * 4, 2) * 0.1 - (k === 3 ? Math.max(0, y) * 0.3 : 0);
    });
    g.scale(1, k === 1 ? 0.5 : 0.7, 1);
    return g;
  });
  {
    const dummy = new THREE.Object3D();
    rockGeos.forEach((g, k) => {
      const per = k === 3 ? 26 : 70;
      const im = new THREE.InstancedMesh(g, rockMatBase, per);
      im.castShadow = false; im.receiveShadow = true; // instanced sets can't be culled per rock: too costly in the shadow pass
      let n = 0, guard = 0;
      while (n < per && guard++ < 6000) {
        const r = 14 + rnd() ** 1.4 * 260, a = rnd() * Math.PI * 2;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (Math.hypot(x, z) < 26 || Math.hypot(x + 55, z) < 17) continue;
        if (Math.abs(z) < 5 && x < -8 && x > -50) continue; // path to pad
        if (Math.hypot(x + 63, z - 26) < 7) continue;        // old lander
        const s = (0.25 + rnd() ** 3 * 2.2) * (k === 3 ? 2.4 : 1);
        dummy.position.set(x, terrainHeight(x, z) - s * 0.25, z);
        dummy.rotation.set(rnd() * 0.4, rnd() * 6.28, rnd() * 0.4);
        dummy.scale.set(s * (0.8 + rnd() * 0.5), s, s * (0.8 + rnd() * 0.5));
        dummy.updateMatrix();
        im.setMatrixAt(n++, dummy.matrix);
        if (s > 0.7 && r < 120) W.circles.push({ x, z, r: s * 0.85 });
      }
      im.count = n;
      scene.add(im);
    });
    // pebbles scattered everywhere near the base
    const pebGeo = displace(new THREE.IcosahedronGeometry(1, 0), 0.25, 2, 9);
    const peb = new THREE.InstancedMesh(pebGeo, rockMatBase, 500);
    for (let i = 0; i < 500; i++) {
      const r = 6 + rnd() * 90, a = rnd() * Math.PI * 2, x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (Math.abs(x) < 8.5 && Math.abs(z) < 5) { i--; continue; }
      const s = 0.05 + rnd() ** 2 * 0.18;
      dummy.position.set(x, terrainHeight(x, z) - s * 0.2, z); dummy.rotation.set(rnd(), rnd() * 6, rnd()); dummy.scale.setScalar(s);
      dummy.updateMatrix(); peb.setMatrixAt(i, dummy.matrix);
    }
    peb.receiveShadow = true;
    scene.add(peb);
  }
  // boot prints and tyre tracks: dark decals laid on the regolith
  {
    const trackTex = canvasTex(64, 256, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      for (let y = 0; y < h; y += 8) { ctx.fillRect(4, y, 18, 5); ctx.fillRect(42, y + 3, 18, 5); }
    }, null);
    tex2Repeat(trackTex, 1, 8);
    const bootTex = canvasTex(64, 128, (ctx, w, h) => {
      ctx.clearRect(0, 0, w, h); ctx.fillStyle = 'rgba(0,0,0,0.45)';
      for (let y = 0; y < h; y += 64) {
        for (const [x, oy] of [[12, 0], [36, 32]]) { ctx.beginPath(); ctx.ellipse(x + 8, y + oy + 14, 7, 13, 0, 0, 7); ctx.fill(); }
      }
    }, null);
    tex2Repeat(bootTex, 1, 6);
    const decal = (tex, pts, width) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
      const N = 60, pos = [], uv = [], idx = [];
      const len = curve.getLength();
      for (let i = 0; i <= N; i++) {
        const u = i / N, p = curve.getPointAt(u), t = curve.getTangentAt(u);
        const sx = -t.z, sz = t.x;
        for (const s of [-1, 1]) {
          const x = p.x + sx * s * width / 2, z = p.z + sz * s * width / 2;
          pos.push(x, terrainHeight(x, z) + 0.03, z); uv.push(s < 0 ? 0 : 1, u * len / 4);
        }
        if (i < N) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      m.receiveShadow = true;
      scene.add(m);
    };
    decal(trackTex, [[-15, 5], [-22, 3], [-34, 1.5], [-46, 2], [-52, 6]], 2.2);
    decal(trackTex, [[-15, 5], [-12, 10], [-14, 18], [-26, 26], [-36, 27]], 2.2);
    decal(bootTex, [[-11, 0], [-14, -4], [-19, -9], [-23, -12]], 0.6);
    decal(bootTex, [[-11, 0.6], [-8, -6], [-2, -11], [4, -12.5]], 0.6);
    decal(bootTex, [[-11, -0.4], [-13, 6], [-15, 12]], 0.6);
    decal(bootTex, [[-10, 1], [-4, 6], [4, 6.5], [12, 2], [16, -2]], 0.6);
  }
  function tex2Repeat(t, x, y) { t.repeat.set(x, y); }

  // ----------------------------------------------------------- habitat ----
  const HX = 7, HZ = 4, HH = 3, T = 0.25;
  const hab = new THREE.Group(); scene.add(hab);
  W.hab = hab;
  const HB = new Batch(); // static hab geometry

  // textures
  const hullTex = canvasTex(512, 256, (ctx, w, h) => {
    noiseFill(ctx, w, h, [205, 202, 194], 22, 0.04);
    panelGrid(ctx, w, h, 128, 128, 'rgba(60,58,54,0.55)', 'rgba(70,68,64,0.6)');
    // dust creeping up from the ground
    const g = ctx.createLinearGradient(0, h, 0, h * 0.45);
    g.addColorStop(0, 'rgba(95,88,78,0.75)'); g.addColorStop(1, 'rgba(95,88,78,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { ctx.fillStyle = `rgba(80,74,66,${Math.random() * 0.25})`; ctx.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 10 + Math.random() * 50); }
    label(ctx, 'HAB-A', 20, 40, 18, '#2a2a2a');
    label(ctx, 'NO STEP', 300, 36, 12, '#2a2a2a');
    hazard(ctx, 140, 180, 100, 12);
    label(ctx, 'O2 VENT', 400, 150, 12, '#fff', '#a02020');
  });
  hullTex.repeat.set(1, 1);
  const hullMat = lam(0xffffff, { map: hullTex });
  const intTex = canvasTex(512, 256, (ctx, w, h) => {
    noiseFill(ctx, w, h, [196, 196, 190], 10, 0.08);
    panelGrid(ctx, w, h, 128, 96, 'rgba(90,90,88,0.6)', null);
    ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let x = 0; x < w; x += 128) ctx.fillRect(x + 4, 4, 120, 2);
    // vents, velcro, labels, hazard band
    for (const [x, y] of [[30, 120], [290, 130]]) { ctx.fillStyle = '#5a5a58'; ctx.fillRect(x, y, 60, 30); ctx.fillStyle = '#2a2a2a'; for (let k = 0; k < 6; k++) ctx.fillRect(x + 4, y + 4 + k * 4.5, 52, 2); }
    for (let k = 0; k < 10; k++) { ctx.fillStyle = 'rgba(40,40,40,0.35)'; ctx.fillRect(Math.random() * w, 20 + Math.random() * 160, 18, 8); }
    label(ctx, 'STOWAGE B-' + Math.floor(Math.random() * 90 + 10), 150, 40, 11, '#333', '#e8e6dc');
    label(ctx, 'FIRE PORT', 420, 60, 11, '#fff', '#a02020');
    label(ctx, 'H2O', 210, 110, 11, '#fff', '#1d4a8a');
    hazard(ctx, 0, 228, w, 10);
    ctx.fillStyle = 'rgba(30,30,30,0.5)'; ctx.fillRect(0, 238, w, 18);
  });
  intTex.repeat.set(1, 1);
  const intMat = lam(0xffffff, { map: intTex });
  const floorTex = canvasTex(128, 128, (ctx, w, h) => {
    noiseFill(ctx, w, h, [120, 122, 124], 18, 0.1);
    ctx.strokeStyle = 'rgba(40,40,40,0.8)'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, w - 2, h - 2);
    ctx.fillStyle = 'rgba(200,200,200,0.18)';
    for (let y = 6; y < h; y += 12) for (let x = 6 + (y / 12 % 2) * 6; x < w; x += 12) { ctx.save(); ctx.translate(x, y); ctx.rotate(0.7); ctx.fillRect(-4, -1, 8, 2); ctx.restore(); }
    for (let k = 0; k < 4; k++) { ctx.fillStyle = '#555'; ctx.beginPath(); ctx.arc(k % 2 ? 8 : w - 8, k < 2 ? 8 : h - 8, 2.5, 0, 7); ctx.fill(); }
  });
  floorTex.repeat.set(1, 1);
  const floorMat = phong(0xffffff, { map: floorTex, shininess: 50, specular: 0x444444 });
  const ceilTex = canvasTex(256, 128, (ctx, w, h) => {
    noiseFill(ctx, w, h, [210, 210, 204], 8, 0.1);
    ctx.strokeStyle = 'rgba(120,120,116,0.7)'; ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.fillStyle = 'rgba(100,100,96,0.5)';
    for (let x = 16; x < w; x += 32) for (let y = 16; y < h; y += 32) { ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill(); }
  });
  ceilTex.repeat.set(4, 2);
  const ceilIntMat = lam(0xffffff, { map: ceilTex, side: THREE.BackSide });
  const mliTex = canvasTex(256, 128, (ctx, w, h) => {
    noiseFill(ctx, w, h, [218, 216, 210], 14, 0.06);
    ctx.strokeStyle = 'rgba(120,116,108,0.6)'; ctx.setLineDash([3, 3]);
    for (let x = 0; x < w; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    for (let y = 0; y < h; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    ctx.setLineDash([]);
    for (let k = 0; k < 30; k++) { ctx.fillStyle = `rgba(90,86,80,${Math.random() * 0.2})`; ctx.beginPath(); ctx.ellipse(Math.random() * w, Math.random() * h, 6 + Math.random() * 14, 3, Math.random() * 3, 0, 7); ctx.fill(); }
  });
  mliTex.repeat.set(4, 2);
  const roofMat = lam(0xffffff, { map: mliTex });
  const sandTex = canvasTex(64, 64, (ctx, w, h) => {
    noiseFill(ctx, w, h, [138, 132, 120], 26, 0.15);
    ctx.strokeStyle = 'rgba(60,56,50,0.5)'; for (let y = 4; y < h; y += 8) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y + 2); ctx.stroke(); }
  });
  const sandMat = lam(0xffffff, { map: sandTex });

  // floor
  HB.add(boxUV(HX * 2, 0.12, HZ * 2, 1.2), floorMat, 0, 0.04, 0);
  // walls: an interior skin and an exterior skin
  const wall = (cx, cz, w, h, d, y, inX, inZ) => {
    // inner skin is thin and on the interior side
    const ix = inX ? 0.04 : w, iz = inZ ? 0.04 : d;
    HB.add(boxUV(ix, h, iz, 2.4), intMat, cx + (inX ? -inX * (T / 2 - 0.02) : 0), y, cz + (inZ ? -inZ * (T / 2 - 0.02) : 0));
    const ox = inX ? T - 0.04 : w, oz = inZ ? T - 0.04 : d;
    HB.add(boxUV(ox, h, oz, 3.5), hullMat, cx + (inX ? inX * 0.02 : 0), y, cz + (inZ ? inZ * 0.02 : 0));
  };
  // north / south walls (inZ = sign of outward direction)
  wall(0, -HZ + T / 2, HX * 2, HH, T, HH / 2, 0, -1); collider(0, -HZ + T / 2, HX * 2, T);
  wall(0, HZ - T / 2, HX * 2, HH, T, HH / 2, 0, 1); collider(0, HZ - T / 2, HX * 2, T);
  wall(-HX + T / 2, 0, T, HH, HZ * 2, HH / 2, -1, 0); collider(-HX + T / 2, 0, T, HZ * 2);
  // east wall with big window (z -2.5..2.5, y 1..2.4)
  wall(HX - T / 2, -3.25, T, HH, 1.5, HH / 2, 1, 0);
  wall(HX - T / 2, 3.25, T, HH, 1.5, HH / 2, 1, 0);
  wall(HX - T / 2, 0, T, 1.0, 5, 0.5, 1, 0);
  wall(HX - T / 2, 0, T, 0.6, 5, 2.7, 1, 0);
  collider(HX - T / 2, 0, T, HZ * 2);
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4), new THREE.MeshPhongMaterial({ color: 0x9fc4d8, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false, specular: 0xffffff, shininess: 120 }));
  glass.rotation.y = Math.PI / 2; glass.position.set(HX - T / 2, 1.7, 0); hab.add(glass);
  // window frame, sill and shutter rails
  for (const [y, h] of [[1.0, 0.1], [2.4, 0.1]]) box(HB, 0.4, h, 5.15, darkMetal, HX - T / 2, y, 0);
  for (const z of [-2.5, -0.85, 0.85, 2.5]) box(HB, 0.38, 1.45, 0.09, darkMetal, HX - T / 2, 1.7, z);
  box(HB, 0.35, 0.05, 5.2, metal, HX - T - 0.12, 0.98, 0);
  for (const z of [-2.6, 2.6]) box(HB, 0.06, 1.7, 0.06, yellow, HX - T - 0.05, 1.7, z);

  // arched roof: MLI blanket outside, padded panels inside
  const R_OUT = HZ + 0.15, R_IN = 3.9, SQ = 0.45;
  const ARCH = R_OUT * SQ;
  W.ARCH = ARCH;
  {
    const g = new THREE.CylinderGeometry(R_OUT, R_OUT, HX * 2 + 0.3, 32, 1, true, 0, Math.PI);
    g.rotateZ(Math.PI / 2); g.scale(1, SQ, 1);
    const roof = new THREE.Mesh(g, roofMat); roof.position.set(0, HH, 0); roof.castShadow = true; hab.add(roof);
    const gi = new THREE.CylinderGeometry(R_IN, R_IN, HX * 2 - 0.4, 32, 1, true, 0, Math.PI);
    gi.rotateZ(Math.PI / 2); gi.scale(1, SQ, 1);
    const ceil = new THREE.Mesh(gi, ceilIntMat); ceil.position.set(0, HH, 0); hab.add(ceil);
    const capShape = new THREE.Shape(); capShape.absarc(0, 0, R_OUT, 0, Math.PI, false);
    const capGeo = new THREE.ShapeGeometry(capShape, 24); capGeo.scale(1, SQ, 1);
    const capIn = new THREE.Shape(); capIn.absarc(0, 0, R_IN, 0, Math.PI, false);
    const capInGeo = new THREE.ShapeGeometry(capIn, 24); capInGeo.scale(1, SQ, 1);
    for (const sx of [-1, 1]) {
      HB.add(capGeo, roofMat, sx * (HX + 0.15), HH, 0, 0, sx * Math.PI / 2, 0);
      HB.add(capInGeo, lam(0xd4d4ce), sx * (HX - 0.21), HH, 0, 0, -sx * Math.PI / 2, 0);
    }
    W.roof = roof;
  }
  // exterior ribs over the arch and down the walls
  for (let x = -6; x <= 6; x += 3) {
    const pts = [];
    for (let k = 0; k <= 12; k++) { const a = k / 12 * Math.PI; pts.push(V(x, HH + Math.sin(a) * (R_OUT + 0.06) * SQ, Math.cos(a) * (R_OUT + 0.06))); }
    tube(HB, pts, 0.07, darkMetal, 5);
    for (const sz of [-1, 1]) box(HB, 0.2, HH, 0.12, darkMetal, x, HH / 2, sz * (HZ + 0.06));
  }
  // roof kit: radiators, antenna mast, hatch, handrails
  for (const s of [-1, 1]) {
    box(HB, 3.2, 0.05, 1.3, white, s * 3.6, HH + ARCH + 0.32, -1.1, 0.25, 0, 0);
    box(HB, 3.2, 0.05, 1.3, white, s * 3.6, HH + ARCH + 0.32, 1.1, -0.25, 0, 0);
    for (const z of [-0.6, 0.6]) cyl(HB, 0.04, 0.5, metal, s * 3.6, HH + ARCH + 0.1, z, 0, 0, 0, 6);
  }
  cyl(HB, 0.45, 0.25, metal, -0.2, HH + ARCH + 0.05, 0);
  cyl(HB, 0.05, 2.4, metal, -5.6, HH + ARCH + 1.0, 0.6, 0, 0, 0, 6);
  for (let k = 0; k < 4; k++) box(HB, 0.6 - k * 0.1, 0.02, 0.02, metal, -5.6, HH + ARCH + 1.2 + k * 0.3, 0.6);
  { const ry = HH + Math.sqrt(R_OUT * R_OUT - 3.24) * SQ + 0.12; for (const z of [-1.8, 1.8]) tube(HB, [V(-6.5, ry, z), V(6.5, ry, z)], 0.025, yellow, 5); }
  // regolith shielding: sandbags piled against the north and south walls
  {
    const bag = displace(new THREE.SphereGeometry(1, 10, 6), 0.06, 3, 1);
    for (const sz of [-1, 1]) {
      for (let row = 0; row < 3; row++) {
        for (let i = 0; i < 18 - row * 2; i++) {
          const x = -6.6 + row * 0.35 + i * 0.78;
          const jitter = Math.sin(i * 7.3 + row * 3 + sz) * 0.06;
          HB.add(bag, sandMat, x, 0.18 + row * 0.27, sz * (HZ + 0.42 - row * 0.12 + jitter), 0, Math.sin(i * 2.1) * 0.15, Math.sin(i * 1.3 + row) * 0.08, 0.42, 0.16, 0.3);
        }
      }
      collider(0, sz * (HZ + 0.4), HX * 2, 0.7);
    }
  }
  // signage on south wall
  {
    const tex = canvasTex(512, 128, (ctx, w, h) => {
      ctx.fillStyle = '#d9d6cf'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#20232a'; ctx.font = 'bold 84px Arial, sans-serif'; ctx.fillText('SELENE-1', 20, 92);
      ctx.fillStyle = '#b02020'; ctx.fillRect(400, 30, 90, 14); ctx.fillStyle = '#1d3d8a'; ctx.fillRect(400, 52, 90, 14);
      ctx.font = '16px Arial'; ctx.fillStyle = '#555'; ctx.fillText('FAR SIDE OUTPOST · DAEDALUS', 22, 118);
      const g = ctx.createLinearGradient(0, h, 0, 0); g.addColorStop(0, 'rgba(90,84,74,0.4)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(4, 1), lam(0xffffff, { map: tex }));
    s.position.set(-2.5, 2.1, HZ + 0.18); hab.add(s);
  }
  // roof beacon
  {
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff2200, fog: false }));
    m.position.set(4, HH + ARCH * 0.93 + 0.45, 0); hab.add(m);
    cyl(HB, 0.04, 0.6, metal, 4, HH + ARCH * 0.93 + 0.15, 0, 0, 0, 0, 6);
    W.blinkers.push({ mesh: m, rate: 1.1, on: 0xff2200, off: 0x220000 });
  }

  // airlock vestibule (west): a pressurised cylinder with a round outer hatch
  {
    const g = new THREE.CylinderGeometry(1.3, 1.3, 2.5, 20); g.rotateZ(Math.PI / 2);
    HB.add(g, hullMat, -8.25, 1.35, 0);
    for (const x of [-7.1, -9.4]) HB.add(new THREE.TorusGeometry(1.32, 0.08, 6, 24), darkMetal, x, 1.35, 0, 0, Math.PI / 2, 0);
    box(HB, 2.6, 0.2, 2.2, darkMetal, -8.25, 0.1, 0);
    box(HB, 0.3, 0.12, 2.4, hazardMat, -9.55, 0.06, 0);
    // keypad and status light
    box(HB, 0.06, 0.3, 0.2, darkMetal, -9.55, 1.4, 0.95);
    collider(-8.25, 0, 2.5, 2.6);
  }
  const doorMat = phong(0x6f6c66);
  const outerDoor = new THREE.Group(); outerDoor.position.set(-9.53, 1.3, 0); hab.add(outerDoor);
  {
    const d = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.12, 20), doorMat); d.rotation.z = Math.PI / 2; outerDoor.add(d);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.88, 0.06, 6, 20), darkMetal); ring.rotation.y = Math.PI / 2; outerDoor.add(ring);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.25, 0.03, 5, 14), metal); wheel.rotation.y = Math.PI / 2; wheel.position.x = -0.1; outerDoor.add(wheel);
    const port = new THREE.Mesh(new THREE.CircleGeometry(0.16, 12), new THREE.MeshBasicMaterial({ color: 0xffd9a0 })); port.rotation.y = -Math.PI / 2; port.position.set(-0.07, 0.45, 0); outerDoor.add(port);
  }
  const statusLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0x00ff44 }));
  statusLamp.position.set(-9.6, 1.6, 0.95); hab.add(statusLamp);
  const innerDoor = new THREE.Group(); innerDoor.position.set(-HX + T + 0.02, 1.05, 0); hab.add(innerDoor);
  {
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 1.3), doorMat); innerDoor.add(d);
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ color: 0x141820 })); win.rotation.y = Math.PI / 2; win.position.set(0.05, 0.5, 0); innerDoor.add(win);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.18, 0.025, 5, 14), metal); wheel.rotation.y = Math.PI / 2; wheel.position.set(0.08, 0, 0); innerDoor.add(wheel);
    for (const z of [-0.7, 0.7]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.2, 0.1), hazardMat); p.position.set(0.02, 0, z); innerDoor.add(p); }
    const st = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, 0.1), new THREE.MeshBasicMaterial({ color: 0x00ff44 })); st.position.set(0.04, 0.45, 0.85); innerDoor.add(st);
  }
  W.outerDoor = outerDoor; W.innerDoor = innerDoor;
  // claw gouges (day 3+): four-fingered furrows torn through the paint into
  // the hatch's aluminium. Paint chipped away around each cut, a bright burr
  // thrown up on one lip, a shadowed floor, regolith ground into the grooves.
  {
    const N = 1024, SZ = 1.9;
    const col = document.createElement('canvas'); col.width = col.height = N;
    const bmp = document.createElement('canvas'); bmp.width = bmp.height = N;
    const c = col.getContext('2d'), bc = bmp.getContext('2d');
    bc.fillStyle = '#808080'; bc.fillRect(0, 0, N, N);
    let sd = 991; const R = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
    const px = N / SZ;
    const sets = [
      { x: 0.25, y: 0.12, a: 1.95, len: 1.05, sp: 0.075 },   // a downward swipe across the hatch
      { x: 0.42, y: 0.55, a: 2.35, len: 0.8, sp: 0.065 },
      { x: -0.45, y: 0.4, a: 1.35, len: 0.7, sp: 0.07 },
    ];
    c.lineCap = bc.lineCap = 'round'; c.lineJoin = bc.lineJoin = 'round';
    for (const S0 of sets) for (let f = 0; f < 4; f++) {
      const pts = [], ang = S0.a + (R() - 0.5) * 0.06, curve = (R() - 0.5) * 0.25;
      const ox = Math.cos(ang + Math.PI / 2) * S0.sp * f, oy = Math.sin(ang + Math.PI / 2) * S0.sp * f;
      const L = S0.len * (f === 3 ? 0.65 : 0.85 + R() * 0.25), start = R() * 0.06;
      for (let j = 0; j <= 40; j++) {
        const u = j / 40, a = ang + curve * u, d = start + u * L;
        pts.push([N / 2 + (S0.x + ox + Math.cos(a) * d) * px, N / 2 - (S0.y + oy - Math.sin(a) * d) * px, u]);
      }
      const W0 = (0.016 + R() * 0.009) * px;
      const taper = (u) => Math.sin(Math.min(1, u * 1.1) * Math.PI) ** 0.5 * (u < 0.08 ? 1.25 : 1); // digs in hard, then lifts off
      // 1) paint torn away around the cut: ragged, chipped margin of bare metal
      for (let j = 1; j < pts.length; j++) {
        const [x, y, u] = pts[j], w = W0 * taper(u) * (2.4 + R() * 1.6);
        c.fillStyle = `rgba(${118 + R() * 25},${116 + R() * 22},${110 + R() * 20},0.95)`;
        c.beginPath();
        for (let k = 0; k < 7; k++) { const a = k / 7 * Math.PI * 2, r = w * (0.4 + R() * 0.7); c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); }
        c.fill();
        if (R() < 0.25) { // flakes of paint lifted further out
          const a = R() * 7, d = w * (1.2 + R() * 1.5);
          c.fillStyle = `rgba(105,102,96,${0.5 + R() * 0.4})`; c.fillRect(x + Math.cos(a) * d, y + Math.sin(a) * d, 2 + R() * 5, 2 + R() * 4);
        }
      }
      const stroke = (ctx, style, wf, dx, dy) => {
        for (let j = 1; j < pts.length; j++) {
          ctx.strokeStyle = style; ctx.lineWidth = Math.max(0.5, W0 * taper(pts[j][2]) * wf);
          ctx.beginPath(); ctx.moveTo(pts[j - 1][0] + dx, pts[j - 1][1] + dy); ctx.lineTo(pts[j][0] + dx, pts[j][1] + dy); ctx.stroke();
        }
      };
      const nx = Math.cos(ang) * 0.0045 * px, ny = Math.sin(ang) * 0.0045 * px; // across the groove
      stroke(c, 'rgba(232,230,224,0.95)', 0.55, -ny, -nx);   // burr: bright raised lip
      stroke(c, 'rgba(40,36,32,0.95)', 0.9, 0, 0);            // groove floor
      stroke(c, 'rgba(10,9,8,0.9)', 0.4, ny * 0.6, nx * 0.6);  // deepest line, in shadow
      stroke(c, 'rgba(95,88,78,0.5)', 0.25, 0, 0);             // regolith packed in
      stroke(bc, 'rgb(220,220,220)', 1.5, -ny, -nx);          // relief: lips up, groove down
      stroke(bc, 'rgb(20,20,20)', 0.9, 0, 0);
    }
    // keep it on the hatch face
    c.globalCompositeOperation = 'destination-in';
    c.beginPath(); c.arc(N / 2, N / 2, 0.83 * px, 0, 7); c.fill();
    const tex = new THREE.CanvasTexture(col); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const btex = new THREE.CanvasTexture(bmp);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(SZ, SZ), new THREE.MeshPhongMaterial({ map: tex, bumpMap: btex, bumpScale: 4, transparent: true, shininess: 50, specular: 0x777777, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    m.rotation.y = -Math.PI / 2; m.position.set(-0.062, 0, 0);
    const g = new THREE.Group(); g.add(m); g.visible = false; outerDoor.add(g);
    W.scratches = g;
  }

  // ----------------------------------------------------- interior props ----
  // bunk with sleeping bag, pillow, reading lamp and curtain
  box(HB, 2.2, 0.45, 1.0, metal, -5.4, 0.25, -3.2); collider(-5.4, -3.2, 2.2, 1.0);
  HB.add(displace(new THREE.BoxGeometry(2.05, 0.2, 0.9, 8, 2, 4), 0.025, 3, 2), lam(0x2a3a5a), -5.4, 0.57, -3.2);
  HB.add(displace(new THREE.SphereGeometry(1, 10, 6), 0.03, 4, 3), white, -6.15, 0.72, -3.2, 0, 0, 0, 0.26, 0.08, 0.32);
  box(HB, 2.2, 0.06, 1.0, metal, -5.4, 2.0, -3.2);
  tube(HB, [V(-6.5, 2.1, -2.68), V(-4.3, 2.1, -2.68)], 0.015, metal);
  for (let i = 0; i < 6; i++) HB.add(new THREE.PlaneGeometry(0.2, 1.5), lam(0x5a6a7a, { side: THREE.DoubleSide }), -6.4 + i * 0.12, 1.35, -2.69 + (i % 2) * 0.03, 0, (i % 2 ? 0.4 : -0.4), 0);
  cyl(HB, 0.06, 0.08, darkMetal, -4.6, 1.85, -3.55);
  box(HB, 0.4, 0.3, 0.2, darkMetal, -5.0, 2.18, -3.45); // stowage on shelf
  box(HB, 0.3, 0.2, 0.25, lam(0x6a5a40), -5.8, 2.13, -3.4);
  // photos and notes above the bunk
  {
    const tex = canvasTex(64, 48, (ctx) => {
      ctx.fillStyle = '#c9b48f'; ctx.fillRect(0, 0, 64, 48);
      ctx.fillStyle = '#6a8fb0'; ctx.fillRect(4, 4, 56, 24);
      ctx.fillStyle = '#3d3020'; [14, 30, 44].forEach((x, i) => { ctx.beginPath(); ctx.arc(x, 26, 5 - i * 0.6, 0, 7); ctx.fill(); ctx.fillRect(x - 4, 30, 8, 14); });
    });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), lam(0xffffff, { map: tex }));
    p.position.set(-5.4, 1.4, -HZ + T + 0.01); hab.add(p);
    const notes = canvasTex(128, 64, (ctx) => {
      ctx.clearRect(0, 0, 128, 64);
      [[4, 4, '#f2e27a'], [44, 10, '#f0f0e8'], [86, 2, '#9fd0f0'], [20, 34, '#f0f0e8']].forEach(([x, y, c]) => {
        ctx.fillStyle = c; ctx.fillRect(x, y, 36, 26); ctx.fillStyle = '#333'; for (let k = 0; k < 4; k++) ctx.fillRect(x + 3, y + 5 + k * 5, 20 + Math.random() * 10, 1);
      });
      ctx.fillStyle = '#a02020'; ctx.font = 'bold 12px Arial'; ctx.fillText('7 DAYS', 70, 50);
    });
    const n = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.35), lam(0xffffff, { map: notes, transparent: true }));
    n.position.set(-4.7, 1.45, -HZ + T + 0.012); hab.add(n);
  }
  // lockers between bunk and crops
  {
    const lockerTex = canvasTex(64, 128, (ctx, w, h) => {
      noiseFill(ctx, w, h, [150, 156, 160], 12, 0.1);
      ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.strokeRect(2, 2, w - 4, h - 4);
      ctx.fillStyle = '#333'; for (let k = 0; k < 5; k++) ctx.fillRect(14, 10 + k * 4, 36, 2);
      ctx.fillStyle = '#222'; ctx.fillRect(48, 60, 6, 16);
      label(ctx, 'CREW 1', 10, 110, 10, '#222', '#e0ddd0');
    });
    for (let i = 0; i < 2; i++) {
      const g = new THREE.BoxGeometry(0.58, 2.1, 0.45);
      HB.add(g, lam(0xffffff, { map: lockerTex }), -3.75 + i * 0.6, 1.05, -3.52);
    }
    collider(-3.45, -3.52, 1.25, 0.5);
  }
  // pipes and cable trays along both long walls, with brackets
  for (const sz of [-1, 1]) {
    const z = sz * (HZ - T - 0.12);
    tube(HB, [V(-6.7, 2.62, z), V(6.7, 2.62, z)], 0.045, metal, 8);
    tube(HB, [V(-6.7, 2.5, z + sz * -0.02), V(6.7, 2.5, z + sz * -0.02)], 0.03, lam(0x3a6aa0), 6);
    tube(HB, [V(-6.7, 2.82, z), V(6.7, 2.82, z)], 0.025, red, 6);
    for (let x = -6; x <= 6; x += 1.5) box(HB, 0.06, 0.4, 0.14, darkMetal, x, 2.66, z + sz * 0.04);
  }
  // ceiling spine: cable tray, vents, smoke detector
  box(HB, 12.5, 0.05, 0.28, darkMetal, 0, HH + R_IN * SQ - 0.1, 0.55);
  box(HB, 12.5, 0.05, 0.28, darkMetal, 0, HH + R_IN * SQ - 0.1, -0.55);
  for (const x of [-5.5, -1.8, 1.8, 5.5]) cyl(HB, 0.12, 0.04, white, x, HH + R_IN * SQ - 0.1, 0);
  // hydroponics rack
  const hydro = new THREE.Group(); hydro.position.set(-0.5, 0, -3.35); hab.add(hydro);
  collider(-0.5, -3.35, 4.2, 0.8);
  const soil = lam(0x2e2118, { map: canvasTex(64, 16, (ctx, w, h) => noiseFill(ctx, w, h, [60, 44, 32], 30, 0.3)) });
  {
    const B = new Batch();
    for (const y of [0.7, 1.55, 2.4]) box(B, 4.2, 0.05, 0.7, metal, 0, y, 0);
    for (const x of [-2.05, 2.05]) for (const z of [-0.32, 0.32]) box(B, 0.05, 2.45, 0.05, metal, x, 1.22, z);
    for (const y of [0.79, 1.64]) {
      box(B, 4.0, 0.14, 0.6, white, 0, y, 0);
      box(B, 3.95, 0.02, 0.56, soil, 0, y + 0.075, 0);
      tube(B, [V(-2, y + 0.13, -0.2), V(2, y + 0.13, -0.2)], 0.012, lam(0x2060a0), 5); // irrigation
      box(B, 3.9, 0.06, 0.14, darkMetal, 0, y + 0.72, 0.1); // light housings
    }
    for (const x of [-1.3, 0.2, 1.4]) { cyl(B, 0.22, 0.6, lam(0x2a5a9a), x, 0.32, 0); cyl(B, 0.05, 0.06, white, x, 0.65, 0); }
    box(B, 0.5, 0.35, 0.05, white, 2.3, 1.3, 0.2); // nutrient readout
    B.flush(hydro);
  }
  const growMat = new THREE.MeshBasicMaterial({ color: 0xff55dd });
  for (const y of [1.48, 2.33]) { const m = new THREE.Mesh(new THREE.BoxGeometry(3.85, 0.02, 0.08), growMat); m.position.set(0, y, 0.1); hydro.add(m); }
  W.growMat = growMat;
  const growLight = new THREE.PointLight(0xff60e0, 2.5, 5, 1.5); growLight.position.set(-0.5, 1.9, -2.6); hab.add(growLight);
  W.growLight = growLight;
  // plants: lettuce-like rosettes of curled leaves
  W.leafMat = phong(0x4fa34a, { shininess: 25, side: THREE.DoubleSide });
  W.leafMat2 = phong(0x3d8a3a, { shininess: 25, side: THREE.DoubleSide });
  W.spotMat = phong(0x8a8a78, { side: THREE.DoubleSide });
  W.plants = [];
  const leafGeo = (() => {
    const g = new THREE.PlaneGeometry(0.12, 0.2, 4, 6);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i) + 0.1;
      const w = Math.sin((y / 0.2) * Math.PI) * 0.9 + 0.1;
      p.setXYZ(i, x * w, y, Math.abs(x) * 0.6 + y * y * 2.2 + Math.sin(y * 60) * 0.004);
    }
    g.computeVertexNormals();
    return g;
  })();
  for (let tier = 0; tier < 2; tier++) {
    for (let i = 0; i < 7; i++) {
      const p = new THREE.Group();
      p.position.set(-1.7 + i * 0.56, tier ? 1.72 : 0.87, 0);
      const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.18, 5), W.leafMat2); stem.position.y = 0.06; p.add(stem);
      const leaves = [];
      for (let k = 0; k < 8; k++) {
        const l = new THREE.Mesh(leafGeo, k % 2 ? W.leafMat : W.leafMat2);
        const a = k * 2.4;
        l.position.set(0, 0.04 + k * 0.012, 0);
        l.rotation.set(-0.9 + k * 0.08, a, 0, 'YXZ');
        l.scale.setScalar(0.8 + (k % 3) * 0.2);
        p.add(l); leaves.push(l);
      }
      hydro.add(p);
      W.plants.push({ group: p, leaves, tier });
    }
  }
  // potatoes with teeth (hidden until day 5)
  W.teeth = [];
  {
    const tub = phong(0x8a6a44, { shininess: 10 }), tooth = phong(0xf2efe4, { shininess: 60 });
    const tubGeo = displace(new THREE.SphereGeometry(0.08, 10, 8), 0.012, 30, 1);
    const toothGeo = new THREE.BoxGeometry(0.018, 0.026, 0.016);
    for (let i = 0; i < 6; i++) {
      const t = new THREE.Mesh(tubGeo, tub);
      t.scale.set(1.3, 0.8, 1); t.position.set(-1.6 + i * 0.6, 0.9, 0.22); hydro.add(t);
      const tg = new THREE.Group();
      for (let k = 0; k < 6; k++) {
        const tt = new THREE.Mesh(toothGeo, tooth);
        tt.position.set(-0.045 + k * 0.018, 0.045 + Math.sin(k * 2) * 0.006, 0.055); tt.rotation.z = Math.sin(k * 3) * 0.2; tg.add(tt);
      }
      const gum = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.02), phong(0x6a2020)); gum.position.set(0, 0.032, 0.055); tg.add(gum);
      tg.visible = false; t.add(tg); W.teeth.push(tg);
    }
  }
  // grey filaments (day 6)
  W.filaments = new THREE.Group();
  {
    const fm = lam(0x9a968c, { emissive: 0x111111 });
    for (let i = 0; i < 28; i++) {
      const a = V(-2 + rnd() * 4, 0.85 + rnd() * 0.2, -0.3 + rnd() * 0.5);
      const b = a.clone().add(V((rnd() - 0.5) * 0.6, 0.4 + rnd() * 1.1, (rnd() - 0.5) * 0.4));
      const mid = a.clone().lerp(b, 0.5).add(V((rnd() - 0.5) * 0.3, 0, (rnd() - 0.5) * 0.3));
      W.filaments.add(new THREE.Mesh(organTube([a, mid, b], (u) => 0.006 * (1 - u * 0.7), { radial: 3, segs: 8 }), fm));
    }
    W.filaments.visible = false; hydro.add(W.filaments);
  }
  W.hydro = hydro;

  // O2 scrubber: housing, fan grille, gauges, pipework
  const o2 = new THREE.Group(); o2.position.set(5.1, 0, -3.35); hab.add(o2);
  collider(5.1, -3.35, 1.8, 0.8);
  {
    const o2Tex = canvasTex(128, 160, (ctx, w, h) => {
      noiseFill(ctx, w, h, [150, 158, 162], 12, 0.08);
      ctx.strokeStyle = '#555'; ctx.lineWidth = 2; ctx.strokeRect(4, 4, w - 8, h - 8);
      label(ctx, 'CO2 SCRUBBER', 10, 22, 12, '#fff', '#1d4a8a');
      ctx.fillStyle = '#222'; ctx.beginPath(); ctx.arc(64, 80, 30, 0, 7); ctx.fill();
      ctx.strokeStyle = '#777'; ctx.lineWidth = 2; for (let r = 8; r < 30; r += 6) { ctx.beginPath(); ctx.arc(64, 80, r, 0, 7); ctx.stroke(); }
      for (let k = 0; k < 3; k++) { ctx.fillStyle = '#eee'; ctx.beginPath(); ctx.arc(28 + k * 36, 135, 9, 0, 7); ctx.fill(); ctx.strokeStyle = '#a02020'; ctx.beginPath(); ctx.moveTo(28 + k * 36, 135); ctx.lineTo(32 + k * 36, 129); ctx.stroke(); }
    });
    const B = new Batch();
    B.add(new THREE.BoxGeometry(1.8, 2.3, 0.7), lam(0xffffff, { map: o2Tex }), 0, 1.15, 0);
    box(B, 1.85, 0.1, 0.75, darkMetal, 0, 2.32, 0);
    box(B, 1.85, 0.1, 0.75, darkMetal, 0, 0.05, 0);
    for (const x of [-0.6, 0.6]) tube(B, [V(x, 2.35, 0), V(x, 2.9, 0), V(x, 2.9, -0.3)], 0.06, metal, 8);
    tube(B, [V(0.95, 0.6, 0.1), V(1.2, 0.6, 0.2), V(1.25, 2.6, 0.2)], 0.04, lam(0x3a6aa0));
    B.flush(o2);
  }
  const o2Lamp = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 0.05), new THREE.MeshBasicMaterial({ color: 0x00ff66 }));
  o2Lamp.position.set(0.7, 2.05, 0.37); o2.add(o2Lamp);
  W.o2Lamp = o2Lamp;
  // fire extinguisher and a wall display between the crops and the scrubber
  cyl(HB, 0.08, 0.5, red, 1.95, 0.9, -3.6);
  cyl(HB, 0.03, 0.1, black, 1.95, 1.2, -3.6);
  box(HB, 0.5, 0.35, 0.04, black, 3.95, 1.55, -3.72);

  // hull breach (day 5): torn outward-in, the shape of a hand
  {
    const g = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.CircleGeometry(0.32, 9), new THREE.MeshBasicMaterial({ color: 0x000000 }));
    g.add(hole);
    const jag = phong(0x8a8780, { shininess: 60 });
    for (let i = 0; i < 11; i++) {
      const a = i / 11 * Math.PI * 2;
      const s = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.3, 4), jag);
      s.position.set(Math.cos(a) * 0.36, Math.sin(a) * 0.36, 0.06);
      s.rotation.set(0.6, 0, a - Math.PI / 2); g.add(s);
    }
    for (let i = 0; i < 4; i++) { // fingers
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.32, 0.05), new THREE.MeshBasicMaterial({ color: 0x000000 }));
      s.position.set(-0.2 + i * 0.13, 0.44, 0.005); s.rotation.z = (i - 1.5) * -0.15; g.add(s);
    }
    g.position.set(2.8, 1.75, -HZ + T + 0.03);
    g.visible = false; hab.add(g);
    W.breach = g;
    const patch = new THREE.Group();
    const pm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 1.2, 0.05), phong(0x6d6f72, { shininess: 50 })); patch.add(pm);
    for (let k = 0; k < 12; k++) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 6), metal); b.rotation.x = Math.PI / 2; const a = k / 12 * Math.PI * 2; b.position.set(Math.cos(a) * 0.48, Math.sin(a) * 0.52, 0.03); patch.add(b); }
    const tape = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.1, 0.055), lam(0x9a9890)); tape.rotation.z = 0.3; patch.add(tape);
    patch.position.set(2.8, 1.8, -HZ + T + 0.05); patch.visible = false; hab.add(patch);
    W.patch = patch;
  }

  // lab bench + microscope
  box(HB, 3.2, 0.08, 0.75, white, -2.6, 0.95, 3.3); collider(-2.6, 3.3, 3.2, 0.8);
  for (const x of [-4.1, -1.1]) box(HB, 0.06, 0.95, 0.7, metal, x, 0.47, 3.3);
  box(HB, 1.0, 0.5, 0.6, darkMetal, -3.4, 0.6, 3.3); // drawers
  box(HB, 3.2, 0.6, 0.05, intMat, -2.6, 1.6, 3.7);   // splashback shelf
  box(HB, 3.0, 0.04, 0.25, metal, -2.6, 1.9, 3.6);
  for (let i = 0; i < 8; i++) cyl(HB, 0.03, 0.12, lam(i % 3 ? 0xd0d8e0 : 0xb8d0a0), -3.8 + i * 0.12, 1.98, 3.6, 0, 0, 0, 6); // vials
  {
    const mic = new Batch();
    const m = (fn) => fn(mic);
    m((B) => box(B, 0.32, 0.05, 0.36, darkMetal, -2.4, 1.02, 3.35));
    m((B) => B.add(organTube([V(-2.4, 1.04, 3.48), V(-2.4, 1.3, 3.5), V(-2.4, 1.45, 3.4)], 0.035, { radial: 8, segs: 10 }), darkMetal));
    m((B) => box(B, 0.2, 0.02, 0.2, metal, -2.4, 1.2, 3.33));
    m((B) => B.add(new THREE.CylinderGeometry(0.035, 0.045, 0.3, 10), darkMetal, -2.4, 1.43, 3.33, 0.5, 0, 0));
    for (const s of [-1, 1]) m((B) => B.add(new THREE.CylinderGeometry(0.018, 0.018, 0.12, 8), black, -2.4 + s * 0.03, 1.6, 3.42, 0.8, 0, 0));
    m((B) => cyl(B, 0.05, 0.05, metal, -2.4, 1.28, 3.33));
    mic.flush(hab);
  }
  // sample container
  {
    const c = new THREE.Group(); c.position.set(-3.6, 0.99, 3.3); hab.add(c);
    const m = new THREE.MeshPhongMaterial({ color: 0xaad4e0, transparent: true, opacity: 0.4, shininess: 100, specular: 0xffffff });
    const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.22, 14), m); jar.position.y = 0.11; c.add(jar);
    const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.105, 0.04, 14), darkMetal); lid.position.y = 0.24; c.add(lid);
    const rock = new THREE.Mesh(displace(new THREE.IcosahedronGeometry(0.06, 1), 0.015, 30, 4), lam(0x555555)); rock.position.y = 0.07; c.add(rock);
    const crack = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.2, 0.205), lam(0x111111)); crack.position.set(0.09, 0.11, 0); crack.rotation.x = 0.3; crack.visible = false; c.add(crack);
    W.container = { group: c, rock, crack, lid };
  }

  // console with monitors, keyboard and switch panels
  box(HB, 3.6, 0.08, 0.8, metal, 3.1, 0.95, 3.3); collider(3.1, 3.3, 3.6, 0.85);
  box(HB, 3.4, 0.9, 0.6, darkMetal, 3.1, 0.47, 3.35);
  for (let i = 0; i < 3; i++) box(HB, 0.9, 0.02, 0.28, black, 1.9 + i * 1.2, 1.0, 3.05, -0.1, 0, 0); // keyboards
  {
    const swTex = canvasTex(128, 32, (ctx, w, h) => {
      ctx.fillStyle = '#2a2c30'; ctx.fillRect(0, 0, w, h);
      for (let k = 0; k < 14; k++) { ctx.fillStyle = ['#a02020', '#d8b21c', '#3a8a3a', '#ddd'][k % 4]; ctx.fillRect(6 + k * 8.5, 8, 4, 8); }
      ctx.fillStyle = '#888'; ctx.font = '7px Arial'; ctx.fillText('PWR  COMMS  ECLSS  AUX', 6, 28);
    });
    HB.add(new THREE.PlaneGeometry(3.4, 0.3), lam(0xffffff, { map: swTex }), 3.1, 2.15, 3.63, 0, Math.PI, 0);
    box(HB, 3.5, 0.35, 0.1, darkMetal, 3.1, 2.15, 3.69);
  }
  W.monitors = [];
  for (let i = 0; i < 3; i++) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 96;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.62), new THREE.MeshBasicMaterial({ map: tex }));
    const x = 1.9 + i * 1.2;
    box(HB, 0.95, 0.72, 0.06, black, x, 1.45, 3.62);
    box(HB, 0.08, 0.2, 0.08, darkMetal, x, 1.05, 3.6);
    scr.position.set(x, 1.45, 3.585); scr.rotation.y = Math.PI; hab.add(scr);
    W.monitors.push({ canvas: c, ctx: c.getContext('2d'), tex });
  }
  const consoleLight = new THREE.PointLight(0x66ffaa, 1.2, 3.5, 1.5); consoleLight.position.set(3.1, 1.5, 2.9); hab.add(consoleLight);
  W.consoleLight = consoleLight;
  const commLamp = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 0.08), new THREE.MeshBasicMaterial({ color: 0xffaa00 }));
  commLamp.position.set(1.3, 1.03, 3.1); hab.add(commLamp);
  W.commLamp = commLamp;
  box(HB, 0.12, 0.05, 0.2, black, 1.3, 1.0, 3.3); // handset
  // server rack east of the console
  {
    const rackTex = canvasTex(64, 128, (ctx, w, h) => {
      ctx.fillStyle = '#1e1f22'; ctx.fillRect(0, 0, w, h);
      for (let y = 6; y < h; y += 12) { ctx.fillStyle = '#2c2e32'; ctx.fillRect(4, y, w - 8, 9); ctx.fillStyle = Math.random() < 0.5 ? '#3f6' : '#fa3'; ctx.fillRect(8, y + 3, 2, 2); }
    });
    HB.add(new THREE.BoxGeometry(0.8, 2.0, 0.6), lam(0xffffff, { map: rackTex }), 5.85, 1.0, 3.35);
    collider(5.85, 3.35, 0.85, 0.65);
  }
  // galley: food warmer, water dispenser, ration packs
  {
    box(HB, 0.95, 0.9, 0.55, white, 0.15, 0.45, 3.42);
    box(HB, 0.95, 0.05, 0.6, metal, 0.15, 0.92, 3.42);
    box(HB, 0.4, 0.3, 0.35, darkMetal, -0.08, 1.1, 3.5);
    box(HB, 0.2, 0.4, 0.2, lam(0x2a5a9a), 0.4, 1.15, 3.55);
    box(HB, 0.95, 0.04, 0.3, metal, 0.15, 1.75, 3.6);
    for (let i = 0; i < 5; i++) box(HB, 0.14, 0.2, 0.06, lam([0xc8b080, 0x9a7a50, 0xd0c8b8][i % 3]), -0.2 + i * 0.17, 1.87, 3.6);
    collider(0.15, 3.42, 1.0, 0.6);
  }
  // table, chair, laptop, mug
  box(HB, 1.2, 0.06, 0.8, metal, 0.5, 0.78, 0.6); cyl(HB, 0.05, 0.75, metal, 0.5, 0.4, 0.6, 0, 0, 0, 6); collider(0.5, 0.6, 1.2, 0.8);
  box(HB, 0.45, 0.06, 0.45, darkMetal, 0.5, 0.48, 1.35); cyl(HB, 0.03, 0.45, metal, 0.5, 0.24, 1.35, 0, 0, 0, 6);
  box(HB, 0.45, 0.4, 0.05, darkMetal, 0.5, 0.72, 1.58);
  box(HB, 0.36, 0.015, 0.26, black, 0.6, 0.82, 0.55);
  box(HB, 0.36, 0.24, 0.015, black, 0.6, 0.94, 0.42, -0.25, 0, 0);
  const mugM = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.035, 0.09, 10), white); mugM.position.set(0.25, 0.86, 0.5); hab.add(mugM);
  box(HB, 0.18, 0.02, 0.24, lam(0xd8cfa8), 0.15, 0.82, 0.8, 0, 0.3, 0); // notebook
  // crates
  {
    const crateTex = canvasTex(64, 64, (ctx, w, h) => {
      noiseFill(ctx, w, h, [110, 102, 70], 18, 0.12);
      ctx.strokeStyle = '#3a3420'; ctx.lineWidth = 3; ctx.strokeRect(2, 2, w - 4, h - 4);
      label(ctx, 'NASA', 12, 30, 12, '#e8e2c8'); label(ctx, 'FOOD 07', 8, 50, 9, '#e8e2c8');
    });
    const cm = lam(0xffffff, { map: crateTex });
    HB.add(UBOX, cm, -6.1, 0.35, 3.2, 0, 0.05, 0, 0.9, 0.7, 0.7);
    HB.add(UBOX, cm, -6.1, 0.95, 3.2, 0, -0.08, 0, 0.7, 0.5, 0.6);
    HB.add(UBOX, cm, -5.2, 0.3, 3.3, 0, 0.12, 0, 0.8, 0.6, 0.6);
    collider(-5.7, 3.25, 1.9, 0.8);
  }
  // spare suit hanging near the door
  {
    const s = new THREE.Group(); s.position.set(-6.45, 0, -1.4); hab.add(s);
    const sm = phong(0xe8e4dc, { shininess: 8 });
    const B = new Batch();
    B.add(organTube([V(0, 1.0, 0), V(0, 1.4, 0), V(0, 1.75, 0)], (u) => 0.18 + Math.sin(u * 3) * 0.04, { radial: 10, segs: 10 }), sm);
    B.add(new THREE.BoxGeometry(0.22, 0.55, 0.4), sm, -0.05, 1.4, 0);
    for (const z of [-0.12, 0.12]) B.add(organTube([V(0, 1.0, z), V(0.03, 0.55, z), V(0, 0.12, z)], (u) => 0.08 - u * 0.015, { radial: 8, segs: 10 }), sm);
    for (const z of [-0.26, 0.26]) B.add(organTube([V(0, 1.65, z), V(0.02, 1.3, z * 1.1), V(0.02, 1.0, z)], 0.06, { radial: 8, segs: 10 }), sm);
    B.add(new THREE.SphereGeometry(0.18, 14, 10), phong(0xd8d4cc), 0.02, 2.0, 0);
    B.add(new THREE.SphereGeometry(0.15, 12, 8, 0, Math.PI), phong(0x8a6420, { specular: 0xffe6a0, shininess: 140 }), 0.08, 2.0, 0, 0, Math.PI / 2, 0);
    box(B, 0.04, 0.04, 0.6, metal, -0.15, 2.25, 0);
    B.flush(s);
    collider(-6.45, -1.4, 0.4, 0.6);
  }
  // handrails by the airlock
  for (const z of [-1.0, 1.0]) tube(HB, [V(-6.68, 0.8, z), V(-6.6, 0.85, z), V(-6.6, 1.75, z), V(-6.68, 1.8, z)], 0.025, yellow, 5);
  // interior camera body
  box(HB, 0.18, 0.14, 0.25, black, -6.45, 2.8, -3.45);
  // ceiling light panels
  const ceilMat = new THREE.MeshBasicMaterial({ color: 0xfff2dd });
  W.ceilMat = ceilMat;
  const CY = HH + R_IN * SQ - 0.07;
  for (const x of [-3.5, 0, 3.5]) { box(HB, 1.3, 0.06, 0.5, darkMetal, x, CY + 0.02, 0); box(HB, 1.2, 0.04, 0.4, ceilMat, x, CY - 0.02, 0); }
  W.habLights = [];
  for (const x of [-3.6, 3.4]) {
    const l = new THREE.PointLight(0xffe6c8, 7, 11, 1.6); l.position.set(x, 2.8, 0); hab.add(l);
    W.habLights.push(l);
  }
  const alarmLight = new THREE.PointLight(0xff1a0a, 0, 14, 1.4); alarmLight.position.set(0, 2.7, 0); hab.add(alarmLight);
  W.alarmLight = alarmLight;
  const alarmLamp = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshBasicMaterial({ color: 0x330000 }));
  alarmLamp.position.set(0, CY - 0.08, -1); hab.add(alarmLamp);
  box(HB, 0.24, 0.06, 0.24, darkMetal, 0, CY, -1);
  W.alarmLamp = alarmLamp;


  // ================================================== later-day additions ====
  // ---- airlock vestibule interior, cycle monitor and the airlock camera ----
  {
    const skinMat = lam(0x8a8984, { map: intTex, side: THREE.BackSide });
    const g = new THREE.CylinderGeometry(1.24, 1.24, 2.42, 20, 1, true); g.rotateZ(Math.PI / 2);
    const skin = new THREE.Mesh(g, skinMat); skin.position.set(-8.25, 1.35, 0); hab.add(skin);
    const cap = new THREE.Mesh(new THREE.RingGeometry(0.8, 1.26, 24), lam(0x5a5954, { side: THREE.DoubleSide }));
    cap.rotation.y = Math.PI / 2; cap.position.set(-9.44, 1.35, 0); hab.add(cap);
    // the airlock's own camera, high in the corner by the inner door, looking back past you
    const cam = new THREE.PerspectiveCamera(78, 4 / 3, 0.05, 30);
    cam.position.set(-7.25, 2.25, -0.75); cam.lookAt(-9.3, 0.9, 0.35); cam.layers.enable(1);
    W.airlockCam = cam;
    const rt = new THREE.WebGLRenderTarget(192, 144);
    W.airlockRT = rt;
    // monitor beside the inner door: shows the camera in green infrared
    const scrMat = new THREE.ShaderMaterial({
      uniforms: { map: { value: rt.texture }, uTime: { value: 0 }, uOn: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: `uniform sampler2D map; uniform float uTime; uniform float uOn; varying vec2 vUv;
        float r(vec2 c){ return fract(sin(dot(c, vec2(12.9898,78.233))) * 43758.5453); }
        void main(){
          vec3 c = texture2D(map, vUv).rgb; float l = pow(dot(c, vec3(.3,.59,.11)), 0.6) * 1.5;
          l += (r(vUv * 200.0 + uTime) - 0.5) * 0.18; l *= 0.85 + 0.15 * sin(vUv.y * 300.0);
          gl_FragColor = vec4(vec3(l * .55, l, l * .6) * uOn + vec3(0.0, 0.02, 0.0), 1.0);
        }`,
    });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.86, 0.64), scrMat);
    scr.position.set(-7.03, 1.68, 0.5); scr.rotation.y = -Math.PI / 2; hab.add(scr);
    box(HB, 0.06, 0.72, 0.94, darkMetal, -7.0, 1.68, 0.5);
    W.airlockScreen = scrMat;
    // pressure / mass readout beside it
    const ro = document.createElement('canvas'); ro.width = 128; ro.height = 64;
    const roTex = new THREE.CanvasTexture(ro);
    const roMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.25), new THREE.MeshBasicMaterial({ map: roTex }));
    roMesh.position.set(-7.03, 1.68, -0.62); roMesh.rotation.y = -Math.PI / 2; hab.add(roMesh);
    box(HB, 0.06, 0.31, 0.56, darkMetal, -7.0, 1.68, -0.62);
    W.setAirlockReadout = (lines, warn) => {
      const c = ro.getContext('2d'); c.fillStyle = '#020a04'; c.fillRect(0, 0, 128, 64);
      c.font = '15px VT323, monospace';
      lines.forEach((t, i) => { c.fillStyle = warn && i === lines.length - 1 ? '#ff4030' : '#5dff8a'; c.fillText(t, 6, 18 + i * 18); });
      roTex.needsUpdate = true;
    };
    W.setAirlockReadout(['AIRLOCK', 'PRESS 0.00 ATM', 'MASS  --'], false);
  }

  // ---- the door that wasn't there (day 6), in the west wall ----
  {
    const g = new THREE.Group(); g.position.set(-HX + T + 0.02, 1.05, 2.55); hab.add(g);
    const d = new THREE.Mesh(new THREE.BoxGeometry(0.08, 2.1, 1.1), phong(0x4a4844)); g.add(d);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.3, 1.3), phong(0x2a2826)); frame.position.x = -0.03; g.add(frame);
    const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.025, 5, 14), metal); wheel.rotation.y = Math.PI / 2; wheel.position.x = 0.07; g.add(wheel);
    const tag = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.12), new THREE.MeshBasicMaterial({ map: canvasTex(128, 32, (c) => { c.fillStyle = '#d8d4c8'; c.fillRect(0, 0, 128, 32); c.fillStyle = '#222'; c.font = 'bold 18px monospace'; c.fillText('HAB-B', 34, 23); }, null) }));
    tag.rotation.y = Math.PI / 2; tag.position.set(0.05, 0.75, 0); g.add(tag);
    g.visible = false;
    W.extraDoor = g;
  }

  // ---- a hallway that is far too long. Lives well away from everything. ----
  {
    const CY = -80, X0 = 1000, LEN = 44, HW = 1.1, CH = 2.6;
    const cg = new THREE.Group(); scene.add(cg);
    const CB = new Batch();
    const wallMat = lam(0x4a4a46, { map: intTex });
    const fMat = phong(0x505254, { map: floorTex, shininess: 40 });
    const cx = X0 - LEN / 2;
    CB.add(boxUV(LEN, 0.1, HW * 2, 1.2), fMat, cx, CY, 0);
    CB.add(boxUV(LEN, 0.1, HW * 2, 1.2), wallMat, cx, CY + CH, 0);
    for (const s of [-1, 1]) {
      CB.add(boxUV(LEN, CH, 0.1, 2.4), wallMat, cx, CY + CH / 2, s * (HW + 0.05));
      collider(cx, s * (HW + 0.1), LEN, 0.2);
    }
    for (const x of [X0 + 0.05, X0 - LEN - 0.05]) { CB.add(boxUV(0.1, CH, HW * 2.2, 1), wallMat, x, CY + CH / 2, 0); collider(x, 0, 0.2, HW * 2.4); }
    // ribs, dead light fixtures, pipes, a hazard stripe that never ends
    for (let x = X0 - 1.5; x > X0 - LEN; x -= 2.6) {
      CB.add(UBOX, darkMetal, x, CY + CH - 0.08, 0, 0, 0, 0, 0.14, 0.14, HW * 2);
      for (const s of [-1, 1]) CB.add(UBOX, darkMetal, x, CY + CH / 2, s * (HW - 0.02), 0, 0, 0, 0.14, CH, 0.06);
      CB.add(UBOX, lam(0x1a1a18), x + 1.3, CY + CH - 0.04, 0, 0, 0, 0, 0.9, 0.05, 0.3);
    }
    for (const s of [-1, 1]) CB.add(new THREE.CylinderGeometry(0.05, 0.05, LEN, 6).rotateZ(Math.PI / 2), metal, cx, CY + 2.2, s * (HW - 0.12));
    CB.add(UBOX, hazardMat, cx, CY + 0.06, HW - 0.15, 0, 0, 0, LEN, 0.02, 0.1);
    // a door at the far end, the same as the one you came through
    CB.add(UBOX, phong(0x4a4844), X0 - LEN + 0.04, CY + 1.05, 0, 0, 0, 0, 0.08, 2.1, 1.1);
    CB.add(UBOX, phong(0x4a4844), X0 - 0.04, CY + 1.05, 0, 0, 0, 0, 0.08, 2.1, 1.1);
    CB.flush(cg, { cast: true, receive: true });
    W.corridor = { group: cg, y: CY, x0: X0, x1: X0 - LEN, len: LEN };
  }

  // ---- the window: a film of regolith dust and condensation, and hand
  // prints pressed into it from the outside ----
  {
    const CW = 1536, CH = 432;
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    const mask = document.createElement('canvas'); mask.width = CW; mask.height = CH;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(5, 1.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.y = -Math.PI / 2; m.position.set(HX - T / 2 + 0.03, 1.7, 0); hab.add(m);
    // a hand print in dust is many small contacts, not a silhouette: palm
    // pads, three pads per finger with creases between them, soft edges
    const hand = (ctx, R, x, y, s, a, drag) => {
      ctx.save(); ctx.translate(x, y); ctx.rotate(a); ctx.scale(s, s);
      const blob = (bx, by, rx, ry, rot, al) => { ctx.globalAlpha = al; ctx.beginPath(); ctx.ellipse(bx, by, rx, ry, rot, 0, 7); ctx.fill(); };
      // palm: heel pads and the pads under the knuckles, the hollow left mostly untouched
      blob(-9, 14, 11, 9, 0.3, 0.55); blob(10, 15, 10, 10, -0.2, 0.5);
      blob(-11, -6, 6, 5, 0, 0.45); blob(-3, -9, 6, 5, 0, 0.5); blob(5, -9, 6, 5, 0, 0.5); blob(12, -6, 5.5, 5, 0, 0.45);
      blob(0, 4, 12, 9, 0, 0.25);
      // four fingers far too long, slightly splayed; each knuckle a gap
      const fx = [-11, -3.6, 3.8, 11], fl = [36, 44, 42, 32];
      for (let f = 0; f < 4; f++) {
        const sp = (f - 1.5) * 0.09 + (R() - 0.5) * 0.06;
        const mid = 13 + fl[f] / 2;
        blob(fx[f] + Math.sin(sp) * mid, -Math.cos(sp) * mid, 2.6, fl[f] / 2, sp, 0.35);
        for (let k = 0; k < 3; k++) {
          const d = 13 + (k + 0.5) * fl[f] / 3;
          blob(fx[f] + Math.sin(sp) * d, -Math.cos(sp) * d, 3 - k * 0.3, fl[f] / 8.5, sp, k === 2 ? 0.8 : 0.5);
        }
        if (drag) for (let k = 0; k < 8; k++) blob(fx[f] + Math.sin(sp) * (14 + fl[f]) * 0.9, -(14 + fl[f]) * 0.9 + k * drag / 8, 2.4, 3, 0, 0.35 * (1 - k / 8));
      }
      // thumb, set too low
      blob(20, 10, 3.5, 9, 0.9, 0.5); blob(26, 3, 3.2, 7, 0.9, 0.75);
      if (drag) for (let k = 1; k < 10; k++) blob((R() - 0.5) * 3, 14 + k * drag / 9, 16 - k, 6, 0, 0.25 * (1 - k / 10));
      ctx.restore(); ctx.globalAlpha = 1;
    };
    W.setFrost = (day) => {
      const ctx = c.getContext('2d');
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1; ctx.filter = 'none'; ctx.clearRect(0, 0, CW, CH);
      m.visible = day >= 3;
      if (day < 3) return;
      let rs = 17 + day;
      const R = () => { rs = (rs * 16807) % 2147483647; return rs / 2147483647; };
      // the film: thin and grey, heavier toward the frame, mottled
      const img = ctx.createImageData(CW, CH);
      for (let i = 0; i < img.data.length; i += 4) {
        const x = (i / 4) % CW, y = Math.floor(i / 4 / CW);
        const edge = Math.min(1, Math.min(x, CW - 1 - x, y * 2.5, (CH - 1 - y) * 1.2) / 140);
        const a = 0.38 - edge * 0.14 + (Math.random() - 0.5) * 0.08 + Math.sin(x * 0.013 + Math.sin(y * 0.02) * 3) * 0.025;
        const v = 175 + Math.random() * 30;
        img.data[i] = v; img.data[i + 1] = v * 1.02; img.data[i + 2] = v * 1.05; img.data[i + 3] = Math.max(0, a) * 255;
      }
      ctx.putImageData(img, 0, 0);
      // condensation runs: clear tracks with a bead at the bottom
      ctx.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 30; k++) {
        const x = R() * CW, y0 = R() * CH * 0.6, l = 20 + R() * 140;
        ctx.globalAlpha = 0.25 + R() * 0.35; ctx.lineWidth = 1 + R() * 2; ctx.strokeStyle = '#000';
        ctx.beginPath(); ctx.moveTo(x, y0); ctx.quadraticCurveTo(x + (R() - 0.5) * 6, y0 + l / 2, x + (R() - 0.5) * 4, y0 + l); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y0 + l, 2 + R() * 1.5, 0, 7); ctx.fill();
      }
      // the prints, blurred because nothing presses into dust with a hard edge
      const mk = mask.getContext('2d');
      mk.globalCompositeOperation = 'source-over'; mk.clearRect(0, 0, CW, CH);
      mk.filter = 'blur(1.4px)'; mk.fillStyle = '#000';
      const n = day === 3 ? 2 : day === 4 ? 7 : 20;
      for (let i = 0; i < n; i++) hand(mk, R, 120 + R() * 1300, 170 + R() * 170, (1.5 + R() * 0.7), (R() - 0.5) * 0.7, day >= 4 && R() < 0.5 ? 25 + R() * 60 : 0);
      // finger-written in the dust, one slow stroke per line
      if (day >= 5) {
        const GL = { L: [[[0, 0], [0, 1], [0.7, 1]]], E: [[[0.7, 0], [0, 0], [0, 1], [0.7, 1]], [[0, 0.5], [0.55, 0.5]]], T: [[[0, 0], [0.8, 0]], [[0.4, 0], [0.4, 1]]],
          U: [[[0, 0], [0, 0.75], [0.15, 1], [0.55, 1], [0.7, 0.75], [0.7, 0]]], S: [[[0.7, 0.1], [0.5, 0], [0.15, 0], [0, 0.2], [0.1, 0.45], [0.6, 0.55], [0.7, 0.8], [0.55, 1], [0.15, 1], [0, 0.9]]],
          I: [[[0.2, 0], [0.2, 1]]], N: [[[0, 1], [0, 0], [0.7, 1], [0.7, 0]]] };
        mk.filter = 'blur(1.2px)'; mk.lineCap = 'round'; mk.lineJoin = 'round'; mk.strokeStyle = '#000';
        let x = 430; const y = 250, hgt = 95;
        for (const ch of 'LET US IN') {
          if (ch === ' ') { x += 50; continue; }
          for (const st of GL[ch]) {
            mk.globalAlpha = 0.7 + R() * 0.3; mk.lineWidth = 10 + R() * 4; mk.beginPath();
            st.forEach(([u, v], i) => mk[i ? 'lineTo' : 'moveTo'](x + u * hgt * 0.75 + (R() - 0.5) * 5, y + v * hgt + (R() - 0.5) * 5));
            mk.stroke();
          }
          // a run where the finger lifted off
          mk.globalAlpha = 0.45; mk.lineWidth = 3; mk.beginPath(); mk.moveTo(x + hgt * 0.3, y + hgt); mk.lineTo(x + hgt * 0.3 + (R() - 0.5) * 3, y + hgt + 15 + R() * 40); mk.stroke();
          x += hgt * 0.75 + 26;
        }
        mk.globalAlpha = 1;
      }
      // skin ridges and patchy contact: what's left of the dust inside a print
      mk.filter = 'none'; mk.globalCompositeOperation = 'destination-out';
      for (let k = 0; k < 14000; k++) { mk.globalAlpha = 0.2 + R() * 0.4; mk.fillRect(R() * CW, R() * CH, 1 + R() * 2.5, 1); }
      mk.globalAlpha = 1;
      ctx.drawImage(mask, 0, 0);
      ctx.globalCompositeOperation = 'source-over'; ctx.filter = 'none'; ctx.globalAlpha = 1;
      tex.needsUpdate = true;
    };
    W.setFrost(0);
  }

  // ---- tracks in the regolith ----
  {
    const pt = canvasTex(64, 64, (ctx) => {
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillStyle = 'rgba(8,7,6,0.75)';
      ctx.beginPath(); ctx.ellipse(32, 40, 9, 11, 0, 0, 7); ctx.fill();
      for (let f = 0; f < 4; f++) { ctx.beginPath(); ctx.ellipse(18 + f * 9, 16 - (f === 1 || f === 2 ? 5 : 0), 2.6, 10, (f - 1.5) * 0.15, 0, 7); ctx.fill(); }
      ctx.fillStyle = 'rgba(200,196,186,0.25)'; ctx.beginPath(); ctx.ellipse(32, 54, 12, 3, 0, 0, 7); ctx.fill(); // kicked-up rim
    }, null);
    const mat = new THREE.MeshLambertMaterial({ map: pt, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
    const quad = new THREE.PlaneGeometry(0.42, 0.42).rotateX(-Math.PI / 2);
    const trail = (pts, seed = 1) => {
      const curve = new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
      const len = curve.getLength(), list = [];
      const p = V(0, 0, 0), tg = V(0, 0, 0);
      let k = 0;
      for (let s = 0; s < len; s += 0.55) {
        curve.getPointAt(s / len, p); curve.getTangentAt(s / len, tg);
        const side = (k++ % 2 ? 1 : -1) * 0.32, a = Math.atan2(tg.x, tg.z);
        const x = p.x + Math.cos(a) * side, z = p.z - Math.sin(a) * side;
        const m = new THREE.Matrix4().compose(V(x, terrainHeight(x, z) + 0.03, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, a + Math.PI + (Math.sin(s * seed) * 0.2), 0)), V(1, 1, 1));
        list.push({ geo: quad, matrix: m });
      }
      return list;
    };
    const mk = (paths) => {
      const all = paths.flatMap((p, i) => trail(p, i + 1));
      const mesh = new THREE.Mesh(mergeGeos(all), mat); mesh.receiveShadow = true; mesh.visible = false; scene.add(mesh); return mesh;
    };
    // day 2: from the east, straight to the window, then along the wall to the airlock
    W.tracks1 = mk([[[64, 6], [40, 3], [22, 1], [10, 0.5], [8.2, -2], [6, -5.2], [-2, -5.6], [-8, -3], [-10.6, -0.6]]]);
    // day 4+: circling the hab, again and again, and under the bunk window
    W.tracks2 = mk([
      [[9, 6], [0, 6.4], [-8, 5], [-12, 0], [-8, -5.4], [0, -6.2], [9, -5.6], [11, 0], [9, 5.5]],
      [[10.5, 7.5], [-1, 7.8], [-10, 6.5], [-14, 0], [-10, -7], [1, -7.6], [11, -7], [13, 0]],
      [[-6, -5], [-5.4, -4.6], [-4.6, -4.7], [-3.6, -5.2], [-3, -6.6], [-6, -12], [-16, -16]],
    ]);
  }

  // ---- photos above the bunk: one real one, and room for more ----
  {
    W.bunkPhotos = [];
    const spots = [[-5.4, 1.4, 0], [-6.25, 1.62, 0.12], [-5.9, 1.2, -0.08], [-4.95, 1.75, 0.06], [-4.4, 1.22, -0.1], [-6.4, 1.15, 0.05], [-5.05, 1.12, 0.1]];
    spots.forEach(([x, y, r], i) => {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.22), lam(0xffffff));
      p.position.set(x, y, -HZ + T + 0.013 + i * 0.001); p.rotation.z = r; p.visible = i === 0; hab.add(p);
      W.bunkPhotos.push(p);
    });
  }

  HB.flush(hab);

  // ---------------------------------------------------- floodlights ----
  const glowTex = canvasTex(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.12, 'rgba(230,238,255,0.55)'); g.addColorStop(0.4, 'rgba(210,225,255,0.12)'); g.addColorStop(1, 'rgba(200,215,255,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, 64, 64);
  }, null);
  W.glowTex = glowTex;
  const flood = (x, z, h, tx, tz, intensity = 17) => {
    const y = terrainHeight(x, z);
    cyl(SB, 0.07, h, metal, x, y + h / 2, z, 0, 0, 0, 6);
    box(SB, 0.6, 0.06, 0.06, metal, x, y + h, z);
    const dir = V(tx - x, 0, tz - z).normalize();
    const lampPos = V(x + dir.x * 0.25, y + h + 0.12, z + dir.z * 0.25);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.3, 0.2), darkMetal);
    head.position.copy(lampPos); head.lookAt(tx, terrainHeight(tx, tz), tz); scene.add(head);
    const lens = new THREE.Mesh(new THREE.PlaneGeometry(0.38, 0.22), new THREE.MeshBasicMaterial({ color: 0xf0f4ff, fog: false }));
    lens.position.set(0, 0, 0.105); head.add(lens);
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xdfe8ff, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true, opacity: 0.8 }));
    halo.scale.set(1.1, 1.1, 1); halo.position.copy(lampPos).addScaledVector(V(tx - x, -2, tz - z).normalize(), 0.3); scene.add(halo);
    const light = new THREE.SpotLight(0xe6ecff, intensity, 48, 0.72, 0.65, 1.2);
    light.position.copy(lampPos); light.target.position.set(tx, terrainHeight(tx, tz), tz);
    scene.add(light, light.target);
    W.circles.push({ x, z, r: 0.25 });
    W.floods.push({ light, lens, halo, base: intensity });
  };

  // ------------------------------------------------------- exterior kit ----
  // solar array
  const panelTex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.fillStyle = '#0b1530'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const g = ctx.createLinearGradient(x * 16, y * 16, x * 16 + 16, y * 16 + 16);
      g.addColorStop(0, '#16285a'); g.addColorStop(1, '#0a1430');
      ctx.fillStyle = g; ctx.fillRect(x * 16 + 1, y * 16 + 1, 14, 14);
      ctx.fillStyle = 'rgba(150,170,220,0.4)'; ctx.fillRect(x * 16 + 1, y * 16 + 7, 14, 1);
    }
    ctx.strokeStyle = '#8a96b0'; ctx.lineWidth = 2; ctx.strokeRect(1, 1, w - 2, h - 2);
  });
  const crackTex = canvasTex(128, 128, (ctx, w, h) => {
    ctx.drawImage(panelTex.image, 0, 0);
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(14, 0, 100, 128);
    ctx.strokeStyle = '#dfe8ff'; ctx.lineWidth = 3;
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.moveTo(20 + i * 22, 6); ctx.lineTo(28 + i * 22, 60); ctx.lineTo(34 + i * 22, 122); ctx.stroke(); }
    ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(220,230,255,0.6)';
    for (let k = 0; k < 30; k++) { const x = 20 + Math.random() * 90, y = Math.random() * 128; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (Math.random() - 0.5) * 30, y + (Math.random() - 0.5) * 30); ctx.stroke(); }
  });
  const panelMat = phong(0xffffff, { map: panelTex, shininess: 90, specular: 0x8899bb }), crackMat = phong(0xffffff, { map: crackTex, shininess: 90, specular: 0x8899bb });
  W.solarPanels = [];
  const SOLAR = { x: -24, z: -14 };
  W.SOLAR = SOLAR;
  for (let i = 0; i < 3; i++) {
    const z = SOLAR.z - 4.5 + i * 4.5;
    cyl(SB, 0.1, 1.5, metal, SOLAR.x, 0.75, z);
    box(SB, 0.5, 0.3, 0.4, darkMetal, SOLAR.x, 1.55, z);                    // tracking motor
    for (const s of [-1, 1]) tube(SB, [V(SOLAR.x + s * 0.6, 0, z + 0.5), V(SOLAR.x, 1.2, z)], 0.03, metal, 4);
    const pg = new THREE.Group(); pg.position.set(SOLAR.x, 1.7, z); scene.add(pg);
    const tilt = new THREE.Group(); tilt.rotation.z = -0.5; pg.add(tilt);
    const p = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.04, 3.6), panelMat);
    p.castShadow = true; p.receiveShadow = true; tilt.add(p);
    const fB = new Batch();
    box(fB, 2.7, 0.07, 0.06, metal, 0, -0.01, 1.82); box(fB, 2.7, 0.07, 0.06, metal, 0, -0.01, -1.82);
    box(fB, 0.06, 0.07, 3.7, metal, 1.33, -0.01, 0); box(fB, 0.06, 0.07, 3.7, metal, -1.33, -0.01, 0);
    box(fB, 0.08, 0.08, 3.5, darkMetal, 0, -0.08, 0); box(fB, 2.4, 0.06, 0.06, darkMetal, 0, -0.08, 0);
    fB.flush(tilt);
    W.solarPanels.push({ group: pg, mesh: p });
    W.circles.push({ x: SOLAR.x, z, r: 1.3 });
  }
  box(SB, 1.2, 0.8, 0.8, lam(0x9a9c98), SOLAR.x + 2.5, 0.4, SOLAR.z - 7); // battery box
  box(SB, 1.0, 0.05, 0.6, darkMetal, SOLAR.x + 2.5, 0.82, SOLAR.z - 7);
  W.circles.push({ x: SOLAR.x + 2.5, z: SOLAR.z - 7, r: 0.7 });
  W.panelMat = panelMat; W.crackMat = crackMat;
  const cableMat = lam(0x1a1a1a);
  const groundCable = (pts) => tube(SB, pts.map(([x, z]) => V(x, terrainHeight(x, z) + 0.04, z)), 0.045, cableMat, 5);
  groundCable([[-24, -14], [-20, -12], [-16, -10], [-11, -6], [-7, -4.6]]);

  // comms dish: parabolic reflector, ribbed back, feed horn on struts
  const DISH = { x: -16, z: 15 };
  W.DISH = DISH;
  cyl(SB, 0.18, 3.6, metal, DISH.x, 1.8, DISH.z);
  cyl(SB, 0.5, 0.25, darkMetal, DISH.x, 0.12, DISH.z);
  box(SB, 0.5, 0.5, 0.5, darkMetal, DISH.x, 3.7, DISH.z);
  for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; tube(SB, [V(DISH.x + Math.cos(a) * 1.2, 0, DISH.z + Math.sin(a) * 1.2), V(DISH.x, 2.2, DISH.z)], 0.035, metal, 4); }
  W.circles.push({ x: DISH.x, z: DISH.z, r: 0.7 });
  {
    const dg = new THREE.Group(); dg.position.set(DISH.x, 4.0, DISH.z); scene.add(dg);
    const holder = new THREE.Group();
    const pts = [];
    for (let i = 0; i <= 12; i++) { const r = i / 12 * 1.9; pts.push(new THREE.Vector2(r, r * r * 0.16)); }
    const dishMat = phong(0xe8e6e0, { side: THREE.DoubleSide, shininess: 40 });
    const B = new Batch();
    B.add(new THREE.LatheGeometry(pts, 28), dishMat, 0, 0.3, 0);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; B.add(organTube([V(Math.cos(a) * 0.2, 0.25, Math.sin(a) * 0.2), V(Math.cos(a) * 1.85, 0.82, Math.sin(a) * 1.85)], 0.03, { radial: 4, segs: 4 }), metal); }
    for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2 + 0.5; B.add(organTube([V(Math.cos(a) * 1.6, 0.75, Math.sin(a) * 1.6), V(0, 1.55, 0)], 0.02, { radial: 4, segs: 4 }), metal); }
    B.add(new THREE.CylinderGeometry(0.1, 0.06, 0.35, 10), darkMetal, 0, 1.6, 0);
    B.add(new THREE.CylinderGeometry(0.3, 0.3, 0.25, 12), darkMetal, 0, 0.18, 0);
    B.flush(holder);
    holder.rotation.set(0.9, 0, 0.5);
    dg.add(holder);
    W.dish = holder;
    W.dishRest = holder.rotation.clone();
  }
  groundCable([[DISH.x, DISH.z], [-12, 9], [-8, 4]]);

  // generator: a compact fission power unit with an umbrella radiator
  const GEN = { x: 6, z: -14 };
  W.GEN = GEN;
  {
    const g = new THREE.Group(); g.position.set(GEN.x, 0, GEN.z); scene.add(g);
    const B = new Batch();
    box(B, 2.2, 0.3, 1.8, darkMetal, 0, 0.15, 0);
    B.add(new THREE.CylinderGeometry(0.5, 0.55, 1.4, 16), foil, 0, 1.0, -0.2);
    B.add(new THREE.CylinderGeometry(0.12, 0.12, 2.2, 8), metal, 0, 2.6, -0.2);
    for (let k = 0; k < 10; k++) {
      const a = k / 10 * Math.PI * 2;
      B.add(new THREE.BoxGeometry(0.02, 1.4, 0.55), lam(0x2a2c2e), Math.cos(a) * 0.45, 2.55, -0.2 + Math.sin(a) * 0.45, 0, -a, 0.25 * 0);
      B.add(new THREE.BoxGeometry(0.5, 0.02, 0.02), metal, Math.cos(a) * 0.4, 3.27, -0.2 + Math.sin(a) * 0.4, 0, -a, 0);
    }
    B.add(new THREE.ConeGeometry(0.75, 0.35, 10, 1, true), lam(0x3a3c3e, { side: THREE.DoubleSide }), 0, 3.45, -0.2);
    // control box at the front
    const ctlTex = canvasTex(128, 96, (ctx, w, h) => {
      noiseFill(ctx, w, h, [150, 152, 148], 14, 0.08);
      ctx.strokeStyle = '#444'; ctx.lineWidth = 2; ctx.strokeRect(3, 3, w - 6, h - 6);
      ctx.fillStyle = '#d8b21c'; ctx.beginPath(); ctx.arc(30, 34, 20, 0, 7); ctx.fill();
      ctx.fillStyle = '#1a1a1a'; ctx.beginPath(); ctx.arc(30, 34, 4, 0, 7); ctx.fill();
      for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(30, 34); ctx.arc(30, 34, 17, k * 2.09 - 0.5, k * 2.09 + 0.5); ctx.fill(); }
      label(ctx, 'KRUSTY-2', 58, 30, 12, '#222'); label(ctx, 'DANGER', 58, 48, 11, '#fff', '#a02020');
      label(ctx, 'FISSION POWER', 10, 80, 11, '#222');
    });
    B.add(new THREE.BoxGeometry(1.6, 1.0, 0.5), lam(0xffffff, { map: ctlTex }), 0, 0.8, 0.55);
    box(B, 1.7, 0.08, 0.6, darkMetal, 0, 1.32, 0.55);
    for (const s of [-1, 1]) { box(B, 0.1, 1.5, 0.1, yellow, s * 1.05, 0.75, 0.85); }
    B.flush(g);
    const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.16, 0.08), new THREE.MeshBasicMaterial({ color: 0x00ff55 }));
    lamp.position.set(0.55, 1.12, 0.82); g.add(lamp);
    W.genLamp = lamp;
    const torn = new THREE.Group();
    const hole = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.6), new THREE.MeshBasicMaterial({ color: 0x050505 })); torn.add(hole);
    for (let k = 0; k < 7; k++) { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.04, 0.3), metal); sh.position.set(-0.45 + k * 0.15, (k % 2 ? 0.3 : -0.3), 0.12); sh.rotation.set(k % 2 ? -0.9 : 0.9, 0, (k - 3) * 0.2); torn.add(sh); }
    torn.position.set(-0.2, 0.75, 0.81); torn.visible = false; g.add(torn);
    W.genTorn = torn;
    collider(GEN.x, GEN.z, 2.4, 2.1);
    groundCable([[GEN.x, GEN.z + 1], [4, -8], [3, -4.6]]);
  }

  // rover: six-wheeled open-frame utility vehicle
  {
    const r = new THREE.Group(); r.position.set(-15, 0, 5); r.rotation.y = 0.6; scene.add(r);
    const tyreTex = canvasTex(128, 16, (ctx, w, h) => {
      ctx.fillStyle = '#3a3a3a'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1a1a1a'; for (let x = 0; x < w; x += 8) { ctx.fillRect(x, 0, 4, h / 2 - 1); ctx.fillRect(x + 4, h / 2 + 1, 4, h / 2 - 1); }
    });
    const tyre = lam(0xffffff, { map: tyreTex });
    const B = new Batch();
    box(B, 3.4, 0.18, 1.6, metal, 0, 0.75, 0);
    box(B, 3.2, 0.06, 1.5, darkMetal, 0, 0.86, 0);
    for (const x of [-1.25, 0, 1.25]) for (const z of [-1.0, 1.0]) {
      const wg = new THREE.CylinderGeometry(0.42, 0.42, 0.3, 18); wg.rotateX(Math.PI / 2);
      B.add(wg, tyre, x, 0.42, z);
      const hub = new THREE.CylinderGeometry(0.18, 0.18, 0.32, 8); hub.rotateX(Math.PI / 2);
      B.add(hub, darkMetal, x, 0.42, z);
      const fender = new THREE.CylinderGeometry(0.5, 0.5, 0.34, 12, 1, true, -Math.PI / 2, Math.PI); fender.rotateX(-Math.PI / 2);
      B.add(fender, lam(0xc9c5bc, { side: THREE.DoubleSide }), x, 0.45, z);
    }
    for (const z of [-0.35, 0.35]) { // seats
      box(B, 0.5, 0.08, 0.5, lam(0x3a4a5a), -0.5, 1.05, z);
      box(B, 0.08, 0.55, 0.5, lam(0x3a4a5a), -0.78, 1.3, z, 0, 0, 0.15);
    }
    box(B, 0.3, 0.5, 1.2, darkMetal, 0.35, 1.15, 0, 0, 0, -0.2); // console
    box(B, 1.2, 0.5, 1.3, lam(0xbdb9b0), 1.2, 1.15, 0);            // cargo bed
    for (const z of [-0.65, 0.65]) tube(B, [V(-1.0, 0.86, z), V(-1.0, 1.9, z), V(0.6, 1.9, z), V(0.6, 0.86, z)], 0.035, metal, 5); // roll cage
    cyl(B, 0.025, 1.4, metal, 1.6, 1.9, 0.5, 0, 0, 0, 6);
    B.add(new THREE.SphereGeometry(0.3, 10, 6, 0, Math.PI * 2, 0, 1.0), white, 1.6, 2.6, 0.5, 2.4, 0, 0.4);
    box(B, 0.2, 0.15, 0.2, black, 0.6, 2.0, -0.6);
    B.flush(r);
    collider(-15, 5, 3.4, 3.0);
  }

  // flag, stiffened by its crossbar
  {
    const tex = canvasTex(96, 64, (ctx) => {
      for (let i = 0; i < 7; i++) { ctx.fillStyle = i % 2 ? '#e0dcd0' : '#a01c24'; ctx.fillRect(0, i * 64 / 7, 96, 64 / 7 + 1); }
      ctx.fillStyle = '#1f2d60'; ctx.fillRect(0, 0, 40, 32);
      ctx.fillStyle = '#ddd'; for (let y = 4; y < 30; y += 6) for (let x = 4; x < 38; x += 7) ctx.fillRect(x, y, 1.5, 1.5);
    });
    cyl(SB, 0.025, 2.4, metal, -4, 1.2, 7.5, 0, 0, 0, 6);
    const g = new THREE.PlaneGeometry(1.2, 0.8, 12, 4);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 6) * 0.05 * (p.getX(i) + 0.6));
    g.computeVertexNormals();
    SB.add(g, lam(0xffffff, { map: tex, side: THREE.DoubleSide }), -3.4, 2.0, 7.5);
    cyl(SB, 0.012, 1.2, metal, -3.4, 2.4, 7.5, 0, 0, Math.PI / 2, 6);
    W.circles.push({ x: -4, z: 7.5, r: 0.2 });
  }

  // storage containers
  {
    const cTex = canvasTex(256, 128, (ctx, w, h) => {
      noiseFill(ctx, w, h, [176, 172, 160], 20, 0.06);
      ctx.strokeStyle = 'rgba(60,60,55,0.6)'; ctx.lineWidth = 3; for (let x = 0; x < w; x += 16) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      label(ctx, 'LOGISTICS 04', 20, 50, 18, '#222', '#d8d4c8');
      hazard(ctx, 0, h - 14, w, 10);
    });
    const cm = lam(0xffffff, { map: cTex });
    SB.add(new THREE.BoxGeometry(2.6, 1.3, 1.3), cm, -5, terrainHeight(-5, -12) + 0.65, -12, 0, 0.3, 0);
    SB.add(new THREE.BoxGeometry(1.4, 1.0, 1.0), cm, -6.6, terrainHeight(-6.6, -13.8) + 0.5, -13.8, 0, -0.2, 0);
    W.circles.push({ x: -5, z: -12, r: 1.4 }, { x: -6.6, z: -13.8, r: 0.8 });
  }

  // landing pad: sintered regolith disc, scorched, with a low blast berm
  const PAD = { x: -55, z: 0 };
  W.PAD = PAD;
  {
    const tex = canvasTex(512, 512, (ctx, w) => {
      const img = ctx.createImageData(w, w);
      for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
        const d = Math.hypot(x - 256, y - 256) / 256;
        let v = 105 + fbm(x * 0.03, y * 0.03, 4) * 30 + Math.sin(d * 60) * 4;
        v *= 1 - Math.max(0, 0.5 - d) * 0.6 * (0.6 + fbm(x * 0.02 + 9, y * 0.02, 3)); // scorch
        const i = (y * w + x) * 4;
        img.data.set([v, v * 0.98, v * 0.95, 255], i);
      }
      ctx.putImageData(img, 0, 0);
      ctx.strokeStyle = '#c8b43c'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(256, 256, 200, 0, 7); ctx.stroke();
      ctx.setLineDash([30, 20]); ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(256, 256, 236, 0, 7); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(220,220,214,0.9)'; ctx.font = 'bold 220px Arial'; ctx.fillText('1', 196, 334);
      for (let k = 0; k < 4; k++) { ctx.save(); ctx.translate(256, 256); ctx.rotate(k * Math.PI / 2); ctx.fillRect(-8, -190, 16, 50); ctx.restore(); }
    });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(9, 9.3, 0.2, 48), [lam(0x555555), lam(0xffffff, { map: tex }), lam(0x555555)]);
    pad.position.set(PAD.x, 0.1, PAD.z); pad.receiveShadow = true; scene.add(pad);
    // berm: low regolith wall around the pad, open toward the base
    const bermGeo = displace(new THREE.BoxGeometry(1, 1, 1, 3, 2, 3), 0.12, 2, 3);
    for (let k = 0; k < 26; k++) {
      const a = k / 26 * Math.PI * 2;
      if (Math.cos(a) > 0.82) continue; // gap facing the base
      const x = PAD.x + Math.cos(a) * 13, z = PAD.z + Math.sin(a) * 13;
      SB.add(bermGeo, sandMat, x, terrainHeight(x, z) + 0.35, z, 0, -a, 0, 1.2, 0.9, 3.4);
      for (const o of [-1, 1]) W.circles.push({ x: x - Math.sin(a) * o, z: z + Math.cos(a) * o, r: 0.9 });
    }
    W.padLights = [];
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2;
      const x = PAD.x + Math.cos(a) * 9.4, z = PAD.z + Math.sin(a) * 9.4;
      cyl(SB, 0.12, 0.2, darkMetal, x, 0.1, z, 0, 0, 0, 6);
      const m = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), new THREE.MeshBasicMaterial({ color: 0x331100, fog: false }));
      m.position.set(x, 0.26, z);
      scene.add(m); W.padLights.push(m);
    }
    // beacon pylon: lattice tower with lamp housing
    const BEACON = { x: -45, z: 2.5 };
    W.BEACON = BEACON;
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * Math.PI * 2;
      tube(SB, [V(BEACON.x + Math.cos(a) * 0.45, 0, BEACON.z + Math.sin(a) * 0.45), V(BEACON.x + Math.cos(a) * 0.12, 2.35, BEACON.z + Math.sin(a) * 0.12)], 0.035, metal, 4);
    }
    for (let y = 0.4; y < 2.3; y += 0.5) { const r = 0.45 - y * 0.14; SB.add(new THREE.TorusGeometry(r, 0.015, 3, 3), metal, BEACON.x, y, BEACON.z, Math.PI / 2, 0, 0); }
    const bpTex = canvasTex(64, 64, (ctx, w, h) => { noiseFill(ctx, w, h, [140, 50, 36], 14, 0.1); label(ctx, 'BEACON', 6, 26, 11, '#fff'); label(ctx, 'PULL', 14, 48, 12, '#ff0'); });
    SB.add(new THREE.BoxGeometry(0.5, 0.6, 0.35), lam(0xffffff, { map: bpTex }), BEACON.x + 0.4, 1.1, BEACON.z, 0, -Math.PI / 2, 0);
    cyl(SB, 0.3, 0.12, darkMetal, BEACON.x, 2.4, BEACON.z);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.25, 10, 8), new THREE.MeshBasicMaterial({ color: 0x330000, fog: false }));
    lamp.position.set(BEACON.x, 2.65, BEACON.z); scene.add(lamp);
    W.beaconLamp = lamp;
    const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.5, 8, 1, true), new THREE.MeshLambertMaterial({ color: 0x444444, wireframe: true }));
    cage.position.copy(lamp.position); scene.add(cage);
    const bl = new THREE.PointLight(0xff3010, 0, 60, 1.2); bl.position.set(BEACON.x, 3, BEACON.z); scene.add(bl);
    W.beaconLight = bl;
    W.circles.push({ x: BEACON.x, z: BEACON.z, r: 0.55 });
    // marker posts with reflectors along the road to the pad
    const refl = new THREE.MeshBasicMaterial({ color: 0x6a3a10, fog: false });
    W.markerMat = refl;
    for (let x = -14; x > -44; x -= 5) {
      for (const z of [2.4, -2.4]) {
        cyl(SB, 0.04, 0.9, orange, x, terrainHeight(x, z) + 0.45, z, 0, 0, 0, 6);
        SB.add(UBOX, refl, x, terrainHeight(x, z) + 0.82, z, 0, 0, 0, 0.1, 0.12, 0.1);
      }
    }
  }

  // old cargo lander: a spent descent stage left beside the pad
  {
    const x0 = -63, z0 = 26, y0 = terrainHeight(x0, z0);
    const B = new Batch();
    B.add(new THREE.CylinderGeometry(3.2, 3.4, 2.8, 8), foil, x0, y0 + 3.2, z0, 0.05, 0.3, 0.04);
    box(B, 4.4, 0.3, 4.4, darkMetal, x0, y0 + 4.7, z0, 0.05, 0.3, 0.04);
    for (let k = 0; k < 4; k++) {
      const a = k / 4 * Math.PI * 2 + 0.3;
      const top = V(x0 + Math.cos(a) * 3, y0 + 2.4, z0 + Math.sin(a) * 3), foot = V(x0 + Math.cos(a) * 5.4, y0 + 0.1, z0 + Math.sin(a) * 5.4);
      B.add(organTube([top, foot], 0.15, { radial: 6, segs: 2 }), darkMetal);
      B.add(new THREE.CylinderGeometry(0.7, 0.8, 0.15, 10), metal, foot.x, foot.y, foot.z);
    }
    B.add(new THREE.CylinderGeometry(0.6, 1.1, 1.2, 12, 1, true), darkMetal, x0, y0 + 1.4, z0);
    B.flush(scene);
    W.circles.push({ x: x0, z: z0, r: 3.6 });
  }

  // security cameras: pole, hooded housing, IR emitter ring
  W.secCams = [];
  const camHousing = (B, x, y, z, look) => {
    const o = new THREE.Object3D(); o.position.set(x, y, z); o.lookAt(look); o.updateMatrix();
    const add = (geo, mat, px, py, pz, rx = 0) => {
      const m = new THREE.Matrix4().compose(V(px, py, pz), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), V(1, 1, 1));
      B.addM(geo, mat, o.matrix.clone().multiply(m));
    };
    add(new THREE.BoxGeometry(0.22, 0.2, 0.45), white, 0, 0, 0);
    add(new THREE.BoxGeometry(0.3, 0.03, 0.55), white, 0, 0.12, 0.05);
    add(new THREE.CylinderGeometry(0.07, 0.07, 0.06, 12), black, 0, 0, 0.24, Math.PI / 2);
    add(new THREE.TorusGeometry(0.09, 0.015, 4, 12), lam(0x3a0606, { emissive: 0x400000 }), 0, 0, 0.26);
  };
  const mkCam = (name, x, y, z, look, pole = true, fov = 62) => {
    if (pole) {
      cyl(SB, 0.07, y, metal, x, y / 2, z, 0, 0, 0, 6);
      cyl(SB, 0.25, 0.1, darkMetal, x, 0.05, z, 0, 0, 0, 6);
      box(SB, 0.3, 0.4, 0.15, white, x, 1.0, z);
      camHousing(SB, x, y + 0.1, z, look);
      W.circles.push({ x, z, r: 0.3 });
    }
    const cam = new THREE.PerspectiveCamera(fov, 4 / 3, 0.1, 9000);
    cam.position.set(x, y + 0.1, z); cam.lookAt(look); cam.layers.enable(1);
    if (pole) cam.position.addScaledVector(new THREE.Vector3().subVectors(look, cam.position).normalize(), 0.35);
    W.secCams.push({ name, cam });
  };
  mkCam('CAM 01 — SOLAR ARRAY', -18, 3.2, -6, V(-25, 0.5, -15));
  mkCam('CAM 02 — HAB EAST', 14, 3.2, 9, V(2, 1, -1));
  mkCam('CAM 03 — HAB INTERIOR', -6.4, 2.75, -3.4, V(4, 0.9, 2.6), false, 48);
  mkCam('CAM 04 — PAD ROAD', -10, 3.2, -6, V(-50, 0.5, 3));
  // ---- CAM 05: watches the outer hatch from the yard ----
  {
    const x = -14.2, z = 3.4, y = 2.7, look = V(-9.6, 1.1, 0);
    cyl(SB, 0.07, y, metal, x, y / 2, z, 0, 0, 0, 6);
    cyl(SB, 0.25, 0.1, darkMetal, x, 0.05, z, 0, 0, 0, 6);
    W.circles.push({ x, z, r: 0.3 });
    const cam = new THREE.PerspectiveCamera(58, 4 / 3, 0.1, 9000);
    cam.position.set(x, y + 0.1, z); cam.lookAt(look); cam.layers.enable(1);
    W.secCams.push({ name: 'CAM 05 — AIRLOCK', cam });
  }


  // survey points: tripod + camera body + lens
  W.survey = {};
  const mkSurvey = (id, x, z, look) => {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    const B = new Batch();
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      B.add(organTube([V(Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5), V(Math.cos(a) * 0.05, 1.4, Math.sin(a) * 0.05)], 0.018, { radial: 5, segs: 2 }), metal);
    }
    B.flush(g);
    const head = new THREE.Group(); head.position.y = 1.45; g.add(head);
    head.lookAt(look);
    const hb = new Batch();
    box(hb, 0.22, 0.16, 0.18, darkMetal, 0, 0, 0);
    hb.add(new THREE.CylinderGeometry(0.06, 0.07, 0.18, 12), black, 0, 0, 0.17, Math.PI / 2, 0, 0);
    box(hb, 0.08, 0.06, 0.06, black, 0.05, 0.1, -0.02);
    hb.flush(head);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: 0x00ff88, fog: false }));
    lamp.position.y = 1.62; g.add(lamp);
    const cam = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 9000);
    cam.position.set(x, y + 1.5, z);
    cam.position.addScaledVector(new THREE.Vector3().subVectors(look, cam.position).normalize(), 0.45);
    cam.lookAt(look); cam.layers.enable(1);
    W.survey[id] = { x, z, y, cam, lamp, look };
    W.circles.push({ x, z, r: 0.35 });
  };
  mkSurvey('A', 8, 76, V(9, -20, 145));
  mkSurvey('B', 17, -3, V(300, 20, 40));

  // sample sites
  W.sites = {};
  const siteDefs = { A: [-22, -36], B: [26, 30], C: [44, -14], D: [-86, 68] }; // D is far out: the long walk, and the run back
  const flagGeo = (() => { const g = new THREE.PlaneGeometry(0.45, 0.3, 6, 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 12) * 0.02); g.computeVertexNormals(); return g; })();
  const siteRock = displace(new THREE.DodecahedronGeometry(0.55, 1), 1, 1, 5, (x, y, z) => fbm3(x * 2.5, y * 2.5, z * 2.5, 3) * 0.16 + noise3(x * 8, y * 8, z * 8) * 0.03);
  for (const [id, [x, z]] of Object.entries(siteDefs)) {
    const y = terrainHeight(x, z);
    const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.8, 5), metal); pole.position.y = 0.9; g.add(pole);
    const flag = new THREE.Mesh(flagGeo, new THREE.MeshLambertMaterial({ color: 0xff6a00, side: THREE.DoubleSide, emissive: 0x220a00 }));
    flag.position.set(0.23, 1.62, 0); g.add(flag);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff8800, fog: false }));
    lamp.position.y = 1.85; g.add(lamp);
    W.blinkers.push({ mesh: lamp, rate: 2, on: 0xffaa00, off: 0x221100 });
    const rockMat = phong(0x6e6a66, { shininess: 20, bumpMap: regolithBump, bumpScale: 2 });
    const rock = new THREE.Mesh(siteRock, rockMat);
    rock.position.set(0.7, 0.25, 0.4); rock.scale.set(1, 0.6, 0.8); rock.castShadow = true; g.add(rock);
    // a ring of survey pins around it
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2; const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.35, 4), orange); pin.position.set(0.7 + Math.cos(a) * 0.9, 0.17, 0.4 + Math.sin(a) * 0.9); g.add(pin); }
    g.visible = false;
    W.sites[id] = { x, z, y, group: g, rock, rockMat };
  }

  // floodlights around the base (powered by the generator)
  flood(-11.5, -4.4, 5, -20, 2);       // airlock yard and the pad road
  flood(-16.6, -7.6, 4.5, -24, -14);   // solar array (beside CAM 01)
  flood(9.5, -10.5, 4.5, 6, -14);      // generator
  flood(-12, 11.5, 4.5, -16, 15);      // comms dish

  SB.flush(scene, { cast: false, receive: true });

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
  W.solarSparks = W.makeSparks(new THREE.Vector3(SOLAR.x, 1.8, SOLAR.z));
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
