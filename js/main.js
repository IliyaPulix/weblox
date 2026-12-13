/* =========================================================
   WEBLOX — motion engine
   The stage never moves. Scroll drives one master timeline
   (scrubbed + smoothed), so every scroll plays an event in place.
   Physical layer on top: a weighted, lit 3D cube, floating UI
   in depth layers, a lens-like depth of field in the work flight,
   cursor ink, particle push, press-and-hold gravity, letter physics.
   ========================================================= */
(() => {
  'use strict';
  gsap.registerPlugin(ScrollTrigger);

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from(c.querySelectorAll(s));
  const root = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const isMobile = () => innerWidth < 768;
  const clamp = gsap.utils.clamp;
  const RAD = Math.PI / 180;
  const Snd = window.WebloxSound || { tick() {}, chime() {}, burst() {}, motion() {}, toggle() { return false; } };

  if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
  window.scrollTo(0, 0);
  gsap.config({ force3D: true });
  ScrollTrigger.config({ ignoreMobileResize: true });
  if (!fine || reduce) root.classList.add('no-hold');

  /* ---------------------------------------------------------
     WebGL state — every value here is tweened by GSAP
     --------------------------------------------------------- */
  const G = {
    bg: 1, glow: 0, glowX: 0, glowY: 0, glowFall: 2.4,
    alpha: 0, wA: 0, wB: 1, wC: 0, wD: 0, wE: 0,
    offX: 0, offY: 0, offZ: 0, scale: 1, rot: 0, tilt: .3, flow: 0,
    turb: reduce ? .2 : 1, lime: .45, size: 1,
    push: reduce ? 0 : 1, hold: 0, burst: 0, vel: 0
  };
  const gl = window.WebloxGL ? WebloxGL.init($('#gl'), G, { count: isMobile() ? 8000 : 22000, reduce, maxDpr: isMobile() ? 1.25 : 1.5 }) : null;
  if (!gl) root.classList.add('no-gl');
  const worldPerPx = () => (2 * WebloxGL.CAM * Math.tan(WebloxGL.FOV / 2)) / innerHeight;

  /* ---------------------------------------------------------
     Pointer (raw + smoothed) and the ink-trail input
     --------------------------------------------------------- */
  const P = { x: 0, y: 0, tx: 0, ty: 0, cx: innerWidth / 2, cy: innerHeight / 2, ux: .5, uy: .5, lux: .5, luy: .5 };
  const inp = { x: 0, y: 0, ux: .5, uy: .5, vx: 0, vy: 0, splat: 0, radius: .0016 };
  function onMove(cx, cy) {
    P.cx = cx; P.cy = cy;
    P.tx = (cx / innerWidth) * 2 - 1; P.ty = -((cy / innerHeight) * 2 - 1);
    P.ux = cx / innerWidth; P.uy = 1 - cy / innerHeight;
  }
  addEventListener('pointermove', e => onMove(e.clientX, e.clientY), { passive: true });
  addEventListener('touchmove', e => { const t = e.touches[0]; if (t) onMove(t.clientX, t.clientY); }, { passive: true });

  /* ---------------------------------------------------------
     Press & hold: gravity well → release: burst
     --------------------------------------------------------- */
  const cursor = $('.cursor'), crProg = $('.cr-prog'), cursorLabel = $('.cursor-label');
  let holding = false;
  addEventListener('pointerdown', e => {
    if (reduce || e.pointerType !== 'mouse' || e.button !== 0) return;
    if (e.clientX >= root.clientWidth) return; // scrollbar
    if (e.target.closest('a, button, .nav, .menu')) return;
    holding = true;
    cursor.classList.add('is-hold');
  });
  function release() {
    if (!holding) return;
    holding = false;
    cursor.classList.remove('is-hold');
    if (G.hold > .12) { G.burst = Math.max(G.burst, G.hold * 1.15); Snd.burst(G.hold); }
  }
  addEventListener('pointerup', release);
  addEventListener('blur', release);

  /* ---------------------------------------------------------
     Letter physics — characters lift, lean and light up near the cursor
     --------------------------------------------------------- */
  function splitChars(rootEl) {
    const walk = node => {
      Array.from(node.childNodes).forEach(n => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach(part => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); return; }
            const w = document.createElement('span'); w.className = 'wd'; w.setAttribute('aria-hidden', 'true');
            Array.from(part).forEach(c => { const s = document.createElement('span'); s.className = 'ch'; s.textContent = c; w.appendChild(s); });
            frag.appendChild(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1) walk(n);
      });
    };
    walk(rootEl);
    return $$('.ch', rootEl);
  }
  function makeProx(h) {
    const chars = splitChars(h);
    return { h, chars, serif: chars.map(c => !!c.closest('.serif')), f: new Float32Array(chars.length), pos: [], fs: 100, frame: 0, live: false };
  }
  const proxHero = makeProx($('.hero-title'));
  const proxContact = makeProx($('.ct-title'));
  function runProx(px, active) {
    if (reduce || !fine) return;
    if (!active && !px.live) return;
    px.frame++;
    if (px.frame % 6 === 1 || !px.pos.length) {
      px.fs = parseFloat(getComputedStyle(px.h).fontSize);
      px.pos = px.chars.map((c, i) => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2 + px.f[i] * .16 * px.fs]; });
    }
    const R = px.fs * 1.5;
    let any = false;
    for (let i = 0; i < px.chars.length; i++) {
      const [x, y] = px.pos[i];
      const d = Math.hypot(x - P.cx, y - P.cy);
      let t = active ? Math.max(0, 1 - d / R) : 0;
      t = t * t * (3 - 2 * t);
      const prev = px.f[i];
      const f = prev + (t - prev) * .14;
      px.f[i] = f < .0005 ? 0 : f;
      if (Math.abs(px.f[i] - prev) > .0004 || (prev && !px.f[i])) {
        const c = px.chars[i], lean = x < P.cx ? -1 : 1;
        c.style.transform = px.f[i] ? `translate3d(0,${(-px.f[i] * .16).toFixed(3)}em,0) rotate(${(lean * px.f[i] * 5).toFixed(2)}deg)` : '';
        if (px.serif[i]) c.style.fontVariationSettings = `'wght' ${Math.round(300 + px.f[i] * 520)}`;
        else c.style.setProperty('--f', px.f[i].toFixed(3));
      }
      if (px.f[i]) any = true;
    }
    px.live = any;
  }

  /* ---------------------------------------------------------
     THE CUBE — 4 card faces around a vertical axis.
     5 cards: the brand card and "SEO" share face 0 and swap
     while that face is turned away from the camera.
     --------------------------------------------------------- */
  const deckEl = $('.deck'), cubeEl = $('.cube'), shadowEl = $('.deck-shadow');
  const cards = $$('.cube .card');
  const lights = cards.map(c => $('.card-light', c)), sheens = cards.map(c => $('.card-sheen', c)), inners = cards.map(c => $('.card-inner', c));
  const capTop = $('.cap-top'), capBot = $('.cap-bot');
  const mbNode = $('#mblur feGaussianBlur');
  const SLOT = [0, 1, 2, 3, 0];
  const PERSP = 1400;   // matches .deck { perspective }
  const LIGHT = 24;     // key light, degrees to the right of the camera
  const D = { ang: 0, idle: 1, tilt: 0, expand: 0, reveal: 0 };      // driven by timelines
  // the hero card: k 0 = full-screen card, 1 = shrunk onto the cube's front face; full 1 = whole screen again
  const HC = { k: 0, full: 0, rx: 0, ry: 0, rz: 0 };
  const S = { a: 0, v: 0, tx: 0 };                         // physical state (spring)
  let cw = 0, ch = 0, half = 0, cardRad = 16, lastActive = -1, mbOn = -1;
  let faceZ = 0;   // faces sit a little off the box, so there is open space at every edge

  let revealOn = -1;
  function placeFaces() {
    const r = D.reveal;
    if (r === revealOn) return;
    revealOn = r;
    cards.forEach((c, i) => {
      const side = SLOT[i] !== 0;
      const z = side ? half * .12 + (faceZ - half * .12) * r : faceZ;
      c.style.transform = `rotateY(${SLOT[i] * 90}deg) translateZ(${z.toFixed(1)}px)`;
      if (side) c.style.opacity = Math.min(1, r * 1.6).toFixed(3);
    });
  }
  function layoutCube() {
    cw = deckEl.offsetWidth; ch = deckEl.offsetHeight; half = cw / 2; faceZ = half + cw * .13;
    revealOn = -1; placeFaces();
    capTop.style.transform = `translateY(${-ch / 2}px) rotateX(90deg)`;
    capBot.style.transform = `translateY(${ch / 2}px) rotateX(-90deg)`;
    cardRad = parseFloat(getComputedStyle(cards[0]).borderTopLeftRadius) || 16;
  }
  layoutCube();

  function renderCube(tsec, dt) {
    placeFaces();
    if (gsap.getProperty(deckEl, 'autoAlpha') < .005) return;
    const e = D.expand;
    // where the cube wants to be: the scroll angle plus a touch of cursor pull.
    // In the hero it lies flat in the card; once on paper it sits a few degrees off-axis so it reads as a box.
    const target = D.ang - 26 * Math.sin(Math.PI * D.reveal) + D.idle * P.x * 4 * (1 - HC.k) + (1 - D.idle) * (1 - e) * (P.x * 6 - 7);
    if (reduce) { S.a = target; S.v = 0; }
    else {
      // damped spring: the cube has weight, overshoots a hair and settles
      S.v += (target - S.a) * .085 * dt;
      S.v *= Math.pow(.68, dt);
      S.a += S.v * dt;
    }
    const tiltT = (5 - P.y * 6) * D.tilt * (1 - e);
    S.tx += (tiltT - S.tx) * (reduce ? 1 : 1 - Math.pow(.9, dt));

    // portal: the camera flies into the front face until it fills the screen
    const F = Math.max(innerWidth / cw, innerHeight / ch) * 1.2;
    const Z = PERSP * (1 - 1 / (1 + (F - 1) * e));
    cubeEl.style.transform = `${heroTurn} translate3d(0,0,${(Z - faceZ).toFixed(1)}px) rotateX(${S.tx.toFixed(2)}deg) rotateY(${(-S.a).toFixed(3)}deg)`;

    // horizontal motion blur while the cube spins fast
    let mb = reduce || isMobile() ? 0 : clamp(0, 4.5, (Math.abs(S.v) - .8) * .75);
    mb = Math.round(mb * 2) / 2;
    if (mb !== mbOn) {
      mbOn = mb;
      mbNode.setAttribute('stdDeviation', `${mb} 0`);
      inners.forEach(n => { n.style.filter = mb ? 'url(#mblur)' : ''; });
    }

    // light every face from one key light: diffuse falloff + a specular band that slides as it turns
    const swap = S.a >= 180;
    const fade = (1 - clamp(0, 1, e * 3)).toFixed(3);
    for (let i = 0; i < cards.length; i++) {
      const own = i === 0 ? !swap : i === 4 ? swap : true;
      const phi = ((SLOT[i] * 90 - S.a) % 360 + 540) % 360 - 180;
      const vis = own && Math.abs(phi) < 172 && (SLOT[i] === 0 || D.reveal > .002);   // one flat card until the reveal
      if (cards[i]._vis !== vis) { cards[i]._vis = vis; cards[i].style.visibility = vis ? 'visible' : 'hidden'; }
      if (!vis) continue;
      const diff = Math.max(0, Math.cos((phi - LIGHT) * RAD));
      lights[i].style.opacity = (Math.abs(phi) > 90 ? .82 : (1 - (.26 + .74 * diff)) * .96).toFixed(3);
      const spec = Math.pow(Math.max(0, Math.cos((phi - LIGHT * .5) * RAD)), 12);
      sheens[i].style.opacity = (.06 + spec * .5).toFixed(3);
      sheens[i].style.backgroundPosition = `${(50 + (phi - LIGHT * .5) * 1.5 - P.x * 8).toFixed(1)}% 0`;
      inners[i].style.opacity = fade;
    }

    // contact shadow follows the cube's footprint
    const foot = Math.abs(Math.cos(S.a * RAD)) + Math.abs(Math.sin(S.a * RAD));
    shadowEl.style.transform = `scaleX(${(foot * .85).toFixed(3)})`;
    shadowEl.style.opacity = ((1 - e) * HC.k * (1 - HC.full)).toFixed(3);

    const active = D.idle > .5 ? 0 : clamp(0, 4, Math.round(D.ang / 90));
    if (active !== lastActive) { lastActive = active; if (tl && active) Snd.tick(); }
  }

  /* ---------------------------------------------------------
     HERO CARD — the WebGL world is shown as one big card on paper.
     On scroll the card (canvas + hero copy) turns in 3D and shrinks
     exactly onto the cube's front face; the cube then takes over.
     --------------------------------------------------------- */
  const glEl = $('#gl'), fallbackEl = $('.bg-fallback'), heroEl = $('.hero');
  let heroTurn = '', hcClip = '', hcTf = '', hcHidden = false, isLight = false;
  function applyHeroCard() {
    const W = innerWidth, H = innerHeight, k = HC.k, f = HC.full;
    const m = isMobile() ? 8 : 12, r0 = isMobile() ? 20 : 28;
    const iy = (H - ch) / 2, ix = (W - cw) / 2;
    const lerp = (a, b, t) => a + (b - a) * t;
    const top = lerp(lerp(m, iy, k), 0, f), side = lerp(lerp(m, ix, k), 0, f), rad = lerp(lerp(r0, cardRad, k), 0, f);
    const clip = `inset(${top.toFixed(1)}px ${side.toFixed(1)}px ${top.toFixed(1)}px ${side.toFixed(1)}px round ${rad.toFixed(1)}px)`;
    // one smooth arc: the card lifts into a gentle turn mid-way and lands flat on the face
    const arc = Math.sin(Math.PI * k) * (1 - f);
    const rot = `rotateX(${(7 * arc).toFixed(2)}deg) rotateY(${(-13 * arc).toFixed(2)}deg) rotateZ(${(-8 * arc).toFixed(2)}deg)`;
    heroTurn = rot;
    const tf = `perspective(${PERSP}px) ${rot}`;
    if (clip !== hcClip) { hcClip = clip; glEl.style.clipPath = fallbackEl.style.clipPath = heroEl.style.clipPath = clip; }
    if (tf !== hcTf) { hcTf = tf; glEl.style.transform = fallbackEl.style.transform = tf; heroEl.style.transform = tf; }
    // once the card sits on the face, the cube covers it completely: stop drawing the world
    const hidden = k > .998 && f < .002 && gsap.getProperty(cards[0], 'opacity') > .995;
    if (hidden !== hcHidden) { hcHidden = hidden; glEl.style.visibility = fallbackEl.style.visibility = hidden ? 'hidden' : ''; }
    const light = k > .55 && f < .5;
    if (light !== isLight) { isLight = light; root.classList.toggle('is-light', light); }
    return hidden;
  }

  /* ---------------------------------------------------------
     Layout helpers (the hero cube sits in the headline's gap)
     --------------------------------------------------------- */
  const heroParticles = () => ({ x: 0, y: 0, s: isMobile() ? .85 : 1.15 });
  const contactParticles = () => isMobile()
    ? { x: 0, y: innerHeight * .05 * worldPerPx(), s: .46 }
    : { x: innerWidth * .25 * worldPerPx(), y: innerHeight * .08 * worldPerPx(), s: .66 };
  const GLOW = {
    hero: () => ({ glow: 1.3, glowX: 0, glowY: .02, glowFall: 1.8 }),
    services: () => ({ glow: .75, glowX: 0, glowY: -.02, glowFall: 2.1 }),
    approach: () => ({ glow: .95, glowX: 0, glowY: 0, glowFall: 1.9 }),
    process: () => ({ glow: .6, glowX: -.25, glowY: -.32, glowFall: 2.3 }),
    work: () => ({ glow: .5, glowX: 0, glowY: 0, glowFall: 1.9 }),
    contact: () => ({ glow: 1.35, glowX: isMobile() ? 0 : .22, glowY: -.55, glowFall: 1.4 })
  };
  const glowVars = name => ({
    glow: () => GLOW[name]().glow, glowX: () => GLOW[name]().glowX,
    glowY: () => GLOW[name]().glowY, glowFall: () => GLOW[name]().glowFall
  });

  /* ---------------------------------------------------------
     FLOATING UI — two depth layers around the cube.
     Depth (d) drives parallax, size, drift and how hard they fly
     past the camera when the cube opens into the next scene.
     --------------------------------------------------------- */
  const FL = $$('.fl').map(el => ({
    el, x: +el.dataset.x, y: +el.dataset.y, x2: +(el.dataset.x2 || el.dataset.x), y2: +(el.dataset.y2 || el.dataset.y), mx: +el.dataset.mx, my: +el.dataset.my, mx2: +(el.dataset.mx2 || el.dataset.mx), my2: +(el.dataset.my2 || el.dataset.my),
    d: +el.dataset.d, r: +(el.dataset.r || 0), dt: el.classList.contains('fl-dt'), ph: Math.random() * 6.283
  }));
  const flWraps = $$('.floaters');
  const F = { a: 0, p: 0, zoom: 0 };
  let flShown = false;

  function renderFloaters(tsec) {
    const show = F.a > .004;
    if (show !== flShown) { flShown = show; flWraps.forEach(w => { w.style.visibility = show ? 'visible' : 'hidden'; }); }
    if (!show) return;
    const W = innerWidth, H = innerHeight, mob = W < 1100, z = F.zoom, p = F.p;
    for (const f of FL) {
      if (mob && f.dt) continue;
      const d = f.d;
      // each card has a resting place in the hero and another around the cube in services
      const bx = mob ? f.mx + (f.mx2 - f.mx) * p : f.x + (f.x2 - f.x) * p;
      const by = mob ? f.my + (f.my2 - f.my) * p : f.y + (f.y2 - f.y) * p;
      let x = bx * W + P.x * 34 * d;
      let y = by * H - P.y * 24 * d - p * H * .025 * d;
      if (!reduce) { x += Math.cos(tsec * .37 + f.ph) * 7 * d; y += Math.sin(tsec * .52 + f.ph) * 11 * d; }
      // press & hold pulls them toward the cursor, the release flings them out
      const k = (G.hold * .12 - G.burst * .22) * d;
      if (k) { x += (P.cx - x) * k; y += (P.cy - y) * k; }
      // the cube opens: everything rushes past the lens
      const spread = 1 + z * z * 2.4 * d;
      x = W / 2 + (x - W / 2) * spread; y = H / 2 + (y - H / 2) * spread;
      const sc = (.62 + .38 * d) * (1 + z * z * 2 * d);
      f.el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0) translate(-50%,-50%) perspective(700px) rotateX(${(P.y * 12 * d).toFixed(2)}deg) rotateY(${(P.x * 16 * d).toFixed(2)}deg) rotate(${f.r}deg) scale(${sc.toFixed(3)})`;
      f.el.style.opacity = (F.a * (1 - z) * (d > 1 ? .9 : .5 + d * .5)).toFixed(3);
    }
  }

  /* ---------------------------------------------------------
     PROCESS — curved glass cards on a turning arc in front of a big
     screen. Five DOM cards, transforms only: cheap on any device.
     --------------------------------------------------------- */
  const processEl = $('.process'), pcCards = $$('.pc-card'), pcInner = $$('.pcc'), pcChip = $('.pc-chip em'), pcPager = $$('.pc-pager i'), pcWall = $$('.pc-wall i'), pcSweep = $('.pc-sweep');
  // wallpaper compositions per step: [x%, y%, scale] for each colour field
  const WALL = [[[-38, -42, 1.05], [40, -30, .85], [5, 45, .7]], [[34, -46, 1], [-42, -6, .8], [44, 38, .75]], [[-8, -40, 1.15], [48, -38, .7], [-40, 30, .8]],
    [[44, -36, 1], [-30, -40, .95], [-4, 44, .7]], [[-44, -30, .95], [30, 6, .9], [50, -42, .8]]];
  const PC = { r: 0, a: 0 };          // r: which step faces front (0..4), a: arrival
  let pcStep = -1;
  const measureProcess = () => {};
  function renderProcess() {
    if (gsap.getProperty(processEl, 'autoAlpha') < .01) return;
    const cw = pcCards[0].offsetWidth, mob = isMobile();
    const R = cw * (mob ? 2.1 : 2.55), STEP = mob ? 34 : 27.5;   // ~20% of a card's width between neighbours
    pcCards.forEach((c, i) => {
      const off = i - PC.r;
      const arrive = clamp(0, 1, PC.a * 1.6 - Math.abs(i - 2) * .15);   // cards rise into the arc from the centre out
      const ang = off * STEP * (2 - arrive), rad = ang * Math.PI / 180;
      const x = Math.sin(rad) * R, z = (Math.cos(rad) - 1) * R;
      const front = Math.max(0, 1 - Math.abs(off));                       // 1 for the card facing you
      const y = (1 - arrive) * cw * 1.4 - front * cw * .06 + P.y * 6;
      const vis = clamp(0, 1, (88 - Math.abs(ang)) / 18) * arrive;
      c.style.transform = `translate3d(${(x + P.x * 10).toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) rotateY(${(ang + P.x * 3).toFixed(2)}deg) scale(${(1 + front * .05).toFixed(3)})`;
      c.style.opacity = vis.toFixed(3);
      c.style.visibility = vis < .01 ? 'hidden' : 'visible';
      pcInner[i].style.setProperty('--dim', (clamp(0, .55, Math.abs(off) * .28)).toFixed(3));
      pcInner[i].style.setProperty('--sheen', `${(-40 + clamp(-1.5, 1.5, -off) * 120 + P.x * 30).toFixed(1)}%`);
    });
    // page indicator: the active dot stretches into a capsule, scrubbed with the turn
    pcPager.forEach((d, i) => {
      const on = Math.max(0, 1 - Math.abs(i - PC.r));
      d.style.width = `${(mob ? 5 : 6) + on * (mob ? 12 : 16)}px`;
      d.style.background = `rgba(255,255,255,${(.32 + on * .63).toFixed(3)})`;
    });
    // wallpaper glides between compositions; a light sweep crosses the glass while turning
    const k0 = Math.floor(clamp(0, 4, PC.r)), k1 = Math.min(4, k0 + 1), f = clamp(0, 1, PC.r - k0), e = f * f * (3 - 2 * f);
    pcWall.forEach((b, j) => {
      const A = WALL[k0][j], B = WALL[k1][j];
      b.style.transform = `translate(${(A[0] + (B[0] - A[0]) * e + P.x * (4 + j * 3)).toFixed(2)}%,${(A[1] + (B[1] - A[1]) * e + P.y * (3 + j * 2)).toFixed(2)}%) scale(${(A[2] + (B[2] - A[2]) * e).toFixed(3)})`;
    });
    pcSweep.style.opacity = (Math.sin(f * Math.PI) * .9).toFixed(3);
    pcSweep.style.transform = `translateX(${(-120 + f * 360).toFixed(1)}%) skewX(-18deg)`;
    const s = Math.round(PC.r);
    if (s !== pcStep) { if (pcStep >= 0) Snd.tick(); pcStep = s; pcChip.textContent = `Step 0${s + 1} of 05`; }
  }

  /* ---------------------------------------------------------
     WORK — a camera flight past live websites.
     Each site scrolls itself as you pass; a lens blur keeps only
     the focal plane sharp; the camera banks gently between shots.
     --------------------------------------------------------- */
  const workEl = $('.work'), spaceEl = $('.space'), spaceInner = $('.space-inner');
  const projEls = $$('.proj');
  // an original space dogfight lives behind this section; click (or tap) to fire a volley
  const battle = !reduce && window.WebloxBattle ? WebloxBattle.mount($('.battle')) : null;
  const workOn = () => gsap.getProperty(workEl, 'autoAlpha') > .01;
  if (battle) addEventListener('click', e => {
    if (gsap.getProperty(workEl, 'autoAlpha') < .5 || e.target.closest('a, button, nav, header')) return;
    battle.fire(e.clientX, e.clientY);
  });
  const pages = projEls.map(p => $('.pg', p)), views = projEls.map(p => $('.pw-view', p)), glares = projEls.map(p => $('.proj-glare', p));
  const SAT = $$('.sat').map(el => ({ el, p: +el.dataset.p, x: +el.dataset.x, y: +el.dataset.y, dz: +el.dataset.z, r: +(el.dataset.r || 0), ph: Math.random() * 6.283 }));
  const PROJECTS = [
    { name: 'Northline Coffee', type: 'E-commerce', tags: ['Online store', 'Subscriptions', 'Brand refresh'] },
    { name: 'Kestrel & Co. Legal', type: 'Corporate website', tags: ['Strategy', 'UX & copy', 'CMS'] },
    { name: 'Halcyon Physio', type: 'Booking platform', tags: ['Online booking', 'Local SEO', 'Accessibility'] },
    { name: 'Ardent Architecture', type: 'Portfolio', tags: ['Art direction', 'Motion', 'Case studies'] }
  ];
  const GAP = () => (isMobile() ? 1100 : 1500);
  const projOff = () => isMobile()
    ? [[-.02, -.07], [.02, -.05], [-.02, -.07], [.02, -.05]]
    : [[-.12, -.03], [.13, -.05], [-.11, -.04], [.12, -.05]];
  const W = { cam: 0 };
  const PG = projEls.map(() => ({ f: 0 }));   // how far each site has been scrolled
  const W_START = () => -GAP() * 1.5;
  const capEl = $('.work-cap'), tagsEl = $('.work-tags'), wcName = $('.wc-name > span');
  let capIdx = -1, capOn = false, pageMax = [], pw = 600, ph = 372;

  const measureWork = () => {
    pw = projEls[0].offsetWidth; ph = projEls[0].offsetHeight;
    pageMax = pages.map((pg, i) => Math.max(0, pg.offsetHeight - views[i].offsetHeight));
  };
  measureWork();

  function setCaption(i) {
    const p = PROJECTS[i];
    $('.wc-num').textContent = `${String(i + 1).padStart(2, '0')} / ${String(PROJECTS.length).padStart(2, '0')}`;
    wcName.textContent = p.name;
    $('.wc-meta').innerHTML = `${p.type} · <b>Concept project</b>`;
    tagsEl.innerHTML = p.tags.map(t => `<li>${t}</li>`).join('');
    if (reduce) return;
    gsap.fromTo('.wc-line > *', { yPercent: 110 }, { yPercent: 0, duration: .9, ease: 'expo.out', stagger: .06, overwrite: true });
    gsap.fromTo(tagsEl.children, { y: 14, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .6, ease: 'power3.out', stagger: .05 });
  }

  function placeDepth(el, x, y, z, r, tilt, dof) {
    let o = z > 0 ? 1 - z / 560 : (z + 4400) / 2600;
    o = clamp(0, 1, o);
    if (o <= .005 || z > 900) { if (el._vis !== false) { el._vis = false; el.style.visibility = 'hidden'; } return; }
    if (el._vis !== true) { el._vis = true; el.style.visibility = 'visible'; }
    el.style.opacity = o.toFixed(3);
    if (dof) {
      // focal plane around z≈0: far things soften, things rushing past the lens smear
      const b = z < -700 ? (-z - 700) / 420 : z > 220 ? (z - 220) / 95 : 0;
      const q = Math.min(6, Math.round(b));
      if (el._b !== q) { el._b = q; el.style.filter = q ? `blur(${q}px)` : ''; }
    }
    const near = tilt ? clamp(0, 1, 1 - Math.abs(z) / 1400) * tilt : 0;
    el.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,${z.toFixed(1)}px) translate(-50%,-50%) rotateX(${(-P.y * 7 * near).toFixed(2)}deg) rotateY(${(P.x * 10 * near).toFixed(2)}deg) rotate(${r}deg)`;
  }

  function renderWork(tsec) {
    if (gsap.getProperty(workEl, 'autoAlpha') < .01) return;
    const g = GAP(), offs = projOff(), Wd = innerWidth, H = innerHeight, mob = isMobile();
    const k = W.cam / g;
    const bank = reduce ? 0 : Math.sin(k * Math.PI);
    spaceInner.style.transform = `translate3d(${(-bank * 34).toFixed(1)}px,${(Math.sin(k * Math.PI * .5) * 8).toFixed(1)}px,0) rotateZ(${(bank * 1.2 + P.x * .7).toFixed(2)}deg)`;
    spaceEl.style.perspectiveOrigin = `${(50 + P.x * 7).toFixed(1)}% ${(50 - P.y * 7).toFixed(1)}%`;
    spaceEl.style.setProperty('--mx', `${(50 + P.x * 45).toFixed(1)}%`);
    spaceEl.style.setProperty('--my', `${(45 - P.y * 45).toFixed(1)}%`);
    const dofP = !reduce && !mob, dofS = !reduce;
    projEls.forEach((el, i) => {
      const z = -i * g + W.cam;
      placeDepth(el, offs[i][0] * Wd, offs[i][1] * H, z, 0, 1, dofP);
      const local = (W.cam - i * g) / g;
      if (local > -1.3 && local < 1) {
        const f = PG[i].f;
        pages[i].style.transform = `translate3d(0,${(-f * pageMax[i]).toFixed(1)}px,0)`;
        glares[i].style.setProperty('--g', (95 - local * 110 - f * 30).toFixed(1));
      }
    });
    const sx = mob ? .62 : 1;
    for (const s of SAT) {
      const z = -s.p * g + s.dz + W.cam;
      const x = offs[s.p][0] * Wd + s.x * pw * sx;
      const y = offs[s.p][1] * H + s.y * ph + (reduce ? 0 : Math.sin(tsec * .7 + s.ph) * 7);
      placeDepth(s.el, x, y, z, s.r, .5, dofS);
    }
    const idx = clamp(0, PROJECTS.length - 1, Math.round(k));
    const on = W.cam > -g * .45 && W.cam < (PROJECTS.length - 1) * g + g * .4;
    if (on !== capOn) { capOn = on; capEl.classList.toggle('is-on', on); tagsEl.classList.toggle('is-on', on); }
    if (on && idx !== capIdx) { capIdx = idx; setCaption(idx); Snd.tick(); }
  }

  /* ---------------------------------------------------------
     Approach: a website builds itself as you scroll.
     Wireframe -> design -> code -> live. The mockup is laid out at a
     fixed 960x600 and scaled to fit, so it looks identical everywhere.
     --------------------------------------------------------- */
  const statementEl = $('.statement');
  const bdStage = $('.bd-stage'), bdTilt = $('.bd-tilt'), mkLight = $('.mk-light');
  let LIVE_T = 99, isLive = false;
  function sizeBuild() {
    const W = innerWidth, H = innerHeight;
    const g = $('.st-eyebrow').getBoundingClientRect().left || 24;
    const s = isMobile() ? (W - g * 2) / 960 : Math.min((W * .56 - g - 64) / 960, (H - 250) / 600);
    statementEl.style.setProperty('--s', Math.max(.2, s).toFixed(4));
  }
  function renderBuild() {
    if (gsap.getProperty(statementEl, 'autoAlpha') < .001) return;
    if (!reduce) bdTilt.style.transform = `rotateY(${(P.x * 6).toFixed(2)}deg) rotateX(${(-P.y * 5).toFixed(2)}deg)`;
    const live = !!tl && tl.time() > LIVE_T;
    if (live !== isLive) { isLive = live; statementEl.classList.toggle('is-live', live); }
  }
  bdStage.addEventListener('pointermove', e => {
    const r = mkLight.getBoundingClientRect();
    mkLight.style.setProperty('--mx', `${((e.clientX - r.left) / r.width * 100).toFixed(1)}%`);
    mkLight.style.setProperty('--my', `${((e.clientY - r.top) / r.height * 100).toFixed(1)}%`);
  }, { passive: true });

  /* ---------------------------------------------------------
     Initial state (the loader covers all of this)
     --------------------------------------------------------- */
  const hp0 = heroParticles();
  gsap.set(['.services', '.statement', '.process', '.work', '.contact'], { autoAlpha: 0 });
  gsap.set('.hero', { autoAlpha: 1 });
  gsap.set(deckEl, { x: 0, y: 0, scale: 1, autoAlpha: 1 });
  gsap.set('.c0', { opacity: 0 });   // no card in the hero: the hero itself becomes it
  gsap.set('.deck-intro', { opacity: 0 });
  gsap.set('.hero-title .line > span', { yPercent: 115 });
  gsap.set(['.hero-eyebrow', '.hero-left', '.hero-note'], { autoAlpha: 0 });
  // every scene's "before" state, so nothing flashes in its final pose before its tween starts
  gsap.set('.pr-head > *', { y: 50, autoAlpha: 0 });
  gsap.set(['.sv-foot', '.ct-item', '.ct-cta', '.ct-foot'], { y: 40, autoAlpha: 0 });
  gsap.set(['.mq', '.pc-screen', spaceEl], { autoAlpha: 0 });
  gsap.set('.st-eyebrow', { y: 20, autoAlpha: 0 });
  gsap.set('.bd-steps li', { autoAlpha: .35 });
  gsap.set('.bd-cta', { autoAlpha: 0 });
  sizeBuild();
  gsap.set(['.ct-title .line > span'], { yPercent: 115 });
  gsap.set('.work-intro > *', { y: 60, autoAlpha: 0 });
  gsap.set('.ct-head .eyebrow', { y: 30, autoAlpha: 0 });
  Object.assign(G, { offX: hp0.x, offY: hp0.y, scale: hp0.s }, GLOW.hero(), { glow: 0 });
  W.cam = W_START();

  /* ---------------------------------------------------------
     MASTER TIMELINE — built after the intro
     --------------------------------------------------------- */
  const UNIT_VH = 90;
  const SCENES = ['hero', 'services', 'approach', 'process', 'work', 'contact'];
  const LABELS = { 'Scroll to explore': 0 };
  let tl, st, CONTACT_T = 99;

  function buildTimeline() {
    tl = gsap.timeline({ defaults: { ease: 'power2.inOut', duration: 1, immediateRender: false } });

    /* ---- 01 HERO → 02 SERVICES ---- */
    tl.addLabel('hero', 0);
    // the copy leaves first…
    tl.fromTo('.hero-title .line > span', { yPercent: 0 }, { yPercent: -112, duration: .6, stagger: .06, ease: 'power1.in' }, .02);
    tl.fromTo(['.hero-eyebrow', '.hero-left', '.hero-note'], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -20, duration: .5, stagger: .03, ease: 'power1.in' }, 0);
    tl.fromTo('.hero', { autoAlpha: 1 }, { autoAlpha: 0, duration: .1 }, .62);
    // …then the whole card turns in space and shrinks onto the cube's front face
    tl.fromTo(HC, { k: 0 }, { k: 1, duration: 1.3, ease: 'sine.inOut' }, .05);
    // the small card steps aside so the hero itself becomes the card; it takes over once they match
    tl.fromTo('.c0', { opacity: 0 }, { opacity: 1, duration: .14, ease: 'none' }, 1.15);
    // then the other sides slide out from behind it
    tl.fromTo(D, { reveal: 0 }, { reveal: 1, duration: .5, ease: 'power3.out' }, 1.4);
    tl.fromTo(F, { p: 0 }, { p: 1, duration: 1.2, ease: 'power2.inOut' }, .2);
    tl.fromTo(G,
      { wA: 1, wB: 0, alpha: .95, offX: () => heroParticles().x, offY: () => heroParticles().y, scale: () => heroParticles().s, ...glowVars('hero') },
      { wA: 0, wB: 1, alpha: .55, offX: 0, offY: 0, scale: 1, ...glowVars('services'), duration: 1.3 }, .1);
    // the light stage: one marquee line behind the cube, one button under it
    tl.fromTo('.services', { autoAlpha: 0 }, { autoAlpha: 1, duration: .2 }, .7);
    tl.fromTo('.mq', { x: () => innerWidth * .4, autoAlpha: 0 }, { x: 0, autoAlpha: 1, duration: 1, ease: 'power3.out' }, .75);
    tl.fromTo('.mq-track', { xPercent: 0 }, { xPercent: -50, ease: 'none', duration: 5.4 }, .75);
    tl.fromTo('.sv-foot', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .6, ease: 'power3.out' }, 1.1);
    // the face lifts off the paper and becomes a box
    tl.fromTo(D, { idle: 1, tilt: 0 }, { idle: 0, tilt: 1, duration: .8, ease: 'sine.inOut' }, 1.15);
    tl.addLabel('services', 1.75);

    // each scroll step turns the cube a quarter: the spring gives it weight
    let t = 1.95;
    for (let i = 1; i <= 4; i++) { tl.fromTo(D, { ang: (i - 1) * 90 }, { ang: i * 90, duration: .75, ease: 'power3.inOut' }, t); t += 1; }

    /* ---- the camera flies into the last face ---- */
    const tx = t - .05;
    tl.fromTo('.sv-foot', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 24, duration: .4 }, tx);
    tl.fromTo('.mq', { autoAlpha: 1 }, { autoAlpha: 0, duration: .5 }, tx);
    tl.fromTo(D, { expand: 0 }, { expand: 1, duration: 1.1, ease: 'power3.inOut' }, tx);
    tl.fromTo(F, { zoom: 0, a: 1 }, { zoom: 1, a: 0, duration: .95, ease: 'power2.in' }, tx);
    tl.fromTo(G, { alpha: .55, bg: 1 }, { alpha: 0, bg: .25, duration: .6 }, tx);
    tl.set('.services', { autoAlpha: 0 }, tx + .7);
    tl.fromTo(HC, { full: 0 }, { full: 1, duration: .02, ease: 'none' }, tx + 1.04);
    tl.fromTo(deckEl, { autoAlpha: 1 }, { autoAlpha: 0, duration: .4 }, tx + 1.05);
    tl.fromTo(G, { bg: .25 }, { bg: 1, duration: .6 }, tx + 1.05);

    /* ---- 03 APPROACH ---- */
    const ts = tx + 1.1;
    tl.fromTo('.statement', { autoAlpha: 0 }, { autoAlpha: 1, duration: .05 }, ts);
    tl.fromTo(G, { wB: 1, wC: 0, tilt: .3, lime: .45, ...glowVars('services') }, { wB: 0, wC: 1, tilt: 1.05, lime: .35, ...glowVars('approach'), duration: 1.5, ease: 'power3.out' }, ts);
    tl.fromTo(G, { rot: 0 }, { rot: 3.2, duration: 3.7, ease: 'none' }, ts);
    tl.fromTo('.st-eyebrow', { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: .5 }, ts + .1);
    tl.fromTo('.st-bg', { opacity: 0 }, { opacity: 1, duration: .5, ease: 'power1.out' }, ts);
    tl.fromTo('.bd-title .bd-l', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .08, duration: .6, ease: 'power3.out' }, ts + .1);
    tl.fromTo('.bd-steps', { y: 24, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .6, ease: 'power3.out' }, ts + .25);
    tl.fromTo('.bd-stage', { autoAlpha: 0, y: 90, rotateX: 16, transformPerspective: 1600 }, { autoAlpha: 1, y: 0, rotateX: 0, duration: 1, ease: 'power3.out' }, ts + .1);
    const steps = $$('.bd-steps li');
    const step = (i, at, dur) => {
      if (i > 0) tl.fromTo(steps[i - 1], { autoAlpha: 1 }, { autoAlpha: .5, duration: .25, immediateRender: false }, at);
      tl.fromTo(steps[i], { autoAlpha: .35 }, { autoAlpha: 1, duration: .25, immediateRender: false }, at);
      tl.fromTo(steps[i].querySelector('.bd-bar i'), { scaleX: 0 }, { scaleX: 1, duration: dur, ease: 'none' }, at);
    };
    // 01 strategy: a blueprint, every block planned
    const s1 = ts + .6;
    step(0, s1, 1.05);
    tl.fromTo('.mk-grid', { opacity: 0 }, { opacity: 1, duration: .4 }, s1);
    tl.fromTo('.wf', { opacity: 0, scale: .92 }, { opacity: 1, scale: 1, stagger: .06, duration: .4, ease: 'back.out(2)' }, s1 + .1);
    tl.addLabel('approach', s1);
    // 02 design: paper, type and colour snap into each block
    const s2 = s1 + 1.05;
    step(1, s2, 1.15);
    tl.fromTo('.mk-paper', { opacity: 0 }, { opacity: 1, duration: .35 }, s2);
    tl.fromTo('.wf', { opacity: 1 }, { opacity: 0, stagger: .09, duration: .25, immediateRender: false }, s2 + .1);
    tl.fromTo('.bx .rl', { opacity: 0, y: 14, scale: .96 }, { opacity: 1, y: 0, scale: 1, stagger: .09, duration: .4, ease: 'back.out(1.6)' }, s2 + .1);
    // 03 code: it gets written, then it works
    const s3 = s2 + 1.15;
    step(2, s3, 1.2);
    tl.fromTo('.mk-code', { autoAlpha: 0, y: 40, x: 20 }, { autoAlpha: 1, y: 0, x: 0, duration: .4, ease: 'power3.out' }, s3);
    tl.fromTo('.mk-code .ln', { clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0 0% 0 0)', stagger: .07, duration: .18, ease: 'none' }, s3 + .15);
    tl.fromTo('.mk-cursor', { autoAlpha: 0, x: 700, y: 140 }, { autoAlpha: 1, duration: .15 }, s3 + .35);
    tl.to('.mk-cursor', { x: 92, y: 356, duration: .5, ease: 'power2.inOut' }, s3 + .4);
    tl.fromTo('.mk-main', { scale: 1 }, { scale: .92, duration: .06, ease: 'power1.in' }, s3 + .92);
    tl.fromTo('.mk-main', { scale: .92, backgroundColor: '#3156FF' }, { scale: 1, backgroundColor: '#0A0C1A', duration: .14, ease: 'back.out(3)', immediateRender: false }, s3 + .98);
    // 04 launch: a real address, live, glowing
    const s4 = s3 + 1.2;
    step(3, s4, .9);
    tl.fromTo('.mk-code', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: 30, duration: .35, ease: 'power2.in', immediateRender: false }, s4);
    tl.fromTo('.mk-cursor', { autoAlpha: 1 }, { autoAlpha: 0, duration: .2, immediateRender: false }, s4);
    tl.fromTo('.mk-url-a', { opacity: 1, y: 0 }, { opacity: 0, y: -8, duration: .25 }, s4 + .1);
    tl.fromTo('.mk-url-b', { opacity: 0, y: 8 }, { opacity: 1, y: 0, duration: .25 }, s4 + .15);
    tl.fromTo('.mk-live', { opacity: 0, scale: .8 }, { opacity: 1, scale: 1, duration: .3, ease: 'back.out(2)' }, s4 + .3);
    tl.fromTo('.bd-glow', { opacity: 0 }, { opacity: .9, duration: .6 }, s4 + .2);
    tl.fromTo('.bd-cta', { autoAlpha: 0, y: 20 }, { autoAlpha: 1, y: 0, duration: .5, ease: 'power3.out' }, s4 + .5);
    LIVE_T = s4 + .4;

    const te = s4 + 1.35;
    tl.fromTo('.bd-stage', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -70, duration: .55, ease: 'power2.in', immediateRender: false }, te);
    tl.fromTo('.bd-side > *', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -40, stagger: .04, duration: .45, ease: 'power2.in', immediateRender: false }, te);
    tl.fromTo('.st-bg', { opacity: 1 }, { opacity: 0, duration: .6, ease: 'power1.in' }, te + .1);
    tl.fromTo('.st-eyebrow', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -30, duration: .5 }, te);
    tl.set('.statement', { autoAlpha: 0 }, te + .75);
    tl.fromTo(G, { wC: 1, wD: 0, tilt: 1.05, alpha: 0, ...glowVars('approach') }, { wC: 0, wD: 1, tilt: 0, alpha: .75, ...glowVars('process'), duration: 1.2 }, te);

    /* ---- 04 PROCESS ---- */
    const tp = te + .5;
    tl.fromTo('.process', { autoAlpha: 0 }, { autoAlpha: 1, duration: .05 }, tp);
    tl.fromTo('.pr-head > *', { y: 50, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .08, duration: .6, ease: 'power3.out' }, tp + .05);
    tl.fromTo('.pc-dots', { opacity: 0 }, { opacity: .45, duration: .6 }, tp);
    tl.fromTo('.pc-screen', { autoAlpha: 0, y: 70, scale: .92 }, { autoAlpha: 1, y: 0, scale: 1, duration: .8, ease: 'power3.out' }, tp + .1);
    tl.fromTo(PC, { a: 0, r: 0 }, { a: 1, duration: .9, ease: 'power3.out' }, tp + .25);
    const prS = $$('.pc-subs i'), prT = $$('.pc-titles b').map((b, i) => [b, prS[i]]), prC = $$('.pc-txt'), cards = $$('.pcc');
    tl.fromTo(prT[0], { autoAlpha: 0, y: 30, filter: 'blur(12px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: .5, ease: 'power3.out' }, tp + .5);
    tl.fromTo(prC[0], { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: .5, ease: 'power3.out' }, tp + .6);


    // each card's contents build themselves while it sits at the front
    const q = (k, sel) => cards[k].querySelectorAll(sel);
    // render each card's 'unbuilt' state now, so scrolling back un-builds it (timeline default is immediateRender:false)
    const FI = (t, from, to, at) => tl.fromTo(t, from, { ...to, immediateRender: true }, at);
    const LIVE = [
      at => { // discover: goals ring fills, sitemap branches out
        FI(q(0, '.pr'), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: .6, ease: 'power2.inOut' }, at);
        FI(q(0, '.g-ring span'), { autoAlpha: 0, scale: .8 }, { autoAlpha: 1, scale: 1, duration: .3, ease: 'back.out(2)' }, at + .35);
        FI(q(0, '.gm-root'), { autoAlpha: 0, y: -8 }, { autoAlpha: 1, y: 0, duration: .2 }, at + .1);
        FI(q(0, '.gm-line'), { scaleY: 0, autoAlpha: 0 }, { scaleY: 1, autoAlpha: 1, duration: .2 }, at + .28);
        FI(q(0, '.gm-k'), { autoAlpha: 0, y: 10 }, { autoAlpha: 1, y: 0, stagger: .08, duration: .22, ease: 'back.out(2)' }, at + .4);
      },
      at => { // design: type lands, swatches drop in, layout fills
        FI(q(1, '.d-type'), { autoAlpha: 0, y: 14 }, { autoAlpha: 1, y: 0, duration: .3, ease: 'power3.out' }, at);
        FI(q(1, '.d-sw i'), { autoAlpha: 0, y: -16, scale: .6 }, { autoAlpha: 1, y: 0, scale: 1, stagger: .07, duration: .25, ease: 'back.out(2.4)' }, at + .2);
        FI(q(1, '.d-lay i'), { scaleY: 0, autoAlpha: 0 }, { scaleY: 1, autoAlpha: 1, stagger: .08, duration: .28, ease: 'power3.out' }, at + .42);
      },
      at => { // build: code types out, the build runs, it passes
        FI(q(2, '.b-code i'), { clipPath: 'inset(0 100% 0 0 round 1em)' }, { clipPath: 'inset(0 0% 0 0 round 1em)', stagger: .07, duration: .14, ease: 'none' }, at);
        FI(q(2, '.b-prog span i'), { scaleX: 0 }, { scaleX: 1, duration: .4, ease: 'power1.inOut' }, at + .3);
        FI(q(2, '.b-ok'), { autoAlpha: 0, scale: .7 }, { autoAlpha: 1, scale: 1, duration: .2, ease: 'back.out(2.5)' }, at + .7);
      },
      at => { // launch: each check ticks, then it goes live
        FI(q(3, '.l-check li'), { autoAlpha: .35 }, { autoAlpha: 1, stagger: .12, duration: .15 }, at);
        FI(q(3, '.l-check i'), { scale: 0 }, { scale: 1, stagger: .12, duration: .2, ease: 'back.out(3)' }, at);
        FI(q(3, '.l-live'), { autoAlpha: 0, scale: .6 }, { autoAlpha: 1, scale: 1, duration: .25, ease: 'back.out(2.5)' }, at + .55);
      },
      at => { // grow: the line draws itself, the area fills, the peak glows
        FI(q(4, '.w-line'), { strokeDashoffset: 100 }, { strokeDashoffset: 0, duration: .6, ease: 'power2.inOut' }, at);
        FI(q(4, '.w-area'), { autoAlpha: 0, y: 18 }, { autoAlpha: 1, y: 0, duration: .45, ease: 'power2.out' }, at + .2);
        FI(q(4, '.w-dot'), { scale: 0, autoAlpha: 0, transformOrigin: '50% 50%' }, { scale: 1, autoAlpha: 1, duration: .22, ease: 'back.out(3)' }, at + .6);
        FI(q(4, '.w-head em'), { autoAlpha: 0, x: 8 }, { autoAlpha: 1, x: 0, duration: .2 }, at + .65);
      },
    ];
    const boot = (k, at) => {
      FI(q(k, '.pcc-edge rect'), { strokeDashoffset: 100, opacity: 1 }, { strokeDashoffset: 0, duration: .42, ease: 'power2.inOut' }, at);
      tl.fromTo(q(k, '.pcc-edge rect'), { opacity: 1 }, { opacity: .28, duration: .35, immediateRender: false }, at + .5);
      FI(q(k, '.pcc-scan'), { yPercent: -100, autoAlpha: 1 }, { yPercent: 0, duration: .45, ease: 'power1.inOut' }, at + .05);
      tl.fromTo(q(k, '.pcc-scan'), { autoAlpha: 1 }, { autoAlpha: 0, duration: .15, immediateRender: false }, at + .5);
      FI(q(k, '.pcc-body, .pcc-foot'), { opacity: .16 }, { opacity: 1, duration: .3, ease: 'power1.out' }, at + .2);
      FI(q(k, '.pcc-glow'), { opacity: .2 }, { opacity: .9, duration: .5 }, at + .1);
      LIVE[k](at + .35);
    };
    boot(0, tp + .6);
    // the arc turns one card at a time and rests while that card comes alive
    const SEG = .8, REST = .85, T0 = tp + 1.95;
    tl.addLabel('process', T0 - .15);
    for (let k = 0; k < 4; k++) {
      const at = T0 + k * (SEG + REST);
      tl.fromTo(PC, { r: k }, { r: k + 1, duration: SEG, ease: 'power2.inOut', immediateRender: false }, at);
      tl.fromTo(prT[k], { autoAlpha: 1, y: 0, filter: 'blur(0px)' }, { autoAlpha: 0, y: -26, filter: 'blur(10px)', duration: .3, ease: 'power2.in', immediateRender: false }, at + .15);
      tl.fromTo(prT[k + 1], { autoAlpha: 0, y: 26, filter: 'blur(10px)' }, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: .35, ease: 'power2.out' }, at + .42);
      tl.fromTo(prC[k], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -16, duration: .25, immediateRender: false }, at + .15);
      tl.fromTo(prC[k + 1], { autoAlpha: 0, y: 16 }, { autoAlpha: 1, y: 0, duration: .3 }, at + .45);
      boot(k + 1, at + SEG * .55);
    }
    const tpe = T0 + 4 * (SEG + REST) + .2;
    tl.fromTo('.pr-head', { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -40, duration: .45 }, tpe);
    tl.fromTo(['.pc-screen', '.pc-copy'], { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -50, duration: .5, ease: 'power2.in', immediateRender: false }, tpe);
    tl.fromTo(PC, { a: 1 }, { a: 0, duration: .5, ease: 'power2.in', immediateRender: false }, tpe);
    tl.set('.process', { autoAlpha: 0 }, tpe + .5);

    /* ---- 05 WORK ---- */
    const tw = tpe + .35;
    const N = PROJECTS.length;
    tl.fromTo(workEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: .2 }, tw);
    tl.fromTo('.work-intro > *', { y: 60, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .08, duration: .7, ease: 'power3.out' }, tw);
    tl.fromTo(G, glowVars('process'), { ...glowVars('work'), duration: 1 }, tw);
    let tc = tw + 1.0;
    tl.fromTo('.work-intro', { autoAlpha: 1, scale: 1 }, { autoAlpha: 0, scale: 1.15, duration: .55, ease: 'power2.in' }, tc);
    tl.fromTo(spaceEl, { autoAlpha: 0 }, { autoAlpha: 1, duration: .45, ease: 'power1.out' }, tc - .05);
    tl.addLabel('work', tw + .8);
    // fly to a site, then hold while it scrolls through its own page
    const BROWSE = (i, at) => tl.fromTo(PG[i], { f: 0 }, { f: 1, duration: .75, ease: 'power1.inOut' }, at);
    tl.fromTo(W, { cam: () => W_START() }, { cam: 0, duration: .8, ease: 'power3.inOut' }, tc);
    BROWSE(0, tc + .72);
    tc += 1.45;
    for (let i = 1; i < N; i++) {
      tl.fromTo(W, { cam: () => (i - 1) * GAP() }, { cam: () => i * GAP(), duration: .8, ease: 'power3.inOut' }, tc);
      BROWSE(i, tc + .72);
      tc += 1.45;
    }
    tl.fromTo(W, { cam: () => (N - 1) * GAP() }, { cam: () => (N - 1) * GAP() + GAP() * .95, duration: .8, ease: 'power2.in' }, tc);
    tl.set(workEl, { autoAlpha: 0 }, tc + .8);
    tl.fromTo(G, { flow: 0 }, { flow: 90, duration: tc + .8 - te, ease: 'none' }, te);

    /* ---- 06 CONTACT ---- */
    tl.fromTo(G,
      { wD: 1, wE: 0, rot: 3.2, offX: 0, offY: 0, scale: 1, lime: .35, alpha: .75, ...glowVars('work') },
      { wD: 0, wE: 1, rot: Math.PI * 2, offX: () => contactParticles().x, offY: () => contactParticles().y, scale: () => contactParticles().s, lime: 1, alpha: .95, ...glowVars('contact'), duration: 1.4, ease: 'power3.inOut' }, tc + .2);
    const tct = tc + .85;
    tl.fromTo('.contact', { autoAlpha: 0 }, { autoAlpha: 1, duration: .05 }, tct);
    tl.fromTo('.ct-head .eyebrow', { y: 30, autoAlpha: 0 }, { y: 0, autoAlpha: 1, duration: .5, ease: 'power3.out' }, tct + .05);
    tl.fromTo('.ct-title .line > span', { yPercent: 115 }, { yPercent: 0, stagger: .1, duration: .8, ease: 'power3.out' }, tct + .1);
    tl.fromTo('.ct-item, .ct-cta, .ct-foot', { y: 40, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .07, duration: .6, ease: 'power3.out' }, tct + .4);
    tl.fromTo('.hud', { autoAlpha: 1 }, { autoAlpha: 0, duration: .3 }, tct);
    tl.addLabel('contact', tct + 1.3);
    tl.to({}, { duration: .35 }, tct + 1.3);
    CONTACT_T = tct + .5;

    Object.assign(LABELS, {
      'Services': tl.labels.services - .8, 'Our approach': tl.labels.approach - 1.8,
      'How we work': tl.labels.process - .8, 'Selected work': tl.labels.work - .6, 'Get in touch': tl.labels.contact - 1
    });

    $('.track').style.height = `${tl.duration() * UNIT_VH + 100}vh`;
    st = ScrollTrigger.create({
      trigger: '.track', start: 'top top', end: 'bottom bottom',
      animation: tl, scrub: reduce ? true : 1.15, invalidateOnRefresh: true
    });
    tl.eventCallback('onUpdate', updateUI);
    updateUI();
  }

  /* ---------------------------------------------------------
     UI sync: rail, nav, HUD label
     --------------------------------------------------------- */
  const railBtns = $$('.rail button'), railFill = $('.rail-fill');
  const navBtns = $$('.nav-links button');
  const hudLabel = $('.hud-label');
  let uiScene = 0, uiLabel = '';

  function updateUI() {
    if (!tl) return;
    const time = tl.time();
    railFill.style.transform = `scaleY(${tl.progress().toFixed(4)})`;
    let idx = 0;
    SCENES.forEach((s, i) => { if (i && time >= tl.labels[s] - 1) idx = i; });
    if (idx !== uiScene) {
      uiScene = idx;
      railBtns.forEach((b, i) => b.classList.toggle('is-active', i === idx));
      navBtns.forEach(b => b.classList.toggle('is-active', b.dataset.goto === SCENES[idx]));
      Snd.chime(idx);
    }
    let lab = 'Scroll to explore';
    Object.entries(LABELS).forEach(([k, v]) => { if (time >= v) lab = k; });
    if (lab !== uiLabel) { uiLabel = lab; hudLabel.textContent = lab; }
  }

  /* ---------------------------------------------------------
     Navigation: glide the playhead to a scene
     --------------------------------------------------------- */
  const proxy = { y: 0 };
  let glide;
  function goTo(label) {
    if (!tl || !st) return;
    const t = label === 'hero' ? 0 : tl.labels[label];
    const y = st.start + (st.end - st.start) * (t / tl.duration());
    proxy.y = scrollY;
    const dist = Math.abs(y - scrollY) / innerHeight;
    if (glide) glide.kill();
    glide = gsap.to(proxy, { y, duration: reduce ? 0 : clamp(1, 3, .7 + dist * .1), ease: 'power3.inOut', onUpdate: () => window.scrollTo(0, proxy.y) });
  }
  ['wheel', 'touchstart', 'keydown'].forEach(ev => addEventListener(ev, () => { if (glide) glide.kill(); }, { passive: true }));

  document.addEventListener('click', e => {
    const el = e.target.closest('[data-goto]');
    if (!el) return;
    e.preventDefault();
    if (menuOpen) toggleMenu(false);
    goTo(el.dataset.goto);
    if (el.classList.contains('skip')) setTimeout(() => $('.ct-value').focus({ preventScroll: true }), 1800);
  });

  /* ---------------------------------------------------------
     Mobile menu
     --------------------------------------------------------- */
  const menuBtn = $('.nav-menu'), menu = $('.menu');
  let menuOpen = false;
  function toggleMenu(open) {
    menuOpen = open;
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? 'Close' : 'Menu';
    if (open) {
      gsap.set(menu, { visibility: 'visible' });
      gsap.to(menu, { clipPath: 'inset(0 0 0% 0)', duration: .8, ease: 'expo.inOut' });
      gsap.fromTo('.menu li', { yPercent: 60, autoAlpha: 0 }, { yPercent: 0, autoAlpha: 1, stagger: .05, duration: .7, ease: 'expo.out', delay: .25 });
      setTimeout(() => $('.menu button').focus(), 300);
    } else {
      gsap.to(menu, { clipPath: 'inset(0 0 100% 0)', duration: .6, ease: 'expo.inOut', onComplete: () => gsap.set(menu, { visibility: 'hidden' }) });
      menuBtn.focus();
    }
  }
  menuBtn.addEventListener('click', () => toggleMenu(!menuOpen));
  addEventListener('keydown', e => { if (e.key === 'Escape' && menuOpen) toggleMenu(false); });

  /* ---------------------------------------------------------
     Sound toggle, copy email, toast
     --------------------------------------------------------- */
  const toastEl = $('.toast');
  let toastT;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.classList.add('is-on');
    clearTimeout(toastT);
    toastT = setTimeout(() => toastEl.classList.remove('is-on'), 1800);
  }
  const soundBtn = $('.sound');
  soundBtn.addEventListener('click', () => {
    const on = Snd.toggle();
    soundBtn.classList.toggle('is-on', on);
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.setAttribute('aria-label', on ? 'Turn sound off' : 'Turn sound on');
    toast(on ? 'Sound on' : 'Sound off');
  });
  $$('[data-copy]').forEach(b => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(b.dataset.copy); toast('Email copied'); b.textContent = 'Copied'; }
    catch (err) { toast(b.dataset.copy); }
    setTimeout(() => { b.textContent = 'Copy'; }, 1800);
  }));

  /* ---------------------------------------------------------
     Cursor, hover sounds, magnetic buttons
     --------------------------------------------------------- */
  let hoverEl = null;
  document.addEventListener('pointerover', e => {
    const lab = e.target.closest('[data-cursor]');
    const it = e.target.closest('a, button');
    cursor.classList.toggle('is-label', !!lab && !it);
    if (lab && !it) cursorLabel.textContent = lab.dataset.cursor;
    cursor.classList.toggle('is-hover', !!it);
    if (it && it !== hoverEl) Snd.tick();
    hoverEl = it;
  });

  if (fine && !reduce) {
    root.classList.add('has-cursor');
    const dot = $('.cursor-dot'), ring = $('.cursor-ring');
    const dx = gsap.quickTo(dot, 'x', { duration: .12, ease: 'power3' }), dy = gsap.quickTo(dot, 'y', { duration: .12, ease: 'power3' });
    const rx = gsap.quickTo(ring, 'x', { duration: .5, ease: 'power3' }), ry = gsap.quickTo(ring, 'y', { duration: .5, ease: 'power3' });
    addEventListener('pointermove', e => { dx(e.clientX); dy(e.clientY); rx(e.clientX); ry(e.clientY); }, { passive: true });
    document.addEventListener('pointerleave', () => gsap.to(cursor, { autoAlpha: 0, duration: .3 }));
    document.addEventListener('pointerenter', () => gsap.to(cursor, { autoAlpha: 1, duration: .3 }));

    $$('.magnetic').forEach(el => {
      const mx = gsap.quickTo(el, 'x', { duration: .7, ease: 'elastic.out(1,.4)' });
      const my = gsap.quickTo(el, 'y', { duration: .7, ease: 'elastic.out(1,.4)' });
      el.addEventListener('pointermove', e => {
        const r = el.getBoundingClientRect();
        mx((e.clientX - (r.left + r.width / 2)) * .3);
        my((e.clientY - (r.top + r.height / 2)) * .4);
      });
      el.addEventListener('pointerleave', () => { mx(0); my(0); });
    });
  }

  /* ---------------------------------------------------------
     Melbourne clock
     --------------------------------------------------------- */
  const clock = $('.clock');
  const fmt = new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', hour: '2-digit', minute: '2-digit', hour12: false });
  const tick = () => { clock.textContent = fmt.format(new Date()); };
  tick(); setInterval(tick, 15000);

  /* ---------------------------------------------------------
     Frame loop
     --------------------------------------------------------- */
  const skewSet = gsap.quickSetter($$('.scene:not(.process)'), 'skewY', 'deg');
  const t0 = performance.now();
  let lastT = 0, velS = 0, lastSkew = 0, frame = 0;

  gsap.ticker.add((time, dtMs) => {
    const dt = Math.min(dtMs || 16.7, 50) / 16.667;
    const k = reduce ? 1 : 1 - Math.pow(1 - .075, dt);
    P.x += (P.tx - P.x) * k;
    P.y += (P.ty - P.y) * k;
    const tsec = reduce ? 4 : (performance.now() - t0) / 1000;

    // ink trail input
    const dxu = P.ux - P.lux, dyu = P.uy - P.luy;
    P.lux = P.ux; P.luy = P.uy;
    const speed = Math.hypot(dxu, dyu);
    inp.x = P.x; inp.y = P.y; inp.ux = P.ux; inp.uy = P.uy;
    inp.vx = clamp(-.5, .5, dxu * 10); inp.vy = clamp(-.5, .5, dyu * 10);
    inp.splat = reduce ? 0 : Math.max(clamp(0, 1, speed * 32) * .85, G.hold * .35);
    inp.radius = .0016 + G.hold * .004;

    // hold & burst
    G.hold = clamp(0, 1, G.hold + ((holding ? 1 : 0) - G.hold) * (holding ? .022 : .18) * dt);
    G.burst *= Math.pow(.91, dt);
    if (G.burst < .001) G.burst = 0;
    crProg.style.strokeDashoffset = (100 - G.hold * 100).toFixed(1);

    // timeline velocity → a whisper of skew, particle turbulence, sound
    if (tl) {
      const tt = tl.time();
      const v = (tt - lastT) / Math.max(dtMs / 1000, 1 / 240);
      lastT = tt;
      velS += (v - velS) * clamp(0, 1, .12 * dt);
    }
    G.vel = Math.abs(velS);
    if (!reduce) {
      const sk = clamp(-1.1, 1.1, -velS * .8);
      if (Math.abs(sk - lastSkew) > .01) { lastSkew = sk; skewSet(sk); }
    }
    if (++frame % 4 === 0) Snd.motion(G.vel, G.hold);

    const covered = applyHeroCard();
    renderCube(tsec, dt);
    renderBuild();
    renderFloaters(tsec);
    renderProcess();
    renderWork(tsec);
    if (battle) battle.frame(performance.now() / 1000, P, workOn());
    const tt = tl ? tl.time() : 0;
    runProx(proxHero, introDone && tt < .35);
    runProx(proxContact, tl && tt > CONTACT_T);

    if (gl && !covered) gl.render(tsec, inp);
  });

  /* ---------------------------------------------------------
     Resize
     --------------------------------------------------------- */
  let rT;
  addEventListener('resize', () => {
    clearTimeout(rT);
    rT = setTimeout(() => {
      layoutCube();
      measureProcess();
      measureWork();
      sizeBuild();
      hcClip = hcTf = '';
      ScrollTrigger.refresh();
    }, 150);
  });

  /* ---------------------------------------------------------
     LOADER → the whole screen collapses into the cube's front face,
     then the cube turns to show it is a cube
     --------------------------------------------------------- */
  let introDone = false;
  // the orb arrives and breathes while everything loads
  const LOAD = reduce ? .3 : 2.2;
  const loadTl = gsap.timeline();
  loadTl
    .fromTo('.loader-glow', { opacity: 0, scale: .78 }, { opacity: 1, scale: 1, duration: 1.6, ease: 'power2.out' }, .1)
    .fromTo('.loader-mark', { opacity: 0, scale: .9, filter: 'blur(8px)' }, { opacity: 1, scale: 1, filter: 'blur(0px)', duration: 1.2, ease: 'power3.out' }, .5)
    .set({}, {}, LOAD);
  const breathe = reduce ? null : gsap.to('.loader-glow', { scale: 1.07, duration: 1.8, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1.7 });

  const fontsReady = document.fonts ? document.fonts.ready.catch(() => {}) : Promise.resolve();
  Promise.all([fontsReady, new Promise(r => loadTl.eventCallback('onComplete', r))]).then(() => {
    sizeBuild();
    layoutCube();
    measureProcess();
    measureWork();
    const hp = heroParticles();
    Object.assign(G, { offX: hp.x, offY: hp.y, scale: hp.s });
    S.a = 0; S.v = 0; S.tx = 0;
    const m = isMobile() ? 8 : 12, r0 = isMobile() ? 20 : 28;
    const hg = GLOW.hero();
    Object.assign(G, { glowX: hg.glowX, glowY: hg.glowY });
    // Apple-style handover: the orb swells into the hero's blue light, the logo glides up
    // into the nav, then the page settles in with soft, unhurried fades
    if (breathe) breathe.kill();
    const lm = $('.loader-mark').getBoundingClientRect(), bm = $('.brand .mark').getBoundingClientRect();
    const intro = gsap.timeline({ onComplete: start });
    intro
      .to('.loader-glow', { scale: 3.6, duration: 1.9, ease: 'power3.inOut' }, 0)
      .to('.loader-mark', {
        x: (bm.left + bm.width / 2) - (lm.left + lm.width / 2), y: (bm.top + bm.height / 2) - (lm.top + lm.height / 2),
        scale: bm.width / lm.width, duration: 1.5, ease: 'power3.inOut'
      }, .15)
      .to('.loader', { backgroundColor: 'rgba(0,0,0,0)', duration: 1.2, ease: 'power1.inOut' }, .5)
      .to('.loader-glow', { opacity: 0, duration: 1, ease: 'power1.inOut' }, .95)
      .to('.loader-mark', { opacity: 0, duration: .45, ease: 'power1.in' }, 1.55)
      .fromTo('.deck-intro', { opacity: 0, scale: .82, y: 40 }, { opacity: 1, scale: 1, y: 0, duration: 1.5, ease: 'expo.out' }, 1.35)
      .fromTo(F, { a: 0 }, { a: 1, duration: 1.8, ease: 'power2.out' }, 1.9)
      .fromTo(G, { glow: 0 }, { glow: hg.glow, duration: 2.2, ease: 'power2.out' }, .7)
      .fromTo(G, { alpha: 0 }, { alpha: .95, duration: 2.2, ease: 'power2.out' }, 1.2)
      .fromTo(G, { wA: 0, wB: 1 }, { wA: 1, wB: 0, duration: 2.6, ease: 'expo.out' }, 1.2)
      .fromTo('.hero-title .line > span', { yPercent: 0, y: 26, opacity: 0, filter: 'blur(10px)' }, { y: 0, opacity: 1, filter: 'blur(0px)', stagger: .14, duration: 1.6, ease: 'power3.out', clearProps: 'filter' }, 1.25)
      .fromTo(['.hero-eyebrow', '.hero-left', '.hero-note'], { y: 18, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: .1, duration: 1.4, ease: 'power3.out' }, 1.6)
      .fromTo('.nav', { autoAlpha: 0 }, { autoAlpha: 1, duration: .8, ease: 'power1.inOut' }, 1.4)
      .fromTo(['.rail', '.hud'], { autoAlpha: 0 }, { autoAlpha: 1, duration: 1.2, stagger: .1 }, 1.9);
    if (reduce) intro.timeScale(4);
  });

  function start() {
    gsap.set('.loader', { display: 'none' });
    root.classList.remove('is-loading');
    window.scrollTo(0, 0);
    introDone = true;
    buildTimeline();
    ScrollTrigger.refresh();
  }
})();
