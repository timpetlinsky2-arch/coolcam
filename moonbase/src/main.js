// SELENE-1 — a found-footage lunar horror game.
import * as THREE from 'three';
import { VHS, PhotoCapture } from './vhs.js';
import { AudioEngine } from './audio.js';
import { buildWorld, terrainHeight, setLayer } from './world.js';
import { displace } from './kit.js';
import { createDevices } from './devices.js';
import { makeCrawler, animateCrawler, makeColossus, makeShip, makeAstronaut, SHADOW_SKIN, GHOST_SKIN } from './creatures.js';
import { DAYS, TASK_LABELS, INTRO_TEXT, ENDING_LINES, CINE_RADIO, RELIEF_DAYS, garble, MIMIC_FIRST, MIMIC_LINES, MIMIC_SEEN, MIMIC_THANKS, NIGHT_OBJ } from './story.js';

const $ = (id) => document.getElementById(id);
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = (t) => t * t * (3 - 2 * t);
const isTouch = matchMedia('(pointer: coarse)').matches || ('ontouchstart' in window && navigator.maxTouchPoints > 0);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};

// ------------------------------------------------------------ renderer ----
const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(1);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.info.autoReset = false;
renderer.domElement.id = 'game';
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x000000);
scene.fog = new THREE.Fog(0x020203, 70, 1300); // lunar night: the dark eats everything past the floodlights

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.1, 9500);
camera.rotation.order = 'YXZ';
scene.add(camera);

const vhs = new VHS(renderer);
const audio = new AudioEngine();
const W = buildWorld(scene);

// flashlight
const flash = new THREE.SpotLight(0xfff4dd, 0, 45, 0.6, 0.7, 1.25);
flash.castShadow = true;
flash.shadow.mapSize.set(512, 512);
flash.shadow.camera.near = 0.3; flash.shadow.camera.far = 42;
flash.shadow.bias = -0.0015; flash.shadow.normalBias = 0.03;
flash.position.set(0, 0, 0);
flash.target.position.set(0, 0, -1);
camera.add(flash, flash.target);

// effect light for explosions (pre-allocated so shaders don't recompile mid-cinematic)
const fxLight = new THREE.PointLight(0xffa860, 0, 900, 1.1);
scene.add(fxLight);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  vhs.setSize(w, h);
}
addEventListener('resize', resize);
resize();

// ------------------------------------------------------------ entities ----
const colossus = makeColossus();
scene.add(colossus.root);
colossus.root.visible = false;
const COL_DIR = V(1, 0, 0.12).normalize();

const ship = makeShip();
scene.add(ship.group);
ship.group.visible = true;
ship.group.position.set(0, -6000, 0);

// real (layer 0) creatures
const crawlers = [];
for (let i = 0; i < 9; i++) {
  const obj = makeCrawler(false);
  obj.visible = false; scene.add(obj);
  crawlers.push({ obj, mode: 'off', pos: V(0, 0, 0), yaw: 0, t: Math.random() * 10, seenT: 0, grace: 0, home: V(), moving: false });
}
const watcher = { obj: makeCrawler(true), mode: 'off', pos: V(), seenT: 0, t: 0 };
watcher.obj.visible = false; scene.add(watcher.obj);
const windowFace = makeCrawler(true);
windowFace.scale.setScalar(1.05); windowFace.visible = false; scene.add(windowFace);

// ghosts: layer 1 only — visible in photos and on camera feeds, never to the naked eye
function ghost(tall, scale = 1, mat = GHOST_SKIN) {
  const o = makeCrawler(tall, mat); o.scale.setScalar(scale); setLayer(o, 1); o.visible = false; scene.add(o);
  animateCrawler(o, Math.random() * 10, false);
  return o;
}
const faceTo = (o, x, z) => { o.rotation.y = Math.atan2(x - o.position.x, z - o.position.z); };
const groundAt = (o, x, z) => o.position.set(x, terrainHeight(x, z), z);

const G_CRATER = ghost(true, 2.2); groundAt(G_CRATER, 3, 114); faceTo(G_CRATER, 8, 76);
const G_SOLAR = ghost(true, 1); groundAt(G_SOLAR, -22.6, -11.6); faceTo(G_SOLAR, -18, -6);
const G_BEHIND = ghost(true, 0.72, SHADOW_SKIN); G_BEHIND.scale.set(1.2, 0.72, 1.2);
const G_LINE = []; for (let i = 0; i < 7; i++) { const o = ghost(true, 1.45); groundAt(o, 52 + (i % 2) * 5, -20 + i * 7.5); faceTo(o, 17, -3); G_LINE.push(o); }
const G_FIELD = []; for (let i = 0; i < 18; i++) {
  const o = ghost(false, 1); const d = 18 + (i * 37) % 70, a = ((i * 53) % 60 - 30) * Math.PI / 180;
  groundAt(o, 17 + Math.cos(a) * d, -3 + Math.sin(a) * d); faceTo(o, 17, -3); G_FIELD.push(o);
}
const G_HAB = []; for (let i = 0; i < 4; i++) { const o = ghost(i % 2 === 0, 1); groundAt(o, 8.2 + (i % 2) * 1.5, -3 + i * 2.2); faceTo(o, 14, 9); G_HAB.push(o); }
const G_EYE = new THREE.Group();
// An eye pressed against camera 4's lens, painted in layers: wet bloodshot
// sclera, a fibrous iris that darts and dilates, then the grey creased skin
// of the lids over it, which blinks. Too close to focus, as a real one would be.
const EYE = {};
{
  const mk = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  let es = 9137; const R = () => { es = (es * 16807) % 2147483647; return es / 2147483647; };
  const vein = (c, x, y, a, len, wd, depth) => {
    c.lineWidth = wd; c.beginPath(); c.moveTo(x, y);
    for (let i = 0; i < len; i++) {
      a += (R() - 0.5) * 0.5; x += Math.cos(a) * 5; y += Math.sin(a) * 5; c.lineTo(x, y);
      if (depth < 3 && R() < 0.09) { c.stroke(); vein(c, x, y, a + (R() - 0.5) * 1.8, len * 0.5, wd * 0.6, depth + 1); c.beginPath(); c.moveTo(x, y); }
    }
    c.stroke();
  };
  // sclera: yellowed, wet, shadowed toward the corners, veins crawling in from the edges
  const sclera = mk(1024, 512, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 40, w / 2, h / 2, w * 0.55);
    g.addColorStop(0, '#e6dcc4'); g.addColorStop(0.6, '#c9b896'); g.addColorStop(1, '#6a5240');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { c.fillStyle = `rgba(${120 + R() * 60},${90 + R() * 40},${70 + R() * 30},${R() * 0.06})`; c.beginPath(); c.arc(R() * w, R() * h, 4 + R() * 30, 0, 7); c.fill(); }
    for (let k = 0; k < 70; k++) {
      const side = R() < 0.5 ? 0 : w, x = side + (side ? -1 : 1) * R() * 120, y = R() * h;
      const a = Math.atan2(h / 2 - y, w / 2 - x) + (R() - 0.5) * 0.8;
      c.strokeStyle = `rgba(${130 + R() * 70},${10 + R() * 25},${15 + R() * 20},${0.35 + R() * 0.5})`;
      vein(c, x, y, a, 30 + R() * 50, 1 + R() * 3.5, 0);
    }
    c.filter = 'blur(1.5px)'; c.drawImage(c.canvas, 0, 0); c.filter = 'none';
  });
  // iris: radial fibres, crypts, a dark limbal ring, collarette, and a pupil drawn separately
  const iris = mk(512, 512, (c, w, h) => {
    const cx = w / 2, cy = h / 2, R0 = w / 2 - 4;
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(cx, cy, 30, cx, cy, R0);
    g.addColorStop(0, '#2c2210'); g.addColorStop(0.3, '#7a6428'); g.addColorStop(0.65, '#a08840'); g.addColorStop(0.9, '#5a4a20'); g.addColorStop(1, '#140f06');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, R0, 0, 7); c.fill();
    for (let k = 0; k < 1400; k++) {
      const a = R() * Math.PI * 2, r0 = 40 + R() * 60, r1 = r0 + 60 + R() * (R0 - r0 - 60);
      c.strokeStyle = R() < 0.5 ? `rgba(230,200,120,${R() * 0.25})` : `rgba(20,12,4,${R() * 0.35})`;
      c.lineWidth = 0.6 + R() * 1.6; c.beginPath();
      c.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      const b = a + (R() - 0.5) * 0.08;
      c.quadraticCurveTo(cx + Math.cos(a + 0.03) * (r0 + r1) / 2, cy + Math.sin(a + 0.03) * (r0 + r1) / 2, cx + Math.cos(b) * r1, cy + Math.sin(b) * r1); c.stroke();
    }
    for (let k = 0; k < 60; k++) { // crypts: little dark pits
      const a = R() * 7, r = 80 + R() * 120;
      c.fillStyle = `rgba(10,6,2,${0.3 + R() * 0.4})`; c.beginPath(); c.ellipse(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3 + R() * 8, 2 + R() * 4, a, 0, 7); c.fill();
    }
    c.strokeStyle = 'rgba(200,170,90,0.35)'; c.lineWidth = 6; c.beginPath();
    for (let i = 0; i <= 64; i++) { const a = i / 64 * Math.PI * 2, r = 92 + Math.sin(a * 9) * 8 + R() * 4; c[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r); } c.stroke();
    c.lineWidth = 14; c.strokeStyle = 'rgba(8,5,2,0.85)'; c.beginPath(); c.arc(cx, cy, R0 - 7, 0, 7); c.stroke();
  });
  const pupilT = mk(256, 256, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, '#000'); g.addColorStop(0.8, '#000'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  // skin: creased, grey, pores; the eye opening is cut out, with a wet rim
  const skinCanvas = (lidOnly) => mk(1024, 512, (c, w, h) => {
    c.fillStyle = '#6e665c'; c.fillRect(0, 0, w, h);
    for (let k = 0; k < 60; k++) { // mottling: blotches, bruising, broken capillaries
      const x = R() * w, y = R() * h, r = 20 + R() * 120, g = c.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, R() < 0.5 ? `rgba(40,30,26,${R() * 0.25})` : `rgba(150,140,125,${R() * 0.18})`); g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (let k = 0; k < 4000; k++) { c.fillStyle = `rgba(${R() < 0.5 ? '20,16,12' : '170,160,145'},${R() * 0.12})`; c.fillRect(R() * w, R() * h, 2 + R() * 3, 2 + R() * 3); }
    // creases that follow the curve of the lids
    for (let k = 0; k < 46; k++) {
      const up = k % 2 ? -1 : 1, off = 30 + R() * 200;
      c.strokeStyle = `rgba(25,18,14,${0.1 + R() * 0.16})`; c.lineWidth = 2 + R() * 5;
      c.beginPath(); const x0 = R() * 300, x1 = w - R() * 300;
      c.moveTo(x0, h / 2 + up * off);
      c.quadraticCurveTo(w / 2 + (R() - 0.5) * 100, h / 2 + up * (off + 80 + R() * 60), x1, h / 2 + up * off * (0.8 + R() * 0.4)); c.stroke();
      c.strokeStyle = `rgba(190,180,165,${R() * 0.18})`; c.lineWidth = 1; c.stroke();
    }
    if (lidOnly) return;
    // the opening
    const path = () => { c.beginPath(); c.moveTo(90, h / 2 + 10); c.bezierCurveTo(330, 40, 700, 50, 940, h / 2 - 20); c.bezierCurveTo(700, h - 50, 330, h - 60, 90, h / 2 + 10); };
    c.save(); path(); c.lineWidth = 30; c.strokeStyle = 'rgba(80,30,28,0.9)'; c.stroke(); // raw pink-red rim
    c.lineWidth = 10; c.strokeStyle = 'rgba(210,190,170,0.6)'; c.stroke(); // wet waterline catching light
    c.globalCompositeOperation = 'destination-out'; c.fillStyle = '#000'; path(); c.fill(); c.restore();
    // shadow cast by the lid onto the eye
    c.save(); path(); c.clip(); c.globalCompositeOperation = 'source-over';
    const sh = c.createLinearGradient(0, 40, 0, 220); sh.addColorStop(0, 'rgba(0,0,0,0.85)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = sh; c.fillRect(0, 0, w, h); c.restore();
    const vg = c.createRadialGradient(w / 2, h / 2, h * 0.35, w / 2, h / 2, w * 0.55);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.85)');
    c.globalCompositeOperation = 'source-atop'; c.fillStyle = vg; c.fillRect(0, 0, w, h); c.globalCompositeOperation = 'source-over';
    c.filter = 'blur(1.5px)'; c.drawImage(c.canvas, 0, 0); c.filter = 'none';
  });
  const W2 = 4.6, H2 = 2.3;
  const plane = (tex, w, h, z, transparent = true) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent, depthWrite: false, fog: false })); m.position.z = z; G_EYE.add(m); return m; };
  plane(sclera, W2 * 0.92, H2 * 0.9, 0, false);
  EYE.iris = plane(iris, 1.35, 1.35, 0.01);
  EYE.pupil = plane(pupilT, 0.5, 0.5, 0.02);
  // a wet highlight that stays put while the iris moves under it
  const hl = mk(128, 128, (c, w, h) => { const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2); g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.3, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = g; c.fillRect(0, 0, w, h); });
  EYE.hl = plane(hl, 0.45, 0.3, 0.03); EYE.hl.position.set(-0.35, 0.28, 0.03); EYE.hl.material.blending = THREE.AdditiveBlending;
  EYE.skin = plane(skinCanvas(false), W2, H2, 0.04);
  EYE.lid = plane(skinCanvas(true), W2, H2 * 0.62, 0.05);
  EYE.lid.material.transparent = false; EYE.lid.position.y = H2;
  EYE.look = new THREE.Vector2(); EYE.to = new THREE.Vector2(); EYE.next = 0; EYE.dil = 1; EYE.blinkAt = 2;
  const c4 = W.secCams[3].cam;
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(c4.quaternion);
  G_EYE.position.copy(c4.position).addScaledVector(fwd, 1.25);
  G_EYE.quaternion.copy(c4.quaternion);
  setLayer(G_EYE, 1); G_EYE.visible = false; scene.add(G_EYE);
}
function updateEye(dt, t) {
  if (!G_EYE.visible) return;
  // saccades: it jumps between fixations, then settles on the lens
  if (t > EYE.next) { EYE.next = t + 0.3 + Math.random() * 1.1; EYE.to.set((Math.random() - 0.5) * 0.9, (Math.random() - 0.5) * 0.25); if (Math.random() < 0.35) EYE.to.set(0, 0); }
  EYE.look.lerp(EYE.to, Math.min(1, dt * 25));
  EYE.iris.position.set(EYE.look.x, EYE.look.y, 0.01);
  EYE.dil += ((0.75 + Math.sin(t * 0.7) * 0.25 + (EYE.look.lengthSq() < 0.01 ? 0.35 : 0)) - EYE.dil) * Math.min(1, dt * 2);
  EYE.pupil.position.set(EYE.look.x, EYE.look.y, 0.02); EYE.pupil.scale.set(EYE.dil * 0.75, EYE.dil * 1.15, 1);
  // blinks: the lid drops over it and lifts again, wet
  const bt = t - EYE.blinkAt;
  if (bt > 0.32) { EYE.blinkAt = t + 2 + Math.random() * 3.5; }
  const k = bt > 0 && bt < 0.32 ? Math.sin(bt / 0.32 * Math.PI) : 0;
  EYE.lid.position.y = 2.3 * (0.81 - k * 0.76);
}
const avatar = makeAstronaut();
setLayer(avatar, 1); scene.add(avatar);
const ALL_GHOSTS = [G_CRATER, G_SOLAR, G_BEHIND, ...G_LINE, ...G_FIELD, ...G_HAB, G_EYE];

// --------------------------------------------------------------- state ----
const G = {
  mode: 'title', day: 1, done: new Set(), carrying: false, hold: {}, dayT: 0, clock: 0,
  glitch: 0, shake: 0, flashA: 0, flicker: 0, nextEvt: 25, nextBoom: 20, oneShot: {},
  integrity: 3, flashlight: false, camIdx: 0, camSeen: new Set(), titleT: 0, cineT: 0,
  camDead: new Set(), scare: null, blackout: false, fear: 0, fovKick: 0, windowT: -1,
  battery: 1, night: 0, nightState: {}, faceF: 0, letIn: false,
};
const P = { pos: V(-4.5, 0, -1), yaw: -Math.PI / 2, pitch: 0, inside: true, bob: 0, stepAcc: 0, speed: 0, zone: 'hab', lock: false, camY: null, lookBase: null };

// --------------------------------------------- the camera and the microscope ----
const GHOST_SHOTS = { 2: ['A', () => [G_CRATER]], 4: ['B', () => G_LINE], 5: ['B', () => G_FIELD] };
const DEV = createDevices({
  G, audio, renderer, scene, W, vhs, $, isTouch, keys: null, colossus, avatar, DAYS,
  ghostsFor: (d, id) => (GHOST_SHOTS[d] && GHOST_SHOTS[d][0] === id ? GHOST_SHOTS[d][1]() : []),
  animateCrawler, dateStr: (d) => dateStr(d), heard: (p) => heard(p), time: () => time,
  useUp: () => useUp(), setHudVisible: (v) => setHudVisible(v),
  pointerLocked: () => pointerLocked, lockPointer: () => renderer.domElement.requestPointerLock?.(), unlockPointer: () => document.exitPointerLock?.(),
  onPhoto: (id, revealed) => {
    completeTask('photo');
    say(DAYS[G.day].photo.replace('\n', ' '), 6);
    if (G.day >= 2) { audio.cue(['tapestop', 'cry', 'scrape', 'tapestop', 'swell', 'cry'][G.day - 2]); G.glitch = 0.5; }
    if (!revealed && GHOST_SHOTS[G.day]) setTimeout(() => say('I didn\'t look closely. I don\'t want to look closely.', 4), 6500);
  },
});

function hasTask(id) { return DAYS[G.day].tasks.includes(id); }
function hasOpen(id) { return hasTask(id) && !G.done.has(id); }
function allDone() { return DAYS[G.day].tasks.every((t) => G.done.has(t)); }

// --------------------------------------------------------------- input ----
const input = { mx: 0, mz: 0, useHeld: false, usePressed: false, run: false };
const keys = {};
DEV.bindKeys(keys);
let pointerLocked = false;

function useDown() { if (!input.useHeld) input.usePressed = true; input.useHeld = true; }
function useUp() { input.useHeld = false; }

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  if (G.mode === 'photo' || G.mode === 'micro') { DEV.key(e.code); return; }
  if (G.mode === 'overlay' && (e.code === 'KeyE' || e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter')) { closeOverlay(); return; }
  if (G.mode === 'cams') {
    if (e.code === 'KeyE' || e.code === 'Escape') exitCams();
    if (e.code === 'KeyA' || e.code === 'ArrowLeft') switchCam(-1);
    if (e.code === 'KeyD' || e.code === 'ArrowRight') switchCam(1);
    return;
  }
  if (e.code === 'KeyE' || e.code === 'Space') useDown();
  if (e.code === 'KeyF') toggleLight();
  if (e.code === 'Tab') { e.preventDefault(); $('tasks').classList.toggle('collapsed'); renderTasks(); }
  if (screenTap && (e.code === 'Space' || e.code === 'Enter')) screenTap();
});
addEventListener('keyup', (e) => {
  keys[e.code] = false;
  if (e.code === 'KeyE' || e.code === 'Space') useUp();
});

renderer.domElement.addEventListener('click', () => {
  if (!isTouch && (G.mode === 'play' || (G.mode === 'photo' && DEV.viewing())) && !pointerLocked) renderer.domElement.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === renderer.domElement; });
addEventListener('mousemove', (e) => {
  if (pointerLocked && G.mode === 'photo') { DEV.aim(e.movementX, e.movementY); return; }
  if (!pointerLocked || G.mode !== 'play') return;
  P.yaw -= e.movementX * 0.0022;
  P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.45, 1.45);
});
addEventListener('mousedown', (e) => { if (pointerLocked && e.button === 0 && G.mode === 'play') useDown(); if (pointerLocked && e.button === 0 && G.mode === 'photo') DEV.shutter(); });
addEventListener('mouseup', (e) => { if (e.button === 0) useUp(); });

// touch: left half = floating joystick, right half = look
const touchState = { joy: null, look: null };
const joyEl = $('joy'), joyKnob = joyEl.querySelector('i');
function onTouchStart(e) {
  if (G.mode !== 'play' && G.mode !== 'cams') return;
  for (const t of e.changedTouches) {
    if (t.target.closest && t.target.closest('button, #tasks, #ov-card')) continue;
    if (G.mode === 'play' && t.clientX < innerWidth * 0.45 && !touchState.joy) {
      touchState.joy = { id: t.identifier, x: t.clientX, y: t.clientY };
      joyEl.style.display = 'block'; joyEl.style.left = t.clientX + 'px'; joyEl.style.top = t.clientY + 'px';
      joyKnob.style.transform = 'translate(0,0)';
      $('joyhint').style.display = 'none';
    } else if (!touchState.look) {
      touchState.look = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
  }
  if (e.cancelable) e.preventDefault();
}
function onTouchMove(e) {
  for (const t of e.changedTouches) {
    if (touchState.joy && t.identifier === touchState.joy.id) {
      let dx = t.clientX - touchState.joy.x, dy = t.clientY - touchState.joy.y;
      const len = Math.hypot(dx, dy), max = 55;
      if (len > max) { dx *= max / len; dy *= max / len; }
      joyKnob.style.transform = `translate(${dx}px,${dy}px)`;
      input.mx = dx / max; input.mz = -dy / max;
    } else if (touchState.look && t.identifier === touchState.look.id) {
      const dx = t.clientX - touchState.look.x, dy = t.clientY - touchState.look.y;
      touchState.look.x = t.clientX; touchState.look.y = t.clientY;
      if (G.mode === 'play') {
        P.yaw -= dx * 0.0058;
        P.pitch = clamp(P.pitch - dy * 0.0052, -1.4, 1.4);
      }
    }
  }
  if (e.cancelable) e.preventDefault();
}
function onTouchEnd(e) {
  for (const t of e.changedTouches) {
    if (touchState.joy && t.identifier === touchState.joy.id) {
      touchState.joy = null; input.mx = 0; input.mz = 0; joyEl.style.display = 'none';
    }
    if (touchState.look && t.identifier === touchState.look.id) touchState.look = null;
  }
}
addEventListener('touchstart', onTouchStart, { passive: false });
addEventListener('touchmove', onTouchMove, { passive: false });
addEventListener('touchend', onTouchEnd);
addEventListener('touchcancel', onTouchEnd);

const useBtn = $('btn-use');
useBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); useDown(); });
for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) useBtn.addEventListener(ev, useUp);
$('btn-light').addEventListener('pointerdown', (e) => { e.preventDefault(); toggleLight(); });
$('tasks-hdr').addEventListener('click', () => { $('tasks').classList.toggle('collapsed'); renderTasks(); });
$('cam-prev').addEventListener('click', () => switchCam(-1));
$('cam-next').addEventListener('click', () => switchCam(1));
$('cam-exit').addEventListener('click', () => exitCams());
$('ov-close').addEventListener('click', () => closeOverlay());
$('ov-card').addEventListener('click', (e) => { if (e.target.id !== 'ov-close') finishTyping(); });

function toggleLight(force, silent) {
  let on = force ?? !G.flashlight;
  if (on && (G.battery <= 0 || G.nv || P.zone === 'hide' || P.zone === 'airlock')) {
    if (!silent) { say(G.battery <= 0 ? 'The battery is dead.' : 'The flashlight won\'t turn on.', 2.5, true); audio.beep(380, 0.15, 0.05, 'sine'); }
    on = false;
  }
  G.flashlight = on;
  $('btn-light').classList.toggle('on', G.flashlight);
  if (!silent) audio.beep(G.flashlight ? 2200 : 1600, 0.03, 0.05);
}

// ------------------------------------------------------------ HUD / UI ----
let curSub = null; const subQ = [];
function say(text, dur = 4.5, now = false) {
  if (now) { subQ.length = 0; curSub = null; }
  subQ.push({ text, dur });
}
function updateSubs(dt) {
  if (!curSub && subQ.length) {
    curSub = subQ.shift();
    $('subtitle').innerHTML = `<span>${curSub.text}</span>`;
  } else if (curSub) {
    curSub.dur -= dt;
    if (curSub.dur <= 0) { curSub = null; $('subtitle').innerHTML = ''; }
  }
}

function taskLabel(id) {
  const d = DAYS[G.day];
  return TASK_LABELS[id].replace('{site}', d.site || '').replace('{survey}', d.survey || '');
}
function renderTasks() {
  if (G.night) {
    $('tasks-list').innerHTML = nightObjectives().map((t) => `<div class="t">☐ ${t}</div>`).join('');
    $('tasks-hdr').textContent = `${$('tasks').classList.contains('collapsed') ? '▶' : '▼'} NIGHT ${G.night}`;
    return;
  }
  const list = [...DAYS[G.day].tasks];
  const showSleep = G.day < 7;
  let html = list.map((t) => `<div class="t ${G.done.has(t) ? 'done' : ''}">${G.done.has(t) ? '☑' : '☐'} ${taskLabel(t)}</div>`).join('');
  if (showSleep) html += `<div class="t" style="opacity:${allDone() ? 1 : 0.45}">☐ ${TASK_LABELS.sleep}</div>`;
  $('tasks-list').innerHTML = html;
  $('tasks-hdr').textContent = `${$('tasks').classList.contains('collapsed') ? '▶' : '▼'} DAY ${G.day} TASKS`;
}

const START_DATE = new Date(2031, 10, 8);
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
function dateStr(day) {
  const d = new Date(START_DATE.getTime() + day * 86400000);
  return `${MONTHS[d.getMonth()]}. ${String(d.getDate()).padStart(2, '0')} ${d.getFullYear()}`;
}
function updateOSD() {
  const s = Math.floor(G.clock);
  const h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60, sec = s % 60;
  const ap = h < 12 ? 'AM' : 'PM';
  const hh = h % 12 === 0 ? 12 : h % 12;
  $('osd-date').textContent = dateStr(G.day);
  $('osd-time').textContent = `${ap} ${hh}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
  $('osd-loc').textContent = G.nv ? 'SUIT CAM · NV' : P.zone === 'airlock' ? 'AIRLOCK' : P.zone === 'corridor' ? 'HAB-B' : P.inside ? 'HAB MODULE' : 'SURFACE — EVA';
  const left = RELIEF_DAYS + 1 - G.day;
  $('osd-relief').textContent = G.day < RELIEF_DAYS ? `RELIEF: T-${left} DAYS` : 'RELIEF: TODAY';
  const suit = $('suit');
  const showSuit = !P.inside && G.day >= 6;
  suit.classList.toggle('hidden', !showSuit);
  if (showSuit) suit.innerHTML = `SUIT <span class="bar">${'▮'.repeat(clamp(G.integrity, 0, 3))}${'▯'.repeat(3 - clamp(G.integrity, 0, 3))}</span>`;
  let tl = G.mode === 'dead' ? '◀◀ REWIND' : G.jumpT > 0 ? '▶▶ ' : 'PLAY ▶';
  // day 7: the tape is running out
  if (G.day === 7 && G.mode !== 'dead') { const left = tapeLeft(); tl += `  ${left < 0 ? 'TAPE END ' : 'TAPE '}${fmtTape(left)}`; $('osd-tl').classList.toggle('warn', left < 60); }
  else $('osd-tl').classList.remove('warn');
  if ($('osd-tl').textContent !== tl) $('osd-tl').textContent = tl;
}

let screenTap = null;
function showScreen(cls, html, onTap) {
  const s = $('screen');
  s.className = cls; s.innerHTML = html; s.classList.remove('hidden');
  screenTap = null;
  if (onTap) {
    const once = () => { if (screenTap !== once) return; screenTap = null; onTap(); };
    screenTap = once;
    s.onclick = (e) => { if (!e.target.closest('button')) once(); };
  } else s.onclick = null;
}
function hideScreen() { $('screen').classList.add('hidden'); $('screen').onclick = null; screenTap = null; }
function setHudVisible(v) {
  $('hud').classList.toggle('hidden', !v);
  $('touch').classList.toggle('hidden', !v || !isTouch);
}
function fadeBlack(on, ms = 350) {
  const f = $('flash');
  f.style.transition = `opacity ${ms}ms`; f.style.background = '#000'; f.style.opacity = on ? 1 : 0;
}
function redFlash() {
  const f = $('flash');
  f.style.transition = 'none'; f.style.background = '#a00'; f.style.opacity = 0.55;
  requestAnimationFrame(() => { f.style.transition = 'opacity 600ms'; f.style.opacity = 0; });
}

// ------------------------------------------------------------ overlays ----
let typing = null;
function openOverlay({ title, media, text, onClose, typed = false }) {
  G.mode = 'overlay';
  if (pointerLocked) document.exitPointerLock?.();
  useUp();
  $('ov-title').textContent = title;
  const m = $('ov-media'); m.innerHTML = '';
  if (media) m.appendChild(media);
  const te = $('ov-text');
  if (typing) clearInterval(typing.iv);
  if (typed) {
    te.textContent = '';
    let i = 0;
    typing = { text, iv: setInterval(() => {
      i += 2; te.textContent = text.slice(0, i);
      if (i % 12 === 0) audio.beep(900 + Math.random() * 300, 0.015, 0.02);
      if (i >= text.length) finishTyping();
    }, 28) };
  } else { te.textContent = text || ''; typing = null; }
  $('overlay').classList.remove('hidden');
  $('prompt').classList.add('hidden');
  overlayClose = onClose;
}
let overlayClose = null;
function finishTyping() {
  if (!typing) return;
  clearInterval(typing.iv); $('ov-text').textContent = typing.text; typing = null;
}
function closeOverlay() {
  if (typing) { finishTyping(); return; }
  $('overlay').classList.add('hidden');
  G.mode = 'play';
  const cb = overlayClose; overlayClose = null;
  if (cb) cb();
}

// ----------------------------------------------------- microscope art ----

// ------------------------------------------------------ interactables ----
const INTS = [
  { id: 'airlock_in', inside: true, pos: V(-6.5, 1.2, 0), label: () => G.night === 4 && !G.nightState.hide && G.nightState.answered ? 'OPEN OUTER DOOR' : G.night ? null : 'EXIT TO SURFACE',
    use: () => (G.night === 4 ? openOuterDoor() : airlock(false)) },
  { id: 'xdoor', inside: true, pos: V(-6.6, 1.2, 2.55), r: 2.0, label: () => G.day === 6 && hasOpen('door') && !G.night ? 'OPEN THE DOOR' : null, use: enterCorridor },
  { id: 'cend', inside: true, zone: 'corridor', pos: V(0, 0, 0), r: 2.2, label: () => P.zone === 'corridor' ? 'OPEN THE DOOR' : null, use: exitCorridor },
  { id: 'locker', inside: true, pos: V(-3.75, 1.2, -3.1), r: 1.9, label: () => G.nightState.hide && !G.hide ? 'HIDE IN LOCKER' : null, use: () => startHide('locker') },
  { id: 'airlock_out', inside: false, pos: V(-9.8, 1.2, 0), r: 2.6,
    label: () => hasOpen('inspect_airlock') ? 'INSPECT SCRATCHES' : 'ENTER HAB',
    use: () => {
      if (hasOpen('inspect_airlock')) {
        completeTask('inspect_airlock'); say(DAYS[3].airlock.replace('\n', ' '), 6); audio.cue('scrape'); G.glitch = 0.5;
      } else airlock(true);
    } },
  { id: 'comms', inside: true, pos: V(1.7, 1.2, 3.25), label: () => G.night === 4 ? (G.nightState.answered ? null : 'ANSWER THE RADIO') : G.night ? null : hasOpen('comms') ? 'READ TRANSMISSION' : 'REPLAY TRANSMISSION',
    use: () => (G.night === 4 ? answerMimic() : openComms()) },
  { id: 'cams', inside: true, pos: V(4.3, 1.2, 3.25), label: () => (G.night === 5 || G.nightState.hide ? null : 'SECURITY CAMERAS'), use: enterCams },
  { id: 'crops', inside: true, pos: V(-0.5, 1.2, -3.0), r: 2.5,
    label: () => G.night ? null : hasOpen('crops') ? 'TEND CROPS' : 'INSPECT CROPS',
    hold: () => hasOpen('crops') ? 1.6 : 0, use: tendCrops },
  { id: 'micro', inside: true, pos: V(-2.6, 1.2, 3.2),
    label: () => hasOpen('analyze') ? (G.carrying ? 'ANALYZE SAMPLE' : 'MICROSCOPE (NO SAMPLE)') : hasOpen('inspect_container') ? 'CHECK SAMPLE CONTAINER' : null,
    use: useMicroscope },
  { id: 'bunk', inside: true, pos: V(-5.4, 0.8, -3.0), r: 2.4,
    label: () => G.nightState.hide ? (G.hide ? null : 'HIDE IN BUNK') : G.night === 4 ? (G.nightState.over || G.nightState.screamed ? 'GO BACK TO SLEEP' : null) : G.night ? null : G.day >= 7 ? null : (allDone() ? 'SLEEP' : 'SLEEP (TASKS LEFT)'),
    use: () => (G.nightState.hide ? startHide('bunk') : G.night === 4 ? endNight() : trySleep()) },
  { id: 'o2', inside: true, pos: V(5.1, 1.3, -3.0), label: () => hasOpen('repair_o2') ? 'REPAIR O2 SCRUBBER' : null, hold: () => 3,
    use: () => { completeTask('repair_o2'); say(DAYS[3].o2.replace('\n', ' '), 6); } },
  { id: 'hull', inside: true, pos: V(2.8, 1.6, -3.3), label: () => hasOpen('patch_hull') ? 'PATCH HULL BREACH' : null, hold: () => 3.5,
    use: () => { completeTask('patch_hull'); say(DAYS[5].hull.replace('\n', ' '), 6); } },
  { id: 'sample', inside: false, pos: V(0, 0, 0), r: 2.8, label: () => hasOpen('sample') && !G.carrying ? 'COLLECT SAMPLE' : null, hold: () => 2.2,
    use: collectSample },
  { id: 'surveyA', inside: false, pos: V(W.survey.A.x, W.survey.A.y + 1.3, W.survey.A.z), r: 2.6,
    label: () => hasOpen('photo') && DAYS[G.day].survey === 'A' ? 'USE SURVEY CAMERA' : null, use: () => DEV.startViewfinder('A') },
  { id: 'surveyB', inside: false, pos: V(W.survey.B.x, W.survey.B.y + 1.3, W.survey.B.z), r: 2.6,
    label: () => hasOpen('photo') && DAYS[G.day].survey === 'B' ? 'USE SURVEY CAMERA' : null, use: () => DEV.startViewfinder('B') },
  { id: 'solar', inside: false, pos: V(W.SOLAR.x + 1.2, 1.2, W.SOLAR.z), r: 3.0, label: () => hasOpen('repair_solar') ? 'REPAIR PANEL B' : null, hold: () => 3,
    use: () => { completeTask('repair_solar'); say(DAYS[2].solar.replace('\n', ' '), 6); applyDayState(); } },
  { id: 'dish', inside: false, pos: V(W.DISH.x, 1.3, W.DISH.z), r: 2.8, label: () => hasOpen('repair_dish') ? 'REALIGN COMMS DISH' : null, hold: () => 3,
    use: () => { completeTask('repair_dish'); say(DAYS[4].dish.replace('\n', ' '), 6); applyDayState(); setTimeout(runnerEvent, 7000); } },
  { id: 'gen', inside: false, pos: V(W.GEN.x, 1.2, W.GEN.z + 1.3), r: 3.0, pressure: true, label: () => hasOpen('repair_gen') ? 'RESTORE POWER — DON\'T LET GO' : null, hold: () => 14,
    use: () => { completeTask('repair_gen'); say(DAYS[6].gen.replace('\n', ' '), 6); applyDayState(); audio.thud(80, 0.5); startChase('gen'); } },
  { id: 'beacon', inside: false, pos: V(W.BEACON.x, 1.2, W.BEACON.z), r: 3.0, pressure: true, label: () => hasOpen('beacon') ? 'LIGHT LANDING BEACON — DON\'T LET GO' : null, hold: () => 9,
    use: () => { completeTask('beacon'); startCinematic(); } },
];
const intById = Object.fromEntries(INTS.map((i) => [i.id, i]));
intById.cend.pos.set(W.corridor.x1 + 0.9, W.corridor.y + 1.2, 0);

const _fwd = V(0, 0, 0), _to = V(0, 0, 0);
function findTarget() {
  camera.getWorldDirection(_fwd);
  let best = null, bestScore = 1e9;
  if (P.lock) return null;
  for (const it of INTS) {
    if (it.inside !== P.inside) continue;
    if ((it.zone === 'corridor') !== (P.zone === 'corridor')) continue;
    const label = it.label();
    if (!label) continue;
    const dx = it.pos.x - P.pos.x, dz = it.pos.z - P.pos.z;
    const d = Math.hypot(dx, dz);
    const r = it.r || 2.1;
    if (d > r) continue;
    _to.subVectors(it.pos, camera.position).normalize();
    const dot = _fwd.dot(_to);
    if (dot < 0.45 && d > 1.1) continue;
    const score = d - dot * 2;
    if (score < bestScore) { bestScore = score; best = { it, label }; }
  }
  return best;
}

// --------------------------------------------------------- task logic ----
function completeTask(id) {
  if (G.done.has(id)) return;
  G.done.add(id);
  audio.done();
  renderTasks();
  if (G.day < 7 && allDone()) setTimeout(() => say('All tasks logged. Get some sleep in the bunk.', 4), 1500);
  saveProgress();
}

function openComms() {
  const d = DAYS[G.day];
  audio.chirp(); audio.staticBurst(0.5, 0.12);
  const text = garble(d.comms.text, d.comms.garble || 0);
  if (G.day === 6 && !G.oneShot.commsScream) {
    // something screams down the line, using the controller's voice
    G.oneShot.commsScream = true;
    if (G.beat) endBeat();
    startBeat({ cue: 'radio', dur: 5, allowOverlay: true, silence: 1.1, peakWhen: () => G.mode === 'overlay', onPeak: () => { jumpscare({ vol: 0.85 }); audio.staticBurst(1.6, 0.3); } });
  }
  openOverlay({
    title: `▶ INCOMING — ${d.comms.from}`, text, typed: true,
    onClose: () => {
      if (hasOpen('comms')) completeTask('comms');
      if (G.day === 6) say('Tap LIGHT (or F) for your flashlight. Restore the power.', 5);
      if (G.day === 7) say('Get to Pad 1. West of the hab, follow the orange markers.', 5);
    },
  });
}

function tendCrops() {
  noteHabit('crops');
  const d = DAYS[G.day];
  const text = d.crops || 'The rack is overgrown with grey filaments.\nSomething under the soil is breathing.';
  if (hasOpen('crops')) completeTask('crops');
  audio.noiseBurst({ freq: 1200, q: 0.6, dur: 0.8, vol: 0.06, attack: 0.1 });
  say(text.replace(/\n/g, ' '), 6.5);
  if (G.day >= 5) { audio.cue('swell'); G.glitch = 0.4; }
  if (G.day === 2 && !G.oneShot.slam) {
    // nothing has happened yet. Then something hits the wall beside you.
    G.oneShot.slam = true;
    G.beatCool = 0;
    startBeat({ cue: 'hull', dur: 15, where: 'in', silence: 1.8, onPeak: () => {
      audio.slam(1, G.lastCuePan ?? -0.6); G.shake = 0.9; G.flicker = 1.4; G.glitch = 0.9; G.fovKick = 1; G.scareLit = 0.4;
      setTimeout(() => say('JESUS. Something just hit the hull. Right beside me.', 5, true), 1200);
    } });
  }
}

function useMicroscope() {
  if (hasOpen('analyze')) {
    if (!G.carrying) { say(`I need to collect today's sample from Site ${DAYS[G.day].site} first.`, 3.5); return; }
    DEV.startMicroscope(G.day, (logged) => {
        if (!logged) { say('I haven\'t logged it yet. The slide is still on the stage.', 3.5); return; }
        G.carrying = false;
        completeTask('analyze');
        if (G.day >= 3) { G.glitch = 0.35; audio.whisper(); }
        if (G.day === 3 && !G.oneShot.blackoutBeat) {
          G.oneShot.blackoutBeat = true;
          if (G.beat) endBeat();
          startBeat({ cue: 'roof', dur: 22, where: 'in', silence: 2.4, onPeak: () => startScare('blackout') });
        }
    });
  } else if (hasOpen('inspect_container')) {
    audio.cue('braam'); G.glitch = 0.6;
    openOverlay({ title: 'SAMPLE CONTAINER', text: DAYS[6].container, onClose: () => completeTask('inspect_container') });
  }
}

function collectSample() {
  G.carrying = true;
  completeTask('sample');
  audio.thud(200, 0.25);
  const site = W.sites[DAYS[G.day].site];
  site.group.visible = false;
  const msg = { 1: 'Sample bagged. Back to the microscope.', 2: 'The rock glitters. Bagged it.', 3: 'The rock is warm through my glove.', 4: 'The rock... flinched when I cut it.' }[G.day];
  say(msg, 4);
  if (G.day >= 3 && G.day !== 4) { G.glitch = 0.4; audio.whisper(); }
  if (G.day === 4) startChase('site');
}


function airlock(toInside) {
  G.mode = 'transition';
  useUp();
  audio.airlock();
  fadeBlack(true, 300);
  if (!toInside) noteHabit('out');
  const cycle = toInside && G.day === 3 && G.done.has('inspect_airlock') && !G.oneShot.cycle;
  if (cycle) G.oneShot.cycle = true;
  setTimeout(() => {
    if (cycle) { P.zone = 'hab'; startCycle(); }
    else if (toInside) { P.pos.set(-5.6, 0, 0); P.yaw = -Math.PI / 2; P.inside = true; P.zone = 'hab'; }
    else {
      P.zone = 'out';
      P.pos.set(-10.9, 0, 0); P.yaw = Math.PI / 2; P.inside = false;
      if (!G.flashlight) toggleLight(true); // it is night out there
      if (G.day >= 6) onExitHunt();
      // day 5: you always go straight outside. It is waiting at the hatch.
      if (G.day === 5 && G.trap === 'out' && !G.oneShot.trap) {
        G.oneShot.trap = true;
        startScare('face', { obj: lunger, from: 2.6, dist: 0.9, dur: 0.75, delay: 0.55, after: () => say('It was waiting right outside the hatch. It knew I\'d come straight out.', 5, true) });
      }
    }
    P.pitch = 0;
    fadeBlack(false, 600);
    G.mode = 'play';
    if (!toInside && !G.oneShot['firstOut' + G.day]) {
      G.oneShot['firstOut' + G.day] = true;
      const lines = {
        1: 'No Earth in the sky out here. Just stars. And the dark.',
        3: 'Something feels... different out here today.',
        5: 'Don\'t look east. Don\'t look east.',
        6: 'Keep moving. Don\'t turn your back on them.',
        7: 'Pad 1 is west. Follow the markers. Don\'t stop.',
      };
      if (lines[G.day]) say(lines[G.day], 4.5);
    }
  }, 1100);
}

function trySleep() {
  if (!allDone()) {
    const left = DAYS[G.day].tasks.filter((t) => !G.done.has(t)).map(taskLabel);
    say(`Not yet. Still to do: ${left.join(', ')}.`, 5);
    return;
  }
  nightSequence();
}

// ------------------------------------------------------- day handling ----
function saveProgress() { store.set('selene1_day', String(G.day)); }

function applyDayState() {
  const d = G.day;
  // crops
  const leafCol = { 1: 0x4fa34a, 2: 0x6f9a52, 3: 0x26402a, 4: 0x2d3a2a, 5: 0x4a4458, 6: 0x5c5a55 }[d] || 0x5c5a55;
  W.leafMat.color.setHex(leafCol);
  W.leafMat2.color.setHex(d >= 3 ? 0x141a12 : d === 2 ? 0x4c7a40 : 0x3d8a3a);
  W.plants.forEach((p, i) => {
    p.leaves.forEach((l, k) => { if (d === 2 && (i + k) % 4 === 0) l.material = W.spotMat; });
    p.group.rotation.set(0, 0, 0);
    if (d >= 4) { p.group.rotation.z = -0.5; p.group.rotation.y = (i % 3 - 1) * 0.1; }
    p.group.scale.setScalar(d >= 3 ? 1.25 + (i % 3) * 0.12 : 1);
  });
  W.teeth.forEach((t) => (t.visible = d >= 5));
  W.filaments.visible = d >= 6;
  W.growMat.color.setHex(d >= 6 ? 0x441133 : 0xff55dd);
  // exterior damage
  W.scratches.visible = d >= 3;
  const solarBroken = d === 2 && !G.done.has('repair_solar');
  const pB = W.solarPanels[1];
  pB.mesh.material = solarBroken ? W.crackMat : W.panelMat;
  pB.group.rotation.set(solarBroken ? 0.35 : 0, 0, solarBroken ? 0.5 : 0);
  W.solarSparks.active = solarBroken;
  const o2Broken = d === 3 && !G.done.has('repair_o2');
  W.o2Sparks.active = o2Broken;
  W.o2Lamp.material.color.setHex(o2Broken ? 0xff2200 : 0x00ff66);
  const dishBroken = d === 4 && !G.done.has('repair_dish');
  W.dish.rotation.copy(W.dishRest);
  if (dishBroken) { W.dish.rotation.x = 2.4; W.dish.rotation.z = 0.9; }
  W.dishSparks.active = dishBroken;
  const breach = d === 5 && !G.done.has('patch_hull');
  W.breach.visible = breach;
  W.patch.visible = d > 5 || (d === 5 && G.done.has('patch_hull'));
  W.hullSparks.active = breach;
  G.powerOut = d === 6 && !G.done.has('repair_gen');
  W.genTorn.visible = d >= 6;
  W.genSparks.active = G.powerOut;
  W.genLamp.material.color.setHex(G.powerOut ? 0xff1100 : 0x00ff55);
  W.container.crack.visible = d >= 6;
  W.container.rock.visible = d < 6;
  // sample site
  for (const [id, s] of Object.entries(W.sites)) {
    s.group.visible = DAYS[d].site === id && !G.done.has('sample');
    const rc = { 1: [0x6e6a66, 0], 2: [0x8aa0aa, 0x0a2a30], 3: [0x3a3230, 0x1a0400], 4: [0x8a4a46, 0x2a0606] }[d] || [0x6e6a66, 0];
    s.rockMat.color.setHex(rc[0]); s.rockMat.emissive.setHex(rc[1]);
  }
  intById.sample.pos.set(0, 0, 0);
  if (DAYS[d].site) { const s = W.sites[DAYS[d].site]; intById.sample.pos.set(s.x + 0.7, s.y + 0.5, s.z + 0.4); }
  for (const id of ['A', 'B']) W.survey[id].lamp.visible = hasOpen('photo') && DAYS[d].survey === id;
  // evidence, escalating: tracks, frost prints, a door that wasn't there
  W.tracks1.visible = d >= 2;
  W.tracks2.visible = d >= 4;
  if (G.frostDay !== d) { G.frostDay = d; W.setFrost(d); }
  W.extraDoor.visible = d === 6 && !G.done.has('door');
  if (d >= 5 && G.mode !== 'title') photographSleep();
  else W.bunkPhotos.forEach((p, i) => { p.visible = i === 0; });
  // colossus & sky: a smudge on the horizon on day 3, over you by day 7
  colossus.root.visible = d >= 3;
  const glow = { 3: [0.06, 0.08, 0.08, 0.35], 4: [0.1, 0.14, 0.13, 0.55], 5: [0.18, 0.24, 0.22, 0.8], 6: [0.22, 0.34, 0.28, 1.3], 7: [0.6, 0.1, 0.12, 1.6] }[d];
  W.setSkyGlow(COL_DIR, glow ? new THREE.Color(glow[0], glow[1], glow[2]) : new THREE.Color(0, 0, 0), glow ? glow[3] : 0);
  // pad
  W.padLights.forEach((m) => m.material.color.setHex(0x331100));
  W.beaconLamp.material.color.setHex(0x330000);
  W.beaconLight.intensity = 0;
  drawMonitors();
}

function drawMonitors() {
  const d = G.day;
  const texts = [
    ['SELENE-1 OS 2.3', `O2   ${d >= 3 ? 91 : 98}%`, `PWR  ${G.powerOut ? '0' : d >= 2 ? 71 : 98}%`, `HULL ${d === 5 && !G.done.has('patch_hull') ? 'BREACH' : 'OK'}`],
    ['COMMS', hasOpen('comms') ? '1 NEW MESSAGE' : 'NO NEW MSG', d >= 6 ? 'RELAY: NO SIGNAL' : d >= 4 ? 'CARRIER 2: ???' : 'RELAY LINK OK', d < 7 ? `RELIEF T-${8 - d}D` : 'RELIEF TODAY'],
    ['CAM SYS', d >= 4 ? 'MOTION: CAM 03' : 'FEEDS 4/4 OK', d >= 5 ? 'MOTION: ALL' : '', d >= 6 ? 'IT SEES YOU' : ''],
  ];
  W.monitors.forEach((m, i) => {
    const ctx = m.ctx;
    ctx.fillStyle = G.powerOut ? '#000' : '#021006'; ctx.fillRect(0, 0, 128, 96);
    if (!G.powerOut) {
      ctx.fillStyle = d >= 6 && i === 2 ? '#ff4433' : '#5dff8a';
      ctx.font = '13px VT323, monospace';
      texts[i].forEach((t, k) => ctx.fillText(t, 6, 16 + k * 18));
    }
    m.tex.needsUpdate = true;
  });
}

function beginDay(d) {
  G.day = d; G.done = new Set(); G.carrying = false; G.hold = {};
  G.dayT = 0; G.clock = 7 * 3600 + 5 * 60; G.oneShot = {}; G.colRev = null;
  G.nextEvt = 30 + Math.random() * 20; G.nextBoom = 12;
  G.integrity = 3; G.camSeen = new Set(); G.camDead = new Set(); G.camSwitches = 0; G.outT = 0;
  if (G.scare) endScare();
  if (G.beat) endBeat();
  resetLater();
  G.battery = d === 6 ? 0.45 : d === 7 ? 0.8 : 1;
  G.trap = d === 5 ? habitTrap() : null;
  G.pressId = null;
  G.beatCool = 35 + Math.random() * 30; G.camStalkN = 0; G.stalkCam = undefined; G.camTension = 0; G.behindNow = false;
  lunger.visible = false;
  subQ.length = 0; curSub = null; $('subtitle').innerHTML = '';
  P.pos.set(-4.4, 0, -1.6); P.yaw = -Math.PI / 2 - 0.3; P.pitch = 0; P.inside = true;
  toggleLight(d === 6, true);
  applyDayState();
  setupCreatures();
  $('tasks').classList.remove('collapsed');
  renderTasks();
  if (isTouch && innerHeight < 520) setTimeout(() => { if (G.day === d) { $('tasks').classList.add('collapsed'); renderTasks(); } }, 12000);
  saveProgress();
  hideScreen();
  setHudVisible(true);
  G.mode = 'play';
  audio.setAlarm(false);
  if (d === 1) {
    say(isTouch ? 'Left side: move. Right side: look. USE button to interact.' : 'WASD move · mouse look (click) · E interact · F flashlight · TAB tasks', 6);
    say('Morning. Check the console for today\'s transmission.', 4);
  }
  if (d === 5) {
    say('HULL BREACH ALARM. Find it. Patch it.', 5); G.glitch = 0.6;
    if (G.letIn) say('I opened the door. I let it in. It was in here all night.', 5);
  }
  if (d === 6) say('The power is out. The generator is outside.', 5);
  if (d === 7) { say('Today. They land today.', 4); audio.groan(0.4, 7); }
}

function showDayCard(d) {
  G.mode = 'screen';
  setHudVisible(false);
  audio.beep(1000, 0.12, 0.05, 'sine');
  showScreen('blue', `
    <div class="osd mid">${dateStr(d)}</div>
    <div class="osd big">DAY ${d}</div>
    <div class="osd mid ${d >= 5 ? 'warn' : ''}">${DAYS[d].sub}</div>
    <div class="osd tap">▶ ${isTouch ? 'TAP' : 'CLICK'} TO PLAY</div>`, () => beginDay(d));
}

function nightSequence() {
  if (G.day === 4 || G.day === 5) { startNight(G.day); return; }
  nightText(G.day);
}
function nightText(d) {
  G.mode = 'screen';
  setHudVisible(false);
  if (pointerLocked) document.exitPointerLock?.();
  const lines = DAYS[d].night;
  showScreen('black', `<div class="osd small">${dateStr(d)} — NIGHT</div><div class="lines osd">${lines.map((l) => `<div>${l}</div>`).join('')}</div>`);
  const els = [...$('screen').querySelectorAll('.lines div')];
  els.forEach((el, i) => setTimeout(() => {
    el.classList.add('show');
    if (d === 2 && i === 2) audio.knock(3);
    if (d === 3 && i === 1) { audio.noiseBurst({ freq: 700, q: 3, dur: 3.5, vol: 0.12, attack: 0.5, sweep: 300 }); }
    if (d === 3 && i === 3) audio.thud(90, 0.6);
    if (d === 4 && i === 1) audio.staticBurst(1.5, 0.15);
    if (d === 4 && i === 2) audio.whisper();
    if (d === 5) audio.boom(0.5);
    if (d === 6 && i === 1) { audio.knock(5); }
    if (d === 6 && i === 3) audio.whisper();
  }, 900 + i * 2400));
  setTimeout(() => {
    $('screen').insertAdjacentHTML('beforeend', `<div class="osd tap">▶ ${isTouch ? 'TAP' : 'CLICK'} TO CONTINUE</div>`);
    screenTap = () => { screenTap = null; showDayCard(d + 1); };
    $('screen').onclick = () => screenTap && screenTap();
  }, 900 + lines.length * 2400);
}

// ------------------------------------------------------------ creatures ----
function placeCrawler(c, x, z) { c.pos.set(x, terrainHeight(x, z), z); c.obj.position.copy(c.pos); }
function hideAllCrawlers() { crawlers.forEach((c) => { c.mode = 'off'; c.obj.visible = false; }); watcher.mode = 'off'; watcher.obj.visible = false; }

function setupCreatures() {
  hideAllCrawlers();
  const d = G.day;
  if (d === 3) { watcher.mode = 'watch'; watcher.pos.set(72, terrainHeight(72, -32), -32); }
  if (d === 4) { watcher.mode = 'watch'; watcher.pos.set(-72, terrainHeight(-72, 56), 56); }
  if (d === 5) {
    for (let i = 0; i < 6; i++) {
      const c = crawlers[i]; c.mode = 'watch';
      const a = i / 6 * Math.PI * 2 + 0.4, r = 34 + (i % 3) * 9;
      placeCrawler(c, Math.cos(a) * r, Math.sin(a) * r);
    }
  }
  if (d >= 6) {
    const n = d === 6 ? 4 : 7;
    for (let i = 0; i < n; i++) {
      const c = crawlers[i]; c.mode = 'hunt';
      const a = i / n * Math.PI * 2, r = 17 + (i % 2) * 4;
      c.home.set(Math.cos(a) * r, 0, Math.sin(a) * r * 0.8);
      placeCrawler(c, c.home.x, c.home.z);
    }
  }
}

function onExitHunt() {
  // creatures re-position around the player whenever they step outside
  for (const c of crawlers) {
    if (c.mode !== 'hunt') continue;
    const a = Math.random() * Math.PI * 2, r = 30 + Math.random() * 14;
    placeCrawler(c, P.pos.x + Math.cos(a) * r, P.pos.z + Math.sin(a) * r);
    c.grace = 2.5;
  }
}

function runnerEvent() {
  if (G.day !== 4 || P.inside || G.mode !== 'play') return;
  const c = crawlers[0];
  camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  const right = V(-_fwd.z, 0, _fwd.x);
  const s = P.pos.clone().addScaledVector(_fwd, 28).addScaledVector(right, -26);
  const e = P.pos.clone().addScaledVector(_fwd, 34).addScaledVector(right, 30);
  c.mode = 'run'; c.runFrom = s; c.runTo = e; c.runT = 0;
  placeCrawler(c, s.x, s.z);
  audio.screech(0.12);
  setTimeout(() => say('WHAT WAS THAT.', 3, true), 1600);
}

const _ndc = V(0, 0, 0);
function isSeen(pos, maxDist = 80, height = 1.4) {
  _ndc.set(pos.x, pos.y + height, pos.z);
  const dist = _ndc.distanceTo(camera.position);
  if (dist > maxDist) return false;
  _ndc.project(camera);
  return _ndc.z < 1 && Math.abs(_ndc.x) < 0.85 && Math.abs(_ndc.y) < 0.95;
}

function resolveCircle(pos, r, includeCircles = true) {
  for (const b of W.colliders) {
    const cx = clamp(pos.x, b.minX, b.maxX), cz = clamp(pos.z, b.minZ, b.maxZ);
    let dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 < r * r) {
      if (d2 > 1e-8) { const d = Math.sqrt(d2); pos.x = cx + dx / d * r; pos.z = cz + dz / d * r; }
      else {
        const pen = [pos.x - b.minX, b.maxX - pos.x, pos.z - b.minZ, b.maxZ - pos.z];
        const m = Math.min(...pen), i = pen.indexOf(m);
        if (i === 0) pos.x = b.minX - r; else if (i === 1) pos.x = b.maxX + r; else if (i === 2) pos.z = b.minZ - r; else pos.z = b.maxZ + r;
      }
    }
  }
  if (includeCircles) for (const c of W.circles) {
    const dx = pos.x - c.x, dz = pos.z - c.z, rr = c.r + r;
    const d2 = dx * dx + dz * dz;
    if (d2 < rr * rr && d2 > 1e-8) { const d = Math.sqrt(d2); pos.x = c.x + dx / d * rr; pos.z = c.z + dz / d * rr; }
  }
}

function hitPlayer(c) {
  G.integrity--;
  jumpscare({ vol: 0.9 });
  const a = Math.random() * Math.PI * 2;
  placeCrawler(c, P.pos.x + Math.cos(a) * 34, P.pos.z + Math.sin(a) * 34);
  c.grace = 2;
  if (G.integrity <= 0) die();
  else say(G.integrity === 1 ? 'SUIT INTEGRITY CRITICAL' : 'Suit breach! Keep them in sight!', 3, true);
}

function cropTrap() {
  G.oneShot.trap = true; G.hold.crops = 0; useUp();
  startScare('face', { obj: lunger, from: 1.6, dist: 0.75, dur: 0.7, after: () => say('It was IN the rack. It knew I always start with the crops.', 5, true) });
}

// Death is not a setback: the tape rewinds to the morning of the same day.
function die() {
  if (G.mode === 'dead') return;
  G.mode = 'dead';
  useUp(); hush();
  audio.staticBurst(2.5, 0.25);
  G.deaths = (G.deaths || 0) + 1;
  showScreen('clear', `<div class="osd big">◀◀ REWIND</div><div class="osd mid warn">SIGNAL LOST</div><div class="osd mid">${G.chaseCk ? 'ONE MINUTE EARLIER' : dateStr(G.day) + ' — AM 7:05'}</div>`);
  if (G.chaseCk) {
    const ck = G.chaseCk; G.chase = null;
    setTimeout(() => { hideScreen(); ck(); G.glitch = 1.1; say('Again. Don\'t stop. Don\'t look back.', 3.5, true); }, 2600);
    return;
  }
  setTimeout(() => {
    hideScreen();
    beginDay(G.day);
    G.glitch = 1.1;
    say(G.deaths > 1 ? 'Again. I\'ve done all of this before. Again.' : '...morning? I was... I was somewhere else. I don\'t remember waking up.', 5, true);
  }, 3400);
}

function updateCreatures(dt, t) {
  const d = G.day;
  let nearest = 1e9;
  // watcher (single tall figure on the horizon)
  if (watcher.mode === 'watch') {
    const w = watcher;
    w.obj.visible = !P.inside;
    w.obj.position.copy(w.pos);
    w.obj.rotation.y = Math.atan2(P.pos.x - w.pos.x, P.pos.z - w.pos.z);
    animateCrawler(w.obj, t, false, 1, { look: camera.position });
    const dist = w.pos.distanceTo(P.pos);
    if (!P.inside && isSeen(w.pos, 200, 3)) w.seenT += dt;
    if (!P.inside && (w.seenT > 1.6 || dist < 32)) {
      w.mode = 'off'; w.obj.visible = false;
      G.glitch = 0.9; audio.staticBurst(0.7, 0.2);
      setTimeout(() => say(d === 3 ? 'Was someone... standing there?' : 'It was watching me. It was RIGHT THERE.', 4, true), 700);
    }
  }
  for (const c of crawlers) {
    if (c.mode === 'off') { c.obj.visible = false; continue; }
    c.t += dt;
    c.grace = Math.max(0, c.grace - dt);
    const dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z;
    const dist = Math.hypot(dx, dz);
    let moving = false, spd = 1;
    if (c.mode === 'watch') {
      c.obj.visible = true;
      c.yaw = Math.atan2(dx, dz);
      if (!P.inside && dist < 15) {
        G.glitch = 0.8; audio.staticBurst(0.4, 0.15); audio.chatter(0.3, panOf(c.pos));
        const a = Math.random() * Math.PI * 2, r = 38 + Math.random() * 12;
        placeCrawler(c, Math.cos(a) * r, Math.sin(a) * r);
      }
    } else if (c.mode === 'run') {
      c.obj.visible = true;
      c.runT += dt;
      const total = c.runFrom.distanceTo(c.runTo) / 11;
      const k = c.runT / total;
      const p = c.runFrom.clone().lerp(c.runTo, k);
      c.pos.set(p.x, terrainHeight(p.x, p.z), p.z);
      c.yaw = Math.atan2(c.runTo.x - c.runFrom.x, c.runTo.z - c.runFrom.z);
      moving = true; spd = 1.8;
      if (k >= 1) { c.mode = 'off'; c.obj.visible = false; }
    } else if (c.mode === 'glimpse') {
      c.obj.visible = !P.inside;
      c.yaw = Math.atan2(dx, dz);
      c.seenT += dt;
      _ndc.set(c.pos.x, c.pos.y + 1.2, c.pos.z).project(camera);
      const centred = _ndc.z < 1 && Math.abs(_ndc.x) < 0.45 && Math.abs(_ndc.y) < 0.9;
      if (centred || c.seenT > 2.4 || dist < 8 || P.inside) {
        c.mode = 'off'; c.obj.visible = false;
        if (!P.inside) { G.glitch = Math.max(G.glitch, 0.3); audio.staticBurst(0.15, 0.06); }
      }
    } else if (c.mode === 'hunt') {
      c.obj.visible = true;
      if (P.inside || G.mode !== 'play' || G.chase) {
        // loiter around the hab, staring at it
        const hx = c.home.x - c.pos.x, hz = c.home.z - c.pos.z, hd = Math.hypot(hx, hz);
        if (hd > 0.5) { c.pos.x += hx / hd * 2 * dt; c.pos.z += hz / hd * 2 * dt; moving = true; }
        c.yaw = Math.atan2(-c.pos.x, -c.pos.z);
      } else {
        const seen = isSeen(c.pos, 70);
        c.yaw = Math.atan2(dx, dz);
        // held in the flashlight beam long enough, it breaks and scuttles back into the dark
        if (seen && G.flashlight && flash.intensity > 5 && dist < 16) {
          _ndc.set(c.pos.x, c.pos.y + 0.9, c.pos.z).project(camera);
          if (Math.abs(_ndc.x) < 0.4 && Math.abs(_ndc.y) < 0.6) c.lit = (c.lit || 0) + dt;
        } else c.lit = Math.max(0, (c.lit || 0) - dt * 0.5);
        if (c.lit > 1.1) {
          c.lit = 0;
          const a = Math.atan2(-dx, -dz) + (Math.random() - 0.5) * 0.8, r = 26 + Math.random() * 8;
          audio.screech(0.12, heard(panOf(c.pos))); G.glitch = Math.max(G.glitch, 0.4);
          placeCrawler(c, P.pos.x + Math.sin(a) * r, P.pos.z + Math.cos(a) * r);
          c.grace = 1.5;
        }
        if (!seen && c.grace <= 0) {
          spd = d === 7 ? 4.6 : 3.9;
          c.pos.x += dx / dist * spd * dt; c.pos.z += dz / dist * spd * dt;
          moving = true;
        }
        if (dist < 1.3 && G.mode === 'play') hitPlayer(c);
      }
      resolveCircle(c.pos, 0.5, false);
      c.pos.y = terrainHeight(c.pos.x, c.pos.z);
    }
    c.obj.position.copy(c.pos);
    c.obj.rotation.y = c.yaw;
    const huntOut = c.mode === 'hunt' && !P.inside && G.mode === 'play';
    const rage = huntOut && dist < 3 ? clamp((3 - dist) / 1.5, 0, 1) : 0;
    // they don't only crawl: still, and being looked at, they get up on their hind legs and stare back
    if (!moving) c.stillT = (c.stillT || 0) + dt; else c.stillT = 0;
    const stand = !moving && !rage && (c.mode === 'watch' || c.mode === 'glimpse' || (c.mode === 'hunt' && c.stillT > 0.6 && (P.inside || dist > 5))) ? 1 : 0;
    animateCrawler(c.obj, c.t, moving && !rage, spd / 3, { look: c.mode !== 'run' && !moving ? camera.position : null, rage, stand });
    if (!P.inside && c.obj.visible) nearest = Math.min(nearest, dist);
    // you hear them before you see them: skittering, chattering, rattling breath
    if (c.obj.visible && !P.inside && dist < 26 && G.mode === 'play') {
      c.snd = (c.snd ?? Math.random()) - dt;
      if (c.snd <= 0) {
        const pan = heard(panOf(c.pos)), v = clamp(1 - dist / 26, 0, 1);
        if (moving) { audio.skitter(0.25 * v, pan); c.snd = 0.28 + Math.random() * 0.25; if (Math.random() < 0.12) audio.chatter(0.25 * v, pan); }
        else { if (Math.random() < 0.5) audio.chatter(0.22 * v, pan); else audio.growl(0.22 * v, pan); c.snd = 2 + Math.random() * 4; }
      }
    }
  }
  // proximity interference — the tape degrades when they are close
  if (nearest < 14) G.glitch = Math.max(G.glitch, (14 - nearest) / 14 * 0.1);
  G.fear = clamp((22 - nearest) / 16, 0, 1);
}

// ------------------------------------------------------------- the stalker ----
// A tall thing that walks upright, slowly, and only while you aren't looking.
// Turn around and it has stopped, mid-stride, closer than it was.
const stalker = { obj: makeCrawler(true), on: false, pos: V(), seen: 0, seenOnce: false, step: 0, cool: 30, t: 0 };
stalker.obj.visible = false; scene.add(stalker.obj);
function updateStalker(dt, t) {
  const S = stalker, d = G.day;
  const allowed = (d === 4 || d >= 6) && !P.inside && G.mode === 'play' && !G.chase && !G.scare && P.zone === 'out';
  if (!allowed) { if (S.on && (P.inside || G.chase)) { S.on = false; S.obj.visible = false; } return; }
  S.t += dt;
  if (!S.on) {
    S.cool -= dt;
    if (S.cool > 0 || (G.outT || 0) < 18) return;
    // somewhere behind you, out at the edge of the light
    camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
    const a = (Math.random() - 0.5) * 1.2, r = d === 4 ? 46 : 38;
    const dir = _fwd.clone().negate().applyAxisAngle(V(0, 1, 0), a);
    S.pos.set(P.pos.x + dir.x * r, 0, P.pos.z + dir.z * r); S.pos.y = terrainHeight(S.pos.x, S.pos.z);
    if (isSeen(S.pos, 999, 2)) { S.cool = 3; return; }
    S.on = true; S.seen = 0; S.seenOnce = false; S.obj.visible = true; S.obj.userData.planted = false;
    S.obj.position.copy(S.pos);
    return;
  }
  const dx = P.pos.x - S.pos.x, dz = P.pos.z - S.pos.z, dist = Math.hypot(dx, dz);
  const seen = isSeen(S.pos, 120, 2.2);
  const lit = seen && G.flashlight && dist < 22;
  S.obj.rotation.y = Math.atan2(dx, dz);
  if (seen) {
    S.seen += dt;
    if (!S.seenOnce && S.seen > 0.25) {
      S.seenOnce = true;
      audio.cue('swell'); G.glitch = Math.max(G.glitch, 0.35);
      say(dist > 25 ? 'Someone is standing out there. Standing UP.' : 'It was closer. It was closer than that.', 3.5, true);
    }
    animateCrawler(S.obj, t, false, 1, { look: camera.position });
    // stared at in the light long enough, it is simply not there any more
    if (lit && S.seen > 3.5) { S.on = false; S.obj.visible = false; S.cool = 40 + Math.random() * 25; G.glitch = Math.max(G.glitch, 0.6); audio.staticBurst(0.5, 0.18); }
  } else {
    S.seen = 0;
    const v = d === 4 ? 1.9 : 2.6;
    S.pos.x += dx / dist * v * dt; S.pos.z += dz / dist * v * dt;
    S.pos.y = terrainHeight(S.pos.x, S.pos.z);
    animateCrawler(S.obj, t, true, 1, { walk: v });
    S.step -= dt;
    if (S.step <= 0) { S.step = 0.6 / v * 1.6; audio.step(true); audio.clawStep(clamp(0.35 - dist / 120, 0.04, 0.3), heard(panOf(S.pos))); }
  }
  S.obj.position.copy(S.pos);
  if (dist < 22) G.fear = Math.max(G.fear || 0, clamp(1 - dist / 22, 0, 1) * 0.8);
  // it reaches you
  if (dist < 2.4) {
    S.on = false; S.cool = 45 + Math.random() * 30;
    if (d === 4) { S.obj.visible = false; G.glitch = 1.1; audio.staticBurst(0.8, 0.25); audio.whisper(0); say('...it was right behind me. Breathing.', 4, true); }
    else {
      G.mode = 'transition';
      camera.getWorldDirection(_fwd);
      // it stoops, and its face is in yours
      faceInto(S.obj, camera.position, _fwd, 0.75, t, 1);
      jumpscare({ vol: 1, reach: 0.6 });
      setTimeout(() => {
        S.obj.visible = false; G.mode = 'play';
        G.integrity--;
        if (G.integrity <= 0) die(); else say(G.integrity === 1 ? 'SUIT INTEGRITY CRITICAL' : 'Suit breach. Don\'t turn your back on it.', 3.5, true);
      }, 700);
    }
  }
}

// ------------------------------------------------------------ jumpscares ----
const scareFig = makeCrawler(true); scareFig.scale.setScalar(0.5); scareFig.visible = false; scene.add(scareFig);
const lunger = makeCrawler(false); lunger.visible = false; scene.add(lunger);
const _sv = V(0, 0, 0), _sf = V(0, 0, 0), _hw = V(0, 0, 0);

// -1 (left) .. 1 (right) relative to where the player is looking
function panOf(pos) {
  _sv.subVectors(pos, camera.position); _sv.y = 0; _sv.normalize();
  return clamp(_sv.x * Math.cos(P.yaw) - _sv.z * Math.sin(P.yaw), -1, 1);
}
// helmet strobe: lights the thing in your face for the few frames that matter
const scareLight = new THREE.PointLight(0xe4ecff, 0, 10, 1.4);
scareLight.position.set(0, 0.35, 0.2); camera.add(scareLight);
function jumpscare({ vol = 1, pan = 0, red = true, reach = 0 } = {}) {
  scareLight.position.z = 0.2 - reach; // throw the strobe out to whatever is further away
  audio.jumpscare(vol, pan);
  // keep the picture readable on the hit; the tape tears afterwards
  G.glitch = Math.max(G.glitch, 0.12); G.shake = Math.max(G.shake, 1.1); G.fovKick = 1; G.scareLit = 1;
  G.tearAt = time + 0.7; G.redAt = red ? time + 0.15 : 0;
  navigator.vibrate?.(280);
}
// put a creature's face `dist` metres in front of a viewpoint, staring into it
function faceInto(obj, eye, fwd, dist, t, rage = 1) {
  _sf.copy(fwd); _sf.y = 0; _sf.normalize();
  obj.position.set(eye.x + _sf.x * (dist + 0.8), obj.position.y, eye.z + _sf.z * (dist + 0.8));
  obj.rotation.y = Math.atan2(-_sf.x, -_sf.z);
  animateCrawler(obj, t, false, 1, { look: eye, rage });
  obj.updateMatrixWorld(true);
  obj.userData.head.getWorldPosition(_hw);
  const tx = eye.x + fwd.x * dist, ty = eye.y + fwd.y * dist - 0.05, tz = eye.z + fwd.z * dist;
  obj.position.x += tx - _hw.x; obj.position.y += ty - _hw.y; obj.position.z += tz - _hw.z;
}
function startScare(kind, extra = {}) {
  if (G.oneShot['scare_' + kind] || G.scare) return;
  G.oneShot['scare_' + kind] = true;
  G.scare = { kind, t: 0, stage: 0, ...extra };
}
function endScare() {
  scareFig.visible = false; lunger.visible = false; G.blackout = false; G.scare = null;
}

function updateScares(dt, t) {
  const d = G.day;
  // triggers that depend on where the player is
  if (G.mode === 'play' && !P.inside) G.outT = (G.outT || 0) + dt;
  if (d === 5 && G.mode === 'play' && !P.inside && G.outT > 6 && !G.oneShot.behindBeat && !G.beat && !G.scare) {
    // first it follows you; then it goes quiet; then it is behind you
    G.oneShot.behindBeat = true;
    startBeat({ cue: 'outside', dur: 24, where: 'out', silence: 2.2, onPeak: () => { G.behindNow = true; } });
  }
  if (G.behindNow && G.mode === 'play' && !P.inside && !G.scare) {
    G.behindNow = false;
    camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
    _sv.set(P.pos.x - _fwd.x * 2.6, 0, P.pos.z - _fwd.z * 2.6);
    resolveCircle(_sv, 0.7);
    if (Math.hypot(_sv.x - P.pos.x, _sv.z - P.pos.z) > 1.8) {
      lunger.position.set(_sv.x, terrainHeight(_sv.x, _sv.z), _sv.z);
      lunger.rotation.y = Math.atan2(P.pos.x - _sv.x, P.pos.z - _sv.z);
      startScare('behind');
      if (G.scare) { lunger.visible = true; lunger.userData.planted = false; }
    } else G.behindNow = true; // try again next frame
  }
  if (G.stalkCam !== undefined) {
    if (G.mode === 'cams' && G.camIdx === G.stalkCam) {
      // perfectly still, head cocked, staring into the lens
      W.secCams[G.stalkCam].cam.getWorldPosition(_sv);
      animateCrawler(lunger, t, false, 1, { look: _sv });
    } else if (!G.scare) { lunger.visible = false; G.stalkCam = undefined; }
  }
  if (G.mode !== 'cams') G.camTension = 0;
  const S = G.scare;
  if (!S) return;
  S.t += dt;
  if (S.kind === 'blackout') {
    if (!P.inside) { endScare(); return; }
    if (S.stage === 0) { S.stage = 1; G.blackout = true; audio.thud(40, 0.7); audio.creak(0.3); }
    if (S.stage === 1 && S.t > 1.3) { S.stage = 2; audio.whisper(); }
    if (S.stage === 2 && S.t > 2.6) {
      // the lights come back... and it is right there
      S.stage = 3; G.blackout = false;
      camera.getWorldDirection(_fwd);
      scareFig.position.y = 0.1;
      faceInto(scareFig, camera.position, _fwd, 0.85, t);
      scareFig.visible = true;
      jumpscare({ vol: 1 });
    }
    if (S.stage === 3) animateCrawler(scareFig, t, false, 1, { look: camera.position, rage: 0.6 });
    if (S.stage === 3 && S.t > 3.15) { S.stage = 4; G.blackout = true; scareFig.visible = false; }
    if (S.stage === 4 && S.t > 3.9) {
      endScare(); G.flicker = 0.6;
      setTimeout(() => say('No. No no no. There is NOTHING in here with me.', 4.5, true), 600);
    }
  } else if (S.kind === 'behind') {
    if (P.inside || G.mode !== 'play') { endScare(); return; }
    const dist = Math.hypot(lunger.position.x - P.pos.x, lunger.position.z - P.pos.z);
    if (S.stage === 0) {
      animateCrawler(lunger, t, false, 1, { look: camera.position });
      if (S.t < 0.05) audio.silence(true);
      if (S.t > 0.6 && !S.g1) { S.g1 = true; audio.silence(false); audio.growl(0.45, panOf(lunger.position)); }
      if (S.t > 4 && !S.g2) { S.g2 = true; audio.chatter(0.35, panOf(lunger.position)); }
      if (S.t > 8 && !S.g3) { S.g3 = true; audio.growl(0.5, panOf(lunger.position)); }
      if (isSeen(lunger.position, 8, 1.0)) { S.stage = 1; S.t0 = S.t; jumpscare({ vol: 1, pan: panOf(lunger.position) }); }
      else if (S.t > 16) { endScare(); }
    }
    if (S.stage === 1) {
      // it lunges into your visor
      const k = Math.min(1, (S.t - S.t0) / 0.22);
      if (dist > 0.95) {
        lunger.position.x += (P.pos.x - lunger.position.x) * k * 0.5;
        lunger.position.z += (P.pos.z - lunger.position.z) * k * 0.5;
        lunger.position.y = terrainHeight(lunger.position.x, lunger.position.z);
      }
      lunger.rotation.y = Math.atan2(P.pos.x - lunger.position.x, P.pos.z - lunger.position.z);
      animateCrawler(lunger, t, false, 1, { look: camera.position, rage: 1 });
      if (S.t - S.t0 > 0.55) {
        G.glitch = 1.4; audio.staticBurst(0.8, 0.25); endScare();
        setTimeout(() => say('IT WAS RIGHT BEHIND ME. It was breathing on my visor.', 5, true), 700);
      }
    }
  } else if (S.kind === 'face') {
    // something lunges into your face from wherever you happen to be looking
    const o = S.obj, dl = S.delay || 0;
    if (S.t < dl) { o.visible = false; return; }
    if (!S.hit) { S.hit = true; o.visible = true; o.userData.planted = false; jumpscare({ vol: 1 }); }
    camera.getWorldDirection(_fwd);
    const k = clamp((S.t - dl) / 0.18, 0, 1);
    faceInto(o, camera.position, _fwd, S.from + (S.dist - S.from) * k, t);
    if (S.t - dl > S.dur) { const after = S.after; endScare(); insertFrame(); G.glitch = 1.2; if (after) after(); }
  } else if (S.kind === 'camlunge') {
    if (G.mode !== 'cams' || G.camIdx !== S.cam) { endScare(); return; }
    const sc = W.secCams[S.cam].cam;
    sc.getWorldPosition(_sv); sc.getWorldDirection(_fwd);
    if (S.stage === 0) {
      // it is standing much closer now. It doesn't move. Everything goes quiet.
      S.stage = 0.5;
      const sp = camSpot(sc, S.trap ? 4 : 7); sc.getWorldPosition(_sv); sc.getWorldDirection(_fwd);
      S.from = V(sp.x, 0, sp.z);
      lunger.position.set(S.from.x, terrainHeight(S.from.x, S.from.z), S.from.z);
      lunger.rotation.y = Math.atan2(_sv.x - S.from.x, _sv.z - S.from.z);
      lunger.visible = true; lunger.userData.planted = false; G.stalkCam = undefined;
      audio.silence(true); G.camTension = 0;
    }
    if (S.stage === 0.5) {
      animateCrawler(lunger, t, false, 1, { look: _sv });
      if (S.t > (S.trap ? 0.9 : 1.6)) { S.stage = 1; S.t1 = S.t; audio.silence(false); audio.skitter(0.4, 0); }
    }
    if (S.stage === 1) {
      const k = Math.min(1, (S.t - S.t1) / 0.5);
      const x = S.from.x + (_sv.x + _fwd.x * 3 - S.from.x) * k, z = S.from.z + (_sv.z + _fwd.z * 3 - S.from.z) * k;
      lunger.position.set(x, terrainHeight(x, z), z);
      lunger.rotation.y = Math.atan2(_sv.x - x, _sv.z - z);
      animateCrawler(lunger, t, true, 2);
      if (Math.random() < dt * 10) audio.skitter(0.4, 0);
      if (k >= 1) { S.stage = 2; S.t0 = S.t; faceInto(lunger, _sv, _fwd, 0.55, t); jumpscare({ vol: 1 }); }
    }
    if (S.stage === 2) {
      faceInto(lunger, _sv, _fwd, 0.55, t);
      if (S.t - S.t0 > 0.6) {
        G.camDead.add(S.cam); lunger.visible = false; endScare();
        audio.staticBurst(1.2, 0.2); viewCam();
        const trap = S.trap;
        setTimeout(() => say(trap ? 'It was waiting on the first camera. It knows I always check them first.' : 'It broke the camera. It KNEW I was watching.', 5, true), 900);
      }
    }
  }
}

// ------------------------------------------------------- tension director ----
// Every scare is earned: a build (sounds creeping closer, lights sagging, the
// tension bed rising), then a hard drop into silence where only your own
// breathing remains, then the scare... or nothing at all. The fake-outs are
// what keep the real ones unpredictable.
const glimpse = crawlers[8];
const WINDOW_POS = V(7.2, 1.7, 0);
function startBeat(opts) {
  if (G.beat || G.scare || G.chase) return false;
  G.beat = { t: 0, dur: 20, cue: 'hull', phase: 'build', nextCue: 1.2, pan: Math.random() < 0.5 ? -1 : 1, silence: 1.1 + Math.random() * 1.4, ...opts };
  return true;
}
function endBeat() {
  G.beat = null; G.dim = 0;
  audio.silence(false);
  if (glimpse.mode === 'glimpse') { glimpse.mode = 'off'; glimpse.obj.visible = false; }
  G.beatCool = 55 + Math.random() * 60;
}
function playCue(B, k) {
  const vol = 0.12 + k * 0.5;
  if (B.cue === 'hull') {
    // knocking that works its way around the hull toward you
    B.lastPan = B.pan * Math.cos(k * Math.PI * 1.2);
    audio.knock(k > 0.6 ? 2 : 1, vol, B.lastPan, 0.55 - k * 0.2);
  } else if (B.cue === 'roof') {
    // footsteps crossing the roof, slowing as they reach the spot above you
    B.lastPan = B.pan * (1 - 1.15 * k);
    audio.roofStep(vol * 0.8, B.lastPan);
    if (k < 0.8) setTimeout(() => audio.roofStep(vol * 0.7, B.lastPan * 0.9), 380 + k * 500);
  } else if (B.cue === 'glass') {
    // tapping on the window, always from the window
    B.lastPan = panOf(WINDOW_POS);
    const n = 1 + Math.floor(Math.random() * (1 + k * 3));
    for (let i = 0; i < n; i++) setTimeout(() => audio.tap(0.08 + k * 0.3, B.lastPan), i * (160 + Math.random() * 120));
  } else if (B.cue === 'outside') {
    // something keeping pace with you just outside the light
    B.lastPan = (Math.random() < 0.5 ? -1 : 1) * (0.5 + Math.random() * 0.5);
    audio.skitter(0.06 + k * 0.25, B.lastPan);
    if (k > 0.55 && Math.random() < 0.4) setTimeout(() => audio.chatter(0.1 + k * 0.2, B.lastPan), 500);
    if (k > 0.3 && glimpse.mode === 'off' && Math.random() < 0.45) spawnGlimpse();
  } else if (B.cue === 'radio') {
    audio.staticBurst(0.15 + k * 0.4, 0.05 + k * 0.18);
    G.glitch = Math.max(G.glitch, k * 0.4);
  }
  G.lastCuePan = B.lastPan;
  if (k > 0.65 && Math.random() < 0.3) setTimeout(() => audio.whisper(B.lastPan), 300);
  if (P.inside && k > 0.45 && Math.random() < 0.35) G.flicker = Math.max(G.flicker, 0.25);
}
function spawnGlimpse() {
  // a figure at the very edge of your vision, gone the moment you look at it
  camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  const side = Math.random() < 0.5 ? -1 : 1, a = Math.atan2(_fwd.x, _fwd.z) + side * (0.62 + Math.random() * 0.12);
  const r = 17 + Math.random() * 8;
  const x = P.pos.x + Math.sin(a) * r, z = P.pos.z + Math.cos(a) * r;
  _sv.set(x, 0, z); resolveCircle(_sv, 0.8);
  placeCrawler(glimpse, _sv.x, _sv.z);
  glimpse.yaw = Math.atan2(P.pos.x - _sv.x, P.pos.z - _sv.z);
  glimpse.mode = 'glimpse'; glimpse.seenT = 0; glimpse.obj.userData.planted = false;
}
function fakeOut() {
  // ...nothing. The air comes back on.
  const r = Math.random();
  if (r < 0.45) { audio.release(); if (Math.random() < 0.4) setTimeout(() => say(P.inside ? '...just the pressure valve.' : '...nothing. There\'s nothing there.', 3), 900); }
  else if (r < 0.75) { audio.knock(1, 0.7, Math.random() < 0.5 ? -0.9 : 0.9); G.shake = 0.15; }
  else { G.flicker = 0.9; audio.spark(); }
}
function updateBeat(dt) {
  const d = G.day;
  G.beatCool = Math.max(0, (G.beatCool ?? 40) - dt);
  // unscripted builds from day 3 on; most of them go nowhere
  if (!G.beat && !G.scare && G.mode === 'play' && d >= 3 && G.beatCool <= 0 && !(d >= 6 && !P.inside)) {
    const inside = P.inside;
    startBeat({ cue: inside ? (Math.random() < 0.5 ? 'hull' : 'roof') : 'outside', dur: 14 + Math.random() * 12, fake: true, where: inside ? 'in' : 'out' });
  }
  let ten = 0;
  const B = G.beat;
  if (B) {
    const dead = ['screen', 'transition', 'dead', 'cine', 'end', 'title'].includes(G.mode);
    if (dead || (B.where === 'in' && !P.inside) || (B.where === 'out' && P.inside)) endBeat();
    else {
      B.t += dt;
      const k = clamp(B.t / B.dur, 0, 1);
      const ready = (B.allowOverlay || G.mode === 'play') && (!B.peakWhen || B.peakWhen());
      if (B.phase === 'build') {
        ten = k;
        if (P.inside) G.dim = 0.6 * k * k;
        B.nextCue -= dt;
        if (B.nextCue <= 0) { playCue(B, k); B.nextCue = (4.6 - 3.4 * k) * (0.7 + Math.random() * 0.6); }
        if (k >= 1 && ready) { B.phase = 'silence'; B.st = 0; audio.silence(true); if (P.inside) G.dim = 0.7; }
      } else {
        B.st += dt;
        if (B.st >= B.silence && ready) {
          const { fake, onPeak } = B;
          endBeat();
          if (fake) fakeOut(); else onPeak();
        }
      }
    }
  }
  if (G.mode === 'cams' && G.camTension) ten = Math.max(ten, G.camTension);
  G.tension = ten;
  audio.setTension(Math.max(ten, (G.fear || 0) * 0.75));
}

// window scare (inside, facing east window)
function updateWindowScare(dt) {
  const d = G.day;
  if (G.windowT >= 0 && windowFace.visible) {
    // slams into the glass, hands first, then claws at it
    G.windowT += dt;
    // pressed against the glass at eye level, staring in
    _sf.set(1, 0, 0);
    faceInto(windowFace, camera.position, _sf, 7.3 - camera.position.x + Math.max(0, 0.6 - G.windowT * 6), time, 0.3);
    if (G.windowT > 0.75 && G.flicker <= 0) G.flicker = 0.5;
    if (G.windowT > 1.1) { windowFace.visible = false; G.windowT = -1; say('IT WAS AT THE WINDOW.', 3.5, true); }
  }
  const key = 'window';
  if (!P.inside || G.oneShot[key] || d !== 4) return;
  if (d === 4 && !G.done.has('cams')) return;
  // tapping on the glass draws you over; it shows itself only once you stand there and look
  if (!G.beat && !G.scare && G.mode === 'play') {
    startBeat({ cue: 'glass', dur: 16, where: 'in', silence: 1.3 + Math.random(), peakWhen: lookingAtWindow, onPeak: windowReveal });
  }
}
function lookingAtWindow() {
  camera.getWorldDirection(_fwd);
  return P.inside && P.pos.x > 3.6 && _fwd.x > 0.85 && Math.abs(P.pos.z) < 3;
}
function windowReveal() {
  {
    G.oneShot.window = true;
    windowFace.visible = true;
    windowFace.position.set(7.55, 0, clamp(P.pos.z, -1.5, 1.5));
    windowFace.rotation.y = -Math.PI / 2;
    G.windowT = 0;
    jumpscare({ vol: 0.9, reach: Math.max(0, 7.2 - P.pos.x + 0.2) });
  }
}

// --------------------------------------------------------- camera feeds ----
function enterCams() {
  G.mode = 'cams';
  useUp();
  if (pointerLocked) document.exitPointerLock?.();
  G.camIdx = 0;
  $('camhud').classList.remove('hidden');
  $('touch').classList.add('hidden');
  $('crosshair').classList.add('hidden');
  $('prompt').classList.add('hidden');
  audio.staticBurst(0.3, 0.12);
  noteHabit('cams');
  viewCam();
  // day 5: you always check the cameras first. It knows.
  if (G.day === 5 && G.trap === 'cams' && !G.oneShot.trap && !G.night) {
    G.oneShot.trap = true;
    startScare('camlunge', { cam: 0, trap: true });
  }
}
function switchCam(dir) {
  const n = W.secCams.length;
  G.camIdx = (G.camIdx + dir + n) % n;
  audio.staticBurst(0.2, 0.1); G.glitch = Math.max(G.glitch, 0.5);
  G.camSwitches = (G.camSwitches || 0) + 1;
  viewCam();
  // day 5: it shows up on the feeds, a little closer every time you switch
  if (G.day === 5 && G.camIdx !== 2 && !G.camDead.has(G.camIdx) && !G.oneShot.scare_camlunge) {
    G.camStalkN = (G.camStalkN || 0) + 1;
    if (G.camStalkN === 1) camStalk(30, 0.35);
    else if (G.camStalkN === 2) camStalk(12, 0.7);
    else startScare('camlunge', { cam: G.camIdx });
  }
}
// a spot `dist` ahead of a camera that the camera can actually see (no building in the way)
function segHitsBox(ax, az, bx, bz, b) {
  let t0 = 0, t1 = 1;
  const dx = bx - ax, dz = bz - az;
  for (const [p, d, lo, hi] of [[ax, dx, b.minX, b.maxX], [az, dz, b.minZ, b.maxZ]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u0 = (lo - p) / d, u1 = (hi - p) / d; if (u0 > u1) [u0, u1] = [u1, u0];
    t0 = Math.max(t0, u0); t1 = Math.min(t1, u1); if (t0 > t1) return false;
  }
  return true;
}
function camSpot(sc, dist) {
  sc.getWorldPosition(_sv); sc.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
  const base = Math.atan2(_fwd.x, _fwd.z);
  for (const m of [1, 0.8, 0.6, 1.25, 0.45, 1.5]) for (const da of [0, 0.22, -0.22, 0.4, -0.4]) {
    const a = base + da, r = dist * m;
    const x = _sv.x + Math.sin(a) * r, z = _sv.z + Math.cos(a) * r;
    if (!W.colliders.some((b) => segHitsBox(_sv.x, _sv.z, x, z, { minX: b.minX - 0.6, maxX: b.maxX + 0.6, minZ: b.minZ - 0.6, maxZ: b.maxZ + 0.6 }))
      && !W.circles.some((c) => Math.hypot(c.x - x, c.z - z) < c.r + 0.8)) return { x, z };
  }
  return { x: _sv.x + _fwd.x * dist, z: _sv.z + _fwd.z * dist };
}
function camStalk(dist, ten) {
  const sc = W.secCams[G.camIdx].cam;
  const { x, z } = camSpot(sc, dist);
  sc.getWorldPosition(_sv);
  lunger.position.set(x, terrainHeight(x, z), z);
  lunger.rotation.y = Math.atan2(_sv.x - x, _sv.z - z);
  lunger.visible = true; lunger.userData.planted = false;
  G.stalkCam = G.camIdx; G.camTension = ten;
}
function viewCam() {
  const i = G.camIdx, d = G.day;
  const sc = W.secCams[i];
  sc.cam.aspect = innerWidth / innerHeight; sc.cam.updateProjectionMatrix();
  $('cam-name').textContent = sc.name + (i === 2 ? '' : '  · IR');
  ALL_GHOSTS.forEach((g) => (g.visible = false));
  const noSig = (d === 6 && (i === 0 || i === 1)) || G.camDead.has(i);
  $('cam-nosig').classList.toggle('hidden', !noSig);
  if (d === 3 && i === 0) G_SOLAR.visible = true;
  if (d === 4 && i === 2) {
    camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
    G_BEHIND.position.set(P.pos.x - _fwd.x * 0.9, 0.05, P.pos.z - _fwd.z * 0.9);
    faceTo(G_BEHIND, P.pos.x, P.pos.z);
    G_BEHIND.visible = true;
    G.oneShot.behind = true;
  }
  if (d === 5 && i === 1) G_HAB.forEach((g) => (g.visible = true));
  if (d === 6 && i === 3) G_EYE.visible = true;
  drawCamScratch(i);
  mimicGhost.visible = false;
  if (G.night === 4 && i === 4) {
    // nobody at the hatch... the first time
    const N = G.nightState;
    N.cam5 = (N.cam5 || 0) + 1;
    if (N.cam5 === 1) setTimeout(() => G.mode === 'cams' && say('There\'s no one at the hatch. There\'s no one there.', 4, true), 700);
    if (N.cam5 >= 2 || (N.line || 0) >= 5) {
      mimicGhost.visible = true; N.ghostShown = true;
      mimicGhost.position.set(-9.25, 2.45, 0.25);
      mimicGhost.rotation.set(0, Math.atan2(-14.2 + 9.25, 3.4 - 0.25), 0);
      mimicGhost.userData.planted = false;
      animateCrawler(mimicGhost, time, false, 1, { look: sc.cam.position });
    }
  }
  G.camSeen.add(i);
  if (G.camSeen.size >= W.secCams.length && hasOpen('cams')) setTimeout(() => G.mode === 'cams' && completeTask('cams'), 600);
}
function exitCams() {
  ALL_GHOSTS.forEach((g) => (g.visible = false));
  mimicGhost.visible = false;
  $('cam-scratch').classList.add('hidden');
  if (G.day >= 4) insertFrame();
  $('camhud').classList.add('hidden');
  $('crosshair').classList.remove('hidden');
  setHudVisible(true);
  G.mode = 'play';
  if (G.camSeen.size < W.secCams.length && hasOpen('cams')) say(`Checked ${G.camSeen.size}/${W.secCams.length} cameras.`, 3);
  if (G.oneShot.behind && !G.oneShot.behindDone) {
    G.oneShot.behindDone = true;
    G.flicker = 1.2; audio.cue('pulse'); G.glitch = 1;
    setTimeout(() => say('Camera 3. There was something standing RIGHT BEHIND ME.', 5, true), 900);
  }
  if (G.day === 3 && G.camSeen.has(0) && !G.oneShot.solarSeen) { G.oneShot.solarSeen = true; say('Camera 1... someone standing by the solar array?', 4.5); }
  if (G.day === 6 && G.camSeen.has(3) && !G.oneShot.eyeSeen) { G.oneShot.eyeSeen = true; say('That was an eye. Pressed right against the lens.', 4.5); }
}

// -------------------------------------------------------- ambient events ----
function ambientEvent() {
  const d = G.day;
  if (G.chase) return;
  const pool = [];
  if (d >= 2) pool.push('knock');
  if (d >= 3) pool.push('flicker', 'whisper');
  if (d >= 4) pool.push('static', 'flicker', 'cue');
  if (d >= 5) pool.push('groan', 'groan');
  if (!pool.length) return;
  const e = pool[Math.floor(Math.random() * pool.length)];
  if (e === 'knock' && P.inside) { audio.knock(2 + Math.floor(Math.random() * 3)); G.shake = 0.05; }
  if (e === 'flicker') { G.flicker = 0.6 + Math.random() * 0.8; audio.spark(); }
  if (e === 'whisper') audio.whisper();
  if (e === 'cue') audio.cue(Math.random() < 0.5 ? 'cry' : 'scrape');
  if (e === 'static') { audio.staticBurst(0.8, 0.12); G.glitch = 0.6; }
  if (e === 'groan') { audio.groan(0.2 + (d - 5) * 0.12, 7); G.shake = 0.1; }
}

// ------------------------------------------------------------ cinematic ----
const fx = [];
const debrisGeo = new THREE.BoxGeometry(1, 0.6, 1.4);
const debrisMat = new THREE.MeshBasicMaterial({ color: 0xffa040, fog: false });
const hullBitMat = new THREE.MeshLambertMaterial({ color: 0xcfcac0, fog: false });
function spawnExplosion(pos, scale = 1) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ship.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
  s.position.copy(pos); s.scale.setScalar(10 * scale);
  scene.add(s);
  fx.push({ obj: s, type: 'ball', life: 0, max: 3.2, scale });
  fxLight.position.copy(pos); fxLight.intensity = 60000 * scale;
  for (let i = 0; i < 46 * scale; i++) {
    const m = new THREE.Mesh(debrisGeo, i % 3 ? debrisMat : hullBitMat);
    m.position.copy(pos);
    m.scale.setScalar(0.5 + Math.random() * 2 * scale);
    const v = V(Math.random() - 0.5, Math.random() - 0.25, Math.random() - 0.5).normalize().multiplyScalar(20 + Math.random() * 45 * scale);
    scene.add(m);
    fx.push({ obj: m, type: 'debris', vel: v, spin: V(Math.random() * 6, Math.random() * 6, 0), life: 0, max: 9 });
  }
}
function updateFx(dt) {
  fxLight.intensity *= Math.pow(0.12, dt);
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i];
    f.life += dt;
    if (f.type === 'ball') {
      f.obj.scale.setScalar((10 + f.life * 70) * f.scale);
      f.obj.material.opacity = Math.max(0, 1 - f.life / f.max);
    } else if (f.type === 'debris') {
      f.vel.y -= 6 * dt;
      f.obj.position.addScaledVector(f.vel, dt);
      f.obj.rotation.x += f.spin.x * dt; f.obj.rotation.y += f.spin.y * dt;
      const gy = terrainHeight(f.obj.position.x, f.obj.position.z);
      if (f.obj.position.y < gy) { f.obj.position.y = gy; f.vel.set(0, 0, 0); f.spin.set(0, 0, 0); }
    } else if (f.type === 'wreck') {
      f.vel.y -= 9 * dt;
      f.obj.position.addScaledVector(f.vel, dt);
      f.obj.rotation.x += dt * 1.3; f.obj.rotation.z += dt * 0.7;
      if (Math.random() < 0.6) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: ship.glowTex, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true }));
        s.position.copy(f.obj.position); s.scale.setScalar(8);
        scene.add(s); fx.push({ obj: s, type: 'trail', life: 0, max: 1.4 });
      }
      const gy = terrainHeight(f.obj.position.x, f.obj.position.z);
      if (f.obj.position.y < gy + 2 && !f.crashed) {
        f.crashed = true; f.obj.visible = false;
        spawnExplosion(f.obj.position.clone(), 1.2);
        audio.explosion(0.8); G.shake = 1.0; G.flashA = 0.5;
      }
    } else if (f.type === 'trail') {
      f.obj.material.opacity = Math.max(0, 1 - f.life / f.max);
      f.obj.scale.setScalar(8 + f.life * 10);
    }
    if (f.life > f.max && f.type !== 'debris' && f.type !== 'wreck') { scene.remove(f.obj); fx.splice(i, 1); }
  }
}

const cine = { look: V(), fov: 72, wreck: null, radioIdx: 0, stage: 0, ev: {} };
// the lander comes down out of the north-east, in front of it
const SHIP_FROM = V(260, 1150, -520), SHIP_LOW = V(-56, 150, -16), SHIP_ABORT = V(-150, 560, -330), SHIP_TO = V(-62, 70, -12);

function startCinematic() {
  G.mode = 'cine'; G.cineT = 0;
  useUp();
  if (pointerLocked) document.exitPointerLock?.();
  $('touch').classList.add('hidden');
  $('prompt').classList.add('hidden');
  $('crosshair').classList.add('hidden');
  $('tasks').classList.add('hidden');
  hideAllCrawlers();
  W.padLights.forEach((m) => m.material.color.setHex(0xffcc66));
  W.beaconLamp.material.color.setHex(0xff2200);
  audio.chirp();
  camera.getWorldDirection(_fwd);
  cine.look.copy(camera.position).addScaledVector(_fwd, 50);
  cine.fov = camera.fov;
  ship.group.position.copy(SHIP_FROM);
  ship.group.rotation.set(0.25, 0, -0.2);
  ship.light.intensity = 0;
  cine.radioIdx = 0; cine.stage = 0; cine.ev = {}; cine.caught = false; cine.wreck = null;
  colossus.reach.k = 0; colossus.reach.grip = 0; colossus.open = 0;
  say('Beacon lit.', 2, true);
}

const _a = V(), _b = V(), _c = V(), _d = V(), _sv0 = V(), _palm = V();
function updateCinematic(dt, t) {
  const ct = (G.cineT += dt);
  const C = colossus, E = cine.ev;
  const once = (k, at, fn) => { if (ct >= at && !E[k]) { E[k] = true; fn(); } };
  // radio lines
  while (cine.radioIdx < CINE_RADIO.length && ct >= CINE_RADIO[cine.radioIdx].t) {
    const r = CINE_RADIO[cine.radioIdx++];
    say(r.text, 3.2, true); audio.chirp(); audio.staticBurst(0.3, 0.08);
  }
  W.beaconLight.intensity = 400 * (0.6 + 0.4 * Math.sin(t * 8));
  const sm = (a, b) => { const k = clamp((ct - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  // ---- the lander: descends, sees it, aborts, climbs, is taken ----
  const prev = _sv0.copy(ship.group.position);
  if (!cine.caught) {
    if (ct < 8.2) {
      ship.group.position.lerpVectors(SHIP_FROM, SHIP_LOW, ease(clamp(ct / 8.2, 0, 1)));
      ship.group.rotation.set(0.25 * (1 - ct / 8.2), 0, -0.2 * (1 - ct / 8.2));
    } else {
      // full burn: nose up, climbing away from it
      const k = clamp((ct - 8.2) / 3.6, 0, 1);
      ship.group.position.lerpVectors(SHIP_LOW, SHIP_ABORT, k * k);
      ship.group.rotation.set(-0.5 * k, 0, 0.35 * k + Math.sin(ct * 9) * 0.04 * k);
    }
    ship.group.position.y += Math.sin(ct * 0.8) * 2;
    ship.light.intensity = 3000 * clamp(ct / 3, 0, 1) * (ct > 8.2 ? 1.6 : 1);
    ship.glow.scale.setScalar((ct > 8.2 ? 46 : lerp(70, 26, ease(clamp(ct / 8, 0, 1)))) + Math.sin(t * 30) * 4);
    ship.nav.forEach((n, i) => (n.visible = Math.sin(t * 5 + i * 3) > 0));
  }
  // ---- its head follows the lander down; its eyes snap open ----
  C.lookK = 1;
  if (ct < 15.5) C.lookAt = _d.copy(cine.caught ? C.handWorld(_c) : ship.group.position);
  else C.lookAt = camera.position;
  C.lift = ct < 15.5 ? 1 : lerp(1, 0.55, sm(15.5, 20));
  C.crouch = ct < 15.5 ? 0 : 0.3 * sm(15.5, 21); // it leans down, toward you
  const eyes = ct < 7.2 ? 0.9 : ct < 7.45 ? 0.2 : 1;
  C.setEyes(eyes, t);
  C.smile = ct < 12.4 ? 0.45 : lerp(0.45, 1, sm(12.4, 14));
  C.open = sm(20.5, 22.5) * 0.95;
  once('snap', 7.2, () => { audio.cue('braam'); G.glitch = Math.max(G.glitch, 0.6); });
  // ---- the hand comes up out of the dark ----
  C.reach.target = cine.caught ? _a.copy(SHIP_ABORT).add(V(80, -60 - sm(12.6, 15) * 200, 40)) : _a.copy(ship.group.position).addScaledVector(_b.subVectors(ship.group.position, prev), clamp(0.5 / Math.max(dt, 1e-3), 0, 60));
  C.reach.k = ct < 8.6 ? 0 : ct < 16 ? sm(8.6, 11.6) : 1 - sm(16, 21);
  C.reach.grip = ct < 11.5 ? 0 : ct < 14.2 ? sm(11.5, 12.2) : 1 - sm(14.2, 15.4) * 0.75;
  once('lift', 8.6, () => { audio.groan(0.6, 6); audio.rumble(6, 0.4); G.shake = Math.max(G.shake, 0.35); });
  C.update(t, dt);
  // caught: the ship rides in the closing hand
  if (ct >= 11.6 && !cine.caught) { cine.caught = true; audio.slam(1, 0); audio.screech(0.25, 0); G.shake = 0.8; }
  if (cine.caught && ct < 13.2) {
    C.limbs[0].hand.localToWorld(_palm.set(0, -40, 115));
    ship.group.position.lerp(_palm, Math.min(1, dt * 8));
    ship.group.rotation.x += dt * 1.5; ship.group.rotation.z += dt * 0.8;
    ship.light.intensity = 2500 + Math.random() * 3000; // light leaking out between the fingers
  }
  once('crush', 12.6, () => { audio.thud(40, 0.9); audio.groan(0.4, 3); G.shake = 1; navigator.vibrate?.(200); });
  once('boom', 13.2, () => {
    C.limbs[0].hand.localToWorld(_palm.set(0, -40, 115));
    const p = _palm.clone();
    ship.group.position.set(0, -6000, 0); ship.light.intensity = 0;
    spawnExplosion(p, 1.8);
    audio.explosion(1); audio.staticBurst(2.5, 0.2);
    G.flashA = 1; G.shake = 1.6; G.glitch = 1.6;
    say('[SIGNAL LOST]', 3, true);
  });
  // it opens its hand and lets what's left fall
  once('drop', 14.6, () => {
    C.limbs[0].hand.localToWorld(_palm.set(0, -40, 115));
    const w = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3, 5, 8), hullBitMat);
    w.position.copy(_palm); scene.add(w);
    const wf = { obj: w, type: 'wreck', vel: V(-6, -4, 8), life: 0, max: 99 };
    fx.push(wf); cine.wreck = wf;
  });
  // ---- then it turns to you ----
  once('turn', 16, () => { audio.groan(0.9, 9); audio.rumble(10, 0.4); G.shake = 0.5; });
  once('roar', 20.8, () => { audio.screech(0.9, 0); audio.groan(1, 6); G.glitch = 1.2; G.shake = 1.2; });
  // crawlers come out of the dark around you
  if (ct > 22 && cine.stage === 0) {
    cine.stage = 3;
    camera.getWorldDirection(_fwd); _fwd.y = 0; _fwd.normalize();
    crawlers.forEach((c, i) => {
      const a = (i - 4) * 0.22, r = 9 + (i % 3) * 4;
      const dir = _fwd.clone().applyAxisAngle(V(0, 1, 0), a);
      placeCrawler(c, P.pos.x + dir.x * r, P.pos.z + dir.z * r);
      c.mode = 'cine'; c.obj.visible = true;
    });
    audio.screech(0.3);
  }
  if (cine.stage >= 3) {
    crawlers.forEach((c) => {
      const dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      c.t += dt;
      if (d > 2.5 && ct > 23.5) { c.pos.x += dx / d * 2.2 * dt; c.pos.z += dz / d * 2.2 * dt; }
      c.pos.y = terrainHeight(c.pos.x, c.pos.z);
      c.obj.position.copy(c.pos); c.obj.rotation.y = Math.atan2(dx, dz);
      animateCrawler(c.obj, c.t, ct > 23.5, 0.8);
    });
  }
  // ---- the camera: the ship, its face turning, the fist, the fall, its face ----
  let target, lk = 2.2;
  if (ct < 7) target = ship.group.position;
  else if (ct < 8.8) { target = C.headWorld(_d); lk = 3; }
  else if (ct < 11.6) target = _d.copy(ship.group.position).lerp(C.handWorld(_c), 0.35);
  else if (ct < 14.6) target = C.handWorld(_d);
  else if (ct < 16.5) target = cine.wreck && !cine.wreck.crashed ? cine.wreck.obj.position : C.handWorld(_d);
  else { target = C.headWorld(_d); lk = 0.9; }
  cine.look.lerp(target, 1 - Math.exp(-lk * dt));
  const fovT = ct < 7 ? 62 : ct < 8.8 ? 48 : ct < 16.5 ? 80 : lerp(70, 22, ease(clamp((ct - 16.5) / 8, 0, 1)));
  cine.fov = lerp(cine.fov, fovT, 1 - Math.exp(-1.5 * dt));
  camera.fov = cine.fov; camera.updateProjectionMatrix();
  camera.lookAt(cine.look);
  if (ct > 23) G.glitch = Math.max(G.glitch, (ct - 23) / 5);
  if (ct > 27.5) vhs.uniforms.uNoise.value = clamp((ct - 27.5) / 1.2, 0, 1);
  if (ct > 16 && ct < 28) G.shake = Math.max(G.shake, 0.1 + (ct - 16) * 0.04);
  if (ct > 29 && cine.stage === 3) { cine.stage = 4; endingScreen(); }
}

function endingScreen() {
  G.mode = 'end';
  audio.setMasterDuck(0.5);
  audio.staticBurst(1.2, 0.2);
  setHudVisible(false);
  showScreen('black', `<div class="lines osd">${ENDING_LINES.map((l) => `<div>${l}</div>`).join('')}</div>`);
  const els = [...$('screen').querySelectorAll('.lines div')];
  els.forEach((el, i) => setTimeout(() => { el.classList.add('show'); if (i === els.length - 2) audio.boom(0.7); if (i === els.length - 1) setTimeout(() => audio.boom(0.9), 2000); }, 1500 + i * 3300));
  setTimeout(() => {
    $('screen').insertAdjacentHTML('beforeend', `<div class="osd big" style="margin-top:28px">END OF TAPE</div>
      <div class="menu"><button class="btn" id="btn-eject">⏏ EJECT</button></div>`);
    $('btn-eject').onclick = () => { store.set('selene1_day', '1'); location.reload(); };
  }, 1500 + els.length * 3300 + 1500);
}

// -------------------------------------------------------------- title ----
function showTitle() {
  G.mode = 'title';
  setHudVisible(false);
  const saved = parseInt(store.get('selene1_day') || '1', 10);
  showScreen('clear', `
    <div id="title-wrap">
      <div class="osd t1">SELENE-1</div>
      <div class="osd t2">RECOVERED TAPE · FAR SIDE OUTPOST · 7 DAYS</div>
      <div class="osd story">${INTRO_TEXT.replace(/\n/g, '<br>')}</div>
      <div class="menu">
        <button class="btn" id="btn-play">▶ PLAY TAPE${saved > 1 ? ' (DAY 1)' : ''}</button>
        ${saved > 1 && saved <= 7 ? `<button class="btn" id="btn-cont">▶▶ CONTINUE — DAY ${saved}</button>` : ''}
      </div>
      <div class="osd controls">${isTouch ? 'Left thumb: move · Right thumb: look · USE: interact' : 'WASD move · Mouse look · E interact (hold to repair) · F flashlight · Tab tasks'}<br>Headphones recommended.</div>
    </div>`);
  const start = (d) => {
    audio.start();
    if (isTouch) document.documentElement.requestFullscreen?.().catch(() => {});
    showDayCard(d);
  };
  $('btn-play').onclick = () => start(1);
  const c = $('btn-cont'); if (c) c.onclick = () => start(saved);
}

// --------------------------------------------------------------- loop ----
const clock = new THREE.Clock();
let time = 0;
let promptTarget = null;

function updatePlayer(dt) {
  let mx = input.mx, mz = input.mz;
  if (keys.KeyW || keys.ArrowUp) mz += 1;
  if (keys.KeyS || keys.ArrowDown) mz -= 1;
  if (keys.KeyA || keys.ArrowLeft) mx -= 1;
  if (keys.KeyD || keys.ArrowRight) mx += 1;
  const mag = Math.min(1, Math.hypot(mx, mz));
  if (mag > 0.01) { const n = Math.hypot(mx, mz); mx = mx / n * mag; mz = mz / n * mag; }
  const run = keys.ShiftLeft || keys.ShiftRight || (isTouch && mag > 0.92) || (!!G.chase && mag > 0.5);
  const base = P.inside ? 3.2 : 4.3;
  // some things only work if you stand still: holds, exposures, hiding, the airlock
  const holding = input.useHeld && promptTarget && promptTarget.it.hold && promptTarget.it.hold() > 0;
  const frozen = P.lock || holding;
  const speed = frozen ? 0 : base * (run ? 1.6 : 1) * mag;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  const vx = (-sy * mz + cy * mx) * speed, vz = (-cy * mz - sy * mx) * speed;
  P.pos.x += vx * dt; P.pos.z += vz * dt;
  if (!P.lock) resolveCircle(P.pos, 0.35);
  if (P.lookBase != null) { // hiding: you can only peer a little way either side
    P.yaw = P.lookBase + clamp(((P.yaw - P.lookBase + Math.PI * 3) % (Math.PI * 2)) - Math.PI, -0.45, 0.45);
    P.pitch = clamp(P.pitch, -0.35, 0.3);
  }
  if (!P.inside) {
    const r = Math.hypot(P.pos.x, P.pos.z);
    if (r > 330) { P.pos.x *= 330 / r; P.pos.z *= 330 / r; }
  }
  P.speed = speed;
  const ground = groundY();
  // head bob is driven by the step cycle itself, so every dip lands on a footfall
  const stride = (P.inside ? 1.25 : 2.1) * (run ? 1.2 : 1);
  if (speed > 0.1) {
    P.stepAcc += speed * dt;
    if (P.stepAcc >= stride) { P.stepAcc -= stride; P.foot = -(P.foot || 1); audio.step(!P.inside); }
    P.bobAmt = Math.min(1, (P.bobAmt || 0) + dt * 3);
  } else {
    P.bobAmt = Math.max(0, (P.bobAmt || 0) - dt * 3);
    // finish the step we were in, so stopping doesn't freeze mid-stride
    if (P.stepAcc > 0) { P.stepAcc += dt * 2; if (P.stepAcc >= stride) { P.stepAcc = 0; if (dt) audio.step(!P.inside); } }
  }
  const ph = Math.min(1, P.stepAcc / stride), amt = P.bobAmt || 0;
  // indoors: low at each heel strike, high mid-stride. Outside: a long, low-gravity lope
  const bobY = (P.inside ? -Math.cos(ph * Math.PI * 2) * 0.022 : Math.sin(ph * Math.PI) * 0.09 - 0.03) * amt;
  const sway = Math.sin(ph * Math.PI) * (P.foot || 1) * (P.inside ? 0.003 : 0.008) * amt;
  camera.position.set(P.pos.x, P.camY != null ? P.camY : ground + 1.62 + bobY, P.pos.z);
  camera.rotation.set(P.pitch, P.yaw, sway);
}
function groundY() {
  if (P.zone === 'corridor') return W.corridor.y + 0.05;
  return P.inside ? 0.1 : terrainHeight(P.pos.x, P.pos.z);
}

function updateInteraction(dt) {
  const tg = findTarget();
  promptTarget = tg;
  const pe = $('prompt');
  // lose the target mid-hold on a pressure task and the progress is gone
  if (G.pressId && (!tg || tg.it.id !== G.pressId)) { pressureReset(G.pressId); G.pressId = null; }
  if (G.hide) {
    pe.classList.add('hidden'); useBtn.classList.remove('off'); useBtn.textContent = 'HOLD BREATH';
    return;
  }
  if (!tg) {
    pe.classList.add('hidden'); useBtn.classList.add('off'); useBtn.textContent = 'USE';
    input.usePressed = false;
    return;
  }
  const hold = tg.it.hold ? tg.it.hold() : 0;
  pe.classList.remove('hidden');
  $('prompt-text').innerHTML = isTouch ? tg.label : `<span class="key">E</span>${hold ? 'HOLD — ' : ''}${tg.label}`;
  useBtn.classList.remove('off');
  useBtn.textContent = hold ? 'HOLD' : 'USE';
  const hb = $('holdbar');
  hb.classList.toggle('hidden', !hold);
  if (hold) {
    let p = G.hold[tg.it.id] || 0;
    if (tg.it.pressure && !input.useHeld && p > 0.06) { pressureReset(tg.it.id); p = 0; }
    if (input.useHeld) {
      if (tg.it.pressure) G.pressId = tg.it.id;
      p += dt / hold;
      // day 5: the rack you always tend first has something in it
      if (tg.it.id === 'crops' && G.day === 5 && G.trap === 'crops' && p > 0.5 && !G.oneShot.trap) cropTrap();
      if (Math.floor(time * 5) !== Math.floor((time - dt) * 5)) audio.repairTick();
      G.shake = Math.max(G.shake, 0.02);
    }
    G.hold[tg.it.id] = p;
    hb.firstElementChild.style.width = `${clamp(p, 0, 1) * 100}%`;
    if (p >= 1) { G.hold[tg.it.id] = 0; G.pressId = null; useUp(); tg.it.use(); }
  } else if (input.usePressed) {
    tg.it.use();
  }
  input.usePressed = false;
}

function updateLights(dt, t) {
  const d = G.day;
  G.flicker = Math.max(0, G.flicker - dt);
  let f = 1;
  if (G.flicker > 0) f = Math.random() < 0.5 ? 0.05 : 0.6 + Math.random() * 0.4;
  if (d >= 5 && Math.random() < 0.004) G.flicker = 0.25;
  const power = G.powerOut || G.blackout ? 0 : 1;
  const base = d === 7 ? 0.55 : 1;
  G.lightF = f;
  const dim = (1 - (G.dim || 0)) * (G.night ? 0.3 : 1);
  W.habLights.forEach((l) => (l.intensity = 4.6 * f * power * base * dim));
  W.ceilMat.color.setScalar(0.08 + 0.92 * f * power * base * dim);
  if (!P.inside && G.tension > 0.5 && Math.random() < dt * G.tension * 1.5) G.flicker = Math.max(G.flicker, 0.15);
  W.growLight.intensity = (d >= 6 ? 0.6 : 1.8) * f * power;
  W.consoleLight.intensity = power ? 1.0 * f : (G.blackout ? 0 : 0.15);
  const alarm = (d === 5 && !G.done.has('patch_hull')) || G.powerOut;
  const pulse = (Math.sin(t * 4) * 0.5 + 0.5);
  W.alarmLight.intensity = G.cycle ? 1.6 + 1.4 * Math.sin(t * 2.2) ** 2 : G.hide ? 2.2 + 3.2 * (Math.sin(t * 1.6) * 0.5 + 0.5) : alarm ? 5 * pulse * (G.night ? 0.45 : 1) : 0;
  W.alarmLamp.material.color.setRGB(alarm ? pulse : 0.2, 0, 0);
  audio.setAlarm(d === 5 && !G.done.has('patch_hull') && P.inside && G.mode === 'play');
  const ringing = hasOpen('comms') || (G.night === 4 && !G.nightState.answered);
  W.commLamp.visible = ringing ? Math.sin(t * 6) > 0 : true;
  W.commLamp.material.color.setHex(ringing ? 0xffaa00 : 0x224411);
  flash.intensity = G.flashlight && !G.blackout ? (P.inside ? 14 : 75) * (G.flicker > 0 && !P.inside ? f : 1) * battFactor() : 0;
  // floodlights run off the generator
  const fp = G.powerOut ? 0 : (d === 7 ? 0.75 : 1);
  W.floods.forEach((fl, i) => {
    let k = fp;
    if (k && d >= 5 && Math.sin(t * 17 + i * 7) * Math.sin(t * 3.3 + i) > 0.9) k *= 0.08;
    if (k && G.flicker > 0) k *= f;
    if (G.floodOff > 0) k = 0;
    fl.light.intensity = fl.base * k;
    fl.lens.material.color.setScalar(0.06 + 0.94 * k);
    fl.halo.material.opacity = 0.8 * k;
  });
  for (const b of W.blinkers) b.mesh.material.color.setHex(Math.sin(t * b.rate * Math.PI * 2) > 0 ? b.on : b.off);
  // sparks are audible only when close
  for (const s of W.sparks) s.near = s.active && s.pts.getWorldPosition(_to).distanceTo(camera.position) < 10;
}

function updateWorld(dt, t) {
  const d = G.day;
  // keep shadows centred on the player
  const c = camera.position;
  W.sun.position.set(c.x + W.sunDir.x * 120, c.y + W.sunDir.y * 120, c.z + W.sunDir.z * 120);
  W.sun.target.position.set(c.x, c.y, c.z);
  W.sun.target.updateMatrixWorld();
  // colossus approach
  if (colossus.root.visible) {
    const base = { 3: 3800, 4: 3000, 5: 2000, 6: 1300, 7: 800 }[d] || 2000;
    const dist = Math.max(base - G.dayT * (d === 7 ? 0.8 : 1.4), 600);
    const x = COL_DIR.x * dist, z = COL_DIR.z * dist;
    // it climbs up out of the far basin: on day 3 only its back clears the
    // horizon, a ridge where no ridge should be. Every day more of it rises.
    const SINK = { 3: 690, 4: 490, 5: 400, 6: 80, 7: 0, 8: 0 };
    let sink = Math.max(d === 5 ? 400 : SINK[d + 1] ?? 0, (SINK[d] ?? 0) - G.dayT * 0.22);
    const C = colossus, R = G.colRev;
    // what it's doing today
    let crouch = d <= 5 ? 1 : 0, lift = d <= 5 ? 0 : 1, eyes = d === 7 ? 0.9 : d === 6 ? 0.55 : 0, smile = d === 7 ? 0.45 : d === 6 ? 0.15 : 0;
    let crustOn = d <= 5, crustDrop = 0, haloK = d >= 6 ? 1 : 0;
    // day 5: the mountain stands up
    if (d === 5 && R) {
      R.t += dt;
      const e = (a, b) => { const k = clamp((R.t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
      crouch = 1 - e(0.5, 9); sink = lerp(400, 200, e(0, 9)); lift = e(3.5, 8.5);
      crustDrop = e(0.2, 5); crustOn = crustDrop < 1;
      eyes = e(8, 10) * 0.6; smile = e(10.5, 13) * 0.3; haloK = e(6, 10);
      if (R.t > 0.2 && !R.a) { R.a = true; audio.rumble(10, 0.5); audio.groan(0.7, 10); }
      if (R.t > 8 && !R.b) { R.b = true; audio.cue('braam'); G.glitch = Math.max(G.glitch, 1); G.shake = Math.max(G.shake, 0.5); }
      if (R.t > 8.8 && !R.c) { R.c = true; say('...oh my god.', 4, true); }
      if (R.t > 11 && !R.d) { R.d = true; audio.groan(0.5, 7); say('It\'s looking at me. It\'s looking right at me.', 4.5, true); }
      if (R.t < 9) G.shake = Math.max(G.shake, 0.12 + 0.06 * Math.sin(R.t * 3));
    }
    G.colSink = sink;
    colossus.root.position.set(x, terrainHeight(x, z) - 10 - sink, z);
    C.crust.visible = crustOn;
    C.crust.position.y = 160 - crustDrop * 700; C.crust.rotation.z = crustDrop * 0.25;
    C.halo.visible = haloK > 0.01; C.halo.scale.setScalar(Math.max(0.01, haloK));
    C.glow = d <= 3 ? 0 : d === 4 ? 0.25 : 1;
    C.crouch = crouch; C.lift = lift; C.smile = smile;
    // once it's standing, it watches you
    if (G.mode !== 'cine') {
      C.lookAt = lift > 0.5 ? (P.inside ? _b.set(0, 4, 0) : camera.position) : null;
      C.lookK = clamp((lift - 0.5) * 2, 0, 1) * 0.9;
    }
    colossus.root.rotation.y = Math.sin(t * 0.05) * 0.04;
    colossus.update(t, dt);
    if (G.mode !== 'cine') colossus.setEyes(eyes, t);
    // footfalls every 40 seconds
    G.nextBoom -= dt;
    if (G.nextBoom <= 0 && G.mode === 'play') {
      G.nextBoom = 40;
      audio.boom(0.12 + (d - 3) * 0.18);
      G.shake = 0.05 + (d - 3) * 0.17;
    }
    // first sightings: a mountain that wasn't there, then what it really is
    if (!G.oneShot.sighted && d === 3 && G.mode === 'play' && !P.inside) {
      _a.copy(colossus.root.position); _a.y += 780;
      if (isSeen(_a, 1e5, 0)) { G.oneShot.sighted = true; audio.cue('swell'); say('There\'s a mountain on the eastern horizon. There are no mountains there.', 5); }
    }
    if (!G.oneShot.sighted && d === 4 && G.mode === 'play' && !P.inside) {
      _a.copy(colossus.root.position); _a.y += 820;
      if (isSeen(_a, 1e5, 0)) { G.oneShot.sighted = true; audio.cue('swell'); say('The ridge in the east is taller than yesterday. Mountains don\'t grow.', 5); }
    }
    if (!G.oneShot.sighted && d === 5 && G.mode === 'play' && !P.inside) {
      _a.copy(colossus.root.position); _a.y += 700;
      if (isSeen(_a, 1e5, 0)) { G.oneShot.sighted = true; G.colRev = { t: 0 }; say('The mountain... is moving.', 3.5, true); }
    }
  }
  if (d >= 6) W.stars.rotation.y += dt * 0.0025 * (d - 5);
  W.updateSparks(dt, audio);
  // ambient events
  if (G.mode === 'play') {
    G.nextEvt -= dt;
    if (G.nextEvt <= 0) { G.nextEvt = Math.max(14, 42 - d * 4) + Math.random() * 18; ambientEvent(); }
  }
}

function updateVHS(dt, t) {
  const d = G.day;
  G.glitch = Math.max(0, G.glitch - dt * 0.9);
  G.flashA = Math.max(0, G.flashA - dt * 1.6);
  const baseGlitch = G.mode === 'title' ? 0.02 : [0, 0, 0.005, 0.012, 0.02, 0.035, 0.05, 0.07][d] || 0;
  let glitch = baseGlitch + G.glitch;
  let noise = 0;
  if (G.mode === 'cams') {
    glitch += 0.03 + d * 0.01;
    if (d === 6 && (G.camIdx === 0 || G.camIdx === 1)) noise = 0.85;
  }
  if (G.mode !== 'cine') vhs.uniforms.uNoise.value = noise;
  vhs.uniforms.uGlitch.value = Math.min(glitch, 1.4);
  vhs.uniforms.uTime.value = t;
  vhs.uniforms.uFlash.value = G.flashA;
  vhs.uniforms.uRewind.value = G.mode === 'dead' ? 1 : G.jumpT > 0 ? 0.8 : 0;
  if (G.jumpT > 0 && G.mode !== 'cine') vhs.uniforms.uNoise.value = Math.max(vhs.uniforms.uNoise.value, 0.35);
  updateFaces(); updateEye(dt, t);
  vhs.uniforms.uRed.value = (G.day === 5 && !G.done.has('patch_hull') && P.inside) || (G.powerOut && P.inside) ? 0.06 + 0.06 * Math.sin(t * 4) : 0;
}

function applyShake(dt) {
  G.shake = Math.max(0, G.shake - dt * 0.8);
  if (G.shake > 0) {
    const s = G.shake * 0.05;
    camera.position.x += (Math.random() - 0.5) * s;
    camera.position.y += (Math.random() - 0.5) * s;
    camera.rotation.x += (Math.random() - 0.5) * s * 0.6;
    camera.rotation.y += (Math.random() - 0.5) * s * 0.6;
  }
}

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  renderer.info.reset();
  time += dt;
  const t = time;

  if (G.mode === 'title') {
    G.titleT += dt;
    const a = G.titleT * 0.04 + 2.2;
    camera.position.set(Math.cos(a) * 30, 4 + Math.sin(G.titleT * 0.1), Math.sin(a) * 30);
    camera.lookAt(0, 2.5, 0);
  } else if (G.mode === 'play') {
    G.dayT += dt; G.clock += dt * 12;
    updatePlayer(dt);
    updateInteraction(dt);
    updateWindowScare(dt);
  } else if (G.mode === 'overlay' || G.mode === 'transition' || G.mode === 'dead') {
    updatePlayer(0);
  } else if (G.mode === 'cine') {
    G.clock += dt * 12;
    updateCinematic(dt, t);
  }

  if (G.mode !== 'title' && G.mode !== 'screen' && G.mode !== 'end') updateCreatures(dt, t);
  updateWorld(dt, t);
  updateLights(dt, t);
  updateFx(dt);
  updateSubs(dt);
  if (G.mode !== 'cine' && G.mode !== 'title') applyShake(dt);
  else if (G.mode === 'cine') { G.shake = Math.max(0, G.shake - dt * 0.6); const s = G.shake * 0.02; camera.rotation.x += (Math.random() - 0.5) * s; camera.rotation.y += (Math.random() - 0.5) * s; }
  updateVHS(dt, t);
  if (G.mode !== 'title' && G.mode !== 'screen') updateOSD();

  G.fovKick = Math.max(0, (G.fovKick || 0) - dt * 3);
  G.scareLit = Math.max(0, (G.scareLit || 0) - dt * 1.4);
  if (G.tearAt && time >= G.tearAt) { G.tearAt = 0; G.glitch = Math.max(G.glitch, 1.1); }
  if (G.redAt && time >= G.redAt) { G.redAt = 0; redFlash(); }
  scareLight.intensity = G.scareLit > 0 && G.mode !== 'cams' ? (Math.random() < 0.7 ? 26 : 3) * Math.min(1, G.scareLit * 2.5) : 0;
  const fov = 72 - Math.sin(Math.min(1, G.fovKick) * Math.PI) * 16;
  if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
  updateScares(dt, t);
  updateBeat(dt);
  if (G.mode !== 'title' && G.mode !== 'screen' && G.mode !== 'end') updateLater(dt, t);
  const hiding = !!G.hide;
  audio.setAmbience({
    fear: G.mode === 'play' || G.mode === 'cams' ? Math.max(G.fear, hiding && G.intruder ? clamp(1 - nearSpot() / 9, 0, 1) : 0) : 0,
    inside: P.inside && G.mode !== 'title',
    hum: P.inside && P.zone !== 'corridor' && !G.powerOut && !G.blackout && G.mode !== 'title' && G.mode !== 'end',
    intensity: G.mode === 'title' ? 0.1 : clamp((G.day - 1) / 6 + (G.mode === 'cine' ? 0.4 : 0) + (G.night ? 0.3 : 0), 0, 1.2),
    breathing: (!P.inside && (G.mode === 'play' || G.mode === 'cine')) || (hiding && !G.hide.holding) || (P.zone === 'airlock') || (P.zone === 'corridor'),
  });

  avatar.visible = G.mode !== 'title' && G.mode !== 'cine';
  avatar.visible = avatar.visible && P.zone !== 'corridor' && P.zone !== 'hide';
  avatar.position.set(P.pos.x, groundY(), P.pos.z);
  avatar.rotation.y = P.yaw;
  const cam = G.mode === 'cams' ? W.secCams[G.camIdx].cam : G.mode === 'photo' && DEV.viewing() ? DEV.vfCam : camera;
  // security feeds are infrared: boost the scene and render them as night vision
  renderAirlockMonitor(t);
  const ir = G.mode === 'cams' || G.nv;
  W.setIR(G.nv ? 0.9 : ir ? (G.camIdx === 2 ? 0.2 : 1) : G.mode === 'photo' ? 0.3 : 0);
  vhs.uniforms.uIR.value = ir ? 1 : 0;
  vhs.render(scene, cam);
}

// =========================================================== later systems ====
// Everything below layers the long-form dread on top of the day loop:
// battery, visor, dust, lying audio, faces on the tape, evidence, sightings,
// learned habits, and the set-piece sequences (airlock, radio, hiding,
// the corridor, repairs under pressure, the last tape).

// ---------------------------------------------------- flashlight battery ----
function updateBattery(dt) {
  const charging = P.inside && P.zone === 'hab' && !G.powerOut && !G.night;
  if (G.flashlight && G.battery > 0) G.battery -= dt / 230 * (1 + 2.6 * (G.fear || 0));
  if (charging) G.battery += dt / 28;
  G.battery = clamp(G.battery, 0, 1);
  if (G.flashlight && G.battery <= 0) {
    toggleLight(false, true);
    say('The flashlight died.', 2.5, true); audio.beep(380, 0.25, 0.06, 'sine');
  }
  // a dying cell stutters
  G.battFlick = Math.max(0, (G.battFlick || 0) - dt);
  if (G.flashlight && G.battery < 0.18 && Math.random() < dt * (6 - G.battery * 20)) G.battFlick = 0.04 + Math.random() * 0.12;
  const n = Math.ceil(G.battery * 4), low = G.battery < 0.25;
  const b = $('osd-batt');
  const txt = `BATT ${'▮'.repeat(n)}${'▯'.repeat(4 - n)}${G.battery > 0 && charging && G.battery < 1 ? ' ⚡' : ''}`;
  if (b.textContent !== txt) b.textContent = txt;
  b.classList.toggle('low', low);
  const bi = $('btn-light').querySelector('.batt');
  bi.firstElementChild.style.width = `${G.battery * 100}%`;
  bi.classList.toggle('low', low);
}
function battFactor() {
  return (G.battFlick > 0 ? 0.08 : 1) * (0.45 + 0.55 * Math.min(1, G.battery * 4));
}

// ----------------------------------------------------------- lying audio ----
// From day 5 on, sometimes the sound comes from the wrong side.
function heard(pan) { return G.day >= 5 && Math.random() < 0.2 ? -pan : pan; }

// ------------------------------------------------------- visor: cracks ----
const visorEl = $('visor'), vctx = visorEl.getContext('2d');
let visorKey = '';
function crackCount() { return (G.day >= 6 ? G.day - 5 : 0) + (3 - clamp(G.integrity, 0, 3)) * 2; }
function drawVisor() {
  const n = crackCount();
  const key = `${G.day}|${n}|${innerWidth}x${innerHeight}`;
  if (key === visorKey) return;
  visorKey = key;
  const w = visorEl.width = Math.round(innerWidth), h = visorEl.height = Math.round(innerHeight);
  vctx.clearRect(0, 0, w, h);
  let seed = 4242 + G.day * 7;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const s = Math.min(w, h), c = vctx;
  c.lineCap = 'round'; c.lineJoin = 'round';
  // a crack in a polycarbonate visor: thin, straight-ish fractures catching
  // the light, a dark refracted edge beside each, concentric rings between
  // the radials, and a crushed, frosted pit where it hit
  const line = (pts, bright) => {
    c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x + 0.8, y + 0.8));
    c.strokeStyle = 'rgba(0,0,0,0.4)'; c.lineWidth = 1.4; c.stroke();
    c.beginPath(); pts.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y));
    c.strokeStyle = `rgba(235,242,250,${bright})`; c.lineWidth = 0.9; c.stroke();
    if (bright > 0.6) { c.shadowColor = 'rgba(220,235,255,0.8)'; c.shadowBlur = 6; c.strokeStyle = `rgba(255,255,255,${bright * 0.5})`; c.lineWidth = 0.6; c.stroke(); c.shadowBlur = 0; }
  };
  for (let k = 0; k < n; k++) {
    const a0 = R() * Math.PI * 2, rr = 0.22 + R() * 0.24;
    const cx = w / 2 + Math.cos(a0) * rr * w, cy = h / 2 + Math.sin(a0) * rr * h;
    const size = s * (0.12 + R() * 0.2);
    // the radial fractures
    const arms = 7 + Math.floor(R() * 7), rad = [];
    for (let i = 0; i < arms; i++) {
      let a = i / arms * Math.PI * 2 + (R() - 0.5) * 0.5, x = cx, y = cy;
      const L = size * (0.4 + R() * 0.8), pts = [[x, y]], steps = 5 + Math.floor(R() * 5);
      for (let j = 0; j < steps; j++) {
        a += (R() - 0.5) * 0.22; const d = L / steps * (0.7 + R() * 0.6);
        x += Math.cos(a) * d; y += Math.sin(a) * d; pts.push([x, y]);
        if (R() < 0.15 && j > 1) { // a short side branch
          const ba = a + (R() < 0.5 ? 1 : -1) * (0.4 + R() * 0.5); const bl = L * (0.15 + R() * 0.2);
          line([[x, y], [x + Math.cos(ba) * bl * 0.6, y + Math.sin(ba) * bl * 0.6], [x + Math.cos(ba + 0.1) * bl, y + Math.sin(ba + 0.1) * bl]], 0.35);
        }
      }
      rad.push({ a: Math.atan2(pts[1][1] - cy, pts[1][0] - cx), L });
      line(pts, 0.45 + R() * 0.45);
    }
    rad.sort((p, q) => p.a - q.a);
    // concentric rings joining neighbouring radials, bowed outward
    const rings = 2 + Math.floor(R() * 3);
    for (let r = 0; r < rings; r++) {
      const rd = size * (0.08 + r * 0.11 + R() * 0.05);
      for (let i = 0; i < rad.length; i++) {
        const A = rad[i], B = rad[(i + 1) % rad.length];
        if (R() < 0.35 || rd > Math.min(A.L, B.L) * 0.9) continue;
        let da = B.a - A.a; if (da < 0) da += Math.PI * 2;
        const r1 = rd * (0.85 + R() * 0.3), r2 = rd * (0.85 + R() * 0.3), am = A.a + da / 2, rm = rd * (1.05 + R() * 0.12);
        line([[cx + Math.cos(A.a) * r1, cy + Math.sin(A.a) * r1], [cx + Math.cos(am) * rm, cy + Math.sin(am) * rm], [cx + Math.cos(A.a + da) * r2, cy + Math.sin(A.a + da) * r2]], 0.3 + R() * 0.35);
      }
    }
    // crushed pit: frosted halo and tiny spalled chips
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, s * 0.03);
    g.addColorStop(0, 'rgba(230,236,242,0.5)'); g.addColorStop(1, 'rgba(230,236,242,0)');
    c.fillStyle = g; c.beginPath(); c.arc(cx, cy, s * 0.03, 0, 7); c.fill();
    for (let j = 0; j < 40; j++) {
      const a = R() * 7, d = R() ** 2 * s * 0.022, r = 0.8 + R() * 2.4;
      c.fillStyle = `rgba(245,248,252,${0.2 + R() * 0.5})`; c.beginPath();
      c.moveTo(cx + Math.cos(a) * d + r, cy + Math.sin(a) * d); c.lineTo(cx + Math.cos(a) * d, cy + Math.sin(a) * d + r); c.lineTo(cx + Math.cos(a) * d - r * 0.7, cy + Math.sin(a) * d - r * 0.4); c.fill();
    }
  }
}
function updateVisor(dt, t) {
  const suited = !P.inside && (G.mode === 'play' || G.mode === 'cine' || G.mode === 'dead');
  const n = crackCount();
  if (suited && n > 0) drawVisor();
  visorEl.classList.toggle('on', suited && n > 0);
  // condensation: your breath fogs the visor when they are close
  const target = suited && G.mode !== 'cine' ? clamp((G.fear || 0) * 0.85 + (G.tension || 0) * 0.35, 0, 0.95) : 0;
  G.fog = (G.fog || 0) + (target - (G.fog || 0)) * Math.min(1, dt * 1.5);
  vhs.uniforms.uFog.value = G.fog * (0.82 + 0.18 * Math.sin(t * (1.6 + G.fog * 2)));
}

// ---------------------------------------------- dust in the flashlight ----
const DUST_N = 280;
const dustPos = new Float32Array(DUST_N * 3), dustCol = new Float32Array(DUST_N * 3), dustVel = new Float32Array(DUST_N * 3);
for (let i = 0; i < DUST_N; i++) {
  dustPos[i * 3] = (Math.random() - 0.5) * 10; dustPos[i * 3 + 1] = Math.random() * 4; dustPos[i * 3 + 2] = (Math.random() - 0.5) * 10;
  dustVel[i * 3] = (Math.random() - 0.5) * 0.08; dustVel[i * 3 + 1] = (Math.random() - 0.5) * 0.05; dustVel[i * 3 + 2] = (Math.random() - 0.5) * 0.08;
}
const dustGeo = new THREE.BufferGeometry();
dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
dustGeo.setAttribute('color', new THREE.BufferAttribute(dustCol, 3));
const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
dust.frustumCulled = false; scene.add(dust);
const _dd = V(0, 0, 0);
function updateDust(dt, t) {
  const on = flash.intensity > 0.5 && G.mode !== 'cams' && G.mode !== 'title';
  dust.visible = on;
  if (!on) return;
  camera.getWorldDirection(_dd);
  const c = camera.position, k = P.inside ? 0.45 : 0.85;
  for (let i = 0; i < DUST_N; i++) {
    const j = i * 3;
    dustVel[j] += (Math.random() - 0.5) * dt * 0.05; dustVel[j + 1] += (Math.random() - 0.5) * dt * 0.04 - (P.inside ? 0 : dt * 0.004); dustVel[j + 2] += (Math.random() - 0.5) * dt * 0.05;
    let x = dustPos[j] + dustVel[j] * dt, y = dustPos[j + 1] + dustVel[j + 1] * dt, z = dustPos[j + 2] + dustVel[j + 2] * dt;
    // keep the motes in a box that travels with you
    x = c.x + ((((x - c.x + 5) % 10) + 10) % 10) - 5;
    y = c.y + ((((y - c.y + 2.5) % 5) + 5) % 5) - 2.5;
    z = c.z + ((((z - c.z + 5) % 10) + 10) % 10) - 5;
    dustPos[j] = x; dustPos[j + 1] = y; dustPos[j + 2] = z;
    const dx = x - c.x, dy = y - c.y, dz = z - c.z, dist = Math.hypot(dx, dy, dz) || 1;
    const cos = (dx * _dd.x + dy * _dd.y + dz * _dd.z) / dist;
    const cone = clamp((cos - 0.86) / 0.11, 0, 1);
    const lum = cone * clamp(1 - dist / 7, 0, 1) * (dist > 0.35 ? 1 : 0) * k * (0.6 + 0.4 * Math.sin(t * 3 + i));
    dustCol[j] = lum; dustCol[j + 1] = lum * 0.97; dustCol[j + 2] = lum * 0.88;
  }
  dustGeo.attributes.position.needsUpdate = true;
  dustGeo.attributes.color.needsUpdate = true;
}

// ------------------------------------------------- faces on the tape ----
// The thing's face is rendered once, offscreen, and spliced into the picture
// for a frame or two: in static, in dropouts, after things happen.
const faceRT = new THREE.WebGLRenderTarget(256, 256);
{
  const fs = new THREE.Scene(); fs.background = new THREE.Color(0x000000);
  const fc = makeCrawler(false); fs.add(fc);
  fs.add(new THREE.HemisphereLight(0x8a96a8, 0x0a0a0a, 0.7));
  const cam = new THREE.PerspectiveCamera(38, 1, 0.05, 20);
  cam.position.set(0, 1.6, 2.5);
  for (let i = 0; i < 4; i++) animateCrawler(fc, 1.3 + i * 0.016, false, 1, { look: cam.position, rage: 1 });
  fc.updateMatrixWorld(true);
  const hp = V(0, 0, 0); fc.userData.head.getWorldPosition(hp);
  cam.position.set(hp.x + 0.05, hp.y + 0.04, hp.z + 0.62); cam.lookAt(hp.x, hp.y - 0.02, hp.z);
  const l = new THREE.PointLight(0xfff0e0, 5, 5, 1.4); l.position.copy(cam.position).add(V(0.15, 0.35, 0)); fs.add(l);
  renderer.setRenderTarget(faceRT); renderer.render(fs, cam); renderer.setRenderTarget(null);
}
vhs.uniforms.tFace.value = faceRT.texture;
function faceFlash(frames = 2, mode = 0) {
  G.faceF = frames; G.faceMode = mode;
  vhs.uniforms.uFaceOff.value.set((Math.random() - 0.5) * (mode ? 0.12 : 0.5), (Math.random() - 0.5) * (mode ? 0.08 : 0.3));
}
// a single cut-in frame after something happens
function insertFrame() { if (G.day >= 2) faceFlash(Math.random() < 0.5 ? 1 : 2, 1); }
function updateFaces() {
  const u = vhs.uniforms;
  if (G.mode !== 'title' && G.mode !== 'end' && G.day >= 2) {
    if (u.uNoise.value > 0.3 && Math.random() < 0.012) faceFlash(2, 0);
    if (u.uGlitch.value > 0.85 && Math.random() < 0.025) faceFlash(Math.random() < 0.5 ? 1 : 2, 0);
  }
  if (G.faceF > 0) { u.uFace.value = G.faceMode ? 1 : 0.9; u.uFaceMode.value = G.faceMode; G.faceF--; }
  else u.uFace.value = 0;
}

// --------------------------------------------------- learned habits ----
// What you do first each morning is remembered. On day 5 it is used.
const habits = (() => { try { return JSON.parse(store.get('selene1_habits') || '{}'); } catch { return {}; } })();
function noteHabit(kind) {
  if (G.firstAct || G.day > 4 || G.night) return;
  G.firstAct = kind;
  habits[kind] = (habits[kind] || 0) + 1;
  store.set('selene1_habits', JSON.stringify(habits));
}
function habitTrap() {
  let best = 'cams', n = 0;
  for (const k of ['out', 'crops', 'cams']) if ((habits[k] || 0) > n) { n = habits[k]; best = k; }
  return best;
}

// ----------------------------------------------------- claw-gouged cams ----
const SCRATCHED = { 4: [3], 5: [0, 3, 4], 6: [0, 1, 3, 4], 7: [0, 1, 3, 4] };
function drawCamScratch(i) {
  const cv = $('cam-scratch');
  const on = (SCRATCHED[G.day] || []).includes(i);
  cv.classList.toggle('hidden', !on);
  if (!on) return;
  const w = cv.width = innerWidth, h = cv.height = innerHeight, ctx = cv.getContext('2d');
  ctx.clearRect(0, 0, w, h);
  let seed = 77 + i * 13 + G.day * 5;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const S = Math.min(w, h);
  // grime and smears on the dome: whatever dragged across it was wet
  for (let k = 0; k < 14; k++) {
    const x = R() * w, y = R() * h, r = S * (0.05 + R() * 0.18);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(200,205,195,${0.04 + R() * 0.06})`); g.addColorStop(1, 'rgba(200,205,195,0)');
    ctx.fillStyle = g; ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let k = 0; k < 160; k++) { ctx.fillStyle = `rgba(220,225,215,${R() * 0.25})`; ctx.beginPath(); ctx.arc(R() * w, R() * h, 0.5 + R() * 1.6, 0, 7); ctx.fill(); }
  // hairline scuffs
  ctx.lineCap = 'round';
  for (let k = 0; k < 70; k++) {
    const x = R() * w, y = R() * h, a = R() * Math.PI, l = S * (0.02 + R() * 0.12);
    ctx.strokeStyle = `rgba(230,235,228,${0.05 + R() * 0.12})`; ctx.lineWidth = 0.6;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + (R() - 0.5) * 8, y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
  }
  // claw gouges: four tapered, frayed furrows cut into the plastic. The cut
  // edges scatter light (bright), the furrow floor is shadowed (dark).
  const gouge = (pts, wmax) => {
    const n = pts.length;
    for (const pass of [0, 1, 2]) {
      for (let j = 1; j < n; j++) {
        const u = j / (n - 1), taper = Math.sin(Math.min(1, u * 1.15) * Math.PI) ** 0.6;
        const wd = wmax * taper * (0.7 + 0.3 * Math.sin(j * 1.7));
        const [x0, y0] = pts[j - 1], [x1, y1] = pts[j];
        ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
        if (pass === 0) { ctx.shadowColor = 'rgba(235,240,230,0.5)'; ctx.shadowBlur = 10; ctx.strokeStyle = 'rgba(220,226,218,0.16)'; ctx.lineWidth = wd * 2.4; }
        else if (pass === 1) { ctx.shadowBlur = 0; ctx.strokeStyle = `rgba(238,242,235,${0.35 + 0.3 * taper})`; ctx.lineWidth = wd; }
        else { ctx.strokeStyle = 'rgba(10,12,10,0.45)'; ctx.lineWidth = Math.max(0.6, wd * 0.35); ctx.translate(wd * 0.25, 0); }
        ctx.stroke();
        if (pass === 2) ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    // chips torn out along the edges and fibres dragged off the furrow
    for (let j = 1; j < n - 1; j++) {
      if (R() < 0.45) {
        const [x, y] = pts[j], a = R() * 7, r = 1 + R() * wmax * 0.6;
        ctx.fillStyle = `rgba(240,244,238,${0.25 + R() * 0.4})`; ctx.beginPath();
        ctx.moveTo(x + Math.cos(a) * r, y + Math.sin(a) * r); ctx.lineTo(x + Math.cos(a + 2) * r * 0.6, y + Math.sin(a + 2) * r * 0.6); ctx.lineTo(x + Math.cos(a + 4) * r, y + Math.sin(a + 4) * r); ctx.fill();
      }
      if (R() < 0.2) {
        const [x, y] = pts[j], a = Math.atan2(pts[j + 1][1] - y, pts[j + 1][0] - x) + (R() < 0.5 ? 1 : -1) * (0.3 + R() * 0.4), l = 6 + R() * 22;
        ctx.strokeStyle = 'rgba(230,235,228,0.25)'; ctx.lineWidth = 0.7; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); ctx.stroke();
      }
    }
  };
  const sets = G.day >= 6 ? 3 : G.day === 5 ? 2 : 1;
  for (let k = 0; k < sets; k++) {
    const x0 = w * (0.1 + R() * 0.7), y0 = h * (-0.05 + R() * 0.3), ang = 1.0 + R() * 0.8, len = h * (0.55 + R() * 0.45), curve = (R() - 0.5) * 0.5;
    const spread = S * (0.022 + R() * 0.012);
    for (let f = 0; f < 4; f++) {
      const pts = [], ox = Math.cos(ang + Math.PI / 2) * spread * f, oy = Math.sin(ang + Math.PI / 2) * spread * f;
      const l = len * (0.75 + R() * 0.3) * (f === 3 ? 0.7 : 1), st = R() * 0.08 * len;
      for (let j = 0; j <= 28; j++) {
        const u = j / 28, a = ang + curve * u;
        pts.push([x0 + ox + Math.cos(a) * (st + u * l) + (R() - 0.5) * 1.2, y0 + oy + Math.sin(a) * (st + u * l) + (R() - 0.5) * 1.2]);
      }
      gouge(pts, (3 + R() * 3) * (S / 700));
    }
  }
  ctx.shadowBlur = 0;
}

// ----------------------------------------------------------- sightings ----
// photo -> camera -> horizon -> under a floodlight -> inside the hab
const floodFig = makeCrawler(true); floodFig.scale.setScalar(0.85); floodFig.visible = false; scene.add(floodFig);
function updateSightings(dt, t) {
  const d = G.day;
  if (G.chase) { floodFig.visible = false; return; }
  // day 4: the first time you step out, it is standing in the floodlight's pool
  if (d === 4 && !P.inside && G.mode === 'play' && !G.oneShot.floodDone) {
    if (!G.flood) {
      G.flood = { stage: 0, t: 0, seen: 0 };
      const x = -20.5, z = 2.2;
      floodFig.position.set(x, terrainHeight(x, z), z); floodFig.visible = true; floodFig.userData.planted = false;
    }
    const F = G.flood; F.t += dt;
    floodFig.rotation.y = Math.atan2(P.pos.x - floodFig.position.x, P.pos.z - floodFig.position.z);
    animateCrawler(floodFig, t, false, 1, { look: camera.position });
    const dist = Math.hypot(floodFig.position.x - P.pos.x, floodFig.position.z - P.pos.z);
    if (F.stage === 0 && isSeen(floodFig.position, 60, 2.8)) F.seen += dt;
    if (F.stage === 0 && (F.seen > 1.6 || dist < 6)) { F.stage = 1; F.t = 0; G.floodOff = 0.5; audio.silence(true); }
    if (F.stage === 1 && F.t > 0.5) {
      // the light comes back on. It is much closer.
      F.stage = 2; F.t = 0;
      const a = Math.atan2(floodFig.position.x - P.pos.x, floodFig.position.z - P.pos.z);
      const x = P.pos.x + Math.sin(a) * 4.2, z = P.pos.z + Math.cos(a) * 4.2;
      floodFig.position.set(x, terrainHeight(x, z), z); floodFig.userData.planted = false;
      audio.thud(48, 0.35);
    }
    if (F.stage === 2 && F.t > 1.2) { F.stage = 3; F.t = 0; G.floodOff = 0.6; }
    if (F.stage === 3) floodFig.visible = false;
    if (F.stage === 3 && F.t > 0.6) {
      G.oneShot.floodDone = true; audio.silence(false); insertFrame();
      audio.cue('cry'); G.glitch = 0.5;
      say('It was standing in the light. Then it was CLOSER.', 4.5, true);
    }
  } else if (floodFig.visible && (P.inside || d !== 4)) floodFig.visible = false;

  // day 5: in here with you, at the far end, only while the lights stutter
  if (d === 5 && P.inside && P.zone === 'hab' && G.mode === 'play' && !G.oneShot.insideSeen && G.done.has('comms') && !G.beat && !G.scare) {
    camera.getWorldDirection(_fwd);
    if (P.pos.x < 1 && _fwd.x > 0.85 && Math.abs(_fwd.y) < 0.5) {
      G.oneShot.insideSeen = true; G.insideFig = 2.2; G.flicker = 2.2;
      scareFig.position.set(6.2, 0.1, clamp(P.pos.z * 0.4, -1.8, 1.8));
      scareFig.rotation.y = Math.atan2(P.pos.x - 6.2, P.pos.z - scareFig.position.z);
      audio.silence(true);
    }
  }
  if (G.insideFig > 0) {
    G.insideFig -= dt;
    scareFig.visible = G.insideFig > 0.6 && (G.lightF ?? 1) > 0.5;
    animateCrawler(scareFig, t, false, 1, { look: camera.position });
    if (G.insideFig <= 0) {
      scareFig.visible = false; audio.silence(false); audio.cue('pulse'); insertFrame();
      say('Someone was standing at the window end. IN HERE.', 4.5, true);
    }
  }
}

// ------------------------------------------------------------- TTS ----
let ttsVoice = null;
function pickVoice() {
  if (ttsVoice || !window.speechSynthesis) return ttsVoice;
  const vs = speechSynthesis.getVoices();
  ttsVoice = vs.find((v) => /en/i.test(v.lang) && /male|daniel|fred|alex|david|google uk english male/i.test(v.name)) || vs.find((v) => /en/i.test(v.lang)) || null;
  return ttsVoice;
}
function speak(text, pitch = 0.25, rate = 0.78) {
  audio.radioVoice(Math.min(4.5, 0.6 + text.length * 0.055), 0.05, 95);
  audio.staticBurst(0.4, 0.08);
  try {
    const ss = window.speechSynthesis; if (!ss) return;
    ss.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = pitch; u.rate = rate; u.volume = 1;
    const v = pickVoice(); if (v) u.voice = v;
    ss.speak(u);
  } catch { /* no speech on this device: the radio babble carries it */ }
}
function hush() { try { window.speechSynthesis?.cancel(); } catch { /* */ } }

// ---------------------------------------------------- monitor & ghosts ----
const lockGhost = ghost(true, 0.56);         // in the airlock with you, only on its camera
const mimicGhost = ghost(false, 1);          // on top of the airlock, under CAM 05
const corrGhosts = [];                       // lining the corridor, only in night vision
for (let i = 0; i < 7; i++) corrGhosts.push(ghost(true, 0.6, SHADOW_SKIN));
const corrFig = makeCrawler(true); corrFig.scale.setScalar(0.6); corrFig.visible = false; scene.add(corrFig);

// =================================================== SEQUENCE: airlock ====
// Day 3. Cycling back in after inspecting the scratches, the airlock's scale
// reads two occupants. The monitor shows what is in there with you.
function startCycle() {
  P.zone = 'airlock'; P.lock = true; P.inside = true;
  P.pos.set(-8.45, 0, -0.1); P.yaw = -Math.PI / 2; P.pitch = 0;
  G.cycle = { t: 0, warned: false };
  lockGhost.visible = true; lockGhost.position.set(-9.3, 0.1, -0.62); lockGhost.rotation.y = Math.PI / 2;
  lockGhost.userData.planted = false;
  W.alarmLight.position.set(-8.1, 2.3, 0);
  if (G.flashlight) toggleLight(false, true);
  say('Cycling. Twelve seconds.', 3);
}
function updateCycle(dt, t) {
  const C = G.cycle; if (!C) return;
  C.t += dt;
  const k = clamp(C.t / 12, 0, 1);
  // it rises behind you, a little closer every few seconds, until its head is at your shoulder
  const kk = C.t < 4 ? 0 : C.t < 8 ? 0.35 : C.t < 11 ? 0.7 : 1;
  lockGhost.position.set(-9.3 + kk * 0.42, 0.1, -0.62 + kk * 0.22);
  lockGhost.rotation.y = Math.PI / 2;
  _a.set(P.pos.x, 1.6, P.pos.z);
  animateCrawler(lockGhost, t, false, 1, { look: _a, rage: kk * 0.25 });
  const mass = C.t < 4 ? 118 : 118 + Math.min(1, (C.t - 4) / 0.6) * 109;
  const warn = C.t >= 4.6;
  W.setAirlockReadout(['AIRLOCK CYCLE', `PRESS ${(k * 1.0).toFixed(2)} ATM`, warn ? `MASS ${Math.round(mass)}KG  2 OCC` : `MASS ${Math.round(mass)}KG`], warn && Math.sin(t * 9) > 0);
  if (warn && !C.warned) { C.warned = true; audio.beep(660, 0.3, 0.06, 'square'); setTimeout(() => audio.beep(660, 0.3, 0.06, 'square'), 380); setTimeout(() => say('Two occupants? There\'s only me in here.', 4), 900); }
  if (C.t > 8.5 && !C.sniff) { C.sniff = true; audio.sniff(0.3, heard(0.6)); }
  if (C.t > 12 && !C.quiet) { C.quiet = true; audio.silence(true); }
  if (C.t > 13.6) {
    G.cycle = null; audio.silence(false);
    audio.clunk(0.5); audio.whisper(0.95); insertFrame();
    fadeBlack(true, 150);
    setTimeout(() => {
      lockGhost.visible = false; W.alarmLight.position.set(0, 2.7, 0);
      W.setAirlockReadout(['AIRLOCK', 'PRESS 1.00 ATM', 'MASS  --'], false);
      P.zone = 'hab'; P.lock = false; P.pos.set(-5.6, 0, 0); P.yaw = -Math.PI / 2; P.pitch = 0;
      fadeBlack(false, 500);
      say('The scale said two of us came in. There was only me.', 5);
    }, 300);
  }
}
function renderAirlockMonitor(t) {
  const on = !!G.cycle;
  W.airlockScreen.uniforms.uOn.value = on ? 1 : 0;
  if (!on) return;
  W.airlockScreen.uniforms.uTime.value = t;
  W.setIR(1);
  renderer.setRenderTarget(W.airlockRT);
  renderer.render(scene, W.airlockCam);
  renderer.setRenderTarget(null);
}

// ===================================================== playable nights ====
function nightObjectives() {
  const N = G.nightState || {};
  if (G.night === 4) {
    if (N.hide) return [NIGHT_OBJ[5].hide];
    if (!N.answered) return [NIGHT_OBJ[4].call];
    if (N.over) return [NIGHT_OBJ[4].sleep];
    return NIGHT_OBJ[4].after;
  }
  if (G.night === 5) return [N.hidden ? NIGHT_OBJ[5].wait : N.hide ? NIGHT_OBJ[5].hide : '...'];
  return [];
}
function startNight(n) {
  G.mode = 'transition';
  fadeBlack(true, 200);
  setTimeout(() => {
    hideScreen(); setHudVisible(true);
    G.night = n; G.nightT = 0; G.nightState = {};
    G.clock = n === 4 ? 2 * 3600 + 14 * 60 : 3 * 3600 + 40 * 60;
    P.zone = 'hab'; P.inside = true; P.lock = false;
    P.pos.set(-4.6, 0, -1.9); P.yaw = -Math.PI * 0.62; P.pitch = 0;
    hideAllCrawlers(); if (G.beat) endBeat();
    G.battery = n === 5 ? 0.32 : Math.min(G.battery, 0.7);
    toggleLight(false, true);
    renderTasks();
    G.mode = 'play';
    fadeBlack(false, 1200);
    if (n === 4) say('02:14. Something woke me.', 4);
    if (n === 5) say('03:40. I can\'t hear the air handlers.', 4);
  }, 400);
}
function endNight() {
  const d = G.night;
  hush(); endHide();
  G.night = 0; G.nightState = {}; G.powerOut = false; G.blackout = false;
  applyDayState();
  nightText(d);
}
function updateNight(dt, t) {
  if (!G.night || G.mode === 'dead') return;
  G.nightT += dt;
  const N = G.nightState, T = G.nightT;
  if (G.night === 4) {
    // the radio wakes you
    if (!N.answered) {
      N.ring = (N.ring ?? 1.5) - dt;
      if (N.ring <= 0) { N.ring = 2.6; audio.chirp(); }
    }
    if (N.answered && !N.over && !N.hide && (G.mode === 'play' || G.mode === 'cams')) {
      N.lineT = (N.lineT ?? 7) - dt;
      if (N.lineT <= 0 && N.line < MIMIC_LINES.length) {
        const line = MIMIC_LINES[N.line++];
        const k = N.line / MIMIC_LINES.length;
        speak(line, 0.3 - k * 0.25, 0.8 - k * 0.15);
        say(`[RADIO] ${line}`, 4.5, true);
        G.glitch = Math.max(G.glitch, 0.2 + k * 0.4);
        N.lineT = 10 - k * 4;
        if (N.line >= 4) audio.knock(2, 0.3 + k * 0.4, heard(-0.8));
      } else if (N.lineT <= 0 && !N.screamed) {
        mimicScream();
      }
    }
    // you found it on the camera. The voice knows.
    if (N.ghostShown && !N.seenSaid && G.mode === 'cams' && G.camIdx === 4) {
      N.seenT = (N.seenT || 0) + dt;
      if (N.seenT > 1.4) {
        N.seenSaid = true; speak(MIMIC_SEEN, 0.05, 0.6); say(`[RADIO] ${MIMIC_SEEN}`, 3, true);
        G.glitch = 0.8; N.line = MIMIC_LINES.length; N.lineT = 3.2;
      }
    }
    if (N.screamed && !N.over && T > N.screamAt + 5) {
      N.over = true; renderTasks();
      startBeat({ cue: 'hull', dur: 18, where: 'in', fake: true });
      say('...it stopped. Go back to bed. Just go back to bed.', 4.5);
    }
  }
  if (G.night === 5) {
    if (T > 1.2 && !N.dark) {
      N.dark = true; G.powerOut = true; drawMonitors();
      audio.thud(40, 0.6); audio.creak(0.3);
      say('The power just died.', 3, true);
    }
    if (T > 5 && !N.cycling) {
      N.cycling = true; N.hide = true; renderTasks();
      audio.airlock(); audio.knock(1, 0.4, -0.9);
      say('Someone is cycling the airlock. HIDE.', 5, true);
    }
    if (T > 21 && !N.intruder) startIntruder(false);
  }
  updateIntruder(dt, t);
}
function mimicScream() {
  const N = G.nightState;
  N.screamed = true; N.screamAt = G.nightT; hush();
  jumpscare({ vol: 0.75, red: false });
  audio.staticBurst(2, 0.3); G.glitch = 1.2;
  say('[RADIO] ——————————', 2, true);
}
function answerMimic() {
  const N = G.nightState;
  N.answered = true; N.line = 0; N.lineT = 9; renderTasks();
  audio.chirp(); audio.staticBurst(0.5, 0.12);
  openOverlay({ title: `▶ INCOMING — ${MIMIC_FIRST.from}`, text: MIMIC_FIRST.text, typed: true, onClose: () => renderTasks() });
  speak('Selene-1, this is Artemis Relief. We are outside your airlock. Let us in. It is so cold out here.', 0.32, 0.8);
}
function openOuterDoor() {
  // you let it in
  const N = G.nightState;
  N.letIn = true; G.letIn = true;
  audio.airlock(); speak(MIMIC_THANKS, 0.15, 0.7);
  say('[RADIO] Thank you.', 3, true);
  N.hide = true; renderTasks();
  setTimeout(() => {
    if (G.night !== 4) return;
    audio.slam(1, -0.8); G.shake = 0.8; G.powerOut = true; drawMonitors();
    say('IT\'S INSIDE. HIDE.', 4, true);
    setTimeout(() => { if (G.night === 4) startIntruder(true); }, 6000);
  }, 3500);
}

// ======================================================== SEQUENCE: hide ====
const HIDE_SPOTS = {
  locker: { pos: V(-3.75, 0, -3.57), y: 1.63, yaw: Math.PI, sniff: V(-3.7, 0, -1.95), press: V(-3.74, 0, -2.3) },
  bunk: { pos: V(-5.05, 0, -3.2), y: 0.95, yaw: Math.PI, sniff: V(-5.1, 0, -1.7), press: V(-5.07, 0, -1.95) },
};
// ---- the inside of the locker: you look out through the door's louvres ----
const HIDE3D = {};
{
  const L = new THREE.Group(); L.visible = false; scene.add(L);
  const steel = new THREE.MeshLambertMaterial({ color: 0x4a4d50 });
  const dark = new THREE.MeshLambertMaterial({ color: 0x1e2022 });
  const X0 = -4.03, X1 = -3.47, ZD = -3.305, ZB = -3.74;
  const box = (w, h, d, x, y, z, m = steel, parent = L) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y, z); parent.add(b); return b; };
  // the door, with a band of louvres at eye level
  const door = new THREE.Group(); L.add(door);
  const VY0 = 1.47, VY1 = 1.8, VX0 = -3.95, VX1 = -3.55;
  box(X1 - X0, VY0, 0.012, (X0 + X1) / 2, VY0 / 2, ZD, steel, door);
  box(X1 - X0, 2.08 - VY1, 0.012, (X0 + X1) / 2, (VY1 + 2.08) / 2, ZD, steel, door);
  box(VX0 - X0, VY1 - VY0, 0.012, (X0 + VX0) / 2, (VY0 + VY1) / 2, ZD, steel, door);
  box(X1 - VX1, VY1 - VY0, 0.012, (VX1 + X1) / 2, (VY0 + VY1) / 2, ZD, steel, door);
  // pressed-steel slats, angled down and out
  for (let y = VY0 + 0.012; y < VY1; y += 0.034) {
    const sl = box(VX1 - VX0, 0.0025, 0.032, (VX0 + VX1) / 2, y, ZD + 0.004, steel, door);
    sl.rotation.x = -0.75;
  }
  // inner stiffener, hinge side and the latch rod
  box(0.025, 2.0, 0.02, X0 + 0.04, 1.02, ZD - 0.015, dark, door);
  box(0.012, 1.9, 0.012, X1 - 0.05, 1.0, ZD - 0.02, steel, door);
  box(0.06, 0.05, 0.03, X1 - 0.05, 1.12, ZD - 0.03, dark, door);
  // walls, a shelf above your head, a hook and a jacket hanging against your shoulder
  box(0.01, 2.1, ZD - ZB, X0 + 0.005, 1.05, (ZD + ZB) / 2, dark);
  box(0.01, 2.1, ZD - ZB, X1 - 0.005, 1.05, (ZD + ZB) / 2, dark);
  box(X1 - X0, 0.01, ZD - ZB, (X0 + X1) / 2, 1.92, (ZD + ZB) / 2, steel);
  box(X1 - X0, 2.1, 0.01, (X0 + X1) / 2, 1.05, ZB + 0.005, dark);
  const cloth = new THREE.MeshLambertMaterial({ color: 0x3c4a3a });
  const jacket = new THREE.Mesh(displace(new THREE.BoxGeometry(0.16, 0.75, 0.22, 4, 10, 4), 0.025, 6, 3), cloth);
  jacket.position.set(X0 + 0.1, 1.42, -3.45); jacket.rotation.z = 0.06; L.add(jacket);
  box(0.03, 0.03, 0.05, X0 + 0.04, 1.82, -3.45, dark);
  HIDE3D.locker = L; HIDE3D.door = door;
  // the emergency strip at floor level: the only light on whatever comes to the door
  HIDE3D.floor = new THREE.PointLight(0xff6a50, 0, 3.2, 1.6); scene.add(HIDE3D.floor);

  // ---- the bunk: lying behind the curtain, watching through the gap ----
  const B = new THREE.Group(); B.visible = false; scene.add(B);
  const fab = new THREE.MeshLambertMaterial({ color: 0x2d3648, side: THREE.DoubleSide });
  const curtain = (w) => {
    const g = new THREE.PlaneGeometry(w, 1.45, Math.round(w * 30), 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i);
      p.setZ(i, Math.sin(x * 38) * 0.022 + Math.sin(x * 11 + 1) * 0.015 + (y < -0.5 ? Math.sin(x * 60) * 0.006 : 0));
    }
    g.computeVertexNormals();
    return new THREE.Mesh(g, fab);
  };
  const cl = curtain(1.45), cr = curtain(0.8);
  cl.position.set(-5.85, 1.33, -2.72); cr.position.set(-4.58, 1.33, -2.72);
  B.add(cl, cr);
  HIDE3D.bunk = B; HIDE3D.cl = cl; HIDE3D.cr = cr;
}
function updateHide3D(dt, t) {
  const H = G.hide;
  HIDE3D.locker.visible = !!H && H.spot === 'locker';
  HIDE3D.bunk.visible = !!H && H.spot === 'bunk';
  HIDE3D.floor.intensity = H ? 2.4 + Math.sin(t * 1.6) * 0.4 : 0;
  if (!H) return;
  if (H.spot === 'locker') HIDE3D.floor.position.set(-3.7, 0.25, -2.55); else HIDE3D.floor.position.set(-5.05, 0.25, -2.2);
  const I = G.intruder, ns = nearSpot();
  // it tests the door: the locker rattles on its latch, the curtain is drawn back an inch
  const pressing = !!I && I.wait > 0 && ns < 1.2;
  H.press = clamp((H.press || 0) + (pressing ? dt * 0.8 : -dt * 1.5), 0, 1);
  if (H.spot === 'locker') {
    const rattle = H.press > 0.4 && Math.sin(t * 2.3) > 0.6 ? Math.sin(t * 55) * 0.0035 : 0;
    HIDE3D.door.position.z = rattle + H.press * 0.004;
    if (rattle && Math.random() < dt * 4) audio.tap(0.12, 0);
  } else {
    HIDE3D.cr.position.x = -4.58 + H.press * 0.14 + Math.sin(t * 0.7) * 0.004;
    HIDE3D.cl.position.x = -5.85 + Math.sin(t * 0.6 + 1) * 0.003;
  }
}
function startHide(spot) {
  const S = HIDE_SPOTS[spot];
  G.hide = { spot, breath: 1, holding: false, sus: 0, gaspLock: 0, heldFor: 0, listenT: 0 };
  P.zone = 'hide'; P.lock = true; P.pos.copy(S.pos); P.yaw = S.yaw; P.pitch = spot === 'bunk' ? 0.05 : -0.05;
  P.camY = S.y; P.lookBase = S.yaw;
  if (G.flashlight) toggleLight(false, true);
  $('breath-hint').textContent = isTouch ? 'Press and hold HOLD BREATH while it listens' : 'Hold E, SPACE or the mouse button while it listens';
  $('hidemask').className = 'hidden'; $('breath').classList.remove('hidden'); $('joyhint').style.display = 'none';
  if (G.nightState) { G.nightState.hidden = true; renderTasks(); }
  audio.clunk(0.2);
}
function endHide() {
  if (!G.hide) return;
  G.hide = null;
  $('hidemask').className = 'hidden'; $('breath').classList.add('hidden');
  P.zone = 'hab'; P.lock = false; P.camY = null; P.lookBase = null;
  P.pos.set(-4.4, 0, -1.8);
}
// It hunts by sound. While it walks, its own claws drown out your breathing;
// when it stops to listen near you, you have to stop breathing until it moves.
const HIDE_HEAR = 4.2;            // how close it has to be to hear you
function intruderListening() {
  const I = G.intruder;
  const wp = I && I.path[I.i];
  return !!I && I.mode !== 'hunt' && (I.wait > 0 || (wp && wp[4] === 'creep')) && nearSpot() < HIDE_HEAR;
}
function updateHide(dt) {
  const H = G.hide; if (!H) return;
  H.gaspLock = Math.max(0, H.gaspLock - dt);
  const listening = intruderListening();
  const want = input.useHeld && H.gaspLock <= 0;
  if (want) { H.breath -= dt / 13; H.heldFor += dt; }
  else {
    // letting a long breath out is loud
    if (H.holding && H.heldFor > 5 && listening) { audio.gasp(0.14); H.sus += 0.15; }
    H.breath = Math.min(1, H.breath + dt / 2.6); H.heldFor = 0;
  }
  H.holding = want;
  if (H.breath <= 0) {
    // you can't hold it any longer
    H.breath = 0; H.holding = false; H.gaspLock = 1.2; H.heldFor = 0;
    audio.gasp(0.5); if (listening) H.sus += 0.45;
  }
  // a beat of warning when it stops before it starts to hear you
  H.listenT = listening ? (H.listenT || 0) + dt : 0;
  const el = $('breath'), cue = $('breath-cue');
  el.querySelector('.bar i').style.width = `${H.breath * 100}%`;
  el.querySelector('.sus i').style.width = `${Math.min(1, H.sus) * 100}%`;
  el.classList.toggle('warn', H.breath < 0.3 || H.sus > 0.5);
  const near = G.intruder && nearSpot() < HIDE_HEAR + 2;
  let txt, cls;
  if (listening) { txt = H.holding ? 'IT\'S LISTENING — DON\'T BREATHE' : 'IT STOPPED — HOLD YOUR BREATH'; cls = 'danger'; }
  else if (near) { txt = H.holding ? 'IT\'S MOVING — BREATHE' : 'IT\'S MOVING — BREATHE NOW'; cls = ''; }
  else if (G.intruder) { txt = 'STAY STILL'; cls = 'safe'; }
  else { txt = 'STAY HIDDEN'; cls = 'safe'; }
  if (cue.textContent !== txt) cue.textContent = txt;
  cue.className = cls;
}
function nearSpot() {
  const I = G.intruder; if (!I || !G.hide) return 99;
  return Math.hypot(I.obj.position.x - HIDE_SPOTS[G.hide.spot].sniff.x, I.obj.position.z - HIDE_SPOTS[G.hide.spot].sniff.z);
}

// the intruder walks the hab, sniffing; it lingers at your hiding place
function startIntruder(aggressive) {
  const N = G.nightState; N.intruder = true;
  const spot = G.hide?.spot || 'locker', other = spot === 'locker' ? 'bunk' : 'locker';
  const path = [
    [-5.9, 0, 0], [-3.4, 0.9, 0], [0.4, 1.8, 1.6], [3.6, 0.6, 0], [5.6, 1.6, 2.2], [5.0, -2.0, 1.6], [2.0, -1.5, 0],
    [-0.5, -1.9, 1.4], [HIDE_SPOTS[other].sniff.x, HIDE_SPOTS[other].sniff.z, 3],
    [-2.4, -1.2, 0], [HIDE_SPOTS[spot].sniff.x, HIDE_SPOTS[spot].sniff.z, 1.6, 'spot'],
    // then it creeps right up to your hiding place and stays there
    [HIDE_SPOTS[spot].press.x, HIDE_SPOTS[spot].press.z, aggressive ? 4.5 : 3.6, 'spot', 'creep'],
    [-2.2, 0.4, 0], [-4.7, -0.5, aggressive ? 4 : 3, 'spot'],   // it starts to leave... and stops
    [-6.1, 0, 0, 'exit'],
  ];
  G.intruder = { obj: lunger, path, i: 0, wait: 0, aggressive, mode: 'walk', step: 0, t: 0 };
  lunger.visible = true; lunger.position.set(-6.4, 0.1, 0); lunger.userData.planted = false;
  audio.clunk(0.6); audio.noiseBurst({ freq: 3000, q: 0.6, dur: 1.2, vol: 0.12, attack: 0.05, sweep: 600, color: 'white', pan: heard(-0.7) });
}
function updateIntruder(dt, t) {
  const I = G.intruder; if (!I) return;
  I.t += dt;
  const o = I.obj;
  const ex = P.pos.x - o.position.x, ez = P.pos.z - o.position.z, pd = Math.hypot(ex, ez);
  // out in the open: it sees you and comes straight for you
  if (!G.hide && P.zone === 'hab' && I.mode !== 'exit' && (pd < 8 || I.mode === 'hunt')) {
    I.mode = 'hunt';
    o.position.x += ex / pd * 3.4 * dt; o.position.z += ez / pd * 3.4 * dt;
    o.rotation.y = Math.atan2(ex, ez);
    animateCrawler(o, t, true, 1.3, {});
    I.step -= dt; if (I.step <= 0) { I.step = 0.2; audio.clawStep(0.35, heard(panOf(o.position))); }
    if (pd < 1.2) caught();
    return;
  }
  const wp = I.path[I.i];
  if (!wp) return;
  const tx = wp[0], tz = wp[1];
  const dx = tx - o.position.x, dz = tz - o.position.z, d = Math.hypot(dx, dz);
  const creep = wp[4] === 'creep';
  const spd = creep ? 0.3 : I.aggressive ? 1.55 : 1.15;
  if (d > 0.08) {
    o.position.x += dx / d * Math.min(d, spd * dt); o.position.z += dz / d * Math.min(d, spd * dt);
    o.rotation.y = Math.atan2(dx, dz);
    animateCrawler(o, t, true, spd / 3, creep ? { look: camera.position, rear: G.hide ? 0.7 : 0 } : {});
    I.step -= dt;
    if (I.step <= 0) { I.step = creep ? 1.1 : 0.34; audio.clawStep(creep ? 0.1 : 0.28, heard(panOf(o.position))); }
    if (creep) { o.rotation.y = Math.atan2(camera.position.x - o.position.x, camera.position.z - o.position.z); }
    I.wait = wp[2] || 0; I.stopped = creep;
  } else if (I.wait > 0) {
    if (!I.stopped) { I.stopped = true; I.sniffT = 0.25; if (nearSpot() < HIDE_HEAR) audio.creak(0.12); }
    I.wait -= dt;
    const atSpot = wp[3] === 'spot';
    // at your hiding place it rears up to put its face to the louvres / the gap
    animateCrawler(o, t, false, 1, { look: atSpot ? camera.position : null, rear: wp[4] === 'creep' && G.hide ? 0.7 : 0 });
    if (atSpot) o.rotation.y += (Math.atan2(camera.position.x - o.position.x, camera.position.z - o.position.z) - o.rotation.y) * Math.min(1, dt * 3);
    I.sniffT = (I.sniffT ?? 0) - dt;
    if (I.sniffT <= 0) { I.sniffT = 1.4 + Math.random(); audio.sniff(atSpot ? 0.35 : 0.18, heard(panOf(o.position))); if (atSpot && Math.random() < 0.4) audio.growl(0.2, 0); }
  } else {
    if (wp[3] === 'exit') {
      // it leaves the way it came in
      o.visible = false; G.intruder = null; audio.clunk(0.5);
      G.nightState.gone = true;
      say('It\'s gone. It went back out.', 4, true);
      setTimeout(() => { if (G.night) { fadeBlack(true, 1500); setTimeout(() => { fadeBlack(false, 10); endNight(); }, 1600); } }, 6000);
      return;
    }
    I.i++;
  }
  // listening for you
  if (G.hide) {
    const H = G.hide, ns = nearSpot();
    if (!H.holding && intruderListening() && H.listenT > 0.7) H.sus += dt * (ns < 1.8 ? 0.55 : 0.32);
    else H.sus = Math.max(0, H.sus - dt * 0.12);
    if (H.sus > 1) caught();
  }
}
function caught() {
  const I = G.intruder; if (!I || G.mode === 'dead') return;
  G.intruder = null;
  const o = I.obj; o.visible = true;
  G.mode = 'transition';
  camera.getWorldDirection(_fwd);
  faceInto(o, camera.position, _fwd, 0.7, time);
  jumpscare({ vol: 1 });
  setTimeout(() => { o.visible = false; G.mode = 'play'; die(); }, 900);
}

// ========================================================== CHASES ====
// Day 4: the far sample site. Day 6: the generator. You finish the job, the
// dark goes quiet, then something screams behind you and you have to run all
// the way back to the airlock. Stop, walk or turn to look and it closes.
const chasers = [0, 1, 2].map(() => { const o = makeCrawler(); o.visible = false; scene.add(o); return { obj: o, pos: V(0, 0, 0), on: false, step: 0, spd: 0 }; });
const SAFE = V(-9.8, 0, 0);
function startChase(kind, retry = false) {
  if (G.chase) return;
  G.beat = null;
  G.chase = { kind, t: retry ? 1.4 : 0, stage: 0, retry };
  // where you'd come back to if it catches you
  const at = P.pos.clone(), yaw = P.yaw;
  G.chaseCk = () => {
    endChase(true);
    P.inside = false; P.zone = 'out'; P.lock = false; P.pos.copy(at); P.yaw = yaw; P.pitch = 0;
    if (!G.flashlight) toggleLight(true, true);
    G.mode = 'play';
    setTimeout(() => startChase(kind, true), 600);
  };
  if (!retry) {
    audio.silence(true);
    setTimeout(() => audio.silence(false), 2300);
  }
}
function endChase(quiet) {
  chasers.forEach((c) => { c.on = false; c.obj.visible = false; });
  if (!quiet && G.chase) G.chaseCk = null;
  G.chase = null;
  audio.setTension(0);
}
function spawnChaser(c, x, z, spd) {
  c.on = true; c.spd = spd; c.pos.set(x, terrainHeight(x, z), z);
  c.obj.position.copy(c.pos); c.obj.visible = true; c.obj.userData.planted = false;
}
// a point `r` metres from the player, on the far side from safety
function behindPlayer(r, side = 0) {
  _a.subVectors(P.pos, SAFE); _a.y = 0; _a.normalize();
  return [P.pos.x + _a.x * r - _a.z * side, P.pos.z + _a.z * r + _a.x * side];
}
function updateChase(dt, t) {
  const C = G.chase; if (!C) return;
  if (G.mode !== 'play' && G.mode !== 'transition') return;
  C.t += dt;
  const toSafe = Math.hypot(P.pos.x - SAFE.x, P.pos.z - SAFE.z);
  if (C.stage === 0) {
    if (C.kind === 'site' && C.t > 1.2 && !C.heard) { C.heard = true; audio.sniff(0.25, heard(-0.8)); audio.clawStep(0.2, -0.6); }
    if (C.kind === 'gen' && C.t > 0.3 && !C.shown) {
      // the floodlights come back on, and they are standing at the edge of the light
      C.shown = true;
      [[24, -7], [27, 2], [23, 9]].forEach(([r, sd], i) => { const [x, z] = behindPlayer(r, sd); spawnChaser(chasers[i], x, z, 6.3 + i * 0.15); });
      audio.cue('braam'); G.glitch = Math.max(G.glitch, 0.5);
      setTimeout(() => say('They\'re all... standing at the edge of the light.', 3, true), 400);
    }
    if (C.t > (C.kind === 'gen' ? 3.2 : 2.6)) {
      C.stage = 1;
      if (C.kind === 'site') { const [x, z] = behindPlayer(30, (Math.random() - 0.5) * 16); spawnChaser(chasers[0], x, z, 6.55); }
      chasers.forEach((c) => c.on && audio.screech(0.55, heard(panOf(c.pos))));
      G.shake = Math.max(G.shake, 0.5); G.glitch = Math.max(G.glitch, 0.7);
      say(C.kind === 'gen' ? 'RUN. THE AIRLOCK. RUN.' : 'RUN. GET BACK TO THE AIRLOCK.', 4, true);
      C.halfway = toSafe * 0.55;
    }
  } else if (C.stage === 1) {
    audio.setTension(1);
    // a second one cuts across in front of you halfway home
    if (C.kind === 'site' && !C.flank && toSafe < C.halfway) {
      C.flank = true;
      _a.subVectors(SAFE, P.pos); _a.y = 0; _a.normalize();
      const sd = Math.random() < 0.5 ? -1 : 1;
      spawnChaser(chasers[1], P.pos.x + _a.x * 14 - _a.z * 22 * sd, P.pos.z + _a.z * 14 + _a.x * 22 * sd, 5.4);
      audio.screech(0.4, heard(sd > 0 ? -0.8 : 0.8)); G.glitch = Math.max(G.glitch, 0.5);
    }
    let nearest = 99;
    for (const c of chasers) {
      if (!c.on) continue;
      const dx = P.pos.x - c.pos.x, dz = P.pos.z - c.pos.z, d = Math.hypot(dx, dz);
      nearest = Math.min(nearest, d);
      // it never quite lets you get away, and it never quite gives up
      // every few seconds it lunges, and the gap you made is gone
      c.lunge = (c.lunge ?? 2 + Math.random() * 2) - dt;
      if (c.lunge < -0.45) { c.lunge = 2.6 + Math.random() * 2.2; }
      const burst = c.lunge < 0 && d < 9 ? 2.4 : 0;
      if (c.lunge < 0 && c.lunge > -dt * 1.5 && d < 9) { audio.screech(0.3, heard(panOf(c.pos))); G.shake = Math.max(G.shake, 0.25); }
      const v = (d > 20 ? 9 : d > 7 ? c.spd + 0.6 : c.spd) + burst;
      c.pos.x += dx / d * v * dt; c.pos.z += dz / d * v * dt;
      resolveCircle(c.pos, 0.6);
      c.pos.y = terrainHeight(c.pos.x, c.pos.z);
      c.obj.position.copy(c.pos); c.obj.rotation.y = Math.atan2(dx, dz);
      animateCrawler(c.obj, t, true, 1.6, { rage: d < 3.5 ? (3.5 - d) / 3.5 * 0.5 : 0 });
      c.step -= dt; if (c.step <= 0) { c.step = 0.13; audio.clawStep(clamp(0.5 - d / 60, 0.08, 0.5), heard(panOf(c.pos))); }
      if (d < 1.35 && G.mode === 'play') { chaseCaught(c); return; }
    }
    G.fear = Math.max(G.fear || 0, clamp(1 - nearest / 26, 0, 1));
    G.glitch = Math.max(G.glitch, clamp(0.35 - nearest / 40, 0, 0.3));
    if (Math.random() < dt * 0.6) audio.growl(0.25, 0);
    // made it
    if (toSafe < 3.4 && G.mode === 'play') {
      C.stage = 2;
      G.chaseCk = null;
      airlock(true);
      setTimeout(() => {
        endChase(true);
        audio.slam(1, -0.9); G.shake = 1;
        setTimeout(() => { audio.slam(0.8, -0.9); G.shake = 0.7; }, 700);
        setTimeout(() => { audio.cue('scrape'); }, 1500);
        setTimeout(() => say(C.kind === 'gen' ? 'They\'re hitting the door. All of them.' : 'It hit the door. It\'s still out there. It\'s still right there.', 5, true), 1300);
      }, 650);
    }
  }
}
function chaseCaught(c) {
  G.mode = 'transition';
  camera.getWorldDirection(_fwd);
  chasers.forEach((o) => { if (o !== c) o.obj.visible = false; });
  faceInto(c.obj, camera.position, _fwd, 0.7, time);
  jumpscare({ vol: 1 });
  setTimeout(() => { c.obj.visible = false; G.mode = 'play'; die(); }, 900);
}

// ================================================ SEQUENCE: the corridor ====
function enterCorridor() {
  G.mode = 'transition'; useUp();
  audio.clunk(0.5);
  fadeBlack(true, 300);
  setTimeout(() => {
    const C = W.corridor;
    P.zone = 'corridor'; P.inside = true;
    P.pos.set(C.x0 - 1.2, 0, 0); P.yaw = Math.PI / 2; P.pitch = 0;
    toggleLight(false, true); G.nv = true; camera.layers.enable(1);
    // they stand along the walls, facing them
    corrGhosts.forEach((g, i) => {
      const x = C.x0 - 6 - i * 5.2, s = i % 2 ? 1 : -1;
      g.position.set(x, C.y + 0.05, s * 0.62); g.rotation.y = s > 0 ? 0 : Math.PI; g.visible = true;
      g.userData.planted = false;
    });
    corrFig.position.set(C.x0 - 31, C.y + 0.05, 0); corrFig.rotation.y = -Math.PI / 2; corrFig.visible = true; corrFig.userData.planted = false;
    G.corr = { t: 0, stage: 0 };
    G.mode = 'play';
    fadeBlack(false, 700);
    say('The flashlight won\'t turn on. Switching to the suit camera.', 4.5);
  }, 450);
}
function updateCorridor(dt, t) {
  const C = G.corr; if (!C || P.zone !== 'corridor') return;
  C.t += dt;
  const Wc = W.corridor;
  const gone = Wc.x0 - P.pos.x;   // metres walked
  // the ones along the wall turn their heads as you pass
  corrGhosts.forEach((g, i) => {
    const look = gone > (Wc.x0 - g.position.x) - 3 || gone > 34;
    animateCrawler(g, t + i, false, 1, { look: look ? camera.position : null });
  });
  if (corrFig.visible) animateCrawler(corrFig, t, false, 1, { look: C.stage >= 1 ? camera.position : null });
  const fd = Math.abs(corrFig.position.x - P.pos.x);
  if (C.stage === 0 && fd < 7) { C.stage = 1; G.glitch = 1.1; audio.staticBurst(0.5, 0.2); corrFig.rotation.y = Math.PI / 2; faceFlash(1, 0); }
  if (C.stage === 1 && fd < 3) { C.stage = 2; G.glitch = 1.3; audio.staticBurst(0.6, 0.25); corrFig.visible = false; setTimeout(() => audio.clawStep(0.5, heard(0)), 700); setTimeout(() => audio.whisper(0.9), 1400); }
  if (C.stage >= 1) G.tension = Math.max(G.tension || 0, 0.6);
  if (Math.random() < dt * 0.08) audio.whisper();
}
function exitCorridor() {
  G.mode = 'transition'; useUp();
  audio.clunk(0.5); insertFrame();
  fadeBlack(true, 200);
  setTimeout(() => {
    corrGhosts.forEach((g) => (g.visible = false)); corrFig.visible = false; G.corr = null;
    G.nv = false; camera.layers.disable(1);
    P.zone = 'hab'; P.inside = true; P.pos.set(-5.2, 0, -1.5); P.yaw = -Math.PI / 2; P.pitch = 0;
    completeTask('door'); applyDayState();
    G.mode = 'play';
    fadeBlack(false, 800);
    say('That corridor was longer than the whole base. And I came out... by my own bunk.', 6);
  }, 500);
}

// ============================================ photos of you, sleeping ====
function photographSleep() {
  if (G.sleepPhotos) { W.bunkPhotos.forEach((p, i) => { p.visible = true; if (G.sleepPhotos[i]) { p.material.map = G.sleepPhotos[i]; p.material.needsUpdate = true; } }); return; }
  const was = { pos: avatar.position.clone(), rot: avatar.rotation.clone(), vis: avatar.visible };
  avatar.visible = true;
  avatar.rotation.set(Math.PI / 2, -Math.PI / 2, 0, 'YXZ');
  avatar.position.set(-4.45, 1.0, -3.2);
  avatar.updateMatrixWorld(true);
  const shots = [
    [V(-5.3, 2.05, -2.3), V(-5.8, 0.95, -3.2)],
    [V(-6.0, 1.5, -2.5), V(-6.2, 1.0, -3.25)],
    [V(-4.0, 1.9, -2.0), V(-5.4, 0.9, -3.2)],
    [V(-6.3, 2.2, -3.0), V(-5.0, 0.9, -3.2)],
    [V(-5.6, 1.25, -2.65), V(-6.15, 1.0, -3.22)],
    [V(-3.0, 1.6, -1.0), V(-5.4, 1.0, -3.2)],
    [V(-5.9, 1.15, -2.55), V(-6.2, 1.02, -3.25)],
  ];
  const cam = new THREE.PerspectiveCamera(55, 4 / 3, 0.05, 50); cam.layers.enable(1);
  const pc = new PhotoCapture(renderer, 240, 180);
  // in one of them, something is standing over the bed
  const over = G_HAB[0], ov = { pos: over.position.clone(), rot: over.rotation.clone(), sc: over.scale.clone(), vis: over.visible };
  const lights = W.habLights.map((l) => l.intensity);
  W.habLights.forEach((l) => (l.intensity = 0.6));
  W.setIR(0.5);
  G.sleepPhotos = shots.map(([p, look], i) => {
    over.visible = i === 3; over.position.set(-4.7, 0.1, -2.35); over.scale.setScalar(0.55); over.rotation.set(0, Math.PI * 0.95, 0);
    cam.position.copy(p); cam.lookAt(look); cam.updateMatrixWorld();
    const c = pc.capture(scene, cam, { night: true, grain: 30, stamp: `${dateStr(4)} 0${2 + (i % 2)}:${String(10 + i * 7).padStart(2, '0')}` });
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  });
  over.visible = ov.vis; over.position.copy(ov.pos); over.rotation.copy(ov.rot); over.scale.copy(ov.sc);
  W.habLights.forEach((l, i) => (l.intensity = lights[i]));
  W.setIR(0);
  avatar.position.copy(was.pos); avatar.rotation.copy(was.rot); avatar.visible = was.vis;
  pc.rt.dispose();
  photographSleep();
}
function updatePhotoNotice() {
  if (G.day !== 5 || G.oneShot.photosSeen || !P.inside || G.mode !== 'play') return;
  camera.getWorldDirection(_fwd);
  if (Math.hypot(P.pos.x + 5.3, P.pos.z + 2.6) < 2.4 && _fwd.z < -0.7) {
    G.oneShot.photosSeen = true; audio.cue('scrape'); insertFrame();
    say('Those aren\'t my photos. That\'s... me. Asleep. Last night.', 5.5, true);
  }
}

// ======================================== SEQUENCE: repair under pressure ====
// Some holds must be finished in one go: let go, or look away, and you start over.
function pressureReset(id) {
  if ((G.hold[id] || 0) > 0.06) {
    G.hold[id] = 0;
    audio.clunk(0.3);
    say('Lost it. Start over.', 1.8, true);
  }
}

// ================================================== day 7: the last tape ====
const TAPE_LEN = 300;
function tapeLeft() { return TAPE_LEN - G.dayT; }
function fmtTape(s) {
  const neg = s < 0; s = Math.abs(Math.floor(s));
  return `${neg ? '-' : ''}${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}
function updateTape(dt) {
  if (G.day !== 7 || G.mode !== 'play') return;
  const left = tapeLeft();
  // the recording jumps: you lose time, and they gain ground
  for (const mark of [200, 110]) {
    if (left < mark && !G.oneShot['jump' + mark] && !P.inside) { G.oneShot['jump' + mark] = true; tapeJump(); }
  }
  if (left < 0 && !G.oneShot.tapeEnd) {
    G.oneShot.tapeEnd = true;
    G.jumpT = 1.2; audio.staticBurst(1.2, 0.3); G.glitch = 1.4;
    say('END OF TAPE', 2, true);
  }
}
function tapeJump() {
  G.jumpT = 0.7;
  audio.cue('tapestop');
  G.dayT += 25; G.clock += 25 * 12;
  // you are further along the road than you remember
  const tx = W.PAD.x - P.pos.x, tz = W.PAD.z - P.pos.z, d = Math.hypot(tx, tz);
  if (d > 14) { P.pos.x += tx / d * 7; P.pos.z += tz / d * 7; resolveCircle(P.pos, 0.4); }
  for (const c of crawlers) {
    if (c.mode !== 'hunt') continue;
    const a = Math.random() * Math.PI * 2, r = 9 + Math.random() * 6;
    placeCrawler(c, P.pos.x + Math.cos(a) * r, P.pos.z + Math.sin(a) * r);
  }
  setTimeout(() => say('...where— how did I get here? I lost time.', 4, true), 900);
}

// ================================================ hooks into the frame ====
function updateLater(dt, t) {
  updateBattery(dt);
  updateVisor(dt, t);
  updateDust(dt, t);
  updateSightings(dt, t);
  updatePhotoNotice();
  updateCycle(dt, t);
  updateNight(dt, t);
  updateHide(dt);
  updateHide3D(dt, time);
  updateCorridor(dt, t);
  updateChase(dt, t);
  updateStalker(dt, t);
  DEV.update(dt, t);
  updateTape(dt);
  G.floodOff = Math.max(0, (G.floodOff || 0) - dt);
  G.jumpT = Math.max(0, (G.jumpT || 0) - dt);
}
function resetLater() {
  hush();
  stalker.on = false; stalker.obj.visible = false; stalker.cool = 30;
  endChase(true); G.chaseCk = null;
  if (G.hide) endHide();
  if (G.cycle) { G.cycle = null; lockGhost.visible = false; W.alarmLight.position.set(0, 2.7, 0); }
  if (G.corr) { corrGhosts.forEach((g) => (g.visible = false)); corrFig.visible = false; G.corr = null; }
  G.intruder = null; G.night = 0; G.nightState = {}; G.nv = false; camera.layers.disable(1);
  P.zone = 'hab'; P.lock = false; P.camY = null; P.lookBase = null;
  G.flood = null; floodFig.visible = false; G.insideFig = 0; G.firstAct = null;
  mimicGhost.visible = false;
  audio.silence(false);
}

// debug hooks for automated testing
window.__selene = { stalker, colossus, DEV, GHOST_SHOTS, endHide, chasers, startChase, G_EYE, EYE, corrGhosts, colossus, startIntruder, closeOverlay, useDown, useUp, input, startNight, endNight, startHide, startCycle, enterCorridor, exitCorridor, tapeJump, photographSleep, die, faceFlash, insertFrame, answerMimic, openOuterDoor, habits, flash, dust, lunger, mimicGhost, startBeat, spawnGlimpse, exitCams, audio, startScare, lunger, scareFig, switchCam, crawlers, G_BEHIND, ALL_GHOSTS, renderer, G, P, beginDay, startCinematic, completeTask, enterCams, W, camera, showDayCard };

applyDayState();
showTitle();
frame();
