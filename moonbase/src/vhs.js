// VHS post-processing pipeline: the scene is rendered into a low-resolution
// target, then pushed through a tape-degradation shader onto the screen.
import * as THREE from 'three';

const VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const FRAG = /* glsl */`
precision highp float;
uniform sampler2D tDiffuse;
uniform float uTime;
uniform float uGlitch;   // 0..1 tracking / block glitches
uniform float uNoise;    // 0..1 snow
uniform float uFlash;    // 0..1 white flash
uniform float uRewind;   // 0..1 rewind scroll
uniform float uDark;     // 0..1 fade to black
uniform float uRed;      // 0..1 red alarm tint
uniform float uIR;       // 0..1 infrared night-vision feed
uniform sampler2D tFace; // the thing's face, for frames that shouldn't be there
uniform float uFace;     // 0..1 strength
uniform float uFaceMode; // 0 = buried in the static, 1 = a cut-in frame
uniform vec2 uFaceOff;
uniform float uFog;      // 0..1 visor condensation
uniform float uBlur;     // 0..1 lens out of focus (survey camera live view)
uniform vec2 uRes;
varying vec2 vUv;

float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }

vec3 sampleCol(vec2 uv) { return pow(max(texture2D(tDiffuse, uv).rgb, 0.0), vec3(1.0 / 2.2)); }

void main() {
  vec2 uv = vUv;
  float t = uTime;
  float line = floor(uv.y * uRes.y);

  if (uRewind > 0.0) {
    uv.y = fract(uv.y + t * uRewind * 1.7);
    uv.x += sin(uv.y * 90.0 + t * 40.0) * 0.012 * uRewind;
  }

  float jitter = (rand(vec2(line, floor(t * 30.0))) - 0.5) * 0.0012 * (1.0 + uGlitch * 14.0);
  jitter += sin(uv.y * 5.0 + t * 1.1) * 0.0009 + sin(uv.y * 31.0 - t * 2.3) * 0.00035;
  // the picture breathes sideways now and then, like a stretched tape
  jitter += sin(t * 0.7) * step(0.94, sin(t * 0.23)) * sin(uv.y * 3.0 + t * 4.0) * 0.003;

  // rolling tracking band
  float bandY = 1.0 - fract(t * 0.045);
  float inBand = 1.0 - smoothstep(0.0, 0.035 + uGlitch * 0.09, abs(uv.y - bandY));
  jitter += inBand * (rand(vec2(line, t)) - 0.5) * (0.007 + uGlitch * 0.07);

  // block glitches
  float blk = floor(uv.y * 22.0);
  float br = rand(vec2(blk, floor(t * 18.0)));
  if (br < uGlitch * 0.4) jitter += (rand(vec2(blk, floor(t * 40.0))) - 0.5) * 0.18 * uGlitch;

  // head-switching noise at the bottom edge
  float bottom = 1.0 - smoothstep(0.0, 0.045, uv.y);
  jitter += bottom * rand(vec2(line, t)) * 0.06 + bottom * 0.012;

  uv.x += jitter;

  float ca = 0.0019 + uGlitch * 0.012;
  vec3 col;
  col.r = sampleCol(uv + vec2(ca, 0.0)).r;
  col.g = sampleCol(uv).g;
  col.b = sampleCol(uv - vec2(ca * 1.4, 0.0)).b;

  // VHS bandwidth: luma is soft, chroma is smeared far wider and lags to the
  // right; the deck's edge enhancement leaves a bright ghost beside edges
  vec2 px = vec2(1.0 / uRes.x, 0.0);
  const vec3 LW = vec3(0.299, 0.587, 0.114);
  vec3 mid = (sampleCol(uv + px * 1.2) + sampleCol(uv - px * 1.2) + col) / 3.0;
  vec3 wide = (sampleCol(uv - px * 2.0) + sampleCol(uv - px * 4.5) + sampleCol(uv - px * 7.0) + sampleCol(uv + px * 1.5)) * 0.25;
  float Ls = dot(col, LW), Lm = dot(mid, LW);
  float Ly = mix(Ls, Lm, 0.55) + (Lm - dot(sampleCol(uv - px * 3.0), LW)) * 0.22;
  col = vec3(Ly) + (wide - dot(wide, LW)) * 1.1;

  // an unfocused lens: a soft disc of samples around every pixel
  if (uBlur > 0.0) {
    vec3 bb = col; float rr = uBlur * 0.014;
    for (int i = 0; i < 8; i++) { float a = float(i) * 0.785398; bb += sampleCol(uv + vec2(cos(a), sin(a) * 1.33) * rr); }
    for (int i = 0; i < 6; i++) { float a = float(i) * 1.047 + 0.5; bb += sampleCol(uv + vec2(cos(a), sin(a) * 1.33) * rr * 0.5); }
    col = mix(col, bb / 15.0, clamp(uBlur * 4.0, 0.0, 1.0));
  }
  // tape colour response: lifted blacks, desaturation, warm cast
  float l = dot(col, LW);
  col = mix(vec3(l), col, 0.72);
  col *= vec3(1.03, 0.99, 0.94);
  col = pow(max(col, 0.0), vec3(1.12)) * 0.9 + 0.012; // crushed blacks: the dark stays dark
  col = mix(col, col * vec3(1.35, 0.35, 0.3) + vec3(0.06, 0.0, 0.0), uRed);
  // infrared camera: monochrome, hot, slightly green
  float li = pow(max(l, 0.0), 0.85) * 1.2;
  col = mix(col, vec3(li * 0.8, li * 1.0, li * 0.84), uIR);

  // scanlines
  col *= 0.9 + 0.1 * sin(vUv.y * uRes.y * 3.14159);
  // a crease in the tape: a thin bright line that drifts down the picture
  float crease = fract(t * 0.021 + 0.37);
  col += (1.0 - smoothstep(0.0, 0.0025, abs(vUv.y - crease))) * step(0.5, fract(t * 0.13)) * (0.25 + 0.25 * rand(vec2(floor(vUv.x * 80.0), t)));

  // grain
  float n = rand(vUv * uRes + fract(t * 7.13) * 100.0);
  col += (n - 0.5) * (0.05 + uGlitch * 0.12 + uIR * 0.04);
  col += inBand * n * 0.16;
  col += bottom * n * 0.2;

  // drop-out speckles
  float sp = step(0.996 - uGlitch * 0.02, rand(vec2(floor(vUv.y * uRes.y * 0.5), floor(t * 24.0))));
  col += sp * step(0.5, rand(vec2(floor(vUv.x * 40.0), t))) * 0.55;

  // visor fog: blurred, milky edges that creep inward
  if (uFog > 0.0) {
    float fr = length((vUv - 0.5) * vec2(1.35, 1.0));
    float fn = rand(floor(vUv * vec2(26.0, 16.0))) * 0.5 + rand(floor(vUv * vec2(9.0, 6.0))) * 0.5;
    float fm = smoothstep(0.42 - uFog * 0.3, 0.75 - uFog * 0.25, fr + (fn - 0.5) * 0.18) * min(1.0, uFog * 1.4);
    vec3 fb = (sampleCol(uv + vec2(0.007, 0.005)) + sampleCol(uv - vec2(0.007, 0.005)) + sampleCol(uv + vec2(-0.006, 0.007)) + sampleCol(uv + vec2(0.006, -0.007))) * 0.25;
    col = mix(col, fb * 0.8 + vec3(0.075, 0.08, 0.085), fm);
  }
  // vignette
  vec2 d = vUv - 0.5;
  col *= 1.0 - dot(d, d) * 1.2;

  // snow / rewind
  float snow = rand(vec2(vUv.x * uRes.x, vUv.y * uRes.y) + t);
  col = mix(col, vec3(snow * 0.9), clamp(uNoise, 0.0, 1.0));
  if (uRewind > 0.0) col += step(0.97, rand(vec2(floor(vUv.y * 60.0), floor(t * 30.0)))) * 0.5 * uRewind;
  // faces that were never in the scene
  if (uFace > 0.0) {
    vec2 fuv = (vUv - 0.5) * vec2(uRes.x / uRes.y * 0.75, 1.0) * (uFaceMode > 0.5 ? 0.9 : 1.6) + 0.5 + uFaceOff;
    float inside = step(0.0, fuv.x) * step(fuv.x, 1.0) * step(0.0, fuv.y) * step(fuv.y, 1.0);
    vec3 fc = pow(max(texture2D(tFace, fuv).rgb, 0.0), vec3(1.0 / 2.2)) * inside;
    float fl = dot(fc, vec3(0.33));
    if (uFaceMode < 0.5) col = mix(col, vec3(fl * 1.4), uFace * 0.6 * inside);
    else col = mix(col, mix(vec3(fl), fc, 0.35) * (0.85 + 0.5 * rand(vUv * uRes + t)) * 1.1, uFace * inside);
  }


  col = mix(col, vec3(1.0, 0.97, 0.9), uFlash);
  col *= 1.0 - uDark;
  gl_FragColor = vec4(col, 1.0);
}
`;

export class VHS {
  constructor(renderer) {
    this.renderer = renderer;
    const supportsHalf = renderer.capabilities.isWebGL2 || renderer.extensions.has('OES_texture_half_float');
    this.rt = new THREE.WebGLRenderTarget(320, 240, {
      type: supportsHalf ? THREE.HalfFloatType : THREE.UnsignedByteType,
      minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true,
    });
    this.uniforms = {
      tDiffuse: { value: this.rt.texture },
      uTime: { value: 0 }, uGlitch: { value: 0 }, uNoise: { value: 0 }, uFlash: { value: 0 },
      uRewind: { value: 0 }, uDark: { value: 0 }, uRed: { value: 0 }, uIR: { value: 0 },
      tFace: { value: null }, uFace: { value: 0 }, uFaceMode: { value: 0 }, uFaceOff: { value: new THREE.Vector2() }, uFog: { value: 0 }, uBlur: { value: 0 },
      uRes: { value: new THREE.Vector2(320, 240) },
    };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: this.uniforms, depthTest: false, depthWrite: false });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    this.quad.frustumCulled = false;
    this.postScene = new THREE.Scene();
    this.postScene.add(this.quad);
    this.postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }

  setSize(w, h) {
    // low internal resolution sells the tape look and keeps phones fast
    const targetH = Math.min(h, w < 900 ? 300 : 380);
    const targetW = Math.round(targetH * (w / h));
    this.rt.setSize(targetW, targetH);
    this.uniforms.uRes.value.set(targetW, targetH);
  }

  render(scene, camera) {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.postScene, this.postCam);
  }
}

// Renders a still "photograph" from an arbitrary camera into a 2D canvas.
export class PhotoCapture {
  constructor(renderer, w = 480, h = 360) {
    this.renderer = renderer;
    this.w = w; this.h = h;
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType });
    this.buf = new Uint8Array(w * h * 4);
  }
  capture(scene, camera, opts = {}) {
    const r = this.renderer;
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.readRenderTargetPixels(this.rt, 0, 0, this.w, this.h, this.buf);
    r.setRenderTarget(null);
    const c = document.createElement('canvas');
    c.width = this.w; c.height = this.h;
    const ctx = c.getContext('2d');
    const img = ctx.createImageData(this.w, this.h);
    const lut = new Uint8ClampedArray(256);
    for (let i = 0; i < 256; i++) lut[i] = Math.pow(i / 255, 1 / 2.2) * 255;
    const grain = opts.grain ?? 18;
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        const si = ((this.h - 1 - y) * this.w + x) * 4;
        const di = (y * this.w + x) * 4;
        const g = (Math.random() - 0.5) * grain;
        let rr = lut[this.buf[si]], gg = lut[this.buf[si + 1]], bb = lut[this.buf[si + 2]];
        const l = rr * 0.3 + gg * 0.59 + bb * 0.11;
        if (opts.night) { // long exposure under starlight: cold, near-monochrome, contrasty
          const c = Math.min(255, Math.pow(l / 255, 0.85) * 290);
          rr = c * 0.9 + rr * 0.1; gg = c * 0.95 + gg * 0.05; bb = c * 1.05;
        } else { rr = l * 0.35 + rr * 0.65; gg = l * 0.35 + gg * 0.65; bb = l * 0.35 + bb * 0.65; }
        img.data[di] = rr * 1.05 + 8 + g;
        img.data[di + 1] = gg + 6 + g;
        img.data[di + 2] = bb * 0.9 + 4 + g;
        img.data[di + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    // vignette
    const vg = ctx.createRadialGradient(this.w / 2, this.h / 2, this.h * 0.3, this.w / 2, this.h / 2, this.w * 0.7);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.65)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.w, this.h);
    // date stamp
    if (opts.stamp) {
      ctx.font = '22px VT323, monospace';
      ctx.fillStyle = 'rgba(255,150,40,0.9)';
      ctx.fillText(opts.stamp, this.w - ctx.measureText(opts.stamp).width - 12, this.h - 12);
    }
    return c;
  }
}
