// SELENE-1 — a found-footage lunar horror game.
import * as THREE from 'three';
import { VHS, PhotoCapture } from './vhs.js';
import { AudioEngine } from './audio.js';
import { buildWorld, terrainHeight, setLayer } from './world.js';
import { makeCrawler, animateCrawler, makeColossus, makeShip, makeAstronaut, SHADOW_SKIN, GHOST_SKIN } from './creatures.js';
import { DAYS, TASK_LABELS, INTRO_TEXT, ENDING_LINES, CINE_RADIO, RELIEF_DAYS, garble } from './story.js';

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
const photo = new PhotoCapture(renderer, 480, 360);
const audio = new AudioEngine();
const W = buildWorld(scene);

// flashlight
const flash = new THREE.SpotLight(0xfff4dd, 0, 45, 0.6, 0.7, 1.25);
flash.castShadow = true;
flash.shadow.mapSize.set(512, 512);
flash.shadow.camera.near = 0.3; flash.shadow.camera.far = 42;
flash.shadow.bias = -0.0015; flash.shadow.normalBias = 0.03;
flash.position.set(0.15, -0.1, 0);
flash.target.position.set(0, -0.05, -1);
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
{
  // bloodshot, wet, far too big
  const veins = document.createElement('canvas'); veins.width = 256; veins.height = 128;
  { const c = veins.getContext('2d'); c.fillStyle = '#d8d0b4'; c.fillRect(0, 0, 256, 128);
    for (let k = 0; k < 40; k++) { c.strokeStyle = `rgba(${120 + Math.random() * 60},20,20,${0.3 + Math.random() * 0.5})`; c.lineWidth = 0.5 + Math.random() * 1.5;
      let x = Math.random() * 256, y = 128; c.beginPath(); c.moveTo(x, y);
      for (let i = 0; i < 18; i++) { x += (Math.random() - 0.5) * 14; y -= 3 + Math.random() * 4; c.lineTo(x, y); } c.stroke(); } }
  const vtex = new THREE.CanvasTexture(veins); vtex.colorSpace = THREE.SRGBColorSpace;
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.9, 24, 16), new THREE.MeshBasicMaterial({ map: vtex }));
  ball.rotation.x = -Math.PI / 2; // texture's red end faces the camera
  const iris = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 14), new THREE.MeshBasicMaterial({ color: 0x6a5a20 }));
  iris.position.z = 0.7; iris.scale.z = 0.42;
  const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  pupil.position.z = 0.86; pupil.scale.set(0.32, 1.25, 0.3);
  G_EYE.add(ball, iris, pupil);
  const c4 = W.secCams[3].cam;
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(c4.quaternion);
  G_EYE.position.copy(c4.position).addScaledVector(fwd, 1.6);
  G_EYE.lookAt(c4.position);
  setLayer(G_EYE, 1); G_EYE.visible = false; scene.add(G_EYE);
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
};
const P = { pos: V(-4.5, 0, -1), yaw: -Math.PI / 2, pitch: 0, inside: true, bob: 0, stepAcc: 0, speed: 0 };

function hasTask(id) { return DAYS[G.day].tasks.includes(id); }
function hasOpen(id) { return hasTask(id) && !G.done.has(id); }
function allDone() { return DAYS[G.day].tasks.every((t) => G.done.has(t)); }

// --------------------------------------------------------------- input ----
const input = { mx: 0, mz: 0, useHeld: false, usePressed: false, run: false };
const keys = {};
let pointerLocked = false;

function useDown() { if (!input.useHeld) input.usePressed = true; input.useHeld = true; }
function useUp() { input.useHeld = false; }

addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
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
  if (!isTouch && G.mode === 'play' && !pointerLocked) renderer.domElement.requestPointerLock?.();
});
document.addEventListener('pointerlockchange', () => { pointerLocked = document.pointerLockElement === renderer.domElement; });
addEventListener('mousemove', (e) => {
  if (!pointerLocked || G.mode !== 'play') return;
  P.yaw -= e.movementX * 0.0022;
  P.pitch = clamp(P.pitch - e.movementY * 0.0022, -1.45, 1.45);
});
addEventListener('mousedown', (e) => { if (pointerLocked && e.button === 0 && G.mode === 'play') useDown(); });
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
$('btn-light').addEventListener('click', () => toggleLight());
$('tasks-hdr').addEventListener('click', () => { $('tasks').classList.toggle('collapsed'); renderTasks(); });
$('cam-prev').addEventListener('click', () => switchCam(-1));
$('cam-next').addEventListener('click', () => switchCam(1));
$('cam-exit').addEventListener('click', () => exitCams());
$('ov-close').addEventListener('click', () => closeOverlay());
$('ov-card').addEventListener('click', (e) => { if (e.target.id !== 'ov-close') finishTyping(); });

function toggleLight(force) {
  G.flashlight = force ?? !G.flashlight;
  $('btn-light').classList.toggle('on', G.flashlight);
  audio.beep(G.flashlight ? 2200 : 1600, 0.03, 0.05);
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
  $('osd-loc').textContent = P.inside ? 'HAB MODULE' : 'SURFACE — EVA';
  const left = RELIEF_DAYS + 1 - G.day;
  $('osd-relief').textContent = G.day < RELIEF_DAYS ? `RELIEF: T-${left} DAYS` : 'RELIEF: TODAY';
  const suit = $('suit');
  const showSuit = !P.inside && G.day >= 6;
  suit.classList.toggle('hidden', !showSuit);
  if (showSuit) suit.innerHTML = `SUIT <span class="bar">${'▮'.repeat(clamp(G.integrity, 0, 3))}${'▯'.repeat(3 - clamp(G.integrity, 0, 3))}</span>`;
  $('osd-tl').textContent = G.mode === 'dead' ? '◀◀ REWIND' : 'PLAY ▶';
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
function drawMicro(day) {
  const c = document.createElement('canvas'); c.width = c.height = 300;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 300, 300);
  ctx.save(); ctx.beginPath(); ctx.arc(150, 150, 140, 0, 7); ctx.clip();
  const bg = { 1: '#bdb5a0', 2: '#9ec4cf', 3: '#d49a66', 4: '#cf8f8a' }[day] || '#999';
  ctx.fillStyle = bg; ctx.fillRect(0, 0, 300, 300);
  const R = Math.random;
  if (day === 1) {
    for (let i = 0; i < 90; i++) {
      ctx.fillStyle = `rgba(${60 + R() * 60},${60 + R() * 55},${55 + R() * 50},.8)`;
      ctx.beginPath(); const x = R() * 300, y = R() * 300, r = 4 + R() * 16;
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; ctx.lineTo(x + Math.cos(a) * r * (0.6 + R() * 0.6), y + Math.sin(a) * r * (0.6 + R() * 0.6)); }
      ctx.fill();
    }
    for (let i = 0; i < 18; i++) {
      const x = R() * 300, y = R() * 300, r = 3 + R() * 7;
      ctx.fillStyle = 'rgba(40,60,50,.7)'; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.7)'; ctx.beginPath(); ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.3, 0, 7); ctx.fill();
    }
  } else if (day === 2 || day === 3) {
    const s = 16;
    for (let row = -1; row < 22; row++) for (let col = -1; col < 14; col++) {
      let x = col * s * 1.5 + 10, y = row * s * 0.866 * 2 + (col % 2) * s * 0.866;
      if (day === 3) { x += Math.sin(y * 0.05) * 10; y += Math.cos(x * 0.04) * 8; }
      ctx.beginPath();
      for (let k = 0; k < 6; k++) { const a = k / 6 * 6.28; ctx.lineTo(x + Math.cos(a) * s * 0.92, y + Math.sin(a) * s * 0.92); }
      ctx.closePath();
      ctx.strokeStyle = day === 2 ? 'rgba(20,60,90,.9)' : 'rgba(120,20,10,.9)'; ctx.lineWidth = 2; ctx.stroke();
      if (day === 3 && R() < 0.25) { ctx.fillStyle = 'rgba(160,40,20,.55)'; ctx.fill(); }
      if (day === 2 && R() < 0.1) { ctx.fillStyle = 'rgba(200,255,255,.5)'; ctx.fill(); }
    }
  } else {
    for (let i = 0; i < 260; i++) {
      const a = i * 0.35, r = 10 + i * 0.55;
      const x = 150 + Math.cos(a) * r, y = 150 + Math.sin(a) * r, cr = 5 + (i % 5);
      ctx.fillStyle = 'rgba(230,170,160,.7)'; ctx.strokeStyle = 'rgba(110,30,30,.8)'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(x, y, cr, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(70,10,20,.9)'; ctx.beginPath(); ctx.arc(x + 1, y, cr * 0.35, 0, 7); ctx.fill();
    }
    ctx.fillStyle = '#efe6d0'; ctx.beginPath(); ctx.ellipse(150, 150, 58, 32, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#7a1a10'; ctx.beginPath(); ctx.arc(150, 150, 26, 0, 7); ctx.fill();
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.ellipse(150, 150, 6, 22, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = 'rgba(120,20,20,.9)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(150, 150, 58, 32, 0, 0, 7); ctx.stroke();
  }
  ctx.restore();
  const vg = ctx.createRadialGradient(150, 150, 90, 150, 150, 145);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.85)');
  ctx.fillStyle = vg; ctx.beginPath(); ctx.arc(150, 150, 141, 0, 7); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.font = '18px VT323, monospace';
  ctx.fillText('x400', 248, 290);
  return c;
}

// ------------------------------------------------------ interactables ----
const INTS = [
  { id: 'airlock_in', inside: true, pos: V(-6.5, 1.2, 0), label: () => 'EXIT TO SURFACE', use: () => airlock(false) },
  { id: 'airlock_out', inside: false, pos: V(-9.8, 1.2, 0), r: 2.6,
    label: () => hasOpen('inspect_airlock') ? 'INSPECT SCRATCHES' : 'ENTER HAB',
    use: () => {
      if (hasOpen('inspect_airlock')) {
        completeTask('inspect_airlock'); say(DAYS[3].airlock.replace('\n', ' '), 6); audio.cue('scrape'); G.glitch = 0.5;
      } else airlock(true);
    } },
  { id: 'comms', inside: true, pos: V(1.7, 1.2, 3.25), label: () => hasOpen('comms') ? 'READ TRANSMISSION' : 'REPLAY TRANSMISSION', use: openComms },
  { id: 'cams', inside: true, pos: V(4.3, 1.2, 3.25), label: () => 'SECURITY CAMERAS', use: enterCams },
  { id: 'crops', inside: true, pos: V(-0.5, 1.2, -3.0), r: 2.5,
    label: () => hasOpen('crops') ? 'TEND CROPS' : 'INSPECT CROPS',
    hold: () => hasOpen('crops') ? 1.6 : 0, use: tendCrops },
  { id: 'micro', inside: true, pos: V(-2.6, 1.2, 3.2),
    label: () => hasOpen('analyze') ? (G.carrying ? 'ANALYZE SAMPLE' : 'MICROSCOPE (NO SAMPLE)') : hasOpen('inspect_container') ? 'CHECK SAMPLE CONTAINER' : null,
    use: useMicroscope },
  { id: 'bunk', inside: true, pos: V(-5.4, 0.8, -3.0), r: 2.4,
    label: () => G.day >= 7 ? null : (allDone() ? 'SLEEP' : 'SLEEP (TASKS LEFT)'), use: trySleep },
  { id: 'o2', inside: true, pos: V(5.1, 1.3, -3.0), label: () => hasOpen('repair_o2') ? 'REPAIR O2 SCRUBBER' : null, hold: () => 3,
    use: () => { completeTask('repair_o2'); say(DAYS[3].o2.replace('\n', ' '), 6); } },
  { id: 'hull', inside: true, pos: V(2.8, 1.6, -3.3), label: () => hasOpen('patch_hull') ? 'PATCH HULL BREACH' : null, hold: () => 3.5,
    use: () => { completeTask('patch_hull'); say(DAYS[5].hull.replace('\n', ' '), 6); } },
  { id: 'sample', inside: false, pos: V(0, 0, 0), r: 2.8, label: () => hasOpen('sample') && !G.carrying ? 'COLLECT SAMPLE' : null, hold: () => 2.2,
    use: collectSample },
  { id: 'surveyA', inside: false, pos: V(W.survey.A.x, W.survey.A.y + 1.3, W.survey.A.z), r: 2.6,
    label: () => hasOpen('photo') && DAYS[G.day].survey === 'A' ? 'TAKE SURVEY PHOTO' : null, use: () => takePhoto('A') },
  { id: 'surveyB', inside: false, pos: V(W.survey.B.x, W.survey.B.y + 1.3, W.survey.B.z), r: 2.6,
    label: () => hasOpen('photo') && DAYS[G.day].survey === 'B' ? 'TAKE SURVEY PHOTO' : null, use: () => takePhoto('B') },
  { id: 'solar', inside: false, pos: V(W.SOLAR.x + 1.2, 1.2, W.SOLAR.z), r: 3.0, label: () => hasOpen('repair_solar') ? 'REPAIR PANEL B' : null, hold: () => 3,
    use: () => { completeTask('repair_solar'); say(DAYS[2].solar.replace('\n', ' '), 6); applyDayState(); } },
  { id: 'dish', inside: false, pos: V(W.DISH.x, 1.3, W.DISH.z), r: 2.8, label: () => hasOpen('repair_dish') ? 'REALIGN COMMS DISH' : null, hold: () => 3,
    use: () => { completeTask('repair_dish'); say(DAYS[4].dish.replace('\n', ' '), 6); applyDayState(); setTimeout(runnerEvent, 7000); } },
  { id: 'gen', inside: false, pos: V(W.GEN.x, 1.2, W.GEN.z + 1.3), r: 3.0, label: () => hasOpen('repair_gen') ? 'RESTORE POWER' : null, hold: () => 4.5,
    use: () => { completeTask('repair_gen'); say(DAYS[6].gen.replace('\n', ' '), 6); applyDayState(); audio.thud(80, 0.5); } },
  { id: 'beacon', inside: false, pos: V(W.BEACON.x, 1.2, W.BEACON.z), r: 3.0, label: () => hasOpen('beacon') ? 'LIGHT LANDING BEACON' : null, hold: () => 3,
    use: () => { completeTask('beacon'); startCinematic(); } },
];
const intById = Object.fromEntries(INTS.map((i) => [i.id, i]));

const _fwd = V(0, 0, 0), _to = V(0, 0, 0);
function findTarget() {
  camera.getWorldDirection(_fwd);
  let best = null, bestScore = 1e9;
  for (const it of INTS) {
    if (it.inside !== P.inside) continue;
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
    G.carrying = false;
    audio.beep(600, 0.15, 0.05, 'sine');
    openOverlay({
      title: `MICROSCOPE — SAMPLE ${DAYS[G.day].site}-${G.day}`, media: drawMicro(G.day), text: DAYS[G.day].micro,
      onClose: () => {
        completeTask('analyze');
        if (G.day >= 3) { G.glitch = 0.35; audio.whisper(); }
        if (G.day === 3 && !G.oneShot.blackoutBeat) {
          G.oneShot.blackoutBeat = true;
          if (G.beat) endBeat();
          startBeat({ cue: 'roof', dur: 22, where: 'in', silence: 2.4, onPeak: () => startScare('blackout') });
        }
      },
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
  if (G.day >= 3) { G.glitch = 0.4; audio.whisper(); }
}

function takePhoto(id) {
  const sv = W.survey[id];
  const cam = sv.cam;
  cam.aspect = 4 / 3; cam.updateProjectionMatrix();
  if (id === 'B') {
    if (G.day >= 5) {
      const tgt = colossus.root.position.clone(); tgt.y += 520;
      cam.lookAt(tgt);
    } else cam.lookAt(sv.look);
  }
  const ghosts = { 2: [G_CRATER], 4: G_LINE, 5: G_FIELD }[G.day] || [];
  ghosts.forEach((g) => (g.visible = true));
  avatar.visible = false;
  audio.noiseBurst({ freq: 3000, q: 1, dur: 0.05, vol: 0.12 });
  setTimeout(() => audio.beep(2400, 0.04, 0.04), 60);
  G.flashA = 0.7;
  scene.updateMatrixWorld();
  W.setIR(1.1); // long exposure: the dark gives up what it is hiding
  const canvas = photo.capture(scene, cam, { stamp: `${dateStr(G.day)}  D${G.day}  LONG EXP`, grain: 22 + G.day * 4, night: true });
  W.setIR(0);
  ghosts.forEach((g) => (g.visible = false));
  const pol = document.createElement('div'); pol.className = 'polaroid';
  pol.appendChild(canvas);
  const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = `SURVEY ${id} — DAY ${G.day}`; pol.appendChild(cap);
  openOverlay({
    title: `SURVEY PHOTO — POINT ${id}`, media: pol, text: DAYS[G.day].photo,
    onClose: () => { completeTask('photo'); if (G.day >= 2) { audio.cue(['tapestop', 'cry', 'scrape', 'tapestop', 'swell', 'cry'][G.day - 2]); G.glitch = 0.5; } },
  });
}

function airlock(toInside) {
  G.mode = 'transition';
  useUp();
  audio.airlock();
  fadeBlack(true, 300);
  setTimeout(() => {
    if (toInside) { P.pos.set(-5.6, 0, 0); P.yaw = -Math.PI / 2; P.inside = true; }
    else {
      P.pos.set(-10.9, 0, 0); P.yaw = Math.PI / 2; P.inside = false;
      if (!G.flashlight) toggleLight(true); // it is night out there
      if (G.day >= 6) onExitHunt();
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
  // colossus & sky
  colossus.root.visible = d >= 5;
  const glow = { 5: [0.18, 0.24, 0.22, 0.8], 6: [0.22, 0.34, 0.28, 1.3], 7: [0.6, 0.1, 0.12, 1.6] }[d];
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
  G.dayT = 0; G.clock = 7 * 3600 + 5 * 60; G.oneShot = {};
  G.nextEvt = 30 + Math.random() * 20; G.nextBoom = 12;
  G.integrity = 3; G.camSeen = new Set(); G.camDead = new Set(); G.camSwitches = 0; G.outT = 0;
  if (G.scare) endScare();
  if (G.beat) endBeat();
  G.beatCool = 35 + Math.random() * 30; G.camStalkN = 0; G.stalkCam = undefined; G.camTension = 0; G.behindNow = false;
  lunger.visible = false;
  subQ.length = 0; curSub = null; $('subtitle').innerHTML = '';
  P.pos.set(-4.4, 0, -1.6); P.yaw = -Math.PI / 2 - 0.3; P.pitch = 0; P.inside = true;
  toggleLight(d === 6);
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
  if (d === 5) { say('HULL BREACH ALARM. Find it. Patch it.', 5); G.glitch = 0.6; }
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
  G.mode = 'screen';
  setHudVisible(false);
  if (pointerLocked) document.exitPointerLock?.();
  const lines = DAYS[G.day].night;
  const d = G.day;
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

function die() {
  G.mode = 'dead';
  useUp();
  audio.staticBurst(2.5, 0.25);
  showScreen('clear', `<div class="osd big">◀◀ REWIND</div><div class="osd mid warn">SIGNAL LOST</div>`);
  setTimeout(() => {
    hideScreen();
    G.integrity = 3;
    P.pos.set(-5.6, 0, 0); P.yaw = -Math.PI / 2; P.pitch = 0; P.inside = true;
    setupCreatures();
    G.mode = 'play';
    say('...I\'m back inside. I don\'t remember getting here.', 4.5, true);
  }, 3200);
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
      if (P.inside || G.mode !== 'play') {
        // loiter around the hab, staring at it
        const hx = c.home.x - c.pos.x, hz = c.home.z - c.pos.z, hd = Math.hypot(hx, hz);
        if (hd > 0.5) { c.pos.x += hx / hd * 2 * dt; c.pos.z += hz / hd * 2 * dt; moving = true; }
        c.yaw = Math.atan2(-c.pos.x, -c.pos.z);
      } else {
        const seen = isSeen(c.pos, 70);
        c.yaw = Math.atan2(dx, dz);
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
    animateCrawler(c.obj, c.t, moving && !rage, spd / 3, { look: c.mode !== 'run' && !moving ? camera.position : null, rage });
    if (!P.inside && c.obj.visible) nearest = Math.min(nearest, dist);
    // you hear them before you see them: skittering, chattering, rattling breath
    if (c.obj.visible && !P.inside && dist < 26 && G.mode === 'play') {
      c.snd = (c.snd ?? Math.random()) - dt;
      if (c.snd <= 0) {
        const pan = panOf(c.pos), v = clamp(1 - dist / 26, 0, 1);
        if (moving) { audio.skitter(0.25 * v, pan); c.snd = 0.28 + Math.random() * 0.25; if (Math.random() < 0.12) audio.chatter(0.25 * v, pan); }
        else { if (Math.random() < 0.5) audio.chatter(0.22 * v, pan); else audio.growl(0.22 * v, pan); c.snd = 2 + Math.random() * 4; }
      }
    }
  }
  // proximity interference — the tape degrades when they are close
  if (nearest < 14) G.glitch = Math.max(G.glitch, (14 - nearest) / 14 * 0.1);
  G.fear = clamp((22 - nearest) / 16, 0, 1);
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
  } else if (S.kind === 'camlunge') {
    if (G.mode !== 'cams' || G.camIdx !== S.cam) { endScare(); return; }
    const sc = W.secCams[S.cam].cam;
    sc.getWorldPosition(_sv); sc.getWorldDirection(_fwd);
    if (S.stage === 0) {
      // it is standing much closer now. It doesn't move. Everything goes quiet.
      S.stage = 0.5;
      const sp = camSpot(sc, 7); sc.getWorldPosition(_sv); sc.getWorldDirection(_fwd);
      S.from = V(sp.x, 0, sp.z);
      lunger.position.set(S.from.x, terrainHeight(S.from.x, S.from.z), S.from.z);
      lunger.rotation.y = Math.atan2(_sv.x - S.from.x, _sv.z - S.from.z);
      lunger.visible = true; lunger.userData.planted = false; G.stalkCam = undefined;
      audio.silence(true); G.camTension = 0;
    }
    if (S.stage === 0.5) {
      animateCrawler(lunger, t, false, 1, { look: _sv });
      if (S.t > 1.6) { S.stage = 1; S.t1 = S.t; audio.silence(false); audio.skitter(0.4, 0); }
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
        setTimeout(() => say('It broke the camera. It KNEW I was watching.', 4.5, true), 900);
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
  if (G.beat || G.scare) return false;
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
  viewCam();
}
function switchCam(dir) {
  G.camIdx = (G.camIdx + dir + 4) % 4;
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
  G.camSeen.add(i);
  if (G.camSeen.size >= 4 && hasOpen('cams')) setTimeout(() => G.mode === 'cams' && completeTask('cams'), 600);
}
function exitCams() {
  ALL_GHOSTS.forEach((g) => (g.visible = false));
  $('camhud').classList.add('hidden');
  $('crosshair').classList.remove('hidden');
  setHudVisible(true);
  G.mode = 'play';
  if (G.camSeen.size < 4 && hasOpen('cams')) say(`Checked ${G.camSeen.size}/4 cameras.`, 3);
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

const cine = { look: V(), fov: 72, wreck: null, radioIdx: 0, stage: 0 };
const SHIP_FROM = V(-260, 330, -300), SHIP_TO = V(-62, 70, -12);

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
  cine.radioIdx = 0; cine.stage = 0;
  say('Beacon lit.', 2, true);
}

const _a = V(), _b = V(), _c = V(), _d = V();
function updateCinematic(dt, t) {
  const ct = (G.cineT += dt);
  const eye = camera.position;
  // radio lines
  while (cine.radioIdx < CINE_RADIO.length && ct >= CINE_RADIO[cine.radioIdx].t) {
    const r = CINE_RADIO[cine.radioIdx++];
    say(r.text, 3.2, true); audio.chirp(); audio.staticBurst(0.3, 0.08);
  }
  W.beaconLight.intensity = 400 * (0.6 + 0.4 * Math.sin(t * 8));
  // ship approach
  const exploded = ct >= 13.2;
  if (!exploded) {
    const k = ease(clamp(ct / 13.2, 0, 1));
    ship.group.position.lerpVectors(SHIP_FROM, SHIP_TO, k);
    ship.group.position.y += Math.sin(ct * 0.8) * 2;
    ship.light.intensity = 3000 * clamp(ct / 3, 0, 1);
    ship.glow.scale.setScalar(lerp(70, 26, ease(clamp(ct / 10, 0, 1))) + Math.sin(t * 30) * 3);
    ship.nav.forEach((n, i) => (n.visible = Math.sin(t * 5 + i * 3) > 0));
    if (ct > 9.5) {
      ship.group.rotation.z = -0.2 + (ct - 9.5) * 0.25;
      ship.group.position.x -= (ct - 9.5) * 6;
    }
  } else if (cine.stage === 0) {
    cine.stage = 1;
    const p = ship.group.position.clone();
    ship.group.position.set(0, -6000, 0); ship.light.intensity = 0;
    spawnExplosion(p, 1.6);
    audio.explosion(1); audio.staticBurst(2.5, 0.2);
    G.flashA = 1; G.shake = 1.6; G.glitch = 1.6;
    say('[SIGNAL LOST]', 3, true);
    // a burning chunk of hull falls away to the north-west
    const w = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 3, 5, 8), hullBitMat);
    w.position.copy(p); scene.add(w);
    const wf = { obj: w, type: 'wreck', vel: V(-32, 10, -38), life: 0, max: 99 };
    fx.push(wf); cine.wreck = wf;
  }
  // colossus arm
  const cBody = _a.copy(colossus.body.position).applyMatrix4(colossus.root.matrixWorld);
  const start = _b.copy(cBody).add(V(-200, -80, 30));
  const tip = exploded ? _c.copy(SHIP_TO).add(V(-50, 40, -20)) : _c.copy(ship.group.position).add(V(18, 6, 0));
  const mid1 = start.clone().add(V(0, 520, -60));
  const mid2 = tip.clone().lerp(start, 0.35); mid2.y += 420;
  let armP = 0;
  if (ct > 8.6) armP = ease(clamp((ct - 8.6) / 4.6, 0, 1));
  if (ct > 16) armP = 1 - ease(clamp((ct - 16) / 5, 0, 1));
  colossus.setArm(start, mid1, mid2, tip, armP, t);
  if (ct > 8.6 && ct < 9) { audio.groan(0.5, 6); audio.rumble(6, 0.3); }
  // camera target
  let target;
  if (ct < 9.5) target = ship.group.position;
  else if (ct < 13.2) target = _d.copy(ship.group.position).lerp(mid2, 0.35);
  else if (ct < 18) target = cine.wreck && !cine.wreck.crashed ? cine.wreck.obj.position : _d.copy(SHIP_TO);
  else target = _d.copy(cBody).add(V(-240, -60, 0));
  const lk = ct < 18 ? 2.2 : 0.45;
  cine.look.lerp(target, 1 - Math.exp(-lk * dt));
  // eyes open
  if (ct > 19) colossus.setEyes(clamp((ct - 19) / 5, 0, 1), t);
  if (ct > 19 && cine.stage === 1) { cine.stage = 2; audio.groan(0.9, 9); audio.rumble(10, 0.4); G.shake = 0.5; }
  // crawlers emerge around the player
  if (ct > 22 && cine.stage === 2) {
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
  // zoom
  const fovT = ct < 9.5 ? 62 : ct < 13.2 ? 82 : ct < 19 ? 72 : lerp(72, 24, ease(clamp((ct - 19) / 9, 0, 1)));
  cine.fov = lerp(cine.fov, fovT, 1 - Math.exp(-1.5 * dt));
  camera.fov = cine.fov; camera.updateProjectionMatrix();
  camera.lookAt(cine.look);
  if (ct > 23) G.glitch = Math.max(G.glitch, (ct - 23) / 5);
  if (ct > 27.5) vhs.uniforms.uNoise.value = clamp((ct - 27.5) / 1.2, 0, 1);
  if (ct > 22 && ct < 28) G.shake = Math.max(G.shake, 0.15 + (ct - 22) * 0.06);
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
  const run = keys.ShiftLeft || keys.ShiftRight;
  const base = P.inside ? 3.2 : 4.3;
  const speed = base * (run ? 1.6 : 1) * mag;
  const sy = Math.sin(P.yaw), cy = Math.cos(P.yaw);
  const vx = (-sy * mz + cy * mx) * speed, vz = (-cy * mz - sy * mx) * speed;
  P.pos.x += vx * dt; P.pos.z += vz * dt;
  resolveCircle(P.pos, 0.35);
  if (!P.inside) {
    const r = Math.hypot(P.pos.x, P.pos.z);
    if (r > 330) { P.pos.x *= 330 / r; P.pos.z *= 330 / r; }
  }
  P.speed = speed;
  const ground = P.inside ? 0.1 : terrainHeight(P.pos.x, P.pos.z);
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
  camera.position.set(P.pos.x, ground + 1.62 + bobY, P.pos.z);
  camera.rotation.set(P.pitch, P.yaw, sway);
}

function updateInteraction(dt) {
  const tg = findTarget();
  promptTarget = tg;
  const pe = $('prompt');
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
    if (input.useHeld) {
      p += dt / hold;
      if (Math.floor(time * 5) !== Math.floor((time - dt) * 5)) audio.repairTick();
      G.shake = Math.max(G.shake, 0.02);
    }
    G.hold[tg.it.id] = p;
    hb.firstElementChild.style.width = `${clamp(p, 0, 1) * 100}%`;
    if (p >= 1) { G.hold[tg.it.id] = 0; useUp(); tg.it.use(); }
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
  const dim = 1 - (G.dim || 0);
  W.habLights.forEach((l) => (l.intensity = 4.6 * f * power * base * dim));
  W.ceilMat.color.setScalar(0.08 + 0.92 * f * power * base * dim);
  if (!P.inside && G.tension > 0.5 && Math.random() < dt * G.tension * 1.5) G.flicker = Math.max(G.flicker, 0.15);
  W.growLight.intensity = (d >= 6 ? 0.6 : 1.8) * f * power;
  W.consoleLight.intensity = power ? 1.0 * f : (G.blackout ? 0 : 0.15);
  const alarm = (d === 5 && !G.done.has('patch_hull')) || G.powerOut;
  const pulse = (Math.sin(t * 4) * 0.5 + 0.5);
  W.alarmLight.intensity = alarm ? 5 * pulse : 0;
  W.alarmLamp.material.color.setRGB(alarm ? pulse : 0.2, 0, 0);
  audio.setAlarm(d === 5 && !G.done.has('patch_hull') && P.inside && G.mode === 'play');
  W.commLamp.visible = hasOpen('comms') ? Math.sin(t * 6) > 0 : true;
  W.commLamp.material.color.setHex(hasOpen('comms') ? 0xffaa00 : 0x224411);
  flash.intensity = G.flashlight && !G.blackout ? (P.inside ? 14 : 75) * (G.flicker > 0 && !P.inside ? f : 1) : 0;
  // floodlights run off the generator
  const fp = G.powerOut ? 0 : (d === 7 ? 0.75 : 1);
  W.floods.forEach((fl, i) => {
    let k = fp;
    if (k && d >= 5 && Math.sin(t * 17 + i * 7) * Math.sin(t * 3.3 + i) > 0.9) k *= 0.08;
    if (k && G.flicker > 0) k *= f;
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
    const base = { 5: 2000, 6: 1300, 7: 800 }[d] || 2000;
    const dist = Math.max(base - G.dayT * (d === 7 ? 0.8 : 1.4), 600);
    const x = COL_DIR.x * dist, z = COL_DIR.z * dist;
    colossus.root.position.set(x, terrainHeight(x, z) - 10, z);
    colossus.root.rotation.y = Math.atan2(-COL_DIR.z, COL_DIR.x) * 0 + Math.sin(t * 0.05) * 0.05;
    colossus.update(t);
    if (G.mode !== 'cine') colossus.setEyes(d === 7 ? 0.16 : d === 6 ? 0.08 : 0, t);
    // footfalls every 40 seconds
    G.nextBoom -= dt;
    if (G.nextBoom <= 0 && G.mode === 'play') {
      G.nextBoom = 40;
      audio.boom(0.35 + (d - 5) * 0.25);
      G.shake = 0.25 + (d - 5) * 0.25;
    }
    // first sighting
    if (!G.oneShot.sighted && d === 5 && G.mode === 'play') {
      _a.copy(colossus.root.position); _a.y += 700;
      if (isSeen(_a, 1e5, 0)) {
        G.oneShot.sighted = true;
        audio.cue('braam'); audio.groan(0.5, 8); G.glitch = 0.9; G.shake = 0.3;
        say('...oh my god.', 4, true);
      }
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
  vhs.uniforms.uRewind.value = G.mode === 'dead' ? 1 : 0;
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
  audio.setAmbience({
    fear: G.mode === 'play' || G.mode === 'cams' ? G.fear : 0,
    inside: P.inside && G.mode !== 'title',
    hum: P.inside && !G.powerOut && !G.blackout && G.mode !== 'title' && G.mode !== 'end',
    intensity: G.mode === 'title' ? 0.1 : clamp((G.day - 1) / 6 + (G.mode === 'cine' ? 0.4 : 0), 0, 1.2),
    breathing: !P.inside && (G.mode === 'play' || G.mode === 'cine'),
  });

  avatar.visible = G.mode !== 'title' && G.mode !== 'cine';
  avatar.position.set(P.pos.x, P.inside ? 0.1 : terrainHeight(P.pos.x, P.pos.z), P.pos.z);
  avatar.rotation.y = P.yaw;
  const cam = G.mode === 'cams' ? W.secCams[G.camIdx].cam : camera;
  // security feeds are infrared: boost the scene and render them as night vision
  const ir = G.mode === 'cams';
  W.setIR(ir ? (G.camIdx === 2 ? 0.2 : 1) : 0);
  vhs.uniforms.uIR.value = ir ? 1 : 0;
  vhs.render(scene, cam);
}

// debug hooks for automated testing
window.__selene = { startBeat, spawnGlimpse, exitCams, audio, startScare, lunger, scareFig, switchCam, crawlers, G_BEHIND, ALL_GHOSTS, renderer, G, P, beginDay, startCinematic, completeTask, enterCams, takePhoto, W, camera, showDayCard };

applyDayState();
showTitle();
frame();
