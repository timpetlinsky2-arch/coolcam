// Modelling helpers shared by the world and the creatures: procedural
// textures, organic tube sweeps, noise displacement and static batching.
import * as THREE from 'three';

// ---------------------------------------------------------------- noise ----
function h3(x, y, z) { const s = Math.sin(x * 127.1 + y * 269.5 + z * 311.7) * 43758.5453; return s - Math.floor(s); }
export function noise3(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const L = (a, b, t) => a + (b - a) * t;
  return L(
    L(L(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), L(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    L(L(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), L(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v), w) * 2 - 1;
}
export function fbm3(x, y, z, oct = 3) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < oct; i++) { s += a * noise3(x * f, y * f, z * f); f *= 2.07; a *= 0.5; }
  return s;
}

// deterministic random for modelling, independent of the world's seed
let mseed = 9001;
export function mrnd() { mseed = (mseed * 16807) % 2147483647; return (mseed - 1) / 2147483646; }

// ------------------------------------------------------------- textures ----
export function canvasTex(w, h, draw, repeat, color = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat, repeat);
  t.anisotropy = 2;
  return t;
}

// ---------------------------------------------------------- geometry ----
// Displace every vertex along its normal by a noise field.
export function displace(geo, amp, freq, seed = 0, fn) {
  geo = geo.index ? geo.toNonIndexed() : geo;
  geo.computeVertexNormals();
  // weld by position so seams don't split open
  const p = geo.attributes.position, n = geo.attributes.normal;
  const acc = new Map();
  const key = (i) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    let a = acc.get(k);
    if (!a) { a = [0, 0, 0]; acc.set(k, a); }
    a[0] += n.getX(i); a[1] += n.getY(i); a[2] += n.getZ(i);
  }
  const disp = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    let d = disp.get(k);
    if (!d) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const a = acc.get(k); const l = Math.hypot(a[0], a[1], a[2]) || 1;
      const off = (fn ? fn(x, y, z) : fbm3(x * freq + seed, y * freq, z * freq, 3)) * amp;
      d = [x + a[0] / l * off, y + a[1] / l * off, z + a[2] / l * off];
      disp.set(k, d);
    }
    p.setXYZ(i, d[0], d[1], d[2]);
  }
  geo.computeVertexNormals();
  return geo;
}

// Tube along a curve with a variable radius r(u) and optional surface noise.
// u runs 0..1 along the length. Ends are capped by collapsing radius.
export function organTube(points, radius, { radial = 8, segs = 16, noise = 0, freq = 6, seed = 0, flat = 1, closed = false } = {}) {
  const curve = points.getPointAt ? points : new THREE.CatmullRomCurve3(points, closed, 'centripetal');
  const g = new THREE.TubeGeometry(curve, segs, 1, radial, closed);
  const p = g.attributes.position;
  const frames = curve.computeFrenetFrames(segs, closed);
  const c = new THREE.Vector3(), off = new THREE.Vector3();
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    curve.getPointAt(u, c);
    let r = typeof radius === 'function' ? radius(u) : radius;
    for (let j = 0; j <= radial; j++) {
      const idx = i * (radial + 1) + j;
      off.set(p.getX(idx) - c.x, p.getY(idx) - c.y, p.getZ(idx) - c.z);
      // squash along the binormal for flatter cross sections
      if (flat !== 1) {
        const b = frames.binormals[i];
        const along = off.dot(b);
        off.addScaledVector(b, along * (flat - 1));
      }
      let rr = r;
      if (noise) rr *= 1 + noise3(u * freq + seed, j / radial * 4 + seed, seed * 0.37) * noise;
      p.setXYZ(idx, c.x + off.x * rr, c.y + off.y * rr, c.z + off.z * rr);
    }
  }
  g.computeVertexNormals();
  return g;
}

// Unit-length limb segment built along +Y (0..len), with joint knobs.
export function boneSeg(len, r0, r1, { knob = 1.25, radial = 7, segs = 10, noise = 0.08, seed = 0, bulge = 0.15, bulgeAt = 0.3 } = {}) {
  const pts = [];
  for (let i = 0; i <= 4; i++) pts.push(new THREE.Vector3(Math.sin(i * 1.7 + seed) * len * 0.012, len * i / 4, Math.cos(i * 2.3 + seed) * len * 0.012));
  return organTube(pts, (u) => {
    const base = r0 + (r1 - r0) * u;
    const k = Math.exp(-((((u - 0.0) / 0.08)) ** 2)) * (knob - 1) + Math.exp(-((((u - 1) / 0.07)) ** 2)) * (knob - 1) * 0.8;
    const m = Math.exp(-((((u - bulgeAt) / 0.2)) ** 2)) * bulge;
    const cap = Math.sqrt(Math.min(1, Math.min(u, 1 - u) / 0.035)); // rounded ends
    return Math.max(0.0005, base * (1 + k + m) * (0.15 + 0.85 * cap));
  }, { radial, segs, noise, freq: 5, seed });
}

// Merge geometries (each with its own matrix) into one non-indexed geometry.
export function mergeGeos(list) {
  let count = 0;
  const prepared = list.map(({ geo, matrix }) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (matrix) g.applyMatrix4(matrix);
    if (!g.attributes.normal) g.computeVertexNormals();
    count += g.attributes.position.count;
    return g;
  });
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  let o = 0;
  for (const g of prepared) {
    pos.set(g.attributes.position.array, o * 3);
    nor.set(g.attributes.normal.array, o * 3);
    if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
    o += g.attributes.position.count;
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.computeBoundingSphere();
  return out;
}

// Collects static decoration by material and merges it into a few meshes.
export class Batch {
  constructor() { this.groups = new Map(); }
  add(geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
    return this.addM(geo, mat, m);
  }
  addM(geo, mat, matrix) {
    if (!this.groups.has(mat)) this.groups.set(mat, []);
    this.groups.get(mat).push({ geo, matrix: matrix.clone() });
    return this;
  }
  // add an existing Object3D subtree (uses world matrices relative to `root`)
  addObject(obj) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => { if (o.isMesh) this.addM(o.geometry, o.material, o.matrixWorld); });
  }
  flush(parent, { cast = true, receive = true } = {}) {
    const meshes = [];
    for (const [mat, list] of this.groups) {
      const m = new THREE.Mesh(mergeGeos(list), mat);
      m.castShadow = cast; m.receiveShadow = receive; m.matrixAutoUpdate = false;
      parent.add(m); meshes.push(m);
    }
    this.groups.clear();
    return meshes;
  }
}

// Adds a fresnel rim term to a Lambert/Phong material (silhouettes in the dark).
export function addRim(mat, color, strength = 1, power = 3) {
  mat.userData.rim = { value: strength };
  mat.userData.rimColor = { value: new THREE.Color(color) };
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uRim = mat.userData.rim;
    sh.uniforms.uRimColor = mat.userData.rimColor;
    sh.fragmentShader = sh.fragmentShader
      .replace('void main() {', 'uniform float uRim;\nuniform vec3 uRimColor;\nvoid main() {')
      .replace('#include <opaque_fragment>', `
        float rimF = pow(1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0), ${power.toFixed(1)});
        outgoingLight += uRimColor * rimF * uRim;
        #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => `rim${power}`;
  return mat;
}
