// Things that should not be on the Moon: crawlers, watchers, the colossus.
// Also the Artemis Relief lander for the ending and the player's suited avatar.
import * as THREE from 'three';
import { fbm } from './world.js';
import { canvasTex, organTube, boneSeg, mergeGeos, displace, noise3, fbm3, addRim, Batch } from './kit.js';

// ------------------------------------------------------------ textures ----
// Pale, thin, veined skin with wrinkles. Shared by every crawler.
const skinTex = canvasTex(256, 256, (ctx, w, h) => {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const m = fbm(x * 0.03, y * 0.03, 4), m2 = fbm(x * 0.11 + 5, y * 0.11, 3);
    const raw = Math.max(0, fbm(x * 0.02 + 40, y * 0.02, 3) - 0.18) * 3;
    let r = 196 + m * 40 + m2 * 18, g = 188 + m * 38 + m2 * 16, b = 176 + m * 30 + m2 * 12;
    r = r * (1 - raw * 0.12) + 110 * raw * 0.12; g *= 1 - raw * 0.2; b *= 1 - raw * 0.16;
    const i = (y * w + x) * 4;
    img.data[i] = r; img.data[i + 1] = g; img.data[i + 2] = b; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  // veins: branching random walks
  const vein = (x, y, a, len, wd, depth) => {
    ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(x, y);
    for (let i = 0; i < len; i++) {
      a += (Math.random() - 0.5) * 0.7; x += Math.cos(a) * 3; y += Math.sin(a) * 3;
      ctx.lineTo(x, y);
      if (depth < 2 && Math.random() < 0.06) { ctx.stroke(); vein(x, y, a + (Math.random() - 0.5) * 2, len * 0.5, wd * 0.6, depth + 1); ctx.beginPath(); ctx.moveTo(x, y); }
    }
    ctx.stroke();
  };
  for (let k = 0; k < 16; k++) {
    ctx.strokeStyle = `rgba(${60 + Math.random() * 30},${50 + Math.random() * 20},${80 + Math.random() * 30},${0.25 + Math.random() * 0.3})`;
    vein(Math.random() * w, Math.random() * h, Math.random() * 6.28, 30 + Math.random() * 40, 1 + Math.random() * 1.4, 0);
  }
  for (let k = 0; k < 900; k++) { // pores and blemishes
    ctx.fillStyle = `rgba(40,30,30,${Math.random() * 0.25})`;
    ctx.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  }
});
const skinBump = canvasTex(256, 256, (ctx, w, h) => {
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const wr = Math.sin(y * 0.55 + fbm(x * 0.05, y * 0.05, 3) * 9) * 0.5 + 0.5; // wrinkle bands
    const n = 128 + fbm(x * 0.09, y * 0.09, 4) * 70 + wr * 40 - 20;
    const i = (y * w + x) * 4;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = n; img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
}, null, false);

export const SKIN = new THREE.MeshPhongMaterial({
  color: 0xd2cbc2, map: skinTex, bumpMap: skinBump, bumpScale: 2.2,
  specular: 0x3a3a36, shininess: 38, emissive: 0x13110e,
});
export const SHADOW_SKIN = new THREE.MeshBasicMaterial({ color: 0x030303 });
// things that only show up on film: darker, so they stand out against IR-lit ground
export const GHOST_SKIN = new THREE.MeshPhongMaterial({ color: 0x5a544c, map: skinTex, bumpMap: skinBump, bumpScale: 2.2, specular: 0x222222, shininess: 30 });
const GUM = new THREE.MeshPhongMaterial({ color: 0x24090a, specular: 0x552222, shininess: 60 });
const TOOTH = new THREE.MeshPhongMaterial({ color: 0xd8cfb4, specular: 0x666655, shininess: 50, emissive: 0x0c0b08 });
// glossy black eyes with a faint eyeshine, so they catch in the dark
const EYE = new THREE.MeshPhongMaterial({ color: 0x040404, specular: 0xffffff, shininess: 120, emissive: 0x8a8a5a });
const MOUTH = new THREE.MeshBasicMaterial({ color: 0x0c0203 });
const _Y = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------ the skull ----
// Elongated, hairless, sunken sockets crowded with small wet eyes, a hinged
// jaw full of needle teeth.
function buildHead(long = 1) {
  const skull = new THREE.SphereGeometry(1, 30, 22);
  const p = skull.attributes.position;
  const g = (d, s) => Math.exp(-(d * d) / (s * s));
  const sockets = [[-0.42, 0.22, 0.86], [0.42, 0.22, 0.86], [0.08, 0.55, 0.8]];
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let push = 0;
    for (const [sx, sy, sz] of sockets) push -= g(Math.hypot(x - sx, y - sy, z - sz), 0.26) * 0.22;
    push += g(Math.hypot(Math.abs(x) - 0.7, y + 0.05, z - 0.55), 0.22) * 0.08; // cheekbones
    push += g(Math.hypot(x, y - 0.45, z - 0.65), 0.35) * 0.05;                  // brow ridge
    push -= g(Math.hypot(Math.abs(x) - 0.75, y + 0.35, z - 0.4), 0.3) * 0.12;   // hollow cheeks
    push += noise3(x * 4, y * 4, z * 4) * 0.03;
    x *= 1 + push; y *= 1 + push; z *= 1 + push;
    let sx = 0.115, sy = 0.14, sz = 0.2 * long;
    if (z < 0) { sy *= 1.12; sx *= 1.06; sz *= 1.15; }
    if (y < 0) sx *= 1 + y * 0.32;
    p.setXYZ(i, x * sx, y * sy, z * sz);
  }
  skull.computeVertexNormals();

  const toothGeo = new THREE.ConeGeometry(1, 1, 5); toothGeo.translate(0, -0.5, 0);
  const teethU = [], teethL = [];
  const nT = 15;
  for (let i = 0; i < nT; i++) {
    const a = (i / (nT - 1) - 0.5) * Math.PI * 1.05;
    const len = (0.035 + Math.abs(Math.sin(i * 2.7)) * 0.04) * (1 - Math.abs(a) * 0.25);
    teethU.push({ geo: toothGeo, matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(Math.sin(a) * 0.082, -0.075, 0.04 + Math.cos(a) * 0.15 * long),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.25 + (i % 2) * 0.12, 0, Math.sin(i * 5.1) * 0.25)),
      new THREE.Vector3(0.0075, len, 0.0075)) });
    teethL.push({ geo: toothGeo, matrix: new THREE.Matrix4().compose(
      new THREE.Vector3(Math.sin(a) * 0.074, 0.006, 0.05 + Math.cos(a) * 0.13 * long),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI + 0.2, 0, Math.sin(i * 3.3) * 0.3)),
      new THREE.Vector3(0.0065, len * 0.9, 0.0065)) });
  }
  const arc = (rx, y, z0, rz) => Array.from({ length: 9 }, (_, i) => {
    const a = (i / 8 - 0.5) * Math.PI * 1.08;
    return new THREE.Vector3(Math.sin(a) * rx, y, z0 + Math.cos(a) * rz * long);
  });
  const gumU = organTube(arc(0.086, -0.07, 0.04, 0.152), 0.008, { radial: 6, segs: 20 });
  const gumL = organTube(arc(0.076, 0.0, 0.05, 0.135), 0.007, { radial: 6, segs: 20 });

  // the jaw: lower half shell, hinged at the back
  const jaw = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2);
  const jp = jaw.attributes.position;
  for (let i = 0; i < jp.count; i++) {
    const x = jp.getX(i), y = jp.getY(i), z = jp.getZ(i);
    jp.setXYZ(i, x * 0.09 * (1 - Math.max(0, z) * 0.35), y * 0.06 - 0.003, z * 0.17 * long + 0.05);
  }
  jaw.computeVertexNormals();

  // eyes: clusters crowded into the sockets, different sizes
  const eyeGeo = new THREE.SphereGeometry(1, 10, 8);
  const eyes = [];
  const eyeDefs = [[-0.05, 0.03, 0.155, 0.02], [-0.035, 0.012, 0.16, 0.012], [-0.062, 0.012, 0.148, 0.01], [-0.045, 0.048, 0.15, 0.009],
    [0.05, 0.03, 0.155, 0.018], [0.064, 0.045, 0.146, 0.011], [0.038, 0.01, 0.16, 0.009], [0.06, 0.012, 0.15, 0.008],
    [0.01, 0.078, 0.148, 0.013], [0.0, 0.062, 0.156, 0.007]];
  for (const [x, y, z, r] of eyeDefs) eyes.push({ geo: eyeGeo, matrix: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z * long), new THREE.Quaternion(), new THREE.Vector3(r, r, r)) });

  const mouth = new THREE.SphereGeometry(1, 12, 8); mouth.scale(0.075, 0.05, 0.13 * long); mouth.translate(0, -0.06, 0.06);
  return { skull, mouth, teethU: mergeGeos(teethU), teethL: mergeGeos(teethL), gumU, gumL, jaw, eyes: mergeGeos(eyes) };
}

// ---------------------------------------------------------------- hands ----
// Palm + long many-jointed fingers. `dangle` hangs them downward (watcher),
// otherwise they splay forward over the ground like spider legs.
function buildHand(scale = 1, dangle = false) {
  const parts = [];
  parts.push({ geo: new THREE.SphereGeometry(1, 10, 8), matrix: new THREE.Matrix4().compose(
    new THREE.Vector3(0, dangle ? -0.05 : 0.0, dangle ? 0 : 0.05).multiplyScalar(scale), new THREE.Quaternion(),
    new THREE.Vector3(0.045, dangle ? 0.08 : 0.02, dangle ? 0.025 : 0.07).multiplyScalar(scale)) });
  const fingers = [[-0.045, 0.32, -0.5], [-0.016, 0.38, -0.15], [0.016, 0.4, 0.15], [0.045, 0.34, 0.5], [0.06, 0.18, 1.3]];
  for (const [x, len, spread] of fingers) {
    const pts = [];
    for (let k = 0; k <= 5; k++) {
      const u = k / 5;
      let px, py, pz;
      if (dangle) {
        px = x + Math.sin(spread) * u * len * 0.25;
        py = -0.08 - u * len;
        pz = Math.sin(u * 2.6) * 0.05 + u * u * 0.06;
      } else {
        px = x + Math.sin(spread) * u * len * 0.8;
        pz = 0.06 + Math.cos(spread) * u * len;
        py = Math.sin(u * Math.PI) * 0.09 - u * 0.02; // arches up then down
      }
      pts.push(new THREE.Vector3(px, py, pz).multiplyScalar(scale));
    }
    const knuckles = (u) => {
      const base = (0.013 - u * 0.009) * scale;
      const j = Math.max(Math.exp(-((((u - 0.33) / 0.05)) ** 2)), Math.exp(-((((u - 0.66) / 0.05)) ** 2)));
      return base * (1 + j * 0.45) * Math.min(1, (1 - u) / 0.05 + 0.15);
    };
    parts.push({ geo: organTube(pts, knuckles, { radial: 5, segs: 14 }) });
    const tip = pts[5], prev = pts[4]; // claw
    const cg = new THREE.ConeGeometry(0.006 * scale, 0.04 * scale, 4); cg.translate(0, 0.02 * scale, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(_Y, tip.clone().sub(prev).normalize());
    parts.push({ geo: cg, matrix: new THREE.Matrix4().compose(tip, q, new THREE.Vector3(1, 1, 1)) });
  }
  return mergeGeos(parts);
}

// ----------------------------------------------------------------- torso ----
// Emaciated torso along a spine curve, ribs pressing through, vertebrae ridge.
function buildTorso(spinePts, radiusFn, ribRange, nRibs, ribR) {
  const curve = new THREE.CatmullRomCurve3(spinePts);
  const parts = [{ geo: organTube(curve, radiusFn, { radial: 12, segs: 28, noise: 0.06, freq: 8 }) }];
  const c = new THREE.Vector3(), tan = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3();
  const frameAt = (u) => {
    curve.getPointAt(u, c); curve.getTangentAt(u, tan);
    up.set(0, 1, 0).addScaledVector(tan, -tan.y).normalize();
    side.crossVectors(tan, up).normalize();
  };
  for (let k = 0; k < nRibs; k++) {
    const u = ribRange[0] + (ribRange[1] - ribRange[0]) * k / (nRibs - 1);
    frameAt(u);
    const r = radiusFn(u) * 0.97;
    for (const s of [-1, 1]) {
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const th = 0.15 + j / 8 * 2.75;
        pts.push(c.clone().addScaledVector(up, Math.cos(th) * r).addScaledVector(side, s * Math.sin(th) * r * 1.08).addScaledVector(tan, -j / 8 * 0.05));
      }
      parts.push({ geo: organTube(pts, (uu) => ribR * (1 - uu * 0.4) * Math.min(1, uu / 0.08 + 0.3), { radial: 5, segs: 12 }) });
    }
  }
  const vg = new THREE.SphereGeometry(1, 7, 5);
  for (let u = 0.02; u < 1; u += 0.045) {
    frameAt(u);
    const r = radiusFn(u);
    parts.push({ geo: vg, matrix: new THREE.Matrix4().compose(c.clone().addScaledVector(up, r * 0.96), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), tan), new THREE.Vector3(r * 0.22, r * 0.3, r * 0.3)) });
  }
  return mergeGeos(parts);
}

// ------------------------------------------------------- crawler models ----
const MODEL = {};
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function crawlerModel() {
  if (MODEL.crawler) return MODEL.crawler;
  const torso = buildTorso([V3(0, 0.9, -0.72), V3(0, 1.02, -0.45), V3(0, 1.2, -0.08), V3(0, 1.32, 0.2), V3(0, 1.34, 0.42)], (u) => {
    const pelvis = 0.14 * Math.exp(-((((u - 0.1) / 0.15)) ** 2));
    const chest = 0.185 * Math.exp(-((((u - 0.68) / 0.2)) ** 2));
    return Math.max(0.085, pelvis, chest) * Math.min(1, u / 0.06 + 0.35) * (u > 0.93 ? 1 - (u - 0.93) * 5 : 1);
  }, [0.5, 0.82], 6, 0.014);
  const parts = [{ geo: torso }];
  const blade = new THREE.SphereGeometry(1, 10, 6);
  for (const s of [-1, 1]) {
    parts.push({ geo: blade, matrix: new THREE.Matrix4().compose(V3(s * 0.11, 1.47, 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.3, s * 0.4, s * 0.5)), V3(0.09, 0.025, 0.13)) });
    // shoulder and haunch masses so the limbs grow out of the body instead of pinning onto it
    parts.push({ geo: displace(new THREE.IcosahedronGeometry(1, 2), 0.12, 3, s * 3), matrix: new THREE.Matrix4().compose(V3(s * 0.13, 1.34, 0.3), new THREE.Quaternion(), V3(0.085, 0.09, 0.11)) });
    parts.push({ geo: displace(new THREE.IcosahedronGeometry(1, 2), 0.12, 3, s * 5), matrix: new THREE.Matrix4().compose(V3(s * 0.11, 0.99, -0.5), new THREE.Quaternion(), V3(0.09, 0.1, 0.12)) });
  }
  const neckPts = [V3(0, 1.33, 0.38), V3(0, 1.4, 0.58), V3(0, 1.36, 0.76)];
  parts.push({ geo: organTube(neckPts, (u) => 0.062 - u * 0.018, { radial: 8, segs: 10, noise: 0.08 }) });
  const vg = new THREE.SphereGeometry(1, 6, 4), nc = new THREE.CatmullRomCurve3(neckPts);
  for (let i = 0; i < 6; i++) parts.push({ geo: vg, matrix: new THREE.Matrix4().compose(nc.getPointAt(i / 5).add(V3(0, 0.05, 0)), new THREE.Quaternion(), V3(0.018, 0.022, 0.028)) });
  MODEL.crawler = {
    body: mergeGeos(parts), head: buildHead(1.05),
    upperF: boneSeg(1.0, 0.052, 0.036, { seed: 1, bulge: 0.25 }), lowerF: boneSeg(1.12, 0.036, 0.02, { seed: 2, bulge: 0.12, bulgeAt: 0.2 }),
    upperR: boneSeg(0.82, 0.06, 0.04, { seed: 3, bulge: 0.3 }), lowerR: boneSeg(0.88, 0.038, 0.022, { seed: 4, bulge: 0.15, bulgeAt: 0.2 }),
    hand: buildHand(1.0, false),
  };
  return MODEL.crawler;
}

function tallModel() {
  if (MODEL.tall) return MODEL.tall;
  const torso = buildTorso([V3(0, 2.0, -0.02), V3(0, 2.45, -0.08), V3(0, 2.95, -0.05), V3(0, 3.32, 0.08), V3(0, 3.45, 0.22)], (u) => {
    const pelvis = 0.15 * Math.exp(-((((u - 0.06) / 0.12)) ** 2));
    const chest = 0.2 * Math.exp(-((((u - 0.66) / 0.2)) ** 2));
    return Math.max(0.088, pelvis, chest) * Math.min(1, u / 0.05 + 0.4) * (u > 0.92 ? 1 - (u - 0.92) * 5.5 : 1);
  }, [0.48, 0.82], 7, 0.015);
  const parts = [{ geo: torso }];
  const blade = new THREE.SphereGeometry(1, 10, 6);
  for (const s of [-1, 1]) {
    parts.push({ geo: blade, matrix: new THREE.Matrix4().compose(V3(s * 0.13, 3.12, -0.14), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.2, s * 0.3, s * 0.2)), V3(0.1, 0.15, 0.03)) });
    parts.push({ geo: organTube([V3(0, 3.3, 0.18), V3(s * 0.13, 3.34, 0.14), V3(s * 0.25, 3.32, 0.06)], 0.022, { radial: 5, segs: 8 }) }); // collarbones
    // stringy trapezius from the neck down to the shoulder, and a wasted deltoid
    parts.push({ geo: organTube([V3(s * 0.02, 3.52, 0.2), V3(s * 0.12, 3.4, 0.08), V3(s * 0.25, 3.31, 0.03)], (u) => 0.045 - u * 0.012, { radial: 7, segs: 10, noise: 0.12 }) });
    parts.push({ geo: displace(new THREE.IcosahedronGeometry(1, 2), 0.12, 3, s * 4), matrix: new THREE.Matrix4().compose(V3(s * 0.25, 3.27, 0.05), new THREE.Quaternion(), V3(0.075, 0.1, 0.08)) });
    // hip bones jutting through the skin
    parts.push({ geo: displace(new THREE.IcosahedronGeometry(1, 2), 0.1, 3, s * 7), matrix: new THREE.Matrix4().compose(V3(s * 0.13, 2.16, 0.04), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, s * 0.5)), V3(0.1, 0.05, 0.09)) });
  }
  parts.push({ geo: organTube([V3(0, 3.38, 0.16), V3(0, 3.55, 0.3), V3(0, 3.62, 0.44)], (u) => 0.058 - u * 0.014, { radial: 8, segs: 10, noise: 0.1 }) });
  MODEL.tall = {
    body: mergeGeos(parts), head: buildHead(1.25),
    upperA: boneSeg(1.45, 0.05, 0.034, { seed: 5, bulge: 0.15 }), lowerA: boneSeg(1.5, 0.034, 0.02, { seed: 6, bulge: 0.1, bulgeAt: 0.25 }),
    upperL: boneSeg(1.15, 0.07, 0.045, { seed: 7, bulge: 0.2 }), lowerL: boneSeg(1.1, 0.045, 0.028, { seed: 8, bulge: 0.25, bulgeAt: 0.25 }),
    hand: buildHand(1.25, true), foot: buildHand(0.9, false),
  };
  return MODEL.tall;
}

function mesh(geo, mat, parent, cast = true) {
  const m = new THREE.Mesh(geo, mat); m.castShadow = cast; parent.add(m); return m;
}

// Pale, emaciated, too-long limbs. `tall` builds an upright watcher instead.
export function makeCrawler(tall = false, skinOverride) {
  const M = tall ? tallModel() : crawlerModel();
  const skin = skinOverride || SKIN;
  const o = (mat) => (skinOverride && skinOverride.isMeshBasicMaterial ? skinOverride : mat); // a pure silhouette overrides everything
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  mesh(M.body, skin, body);
  const headPivot = new THREE.Group();
  headPivot.position.copy(tall ? V3(0, 3.62, 0.46) : V3(0, 1.36, 0.78));
  body.add(headPivot);
  const head = new THREE.Group(); head.position.set(0, 0.04, 0.02); headPivot.add(head);
  mesh(M.head.skull, skin, head);
  mesh(M.head.mouth, o(MOUTH), head, false);
  mesh(M.head.teethU, o(TOOTH), head, false);
  mesh(M.head.gumU, o(GUM), head, false);
  mesh(M.head.eyes, o(EYE), head, false);
  const jaw = new THREE.Group(); jaw.position.set(0, -0.055, -0.07); head.add(jaw);
  const jawInner = new THREE.Group(); jawInner.position.set(0, 0, 0.07); jaw.add(jawInner);
  mesh(M.head.jaw, skin, jawInner);
  mesh(M.head.teethL, o(TOOTH), jawInner, false);
  mesh(M.head.gumL, o(GUM), jawInner, false);
  if (tall) head.rotation.x = 0.35;

  // limbs: [shoulder, rest target (root space), pole, L1, L2, upper, lower, hand, kind]
  const defs = tall ? [
    [[-0.27, 3.3, 0.06], [-0.42, 0.58, 0.3], [-0.5, 0.2, -1], 1.45, 1.5, M.upperA, M.lowerA, M.hand, 'hand'],
    [[0.27, 3.3, 0.06], [0.42, 0.58, 0.3], [0.5, 0.2, -1], 1.45, 1.5, M.upperA, M.lowerA, M.hand, 'hand'],
    [[-0.15, 2.02, 0], [-0.24, 0.04, 0.06], [0, 0, 1], 1.15, 1.1, M.upperL, M.lowerL, M.foot, 'foot'],
    [[0.15, 2.02, 0], [0.24, 0.04, 0.06], [0, 0, 1], 1.15, 1.1, M.upperL, M.lowerL, M.foot, 'foot'],
  ] : [
    [[-0.17, 1.33, 0.32], [-0.8, 0.05, 0.95], [-0.35, 1, -0.3], 1.0, 1.12, M.upperF, M.lowerF, M.hand, 'foot'],
    [[0.17, 1.33, 0.32], [0.8, 0.05, 0.95], [0.35, 1, -0.3], 1.0, 1.12, M.upperF, M.lowerF, M.hand, 'foot'],
    [[-0.14, 0.98, -0.5], [-0.78, 0.05, -0.72], [-0.3, 1, 0.15], 0.82, 0.88, M.upperR, M.lowerR, M.hand, 'foot'],
    [[0.14, 0.98, -0.5], [0.78, 0.05, -0.72], [0.3, 1, 0.15], 0.82, 0.88, M.upperR, M.lowerR, M.hand, 'foot'],
  ];
  // knobbly joint balls at shoulder/hip, elbow/knee and wrist, plus a bone spur
  // that juts from the back of every elbow and knee
  const J = MODEL.joint || (MODEL.joint = displace(new THREE.IcosahedronGeometry(1, 2), 0.14, 2.5, 9));
  const SPUR = MODEL.spur || (MODEL.spur = (() => { const g = new THREE.ConeGeometry(1, 1, 5); g.translate(0, 0.5, 0); return g; })());
  const jr = tall ? [[0.058, 0.046, 0.03], [0.058, 0.046, 0.03], [0.072, 0.06, 0.04], [0.072, 0.06, 0.04]]
    : [[0.07, 0.046, 0.03], [0.07, 0.046, 0.03], [0.075, 0.05, 0.032], [0.075, 0.05, 0.032]];
  const limbs = defs.map(([s, f, pole, L1, L2, ug, lg, hg, kind], i) => {
    const hand = mesh(hg, skin, root, false);
    const ball = (r) => { const m = mesh(J, skin, root, false); m.scale.setScalar(r); return m; };
    const spur = mesh(SPUR, o(TOOTH), root, false); spur.scale.set(jr[i][1] * 0.35, jr[i][1] * (tall ? 1.6 : 2.2), jr[i][1] * 0.35);
    return {
      jS: ball(jr[i][0]), jE: ball(jr[i][1]), jW: ball(jr[i][2]), spur,
      shoulder: V3(...s), rest: V3(...f), pole: V3(...pole).normalize(),
      L1, L2, up: mesh(ug, skin, root), lo: mesh(lg, skin, root), hand, kind, side: s[0] < 0 ? -1 : 1,
      phase: [0, Math.PI, Math.PI, 0][i], foot: V3(0, 0, 0),
    };
  });
  root.userData = { tall, body, head, headPivot, jaw, limbs, twitch: -10, tw: 0 };
  animateCrawler(root, 0, false);
  return root;
}

// two-bone IK: elbow position given shoulder S, target F, lengths and a pole direction
const _S = V3(0, 0, 0), _E = V3(0, 0, 0), _d = V3(0, 0, 0), _pd = V3(0, 0, 0), _tmp = V3(0, 0, 0);
function solveIK(S, F, L1, L2, pole, out) {
  _d.subVectors(F, S);
  let dist = _d.length();
  const maxD = (L1 + L2) * 0.995;
  if (dist > maxD) { _d.multiplyScalar(maxD / dist); F.copy(S).add(_d); dist = maxD; }
  _d.normalize();
  const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  _pd.copy(pole).addScaledVector(_d, -pole.dot(_d)).normalize();
  return out.copy(S).addScaledVector(_d, a).addScaledVector(_pd, h);
}
function orient(m, from, to) {
  m.position.copy(from);
  m.quaternion.setFromUnitVectors(_Y, _tmp.subVectors(to, from).normalize());
}

// Procedural animation. Feet are planted in world space and only move when
// the body pulls too far from them, so nothing skates. On top of the gait:
// laboured breathing, owl-like head snaps that lock onto `opt.look`, a jaw that
// slowly unhinges while it stares, and a rearing, claw-reaching lunge (`opt.rage`).
const _w = V3(0, 0, 0), _l = V3(0, 0, 0), _h = V3(0, 0, 0);
const TROT = [0, 1, 1, 0], GALLOP = [0, 0, 1, 1];
const smooth = (x) => x * x * (3 - 2 * x);
export function animateCrawler(c, t, moving, speed = 1, opt = {}) {
  const U = c.userData;
  const { tall, body, headPivot, jaw, limbs } = U;
  const dt = U.lastT === undefined ? 0 : Math.min(0.1, Math.max(0, t - U.lastT));
  U.lastT = t;
  const rage = opt.rage || 0, rear = opt.rear || 0;
  if (!U.init) {
    U.init = true; headPivot.rotation.order = 'YXZ';
    U.hy = 0; U.hx = 0; U.hz = 0; U.ty = 0; U.tx = 0; U.tz = 0.9; U.nextSnap = 0; U.stare = 0; U.gallop = 0;
    U.feet = limbs.map(() => ({ p: V3(0, 0, 0), from: V3(0, 0, 0), to: V3(0, 0, 0), k: 1 }));
    U.planted = false;
  }
  const fast = moving && speed > 0.95;
  U.gallop += ((fast ? 1 : 0) - U.gallop) * Math.min(1, dt * 4);

  // ---- body: breathing, crouch, gait-driven bob and roll ----
  const br = Math.sin(t * (tall ? 1.1 : 1.6 + rage * 4)) * (0.5 + 0.5 * Math.sin(t * 0.37));
  body.scale.set(1 + br * 0.03, 1 + br * 0.015, 1 + br * 0.02);
  let lift = 0, rollL = 0;
  if (!tall) U.feet.forEach((F, i) => { if (F.k < 1) { const s = Math.sin(F.k * Math.PI); lift += s; rollL += s * limbs[i].side; } });
  if (tall) {
    body.position.y = Math.sin(t * 0.9) * 0.015;
    body.rotation.x = 0.06 + Math.sin(t * 0.4) * 0.02 - rage * 0.12;
    body.rotation.z = Math.sin(t * 0.3) * 0.03;
  } else if (rage) {
    // rear up onto the hind legs, chest thrust forward
    body.position.y = 0.18 * rage + Math.sin(t * 30) * 0.01;
    body.rotation.x = -0.45 * rage;
    body.rotation.z = Math.sin(t * 23) * 0.04;
  } else if (rear) {
    // slow and deliberate: up on its hind legs, hands flat against whatever is in front of it
    U.rear = (U.rear || 0) + (rear - (U.rear || 0)) * Math.min(1, dt * 1.5);
    body.position.y = 0.2 * U.rear + br * 0.01;
    body.rotation.x = -0.55 * U.rear;
    body.rotation.z = 0;
  } else {
    const crouch = moving ? -0.13 - U.gallop * 0.06 : -0.02;
    body.position.y = crouch + lift * (0.05 + U.gallop * 0.05) + (moving ? 0 : br * 0.012);
    body.rotation.x = moving ? 0.14 + U.gallop * Math.sin(t * 9 * speed) * 0.09 : 0.02 + br * 0.02;
    body.rotation.z = moving ? rollL * 0.07 : 0;
  }
  body.updateMatrix();

  // ---- head: snaps between fixations, unnatural roll, tracks a target ----
  if (Math.sin(t * 13.7) * Math.sin(t * 3.1) > 0.93 && t - U.twitch > 0.35) { U.twitch = t; U.tw = (Math.random() - 0.5) * 1.6; }
  const tw = t - U.twitch < 0.12 ? U.tw : 0;
  if (t >= U.nextSnap || dt === 0) {
    // owls and insects don't sweep their gaze; they jump to a new fixation
    U.nextSnap = t + (rage ? 0.08 : 0.25 + Math.random() * (opt.look ? 0.9 : 1.6));
    if (opt.look) {
      c.updateWorldMatrix(true, false);
      body.updateMatrixWorld(true);
      _l.copy(opt.look); body.worldToLocal(_l); _l.sub(headPivot.position);
      U.ty = Math.max(-1.6, Math.min(1.6, Math.atan2(_l.x, _l.z)));
      U.tx = Math.max(-0.9, Math.min(0.9, -Math.atan2(_l.y, Math.hypot(_l.x, _l.z))));
      U.tz = (tall ? 0.6 : 1.1) + (Math.random() - 0.3) * 0.8;   // the curious, too-far tilt
    } else {
      U.ty = (Math.random() - 0.5) * (tall ? 0.6 : 1.2);
      U.tx = moving ? -0.25 : (Math.random() - 0.5) * 0.4;
      U.tz = moving ? (Math.random() - 0.5) * 0.4 : (tall ? 0.5 : 0.9) + (Math.random() - 0.5) * 0.9;
    }
  }
  const snapK = Math.min(1, dt * (rage ? 40 : 22));
  U.hy += (U.ty - U.hy) * snapK; U.hx += (U.tx - U.hx) * snapK; U.hz += (U.tz - U.hz) * snapK;
  if (dt === 0) { U.hy = U.ty; U.hx = U.tx; U.hz = U.tz; }
  headPivot.rotation.y = U.hy + tw * 0.6;
  headPivot.rotation.x = U.hx + (rage ? -0.3 : 0);
  headPivot.rotation.z = (rage ? Math.sin(t * 31) * 0.35 : U.hz) + tw * 0.4;

  // ---- jaw: panting, gaping as it runs, slowly unhinging while it stares ----
  U.stare = opt.look && !moving ? Math.min(1, U.stare + dt * 0.12) : Math.max(0, U.stare - dt * 0.5);
  const pant = Math.max(0, Math.sin(t * (tall ? 0.6 : 1.4))) * (tall ? 0.3 : 0.22);
  let jw = moving ? 0.6 + U.gallop * 0.3 + Math.sin(t * 13 * speed) * 0.15 : pant + U.stare * 0.75 + (tw ? 0.5 : 0);
  if (rage) jw = 1.15 + Math.sin(t * 47) * 0.08;
  jaw.rotation.x = jw;

  // ---- limbs ----
  if (!tall) c.updateWorldMatrix(true, false);
  const pattern = U.gallop > 0.5 ? GALLOP : TROT;
  const stepDur = moving ? Math.max(0.11, 0.3 / Math.max(0.5, speed)) : 0.22;
  const stride = moving ? 0.32 + U.gallop * 0.3 : 0;
  // world-space foot targets; the gait group with the worst error steps next
  const TG = U.tg || (U.tg = limbs.map(() => V3(0, 0, 0)));
  let busy = -1;
  if (!tall) {
    const thresh = moving ? 0.36 + U.gallop * 0.25 : 0.16;
    const err = [0, 0];
    limbs.forEach((L, i) => {
      TG[i].copy(L.rest); TG[i].z += stride * (i < 2 ? 1 : 0.8); c.localToWorld(TG[i]);
      const F = U.feet[i];
      if (!U.planted || F.p.distanceToSquared(TG[i]) > 9) { F.p.copy(TG[i]); F.k = 1; }
      if (F.k < 1) busy = pattern[i];
      else err[pattern[i]] = Math.max(err[pattern[i]], F.p.distanceTo(TG[i]));
    });
    if (busy === -1 && !rage && !rear) {
      const g = err[0] >= err[1] ? 0 : 1;
      if (err[g] > thresh) limbs.forEach((L, i) => {
        const F = U.feet[i];
        if (pattern[i] === g && F.p.distanceTo(TG[i]) > thresh * 0.4) { F.from.copy(F.p); F.to.copy(TG[i]); F.k = 0; }
      });
    }
  }
  limbs.forEach((L, i) => {
    _S.copy(L.shoulder).applyMatrix4(body.matrix);
    const f = L.foot.copy(L.rest);
    if (tall) {
      if (L.kind === 'hand') {
        f.x += Math.sin(t * 0.5 + L.side) * 0.05;
        f.z += Math.sin(t * 0.33 + L.side * 2) * 0.08 + rage * 0.9;
        f.y += Math.sin(t * 0.7 + L.side) * 0.03 + rage * 1.6;
        if (Math.sin(t * 7.3 + L.side * 4) > 0.97) f.y += 0.06; // fingers spasm
      }
    } else if (rear && i < 2) {
      // palms pressed to the door, fingers curling as it listens
      const k = U.rear || 0;
      f.set(L.rest.x * 0.35, 0.25 + k * 1.05 + Math.sin(t * 1.3 + i) * 0.02, 0.62 + k * 0.1);
    } else if (rage && i < 2) {
      // forelimbs rise and reach, claws spread toward the target
      f.set(L.rest.x * 0.55, 1.3 + Math.sin(t * 19 + i) * 0.06, L.rest.z + 0.6);
    } else {
      const F = U.feet[i];
      _w.copy(TG[i]);
      if (F.k < 1) {
        F.k = Math.min(1, F.k + dt / stepDur);
        F.to.lerp(_w, 0.3);
        const e = smooth(F.k);
        F.p.lerpVectors(F.from, F.to, e);
        _h.set(0, Math.sin(F.k * Math.PI) * (0.18 + U.gallop * 0.14) * c.scale.y, 0);
        F.p.add(_h);
        f.copy(F.p); c.worldToLocal(f);
        F.p.sub(_h);
        if (F.k >= 1 && opt.onPlant) opt.onPlant(i);
      } else {
        f.copy(F.p); c.worldToLocal(f);
        if (!moving) f.y += Math.max(0, Math.sin(t * 2.3 + L.phase * 3) - 0.9) * 0.6; // fingers drum
      }
    }
    solveIK(_S, f, L.L1, L.L2, L.pole, _E);
    orient(L.up, _S, _E);
    orient(L.lo, _E, f);
    L.jS.position.copy(_S); L.jE.position.copy(_E); L.jW.position.copy(f);
    // spur points out of the outside of the bend
    _h.addVectors(_S, f).multiplyScalar(0.5); _h.subVectors(_E, _h);
    if (_h.lengthSq() < 1e-6) _h.copy(L.pole);
    L.spur.position.copy(_E); L.spur.quaternion.setFromUnitVectors(_Y, _h.normalize());
    L.hand.position.copy(f);
    if (L.kind === 'hand') L.hand.rotation.set(0.15 - rage * 1.2, L.side * 0.4, 0);
    else L.hand.rotation.set((rage || rear) && i < 2 ? -1.35 : 0, Math.atan2(L.rest.x * 0.5, L.rest.z > 0 ? 1 : -1), 0);
  });
  if (!tall) U.planted = true;
}

// ------------------------------------------------------------ astronaut ----
// The player's own suited body: only security cameras ever see it.
export function makeAstronaut() {
  const g = new THREE.Group();
  const inner = new THREE.Group(); inner.rotation.y = Math.PI; g.add(inner); // modelled facing +z
  const fabric = new THREE.MeshPhongMaterial({ color: 0xe9e6de, specular: 0x111111, shininess: 8, bumpScale: 1.5, bumpMap: canvasTex(64, 64, (ctx, w, h) => {
    ctx.fillStyle = '#808080'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) { ctx.fillStyle = y % 8 ? '#909090' : '#6a6a6a'; ctx.fillRect(0, y, w, 1); }
  }, 6, false) });
  const hard = new THREE.MeshPhongMaterial({ color: 0xd6d3cc, specular: 0x444444, shininess: 30 });
  const dark = new THREE.MeshPhongMaterial({ color: 0x2c2d30, specular: 0x222222, shininess: 20 });
  const visor = new THREE.MeshPhongMaterial({ color: 0x8a6420, specular: 0xffe6a0, shininess: 140, emissive: 0x100800 });
  const red = new THREE.MeshLambertMaterial({ color: 0xa02020 });
  const lamp = new THREE.MeshBasicMaterial({ color: 0xfff2d0 });
  const B = new Batch();
  B.add(organTube([V3(0, 0.92, 0), V3(0, 1.15, 0.01), V3(0, 1.42, 0)], (u) => 0.2 + Math.sin(u * Math.PI) * 0.05, { radial: 12, segs: 10 }), fabric);
  B.add(new THREE.SphereGeometry(1, 14, 10), hard, 0, 1.38, 0.01, 0, 0, 0, 0.27, 0.2, 0.21);  // hard upper torso
  B.add(new THREE.TorusGeometry(0.15, 0.03, 6, 16), hard, 0, 1.55, 0, Math.PI / 2, 0, 0);      // neck ring
  B.add(new THREE.BoxGeometry(0.22, 0.12, 0.08), dark, 0, 1.25, 0.21);                          // chest display
  B.add(new THREE.BoxGeometry(0.05, 0.03, 0.02), red, 0.06, 1.27, 0.255);
  B.add(new THREE.TorusGeometry(0.21, 0.025, 6, 18), dark, 0, 0.95, 0, Math.PI / 2, 0, 0);      // waist bearing
  B.add(new THREE.BoxGeometry(0.46, 0.62, 0.24), hard, 0, 1.25, -0.27);                         // life support pack
  B.add(new THREE.BoxGeometry(0.4, 0.1, 0.22), dark, 0, 1.6, -0.27);
  B.add(new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), dark, 0.19, 1.25, -0.4);
  B.add(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 4), dark, -0.16, 1.75, -0.32);          // antenna
  B.add(new THREE.SphereGeometry(0.21, 16, 12), hard, 0, 1.75, -0.01);                          // helmet
  B.add(new THREE.SphereGeometry(0.19, 16, 12, Math.PI / 2 - 1, 2, 0.5, 1.6), visor, 0, 1.74, 0.03);
  for (const s of [-1, 1]) {
    B.add(new THREE.BoxGeometry(0.06, 0.05, 0.06), dark, s * 0.17, 1.86, 0.07);                 // helmet lamps
    B.add(new THREE.SphereGeometry(0.022, 6, 4), lamp, s * 0.17, 1.86, 0.105);
  }
  B.add(new THREE.PlaneGeometry(0.08, 0.05), red, -0.27, 1.38, 0.02, 0, -Math.PI / 2, 0);       // flag patch
  for (const s of [-1, 1]) {
    B.add(organTube([V3(s * 0.28, 1.44, 0), V3(s * 0.36, 1.2, 0.03), V3(s * 0.38, 1.02, 0.12)], (u) => 0.085 - u * 0.012 + Math.sin(u * 18) * 0.006, { radial: 8, segs: 12 }), fabric);
    B.add(new THREE.TorusGeometry(0.08, 0.016, 5, 12), dark, s * 0.36, 1.2, 0.03, Math.PI / 2, 0, 0);
    B.add(new THREE.SphereGeometry(1, 12, 10), hard, s * 0.3, 1.43, 0, 0, 0, 0, 0.11, 0.1, 0.11);         // shoulder bearing
    B.add(new THREE.TorusGeometry(0.088, 0.018, 5, 14), dark, s * 0.34, 1.36, 0.01, 0, 0, s * 0.5);      // shoulder ring
    B.add(new THREE.CylinderGeometry(0.07, 0.075, 0.06, 10), dark, s * 0.38, 1.04, 0.11, 0.6, 0, 0);       // wrist cuff
    B.add(new THREE.SphereGeometry(1, 10, 8), dark, s * 0.385, 0.95, 0.15, 0, 0, 0, 0.05, 0.075, 0.055); // glove
    B.add(new THREE.CapsuleGeometry(0.016, 0.05, 3, 6), dark, s * 0.345, 0.95, 0.19, 0.4, 0, s * 0.6);   // thumb
    for (let f = 0; f < 4; f++) B.add(new THREE.CapsuleGeometry(0.012, 0.05, 3, 5), dark, s * (0.37 + f * 0.012), 0.89, 0.15 + (f - 1.5) * 0.02, 0.15, 0, 0); // fingers
    B.add(organTube([V3(s * 0.12, 0.92, 0), V3(s * 0.13, 0.5, 0.02), V3(s * 0.13, 0.14, 0)], (u) => 0.105 - u * 0.02 + Math.sin(u * 22) * 0.006, { radial: 8, segs: 14 }), fabric);
    B.add(new THREE.TorusGeometry(0.1, 0.016, 5, 12), dark, s * 0.13, 0.5, 0.02, Math.PI / 2, 0, 0);
    B.add(new THREE.BoxGeometry(0.16, 0.12, 0.3), hard, s * 0.13, 0.06, 0.04);                 // boots
    B.add(new THREE.BoxGeometry(0.17, 0.035, 0.32), dark, s * 0.13, 0.015, 0.04);
  }
  B.flush(inner, { cast: true, receive: false });
  return g;
}

// ----------------------------------------------------------- colossus ----
// Over a kilometre tall. A hanging, ribbed mass on stilt legs, a broken halo
// above it, a drooping head crowded with eyes, and dozens of tendrils.
export function makeColossus() {
  const root = new THREE.Group();
  const bodyTex = canvasTex(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = 1 - Math.abs(fbm(x * 0.02, y * 0.03, 5)) * 2.2; // ridged folds
      const n = 70 + r * 50 + fbm(x * 0.1, y * 0.1, 3) * 25;
      const i = (y * w + x) * 4;
      img.data[i] = n * 1.02; img.data[i + 1] = n * 0.98; img.data[i + 2] = n * 0.93; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, 3);
  const veinTex = canvasTex(512, 256, (ctx, w, h) => {
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, w, h);
    const vein = (x, y, a, len, wd) => {
      ctx.lineWidth = wd; ctx.beginPath(); ctx.moveTo(x, y);
      for (let i = 0; i < len; i++) {
        a += (Math.random() - 0.5) * 0.6; x += Math.cos(a) * 4; y += Math.sin(a) * 4; ctx.lineTo(x, y);
        if (wd > 0.8 && Math.random() < 0.05) { ctx.stroke(); vein(x, y, a + (Math.random() - 0.5) * 2.4, len * 0.5, wd * 0.6); ctx.beginPath(); ctx.moveTo(x, y); }
      }
      ctx.stroke();
    };
    for (let k = 0; k < 26; k++) { ctx.strokeStyle = `rgba(${150 + Math.random() * 60},${200 + Math.random() * 55},255,${0.4 + Math.random() * 0.5})`; vein(Math.random() * w, Math.random() * h, Math.random() * 6.28, 40 + Math.random() * 60, 1 + Math.random() * 2.5); }
  }, 3);
  const mat = addRim(new THREE.MeshLambertMaterial({ color: 0x3e3a36, map: bodyTex, fog: false, emissive: 0xffffff, emissiveMap: veinTex, emissiveIntensity: 0.25 }), 0x7a8aa8, 0.3, 3.0);
  const matDark = addRim(new THREE.MeshLambertMaterial({ color: 0x23201e, map: bodyTex, fog: false }), 0x5a6a88, 0.28, 3.0);
  const bone = addRim(new THREE.MeshLambertMaterial({ color: 0x6a6458, fog: false, emissive: 0x0a0907 }), 0x9aa6c0, 0.35, 2.5);
  const BODY_Y = 760;
  const body = new THREE.Group(); body.position.y = BODY_Y; root.add(body);

  // no great central mass: a hunched, starved giant. A pelvis the legs hang
  // from, a long spine arching up into a hollow ribcage you can see the stars
  // through, a drooping neck that lowers the head almost to the ground, and
  // two arms that hang to its knees.
  const B = new Batch();
  const spinePts = [V3(130, -70, 0), V3(70, 90, 0), V3(-20, 240, 0), V3(-150, 320, 0), V3(-290, 270, 0), V3(-400, 110, 0), V3(-450, -120, 0), V3(-455, -240, 0)];
  const spine = new THREE.CatmullRomCurve3(spinePts);
  const spineR = (u) => (u < 0.5 ? 62 - u * 40 : 42 - (u - 0.5) * 30) * (1 + Math.sin(u * 90) * 0.06);
  B.add(organTube(spine, spineR, { radial: 12, segs: 70, noise: 0.12, freq: 5 }), mat);
  // pelvis: a cradle of bone the stilts hang from
  B.add(displace(new THREE.IcosahedronGeometry(1, 3), 0.22, 2.2, 3.3), matDark, 110, -60, 0, 0, 0, 0.3, 150, 80, 150);
  for (const sz of [-1, 1]) B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.2, 2.5, sz * 2), bone, 120, -10, sz * 95, 0, 0, sz * 0.4, 110, 40, 70);
  const c = V3(0, 0, 0), tan = V3(0, 0, 0), up = V3(0, 0, 0), side = V3(0, 0, 0);
  const frame = (u) => { spine.getPointAt(u, c); spine.getTangentAt(u, tan); up.set(0, 1, 0).addScaledVector(tan, -tan.y).normalize(); side.crossVectors(tan, up).normalize(); };
  // vertebrae and short dorsal spines along the top of the back and neck
  for (let i = 0; i < 34; i++) {
    const u = 0.02 + i / 34 * 0.86; frame(u);
    const r = spineR(u);
    const top = c.clone().addScaledVector(up, r * 0.9);
    B.add(displace(new THREE.IcosahedronGeometry(1, 1), 0.2, 3, i), bone, top.x, top.y, top.z, 0, 0, 0, r * 0.45, r * 0.4, r * 0.55);
    if (i % 2 === 0 && u < 0.6) {
      const len = 60 + (i * 37) % 90;
      const tip = top.clone().addScaledVector(up, len).addScaledVector(tan, -len * 0.5);
      B.add(organTube([top, top.clone().addScaledVector(up, len * 0.6), tip], (k) => 13 * (1 - k) + 0.8, { radial: 5, segs: 8 }), bone);
    }
  }
  // the ribcage: long hollow ribs curving down and forward around nothing
  for (let i = 0; i < 11; i++) {
    const u = 0.2 + i / 10 * 0.3; frame(u);
    const reach = 210 - Math.abs(i - 4) * 14, drop = 330 - Math.abs(i - 5) * 18;
    for (const sz of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 9; k++) {
        const a = k / 9;
        pts.push(c.clone()
          .addScaledVector(side, sz * Math.sin(a * Math.PI * 0.85) * reach)
          .addScaledVector(up, Math.cos(a * Math.PI * 0.8) * 70 - a * drop)
          .addScaledVector(tan, -a * a * 60 + Math.sin(i * 1.7 + sz) * 10 * a));
      }
      B.add(organTube(pts, (k) => 15 * (1 - k * 0.55) * Math.min(1, k * 10 + 0.4), { radial: 6, segs: 22, noise: 0.15 }), bone);
    }
  }
  // shoulder blades over the hunch, and two arms hanging past the knees
  for (const sz of [-1, 1]) {
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.18, 2, sz * 5), matDark, -130, 300, sz * 95, 0.3 * sz, 0, -0.5, 120, 25, 90);
    const sh = V3(-170, 280, sz * 150), el = V3(-250, -170, sz * 230), wr = V3(-290, -560, sz * 215);
    B.add(organTube([sh, sh.clone().lerp(el, 0.5).add(V3(-10, 0, sz * 30)), el], (k) => 30 - k * 10, { radial: 8, segs: 18, noise: 0.15 }), mat);
    B.add(organTube([el, el.clone().lerp(wr, 0.5).add(V3(15, 0, -sz * 10)), wr], (k) => 22 - k * 9, { radial: 8, segs: 18, noise: 0.15 }), mat);
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.2, 2, sz * 9), bone, el.x, el.y, el.z, 0, 0, 0, 36, 40, 36);
    for (let f = 0; f < 5; f++) { // fingers longer than buildings, curled
      const fa = (f / 4 - 0.5) * 1.1;
      const f0 = wr.clone(), f1 = wr.clone().add(V3(-Math.cos(fa) * 30, -110, sz * Math.sin(fa) * 60)), f2 = wr.clone().add(V3(-Math.cos(fa) * 10 + 30, -210, sz * Math.sin(fa) * 80));
      B.add(organTube([f0, f1, f2], (k) => 10 * (1 - k * 0.8), { radial: 5, segs: 12 }), f === 4 ? matDark : mat);
    }
  }
  B.flush(body, { cast: false, receive: false });

  // the head hangs on a long neck in front of the body (toward -X)
  body.add(new THREE.Mesh(organTube([V3(-200, -20, 0), V3(-330, 10, 10), V3(-420, -120, -10), V3(-440, -300, 0)], (u) => 75 - u * 35, { radial: 12, segs: 24, noise: 0.2, freq: 9 }), mat));
  const face = new THREE.Group(); face.position.set(-450, -360, 0); body.add(face);
  const headGeo = displace(new THREE.IcosahedronGeometry(1, 4), 0.12, 3, 7.7);
  headGeo.scale(95, 130, 110);
  face.add(new THREE.Mesh(headGeo, matDark));
  const surfX = (y, z) => -95 * Math.sqrt(Math.max(0.08, 1 - (y / 130) ** 2 - (z / 110) ** 2));
  const eyes = [];
  const lidGeo = new THREE.TorusGeometry(1, 0.35, 6, 14);
  for (let i = 0; i < 23; i++) {
    const r = i === 0 ? 26 : 6 + ((i * 29) % 13);
    const a = i * 2.4, rad = i === 0 ? 0 : 18 + i * 3.1;
    const eg = new THREE.Group();
    const y = Math.sin(a) * rad * 0.75 + 45, z = Math.cos(a) * rad * 0.95;
    eg.position.set(surfX(y, z) + r * 0.3, y, z);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    eg.add(ball);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    pupil.position.x = -r * 0.72; pupil.scale.set(0.3, 1.5, 0.5); eg.add(pupil);
    eg.scale.y = 0.05;
    face.add(eg);
    const lid = new THREE.Mesh(lidGeo, matDark); lid.scale.setScalar(r * 1.05); lid.rotation.y = Math.PI / 2;
    lid.position.copy(eg.position); face.add(lid);
    eyes.push({ g: eg, ball, delay: i === 0 ? 1.5 : i * 0.2 + Math.random() * 0.6 });
  }
  // the maw: a vertical split under the eyes, lined with long teeth
  const maw = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 10), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
  maw.scale.set(16, 72, 30); maw.position.set(surfX(-60, 0) - 4, -60, 0); face.add(maw);
  const TB = new THREE.ConeGeometry(1, 1, 5); TB.translate(0, 0.5, 0);
  const tb = new Batch();
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1, y = -2 - (i >> 1) * 9.5;
    const edge = 30 * Math.sqrt(Math.max(0, 1 - ((y + 60) / 72) ** 2));
    tb.add(TB, bone, surfX(y, s * edge) - 6, y, s * edge, -s * Math.PI / 2 + (Math.random() - 0.5) * 0.4, 0, 0, 4, 22 + Math.random() * 18, 4);
  }
  tb.flush(face, { cast: false, receive: false });

  // legs: long, thin, three-jointed stilts
  const legGeos = [boneSeg(1, 0.06, 0.04, { knob: 1.5, noise: 0.12, seed: 1, bulge: 0.2 }), boneSeg(1, 0.04, 0.025, { knob: 1.5, noise: 0.12, seed: 2, bulge: 0.2 }), boneSeg(1, 0.025, 0.006, { knob: 1.5, noise: 0.12, seed: 3, bulge: 0.2 })];
  const legs = [];
  for (let i = 0; i < 8; i++) {
    const segs = legGeos.map((g) => { const m = new THREE.Mesh(g, i % 2 ? mat : matDark); root.add(m); return m; });
    legs.push({ a: i / 8 * Math.PI * 2 + 0.2, segs, phase: i * 0.785, reach: 620 + (i % 3) * 80 });
  }
  // tendrils: long hanging tubes, swaying
  const tenGeos = [0, 1, 2, 3].map((k) => {
    const pts = [];
    for (let j = 0; j <= 6; j++) pts.push(V3(Math.sin(j * 1.3 + k) * 0.04, -j / 6, Math.cos(j * 0.9 + k * 2) * 0.04));
    return organTube(pts, (u) => 0.022 * (1 - u * 0.85) * (1 + Math.sin(u * 40 + k) * 0.12), { radial: 6, segs: 18 });
  });
  const tendrils = [];
  for (let i = 0; i < 22; i++) {
    const len = 200 + (i * 71) % 360;
    const m = new THREE.Mesh(tenGeos[i % 4], i % 3 ? mat : matDark);
    m.scale.setScalar(len);
    const a = i * 2.39, r = 120 + (i * 13) % 90;
    m.position.set(-40 + Math.cos(a) * 140, -90 + (i % 3) * 30, Math.sin(a) * r);
    body.add(m);
    tendrils.push({ m, ph: i * 0.7 });
  }
  // photophores: faint pale lights strung along the underside
  const N = 260, ppos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.random() * 150;
    ppos.set([-40 + Math.cos(a) * r, 220 - Math.random() * 300, Math.sin(a) * r], i * 3);
  }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  const lights = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xbfe6ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 }));
  body.add(lights);
  // a crust of regolith and rock it carries on its back while it crawls up out
  // of the far basin. From the base it reads as a mountain range that was not
  // on any map. It sheds it when it stands up (day 5).
  const crustMat = addRim(new THREE.MeshLambertMaterial({ color: 0x4a4744, map: bodyTex, fog: false }), 0x6a7488, 0.22, 3.0);
  const crustGeo = displace(new THREE.IcosahedronGeometry(1, 4), 1, 1, 0, (x, y, z) => {
    // several summits and saddles, sharp ridgelines, a flat underside
    const ridge = 1 - Math.abs(fbm3(x * 1.6 + 4, y * 1.6, z * 1.6, 4)) * 2;
    const peaks = Math.max(0, fbm3(x * 1.1 + 9, 0, z * 1.1, 3)) * 0.9 * Math.max(0, y);
    return ridge * 0.2 + peaks + fbm3(x * 5, y * 5, z * 5, 2) * 0.06 - Math.max(0, -y) * 0.6;
  });
  crustGeo.scale(720, 300, 620);
  const crust = new THREE.Mesh(crustGeo, crustMat); crust.position.y = -20; body.add(crust);

  // the halo: a broken ring of bone shards turning slowly above it
  const halo = new THREE.Group(); halo.position.set(-60, 520, 0); halo.rotation.set(0.35, 0, 0.25); body.add(halo);
  {
    const HB = new Batch();
    const shard = displace(new THREE.OctahedronGeometry(1, 1), 0.2, 3, 2);
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * Math.PI * 2;
      if (Math.sin(a * 3 + 1) > 0.82) continue; // gaps
      const r = 420 + Math.sin(i * 7.1) * 30;
      HB.add(shard, bone, Math.cos(a) * r, Math.sin(i * 3.3) * 25, Math.sin(a) * r, Math.random(), -a, Math.random(), 14, 50 + (i * 37) % 70, 14);
    }
    HB.flush(halo, { cast: false, receive: false });
  }

  // the arm that swats the relief ship: a tapered tube rebuilt along a curve
  const arm = new THREE.Group(); arm.visible = false; root.add(arm);
  const AR = 10, AN = 90;
  const armGeo = new THREE.TubeGeometry(new THREE.LineCurve3(V3(0, 0, 0), V3(0, 1, 0)), AN, 1, AR, false);
  armGeo.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const armMesh = new THREE.Mesh(armGeo, mat); armMesh.frustumCulled = false; arm.add(armMesh);
  const claw = new THREE.Group(); arm.add(claw);
  {
    const CB = new Batch();
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 1.6;
      const pts = [V3(0, 0, 0), V3(Math.sin(a) * 40, 80, Math.cos(a) * 10), V3(Math.sin(a) * 70, 170, 40), V3(Math.sin(a) * 60, 230, 110)];
      CB.add(organTube(pts, (u) => 11 * (1 - u * 0.9) * (1 + Math.exp(-((((u - 0.4) / 0.06)) ** 2)) * 0.4), { radial: 6, segs: 16 }), i === 4 ? matDark : mat);
    }
    CB.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.2, 2, 5), mat, 0, 10, 0, 0, 0, 0, 40, 45, 34);
    CB.flush(claw, { cast: false, receive: false });
  }
  const armCurve = new THREE.CatmullRomCurve3([V3(0, 0, 0), V3(0, 0, 0), V3(0, 0, 0), V3(0, 0, 0)]);

  const tA = V3(0, 0, 0), tB = V3(0, 0, 0), tC = V3(0, 0, 0), tD = V3(0, 0, 0), tH = V3(0, 0, 0);
  const placeSeg = (m, a, b) => {
    tH.subVectors(b, a); const len = tH.length();
    m.position.copy(a); m.quaternion.setFromUnitVectors(_Y, tH.normalize());
    m.scale.setScalar(len);
  };
  const C = {
    root, eyes, body, legs, tendrils, arm, BODY_Y, halo, crust, glow: 1, crouch: 0,
    update(t) {
      body.position.y = BODY_Y + Math.sin(t * 0.25) * 12;
      body.rotation.z = Math.sin(t * 0.18) * 0.03;
      halo.rotation.y = t * 0.03;
      // slow pulse through the veins; `glow` keeps it dead and rock-like while it is still far off
      mat.emissiveIntensity = (0.18 + Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.5) * C.glow;
      lights.material.opacity = (0.45 + Math.sin(t * 2.1) * 0.25) * C.glow;
      lights.visible = C.glow > 0.05;
      for (const L of legs) {
        const step = Math.sin(t * 0.16 + L.phase);
        const ca = Math.cos(L.a), sa = Math.sin(L.a);
        tA.set(ca * 170, body.position.y - 30, sa * 150);
        // `crouch` folds the stilts flat against the body: from far away it is
        // just a broad, ridged hump, a mountain where none should be
        const cr = C.crouch;
        tB.set(ca * (330 + 160 * cr), body.position.y + 300 - 380 * cr + step * 30 * (1 - cr), sa * (310 + 160 * cr));
        tC.set(ca * L.reach * (0.82 + 0.1 * cr), body.position.y * (0.62 - 0.3 * cr) + step * 20, sa * L.reach * (0.82 + 0.1 * cr));
        tD.set(ca * L.reach + Math.max(0, step) * 70 * Math.cos(L.a + 1.2), Math.max(0, step) * 60, sa * L.reach);
        placeSeg(L.segs[0], tA, tB);
        placeSeg(L.segs[1], tB, tC);
        placeSeg(L.segs[2], tC, tD);
      }
      for (const T of tendrils) {
        T.m.rotation.x = Math.sin(t * 0.3 + T.ph) * 0.14;
        T.m.rotation.z = Math.cos(t * 0.23 + T.ph) * 0.14;
      }
    },
    setEyes(open, t = 0) {
      for (const e of eyes) {
        const k = Math.min(1, Math.max(0, (open * 6 - e.delay) / 1.2));
        e.g.scale.y = 0.05 + k * 0.95;
        const pulse = 0.85 + Math.sin(t * 3 + e.delay * 4) * 0.15;
        e.ball.material.color.setRGB((0.2 + k * 0.85) * pulse, (0.18 + k * 0.75) * pulse, (0.1 + k * 0.4) * pulse);
      }
    },
    // rebuild the arm along start -> mid -> tip (world space), with progress 0..1
    setArm(start, mid1, mid2, tip, progress, t) {
      arm.visible = progress > 0;
      if (!arm.visible) return;
      const inv = root.matrixWorld.clone().invert();
      const pts = armCurve.points;
      pts[0].copy(start).applyMatrix4(inv); pts[1].copy(mid1).applyMatrix4(inv);
      pts[2].copy(mid2).applyMatrix4(inv); pts[3].copy(tip).applyMatrix4(inv);
      const p = armGeo.attributes.position;
      const fr = armCurve.computeFrenetFrames(AN, false);
      for (let i = 0; i <= AN; i++) {
        const u = i / AN;
        armCurve.getPointAt(u * progress, tA);
        tA.x += Math.sin(t * 2 + i * 0.15) * 8 * u;
        tA.y += Math.cos(t * 1.7 + i * 0.12) * 8 * u;
        const joint = Math.max(Math.exp(-((((u - 0.33) / 0.03)) ** 2)), Math.exp(-((((u - 0.66) / 0.03)) ** 2)));
        const r = (60 - u * 42) * (1 + joint * 0.35);
        const fi = Math.min(AN, Math.round(u * progress * AN));
        const Nn = fr.normals[fi], Bn = fr.binormals[fi];
        for (let j = 0; j <= AR; j++) {
          const v = j / AR * Math.PI * 2;
          const rr = r * (1 + noise3(i * 0.3, j * 0.7, 0) * 0.12);
          const cx = -Math.cos(v), sx = Math.sin(v);
          p.setXYZ(i * (AR + 1) + j, tA.x + rr * (cx * Nn.x + sx * Bn.x), tA.y + rr * (cx * Nn.y + sx * Bn.y), tA.z + rr * (cx * Nn.z + sx * Bn.z));
        }
        if (i === AN) {
          claw.position.copy(tA);
          armCurve.getTangentAt(Math.min(0.999, progress), tB);
          claw.quaternion.setFromUnitVectors(_Y, tB.normalize());
        }
      }
      p.needsUpdate = true;
      armGeo.computeVertexNormals();
    },
  };
  C.setEyes(0);
  C.update(0);
  return C;
}

// --------------------------------------------------------- relief ship ----
// ARTEMIS RELIEF: a tall crewed lander, gold-foil descent stage, four legs.
export function makeShip() {
  const g = new THREE.Group();
  const hull = new THREE.MeshPhongMaterial({ color: 0xe2dfd8, specular: 0x555555, shininess: 30, fog: false });
  const dark = new THREE.MeshPhongMaterial({ color: 0x2e2f33, specular: 0x333333, shininess: 20, fog: false });
  const foil = new THREE.MeshPhongMaterial({ color: 0xb8860b, specular: 0xffe08a, shininess: 90, fog: false, emissive: 0x1a1000, bumpScale: 4,
    bumpMap: canvasTex(64, 64, (ctx, w, h) => { const im = ctx.createImageData(w, h); for (let i = 0; i < w * h; i++) { const n = 100 + Math.random() * 120; im.data.set([n, n, n, 255], i * 4); } ctx.putImageData(im, 0, 0); }, 3, false) });
  const panel = new THREE.MeshLambertMaterial({ color: 0x1a2440, fog: false, emissive: 0x020410 });
  const B = new Batch();
  B.add(new THREE.CylinderGeometry(3.6, 3.8, 3.2, 8), foil, 0, -2.4, 0);                         // descent stage
  for (let i = 0; i < 4; i++) B.add(new THREE.SphereGeometry(1.2, 12, 8), hull, Math.cos(i * 1.57 + 0.78) * 2.6, -2.2, Math.sin(i * 1.57 + 0.78) * 2.6);
  B.add(new THREE.CylinderGeometry(2.8, 3.2, 6.5, 16), hull, 0, 2.6, 0);                         // crew module
  B.add(new THREE.CylinderGeometry(1.2, 2.8, 2.6, 16), hull, 0, 7.1, 0);
  B.add(new THREE.CylinderGeometry(1.0, 1.2, 0.6, 16), dark, 0, 8.7, 0);                         // docking port
  for (let k = 0; k < 6; k++) B.add(new THREE.TorusGeometry(2.95 + k * 0.02, 0.05, 4, 24), dark, 0, 0.2 + k * 1.1, 0, Math.PI / 2, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2;
    B.add(new THREE.BoxGeometry(0.6, 0.6, 0.6), dark, Math.cos(a) * 3.1, 5.2, Math.sin(a) * 3.1);  // RCS quads
    B.add(new THREE.ConeGeometry(0.12, 0.4, 6), dark, Math.cos(a) * 3.5, 5.2, Math.sin(a) * 3.5, 0, 0, Math.PI / 2);
  }
  B.add(new THREE.CylinderGeometry(0.04, 0.04, 2.4, 4), dark, 1.6, 9.2, 0);
  B.add(new THREE.SphereGeometry(0.7, 10, 6, 0, Math.PI * 2, 0, 1.1), hull, 1.6, 10.2, 0, Math.PI, 0, 0);
  for (const s of [-1, 1]) {
    B.add(new THREE.BoxGeometry(5.5, 0.08, 2.2), panel, s * 6.3, 3.4, 0);                        // solar wings
    B.add(new THREE.BoxGeometry(1.6, 0.15, 0.15), dark, s * 3.4, 3.4, 0);
  }
  for (const x of [0, 1.4, -1.4]) B.add(new THREE.CylinderGeometry(0.4, 0.9, 1.6, 12, 1, true), dark, x, -4.6, 0);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.78;
    const top = V3(Math.cos(a) * 3.4, -1.5, Math.sin(a) * 3.4), foot = V3(Math.cos(a) * 6, -6, Math.sin(a) * 6), mid = V3(Math.cos(a) * 3.6, -3.8, Math.sin(a) * 3.6);
    B.add(organTube([top, foot], 0.18, { radial: 6, segs: 2 }), dark);
    B.add(organTube([mid, foot], 0.1, { radial: 5, segs: 2 }), dark);
    B.add(new THREE.CylinderGeometry(0.8, 0.9, 0.2, 10), foil, foot.x, foot.y, foot.z);
  }
  B.flush(g, { cast: false, receive: false });
  const win = new THREE.MeshBasicMaterial({ color: 0xffeeaa, fog: false });
  for (const a of [-0.35, 0, 0.35]) {
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.75), win);
    w.position.set(Math.sin(a) * 3.02, 4.6, Math.cos(a) * 3.02); w.rotation.y = a; g.add(w);
  }
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.3, 'rgba(255,190,90,0.8)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(c);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.set(22, 22, 1); glow.position.y = -6; g.add(glow);
  const light = new THREE.PointLight(0xffb070, 0, 400, 1.2); light.position.y = -7; g.add(light);
  const nav = [];
  for (const [x, col] of [[-9, 0xff2020], [9, 0x20ff40]]) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 4), new THREE.MeshBasicMaterial({ color: col, fog: false }));
    n.position.set(x, 3.4, 0); g.add(n); nav.push(n);
  }
  g.visible = false;
  return { group: g, glow, light, nav, glowTex };
}
