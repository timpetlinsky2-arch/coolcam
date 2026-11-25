// Things that should not be on the Moon: crawlers, watchers, the colossus.
// Also the Artemis Relief lander for the ending.
import * as THREE from 'three';
import { placeBetween, fbm } from './world.js';

const SKIN = new THREE.MeshLambertMaterial({ color: 0xd6d0c6, emissive: 0x1c1814 });
const skin = SKIN;
export const SHADOW_SKIN = new THREE.MeshBasicMaterial({ color: 0x030303 });
const skinDark = new THREE.MeshLambertMaterial({ color: 0x2a2622 });
const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 6);

function limbSeg(r, parent, mat = skin) {
  const m = new THREE.Mesh(unitCyl, mat);
  m.scale.set(r, 1, r);
  m.castShadow = true;
  parent.add(m);
  return m;
}

// Pale, eyeless, too-long limbs. `tall` builds an upright watcher instead.
export function makeCrawler(tall = false, skin = SKIN) {
  const root = new THREE.Group();
  const body = new THREE.Group(); root.add(body);
  const parts = {};
  if (!tall) {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.9, 4, 8), skin);
    torso.rotation.x = Math.PI / 2 - 0.5; torso.position.set(0, 1.25, 0.05); torso.castShadow = true;
    body.add(torso);
    // spine ridges
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), skin);
      s.position.set(0, 1.0 + i * 0.1, -0.35 + i * 0.13); body.add(s);
    }
    const head = new THREE.Group(); head.position.set(0, 1.62, 0.62); body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), skin);
    skull.scale.set(0.85, 1.25, 1.2); head.add(skull);
    const mouth = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.22, 0.02), skinDark);
    mouth.position.set(0, -0.05, 0.2); head.add(mouth);
    parts.head = head;
    parts.mouth = mouth;
  } else {
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.5, 4, 8), skin);
    torso.position.set(0, 2.6, 0); torso.castShadow = true; body.add(torso);
    const head = new THREE.Group(); head.position.set(0, 3.75, 0.05); body.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), skin);
    skull.scale.set(0.8, 1.5, 1); head.add(skull);
    head.rotation.z = 0.35;
    parts.head = head;
  }
  // limbs: [shoulder pos, upper len, lower len, base angle]
  const defs = tall
    ? [[[-0.22, 3.25, 0], 1.3, 1.4, 0.05], [[0.22, 3.25, 0], 1.3, 1.4, -0.05], [[-0.12, 1.9, 0], 1.0, 1.0, 0], [[0.12, 1.9, 0], 1.0, 1.0, 0]]
    : [[[-0.2, 1.45, 0.45], 0.95, 1.1, 0.9], [[0.2, 1.45, 0.45], 0.95, 1.1, 0.9], [[-0.18, 1.1, -0.35], 0.75, 0.85, -0.4], [[0.18, 1.1, -0.35], 0.75, 0.85, -0.4]];
  parts.limbs = defs.map(([p, l1, l2, base], i) => {
    const shoulder = new THREE.Group(); shoulder.position.set(...p); body.add(shoulder);
    const up = limbSeg(i < 2 ? 0.045 : 0.055, shoulder, skin);
    up.scale.y = l1; up.position.y = -l1 / 2;
    const elbow = new THREE.Group(); elbow.position.y = -l1; shoulder.add(elbow);
    const lo = limbSeg(0.035, elbow, skin);
    lo.scale.y = l2; lo.position.y = -l2 / 2;
    // long fingers
    for (let f = 0; f < 3; f++) {
      const fi = limbSeg(0.012, elbow, skin);
      fi.castShadow = false;
      fi.scale.y = 0.28; fi.position.set((f - 1) * 0.05, -l2 - 0.12, 0.04);
      fi.rotation.x = 0.4;
    }
    return { shoulder, elbow, base, side: p[0] < 0 ? -1 : 1, front: i < 2 };
  });
  root.userData = { parts, tall, body };
  return root;
}

export function animateCrawler(c, t, moving, speed = 1) {
  const { parts, tall, body } = c.userData;
  const ph = t * (moving ? 7 * speed : 1.2);
  parts.limbs.forEach((l, i) => {
    const off = (i % 2 === 0 ? 0 : Math.PI) + (l.front ? 0 : Math.PI);
    const sw = moving ? Math.sin(ph + off) * 0.7 : Math.sin(ph * 0.5 + i) * 0.04;
    if (tall) {
      l.shoulder.rotation.x = l.base + sw * 0.6;
      l.shoulder.rotation.z = l.side * (l.front ? 0.08 : 0.02);
      l.elbow.rotation.x = l.front ? -0.2 : 0.1 + Math.max(0, -sw) * 0.6;
    } else {
      l.shoulder.rotation.x = l.base + sw;
      l.shoulder.rotation.z = l.side * 0.25;
      l.elbow.rotation.x = l.front ? -1.4 + Math.max(0, sw) * 0.8 : 1.2 + Math.max(0, -sw) * 0.7;
    }
  });
  body.position.y = moving ? Math.abs(Math.sin(ph)) * 0.12 : Math.sin(t * 0.8) * 0.02;
  // head twitch
  const tw = Math.sin(t * 13.7) * Math.sin(t * 3.1) > 0.92 ? (Math.random() - 0.5) * 0.9 : 0;
  parts.head.rotation.y = tw + Math.sin(t * 0.7) * 0.15;
  if (!tall) parts.head.rotation.z = Math.sin(t * 0.5) * 0.4 + tw * 0.5;
}

// The player's own suited body: only security cameras ever see it.
export function makeAstronaut() {
  const g = new THREE.Group();
  const suit = new THREE.MeshLambertMaterial({ color: 0xe6e2da });
  const dark = new THREE.MeshLambertMaterial({ color: 0x3a3a3a });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); g.add(m); return m; };
  add(new THREE.CapsuleGeometry(0.26, 0.55, 4, 8), suit, 0, 1.2, 0);
  add(new THREE.BoxGeometry(0.5, 0.6, 0.25), suit, 0, 1.3, 0.25);
  add(new THREE.SphereGeometry(0.2, 10, 8), suit, 0, 1.72, 0);
  add(new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0xb8902e }), 0, 1.72, -0.08).rotation.y = Math.PI;
  for (const x of [-0.13, 0.13]) add(new THREE.CapsuleGeometry(0.1, 0.55, 4, 6), suit, x, 0.45, 0);
  for (const x of [-0.34, 0.34]) add(new THREE.CapsuleGeometry(0.08, 0.5, 4, 6), suit, x, 1.15, 0);
  add(new THREE.BoxGeometry(0.3, 0.12, 0.12), dark, 0, 1.0, -0.22);
  return g;
}

// ----------------------------------------------------------- colossus ----
export function makeColossus() {
  const root = new THREE.Group();
  const mat = new THREE.MeshLambertMaterial({ color: 0x9a948a, fog: false, emissive: 0x141210 });
  const matDark = new THREE.MeshLambertMaterial({ color: 0x4a4540, fog: false, emissive: 0x060404 });
  const lump = (r, detail, seedOff) => {
    const g = new THREE.IcosahedronGeometry(r, detail);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      const n = 1 + fbm(v.x * 0.012 + seedOff, v.y * 0.012 + v.z * 0.01, 3) * 0.5;
      v.multiplyScalar(n); p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const BODY_Y = 760;
  const body = new THREE.Group(); body.position.y = BODY_Y; root.add(body);
  const core = new THREE.Mesh(lump(240, 3, 1.7), mat); core.scale.set(1.15, 0.8, 1.0); body.add(core);
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2;
    const m = new THREE.Mesh(lump(80 + (i * 37) % 70, 2, i * 3.1), i % 2 ? mat : matDark);
    m.position.set(Math.cos(a) * 200, 60 + Math.sin(i * 2.3) * 90, Math.sin(a) * 180);
    body.add(m);
  }
  // crown of spines
  for (let i = 0; i < 14; i++) {
    const a = i / 14 * Math.PI * 2;
    const s = new THREE.Mesh(new THREE.ConeGeometry(18, 260 + (i * 53) % 160, 5), matDark);
    s.position.set(Math.cos(a) * 140, 200, Math.sin(a) * 120);
    s.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    body.add(s);
  }
  // face (toward -X) with eye cluster
  const face = new THREE.Group(); face.position.set(-255, -30, 0); body.add(face);
  const eyes = [];
  const eyeMat = () => new THREE.MeshBasicMaterial({ color: 0x000000, fog: false });
  for (let i = 0; i < 17; i++) {
    const r = i === 0 ? 34 : 8 + ((i * 29) % 16);
    const a = i * 2.4, rad = i === 0 ? 0 : 30 + i * 9;
    const eg = new THREE.Group();
    eg.position.set(-10, Math.sin(a) * rad * 0.8 + 10, Math.cos(a) * rad);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), eyeMat());
    eg.add(ball);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(r * 0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
    pupil.position.x = -r * 0.75; pupil.scale.set(0.3, 1.4, 0.6); eg.add(pupil);
    eg.scale.y = 0.05;
    face.add(eg);
    eyes.push({ g: eg, ball, delay: i === 0 ? 1.5 : i * 0.25 + Math.random() * 0.6 });
  }
  // maw: vertical slit lined with teeth
  const maw = new THREE.Mesh(new THREE.BoxGeometry(10, 220, 40), new THREE.MeshBasicMaterial({ color: 0x000000, fog: false }));
  maw.position.set(-5, -140, 0); face.add(maw);
  for (let i = 0; i < 12; i++) {
    const tth = new THREE.Mesh(new THREE.ConeGeometry(6, 30, 4), new THREE.MeshLambertMaterial({ color: 0xd8d0bc, fog: false }));
    tth.position.set(-8, -60 - i * 15, (i % 2 ? 1 : -1) * 18);
    tth.rotation.x = (i % 2 ? 1 : -1) * Math.PI / 2;
    face.add(tth);
  }

  // legs: hip on body -> knee high & outward -> foot on ground
  const legs = [];
  const legMat = mat;
  for (let i = 0; i < 8; i++) {
    const a = i / 8 * Math.PI * 2 + 0.2;
    const s1 = new THREE.Mesh(new THREE.CylinderGeometry(14, 22, 1, 6), legMat);
    const s2 = new THREE.Mesh(new THREE.CylinderGeometry(4, 14, 1, 6), legMat);
    root.add(s1, s2);
    legs.push({ a, s1, s2, phase: i * 0.785, reach: 560 + (i % 3) * 70 });
  }
  // dangling tendrils
  const tendrils = [];
  for (let i = 0; i < 22; i++) {
    const len = 260 + (i * 71) % 300;
    const g = new THREE.ConeGeometry(7, len, 5); g.translate(0, -len / 2, 0);
    const m = new THREE.Mesh(g, i % 3 ? mat : matDark);
    const a = i * 2.39, r = 60 + (i * 13) % 160;
    m.position.set(Math.cos(a) * r, -150, Math.sin(a) * r);
    body.add(m);
    tendrils.push({ m, ph: i * 0.7 });
  }

  // the arm that swats the relief ship (chain of spheres along a curve)
  const arm = new THREE.Group(); arm.visible = false; root.add(arm);
  const armSegs = [];
  const armGeo = new THREE.SphereGeometry(1, 10, 7);
  for (let i = 0; i < 90; i++) {
    const r = 55 - i * 0.48;
    const m = new THREE.Mesh(armGeo, i % 6 === 0 ? matDark : mat);
    m.scale.setScalar(Math.max(10, r));
    arm.add(m); armSegs.push(m);
  }
  const armCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]);

  const tmpA = new THREE.Vector3(), tmpB = new THREE.Vector3(), tmpC = new THREE.Vector3();
  const C = {
    root, eyes, body, legs, tendrils, arm, BODY_Y,
    eyeOpen: 0,
    update(t, terrainY) {
      body.position.y = BODY_Y + Math.sin(t * 0.25) * 12;
      body.rotation.z = Math.sin(t * 0.18) * 0.03;
      for (const L of legs) {
        const step = Math.sin(t * 0.16 + L.phase);
        tmpA.set(Math.cos(L.a) * 160, body.position.y - 40, Math.sin(L.a) * 150);
        tmpC.set(Math.cos(L.a) * L.reach + Math.max(0, step) * 60 * Math.cos(L.a + 1.2), Math.max(0, step) * 50, Math.sin(L.a) * L.reach);
        tmpB.copy(tmpA).lerp(tmpC, 0.45); tmpB.y = body.position.y + 230 + step * 30;
        tmpB.x += Math.cos(L.a) * 160; tmpB.z += Math.sin(L.a) * 160;
        if (terrainY) tmpC.y += terrainY(L.a) || 0;
        placeBetween(L.s1, tmpA, tmpB);
        placeBetween(L.s2, tmpB, tmpC);
      }
      for (const T of tendrils) {
        T.m.rotation.x = Math.sin(t * 0.3 + T.ph) * 0.12;
        T.m.rotation.z = Math.cos(t * 0.23 + T.ph) * 0.12;
      }
    },
    setEyes(open, t = 0) {
      // open: 0..1 global; individual eyes open staggered
      for (const e of eyes) {
        const k = Math.min(1, Math.max(0, (open * 6 - e.delay) / 1.2));
        e.g.scale.y = 0.05 + k * 0.95;
        const pulse = 0.85 + Math.sin(t * 3 + e.delay * 4) * 0.15;
        e.ball.material.color.setRGB((0.2 + k * 0.85) * pulse, (0.18 + k * 0.7) * pulse, (0.1 + k * 0.35) * pulse);
      }
    },
    // position arm segments along curve start -> mid -> tip (world space), with progress 0..1
    setArm(start, mid1, mid2, tip, progress, t) {
      arm.visible = progress > 0;
      const inv = root.matrixWorld.clone().invert();
      const pts = armCurve.points;
      pts[0].copy(start).applyMatrix4(inv); pts[1].copy(mid1).applyMatrix4(inv);
      pts[2].copy(mid2).applyMatrix4(inv); pts[3].copy(tip).applyMatrix4(inv);
      for (let i = 0; i < armSegs.length; i++) {
        const u = (i / (armSegs.length - 1)) * progress;
        armCurve.getPoint(u, tmpA);
        tmpA.x += Math.sin(t * 2 + i * 0.5) * 6 * (i / armSegs.length);
        tmpA.y += Math.cos(t * 1.7 + i * 0.4) * 6 * (i / armSegs.length);
        armSegs[i].position.copy(tmpA);
      }
    },
  };
  C.setEyes(0);
  return C;
}

// --------------------------------------------------------- relief ship ----
export function makeShip() {
  const g = new THREE.Group();
  const hull = new THREE.MeshLambertMaterial({ color: 0xdedbd4, fog: false });
  const dark = new THREE.MeshLambertMaterial({ color: 0x333333, fog: false });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(3, 3.6, 6, 12), hull); g.add(body);
  const top = new THREE.Mesh(new THREE.ConeGeometry(3, 3.5, 12), hull); top.position.y = 4.75; g.add(top);
  const bell = new THREE.Mesh(new THREE.CylinderGeometry(1, 1.8, 1.6, 10), dark); bell.position.y = -3.8; g.add(bell);
  for (let i = 0; i < 4; i++) {
    const a = i / 4 * Math.PI * 2 + 0.78;
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4.5, 4), dark);
    leg.position.set(Math.cos(a) * 3.8, -3.2, Math.sin(a) * 3.8);
    leg.rotation.set(Math.sin(a) * -0.5, 0, Math.cos(a) * 0.5);
    g.add(leg);
  }
  const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.5, 0.2), new THREE.MeshBasicMaterial({ color: 0xffeeaa, fog: false }));
  win.position.set(0, 2.2, 3.25); g.add(win);
  // engine glow
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const ctx = c.getContext('2d');
  const gr = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,240,1)'); gr.addColorStop(0.3, 'rgba(255,190,90,0.8)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
  ctx.fillStyle = gr; ctx.fillRect(0, 0, 64, 64);
  const glowTex = new THREE.CanvasTexture(c);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  glow.scale.set(22, 22, 1); glow.position.y = -5; g.add(glow);
  const light = new THREE.PointLight(0xffb070, 0, 400, 1.2); light.position.y = -6; g.add(light);
  // blinking nav lights
  const nav = [];
  for (const [x, col] of [[-3.4, 0xff2020], [3.4, 0x20ff40]]) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.3, 6, 4), new THREE.MeshBasicMaterial({ color: col, fog: false }));
    n.position.set(x, 1, 0); g.add(n); nav.push(n);
  }
  g.visible = false;
  return { group: g, glow, light, nav, glowTex };
}
