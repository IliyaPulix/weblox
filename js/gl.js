/* =========================================================
   WEBLOX — WebGL engine
   1) Fluid ink trail: ping-pong framebuffer that advects + decays
      the cursor's motion (the background "flows" where you touch it).
   2) Dark aurora background, displaced by the trail, with a cursor light.
   3) 16k-particle system morphing between 5 shapes on the GPU,
      pushed by the cursor, pulled into an orbit while you hold,
      and thrown outward when you let go.
   Every value lives in a plain `S` object that GSAP tweens.
   ========================================================= */
(function () {
  'use strict';

  const VS_QUAD = `
attribute vec2 aPos;
varying vec2 vUv;
void main(){ vUv = aPos * .5 + .5; gl_Position = vec4(aPos, 0., 1.); }`;

  /* ---------- trail (fluid-ish ink) ---------- */
  const FS_TRAIL = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uPrev;
uniform vec2 uPoint;
uniform vec2 uVel;
uniform float uAmt;
uniform float uRadius;
uniform float uAspect;
void main(){
  vec2 v0 = texture2D(uPrev, vUv).gb - .5;
  vec4 a = texture2D(uPrev, vUv - v0 * .05);
  float inten = a.r * .962 - .0035;
  vec2 vel = (a.gb - .5) * .955;
  vel = sign(vel) * max(abs(vel) - .0025, 0.);
  vec2 d = vUv - uPoint; d.x *= uAspect;
  float s = exp(-dot(d, d) / uRadius) * uAmt;
  inten = clamp(inten + s, 0., 1.);
  vel = clamp(vel + uVel * s, -.5, .5);
  gl_FragColor = vec4(max(inten, 0.), vel + .5, 1.);
}`;

  /* ---------- background ---------- */
  const FS_BG = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uTrail;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;
uniform float uGlow;
uniform vec2 uGlowPos;
uniform float uGlowFall;
uniform float uBg;
uniform float uHold;
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1,0)), u.x), mix(hash(i + vec2(0,1)), hash(i + vec2(1,1)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0., a = .5;
  for (int i = 0; i < 4; i++){ v += a * noise(p); p = p * 2.03 + 11.7; a *= .5; }
  return v;
}
void main(){
  vec2 uv = vUv;
  float asp = uRes.x / uRes.y;
  vec4 tr = texture2D(uTrail, uv);
  vec2 tv = tr.gb - .5;
  float ti = tr.r;

  vec2 p = (uv - .5) * vec2(asp, 1.);
  p -= tv * .55;                                   // the cursor stirs the light
  float t = uTime * .04;
  vec2 q = vec2(fbm(p * 1.2 + vec2(t, -t)), fbm(p * 1.2 + vec2(-t * .7, t) + 5.2));
  float n = fbm(p * 1.05 + q * 1.8);

  vec3 ink  = vec3(.022, .018, .045);
  vec3 deep = vec3(.025, .07, .38);
  vec3 vio  = vec3(.19, .34, 1.0);
  vec3 pink = vec3(.55, .78, 1.0);
  vec3 aur = mix(deep, vio, smoothstep(.32, .86, n));
  aur = mix(aur, pink, smoothstep(.72, 1.0, n) * .35);

  vec2 gp = vec2(uGlowPos.x * asp, uGlowPos.y);
  vec2 gd = (p - gp) * vec2(.75, 1.1);
  float g = exp(-dot(gd, gd) * uGlowFall);
  vec3 col = ink + aur * g * uGlow * (.45 + 1.05 * n);

  // soft light that follows the cursor
  vec2 m = vec2(uMouse.x * .5 * asp, uMouse.y * .5);
  float spot = exp(-length(p - m) * 3.4);
  col += vio * spot * (.07 + uHold * .12);

  // ink trail: violet core, lime heat, chromatic fringe
  float tiR = texture2D(uTrail, uv + tv * .04).r;
  float tiB = texture2D(uTrail, uv - tv * .04).r;
  col += vec3(.25, .42, 1.0) * ti * .34;
  col += vec3(.9, .94, 1.0) * smoothstep(.55, 1., ti) * .14;
  col.r += (tiR - ti) * .35;
  col.b += (tiB - ti) * .5;

  // vignette + dither
  float vig = smoothstep(.35, 1.2, length((uv - .5) * vec2(asp * .85, 1.)));
  col *= 1. - vig * .6;
  col += (hash(gl_FragCoord.xy + fract(uTime * 7.)) - .5) / 140.;
  gl_FragColor = vec4(col * uBg, 1.);
}`;

  /* ---------- particles ---------- */
  const VS_PT = `
attribute vec3 aA;
attribute vec3 aB;
attribute vec3 aC;
attribute vec3 aD;
attribute vec3 aE;
attribute vec4 aR;
uniform vec4 uW;
uniform float uWE;
uniform float uTime;
uniform float uTurb;
uniform float uRot;
uniform float uTilt;
uniform float uFlow;
uniform vec3 uOff;
uniform float uScale;
uniform mat4 uProj;
uniform float uSize;
uniform float uPR;
uniform vec2 uMouse;
uniform vec2 uMW;
uniform float uPush;
uniform float uHold;
uniform float uBurst;
varying float vA;
varying float vC;
varying float vT;
varying float vH;
mat2 r2(float a){ float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
void main(){
  vec3 d = aD;
  d.z = mod(d.z + uFlow * (.7 + aR.y * .6), 24.) - 20.;
  float ws = uW.x + uW.y + uW.z + uW.w + uWE + 1e-4;
  vec3 pos = (aA * uW.x + aB * uW.y + aC * uW.z + d * uW.w + aE * uWE) / ws;

  float t = uTime * (.25 + aR.z * .35);
  pos += uTurb * vec3(
    sin(t + aR.x * 6.283 + pos.y * 1.7),
    cos(t * 1.13 + aR.y * 6.283 + pos.x * 1.3),
    sin(t * .87 + aR.z * 6.283 + pos.z * 1.5)) * (.025 + .06 * aR.w);

  pos.xz = r2(uRot * (1. - uW.w)) * pos.xz;
  pos.yz = r2(uTilt + uMouse.y * .12) * pos.yz;
  pos.xz = r2(uMouse.x * .18) * pos.xz;
  pos *= uScale;
  pos += uOff;

  // --- touch: the cursor pushes particles away
  vec2 toM = uMW - pos.xy;
  float dm = length(toM) + 1e-4;
  vec2 dir = toM / dm;
  float rep = smoothstep(.78, 0., dm);
  rep *= rep * uPush * (1. - uHold);
  pos.xy -= dir * rep * .36 * (.5 + aR.w);
  pos.z += rep * .55;

  // --- hold: a gravity well, particles spiral into orbit around the cursor
  float ang = uTime * (1.1 + aR.y * 2.2) + aR.x * 6.2831;
  float rad = .1 + aR.z * aR.z * 1.25;
  vec3 orbit = vec3(uMW + vec2(cos(ang), sin(ang) * .82) * rad, (aR.w - .5) * .7);
  float pull = uHold * (.3 + .7 * smoothstep(6.5, 0., dm)) * (.55 + .45 * aR.y);
  pos = mix(pos, orbit, clamp(pull, 0., 1.));

  // --- release: burst outward
  pos.xy -= dir * uBurst * (.5 + aR.w * 1.8);
  pos.z += uBurst * (aR.z - .35) * 2.2;

  vec4 mv = vec4(pos.x, pos.y, pos.z - 6., 1.);
  gl_Position = uProj * mv;
  float depth = -mv.z;
  gl_PointSize = uSize * uPR * (.55 + aR.w * 1.25) * (1. + uHold * .35) / depth;
  vA = smoothstep(26., 5., depth) * smoothstep(.4, 1.6, depth);
  vC = aR.x;
  vT = aR.z;
  vH = clamp(pull + rep * .6, 0., 1.);
}`;

  const FS_PT = `
precision mediump float;
uniform float uAlpha;
uniform float uLime;
uniform highp float uTime;
uniform vec3 uC1;
uniform vec3 uC2;
uniform vec3 uC3;
varying float vA;
varying float vC;
varying float vT;
varying float vH;
void main(){
  vec2 c = gl_PointCoord - .5;
  float d = length(c);
  float a = smoothstep(.5, 0., d);
  a *= a;
  vec3 base = mix(uC3, uC1, vT);
  float isL = vC > .8 ? uLime : 0.;
  vec3 col = mix(base, uC2, isL);
  col = mix(col, uC2, vH * .45);
  float tw = .75 + .25 * sin(uTime * 2.2 + vC * 40.);
  float k = a * vA * uAlpha * tw * (1. + vH * .8);
  // premultiplied blend: alpha 0 = pure additive light; lime particles also occlude the violet
  // behind them, so the lime block stays lime instead of washing out to lavender
  gl_FragColor = vec4(col * k, min(1., isL * k * 1.6));
}`;

  function compile(gl, type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn(gl.getShaderInfoLog(s)); return null; }
    return s;
  }
  function makeProgram(gl, vs, fs) {
    const v = compile(gl, gl.VERTEX_SHADER, vs), f = compile(gl, gl.FRAGMENT_SHADER, fs);
    if (!v || !f) return null;
    const p = gl.createProgram();
    gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn(gl.getProgramInfoLog(p)); return null; }
    return p;
  }
  function gauss() {
    let u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  function locs(gl, prog, names) {
    const o = {};
    names.forEach(n => { o[n] = n[0] === 'a' ? gl.getAttribLocation(prog, n) : gl.getUniformLocation(prog, n); });
    return o;
  }

  function buildShapes(n) {
    const A = new Float32Array(n * 3), B = new Float32Array(n * 3), C = new Float32Array(n * 3);
    const D = new Float32Array(n * 3), E = new Float32Array(n * 3), R = new Float32Array(n * 4);
    const golden = Math.PI * (3 - Math.sqrt(5));
    const limeAng = -14 * Math.PI / 180, lc = Math.cos(limeAng), ls = Math.sin(limeAng);
    const squares = [[-.55, .55], [.55, .55], [-.55, -.55]];

    for (let i = 0; i < n; i++) {
      const r0 = Math.random(), r1 = Math.random(), r2 = Math.random(), r3 = Math.random();
      R[i * 4] = r0; R[i * 4 + 1] = r1; R[i * 4 + 2] = r2; R[i * 4 + 3] = r3;

      // A — core sphere with a faint halo
      const y = 1 - (i / (n - 1)) * 2, rad = Math.sqrt(1 - y * y), th = golden * i;
      const shell = r3 < .82 ? 1 : 1.25 + r1 * .7;
      const RA = shell * (1 + gauss() * .016);
      A[i * 3] = Math.cos(th) * rad * RA; A[i * 3 + 1] = y * RA; A[i * 3 + 2] = Math.sin(th) * rad * RA;

      // B — wide drifting dust
      B[i * 3] = (Math.random() - .5) * 16; B[i * 3 + 1] = (Math.random() - .5) * 10; B[i * 3 + 2] = (Math.random() - .5) * 8 - 1;

      // C — galaxy ring
      const a = Math.random() * Math.PI * 2;
      const spread = r1 < .72 ? .2 : .62;
      const rr = 1.75 + gauss() * spread;
      C[i * 3] = Math.cos(a) * rr;
      C[i * 3 + 1] = gauss() * (.04 + Math.abs(rr - 1.75) * .12);
      C[i * 3 + 2] = Math.sin(a) * rr;

      // D — tunnel streaming toward the camera
      const ta = Math.random() * Math.PI * 2, tr = 1.9 + Math.random() * 3.4;
      D[i * 3] = Math.cos(ta) * tr * 1.6; D[i * 3 + 1] = Math.sin(ta) * tr; D[i * 3 + 2] = Math.random() * 24;

      // E — the Weblox mark (lime particles build the tilted lime block)
      let u, v;
      if (Math.random() < .42) {
        const side = Math.floor(Math.random() * 4), k = Math.random() - .5;
        u = side < 2 ? k : (side === 2 ? -.5 : .5);
        v = side < 2 ? (side === 0 ? -.5 : .5) : k;
      } else { u = Math.random() - .5; v = Math.random() - .5; }
      let ex, ey;
      if (r0 > .8) {
        u *= .78; v *= .78;
        ex = .6 + u * lc - v * ls; ey = -.6 + u * ls + v * lc;
      } else {
        const sq = squares[Math.floor(Math.random() * 3)];
        u *= .88; v *= .88;
        ex = sq[0] + u; ey = sq[1] + v;
      }
      E[i * 3] = ex * 1.05; E[i * 3 + 1] = ey * 1.05; E[i * 3 + 2] = gauss() * .04;
    }
    return { A, B, C, D, E, R };
  }

  function perspective(fovy, aspect, near, far) {
    const f = 1 / Math.tan(fovy / 2), nf = 1 / (near - far);
    return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
  }
  const hex = h => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];

  window.WebloxGL = {
    FOV: 35 * Math.PI / 180,
    CAM: 6,
    init(canvas, S, opts) {
      opts = opts || {};
      let gl;
      try {
        gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'high-performance', depth: false, stencil: false, preserveDrawingBuffer: false });
      } catch (e) { gl = null; }
      if (!gl) return null;

      const trailP = makeProgram(gl, VS_QUAD, FS_TRAIL);
      const bgP = makeProgram(gl, VS_QUAD, FS_BG);
      const ptP = makeProgram(gl, VS_PT, FS_PT);
      if (!trailP || !bgP || !ptP) return null;

      const N = opts.count || 14000;
      const shapes = buildShapes(N);

      const quad = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, quad);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const bufs = {};
      ['A', 'B', 'C', 'D', 'E', 'R'].forEach(k => {
        bufs[k] = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, bufs[k]);
        gl.bufferData(gl.ARRAY_BUFFER, shapes[k], gl.STATIC_DRAW);
      });

      const L = {
        tr: locs(gl, trailP, ['aPos', 'uPrev', 'uPoint', 'uVel', 'uAmt', 'uRadius', 'uAspect']),
        bg: locs(gl, bgP, ['aPos', 'uTrail', 'uRes', 'uTime', 'uMouse', 'uGlow', 'uGlowPos', 'uGlowFall', 'uBg', 'uHold']),
        pt: locs(gl, ptP, ['aA', 'aB', 'aC', 'aD', 'aE', 'aR', 'uW', 'uWE', 'uTime', 'uTurb', 'uRot', 'uTilt', 'uFlow', 'uOff', 'uScale', 'uProj', 'uSize', 'uPR', 'uMouse', 'uMW', 'uPush', 'uHold', 'uBurst', 'uAlpha', 'uLime', 'uC1', 'uC2', 'uC3'])
      };
      const C1 = hex('#E2E8FF'), C2 = hex('#FFFFFF'), C3 = hex('#5A78FF');

      let W = 0, H = 0, pr = 1, proj = null, targets = null, ping = 0;

      function makeTarget(w, h) {
        const tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        const fb = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
        gl.viewport(0, 0, w, h);
        gl.clearColor(0, .5, .5, 1);
        gl.clear(gl.COLOR_BUFFER_BIT);
        return { tex, fb, w, h };
      }

      function resize() {
        pr = Math.min(window.devicePixelRatio || 1, opts.maxDpr || 1.5);
        W = Math.max(1, Math.floor(canvas.clientWidth * pr));
        H = Math.max(1, Math.floor(canvas.clientHeight * pr));
        canvas.width = W; canvas.height = H;
        proj = perspective(WebloxGL.FOV, W / H, .1, 100);
        const tw = Math.max(64, Math.round(canvas.clientWidth / 4)), th = Math.max(64, Math.round(canvas.clientHeight / 4));
        if (targets) targets.forEach(t => { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); });
        targets = [makeTarget(tw, th), makeTarget(tw, th)];
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
      resize();

      function attr(loc, buf, size) {
        if (loc < 0) return;
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
      }
      function disableAll() { for (let i = 0; i < 8; i++) gl.disableVertexAttribArray(i); }

      const tanH = Math.tan(WebloxGL.FOV / 2) * WebloxGL.CAM;

      function render(time, inp) {
        if (Math.floor(canvas.clientWidth * pr) !== W || Math.floor(canvas.clientHeight * pr) !== H) resize();
        const asp = W / H;

        /* 1 — advance the ink trail */
        const src = targets[ping], dst = targets[1 - ping];
        gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fb);
        gl.viewport(0, 0, dst.w, dst.h);
        gl.disable(gl.BLEND);
        disableAll();
        gl.useProgram(trailP);
        attr(L.tr.aPos, quad, 2);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, src.tex);
        gl.uniform1i(L.tr.uPrev, 0);
        gl.uniform2f(L.tr.uPoint, inp.ux, inp.uy);
        gl.uniform2f(L.tr.uVel, inp.vx, inp.vy);
        gl.uniform1f(L.tr.uAmt, inp.splat);
        gl.uniform1f(L.tr.uRadius, inp.radius);
        gl.uniform1f(L.tr.uAspect, asp);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        ping = 1 - ping;

        /* 2 — background */
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        gl.viewport(0, 0, W, H);
        disableAll();
        gl.useProgram(bgP);
        attr(L.bg.aPos, quad, 2);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, dst.tex);
        gl.uniform1i(L.bg.uTrail, 0);
        gl.uniform2f(L.bg.uRes, W, H);
        gl.uniform1f(L.bg.uTime, time);
        gl.uniform2f(L.bg.uMouse, inp.x, inp.y);
        gl.uniform1f(L.bg.uGlow, S.glow);
        gl.uniform2f(L.bg.uGlowPos, S.glowX, S.glowY);
        gl.uniform1f(L.bg.uGlowFall, S.glowFall);
        gl.uniform1f(L.bg.uBg, S.bg);
        gl.uniform1f(L.bg.uHold, S.hold);
        gl.drawArrays(gl.TRIANGLES, 0, 3);

        /* 3 — particles */
        if (S.alpha <= .002) return;
        disableAll();
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(ptP);
        attr(L.pt.aA, bufs.A, 3); attr(L.pt.aB, bufs.B, 3); attr(L.pt.aC, bufs.C, 3);
        attr(L.pt.aD, bufs.D, 3); attr(L.pt.aE, bufs.E, 3); attr(L.pt.aR, bufs.R, 4);
        gl.uniform4f(L.pt.uW, S.wA, S.wB, S.wC, S.wD);
        gl.uniform1f(L.pt.uWE, S.wE);
        gl.uniform1f(L.pt.uTime, time);
        gl.uniform1f(L.pt.uTurb, S.turb + Math.min(S.vel, 3) * .55);
        gl.uniform1f(L.pt.uRot, S.rot + (opts.reduce ? 0 : time * .06 * (1 - S.wE)));
        gl.uniform1f(L.pt.uTilt, S.tilt);
        gl.uniform1f(L.pt.uFlow, S.flow);
        gl.uniform3f(L.pt.uOff, S.offX, S.offY, S.offZ);
        gl.uniform1f(L.pt.uScale, S.scale);
        gl.uniformMatrix4fv(L.pt.uProj, false, proj);
        gl.uniform1f(L.pt.uSize, S.size * (H / pr < 700 ? 9.5 : 12.5));
        gl.uniform1f(L.pt.uPR, pr);
        gl.uniform2f(L.pt.uMouse, inp.x, inp.y);
        gl.uniform2f(L.pt.uMW, inp.x * tanH * asp, inp.y * tanH);
        gl.uniform1f(L.pt.uPush, S.push);
        gl.uniform1f(L.pt.uHold, S.hold);
        gl.uniform1f(L.pt.uBurst, S.burst);
        gl.uniform1f(L.pt.uAlpha, S.alpha * S.bg);
        gl.uniform1f(L.pt.uLime, S.lime);
        gl.uniform3fv(L.pt.uC1, C1);
        gl.uniform3fv(L.pt.uC2, C2);
        gl.uniform3fv(L.pt.uC3, C3);
        gl.drawArrays(gl.POINTS, 0, N);
      }

      return { render, resize };
    }
  };
})();
