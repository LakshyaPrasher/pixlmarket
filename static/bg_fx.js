/* ============================================================================
   PIXL MARKET — Calm Dark Pixel Backdrop (static/bg_fx.js)
   One restrained layer on #bgWorldCanvas:
     L1: Sparse pixel starfield
     L2: Subtle market-breadth-reactive perspective horizon grid
   Skyline, constellations, shockwaves and glyph clutter are retired.
   Zero dependencies · 60fps visibility-gated · Reduced-motion accessible
   ============================================================================ */
(() => {
  'use strict';

  const SCALE = 0.5; // Crisp 2x2 screen-pixel blocks via image-rendering: pixelated
  const GLYPH_COUNT = 12;
  const STAR_COUNT = 64;

  // Palette RGB tuples matching :root tokens
  const PAL = {
    void: [5, 5, 10],        // #05050a --ink
    skyBack: '#080813',      // ultra-dark distant ridge
    skyFront: '#0c0c1a',     // ultra-dark foreground silhouette
    skyTrim: '#131326',      // subtle 1px architectural crown step
    bone: [244, 241, 234],   // #f4f1ea
    acid: [215, 255, 62],    // #d7ff3e --acid (bullish)
    ember: [255, 92, 43],    // #ff5c2b --ember (bearish)
    violet: [123, 92, 255],  // #7b5cff --violet (balanced)
    cyan: [53, 224, 255],    // #35e0ff --cyan (telemetry)
    gold: [255, 212, 71],    // #ffd447 --gold (bullion/windows)
  };

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  // Deterministic PRNG for stable architectural skyline across resizes
  function mulberry32(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0;
      a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 4x4 Bayer matrix normalized [0..1) for crisp ordered pixel horizon dithering
  const BAYER4 = [
     0 / 16,  8 / 16,  2 / 16, 10 / 16,
    12 / 16,  4 / 16, 14 / 16,  6 / 16,
     3 / 16, 11 / 16,  1 / 16,  9 / 16,
    15 / 16,  7 / 16, 13 / 16,  5 / 16,
  ];

  // Crisp 8-bit pixel bitmaps (5x7 currencies, 5x3 arrows, and 3x9 candlesticks)
  const RAW_SPRITES = {
    usd: [
      '..#..',
      '.####',
      '#.#..',
      '.###.',
      '..#.#',
      '####.',
      '..#..',
    ],
    inr: [
      '#####',
      '...#.',
      '#####',
      '..#..',
      '.#...',
      '..#..',
      '...##',
    ],
    eur: [
      '..###',
      '.#...',
      '####.',
      '.#...',
      '####.',
      '.#...',
      '..###',
    ],
    gbp: [
      '..##.',
      '.#..#',
      '.#...',
      '####.',
      '.#...',
      '.#...',
      '#####',
    ],
    jpy: [
      '#...#',
      '.#.#.',
      '..#..',
      '#####',
      '..#..',
      '#####',
      '..#..',
    ],
    up: [
      '..#..',
      '.###.',
      '#####',
    ],
    down: [
      '#####',
      '.###.',
      '..#..',
    ],
    // Exact 3x9 pixel candlesticks (wick + body + wick)
    candleSolid: [
      '.#.',
      '.#.',
      '###',
      '###',
      '###',
      '###',
      '###',
      '.#.',
      '.#.',
    ],
    candleHollow: [
      '.#.',
      '.#.',
      '.#.',
      '###',
      '#.#',
      '###',
      '.#.',
      '.#.',
      '.#.',
    ],
  };

  // Pre-compile sprite bitmaps into flat [dx, dy, ...] integer offset pairs for ultra-fast blitting
  const SPRITES = {};
  const SPRITE_KEYS = Object.keys(RAW_SPRITES);
  for (let k = 0; k < SPRITE_KEYS.length; k++) {
    const key = SPRITE_KEYS[k];
    const rows = RAW_SPRITES[key];
    const pts = [];
    const h = rows.length;
    const w = rows[0].length;
    const ox = (w >> 1);
    const oy = (h >> 1);
    for (let y = 0; y < h; y++) {
      const row = rows[y];
      for (let x = 0; x < w; x++) {
        if (row.charCodeAt(x) === 35 /* '#' */) {
          pts.push(x - ox, y - oy);
        }
      }
    }
    SPRITES[key] = { w, h, pts };
  }

  function rgbCss(rgb, a) {
    return `rgba(${rgb[0] | 0},${rgb[1] | 0},${rgb[2] | 0},${clamp(a, 0, 1).toFixed(3)})`;
  }

  // Zero-antialiasing stepped pixel line plotter (Bresenham with optional stride)
  function plotPixelLine(ctx, x0, y0, x1, y1, stride = 1) {
    let ix0 = x0 | 0;
    let iy0 = y0 | 0;
    const ix1 = x1 | 0;
    const iy1 = y1 | 0;
    const dx = Math.abs(ix1 - ix0);
    const sx = ix0 < ix1 ? 1 : -1;
    const dy = -Math.abs(iy1 - iy0);
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    let step = 0;
    let guard = 1024;
    while (guard-- > 0) {
      if (stride <= 1 || (step % stride) === 0) {
        ctx.fillRect(ix0, iy0, 1, 1);
      }
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = err << 1;
      if (e2 >= dy) { err += dy; ix0 += sx; }
      if (e2 <= dx) { err += dx; iy0 += sy; }
      step++;
    }
  }

  // Midpoint 8-octant quantized pixel circle for crisp pointer shockwaves
  function plotPixelCircle(ctx, cx, cy, r, skipMod = 0) {
    const rad = r | 0;
    if (rad < 1) return;
    const icx = cx | 0;
    const icy = cy | 0;
    let x = rad;
    let y = 0;
    let err = 1 - x;
    let idx = 0;
    while (x >= y) {
      if (!skipMod || (idx % skipMod) !== 0) {
        ctx.fillRect(icx + x, icy + y, 1, 1);
        ctx.fillRect(icx + y, icy + x, 1, 1);
        ctx.fillRect(icx - y, icy + x, 1, 1);
        ctx.fillRect(icx - x, icy + y, 1, 1);
        ctx.fillRect(icx - x, icy - y, 1, 1);
        ctx.fillRect(icx - y, icy - x, 1, 1);
        ctx.fillRect(icx + y, icy - x, 1, 1);
        ctx.fillRect(icx + x, icy - y, 1, 1);
      }
      y++;
      if (err < 0) {
        err += 2 * y + 1;
      } else {
        x--;
        err += 2 * (y - x) + 1;
      }
      idx++;
    }
  }

  // Quantized perspective radar ellipse for horizon market tick pulses
  function plotHorizonPulse(ctx, cx, cy, rx, ry, maxH) {
    const irx = rx | 0;
    const iry = ry | 0;
    if (irx < 2 || iry < 1) return;
    const steps = clamp(Math.round(irx * 1.35), 24, 160);
    let lastX = -9999;
    let lastY = -9999;
    for (let i = 0; i <= steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      // Flatten upper arch slightly, sweep wider along perspective floor
      const yScale = Math.sin(ang) < 0 ? 0.42 : 1.0;
      const px = (cx + Math.cos(ang) * irx) | 0;
      const py = (cy + Math.sin(ang) * iry * yScale) | 0;
      if (px === lastX && py === lastY) continue;
      lastX = px;
      lastY = py;
      if (py >= 0 && py < maxH && (i % 2 === 0)) {
        ctx.fillRect(px, py, 1, 1);
      }
    }
  }

  function initBgWorld() {
    let canvas = document.getElementById('bgWorldCanvas');
    if (!canvas) {
      if (!document.body) return;
      canvas = document.createElement('canvas');
      canvas.id = 'bgWorldCanvas';
      canvas.setAttribute('aria-hidden', 'true');
      document.body.prepend(canvas);
    }

    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = [
      'position:fixed',
      'inset:0',
      'width:100%',
      'height:100%',
      'z-index:0',
      'pointer-events:none',
      'image-rendering:crisp-edges',
      'image-rendering:pixelated',
    ].join(';');

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const mqlReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedPref = mqlReduced.matches;
    let appMotionPaused = document.documentElement.classList.contains('motion-paused');

    let W = 0;
    let H = 0;
    let horizonY = 0;
    let rafId = 0;
    let lastNow = performance.now();
    let simTime = 0;
    let gridScroll = 0;

    // Market breadth reactive state
    const market = {
      adv: 16,
      dec: 16,
      vol: 0.65,
      biasTarget: 0,       // -1 (bearish) .. 0 (balanced) .. +1 (bullish)
      biasSmooth: 0,
      colCur: [123, 92, 255],
      colSec: [53, 224, 255],
      colTarget: [123, 92, 255],
      colSecTarget: [53, 224, 255],
      tickFlash: 0,
      lastTickWaveMs: 0,
    };

    // Pointer tracking in 0.5x canvas coordinates
    const pointer = {
      x: -9999,
      y: -9999,
      vx: 0,
      vy: 0,
      active: 0,          // 0..1 smooth presence
      normX: 0,           // -0.5..+0.5 for subtle parallax
      normY: 0,
      lastMoveMs: 0,
    };

    // World entity collections
    const stars = [];
    const backTowers = [];
    const frontTowers = [];
    const windows = [];
    const beacons = [];
    const glyphs = [];
    const ripples = [];
    const gridPulses = [];

    function syncMarketTargets(breadth) {
      if (!breadth || typeof breadth !== 'object') return;
      const adv = Number.isFinite(breadth.advancers) ? breadth.advancers : market.adv;
      const dec = Number.isFinite(breadth.decliners) ? breadth.decliners : market.dec;
      const vol = Number.isFinite(breadth.volatility) ? breadth.volatility : market.vol;
      market.adv = adv;
      market.dec = dec;
      market.vol = clamp(vol, 0.2, 2.5);

      const total = Math.max(1, adv + dec);
      const rawBias = clamp((adv - dec) / total, -1, 1);
      market.biasTarget = rawBias;

      if (adv > dec + 1) {
        // Bullish: green-acid primary, cyan secondary
        const strength = clamp(0.45 + Math.abs(rawBias) * 0.85, 0.45, 1);
        market.colTarget = [
          lerp(PAL.cyan[0], PAL.acid[0], strength),
          lerp(PAL.cyan[1], PAL.acid[1], strength),
          lerp(PAL.cyan[2], PAL.acid[2], strength),
        ];
        market.colSecTarget = PAL.cyan.slice();
      } else if (dec > adv + 1) {
        // Bearish: volcanic-ember primary, gold/violet secondary
        const strength = clamp(0.48 + Math.abs(rawBias) * 0.85, 0.48, 1);
        market.colTarget = [
          lerp(PAL.violet[0], PAL.ember[0], strength),
          lerp(PAL.violet[1], PAL.ember[1], strength),
          lerp(PAL.violet[2], PAL.ember[2], strength),
        ];
        market.colSecTarget = PAL.gold.slice();
      } else {
        // Balanced regime: synth violet + cyan
        market.colTarget = PAL.violet.slice();
        market.colSecTarget = PAL.cyan.slice();
      }
    }

    function pullInitialDerived() {
      try {
        const d = window.PIXL && typeof window.PIXL.getDerived === 'function'
          ? window.PIXL.getDerived()
          : null;
        if (d && d.breadth) {
          syncMarketTargets(d.breadth);
          market.biasSmooth = market.biasTarget;
          market.colCur = market.colTarget.slice();
          market.colSec = market.colSecTarget.slice();
          return true;
        }
      } catch {
        // Ignore if PIXL runtime not yet initialized
      }
      return false;
    }

    /* ------------------------------------------------------------------------
       PROCEDURAL WORLD GENERATION (STARS, SKYLINE, GLYPHS)
       ------------------------------------------------------------------------ */
    function buildStars() {
      stars.length = 0;
      const rng = mulberry32(0x1337BEEF);
      const tones = [PAL.bone, PAL.bone, PAL.cyan, PAL.violet, PAL.gold, PAL.acid];
      const maxSkyY = Math.max(40, horizonY - 6);
      for (let i = 0; i < STAR_COUNT; i++) {
        stars.push({
          u: rng(),                          // normalized x [0..1)
          v: rng() * 0.96,                   // normalized sky y [0..0.96)
          x: Math.floor(rng() * W),
          y: Math.floor(rng() * maxSkyY),
          phase: rng() * Math.PI * 2,
          speed: 0.6 + rng() * 1.9,
          baseAlpha: 0.12 + rng() * 0.28,
          depth: 0.3 + rng() * 0.7,
          rgb: tones[(rng() * tones.length) | 0],
          hub: rng() < 0.24,                 // slightly brighter telemetry node
        });
      }
    }

    function buildSkyline() {
      backTowers.length = 0;
      frontTowers.length = 0;
      windows.length = 0;
      beacons.length = 0;

      const rng = mulberry32(0x5049584C); // 'PIXL'
      const maxTowerH = clamp(Math.floor(H * 0.16), 34, 76);

      // 1. Back distant silhouette ridge (#080813)
      let bx = -4;
      while (bx < W + 8) {
        const bw = (8 + ((rng() * 16) | 0)) & ~1;
        // Dip slightly near dead-center channel so Mumbai (left) <-> Wall St (right) read as twin financial hubs
        const centerDist = Math.abs((bx + bw * 0.5) / Math.max(1, W) - 0.5) * 2;
        const envelope = 0.38 + 0.62 * clamp(centerDist * 1.25, 0.18, 1);
        const bh = Math.max(6, Math.floor((10 + rng() * (maxTowerH * 0.72)) * envelope));
        backTowers.push({
          x: bx,
          w: bw,
          h: bh,
          stepW: rng() > 0.55 ? Math.max(4, bw - 4) : 0,
          stepH: Math.floor(2 + rng() * 5),
        });
        bx += bw - 1;
      }

      // 2. Front stepped skyline (#0c0c1a): Left = Mumbai / Dalal St, Center = Relay, Right = Wall St
      const landmarkLeftX = Math.floor(W * 0.155);
      const landmarkMidX = Math.floor(W * 0.495);
      const landmarkRightX = Math.floor(W * 0.835);
      let usedLeft = false;
      let usedMid = false;
      let usedRight = false;

      let fx = 0;
      while (fx < W) {
        const gap = rng() < 0.22 ? (2 + ((rng() * 5) | 0)) : 0;
        fx += gap;
        if (fx >= W) break;

        let fw = 10 + ((rng() * 15) | 0);
        let fh = 10 + ((rng() * (maxTowerH * 0.64)) | 0);
        let style = 'block'; // 'block' | 'bse' | 'dome' | 'relay' | 'wtc' | 'deco' | 'nyse'
        let isBeaconTower = false;
        let beaconLabel = '';

        if (!usedLeft && fx >= landmarkLeftX - 8) {
          // Iconic BSE Phiroze Jeejeebhoy Tower (Mumbai) with rooftop ticker fascia
          usedLeft = true;
          fw = clamp(Math.floor(W * 0.036), 14, 24);
          fh = Math.floor(maxTowerH * 0.92);
          style = 'bse';
          isBeaconTower = true;
          beaconLabel = 'BOM';
        } else if (!usedMid && fx >= landmarkMidX - 6) {
          // Central Trans-Oceanic Telemetry Spire
          usedMid = true;
          fw = clamp(Math.floor(W * 0.026), 10, 16);
          fh = Math.floor(maxTowerH * 0.76);
          style = 'relay';
          isBeaconTower = true;
          beaconLabel = 'RLY';
        } else if (!usedRight && fx >= landmarkRightX - 8) {
          // Lower Manhattan / Wall St Spire Tower
          usedRight = true;
          fw = clamp(Math.floor(W * 0.034), 14, 22);
          fh = maxTowerH;
          style = 'wtc';
          isBeaconTower = true;
          beaconLabel = 'NYC';
        } else {
          const u = fx / Math.max(1, W);
          // Subtle twin-hub height envelope
          const hubFactor = u < 0.42
            ? 0.65 + 0.35 * Math.sin((u / 0.42) * Math.PI)
            : u > 0.58
              ? 0.68 + 0.35 * Math.sin(((u - 0.58) / 0.42) * Math.PI)
              : 0.36;
          fh = Math.max(7, Math.floor(fh * hubFactor));

          if (u < 0.40 && rng() < 0.24 && fw >= 12) {
            style = 'dome'; // Mumbai heritage stepped crown
          } else if (u > 0.60 && rng() < 0.28 && fw >= 12) {
            style = rng() < 0.45 ? 'nyse' : 'deco'; // Wall St setback spire / NYSE pediment
          }
        }

        const tower = { x: fx, w: fw, h: fh, style };
        frontTowers.push(tower);

        // Populate tiny flickering pixel office windows inside tower bounds
        const marginX = 2;
        const topPad = style === 'bse' ? 6 : 4;
        const botPad = 3;
        const colStep = 3;
        const rowStep = 3;
        const winTones = [PAL.gold, PAL.gold, PAL.bone, PAL.cyan, PAL.violet, PAL.acid];

        for (let wy = horizonY - fh + topPad; wy < horizonY - botPad; wy += rowStep) {
          // Realistic dark unlit floors
          if (rng() < 0.28) continue;
          for (let wx = fx + marginX; wx <= fx + fw - marginX - 1; wx += colStep) {
            if (rng() < 0.58) continue;
            windows.push({
              x: wx,
              y: wy,
              w: rng() < 0.25 && (wx + 2 <= fx + fw - marginX) ? 2 : 1,
              rgb: winTones[(rng() * winTones.length) | 0],
              baseAlpha: 0.10 + rng() * 0.13,
              seed: (rng() * 1000) | 0,
              rate: 0.35 + rng() * 1.4,
            });
          }
        }

        // Attach miniature rooftop pixel ticker beacon on the 3 landmark towers
        if (isBeaconTower) {
          const mastH = style === 'wtc' ? 11 : style === 'relay' ? 9 : 7;
          const crownY = horizonY - fh;
          beacons.push({
            id: beaconLabel,
            x: fx,
            w: fw,
            crownY,
            tipX: fx + (fw >> 1),
            tipY: crownY - mastH,
            mastH,
            phase: rng() * 6.28,
            color: beaconLabel === 'BOM' ? PAL.gold : beaconLabel === 'NYC' ? PAL.acid : PAL.cyan,
          });
        }

        fx += fw + (rng() < 0.45 ? 1 : 0);
      }
    }

    function createGlyph(rng, initialSpread = true) {
      const types = [
        'usd', 'inr', 'eur', 'gbp', 'jpy',
        'usd', 'inr',
        'up', 'down',
        'candleSolid', 'candleHollow', 'candleSolid',
      ];
      const kind = types[(rng() * types.length) | 0];
      const tones = [PAL.bone, PAL.cyan, PAL.violet, PAL.gold, PAL.acid, PAL.ember];
      let rgb = tones[(rng() * tones.length) | 0];
      if (kind === 'up') rgb = PAL.acid;
      else if (kind === 'down') rgb = PAL.ember;
      else if (kind === 'inr') rgb = rng() < 0.6 ? PAL.cyan : PAL.gold;
      else if (kind === 'usd') rgb = rng() < 0.6 ? PAL.acid : PAL.bone;

      return {
        kind,
        x: rng() * Math.max(1, W),
        y: initialSpread ? rng() * Math.max(1, H) : (market.biasSmooth >= 0 ? H + 8 : -8),
        vx: 0,
        vy: 0,
        speed: 3.5 + rng() * 7.5,          // canvas px / sec (~7-22 screen px/s)
        swayAmp: 2.0 + rng() * 5.0,
        swayFreq: 0.35 + rng() * 0.85,
        phase: rng() * Math.PI * 2,
        alpha: 0.11 + rng() * 0.13,      // crisp low opacity so UI text stays 100% legible
        rgb,
        reactive: kind === 'candleSolid' || kind === 'candleHollow' || kind === 'up' || kind === 'down',
      };
    }

    function buildGlyphs() {
      glyphs.length = 0;
      const rng = mulberry32(0x8B17F00D);
      for (let i = 0; i < GLYPH_COUNT; i++) {
        glyphs.push(createGlyph(rng, true));
      }
    }

    function resize() {
      const vw = Math.max(320, window.innerWidth || document.documentElement.clientWidth || 1440);
      const vh = Math.max(240, window.innerHeight || document.documentElement.clientHeight || 900);
      const nw = Math.max(160, Math.round(vw * SCALE));
      const nh = Math.max(120, Math.round(vh * SCALE));
      if (nw === W && nh === H) return;

      const prevW = W || nw;
      const prevH = H || nh;
      W = nw;
      H = nh;
      horizonY = Math.floor(H * 0.78); // Bottom ~22% is the 3D synth-pixel perspective grid

      canvas.width = W;
      canvas.height = H;
      ctx.imageSmoothingEnabled = false;

      if (!stars.length) {
        buildStars();
      } else {
        const maxSkyY = Math.max(40, horizonY - 6);
        for (let i = 0; i < stars.length; i++) {
          stars[i].x = Math.floor(stars[i].u * W);
          stars[i].y = Math.floor(stars[i].v * maxSkyY);
        }
      }

      if (!glyphs.length) {
        buildGlyphs();
      } else {
        const sx = W / prevW;
        const sy = H / prevH;
        for (let i = 0; i < glyphs.length; i++) {
          glyphs[i].x = clamp(glyphs[i].x * sx, 0, W);
          glyphs[i].y = clamp(glyphs[i].y * sy, 0, H);
        }
      }

      if (isMotionPaused()) {
        renderFrame(simTime, 0, true);
      }
    }

    function isMotionPaused() {
      return Boolean(
        reducedPref ||
        appMotionPaused ||
        document.documentElement.classList.contains('motion-paused')
      );
    }

    /* ------------------------------------------------------------------------
       SHOCKWAVE & TELEMETRY PULSE SPAWNERS
       ------------------------------------------------------------------------ */
    function spawnHorizonWave(strength = 1) {
      if (isMotionPaused() || document.hidden || !W || !H) return;
      if (ripples.length > 10) ripples.shift();

      // Alternate subtly between horizon center and active landmark beacons
      let ox = W * 0.5;
      if (beacons.length && Math.random() < 0.38) {
        const b = beacons[(Math.random() * beacons.length) | 0];
        ox = b.tipX;
      }

      ripples.push({
        kind: 'horizon',
        x: ox,
        y: horizonY,
        r: 4,
        maxR: Math.max(70, W * (0.22 + 0.12 * strength)),
        speed: 58 + 26 * strength,
        alpha: 0.20 * clamp(strength, 0.7, 1.25),
        rgb: market.colCur.slice(),
      });

      // Spawn 1-2 perspective rail data glints shooting down the horizon grid
      if (gridPulses.length < 8) {
        gridPulses.push({
          lane: ((Math.random() * 9) | 0) - 4,
          t: 0.01,
          speed: 0.65 + Math.random() * 0.55,
          rgb: market.colCur.slice(),
        });
      }
    }

    function spawnClickRipple(clientX, clientY) {
      if (isMotionPaused() || document.hidden || !W || !H) return;
      const cx = clientX * SCALE;
      const cy = clientY * SCALE;
      if (ripples.length > 12) ripples.splice(0, 2);

      ripples.push({
        kind: 'click',
        x: cx,
        y: cy,
        r: 2,
        maxR: 54,
        speed: 78,
        alpha: 0.34,
        rgb: market.biasSmooth < -0.08 ? PAL.ember.slice() : PAL.acid.slice(),
        skipMod: 0,
      });
      ripples.push({
        kind: 'click',
        x: cx,
        y: cy,
        r: 0,
        maxR: 36,
        speed: 48,
        alpha: 0.24,
        rgb: PAL.cyan.slice(),
        skipMod: 2,
      });

      // Gently radial-kick nearby floating micro-glyphs on click
      for (let i = 0; i < glyphs.length; i++) {
        const g = glyphs[i];
        const dx = g.x - cx;
        const dy = g.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.25 && d2 < 5200) {
          const d = Math.sqrt(d2);
          const kick = (1 - d / 72) * 34;
          g.vx += (dx / d) * kick;
          g.vy += (dy / d) * kick;
        }
      }
    }

    /* ------------------------------------------------------------------------
       LAYER RENDERERS
       ------------------------------------------------------------------------ */

    // LAYER 1: Calm pixel starfield
    function drawStarfield(t, staticMode) {
      const parX = staticMode ? 0 : Math.round(pointer.normX * -5);
      const parY = staticMode ? 0 : Math.round(pointer.normY * -3);
      const maxSkyY = horizonY - 2;

      // 1a. Twinkling 1x1 canvas pixels (= crisp 2px screen nodes)
      for (let i = 0; i < stars.length; i++) {
        const s = stars[i];
        const sx = (s.x + Math.round(parX * s.depth) + W) % W;
        const sy = clamp(s.y + Math.round(parY * s.depth), 1, maxSkyY);
        s._sx = sx;
        s._sy = sy;

        const tw = staticMode
          ? 0.65
          : 0.5 + 0.5 * Math.sin(t * s.speed + s.phase);
        // Quantize alpha into 4 discrete 8-bit steps
        const qTw = ((tw * 4) | 0) / 3;
        const alpha = s.baseAlpha * (0.45 + 0.75 * qTw);
        ctx.fillStyle = rgbCss(s.rgb, alpha);
        ctx.fillRect(sx, sy, 1, 1);

        // Occasional subtle pixel cross-glint on hub telemetry nodes
        if (s.hub && qTw > 0.9 && !staticMode) {
          ctx.fillStyle = rgbCss(s.rgb, alpha * 0.35);
          ctx.fillRect(sx - 1, sy, 1, 1);
          ctx.fillRect(sx + 1, sy, 1, 1);
          ctx.fillRect(sx, sy - 1, 1, 1);
          ctx.fillRect(sx, sy + 1, 1, 1);
        }
      }

      // 1b. Retired: pointer-proximity constellations. Stars stay as a calm field.
    }

    // LAYER 2: Distant Pixelated Financial Skyline Silhouette (Mumbai <-> Wall Street)
    function drawSkyline(t, staticMode) {
      // Subtle ordered-Bayer dithered horizon atmospheric glow behind the ultra-dark skyline
      const glowH = 26;
      const glowTop = Math.max(0, horizonY - glowH);
      const glowPulse = 1 + market.tickFlash * 0.35;
      for (let y = glowTop; y < horizonY; y++) {
        const u = (y - glowTop) / glowH; // 0 at top -> 1 at horizon
        const bandAlpha = u * u * 0.145 * glowPulse;
        if (bandAlpha < 0.008) continue;
        // Stepped Bayer dither strip every 2px for authentic retro atmosphere
        ctx.fillStyle = rgbCss(market.colCur, bandAlpha);
        const by = (y & 3) << 2;
        for (let x = 0; x < W; x += 2) {
          if (u > BAYER4[by + (x & 3)] * 0.82) {
            ctx.fillRect(x, y, 2, 1);
          }
        }
      }

      // 2a. Back distant ridge (#080813)
      const backShift = staticMode ? 0 : Math.round(pointer.normX * -2);
      ctx.fillStyle = PAL.skyBack;
      for (let i = 0; i < backTowers.length; i++) {
        const b = backTowers[i];
        const bx = b.x + backShift;
        const by = horizonY - b.h;
        ctx.fillRect(bx, by, b.w, b.h);
        if (b.stepW > 0) {
          ctx.fillRect(bx + ((b.w - b.stepW) >> 1), by - b.stepH, b.stepW, b.stepH);
        }
      }

      // 2b. Front stepped Mumbai <-> Wall Street skyline (#0c0c1a)
      const frontShift = staticMode ? 0 : Math.round(pointer.normX * -4);
      for (let i = 0; i < frontTowers.length; i++) {
        const tw = frontTowers[i];
        const tx = tw.x + frontShift;
        const ty = horizonY - tw.h;

        ctx.fillStyle = PAL.skyFront;
        ctx.fillRect(tx, ty, tw.w, tw.h);

        // Architectural stepped crowns (Mumbai domes, BSE fascia, Wall St setbacks, NYSE pediment)
        if (tw.style === 'bse') {
          ctx.fillRect(tx + 2, ty - 3, tw.w - 4, 3);
          ctx.fillStyle = PAL.skyTrim;
          ctx.fillRect(tx, ty, tw.w, 1);
        } else if (tw.style === 'wtc') {
          ctx.fillRect(tx + 2, ty - 4, tw.w - 4, 4);
          ctx.fillRect(tx + 4, ty - 7, Math.max(4, tw.w - 8), 3);
          ctx.fillStyle = PAL.skyTrim;
          ctx.fillRect(tx + 2, ty - 4, tw.w - 4, 1);
        } else if (tw.style === 'deco') {
          const s1 = Math.max(4, tw.w - 4);
          const s2 = Math.max(2, tw.w - 8);
          ctx.fillRect(tx + ((tw.w - s1) >> 1), ty - 3, s1, 3);
          ctx.fillRect(tx + ((tw.w - s2) >> 1), ty - 5, s2, 2);
          ctx.fillRect(tx + (tw.w >> 1), ty - 8, 1, 3);
        } else if (tw.style === 'dome') {
          const dw = Math.max(6, tw.w - 4);
          const dx = tx + ((tw.w - dw) >> 1);
          ctx.fillRect(dx, ty - 2, dw, 2);
          ctx.fillRect(dx + 2, ty - 4, Math.max(2, dw - 4), 2);
          ctx.fillRect(tx + (tw.w >> 1), ty - 6, 1, 2);
        } else if (tw.style === 'nyse') {
          // Stepped triangular pediment + subtle column slits
          ctx.fillRect(tx + 1, ty - 2, tw.w - 2, 2);
          ctx.fillRect(tx + 3, ty - 3, Math.max(2, tw.w - 6), 1);
          ctx.fillStyle = PAL.skyTrim;
          for (let cx = tx + 2; cx < tx + tw.w - 2; cx += 3) {
            ctx.fillRect(cx, ty + 3, 1, Math.max(3, tw.h - 5));
          }
        } else if (tw.style === 'relay') {
          ctx.fillRect(tx + 2, ty - 3, Math.max(4, tw.w - 4), 3);
        }

        // Ultra-subtle 1px roofline rim glint
        ctx.fillStyle = rgbCss(market.colCur, 0.14);
        ctx.fillRect(tx, ty, tw.w, 1);
      }

      // 2c. Flickering 1x1 / 2x1 pixel office windows
      const qTime = staticMode ? 12 : Math.floor(t * 2.2);
      for (let i = 0; i < windows.length; i++) {
        const w = windows[i];
        // Deterministic stepped window state so floors switch cleanly like real offices
        const hVal = ((Math.imul(qTime + w.seed, 2654435761) >>> 24) & 255) / 255;
        if (hVal < 0.24) continue;
        const flick = hVal > 0.9 ? 1.35 : 1.0;
        ctx.fillStyle = rgbCss(w.rgb, w.baseAlpha * flick);
        ctx.fillRect(w.x + frontShift, w.y, w.w, 1);
      }

      // 2d. 3 Miniature Rooftop Pixel Ticker Beacons (Mumbai BSE, Relay, NYC Wall St)
      const tickStep = staticMode ? 0 : Math.floor(t * 9);
      for (let i = 0; i < beacons.length; i++) {
        const b = beacons[i];
        const bx = b.x + frontShift;
        const tipX = b.tipX + frontShift;

        // Antenna mast
        ctx.fillStyle = '#181830';
        ctx.fillRect(tipX, b.tipY, 1, b.mastH);

        // Scrolling miniature 1px rooftop LED ticker band across building crown
        const bandW = Math.max(6, b.w - 4);
        const bandX = bx + 2;
        const bandY = b.crownY + 2;
        ctx.fillStyle = '#06060e';
        ctx.fillRect(bandX, bandY, bandW, 2);
        for (let px = 0; px < bandW; px++) {
          const bit = ((px + tickStep + i * 5) * 7) & 15;
          if (bit < 5) {
            const c = bit < 2 ? market.colCur : bit === 2 ? PAL.gold : PAL.cyan;
            ctx.fillStyle = rgbCss(c, 0.34 + market.tickFlash * 0.25);
            ctx.fillRect(bandX + px, bandY, 1, 1);
          }
        }

        // Blinking pixel aviation/telemetry beacon tip
        const blink = staticMode
          ? 0.55
          : (Math.sin(t * 3.2 + b.phase) > -0.15 ? 0.72 : 0.18) + market.tickFlash * 0.28;
        ctx.fillStyle = rgbCss(b.color, blink * 0.18);
        ctx.fillRect(tipX - 1, b.tipY - 1, 3, 3);
        ctx.fillStyle = rgbCss(b.color, clamp(blink, 0.15, 0.9));
        ctx.fillRect(tipX, b.tipY, 1, 1);
      }
    }

    // LAYER 3: Perspective 3D Synth-Pixel Horizon Grid (Bottom ~22% of Viewport)
    function drawPerspectiveGrid(staticMode) {
      const gridH = H - horizonY;
      if (gridH < 8) return;

      // Dark obsidian ground plane base so grid lines sit cleanly over pure dark void
      ctx.fillStyle = 'rgba(5,5,11,0.92)';
      ctx.fillRect(0, horizonY, W, gridH);

      // Subtle horizon glow spill onto top of ground plane
      const spillH = Math.min(14, gridH);
      for (let dy = 0; dy < spillH; dy++) {
        const a = (1 - dy / spillH) * (0.12 + market.tickFlash * 0.07);
        ctx.fillStyle = rgbCss(market.colCur, a);
        ctx.fillRect(0, horizonY + dy, W, 1);
      }

      // Vanishing point with subtle pointer parallax
      const vpX = Math.round(W * 0.5 + (staticMode ? 0 : pointer.normX * 14));

      // 3a. Radial longitudinal perspective rays (stepped pixel lines)
      const numRays = 20;
      const bottomSpan = W * 1.95;
      for (let i = -numRays / 2; i <= numRays / 2; i++) {
        const norm = i / (numRays / 2); // -1 .. +1
        const botX = Math.round(vpX + norm * bottomSpan);
        const topX = Math.round(vpX + norm * (W * 0.08));
        const isMajor = (Math.abs(i) % 4) === 0;
        const rayAlpha = (isMajor ? 0.21 : 0.105) * (1 - Math.abs(norm) * 0.30) + market.tickFlash * 0.05;
        const col = isMajor ? market.colCur : market.colSec;
        ctx.fillStyle = rgbCss(col, rayAlpha);
        plotPixelLine(ctx, topX, horizonY + 1, botX, H - 1, 1);
      }

      // 3b. Scrolling quantized horizontal depth lines
      const slices = 11;
      const phase = staticMode ? 0.35 : (gridScroll % 1);
      for (let s = 0; s < slices; s++) {
        const u = (s + phase) / slices; // (0..1) from horizon -> foreground
        if (u <= 0.02) continue;
        const persp = Math.pow(u, 2.15);
        const y = horizonY + Math.floor(persp * gridH);
        if (y <= horizonY || y >= H) continue;

        const lineAlpha = (0.048 + persp * 0.185) + market.tickFlash * 0.05;
        const mixT = clamp(u * 1.1, 0, 1);
        const r = lerp(market.colSec[0], market.colCur[0], mixT);
        const g = lerp(market.colSec[1], market.colCur[1], mixT);
        const b = lerp(market.colSec[2], market.colCur[2], mixT);
        ctx.fillStyle = rgbCss([r, g, b], lineAlpha);
        ctx.fillRect(0, y, W, 1);
      }

      // 3c. Crisp 1px horizon divider line
      ctx.fillStyle = rgbCss(market.colCur, 0.32 + market.tickFlash * 0.14);
      ctx.fillRect(0, horizonY, W, 1);

      // 3d. Live tick data-packet glints zipping down longitudinal rails
      if (!staticMode && gridPulses.length) {
        for (let i = gridPulses.length - 1; i >= 0; i--) {
          const gp = gridPulses[i];
          const persp = Math.pow(gp.t, 2.15);
          const norm = gp.lane / 10;
          const topX = vpX + norm * (W * 0.08);
          const botX = vpX + norm * bottomSpan;
          const px = Math.round(lerp(topX, botX, persp));
          const py = horizonY + Math.floor(persp * gridH);
          if (py > horizonY && py < H && px >= 0 && px < W) {
            ctx.fillStyle = rgbCss(gp.rgb, (1 - gp.t * 0.5) * 0.55);
            ctx.fillRect(px - 1, py, 2, 1);
          }
        }
      }
    }

    // LAYER 4: 12 Market-Reactive 8-Bit Micro-Glyphs (shockwaves retired)
    function updateAndDrawGlyphs(t, dt, staticMode) {
      // Upward drift (-1) when bullish/neutral, downward (+1) when bearish
      const dirSign = market.biasSmooth < -0.04 ? 1 : -1;
      const driftScale = 0.65 + Math.abs(market.biasSmooth) * 0.95;
      const repelR = 72;
      const repelR2 = repelR * repelR;

      for (let i = 0; i < glyphs.length; i++) {
        const g = glyphs[i];

        if (!staticMode && dt > 0) {
          // Pointer repulsion + vortex swirl
          if (pointer.active > 0.05) {
            const dx = g.x - pointer.x;
            const dy = g.y - pointer.y;
            const d2 = dx * dx + dy * dy;
            if (d2 > 0.2 && d2 < repelR2) {
              const d = Math.sqrt(d2);
              const falloff = (1 - d / repelR) * pointer.active;
              const nx = dx / d;
              const ny = dy / d;
              // Radial push + tangential swirl + subtle pointer wake
              const push = falloff * 58 * dt;
              const swirl = falloff * 38 * dt;
              g.vx += nx * push - ny * swirl + pointer.vx * falloff * 0.08 * dt;
              g.vy += ny * push + nx * swirl + pointer.vy * falloff * 0.08 * dt;
            }
          }

          // Smooth exponential velocity damping
          const damp = Math.exp(-dt * 4.2);
          g.vx *= damp;
          g.vy *= damp;

          const sway = Math.cos(t * g.swayFreq + g.phase) * g.swayAmp;
          g.x += (sway * 0.35 + g.vx) * dt;
          g.y += (dirSign * g.speed * driftScale + g.vy) * dt;

          // Seamless screen wrap
          if (g.y < -10) g.y = H + 9;
          else if (g.y > H + 10) g.y = -9;
          if (g.x < -10) g.x = W + 9;
          else if (g.x > W + 10) g.x = -9;
        }

        // Choose sprite & live market-reactive tint for candlesticks/arrows
        let spriteKey = g.kind;
        let rgb = g.rgb;
        if (g.reactive) {
          if (g.kind === 'up' || g.kind === 'down') {
            spriteKey = market.biasSmooth < -0.12
              ? (i % 3 === 0 ? 'up' : 'down')
              : market.biasSmooth > 0.12
                ? (i % 3 === 0 ? 'down' : 'up')
                : g.kind;
            rgb = spriteKey === 'up' ? PAL.acid : PAL.ember;
          } else {
            // 3x9 pixel candlestick tinted by market regime
            rgb = (i % 2 === 0)
              ? (market.biasSmooth < -0.05 ? PAL.ember : PAL.acid)
              : market.colCur;
          }
        }

        const sp = SPRITES[spriteKey];
        if (!sp) continue;

        const speedBoost = clamp(Math.hypot(g.vx, g.vy) / 28, 0, 1) * 0.12;
        const pulse = staticMode ? 1 : (0.82 + 0.18 * Math.sin(t * 1.4 + g.phase));
        const alpha = clamp(g.alpha * pulse + speedBoost, 0.04, 0.28);

        const gx = Math.round(g.x);
        const gy = Math.round(g.y);
        ctx.fillStyle = rgbCss(rgb, alpha);

        const pts = sp.pts;
        for (let p = 0; p < pts.length; p += 2) {
          ctx.fillRect(gx + pts[p], gy + pts[p + 1], 1, 1);
        }
      }
    }

    function updateAndDrawRipples(dt, staticMode) {
      if (staticMode) return;

      for (let i = ripples.length - 1; i >= 0; i--) {
        const rp = ripples[i];
        rp.r += rp.speed * dt;
        if (rp.r >= rp.maxR) {
          ripples.splice(i, 1);
          continue;
        }
        const life = 1 - rp.r / rp.maxR;
        const a = rp.alpha * life * life;
        if (a < 0.012) continue;

        ctx.fillStyle = rgbCss(rp.rgb, a);
        if (rp.kind === 'horizon') {
          plotHorizonPulse(ctx, rp.x, rp.y, rp.r, rp.r * 0.36, H);
        } else {
          plotPixelCircle(ctx, rp.x, rp.y, rp.r, rp.skipMod || 0);
        }
      }

      for (let i = gridPulses.length - 1; i >= 0; i--) {
        gridPulses[i].t += gridPulses[i].speed * dt;
        if (gridPulses[i].t >= 1) gridPulses.splice(i, 1);
      }
    }

    /* ------------------------------------------------------------------------
       MASTER COMPOSITE RENDER & VISIBILITY-GATED rAF LOOP
       ------------------------------------------------------------------------ */
    function renderFrame(t, dt, staticMode) {
      if (!W || !H) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, W, H);

      drawStarfield(t, staticMode);
      drawPerspectiveGrid(staticMode);
      updateAndDrawGlyphs(t, dt, staticMode);
    }

    function stepLoop(now) {
      if (document.hidden || isMotionPaused()) {
        rafId = 0;
        if (isMotionPaused() && !document.hidden) {
          renderFrame(simTime, 0, true);
        }
        return;
      }

      rafId = requestAnimationFrame(stepLoop);

      // Ambient backdrop is decorative: 30fps is indistinguishable from 144fps here.
      if (now - lastNow < 32) return;

      const dt = clamp((now - lastNow) / 1000, 0.001, 0.05);
      lastNow = now;
      simTime += dt;

      // Smooth market regime interpolation
      const colorEase = 1 - Math.exp(-dt * 2.6);
      market.biasSmooth = lerp(market.biasSmooth, market.biasTarget, colorEase);
      for (let c = 0; c < 3; c++) {
        market.colCur[c] = lerp(market.colCur[c], market.colTarget[c], colorEase);
        market.colSec[c] = lerp(market.colSec[c], market.colSecTarget[c], colorEase);
      }
      market.tickFlash = Math.max(0, market.tickFlash - dt * 2.2);

      // Perspective horizon scroll modulated gently by market volatility
      const gridSpeed = 0.28 + clamp(market.vol, 0.2, 2.2) * 0.14;
      gridScroll = (gridScroll + dt * gridSpeed) % 1;

      // Decay pointer activity gently when idle
      const idleSec = (now - pointer.lastMoveMs) / 1000;
      const targetActive = idleSec < 4.5 ? 1 : 0;
      pointer.active = lerp(pointer.active, targetActive, 1 - Math.exp(-dt * 3.5));
      pointer.vx *= Math.exp(-dt * 8);
      pointer.vy *= Math.exp(-dt * 8);

      renderFrame(simTime, dt, false);
    }

    function startLoop() {
      if (document.hidden) return;
      if (isMotionPaused()) {
        stopLoop();
        renderFrame(simTime, 0, true);
        return;
      }
      if (!rafId) {
        lastNow = performance.now();
        rafId = requestAnimationFrame(stepLoop);
      }
    }

    function stopLoop() {
      if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    /* ------------------------------------------------------------------------
       EVENT LISTENERS (POINTER, MARKET SSE EVENTS, MOTION & VISIBILITY)
       ------------------------------------------------------------------------ */
    window.addEventListener('resize', resize, { passive: true });

    window.addEventListener('pointermove', (e) => {
      const nx = e.clientX * SCALE;
      const ny = e.clientY * SCALE;
      if (pointer.x > -9000) {
        pointer.vx = clamp((nx - pointer.x) * 18, -260, 260);
        pointer.vy = clamp((ny - pointer.y) * 18, -260, 260);
      }
      pointer.x = nx;
      pointer.y = ny;
      pointer.normX = clamp((e.clientX / Math.max(1, window.innerWidth)) - 0.5, -0.5, 0.5);
      pointer.normY = clamp((e.clientY / Math.max(1, window.innerHeight)) - 0.5, -0.5, 0.5);
      pointer.active = 1;
      pointer.lastMoveMs = performance.now();
    }, { passive: true });

    document.addEventListener('pointerleave', () => {
      pointer.lastMoveMs = 0;
    }, { passive: true });

    // Live market snapshot & tick reactivity
    window.addEventListener('pixl:snapshot', (e) => {
      const breadth = e.detail?.derived?.breadth || window.PIXL?.getDerived?.()?.breadth;
      if (breadth) syncMarketTargets(breadth);
      if (isMotionPaused() && !document.hidden) {
        market.colCur = market.colTarget.slice();
        market.colSec = market.colSecTarget.slice();
        market.biasSmooth = market.biasTarget;
        renderFrame(simTime, 0, true);
      }
    });

    window.addEventListener('pixl:ticks', (e) => {
      const breadth = e.detail?.derived?.breadth || window.PIXL?.getDerived?.()?.breadth;
      if (breadth) syncMarketTargets(breadth);

      const updates = e.detail?.updates;
      if (Array.isArray(updates) && updates.length) {
        market.tickFlash = clamp(market.tickFlash + 0.38, 0, 1);
      }
    });

    window.addEventListener('pixl:select', () => {
      market.tickFlash = clamp(market.tickFlash + 0.45, 0, 1);
    });

    // Accessibility & motion-pause listeners
    window.addEventListener('pixl:motion', (e) => {
      appMotionPaused = Boolean(
        e.detail?.paused ?? document.documentElement.classList.contains('motion-paused')
      );
      if (isMotionPaused()) {
        stopLoop();
        renderFrame(simTime, 0, true);
      } else {
        startLoop();
      }
    });

    const onReducedChange = (ev) => {
      reducedPref = ev.matches;
      if (isMotionPaused()) {
        stopLoop();
        renderFrame(simTime, 0, true);
      } else {
        startLoop();
      }
    };
    if (typeof mqlReduced.addEventListener === 'function') {
      mqlReduced.addEventListener('change', onReducedChange);
    }

    if (typeof MutationObserver === 'function') {
      new MutationObserver(() => {
        const pausedNow = document.documentElement.classList.contains('motion-paused');
        if (pausedNow !== appMotionPaused) {
          appMotionPaused = pausedNow;
          if (isMotionPaused()) {
            stopLoop();
            renderFrame(simTime, 0, true);
          } else {
            startLoop();
          }
        }
      }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    }

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    });

    // Boot world
    pullInitialDerived();
    resize();
    renderFrame(0, 0, isMotionPaused());
    startLoop();

    // Deferred sync check in case app.js snapshot arrived right after defer script load
    setTimeout(() => {
      if (pullInitialDerived() && isMotionPaused() && !document.hidden) {
        renderFrame(simTime, 0, true);
      }
    }, 900);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBgWorld, { once: true });
  } else {
    initBgWorld();
  }
})();
