// Hands-on instruments: the survey camera on its tripod and the microscope.
// Both replace a popup with something you operate: aim, zoom, focus, expose,
// then go looking through what you captured. That's where the scares hide.
import * as THREE from 'three';
import { PhotoCapture } from './vhs.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

export function createDevices(X) {
  const { G, audio, renderer, scene, W, vhs, $, isTouch } = X;
  const cap = new PhotoCapture(renderer, 960, 720);
  const vfCam = new THREE.PerspectiveCamera(55, 4 / 3, 0.1, 9000);
  const D = { vfCam, vf: null, rv: null, mc: null };
  const show = (id, on) => $(id).classList.toggle('hidden', !on);
  const _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _e = new THREE.Euler(0, 0, 0, 'YXZ');
  // touch-only controls
  if (!isTouch) { document.querySelectorAll('#vf .dev-btns, #vf .dev-left').forEach((e) => (e.style.display = 'none')); }
  else { $('vf-hint').textContent = 'drag: aim · + −: zoom · SHUTTER'; $('mc-hint').textContent = 'drag: move the slide · FOCUS bar · 40× 100× 400×'; }

  // ============================================================ viewfinder ==
  // what the survey wants in frame
  function guideWorld(id, out) {
    if (id === 'B' && G.day >= 5) return X.colossus.lift > 0.5 ? X.colossus.headWorld(out) : out.copy(X.colossus.root.position).add(_v.set(0, 700, 0));
    return out.copy(W.survey[id].look);
  }
  // what's hiding in the shot: the head of the nearest one to the middle
  function subjectWorld(id, out) {
    const d = G.day;
    if (id === 'B' && d >= 5) return guideWorld(id, out);
    const gh = X.ghostsFor(d, id);
    if (!gh.length) return guideWorld(id, out);
    const g = gh[Math.floor(gh.length / 2)];
    g.updateMatrixWorld(true);
    return g.userData.head.getWorldPosition(out);
  }
  function startViewfinder(id) {
    const sv = W.survey[id];
    G.mode = 'photo'; X.useUp();
    const V = D.vf = { id, sv, yaw: 0, pitch: 0, zoom: 1, blur: 1, hunt: 0.6, locked: false, state: 'live', t: 0, moved: 0, expLen: id === 'A' && G.day === 1 ? 1 : 4.2 };
    vfCam.position.copy(sv.cam.position);
    vfCam.lookAt(guideWorld(id, _v));
    V.base = vfCam.quaternion.clone();
    X.setHudVisible(false); show('vf', true); show('vf-black', false); show('vf-subj', false);
    $('vf-shots').textContent = `[ ${24 - (G.day - 1) * 2} ]`;
    audio.clunk(0.2); audio.beep(1800, 0.03, 0.03);
    if (!isTouch && !X.pointerLocked()) X.lockPointer();
  }
  function aim(dx, dy) {
    const V = D.vf; if (!V || (V.state !== 'live' && V.state !== 'expose')) return;
    const k = 0.0016 / V.zoom;
    V.yaw = clamp(V.yaw - dx * k, -0.6, 0.6); V.pitch = clamp(V.pitch - dy * k, -0.28, 0.32);
    const m = Math.hypot(dx, dy) * k;
    if (V.state === 'expose') V.moved += m;
    else if (m > 0.0015) { V.hunt = Math.max(V.hunt, 0.25); V.locked = false; }
  }
  function zoom(dir) {
    const V = D.vf; if (!V || V.state !== 'live') return;
    const z = clamp(V.zoom * (dir > 0 ? 1.25 : 0.8), 1, 5);
    if (z !== V.zoom) { V.zoom = z; V.hunt = 0.45; V.locked = false; audio.tap(0.05, 0); }
  }
  function shutter() {
    const V = D.vf; if (!V || V.state !== 'live') return;
    V.state = 'expose'; V.t = 0; V.moved = 0; V.events = {};
    // mirror slap, then nothing: the viewfinder is blind while the shutter is open
    audio.noiseBurst({ freq: 2400, q: 1.2, dur: 0.04, vol: 0.14, color: 'white' }); audio.thud(320, 0.08);
    show('vf-black', true);
  }
  function exposeEvents(V) {
    const d = G.day, t = V.t, E = V.events;
    const once = (k, at, fn) => { if (t >= at && !E[k]) { E[k] = true; fn(); } };
    if (V.expLen < 2) return;
    if (d === 2) { once('a', 1.4, () => audio.step(true)); once('b', 2.3, () => audio.step(true)); once('c', 3.1, () => audio.step(true)); }
    if (d === 4) {
      [1.0, 1.7, 2.3, 2.8, 3.2].forEach((at, i) => once('s' + i, at, () => audio.clawStep(0.08 + i * 0.05, X.heard(-0.4))));
      once('b', 3.6, () => audio.sniff(0.35, X.heard(-0.7)));
    }
    if (d >= 5) { once('a', 0.8, () => audio.boom(0.5)); once('b', 2.4, () => audio.growl(0.3, 0.6)); once('c', 3.7, () => audio.sniff(0.4, 0.9)); }
  }
  function capture(V) {
    const sv = V.sv, cam = sv.cam;
    cam.position.copy(vfCam.position); cam.quaternion.copy(vfCam.quaternion);
    cam.fov = vfCam.fov; cam.aspect = 4 / 3; cam.updateProjectionMatrix();
    const ghosts = X.ghostsFor(G.day, V.id);
    ghosts.forEach((g) => (g.visible = true));
    X.avatar.visible = false;
    scene.updateMatrixWorld();
    W.setIR(1.1); // the long exposure gives up what the dark is hiding
    const stamp = { stamp: `${X.dateStr(G.day)}  D${G.day}  ${V.expLen > 2 ? 'LONG EXP 30s' : '1/60'}`, grain: 22 + G.day * 4, night: true };
    const A = cap.capture(scene, cam, stamp);
    // where it is in the frame, for when you zoom in on it
    subjectWorld(V.id, _v); _v.project(cam);
    const subj = { u: _v.x * 0.5 + 0.5, v: 0.5 - _v.y * 0.5, ok: _v.z < 1 && Math.abs(_v.x) < 0.95 && Math.abs(_v.y) < 0.95 };
    guideWorld(V.id, _v); _v.project(cam);
    const guide = { u: _v.x * 0.5 + 0.5, v: 0.5 - _v.y * 0.5, ok: _v.z < 1 };
    // the second exposure, the one you will find when you look closer
    let B = null;
    if (ghosts.length || (V.id === 'B' && G.day >= 5)) {
      const saved = ghosts.map((g) => ({ p: g.position.clone(), r: g.rotation.y }));
      // a step closer, turned square to the lens, head cocked, mouth open, reaching
      ghosts.forEach((g) => {
        g.position.lerp(_v.set(cam.position.x, g.position.y, cam.position.z), 0.1);
        g.rotation.y = Math.atan2(cam.position.x - g.position.x, cam.position.z - g.position.z);
        g.userData.planted = false;
        X.animateCrawler(g, X.time(), false, 1, { look: cam.position, rage: 0.7 });
      });
      const savedSmile = X.colossus.smile;
      if (V.id === 'B' && G.day >= 5) { X.colossus.setEyes(0.75, X.time()); X.colossus.smile = 1; X.colossus.update(X.time(), 0); }
      scene.updateMatrixWorld();
      B = cap.capture(scene, cam, stamp);
      ghosts.forEach((g, i) => { g.position.copy(saved[i].p); g.rotation.y = saved[i].r; });
      if (V.id === 'B' && G.day >= 5) { X.colossus.smile = savedSmile; X.colossus.update(X.time(), 0); }
    }
    W.setIR(0);
    ghosts.forEach((g) => (g.visible = false));
    // you moved: the stars smear, everything doubles
    const blurred = V.moved > 0.02;
    if (blurred) {
      for (const c of [A, B]) {
        if (!c) continue;
        const x = c.getContext('2d'), n = 8, len = Math.min(60, V.moved * 1400);
        const tmp = document.createElement('canvas'); tmp.width = c.width; tmp.height = c.height; tmp.getContext('2d').drawImage(c, 0, 0);
        x.globalAlpha = 1 / n * 1.6;
        for (let i = 1; i < n; i++) x.drawImage(tmp, i / n * len, i / n * len * 0.3);
        x.globalAlpha = 1;
      }
    }
    // a survey photo has to have the survey point in it
    const framed = guide.ok && Math.abs(guide.u - 0.5) < 0.42 && Math.abs(guide.v - 0.5) < 0.42;
    return { A, B, subj, blurred, framed };
  }
  function openReview(shot) {
    const V = D.vf;
    V.state = 'review';
    show('vf', false); show('review', true);
    if (X.pointerLocked()) X.unlockPointer();
    const cv = $('rv-canvas'); cv.width = shot.A.width; cv.height = shot.A.height;
    cv.getContext('2d').drawImage(shot.A, 0, 0);
    D.rv = { shot, zoom: 1, cx: 0.5, cy: 0.5, hold: 0, revealed: false, fail: shot.blurred ? 'blur' : !shot.framed ? 'frame' : null };
    $('rv-title').textContent = `▶ SURVEY ${V.id}  ·  DAY ${G.day}`;
    $('rv-meta').textContent = V.expLen > 2 ? '30"  f/2.8  ISO 3200' : '1/60  f/4  ISO 800';
    const capEl = $('rv-cap');
    capEl.classList.toggle('warn', !!D.rv.fail);
    capEl.textContent = D.rv.fail === 'blur' ? 'Motion blur. I moved during the exposure. Retake it.' : D.rv.fail === 'frame' ? 'The survey point isn\'t in the frame. Retake it.' : '';
    $('rv-done').textContent = D.rv.fail ? 'RETAKE' : 'DONE';
    audio.beep(2200, 0.03, 0.03); setTimeout(() => audio.beep(2600, 0.03, 0.03), 90);
    applyReview();
  }
  function applyReview() {
    const R = D.rv; if (!R) return;
    R.zoom = clamp(R.zoom, 1, 6);
    const h = 0.5 / R.zoom;
    R.cx = clamp(R.cx, h, 1 - h); R.cy = clamp(R.cy, h, 1 - h);
    const cv = $('rv-canvas'), lcd = $('rv-lcd');
    const w = lcd.clientWidth, ht = lcd.clientHeight;
    cv.style.transform = `translate(${(-(R.cx - h) * R.zoom) * w}px, ${(-(R.cy - h) * R.zoom) * ht}px) scale(${R.zoom})`;
    $('rv-zoom').textContent = `${R.zoom.toFixed(1)}×`;
  }
  function reviewZoom(f, ax = 0.5, ay = 0.5) {
    const R = D.rv; if (!R) return;
    const h = 0.5 / R.zoom;
    const px = R.cx - h + ax * 2 * h, py = R.cy - h + ay * 2 * h; // the point under the finger stays put
    R.zoom = clamp(R.zoom * f, 1, 6);
    const h2 = 0.5 / R.zoom;
    R.cx = px - (ax * 2 - 1) * h2; R.cy = py - (ay * 2 - 1) * h2;
    applyReview();
  }
  function reveal() {
    const R = D.rv, d = G.day;
    R.revealed = true;
    $('rv-canvas').getContext('2d').drawImage(R.shot.B, 0, 0);
    const lcd = $('rv-lcd'); lcd.classList.remove('tear'); void lcd.offsetWidth; lcd.classList.add('tear');
    audio.cue(d >= 5 ? 'braam' : 'tapestop'); audio.staticBurst(0.4, 0.2);
    navigator.vibrate?.(120);
    const line = { 2: 'It\'s facing the camera now. It\'s a photograph. It MOVED.', 4: 'They\'re closer. All of them. In the same photo.', 5: 'Its eyes are open. In the picture its eyes are open.' }[d] || 'It moved.';
    setTimeout(() => { $('rv-cap').classList.add('warn'); $('rv-cap').textContent = line; }, 500);
  }
  function reviewDone() {
    const R = D.rv, V = D.vf; if (!R) return;
    show('review', false);
    D.rv = null;
    if (R.fail) {
      // back to the eyepiece for another try
      V.state = 'live'; V.hunt = 0.4; V.locked = false;
      show('vf', true); show('vf-black', false);
      if (!isTouch) X.lockPointer();
      return;
    }
    exitViewfinder(true, R);
  }
  function exitViewfinder(took, R) {
    const V = D.vf;
    show('vf', false); show('review', false);
    D.vf = null; D.rv = null;
    vhs.uniforms.uBlur.value = 0;
    G.mode = 'play'; X.setHudVisible(true);
    if (took) X.onPhoto(V.id, R && R.revealed);
  }
  function updateViewfinder(dt, t) {
    const V = D.vf; if (!V) return;
    V.t += dt;
    if (V.state === 'live' || V.state === 'expose') {
      _q.setFromEuler(_e.set(V.pitch, V.yaw, 0, 'YXZ'));
      vfCam.quaternion.copy(V.base).multiply(_q);
      vfCam.fov = 55 / V.zoom; vfCam.aspect = innerWidth / innerHeight; vfCam.updateProjectionMatrix();
      vfCam.layers.disable(1);
    }
    if (V.state === 'live') {
      // contrast-detect autofocus: it racks past focus and back before it settles
      if (V.hunt > 0) {
        V.hunt -= dt;
        V.blur = 0.35 + 0.35 * Math.abs(Math.sin(V.t * 9));
        if (V.hunt <= 0) { V.locked = true; audio.beep(2900, 0.025, 0.03); setTimeout(() => audio.beep(2900, 0.025, 0.03), 80); }
      } else V.blur = Math.max(0, V.blur - dt * 3);
      $('vf-af').className = V.locked ? 'ok' : 'hunt';
      // where the survey point is
      guideWorld(V.id, _v); _v.project(vfCam);
      const inView = _v.z < 1 && Math.abs(_v.x) < 0.92 && Math.abs(_v.y) < 0.9;
      show('vf-subj', inView); show('vf-arrow', !inView);
      if (inView) { const s = $('vf-subj').style; s.left = `${(_v.x * 0.5 + 0.5) * 100}%`; s.top = `${(0.5 - _v.y * 0.5) * 100}%`; }
      else {
        const a = Math.atan2(-_v.y * (_v.z < 1 ? 1 : -1), _v.x * (_v.z < 1 ? 1 : -1));
        const s = $('vf-arrow').style; s.left = `${50 + Math.cos(a) * 38}%`; s.top = `${50 + Math.sin(a) * 34}%`; s.transform = `translate(-50%,-50%) rotate(${a}rad)`;
      }
      const ev = Math.round(clamp(-1.6 + V.pitch * 4 + Math.sin(t * 0.7) * 0.2, -2, 2) * 2) / 2;
      $('vf-meter').innerHTML = '-2··1··<b>' + (ev >= 0 ? '+' : '') + ev.toFixed(1) + '</b>··1··+2';
      $('vf-focal').textContent = `${Math.round(35 * V.zoom)}mm`;
    } else if (V.state === 'expose') {
      V.blur = 0;
      const left = Math.max(0, V.expLen - V.t);
      $('vf-count').textContent = `EXPOSING  ${left.toFixed(1)}"`;
      exposeEvents(V);
      if (V.t >= V.expLen) {
        audio.noiseBurst({ freq: 2200, q: 1.2, dur: 0.05, vol: 0.14, color: 'white' }); audio.thud(300, 0.08);
        const shot = capture(V);
        setTimeout(() => D.vf === V && openReview(shot), 350);
        V.state = 'wait';
      }
    }
    vhs.uniforms.uBlur.value = V.state === 'live' ? V.blur : 0;
  }
  function updateReview(dt) {
    const R = D.rv; if (!R || R.fail || R.revealed || !R.shot.B || !R.shot.subj.ok) return;
    const s = R.shot.subj, h = 0.5 / R.zoom;
    const near = R.zoom >= 2.4 && Math.abs(s.u - R.cx) < h * 0.7 && Math.abs(s.v - R.cy) < h * 0.7;
    R.hold = near ? R.hold + dt : Math.max(0, R.hold - dt);
    if (R.hold > 0.8) reveal();
  }

  // ============================================================ microscope ==
  // Specimens are drawn as vectors every frame so 400x stays sharp. Blur is
  // the focus error, applied with a CSS filter so it works everywhere.
  let seed = 1;
  const R = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const MAGS = [{ x: 40, fov: 1100, fz: 0.32, k: 18 }, { x: 100, fov: 440, fz: 0.56, k: 34 }, { x: 400, fov: 110, fz: 0.81, k: 70 }];
  function buildSpecimen(day) {
    seed = 1000 + day * 77;
    const S = { day, grains: [], beads: [], hexes: [], cells: [], fibres: [] };
    for (let i = 0; i < 260; i++) {
      const x = (R() - 0.5) * 3000, y = (R() - 0.5) * 3000, r = 10 + R() ** 2 * 110, n = 5 + Math.floor(R() * 5), pts = [];
      for (let k = 0; k < n; k++) { const a = k / n * Math.PI * 2 + R() * 0.5; pts.push([Math.cos(a) * r * (0.6 + R() * 0.5), Math.sin(a) * r * (0.6 + R() * 0.5)]); }
      const v = 70 + R() * 80;
      S.grains.push({ x, y, pts, col: `rgba(${v + 30},${v + 20},${v},${0.55 + R() * 0.35})`, edge: `rgba(30,25,20,${0.5 + R() * 0.3})` });
    }
    for (let i = 0; i < 50; i++) S.beads.push({ x: (R() - 0.5) * 3000, y: (R() - 0.5) * 3000, r: 6 + R() * 30 });
    S.beads.push({ x: 0, y: 0, r: day === 1 ? 34 : 0 }); // the day 1 subject: a perfect glass bead
    if (day === 2 || day === 3) {
      const s = 9;
      for (let q = -60; q <= 60; q++) for (let r = -60; r <= 60; r++) {
        const x = s * 1.5 * q, y = s * Math.sqrt(3) * (r + q / 2);
        if (x * x + y * y > 520 * 520) continue;
        S.hexes.push({ x, y, s, ph: R() * 6.28 });
      }
    }
    if (day === 4) {
      for (let i = 0; i < 520; i++) {
        const a = R() * Math.PI * 2, d = 60 + R() ** 0.7 * 900;
        S.cells.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 5 + R() * 6, ph: R() * 6.28, eye: null });
      }
      // the ones at the centre have arranged themselves into an eye
      // lids: two ragged rows of cells, crowding thicker at the corners
      for (let row = 0; row < 3; row++) for (let i = 0; i < 64; i++) {
        const a = (i + R() * 0.6) / 64 * Math.PI * 2, rr = 1 + row * 0.11 + (R() - 0.5) * 0.05;
        const x = Math.cos(a) * 47 * rr + (R() - 0.5) * 2, y = Math.sin(a) * 21 * (1 + row * 0.22) + (R() - 0.5) * 2;
        S.cells.push({ x, y, r: 2.6 + R() * 1.6 - row * 0.4, ph: a, eye: 'lid', a, rot: a + Math.PI / 2, el: 1.4 + R() * 0.5 });
      }
      // iris: long spindle cells lying radially, like muscle fibre
      for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 40; i++) {
        const a = (i + ring * 0.5 + R() * 0.3) / 40 * Math.PI * 2, d = 10.5 + ring * 3.4 + (R() - 0.5);
        S.cells.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 1.3 + R() * 0.4, ph: a, eye: 'iris', a, rot: a, el: 2.4 + R() });
      }
    }
    for (let i = 0; i < 24; i++) { // fibres: the grey filaments from the scrubber, then everywhere
      const x = (R() - 0.5) * 2600, y = (R() - 0.5) * 2600, a = R() * 6.28, l = 120 + R() * 420;
      S.fibres.push({ x, y, a, l, w: day >= 3 ? 2.5 : 1.2, bend: (R() - 0.5) * 0.8 });
    }
    return S;
  }
  const mc = { el: null, ctx: null };
  function startMicroscope(day, onDone) {
    G.mode = 'micro'; X.useUp();
    if (X.pointerLocked()) X.unlockPointer();
    X.setHudVisible(false); show('micro', true);
    const S = buildSpecimen(day);
    D.mc = { day, S, onDone, mag: 0, focus: 0.12, sx: 640 - 1280 * (day % 2), sy: -420 + 200 * (day % 3), t: 0, logged: false, hold: 0, ev: {}, eye: { lid: 1, lookX: 0, lookY: 0, lunge: 0 }, dark: 0 };
    sizeMicro();
    setMag(0, true);
    $('mc-cap').textContent = '';
    audio.clunk(0.25); audio.beep(600, 0.15, 0.05, 'sine');
  }
  function sizeMicro() {
    const c = $('mc-canvas'), d = $('mc-dust');
    const r = Math.round(Math.min(innerWidth, innerHeight) * 0.43);
    c.width = c.height = d.width = d.height = r * 2;
    $('mc-eye').style.setProperty('--r', r + 'px');
    mc.ctx = c.getContext('2d');
    // dust and a hair on the eyepiece: they never move with the slide
    const dc = d.getContext('2d'); seed = 4242;
    dc.clearRect(0, 0, d.width, d.height);
    for (let i = 0; i < 22; i++) { dc.fillStyle = `rgba(20,15,10,${0.15 + R() * 0.3})`; dc.beginPath(); dc.arc(R() * r * 2, R() * r * 2, 1 + R() * 4, 0, 7); dc.fill(); }
    dc.strokeStyle = 'rgba(20,15,10,0.35)'; dc.lineWidth = 1.5; dc.beginPath(); dc.moveTo(r * 0.3, r * 1.5); dc.bezierCurveTo(r * 0.6, r * 1.2, r * 0.7, r * 1.7, r * 1.1, r * 1.45); dc.stroke();
  }
  function setMag(i, quiet) {
    const M = D.mc; if (!M) return;
    if (M.mag === i && !quiet) return;
    M.mag = i; M.dark = quiet ? 0 : 0.25;
    if (!quiet) { audio.tap(0.25, 0); audio.thud(260, 0.06); }
    document.querySelectorAll('#mc-mags .btn').forEach((b) => b.classList.toggle('on', +b.dataset.m === i));
  }
  function setFocus(f) { const M = D.mc; if (!M) return; M.focus = clamp(f, 0, 1); }
  function drawSpecimen(M, t) {
    const c = mc.ctx, W2 = c.canvas.width, r = W2 / 2, m = MAGS[M.mag], S = M.S, d = M.day;
    const sc = W2 / m.fov;
    // bright-field illumination: warm centre falling off to the edge
    const g = c.createRadialGradient(r, r, 0, r, r, r);
    g.addColorStop(0, d >= 3 ? '#f4dccb' : '#f2ecdf'); g.addColorStop(0.75, d >= 3 ? '#d8b09c' : '#d6cfbf'); g.addColorStop(1, '#8a8070');
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = g; c.fillRect(0, 0, W2, W2);
    c.setTransform(sc, 0, 0, sc, r - M.sx * sc, r - M.sy * sc);
    const vis = (x, y, rad) => Math.abs(x - M.sx) < m.fov / 2 + rad && Math.abs(y - M.sy) < m.fov / 2 + rad;
    for (const gr of S.grains) {
      if (!vis(gr.x, gr.y, 130)) continue;
      c.beginPath(); gr.pts.forEach(([px, py], i) => c[i ? 'lineTo' : 'moveTo'](gr.x + px, gr.y + py)); c.closePath();
      c.fillStyle = gr.col; c.fill(); c.lineWidth = 2 / sc + 0.6; c.strokeStyle = gr.edge; c.stroke();
    }
    for (const b of S.beads) {
      if (!b.r || !vis(b.x, b.y, b.r)) continue;
      const bg = c.createRadialGradient(b.x - b.r * 0.3, b.y - b.r * 0.3, b.r * 0.1, b.x, b.y, b.r);
      bg.addColorStop(0, 'rgba(255,255,255,0.9)'); bg.addColorStop(0.5, 'rgba(120,140,120,0.35)'); bg.addColorStop(1, 'rgba(20,30,20,0.85)');
      c.fillStyle = bg; c.beginPath(); c.arc(b.x, b.y, b.r, 0, 7); c.fill();
    }
    for (const f of S.fibres) {
      if (!vis(f.x, f.y, f.l)) continue;
      const wig = d >= 3 ? Math.sin(t * 1.3 + f.x) * 0.15 : 0; // they move now
      c.beginPath(); c.moveTo(f.x, f.y);
      c.quadraticCurveTo(f.x + Math.cos(f.a + f.bend + wig) * f.l * 0.5, f.y + Math.sin(f.a + f.bend + wig) * f.l * 0.5, f.x + Math.cos(f.a) * f.l, f.y + Math.sin(f.a) * f.l);
      c.lineWidth = f.w; c.strokeStyle = 'rgba(60,60,64,0.55)'; c.stroke();
    }
    if (S.hexes.length) {
      // a lattice too perfect to be mineral. On day 3 it pulses, and drifts.
      const warm = d === 3, beat = warm ? Math.max(0, Math.sin(t * 7.2)) ** 6 : 0;
      c.beginPath();
      for (const h of S.hexes) {
        if (!vis(h.x, h.y, 20)) continue;
        let x = h.x, y = h.y;
        if (warm) { x += Math.sin(t * 0.4 + h.ph) * 0.8 * (M.logged ? 2.2 : 1); y += Math.cos(t * 0.33 + h.ph) * 0.8 * (M.logged ? 2.2 : 1); }
        const s = h.s * (0.92 + beat * 0.08);
        for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(a) * s, y + Math.sin(a) * s); }
        c.closePath();
      }
      c.fillStyle = warm ? `rgba(200,${110 - beat * 40},80,${0.35 + beat * 0.25})` : 'rgba(110,170,190,0.32)'; c.fill();
      c.lineWidth = 0.8; c.strokeStyle = warm ? 'rgba(90,30,20,0.7)' : 'rgba(30,70,90,0.75)'; c.stroke();
      // at 400x each cell holds the same tiny structure
      if (M.mag === 2) {
        c.beginPath();
        for (const h of S.hexes) { if (!vis(h.x, h.y, 10)) continue; c.moveTo(h.x + 2.2, h.y); c.arc(h.x, h.y, 2.2, 0, 7); }
        c.fillStyle = warm ? 'rgba(80,10,10,0.55)' : 'rgba(20,50,70,0.5)'; c.fill();
      }
    }
    if (S.cells.length) {
      const E = M.eye;
      const drawCell = (cl, x, y) => {
        const pr = cl.r * (1 + Math.sin(t * 1.7 + cl.ph) * 0.05);
        c.beginPath();
        if (cl.el) c.ellipse(x, y, pr * cl.el, pr, cl.rot || 0, 0, 7); else c.arc(x, y, pr, 0, 7);
        c.fillStyle = cl.eye === 'iris' ? 'rgba(120,90,50,0.55)' : cl.eye ? 'rgba(160,70,95,0.45)' : 'rgba(170,110,140,0.35)'; c.fill();
        c.lineWidth = 0.5; c.strokeStyle = cl.eye === 'iris' ? 'rgba(60,40,15,0.7)' : 'rgba(80,20,50,0.65)'; c.stroke();
        c.beginPath(); c.arc(x + cl.r * 0.2, y - cl.r * 0.1, cl.r * 0.33, 0, 7); c.fillStyle = cl.eye === 'iris' ? 'rgba(40,25,5,0.6)' : 'rgba(70,10,40,0.6)'; c.fill();
      };
      for (const cl of S.cells) {
        if (cl.eye || !vis(cl.x, cl.y, 20)) continue;
        let x = cl.x + Math.sin(t * 0.8 + cl.ph) * 2, y = cl.y + Math.cos(t * 0.6 + cl.ph) * 2;
        if (E.lunge) { const k = E.lunge * 0.6; x -= (x - M.sx) * k; y -= (y - M.sy) * k; }
        drawCell(cl, x, y);
      }
      if (vis(0, 0, 70)) {
        // the eye itself: wet white, the iris and pupil clipped by the lids
        const op = Math.max(0.02, E.lid);
        c.save(); c.beginPath(); c.ellipse(0, 0, 46, 21 * op, 0, 0, 7); c.clip();
        const sg = c.createRadialGradient(0, 0, 4, 0, 0, 46);
        sg.addColorStop(0, 'rgba(250,236,232,0.85)'); sg.addColorStop(0.7, 'rgba(225,180,180,0.75)'); sg.addColorStop(1, 'rgba(150,70,90,0.8)');
        c.fillStyle = sg; c.fillRect(-50, -25, 100, 50);
        for (const cl of S.cells) if (cl.eye === 'iris') drawCell(cl, cl.x + E.lookX * 9, cl.y + E.lookY * 6);
        const px = E.lookX * 9, py = E.lookY * 6, prx = 7 + (E.dil || 0) * 3.5, pry = 8 + (E.dil || 0) * 2;
        const pg = c.createRadialGradient(px, py, 0, px, py, prx * 1.3);
        pg.addColorStop(0, 'rgba(12,2,6,0.95)'); pg.addColorStop(0.75, 'rgba(30,5,15,0.9)'); pg.addColorStop(1, 'rgba(60,15,30,0)');
        c.fillStyle = pg; c.beginPath(); c.ellipse(px, py, prx * 1.3, pry * 1.3, 0, 0, 7); c.fill();
        c.fillStyle = 'rgba(255,240,240,0.55)'; c.beginPath(); c.ellipse(-8, -6, 5, 2.4, -0.4, 0, 7); c.fill(); // wet highlight
        c.restore();
      }
      for (const cl of S.cells) {
        if (cl.eye !== 'lid' || !vis(cl.x, cl.y, 20)) continue;
        drawCell(cl, cl.x, cl.y * Math.max(0.05, E.lid));
      }
    }
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (M.dark > 0) { c.fillStyle = `rgba(0,0,0,${clamp(M.dark * 5, 0, 1)})`; c.fillRect(0, 0, W2, W2); }
  }
  function updateMicro(dt, t) {
    const M = D.mc; if (!M) return;
    M.t += dt; M.dark = Math.max(0, M.dark - dt);
    if (X.keys.KeyW || X.keys.ArrowUp) setFocus(M.focus + dt * 0.18);
    if (X.keys.KeyS || X.keys.ArrowDown) setFocus(M.focus - dt * 0.18);
    const m = MAGS[M.mag];
    const err = Math.abs(M.focus - m.fz), blur = Math.min(14, err * m.k * (1 + M.mag));
    $('mc-canvas').style.filter = `blur(${blur.toFixed(2)}px)`;
    $('mc-focus').firstElementChild.style.top = `${(1 - M.focus) * 100}%`;
    // the eye: it blinks, then once you've found it, it finds you
    const E = M.eye;
    if (M.day === 4) {
      if (!M.logged) { const bt = (t % 4.2); E.lid = bt < 0.25 ? Math.abs(Math.cos(bt / 0.25 * Math.PI)) * 0.9 + 0.1 : 1; }
      if (M.logged) {
        const lt = t - M.logT;
        E.lid = lt < 1.2 ? 1 : lt < 1.5 ? 0.15 : 1.1;
        E.lookX += (clamp((M.sx) / 40, -1, 1) - E.lookX) * Math.min(1, dt * 6);
        E.lookY += (clamp((M.sy) / 30, -1, 1) - E.lookY) * Math.min(1, dt * 6);
        E.dil = lt > 1.5 ? Math.min(1, (lt - 1.5) * 0.8) : 0;
        if (lt > 4.2 && !M.ev.lunge) { M.ev.lunge = true; audio.screech(0.25, 0); audio.staticBurst(0.4, 0.2); navigator.vibrate?.(150); }
        E.lunge = lt > 4.2 ? Math.min(1, (lt - 4.2) * 3) * (lt < 5 ? 1 : 0) : 0;
      }
    }
    drawSpecimen(M, t);
    // the goal: the centre of the slide, at 400x, in focus
    const centred = Math.hypot(M.sx, M.sy) < 45;
    const sharp = M.mag === 2 && blur < 2.2;
    $('mc-info').innerHTML = `${m.x}×  OBJECTIVE<br>STAGE X ${(M.sx / 1000).toFixed(2)}  Y ${(-M.sy / 1000).toFixed(2)} mm<br>${M.day >= 3 ? `<span class="hot">SLIDE ${M.day === 3 ? '37.0' : '36.8'}°C</span>` : 'SLIDE 21.0°C'}`;
    $('mc-goal').innerHTML = M.logged ? 'SAMPLE LOGGED' : `${centred ? '✓' : '○'} centre the slide (X 0, Y 0)<br>${M.mag === 2 ? '✓' : '○'} 400× objective<br>${sharp ? '✓' : '○'} sharp focus`;
    if (!M.logged && centred && sharp) {
      M.hold += dt;
      if (M.hold > 1.1) {
        M.logged = true; M.logT = t;
        audio.beep(1200, 0.06, 0.04); setTimeout(() => audio.beep(1500, 0.06, 0.04), 110);
        typeCaption(X.DAYS[M.day].micro || '');
        if (M.day === 3) { audio.cue('pulse'); }
        if (M.day === 2) audio.cue('tapestop');
      }
    } else if (!M.logged) M.hold = 0;
    if (M.day === 3 && M.logged && Math.sin(t * 7.2) > 0.97 && !M.ev[Math.floor(t)]) { M.ev[Math.floor(t)] = true; audio.thud(55, 0.2); }
  }
  let typeIv = null;
  function typeCaption(text) {
    const el = $('mc-cap'); let i = 0; el.textContent = '';
    clearInterval(typeIv);
    typeIv = setInterval(() => { i += 2; el.textContent = text.slice(0, i); if (i % 10 === 0) audio.beep(900 + Math.random() * 300, 0.012, 0.02); if (i >= text.length) clearInterval(typeIv); }, 30);
  }
  function exitMicro() {
    const M = D.mc; if (!M) return;
    clearInterval(typeIv);
    show('micro', false); D.mc = null;
    G.mode = 'play'; X.setHudVisible(true);
    M.onDone(M.logged);
  }

  // ================================================================ input ==
  const drag = { id: null, x: 0, y: 0, pts: new Map(), pinch: 0 };
  function bindDrag(el, onMove, onPinch) {
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button') || e.target.id === 'mc-focus' || e.target.closest('#mc-focus')) return;
      drag.pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      el.setPointerCapture?.(e.pointerId);
      if (drag.pts.size === 2) { const [a, b] = [...drag.pts.values()]; drag.pinch = Math.hypot(a.x - b.x, a.y - b.y); }
    });
    el.addEventListener('pointermove', (e) => {
      const p = drag.pts.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (drag.pts.size >= 2 && onPinch) {
        const [a, b] = [...drag.pts.values()], dd = Math.hypot(a.x - b.x, a.y - b.y);
        if (drag.pinch > 0) onPinch(dd / drag.pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
        drag.pinch = dd;
      } else onMove(dx, dy);
    });
    const up = (e) => { drag.pts.delete(e.pointerId); drag.pinch = 0; };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  }
  // viewfinder: drag to aim when the mouse isn't captured
  bindDrag($('vf'), (dx, dy) => { if (!X.pointerLocked()) aim(dx * 1.4, dy * 1.4); });
  // review: drag pans, pinch zooms
  const lcdPos = (x, y) => { const b = $('rv-lcd').getBoundingClientRect(); return [clamp((x - b.left) / b.width, 0, 1), clamp((y - b.top) / b.height, 0, 1)]; };
  bindDrag($('review'), (dx, dy) => { const R = D.rv; if (!R) return; const b = $('rv-lcd').getBoundingClientRect(); R.cx -= dx / b.width / R.zoom; R.cy -= dy / b.height / R.zoom; applyReview(); },
    (f, x, y) => reviewZoom(f, ...lcdPos(x, y)));
  // microscope: drag moves the slide, pinch changes objective
  bindDrag($('micro'), (dx, dy) => {
    const M = D.mc; if (!M) return;
    const k = MAGS[M.mag].fov / $('mc-canvas').getBoundingClientRect().width;
    M.sx = clamp(M.sx - dx * k, -1400, 1400); M.sy = clamp(M.sy - dy * k, -1400, 1400);
  }, (f) => { const M = D.mc; if (!M) return; if (f > 1.15) setMag(Math.min(2, M.mag + 1)); else if (f < 0.87) setMag(Math.max(0, M.mag - 1)); });
  // the focus bar
  {
    const fb = $('mc-focus'); let fid = null;
    const set = (e) => { const b = fb.getBoundingClientRect(); setFocus(1 - (e.clientY - b.top) / b.height); };
    fb.addEventListener('pointerdown', (e) => { fid = e.pointerId; fb.setPointerCapture?.(fid); set(e); e.stopPropagation(); });
    fb.addEventListener('pointermove', (e) => { if (e.pointerId === fid) set(e); });
    fb.addEventListener('pointerup', () => (fid = null));
  }
  addEventListener('wheel', (e) => {
    if (D.mc) { setFocus(D.mc.focus - Math.sign(e.deltaY) * (e.shiftKey ? 0.004 : 0.015)); e.preventDefault(); }
    else if (D.rv) { reviewZoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, ...lcdPos(e.clientX, e.clientY)); e.preventDefault(); }
    else if (D.vf && D.vf.state === 'live') { zoom(-e.deltaY); e.preventDefault(); }
  }, { passive: false });
  const tapBtn = (id, fn) => (typeof id === 'string' ? $(id) : id).addEventListener('click', (e) => { e.stopPropagation(); fn(); });
  tapBtn('vf-zin', () => zoom(1)); tapBtn('vf-zout', () => zoom(-1));
  tapBtn('vf-shutter', shutter); tapBtn('vf-exit', () => D.vf && D.vf.state === 'live' && exitViewfinder(false));
  tapBtn('rv-zin', () => reviewZoom(1.3)); tapBtn('rv-zout', () => reviewZoom(1 / 1.3)); tapBtn('rv-done', reviewDone);
  document.querySelectorAll('#mc-mags .btn').forEach((b) => tapBtn(b, () => setMag(+b.dataset.m)));
  tapBtn('mc-done', exitMicro);
  function key(code) {
    if (D.rv) {
      if (code === 'KeyE' || code === 'Enter' || code === 'Escape' || code === 'Space') reviewDone();
      if (code === 'KeyZ' || code === 'Equal' || code === 'NumpadAdd') reviewZoom(1.3);
      if (code === 'KeyX' || code === 'Minus' || code === 'NumpadSubtract') reviewZoom(1 / 1.3);
      const p = 0.06 / D.rv.zoom;
      if (code === 'ArrowLeft' || code === 'KeyA') { D.rv.cx -= p; applyReview(); }
      if (code === 'ArrowRight' || code === 'KeyD') { D.rv.cx += p; applyReview(); }
      if (code === 'ArrowUp' || code === 'KeyW') { D.rv.cy -= p; applyReview(); }
      if (code === 'ArrowDown' || code === 'KeyS') { D.rv.cy += p; applyReview(); }
      return true;
    }
    if (D.vf) {
      if (code === 'KeyE' || code === 'Space') shutter();
      if (code === 'KeyZ' || code === 'Equal') zoom(1);
      if (code === 'KeyX' || code === 'Minus') zoom(-1);
      if ((code === 'KeyQ' || code === 'Escape') && D.vf.state === 'live') exitViewfinder(false);
      return true;
    }
    if (D.mc) {
      if (code === 'Digit1') setMag(0); if (code === 'Digit2') setMag(1); if (code === 'Digit3') setMag(2);
      if (code === 'KeyE' || code === 'Escape' || code === 'Enter') exitMicro();
      return true;
    }
    return false;
  }
  addEventListener('resize', () => { if (D.mc) sizeMicro(); if (D.rv) applyReview(); });

  return {
    bindKeys(k) { X.keys = k; },
    vfCam, startViewfinder, startMicroscope, aim, key, shutter, zoom, reviewZoom, setMag, setFocus, exitMicro, reviewDone, D,
    active: () => !!(D.vf || D.mc),
    viewing: () => !!D.vf && (D.vf.state === 'live' || D.vf.state === 'expose' || D.vf.state === 'wait'),
    update(dt, t) { updateViewfinder(dt, t); updateReview(dt); updateMicro(dt, t); },
  };
}
