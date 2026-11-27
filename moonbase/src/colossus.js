// The thing in the east. Over a kilometre and a half tall when it stands.
// A gaunt, pale body slung between six long arms that end in human hands,
// planted in the regolith like a spider's feet. A neck that can lower the head
// to the ground or lift it into the stars. And the head is a face: a huge,
// smooth human face, eyes shut, a mouth that runs ear to ear. Then it opens
// its eyes. Then it smiles.
import * as THREE from 'three';
import { fbm } from './world.js';
import { canvasTex, organTube, boneSeg, displace, noise3, fbm3, addRim, Batch } from './kit.js';

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
const _Y = V3(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const g = (d, s) => Math.exp(-(d * d) / (s * s));

export function makeColossus() {
  const root = new THREE.Group();
  // ---------------------------------------------------------- materials --
  const skinTex = canvasTex(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = 1 - Math.abs(fbm(x * 0.02, y * 0.03, 5)) * 2.2; // wrinkles and folds
      const n = 150 + r * 40 + fbm(x * 0.1, y * 0.1, 3) * 30;
      const i = (y * w + x) * 4;
      img.data[i] = n * 1.02; img.data[i + 1] = n * 0.97; img.data[i + 2] = n * 0.9; img.data[i + 3] = 255;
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
    for (let k = 0; k < 30; k++) { ctx.strokeStyle = `rgba(${150 + Math.random() * 60},${200 + Math.random() * 55},255,${0.4 + Math.random() * 0.5})`; vein(Math.random() * w, Math.random() * h, Math.random() * 6.28, 40 + Math.random() * 60, 1 + Math.random() * 2.5); }
  }, 3);
  const darkTex = canvasTex(512, 256, (ctx, w, h) => {
    const img = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = 1 - Math.abs(fbm(x * 0.02, y * 0.03, 5)) * 2.2;
      const n = 70 + r * 50 + fbm(x * 0.1, y * 0.1, 3) * 25;
      const i = (y * w + x) * 4;
      img.data[i] = n * 1.02; img.data[i + 1] = n * 0.98; img.data[i + 2] = n * 0.93; img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }, 3);
  // grey, starved hide on the body; the face is paler, like a mask
  const mat = addRim(new THREE.MeshLambertMaterial({ color: 0x4a4540, map: darkTex, fog: false, emissive: 0xffffff, emissiveMap: veinTex, emissiveIntensity: 0.2 }), 0x7a8aa8, 0.3, 3.0);
  const pale = addRim(new THREE.MeshLambertMaterial({ color: 0xcfc6b4, map: skinTex, fog: false, emissive: 0xffffff, emissiveMap: veinTex, emissiveIntensity: 0.08 }), 0x9aa8c8, 0.18, 3.5);
  const bone = addRim(new THREE.MeshLambertMaterial({ color: 0x7a7264, fog: false, emissive: 0x0a0907 }), 0x9aa6c0, 0.35, 2.5);
  const tooth = addRim(new THREE.MeshLambertMaterial({ color: 0xd8d0bc, fog: false, emissive: 0x1a1812 }), 0xb0b8c8, 0.4, 2.0);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });

  const BODY_Y = 820;
  const body = new THREE.Group(); body.position.y = BODY_Y; root.add(body);

  // --------------------------------------------------------------- torso --
  const B = new Batch();
  const spine = new THREE.CatmullRomCurve3([V3(110, -30, 0), V3(60, 140, 0), V3(-40, 300, 0), V3(-150, 400, 0), V3(-210, 440, 0)]);
  const spineR = (u) => (u < 0.15 ? 120 : u < 0.4 ? 85 : u < 0.8 ? 150 - Math.abs(u - 0.62) * 160 : 105) * (1 + Math.sin(u * 70) * 0.05);
  B.add(organTube(spine, spineR, { radial: 14, segs: 60, noise: 0.12, freq: 5 }), mat);
  const c = V3(0, 0, 0), tan = V3(0, 0, 0), up = V3(0, 0, 0), side = V3(0, 0, 0);
  const frame = (u) => { spine.getPointAt(u, c); spine.getTangentAt(u, tan); up.set(0, 1, 0).addScaledVector(tan, -tan.y).normalize(); side.crossVectors(tan, up).normalize(); };
  // the ribcage: ribs bowing out and down around a chest that's mostly empty
  for (let i = 0; i < 12; i++) {
    const u = 0.42 + i / 11 * 0.42; frame(u);
    const reach = 290 - Math.abs(i - 5) * 11, drop = 380 - Math.abs(i - 6) * 18;
    for (const sz of [-1, 1]) {
      const pts = [];
      for (let k = 0; k <= 9; k++) {
        const a = k / 9;
        pts.push(c.clone().addScaledVector(side, sz * Math.sin(a * Math.PI * 0.9) * reach).addScaledVector(up, Math.cos(a * Math.PI * 0.75) * 60 - a * drop).addScaledVector(tan, -a * a * 40));
      }
      B.add(organTube(pts, (k) => 14 * (1 - k * 0.5) * Math.min(1, k * 10 + 0.4), { radial: 6, segs: 20, noise: 0.15 }), bone);
    }
  }
  // vertebrae ridge with short spines
  for (let i = 0; i < 26; i++) {
    const u = 0.03 + i / 26 * 0.92; frame(u);
    const r = spineR(u), top = c.clone().addScaledVector(up, r * 0.92);
    B.add(displace(new THREE.IcosahedronGeometry(1, 1), 0.2, 3, i), bone, top.x, top.y, top.z, 0, 0, 0, r * 0.4, r * 0.38, r * 0.5);
    if (i % 2 === 0) { const tip = top.clone().addScaledVector(up, 70 + (i * 37) % 70).addScaledVector(tan, -40); B.add(organTube([top, top.clone().lerp(tip, 0.5).addScaledVector(up, 10), tip], (k) => 12 * (1 - k) + 0.6, { radial: 5, segs: 8 }), bone); }
  }
  // pelvis and shoulder girdle
  B.add(displace(new THREE.IcosahedronGeometry(1, 3), 0.2, 2.2, 3.3), mat, 100, -40, 0, 0, 0, 0.2, 150, 90, 190);
  for (const sz of [-1, 1]) {
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.18, 2, sz * 5), bone, -150, 410, sz * 110, 0.3 * sz, 0, -0.4, 130, 28, 95); // shoulder blades
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.15, 2, sz * 7), mat, -170, 385, sz * 165, 0, 0, 0, 70, 80, 70);
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.15, 2, sz * 9), mat, -40, 215, sz * 150, 0, 0, 0, 55, 60, 55);
    B.add(displace(new THREE.IcosahedronGeometry(1, 2), 0.15, 2, sz * 11), mat, 90, 15, sz * 125, 0, 0, 0, 70, 75, 70);
  }
  B.flush(body, { cast: false, receive: false });

  // tendrils: long strands hanging from the belly and between the ribs
  const tenGeos = [0, 1, 2].map((k) => {
    const pts = [];
    for (let j = 0; j <= 6; j++) pts.push(V3(Math.sin(j * 1.3 + k) * 0.04, -j / 6, Math.cos(j * 0.9 + k * 2) * 0.04));
    return organTube(pts, (u) => 0.022 * (1 - u * 0.85) * (1 + Math.sin(u * 40 + k) * 0.12), { radial: 6, segs: 18 });
  });
  const tendrils = [];
  for (let i = 0; i < 14; i++) {
    const m = new THREE.Mesh(tenGeos[i % 3], mat); m.scale.setScalar(220 + (i * 71) % 330);
    const a = i * 2.39; m.position.set(-60 + Math.cos(a) * 120, 120 + (i % 4) * 30, Math.sin(a) * 150);
    body.add(m); tendrils.push({ m, ph: i * 0.7 });
  }
  // a faint light inside the empty chest
  const N = 220, ppos = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) { const a = Math.random() * 6.28, r = Math.random() * 150; ppos.set([-60 + Math.cos(a) * r, 340 - Math.random() * 280, Math.sin(a) * r], i * 3); }
  const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(ppos, 3));
  const lights = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xbfe6ff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.7 }));
  body.add(lights);

  // --------------------------------------------------------------- limbs --
  // six arms; every one ends in a hand with five long fingers
  const segGeo = [boneSeg(1, 0.055, 0.04, { knob: 1.4, noise: 0.1, seed: 1, bulge: 0.18 }), boneSeg(1, 0.045, 0.03, { knob: 1.4, noise: 0.1, seed: 2, bulge: 0.15, bulgeAt: 0.2 })];
  const fingerGeo = boneSeg(1, 0.13, 0.09, { knob: 1.3, noise: 0.08, seed: 4, bulge: 0.1 });
  const jointGeo = displace(new THREE.IcosahedronGeometry(1, 2), 0.16, 2.5, 7);
  function makeHand(scale) {
    const h = new THREE.Group();
    const palm = new THREE.Mesh(displace(new THREE.SphereGeometry(1, 14, 10), 0.08, 3, 2), mat);
    palm.scale.set(60 * scale, 22 * scale, 75 * scale); palm.position.z = 55 * scale; h.add(palm);
    const fingers = [];
    const defs = [[-48, 0.95, -0.25], [-16, 1.08, -0.08], [16, 1.05, 0.08], [46, 0.9, 0.24], [-62, 0.65, -1.1]];
    for (const [x, len, splay] of defs) {
      const thumb = x === -62;
      const f = { joints: [] };
      let parent = new THREE.Group(); parent.position.set(x * scale, 0, (thumb ? 40 : 115) * scale); parent.rotation.y = splay; h.add(parent);
      const segL = [70, 58, 46].map((l) => l * len * scale);
      for (let k = 0; k < 3; k++) {
        const j = new THREE.Group(); parent.add(j);
        const m = new THREE.Mesh(fingerGeo, k === 2 ? bone : mat); m.scale.set(segL[k] * 0.9, segL[k], segL[k] * 0.9); m.rotation.x = Math.PI / 2; j.add(m);
        const kn = new THREE.Mesh(jointGeo, mat); kn.scale.setScalar(segL[k] * 0.16); j.add(kn);
        f.joints.push(j);
        const next = new THREE.Group(); next.position.z = segL[k]; j.add(next); parent = next;
      }
      // a nail like a shard of bone
      const nail = new THREE.Mesh(new THREE.ConeGeometry(9 * scale, 34 * scale, 5), bone); nail.rotation.x = Math.PI / 2; nail.position.z = 10 * scale; parent.add(nail);
      f.thumb = thumb; fingers.push(f);
    }
    h.userData.fingers = fingers;
    return h;
  }
  // planted: knuckles arched high, fingertips digging in, like a spider's foot.
  // gripping: every joint closes.
  const curlHand = (h, curl, spread = 0, arch = 0) => {
    for (const f of h.userData.fingers) f.joints.forEach((j, k) => {
      j.rotation.x = (k === 0 ? -arch * 0.9 : arch * 0.75) + curl * (k === 0 ? 0.7 : 1.0) * (f.thumb ? 0.8 : 1);
      j.rotation.y = k === 0 ? spread * (f.thumb ? 0 : 1) : 0;
    });
  };
  // shoulder (body space), resting hand (root space), lengths, elbow pole
  const limbDefs = [
    [V3(-170, 385, 165), V3(-720, 0, 560), 780, 800, V3(-0.2, 1, 0.6)],
    [V3(-170, 385, -165), V3(-720, 0, -560), 780, 800, V3(-0.2, 1, -0.6)],
    [V3(-40, 215, 150), V3(-120, 0, 860), 720, 720, V3(0, 1, 0.8)],
    [V3(-40, 215, -150), V3(-120, 0, -860), 720, 720, V3(0, 1, -0.8)],
    [V3(90, 15, 125), V3(620, 0, 600), 640, 650, V3(0.5, 1, 0.5)],
    [V3(90, 15, -125), V3(620, 0, -600), 640, 650, V3(0.5, 1, -0.5)],
  ];
  const limbs = limbDefs.map(([sh, rest, L1, L2, pole], i) => {
    const segs = segGeo.map((gg) => { const m = new THREE.Mesh(gg, mat); root.add(m); return m; });
    const elbow = new THREE.Mesh(jointGeo, bone); elbow.scale.setScalar(52); root.add(elbow);
    const hand = makeHand(i < 2 ? 1.5 : 1.25); root.add(hand);
    curlHand(hand, 0, 0, 1);
    return { sh, rest, L1, L2, pole: pole.normalize(), segs, elbow, hand, phase: i * 1.7, side: Math.sign(sh.z) };
  });

  // ---------------------------------------------------------------- head --
  const R0 = 170;
  const neckPivot = new THREE.Group(); neckPivot.position.set(-200, 430, 0); body.add(neckPivot);
  const neckGeo = organTube([V3(0, 0, 0), V3(-90, 60, 0), V3(-170, 110, 0)], (u) => 70 - u * 15, { radial: 12, segs: 16, noise: 0.15 });
  neckPivot.add(new THREE.Mesh(neckGeo, mat));
  const head = new THREE.Group(); head.position.set(-230, 140, 0); neckPivot.add(head);
  const face = new THREE.Group(); face.rotation.y = -Math.PI / 2; head.add(face); // modelled facing +z
  const headGeo = displace(new THREE.SphereGeometry(1, 72, 54), 1, 1, 0, (x, y, z) => {
    const ax = Math.abs(x), fz = clamp((z - 0.35) * 2, 0, 1);
    let d = 0;
    d += 0.1 * g(y - 0.33, 0.07) * (ax < 0.62 ? 1 : 0) * fz;                        // brow
    d -= 0.26 * g(Math.hypot(ax - 0.31, y - 0.13, z - 0.86), 0.17);               // sockets, deep
    d += 0.2 * g(x, 0.065) * g(y + 0.02, 0.17) * fz;                              // nose
    d += 0.05 * g(x, 0.09) * g(y + 0.18, 0.05) * fz;                              // nose tip
    d += 0.11 * g(Math.hypot(ax - 0.5, y + 0.05, z - 0.7), 0.13);                 // cheekbones
    d -= 0.15 * g(Math.hypot(ax - 0.42, y + 0.34, z - 0.68), 0.15);               // sunken cheeks
    d -= 0.08 * g(y + 0.46 - ax * ax * 0.25, 0.03) * (ax < 0.7 ? 1 : 0) * fz;     // the mouth: ear to ear, corners turned up
    d += 0.03 * g(y + 0.41, 0.03) * (ax < 0.6 ? 1 : 0) * fz;                      // upper lip
    d += 0.06 * g(Math.hypot(x, y + 0.8, z - 0.55), 0.2);                         // chin
    d -= 0.06 * g(Math.hypot(ax - 0.76, y - 0.2, z - 0.4), 0.2);                  // temples
    d += 0.08 * Math.max(0, y - 0.5) * (1 + fbm3(x * 3, y * 3, z * 3, 2));        // a high, lumpy crown
    return d + fbm3(x * 9, y * 9, z * 9, 2) * 0.012;
  });
  // a skull's taper toward the jaw; then shade it: dark sockets, nostrils,
  // creases and the line of the mouth, so the face reads at a kilometre
  {
    const p = headGeo.attributes.position, col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const r = Math.hypot(x, y, z), ux = x / r, uy = y / r, uz = z / r, ax = Math.abs(ux);
      x *= 1 - 0.24 * Math.max(0, -uy) + 0.05 * g(uy + 0.05, 0.2);
      p.setXYZ(i, x, y, z);
      let v = 1;
      v -= 0.85 * g(Math.hypot(ax - 0.31, uy - 0.13, uz - 0.86), 0.17);          // sockets
      v -= 0.6 * g(Math.hypot(ax - 0.06, uy + 0.2, uz - 0.95), 0.05);             // nostrils
      v -= 0.5 * g(uy + 0.46 - ax * ax * 0.25, 0.045) * (ax < 0.72 ? 1 : 0) * (uz > 0.3 ? 1 : 0); // mouth line
      v -= 0.35 * g(Math.hypot(ax - 0.42, uy + 0.34, uz - 0.68), 0.12);          // hollow cheeks
      v -= 0.25 * g(Math.hypot(ax - 0.2, uy + 0.15, uz - 0.85), 0.06);           // nasolabial folds
      v = Math.max(0.08, v) * (0.92 + fbm3(ux * 6, uy * 6, uz * 6, 2) * 0.15);
      col.set([v, v * 0.97, v * 0.93], i * 3);
    }
    headGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    headGeo.computeVertexNormals();
  }
  headGeo.scale(0.78 * R0, 1.18 * R0, 0.95 * R0);
  pale.vertexColors = true;
  face.add(new THREE.Mesh(headGeo, pale));
  // where the skin is, so the teeth can sit in it
  const surfZ = (x, y) => 0.95 * R0 * Math.sqrt(Math.max(0.02, 1 - (x / (0.78 * R0 * (1 - 0.24 * Math.max(0, -y / (1.18 * R0))))) ** 2 - (y / (1.18 * R0)) ** 2));
  // eyes: two great human eyes in the sockets, and more opening above them
  const eyes = [];
  const lidGeo = new THREE.TorusGeometry(1, 0.32, 8, 20);
  const mkEye = (x, y, z, r, delay, slit) => {
    const eg = new THREE.Group(); eg.position.set(x, y, z);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    eg.add(ball);
    const iris = new THREE.Mesh(new THREE.RingGeometry(r * 0.2, r * 0.36, 24), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    iris.position.z = r * 0.97; eg.add(iris);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(r * 0.14, 16), black); pupil.position.z = r * 0.99;
    if (slit) pupil.scale.set(0.35, 1.5, 1);
    eg.add(pupil);
    eg.scale.y = 0.04; face.add(eg);
    const lid = new THREE.Mesh(lidGeo, pale); lid.scale.set(r * 1.08, r * 0.85, r * 0.9); lid.position.set(x, y, z + r * 0.15); face.add(lid);
    eyes.push({ g: eg, ball, iris, pupil, delay, r });
  };
  mkEye(-0.31 * 0.78 * R0, 0.12 * 1.18 * R0, 0.68 * 0.95 * R0, 0.13 * R0, 0.4);
  mkEye(0.31 * 0.78 * R0, 0.12 * 1.18 * R0, 0.68 * 0.95 * R0, 0.13 * R0, 0.6);
  [[-0.14, 0.45, 0.78, 0.045], [0.16, 0.5, 0.76, 0.04], [0.0, 0.62, 0.7, 0.05], [-0.38, 0.4, 0.66, 0.035], [0.4, 0.38, 0.66, 0.035],
    [-0.52, 0.05, 0.6, 0.03], [0.55, 0.0, 0.6, 0.03], [-0.25, 0.72, 0.58, 0.03], [0.28, 0.75, 0.56, 0.032]].forEach(([x, y, z, r], i) => {
    mkEye(x * 0.78 * R0, y * 1.18 * R0, z * 0.95 * R0 + r * R0 * 0.4, r * R0, 1.6 + i * 0.35, true);
  });
  // the mouth: a black split that opens; rows of flat human teeth
  // the mouth: no lips, just a grin of flat human teeth that runs almost ear
  // to ear, corners turned up. Behind it, black. It can open very wide.
  const MY = -0.46 * 1.18 * R0;
  const mouth = new THREE.Group(); mouth.position.set(0, MY, 0); face.add(mouth);
  const mpts = [];
  for (let i = 0; i <= 24; i++) { const u = i / 24 - 0.5, x = u * 1.0 * R0, y = (u * u) * 0.25 * 1.18 * R0 * 0.9; mpts.push(V3(x, y, surfZ(x, MY + y) - 0.03 * R0)); }
  const gape = new THREE.Mesh(organTube(mpts, (u) => 0.035 * R0 * Math.sin(Math.max(0.05, u) * Math.PI) ** 0.4, { radial: 10, segs: 40, flat: 1 }), black);
  mouth.add(gape);
  const toothGeo = displace(new THREE.BoxGeometry(1, 1.25, 0.6, 2, 2, 1), 0.08, 3, 3);
  const upper = new THREE.Group(), lower = new THREE.Group(); mouth.add(upper, lower);
  const TB = new Batch(), LB = new Batch();
  for (let i = 0; i < 26; i++) {
    const u = (i / 25 - 0.5), x = u * 0.94 * R0, y = (u * u) * 0.25 * 1.18 * R0 * 0.9, w = (0.042 - Math.abs(u) * 0.022) * R0;
    const z = surfZ(x, MY + y) - w * 0.15, ry = Math.atan2(x / (0.78 * R0), 1.6);
    TB.add(toothGeo, tooth, x, y + w * 0.62, z, 0, ry, 0, w, w * (1.15 + (i % 3) * 0.1), w * 0.6);
    LB.add(toothGeo, tooth, x, y - w * 0.62, z, 0, ry, 0, w * 0.95, w * 1.05, w * 0.6);
  }
  TB.flush(upper, { cast: false, receive: false }); LB.flush(lower, { cast: false, receive: false });
  // the halo: a broken ring of bone shards turning slowly behind the head
  const halo = new THREE.Group(); halo.position.set(-30, 60, 0); halo.rotation.set(0.35, 0, Math.PI / 2 - 0.2); head.add(halo);
  {
    const HB = new Batch();
    const shard = displace(new THREE.OctahedronGeometry(1, 1), 0.2, 3, 2);
    for (let i = 0; i < 46; i++) {
      const a = i / 46 * Math.PI * 2;
      if (Math.sin(a * 3 + 1) > 0.82) continue;
      const r = 330 + Math.sin(i * 7.1) * 25;
      HB.add(shard, bone, Math.cos(a) * r, Math.sin(i * 3.3) * 20, Math.sin(a) * r, Math.random(), -a, Math.random(), 12, 45 + (i * 37) % 60, 12);
    }
    HB.flush(halo, { cast: false, receive: false });
  }

  // ---------------------------------------------------------------- crust --
  // the rock it carries on its back while it crawls up out of the basin
  const crustMat = addRim(new THREE.MeshLambertMaterial({ color: 0x4a4744, map: darkTex, fog: false }), 0x6a7488, 0.22, 3.0);
  const crustGeo = displace(new THREE.IcosahedronGeometry(1, 4), 1, 1, 0, (x, y, z) => {
    const ridge = 1 - Math.abs(fbm3(x * 1.6 + 4, y * 1.6, z * 1.6, 4)) * 2;
    const peaks = Math.max(0, fbm3(x * 1.1 + 9, 0, z * 1.1, 3)) * 0.9 * Math.max(0, y);
    return ridge * 0.2 + peaks + fbm3(x * 5, y * 5, z * 5, 2) * 0.06 - Math.max(0, -y) * 0.6;
  });
  crustGeo.scale(760, 320, 680);
  const crust = new THREE.Mesh(crustGeo, crustMat); crust.position.set(-60, 160, 0); body.add(crust);

  // ------------------------------------------------------------ animation --
  const tA = V3(0, 0, 0), tB = V3(0, 0, 0), tC = V3(0, 0, 0), tD = V3(0, 0, 0), tE = V3(0, 0, 0), tP = V3(0, 0, 0);
  const placeSeg = (m, a, b) => { tD.subVectors(b, a); const len = tD.length(); m.position.copy(a); m.quaternion.setFromUnitVectors(_Y, tD.normalize()); m.scale.setScalar(len); };
  const solve = (S, F, L1, L2, pole, out) => {
    tD.subVectors(F, S); let dist = tD.length();
    const maxD = (L1 + L2) * 0.995;
    if (dist > maxD) { tD.multiplyScalar(maxD / dist); F.copy(S).add(tD); dist = maxD; }
    tD.normalize();
    const a = (L1 * L1 - L2 * L2 + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
    tE.copy(pole).addScaledVector(tD, -pole.dot(tD)).normalize();
    return out.copy(S).addScaledVector(tD, a).addScaledVector(tE, h);
  };
  const _m = new THREE.Matrix4(), _x = V3(0, 0, 0), _z = V3(0, 0, 0), _yy = V3(0, 0, 0), _w = V3(0, 0, 0);
  const orientHand = (hand, fwd, upv) => {
    _z.copy(fwd).normalize(); _x.crossVectors(upv, _z).normalize(); _yy.crossVectors(_z, _x);
    _m.makeBasis(_x, _yy, _z); hand.quaternion.setFromRotationMatrix(_m);
  };
  const C = {
    root, body, head, neckPivot, eyes, halo, crust, BODY_Y, mouth, limbs,
    glow: 1, crouch: 0, lift: 1, open: 0, smile: 0, lookAt: null, lookK: 0,
    reach: { target: null, k: 0, grip: 0 },
    _yaw: 0, _pitch: 0,
    update(t, dt = 0.016) {
      const cr = C.crouch;
      body.position.y = BODY_Y - 560 * cr + Math.sin(t * 0.25) * 10;
      body.rotation.z = -0.12 * cr + Math.sin(t * 0.18) * 0.02; // nose down when crouched
      halo.rotation.y = t * 0.03;
      mat.emissiveIntensity = (0.16 + Math.max(0, Math.sin(t * 0.9)) ** 8 * 0.45) * C.glow;
      pale.emissiveIntensity = 0.1 * C.glow;
      lights.material.opacity = (0.45 + Math.sin(t * 2.1) * 0.25) * C.glow; lights.visible = C.glow > 0.05;
      body.updateMatrix(); root.updateMatrixWorld(true);
      // limbs: slow, heavy, one hand at a time shifting its weight
      limbs.forEach((L, i) => {
        tA.copy(L.sh).applyMatrix4(body.matrix);
        const lift = Math.max(0, Math.sin(t * 0.12 + L.phase) - 0.85) * 6;
        tB.copy(L.rest).multiplyScalar(1 + 0.22 * cr); tB.y += 70 + lift * 60;
        let reaching = 0;
        if (i === 0 && C.reach.k > 0 && C.reach.target) {
          reaching = C.reach.k;
          tC.copy(C.reach.target); root.worldToLocal(tC);
          tB.lerp(tC, reaching);
        }
        // crouched, the elbows fold out sideways instead of up, so nothing breaks the ridge line
        tP.copy(L.pole); tP.y -= 1.5 * cr; tP.x *= 1 + cr; tP.z *= 1 + cr; tP.normalize();
        solve(tA, tB, L.L1, L.L2, tP, tC);
        placeSeg(L.segs[0], tA, tC); placeSeg(L.segs[1], tC, tB);
        L.elbow.position.copy(tC);
        L.hand.position.copy(tB);
        // planted: fingers forward and away from the body, palm down
        tP.set(tB.x - tA.x, 0, tB.z - tA.z).normalize();
        if (reaching > 0) {
          // reaching: the palm turns toward what it wants
          _w.subVectors(tB, tC).normalize();
          tP.lerp(_w, reaching).normalize();
          orientHand(L.hand, tP, _yy.set(0, 1, 0).lerp(V3(-_w.x, 0.2, -_w.z), reaching * 0.6).normalize());
          curlHand(L.hand, 0.05 + C.reach.grip * 1.3, (1 - C.reach.grip) * 0.25 * reaching, (1 - reaching) * 1);
        } else {
          orientHand(L.hand, tP, _yy.set(0, 1, 0));
          curlHand(L.hand, lift * 0.1, 0, 1 - lift * 0.3);
        }
      });
      // head: hanging low, or lifted and turning toward what it's watching
      let yaw = 0, pitch = 1.05 * (1 - C.lift) + 0.15;
      if (C.lookAt && C.lookK > 0) {
        neckPivot.updateMatrixWorld(true);
        tC.copy(C.lookAt); neckPivot.parent.worldToLocal(tC); tC.sub(neckPivot.position);
        const ty = clamp(Math.atan2(tC.z, -tC.x), -1.1, 1.1);
        const tp = clamp(Math.atan2(-tC.y, Math.hypot(tC.x, tC.z)) - 0.35, -0.6, 1.2);
        yaw += ty * C.lookK; pitch += (tp - pitch) * C.lookK;
      }
      const k = Math.min(1, dt * 1.2);
      C._yaw += (yaw - C._yaw) * k; C._pitch += (pitch - C._pitch) * k;
      neckPivot.rotation.set(0, C._yaw, C._pitch + Math.sin(t * 0.3) * 0.02);
      head.rotation.set(Math.sin(t * 0.21) * 0.04 + C.smile * 0.12, 0, 0); // a slow, curious tilt
      // the mouth
      const op = Math.max(C.smile * 0.25, C.open);
      gape.scale.y = 1 + op * 9; gape.position.y = -op * 0.12 * R0;
      upper.position.y = op * 0.03 * R0; lower.position.y = -op * 0.3 * R0;
      for (const T of tendrils) { T.m.rotation.x = Math.sin(t * 0.3 + T.ph) * 0.14; T.m.rotation.z = Math.cos(t * 0.23 + T.ph) * 0.14; }
    },
    setEyes(open, t = 0) {
      for (const e of eyes) {
        const k = clamp((open * 6 - e.delay) / 1.2, 0, 1);
        e.g.scale.y = 0.04 + k * 0.62; // almond: the lids never fully part
        const pulse = 0.88 + Math.sin(t * 3 + e.delay * 4) * 0.12;
        // wet black, with a pale ring that catches what little light there is
        e.ball.material.color.setRGB(0.03 + k * 0.05, 0.03 + k * 0.045, 0.025 + k * 0.04);
        e.iris.material.color.setRGB((0.1 + k * 0.75) * pulse, (0.1 + k * 0.72) * pulse, (0.08 + k * 0.6) * pulse);
      }
    },
    headWorld(out) { head.updateMatrixWorld(true); return head.getWorldPosition(out); },
    handWorld(out) { return out.copy(limbs[0].hand.position).applyMatrix4(root.matrixWorld); },
  };
  C.update(0);
  C.setEyes(0);
  return C;
}
