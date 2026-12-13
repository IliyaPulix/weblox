/* Weblox: an original 3D space dogfight behind "Built to be noticed".
   Raw WebGL, no libraries. Two original fighter designs, live AI, lasers, explosions, debris.
   Runs only while the Work section is on screen. */
(function () {
  'use strict';
  const rnd = (a, b) => a + Math.random() * (b - a);
  const clamp = (a, b, v) => (v < a ? a : v > b ? b : v);
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
  const madd = (a, b, s) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const len = a => Math.hypot(a[0], a[1], a[2]);
  const norm = a => { const l = len(a); return l > 1e-8 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 0, 1]; };
  const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const randDir = () => { const z = rnd(-1, 1), t = rnd(0, Math.PI * 2), r = Math.sqrt(1 - z * z); return [r * Math.cos(t), r * Math.sin(t), z]; };
  const rotAround = (v, k, a) => { // Rodrigues
    const c = Math.cos(a), s = Math.sin(a), kv = cross(k, v), kd = dot(k, v) * (1 - c);
    return [v[0] * c + kv[0] * s + k[0] * kd, v[1] * c + kv[1] * s + k[1] * kd, v[2] * c + kv[2] * s + k[2] * kd];
  };
  const Snd = () => window.WebloxSound || {};

  /* ---------------- geometry: lofted, flat-shaded hard-surface parts ---------------- */
  const SH = {
    oct: [...Array(8)].map((_, i) => { const a = i / 8 * Math.PI * 2 + Math.PI / 8; return [Math.cos(a), Math.sin(a)]; }),
    hex: [...Array(6)].map((_, i) => { const a = i / 6 * Math.PI * 2; return [Math.cos(a), Math.sin(a)]; }),
    foil: [[1, 0], [.35, 1], [-.45, .75], [-1, 0], [-.45, -.75], [.35, -1]]   // wing section, leading edge first
  };
  const ringZ = (z, cx, cy, w, h, s = SH.oct) => s.map(([a, b]) => [cx + a * w, cy + b * h, z]);
  const ringX = (x, cy, cz, chord, thick, s = SH.foil) => s.map(([a, b]) => [x, cy + b * thick, cz + a * chord]);
  const ringY = (y, cx, cz, thick, chord, s = SH.foil) => s.map(([a, b]) => [cx + b * thick, y, cz + a * chord]);
  const cen = r => mul(r.reduce((s, p) => add(s, p), [0, 0, 0]), 1 / r.length);

  function Geo() { this.d = []; }
  Geo.prototype.tri = function (a, b, c, col, ref) {
    let n = cross(sub(b, a), sub(c, a));
    if (len(n) < 1e-9) return;
    n = norm(n);
    const ce = mul(add(add(a, b), c), 1 / 3);
    if (dot(n, sub(ce, ref)) < 0) { n = mul(n, -1); const t = b; b = c; c = t; }
    for (const p of [a, b, c]) this.d.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2], col[3]);
  };
  Geo.prototype.loft = function (rings, col) {
    const C = rings.map(cen), m = rings[0].length;
    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i], r1 = rings[i + 1], ref = lerp3(C[i], C[i + 1], .5);
      for (let j = 0; j < m; j++) {
        const k = (j + 1) % m;
        this.tri(r0[j], r0[k], r1[k], col, ref);
        this.tri(r0[j], r1[k], r1[j], col, ref);
      }
    }
    const L = rings.length - 1;
    for (let j = 0; j < m; j++) {
      const k = (j + 1) % m;
      this.tri(C[0], rings[0][j], rings[0][k], col, C[1]);
      this.tri(C[L], rings[L][j], rings[L][k], col, C[L - 1]);
    }
    return this;
  };
  const mirror = (fn) => { fn(1); fn(-1); };

  // Faction A: "Lancet" interceptor, white hull, brand-blue trim, twin engines, wingtip cannons
  function buildLancet() {
    const g = new Geo();
    const W = [.84, .87, .93, .55], BL = [.19, .34, 1, .6], GM = [.26, .28, .33, .75], CAN = [.03, .05, .12, 1], DK = [.1, .11, .14, .35];
    g.loft([ringZ(-3.6, 0, 0, .5, .42), ringZ(-2.4, 0, .02, .72, .58), ringZ(-.2, 0, .05, .8, .62), ringZ(1.8, 0, 0, .52, .42), ringZ(3.4, 0, -.05, .2, .17), ringZ(4.4, 0, -.08, .04, .04)], W);
    g.loft([ringZ(-.4, 0, .48, .2, .06, SH.hex), ringZ(-.7, 0, .48, .26, .1, SH.hex)], CAN);
    g.loft([ringZ(-1.1, 0, .42, .28, .07, SH.hex), ringZ(0, 0, .58, .36, .24, SH.hex), ringZ(1.2, 0, .46, .24, .12, SH.hex), ringZ(1.8, 0, .32, .06, .03, SH.hex)], CAN);
    g.loft([ringZ(.6, 0, 0, .55, .45), ringZ(.85, 0, 0, .56, .46)], BL);
    mirror(s => {
      g.loft([ringZ(-4.05, s * 1.05, -.12, .3, .3), ringZ(-3.75, s * 1.05, -.12, .43, .43)], DK);
      g.loft([ringZ(-3.75, s * 1.05, -.12, .43, .43), ringZ(-1.6, s * 1.05, -.12, .4, .4), ringZ(-.9, s * 1.05, -.12, .2, .2)], GM);
      g.loft([ringZ(-2.15, s * 1.05, -.12, .45, .45), ringZ(-1.85, s * 1.05, -.12, .45, .45)], BL);
      g.loft([ringX(s * .6, -.05, -1, 1.7, .13), ringX(s * 2.6, -.12, -1.9, 1, .09), ringX(s * 4, -.18, -2.5, .55, .06)], W);
      g.loft([ringX(s * 3, -.15, -2.12, .88, .1), ringX(s * 3.35, -.16, -2.27, .8, .095)], BL);
      g.loft([ringZ(-3, s * 4.05, -.18, .1, .1), ringZ(1.6, s * 4.05, -.18, .09, .09)], GM);
      g.loft([ringZ(1.6, s * 4.05, -.18, .065, .065), ringZ(2.1, s * 4.05, -.18, .06, .06)], DK);
    });
    g.loft([ringY(.4, 0, -2.6, .08, 1), ringY(1.5, 0, -3.3, .04, .4)], W);
    g.loft([ringY(1.2, 0, -3.15, .07, .58), ringY(1.52, 0, -3.32, .05, .42)], BL);
    return { geo: g, muzzles: [[4.05, -.18, 2.2], [-4.05, -.18, 2.2]], engines: [[1.05, -.12, -4.15], [-1.05, -.12, -4.15]], radius: 4.2 };
  }

  // Faction B: "Corsair" raider, gunmetal hull, red trim, forward-swept gull wings, one big engine
  function buildCorsair() {
    const g = new Geo();
    const DA = [.15, .16, .2, .75], DB = [.25, .26, .31, .6], RD = [.62, .07, .05, .5], CAN = [.3, .02, .02, 1], DK = [.08, .08, .1, .3], GM = [.3, .31, .36, .75];
    g.loft([ringZ(-2.4, 0, 0, .85, .7, SH.hex), ringZ(-1, 0, .05, 1.15, .88, SH.hex), ringZ(1, 0, .05, 1, .78, SH.hex), ringZ(2.4, 0, 0, .55, .42, SH.hex), ringZ(3.2, 0, -.05, .18, .16, SH.hex)], DA);
    g.loft([ringZ(.9, 0, .62, .42, .1, SH.hex), ringZ(1.8, 0, .55, .34, .2, SH.hex), ringZ(2.6, 0, .32, .14, .06, SH.hex)], CAN);
    g.loft([ringZ(-1.2, 0, 0, 1.17, .9, SH.hex), ringZ(-.9, 0, .02, 1.18, .91, SH.hex)], RD);
    g.loft([ringZ(-3.35, 0, 0, .52, .52), ringZ(-2.95, 0, 0, .7, .7)], DK);
    g.loft([ringZ(-2.95, 0, 0, .7, .7), ringZ(-2, 0, 0, .76, .72), ringZ(-1.4, 0, 0, .5, .5)], DB);
    mirror(s => {
      g.loft([ringX(s * .9, 0, -.6, 1.4, .16), ringX(s * 2.4, .45, .2, .9, .1), ringX(s * 3.9, .25, 1.9, .3, .05)], DA);
      g.loft([ringX(s * 3.25, .33, 1.15, .52, .085), ringX(s * 3.95, .24, 1.98, .3, .06)], RD);
      g.loft([ringX(s * 1.2, -.1, -.9, .8, .1), ringX(s * 2.1, -.75, -1.5, .4, .05)], DB);
      g.loft([ringZ(-.5, s * .42, -.62, .09, .09), ringZ(2.9, s * .42, -.62, .08, .08)], GM);
    });
    g.loft([ringY(.7, 0, -1.4, .1, 1.2), ringY(1.35, 0, -2, .05, .5)], DB);
    return { geo: g, muzzles: [[.42, -.62, 3.05], [-.42, -.62, 3.05]], engines: [[0, 0, -3.45]], radius: 4 };
  }

  function buildChunk() {
    const g = new Geo(), W = [.8, .8, .82, .5];
    const pts = [...Array(4)].map(() => mul(randDir(), rnd(.6, 1)));
    const c = cen(pts);
    g.tri(pts[0], pts[1], pts[2], W, c); g.tri(pts[0], pts[1], pts[3], W, c); g.tri(pts[0], pts[2], pts[3], W, c); g.tri(pts[1], pts[2], pts[3], W, c);
    g.loft([ringZ(-.6, 0, 0, .5, .12, SH.hex), ringZ(.7, .2, 0, .3, .08, SH.hex)], [.35, .36, .4, .6]);
    return { geo: g };
  }

  /* ---------------- shaders ---------------- */
  const VS_SHIP = `attribute vec3 aP;attribute vec3 aN;attribute vec4 aC;
uniform mat4 uVP;uniform mat4 uM;varying vec3 vN;varying vec3 vW;varying vec4 vC;varying vec3 vO;
void main(){vec4 w=uM*vec4(aP,1.);vW=w.xyz;vN=(uM*vec4(aN,0.)).xyz;vC=aC;vO=aP;gl_Position=uVP*w;}`;
  const FS_SHIP = `precision highp float;
varying vec3 vN;varying vec3 vW;varying vec4 vC;varying vec3 vO;
uniform vec3 uCam;uniform vec3 uTint;uniform float uFade;uniform float uFlash;uniform vec4 uBoom;uniform vec3 uBoomCol;uniform float uLines;
void main(){
  vec3 n=normalize(vN);vec3 v=normalize(uCam-vW);if(dot(n,v)<0.)n=-n;
  vec3 base=vC.rgb*uTint;float gloss=vC.a;
  vec3 f=abs(fract(vO*vec3(1.6,2.2,1.15))-.5);
  base*=1.-smoothstep(.465,.495,max(f.x,f.z))*.4*uLines;
  vec3 L=normalize(vec3(-.45,.72,.55));
  float d=max(dot(n,L),0.);
  vec3 h=normalize(L+v);
  float sp=pow(max(dot(n,h),0.),mix(14.,110.,gloss))*gloss*1.6;
  vec3 col=base*(d*vec3(1.,.95,.88)*1.2+vec3(.05,.07,.14));
  col+=base*max(dot(n,normalize(vec3(.35,-.6,-.45))),0.)*vec3(.1,.18,.62);
  col+=sp*vec3(1.,.97,.92);
  float rim=pow(1.-max(dot(n,v),0.),3.);
  col+=rim*vec3(.32,.45,1.)*.5;
  vec3 bl=uBoom.xyz-vW;float bd=length(bl);
  col+=(base+.15)*max(dot(n,bl/max(bd,.001)),0.)*uBoomCol*uBoom.w*1400./(bd*bd+80.);
  col+=uFlash*vec3(1.,.82,.62);
  float z=length(uCam-vW);
  col=mix(col,vec3(.025,.04,.12),smoothstep(110.,520.,z)*.85);
  float a=uFade*(1.-smoothstep(430.,560.,z));
  gl_FragColor=vec4(col*a,a);
}`;
  const VS_FX = `attribute vec3 aP;attribute vec2 aU;attribute vec4 aC;attribute float aS;
uniform mat4 uProj;varying vec2 vU;varying vec4 vC;varying float vS;
void main(){vU=aU;vC=aC;vS=aS;gl_Position=uProj*vec4(aP,1.);}`;
  const FS_FX = `precision mediump float;varying vec2 vU;varying vec4 vC;varying float vS;
void main(){
  float g;float core;
  if(vS<.5){float d=length(vU);g=exp(-d*d*4.5)*(1.-smoothstep(.8,1.,d));core=exp(-d*d*30.);}
  else if(vS<1.5){float x=vU.x;float y=abs(vU.y);float e=1.-smoothstep(.55,1.,y);g=exp(-x*x*4.)*e;core=exp(-x*x*38.)*(1.-smoothstep(.4,.9,y));}
  else{float d=length(vU);g=exp(-pow((d-.76)*7.,2.))*(1.-smoothstep(.94,1.,d));core=0.;}
  gl_FragColor=vec4((vC.rgb*g+vec3(core)*.9)*vC.a,0.);
}`;

  /* ---------------- matrices ---------------- */
  function persp(fovy, asp, n, f) {
    const t = 1 / Math.tan(fovy / 2), m = new Float32Array(16);
    m[0] = t / asp; m[5] = t; m[10] = (f + n) / (n - f); m[11] = -1; m[14] = 2 * f * n / (n - f);
    return m;
  }
  function mul4(a, b) {
    const o = new Float32Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
      o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    }
    return o;
  }

  /* ---------------- the battle ---------------- */
  const SC = 1.7, BOLT = 240, BOX_C = [0, 0, -165], BOX_E = [105, 48, 118];   // SC: ship scale (models are ~8.5 units long)
  const COL = {
    0: { bolt: [.35, .55, 1], eng: [.42, .58, 1], spark: [.6, .75, 1] },
    1: { bolt: [1, .22, .1], eng: [1, .45, .16], spark: [1, .6, .3] }
  };

  function mount(canvas) {
    const gl = canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
    if (!gl) return null;
    const mob = () => innerWidth < 768;

    function prog(vs, fs) {
      const p = gl.createProgram();
      for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
        const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s);
        if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
        gl.attachShader(p, s);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
      const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
      for (let i = 0; i < n; i++) { const nm = gl.getActiveUniform(p, i).name; u[nm] = gl.getUniformLocation(p, nm); }
      const a = {}, na = gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES);
      for (let i = 0; i < na; i++) { const nm = gl.getActiveAttrib(p, i).name; a[nm] = gl.getAttribLocation(p, nm); }
      return { p, u, a };
    }
    const PS = prog(VS_SHIP, FS_SHIP), PF = prog(VS_FX, FS_FX);

    function upload(model) {
      const b = gl.createBuffer(), arr = new Float32Array(model.geo.d);
      gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      model.buf = b; model.count = arr.length / 10;
      return model;
    }
    const MODELS = [upload(buildLancet()), upload(buildCorsair())];
    const CHUNKS = [upload(buildChunk()), upload(buildChunk()), upload(buildChunk())];

    // fx quads (rebuilt every frame in view space)
    const MAXQ = 4000, FV = 10;
    const fxData = new Float32Array(MAXQ * 4 * FV);
    const fxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf); gl.bufferData(gl.ARRAY_BUFFER, fxData.byteLength, gl.DYNAMIC_DRAW);
    const idx = new Uint16Array(MAXQ * 6);
    for (let i = 0; i < MAXQ; i++) idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3], i * 6);
    // 4000 quads × 4 = 16000 vertices: fits in Uint16
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);

    /* ---- state ---- */
    const ships = [], bolts = [], fx = [], debris = [];
    let stars = [];
    const boom = { p: [0, 0, -200], i: 0, c: [1, .55, .25] };
    const cam = { p: [0, 0, 0], F: [0, 0, -1], R: [1, 0, 0], U: [0, 1, 0], fov: 50 * Math.PI / 180, shake: 0 };
    let W = 1, H = 1, proj = null, flybyT = 4;

    function spawn(s, initial) {
      s.dead = false; s.hp = s.f ? 3 : 4; s.flash = 0; s.cool = rnd(.5, 2); s.burstN = 3;
      s.roll = 0; s.barrel = 0; s.target = null; s.retarget = 0; s.wp = null; s.evade = 0;
      s.speed = s.base = rnd(42, 54); s.turn = rnd(1.05, 1.5);
      if (initial) {
        s.pos = [rnd(-90, 90), rnd(-40, 40), rnd(-270, -70)];
        s.fwd = norm([rnd(-1, 1), rnd(-.3, .3), rnd(-1, 1)]);
        s.fade = 1;
      } else {
        s.pos = [rnd(-120, 120), rnd(-45, 45), rnd(-400, -360)];
        s.fwd = norm(sub([rnd(-40, 40), rnd(-15, 15), -200], s.pos));
        s.fade = 0;
      }
      s.baseUp = norm(sub([0, 1, 0], mul(s.fwd, s.fwd[1])));
      s.up = s.baseUp; s.right = cross(s.up, s.fwd);
    }
    function makeFleet() {
      ships.length = 0;
      const n = mob() ? 3 : 5;
      for (let f = 0; f < 2; f++) for (let i = 0; i < n; i++) { const s = { f, m: MODELS[f] }; spawn(s, true); ships.push(s); }
      stars = [...Array(mob() ? 220 : 420)].map(() => { const d = randDir(); return { p: mul(d, 1400), s: rnd(1.4, 3.6), c: Math.random() < .2 ? [.75, .82, 1] : [1, 1, 1], i: rnd(.25, .8), tw: rnd(0, 6) }; });
    }

    /* ---- fx particles ---- */
    function puff(o) { if (fx.length < 1400) fx.push(Object.assign({ t: 0, v: [0, 0, 0], drag: 0, s0: 1, s1: 1, c0: [1, 1, 1], c1: null, i: 1, shape: 0, stretch: 0 }, o)); }
    function sparks(p, n, col, spd, base) {
      for (let k = 0; k < n; k++) {
        const v = add(mul(randDir(), rnd(spd * .3, spd)), base || [0, 0, 0]);
        puff({ p: p.slice(), v, drag: 2.2, life: rnd(.35, .9), s0: rnd(.18, .3), s1: .05, c0: [1, .95, .85], c1: col, i: rnd(1.2, 2), shape: 1, stretch: .045 });
      }
    }
    function explode(s) {
      s.dead = true; s.respawn = rnd(2.5, 4.5);
      const p = s.pos, carry = mul(s.fwd, s.speed * .35);
      const hot = s.f ? [1, .45, .15] : [.55, .65, 1];
      puff({ p: p.slice(), life: .22, s0: 5, s1: 16, c0: [1, .9, .75], i: 1.3 });
      for (let k = 0; k < 12; k++) {
        puff({ p: madd(p, randDir(), rnd(0, 3)), v: add(carry, mul(randDir(), rnd(2, 9))), drag: 1.2, life: rnd(.7, 1.5), s0: rnd(3, 6), s1: rnd(12, 22), c0: [1, .7, .32], c1: [.5, .08, .02], i: rnd(.5, .8) });
      }
      for (let k = 0; k < 5; k++) puff({ p: madd(p, randDir(), rnd(0, 2)), v: mul(randDir(), rnd(1, 4)), drag: 1, life: rnd(.4, .7), s0: 4, s1: 10, c0: hot, c1: [.2, .05, .02], i: 1.2 });
      sparks(p, mob() ? 24 : 46, [1, .5, .15], 95, carry);
      puff({ p: p.slice(), life: .7, s0: 3, s1: 46, c0: [.7, .78, 1], c1: [.3, .35, .8], i: .45, shape: 2 });
      for (let k = 0; k < (mob() ? 5 : 9); k++) {
        debris.push({ m: CHUNKS[k % 3], p: madd(p, randDir(), rnd(0, 2)), v: add(carry, mul(randDir(), rnd(8, 30))), ax: randDir(), a: rnd(0, 6), w: rnd(2, 9),
          sc: rnd(.35, 1), life: rnd(2.2, 3.6), t: 0, tint: s.f ? [.45, .46, .52] : [1.05, 1.08, 1.15], ember: Math.random() < .7 });
      }
      boom.p = p.slice(); boom.i = 1; boom.c = [1, .55, .25];
      const dc = len(p);
      cam.shake = Math.max(cam.shake, clamp(0, 1, (170 - dc) / 170) * .9);
      const S = Snd(); if (S.boom) S.boom(clamp(.08, 1, 1 - dc / 520));
    }
    function hit(s, at, dmg, col) {
      s.hp -= dmg; s.flash = 1;
      sparks(at, 9, col, 45, mul(s.fwd, s.speed * .5));
      puff({ p: at.slice(), life: .18, s0: 3, s1: 7, c0: [1, .92, .8], i: 1.6 });
      if (s.hp <= 0) explode(s);
      else if (Math.random() < .6) { s.evade = rnd(.8, 1.6); s.barrel = Math.random() < .5 ? Math.PI * 2 * (Math.random() < .5 ? 1 : -1) : 0; }
    }
    function fire(s) {
      const sc = SC;
      s.m.muzzles.forEach((m, k) => {
        if (s.f === 1 && (s.burstN + k) % 2) return;               // raiders alternate guns
        const w = add(add(add(s.pos, mul(s.right, m[0] * sc)), mul(s.up, m[1] * sc)), mul(s.fwd, m[2] * sc));
        const dir = norm(add(s.fwd, mul(randDir(), .012)));
        bolts.push({ p: w, pp: w.slice(), v: add(mul(dir, BOLT), mul(s.fwd, s.speed)), life: 1.3, f: s.f, dmg: 1, len: 7, w: .32 });
        puff({ p: w, v: mul(s.fwd, s.speed), life: .07, s0: 1.6, s1: 2.4, c0: COL[s.f].bolt, i: 1.6 });
      });
      s.burstN--;
      s.cool = s.burstN > 0 ? (s.f ? .11 : .085) : rnd(.9, 1.9);
      if (s.burstN <= 0) s.burstN = 2 + (Math.random() * 3 | 0);
      const S = Snd(), dc = len(s.pos);
      if (S.laser && dc < 260) S.laser(clamp(0, .55, (260 - dc) / 400), clamp(-1, 1, s.pos[0] / 90), s.f);
    }

    /* ---- simulation ---- */
    function step(dt) {
      flybyT -= dt;
      if (flybyT <= 0) {                                            // now and then a pair screams past the lens
        flybyT = rnd(6, 10);
        const live = ships.filter(s => !s.dead && s.target && !s.target.dead && s.pos[2] < -120);
        if (live.length) {
          const s = live[Math.random() * live.length | 0];
          s.target.wp = [rnd(-26, 26) || 14, rnd(-9, 9), rnd(-40, -30)]; s.target.wpT = 3.5;
        }
      }
      for (const s of ships) {
        if (s.dead) { s.respawn -= dt; if (s.respawn <= 0) spawn(s, false); continue; }
        s.fade = Math.min(1, s.fade + dt * .7);
        s.flash = Math.max(0, s.flash - dt * 5);
        s.retarget -= dt; s.evade -= dt; s.cool -= dt;
        if (!s.target || s.target.dead || s.retarget <= 0) {
          const foes = ships.filter(o => o.f !== s.f && !o.dead).sort((a, b) => len(sub(a.pos, s.pos)) - len(sub(b.pos, s.pos)));
          s.target = foes.length ? foes[Math.min(foes.length - 1, Math.random() * 2.2 | 0)] : null;
          s.retarget = rnd(4, 8);
        }
        let des = s.fwd, dist = 999;
        const T = s.target;
        if (s.wp) {
          des = norm(sub(s.wp, s.pos)); s.wpT -= dt;
          if (s.wpT <= 0 || len(sub(s.wp, s.pos)) < 14) s.wp = null;
        } else if (T) {
          const to = sub(T.pos, s.pos); dist = len(to);
          const lead = madd(T.pos, T.fwd, T.speed * clamp(0, 1.2, dist / BOLT));
          des = norm(sub(lead, s.pos));
          if (dist < 34 && dot(s.fwd, to) > 0) { s.evade = rnd(.6, 1.2); }   // overshoot: break off
        }
        if (s.evade > 0 && !s.wp) {
          if (!s.jink || Math.random() < dt * 2) s.jink = norm(add(randDir(), [0, 0, 0]));
          des = norm(add(mul(s.fwd, .6), s.jink));
        }
        // stay in the arena, keep off the lens, keep spacing from wingmates
        const d = sub(s.pos, BOX_C);
        const push = [0, 0, 0];
        for (let a = 0; a < 3; a++) { const ex = Math.abs(d[a]) - BOX_E[a]; if (ex > 0) push[a] = -Math.sign(d[a]) * ex / BOX_E[a] * 3; }
        if (!s.wp && s.pos[2] > -38) push[2] -= (s.pos[2] + 38) / 8;
        if (s.wp === null && s.pos[2] > -24) push[2] -= 2;
        for (const o of ships) if (o !== s && !o.dead) { const r = sub(s.pos, o.pos), l = len(r); if (l < 20) { const k = (20 - l) / 20; push[0] += r[0] / l * k; push[1] += r[1] / l * k; push[2] += r[2] / l * k; } }
        des = norm(add(des, push));
        // turn toward desired at a limited rate, bank into the turn
        const c = clamp(-1, 1, dot(s.fwd, des)), ang = Math.acos(c);
        const stepA = Math.min(ang, s.turn * (s.evade > 0 ? 1.35 : 1) * dt);
        let side = 0;
        if (ang > 1e-4) {
          const perp = norm(sub(des, mul(s.fwd, c)));
          s.fwd = norm(add(mul(s.fwd, Math.cos(stepA)), mul(perp, Math.sin(stepA))));
          side = dot(perp, s.right) * (stepA / dt) / s.turn;
        }
        const rollT = clamp(-1.25, 1.25, -side * 1.15);
        s.roll += (rollT - s.roll) * Math.min(1, dt * 3.2);
        if (s.barrel) { const r = Math.sign(s.barrel) * Math.min(Math.abs(s.barrel), dt * 7.5); s.roll += r; s.barrel -= r; if (Math.abs(s.barrel) < 1e-3) { s.barrel = 0; s.roll = ((s.roll + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; } }
        let bu = sub(s.baseUp, mul(s.fwd, dot(s.baseUp, s.fwd)));
        const wu = sub([0, 1, 0], mul(s.fwd, s.fwd[1]));
        if (len(wu) > .2) bu = add(mul(norm(bu), 1 - dt * .6), mul(norm(wu), dt * .6));
        s.baseUp = norm(sub(bu, mul(s.fwd, dot(bu, s.fwd))));
        s.up = rotAround(s.baseUp, s.fwd, s.roll);
        s.right = cross(s.up, s.fwd);
        const want = s.wp ? s.base * 1.45 : T && dist > 90 ? s.base * 1.25 : s.base;
        s.speed += (want - s.speed) * Math.min(1, dt * .8);
        s.pos = madd(s.pos, s.fwd, s.speed * dt);
        if (T && !T.dead && s.cool <= 0 && dist < 175 && s.fade > .6) {
          if (dot(s.fwd, norm(sub(T.pos, s.pos))) > .982) fire(s); else if (s.cool < -.4) s.cool = 0;
        }
      }
      // bolts
      for (let i = bolts.length - 1; i >= 0; i--) {
        const b = bolts[i];
        b.pp = b.p; b.p = madd(b.p, b.v, dt); b.life -= dt;
        let gone = b.life <= 0;
        if (!gone) for (const s of ships) {
          if (s.dead || s.f === b.f || s.fade < .5) continue;
          const ab = sub(b.p, b.pp), t = clamp(0, 1, dot(sub(s.pos, b.pp), ab) / Math.max(dot(ab, ab), 1e-6));
          const q = madd(b.pp, ab, t);
          if (len(sub(s.pos, q)) < s.m.radius * SC * (b.player ? 1.6 : .8)) { hit(s, q, b.dmg, COL[b.f].spark); gone = true; break; }
        }
        if (gone) bolts.splice(i, 1);
      }
      // particles & debris
      for (let i = fx.length - 1; i >= 0; i--) {
        const p = fx[i]; p.t += dt;
        if (p.t >= p.life) { fx.splice(i, 1); continue; }
        if (p.drag) p.v = mul(p.v, Math.exp(-p.drag * dt));
        p.p = madd(p.p, p.v, dt);
      }
      for (let i = debris.length - 1; i >= 0; i--) {
        const d = debris[i]; d.t += dt;
        if (d.t >= d.life) { debris.splice(i, 1); continue; }
        d.v = mul(d.v, Math.exp(-.25 * dt)); d.p = madd(d.p, d.v, dt); d.a += d.w * dt;
        if (d.ember && Math.random() < dt * 30) puff({ p: d.p.slice(), v: mul(d.v, .1), life: rnd(.3, .6), s0: d.sc * 1.6, s1: .2, c0: [1, .6, .2], c1: [.4, .06, .02], i: (1 - d.t / d.life) * 1.2 });
      }
      boom.i *= Math.exp(-dt * 5.5);
      cam.shake *= Math.exp(-dt * 4.5);
    }

    /* ---- rendering ---- */
    let nq = 0;
    function quad(c0, c1, c2, c3, col, a, shape) {
      if (nq >= MAXQ) return;
      const o = nq * 4 * FV;
      const U = [[-1, -1], [1, -1], [1, 1], [-1, 1]], C = [c0, c1, c2, c3];
      for (let k = 0; k < 4; k++) {
        const j = o + k * FV;
        fxData[j] = C[k][0]; fxData[j + 1] = C[k][1]; fxData[j + 2] = C[k][2];
        fxData[j + 3] = U[k][0]; fxData[j + 4] = U[k][1];
        fxData[j + 5] = col[0]; fxData[j + 6] = col[1]; fxData[j + 7] = col[2]; fxData[j + 8] = a; fxData[j + 9] = shape;
      }
      nq++;
    }
    const toView = p => { const r = sub(p, cam.p); return [dot(r, cam.R), dot(r, cam.U), -dot(r, cam.F)]; };
    function sprite(p, size, col, a, shape = 0) {
      const v = toView(p);
      if (v[2] > -1) return;
      quad([v[0] - size, v[1] - size, v[2]], [v[0] + size, v[1] - size, v[2]], [v[0] + size, v[1] + size, v[2]], [v[0] - size, v[1] + size, v[2]], col, a, shape);
    }
    function streak(p0, p1, w, col, a) {
      let A = toView(p0), B = toView(p1);
      const NEAR = -1.2;
      if (A[2] > NEAR && B[2] > NEAR) return;
      if (A[2] > NEAR) A = lerp3(B, A, (B[2] - NEAR) / (B[2] - A[2]));
      if (B[2] > NEAR) B = lerp3(A, B, (A[2] - NEAR) / (A[2] - B[2]));
      const dir = sub(B, A), dl = len(dir);
      if (dl < 1e-4) return;
      const dn = mul(dir, 1 / dl), side = mul(norm(cross(dn, lerp3(A, B, .5))), w);
      const a0 = madd(A, dn, -w), b0 = madd(B, dn, w);
      // uv: x across (-1..1), y along (-1..1)
      quad(sub(a0, side), add(a0, side), add(b0, side), sub(b0, side), col, a, 1);   // uv.x across, uv.y along
    }

    function modelMatrix(pos, right, up, fwd, sc) {
      return new Float32Array([right[0] * sc, right[1] * sc, right[2] * sc, 0, up[0] * sc, up[1] * sc, up[2] * sc, 0, fwd[0] * sc, fwd[1] * sc, fwd[2] * sc, 0, pos[0], pos[1], pos[2], 1]);
    }

    function resize() {
      const dpr = Math.min(devicePixelRatio || 1, mob() ? 1.25 : 1.5);
      const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      }
      W = w; H = h;
      cam.fov = (mob() ? 62 : 50) * Math.PI / 180;
      proj = persp(cam.fov, W / H, .8, 2000);
    }

    function render(t, P) {
      // camera: the pointer tilts your view of the fight; explosions nearby shake it
      const yaw = (P ? P.x : 0) * .17 + Math.sin(t * .07) * .05, pitch = (P ? P.y : 0) * .1 + Math.sin(t * .053) * .03;
      cam.F = norm([Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)]);
      cam.R = norm(cross(cam.F, [0, 1, 0])); cam.U = cross(cam.R, cam.F);
      const sh = cam.shake * cam.shake * 1.6;
      cam.p = [rnd(-sh, sh), rnd(-sh, sh), 0];
      const view = new Float32Array([cam.R[0], cam.U[0], -cam.F[0], 0, cam.R[1], cam.U[1], -cam.F[1], 0, cam.R[2], cam.U[2], -cam.F[2], 0,
        -dot(cam.R, cam.p), -dot(cam.U, cam.p), dot(cam.F, cam.p), 1]);
      const VP = mul4(proj, view);

      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      // ships + debris
      gl.useProgram(PS.p);
      const u = PS.u, a = PS.a;
      gl.uniformMatrix4fv(u.uVP, false, VP);
      gl.uniform3fv(u.uCam, cam.p);
      gl.uniform4f(u.uBoom, boom.p[0], boom.p[1], boom.p[2], boom.i);
      gl.uniform3fv(u.uBoomCol, boom.c);
      gl.enableVertexAttribArray(a.aP); gl.enableVertexAttribArray(a.aN); gl.enableVertexAttribArray(a.aC);
      let bound = null;
      const draw = (m, M, tint, fade, flash, lines) => {
        if (bound !== m) {
          gl.bindBuffer(gl.ARRAY_BUFFER, m.buf);
          gl.vertexAttribPointer(a.aP, 3, gl.FLOAT, false, 40, 0);
          gl.vertexAttribPointer(a.aN, 3, gl.FLOAT, false, 40, 12);
          gl.vertexAttribPointer(a.aC, 4, gl.FLOAT, false, 40, 24);
          bound = m;
        }
        gl.uniformMatrix4fv(u.uM, false, M);
        gl.uniform3fv(u.uTint, tint); gl.uniform1f(u.uFade, fade); gl.uniform1f(u.uFlash, flash); gl.uniform1f(u.uLines, lines);
        gl.drawArrays(gl.TRIANGLES, 0, m.count);
      };
      const ONE = [1, 1, 1];
      for (const s of ships) if (!s.dead) draw(s.m, modelMatrix(s.pos, s.right, s.up, s.fwd, SC), ONE, s.fade, s.flash * .9, 1);
      for (const d of debris) {
        const k = norm(d.ax), x = rotAround([1, 0, 0], k, d.a), y = rotAround([0, 1, 0], k, d.a), z = rotAround([0, 0, 1], k, d.a);
        const heat = Math.max(0, 1 - d.t * 1.4);
        draw(d.m, modelMatrix(d.p, x, y, z, d.sc), d.tint, clamp(0, 1, (d.life - d.t) / .6), heat * .6, 0);
      }
      gl.disableVertexAttribArray(a.aN);

      // glows: stars, engines, bolts, explosions (additive, depth-tested so hulls hide what's behind them)
      nq = 0;
      for (const st of stars) sprite(st.p, st.s, st.c, st.i * (.75 + .25 * Math.sin(t * 1.3 + st.tw)));
      for (const s of ships) {
        if (s.dead) continue;
        const c = COL[s.f].eng, big = (s.f ? 1.55 : 1) * SC, fl = rnd(.9, 1.1), thr = s.speed / s.base;
        for (const e of s.m.engines) {
          const w = add(add(add(s.pos, mul(s.right, e[0] * SC)), mul(s.up, e[1] * SC)), mul(s.fwd, e[2] * SC));
          sprite(w, 1.25 * big * fl, c, 1.4 * s.fade);
          sprite(w, (s.f ? 2.9 : 4.2) * big, c, (s.f ? .2 : .28) * s.fade);
          streak(w, madd(w, s.fwd, -3.4 * big * thr * fl), .55 * big, c, .75 * s.fade);
        }
      }
      for (const b of bolts) {
        const dir = norm(b.v);
        streak(madd(b.p, dir, -b.len), b.p, b.w, COL[b.f].bolt, b.player ? 2.4 : 1.9);
      }
      for (const p of fx) {
        const k = p.t / p.life, e = 1 - k;
        const col = p.c1 ? lerp3(p.c0, p.c1, Math.min(1, k * 1.4)) : p.c0;
        const size = p.s0 + (p.s1 - p.s0) * (1 - e * e);
        const int = p.i * (p.shape === 2 ? e : e * e * (3 - 2 * e) * (k < .08 ? k / .08 : 1));
        if (p.shape === 1) streak(madd(p.p, p.v, -p.stretch), p.p, size, col, int);
        else sprite(p.p, size, col, int, p.shape);
      }
      if (nq) {
        gl.useProgram(PF.p);
        gl.uniformMatrix4fv(PF.u.uProj, false, proj);
        gl.bindBuffer(gl.ARRAY_BUFFER, fxBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, fxData.subarray(0, nq * 4 * FV));
        const A = PF.a;
        gl.enableVertexAttribArray(A.aP); gl.enableVertexAttribArray(A.aU); gl.enableVertexAttribArray(A.aC); gl.enableVertexAttribArray(A.aS);
        gl.vertexAttribPointer(A.aP, 3, gl.FLOAT, false, FV * 4, 0);
        gl.vertexAttribPointer(A.aU, 2, gl.FLOAT, false, FV * 4, 12);
        gl.vertexAttribPointer(A.aC, 4, gl.FLOAT, false, FV * 4, 20);
        gl.vertexAttribPointer(A.aS, 1, gl.FLOAT, false, FV * 4, 36);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
        gl.depthMask(false); gl.blendFunc(gl.ONE, gl.ONE);
        gl.drawElements(gl.TRIANGLES, nq * 6, gl.UNSIGNED_SHORT, 0);
        gl.disableVertexAttribArray(A.aU); gl.disableVertexAttribArray(A.aS);
      }
    }

    /* ---- public ---- */
    resize();
    makeFleet();
    for (let i = 0; i < 150; i++) step(1 / 30);     // the fight is already underway when you arrive
    let last = 0, wasOn = false;
    addEventListener('resize', resize);

    return {
      debug: () => ({ ships, cam, step, render, explode }),
      frame(tSec, P, on) {
        if (!on) { wasOn = false; return; }
        if (!wasOn) { wasOn = true; last = tSec; resize(); }
        let dt = Math.min(.05, Math.max(0, tSec - last)); last = tSec;
        if (dt > 0) { const n = dt > .034 ? 2 : 1; for (let i = 0; i < n; i++) step(dt / n); }
        render(tSec, P);
      },
      // a volley from just below the lens toward the clicked point; snaps to a raider near the aim line
      fire(cx, cy) {
        if (!proj) return;
        const x = (cx / W) * 2 - 1, y = 1 - (cy / H) * 2, th = Math.tan(cam.fov / 2);
        const ray = norm(add(add(cam.F, mul(cam.R, x * th * W / H)), mul(cam.U, y * th)));
        let aim = madd(cam.p, ray, 260), best = Math.cos(7 * Math.PI / 180);
        for (const s of ships) {
          if (s.dead || s.f !== 1) continue;
          const to = sub(s.pos, cam.p), c = dot(norm(to), ray);
          if (c > best) { best = c; const d = len(to); aim = madd(s.pos, s.fwd, s.speed * d / 340); }
        }
        [-1, 1].forEach((sd, k) => {
          setTimeout(() => {
            const o = add(add(add(cam.p, mul(cam.R, sd * 6.2)), mul(cam.U, -3.6)), mul(cam.F, 8));
            const v = mul(norm(sub(aim, o)), 340);
            bolts.push({ p: o, pp: o.slice(), v, life: 1.4, f: 0, dmg: 2, len: 9, w: .5, player: true });
            puff({ p: madd(o, v, .012), life: .09, s0: 2.2, s1: 3.6, c0: [.5, .68, 1], i: 2 });
          }, k * 70);
        });
        const S = Snd(); if (S.laser) { S.laser(.9, -.4, 0); setTimeout(() => S.laser(.9, .4, 0), 70); }
      }
    };
  }

  window.WebloxBattle = { mount(canvas) { try { return mount(canvas); } catch (e) { console.warn('battle disabled:', e); return null; } } };
})();
