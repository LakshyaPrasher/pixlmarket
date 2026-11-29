/* ============================================================================
   PIXL MARKET — Zero-Dependency 3D Pixel / Voxel Renderer
   - Low-res software Z-buffered 3D rasterizer + 4x4 Bayer ordered dithering
   - #voxelStage: one calm, live-reactive gold vault model
   - #relayGlobeStage: retired (host hidden, no mount)
   ============================================================================ */
(() => {
  'use strict';

  if (window.__PIXL_VOXEL3D_BOOTED__) return;
  window.__PIXL_VOXEL3D_BOOTED__ = true;

  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const TAU = Math.PI * 2;
  const DEG = Math.PI / 180;

  /* --------------------------------------------------------------------------
     ENDIAN-SAFE PACKED RGBA & 4x4 BAYER ORDERED DITHERING
     -------------------------------------------------------------------------- */
  const IS_LE = (() => {
    const u32 = new Uint32Array([0x01020304]);
    return new Uint8Array(u32.buffer)[0] === 0x04;
  })();

  function packRGB(r, g, b, a = 255) {
    return IS_LE
      ? ((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)
      : ((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255);
  }

  function hexToPacked(hex, a = 255) {
    const n = parseInt(hex.replace('#', ''), 16);
    return packRGB((n >> 16) & 255, (n >> 8) & 255, n & 255, a);
  }

  // Classic 4x4 Bayer ordered dithering matrix centered around [-0.46875 .. +0.46875]
  const BAYER4 = new Float32Array([
     0 / 16 - 0.5,  8 / 16 - 0.5,  2 / 16 - 0.5, 10 / 16 - 0.5,
    12 / 16 - 0.5,  4 / 16 - 0.5, 14 / 16 - 0.5,  6 / 16 - 0.5,
     3 / 16 - 0.5, 11 / 16 - 0.5,  1 / 16 - 0.5,  9 / 16 - 0.5,
    15 / 16 - 0.5,  7 / 16 - 0.5, 13 / 16 - 0.5,  5 / 16 - 0.5,
  ]);

  // Core PIXL MARKET dark palette
  const COL = {
    INK: hexToPacked('#05050a'),
    STAGE_BG: hexToPacked('#07070f'),
    GLOBE_BG: hexToPacked('#06060c'),
    OUTLINE: hexToPacked('#030307'),
    PEDESTAL_DOT: hexToPacked('#1b1c2e'),
    SHADOW_A: hexToPacked('#040409'),
    SHADOW_B: hexToPacked('#05050b'),
    BONE: hexToPacked('#f4f1ea'),
    ACID: hexToPacked('#d7ff3e'),
    ACID_DIM: hexToPacked('#7fa119'),
    EMBER: hexToPacked('#ff5c2b'),
    EMBER_DIM: hexToPacked('#9e3111'),
    VIOLET: hexToPacked('#7b5cff'),
    VIOLET_DIM: hexToPacked('#433096'),
    CYAN: hexToPacked('#35e0ff'),
    CYAN_DIM: hexToPacked('#176c80'),
    GOLD: hexToPacked('#ffd447'),
    GOLD_BRIGHT: hexToPacked('#fff6bd'),
  };

  // 5-stop discrete pixel-art shading ramps: [deepShadow, shadow, mid, lit, highlight]
  const MAT = {
    GOLD:     ['#3b2504', '#7c5606', '#d9a21b', '#ffd447', '#fff5b8'].map((h) => hexToPacked(h)),
    SILVER:   ['#202636', '#465066', '#8993a6', '#cfd6e3', '#f4f7fb'].map((h) => hexToPacked(h)),
    STEEL:    ['#0e0f1a', '#1b1d30', '#313552', '#525880', '#858cb8'].map((h) => hexToPacked(h)),
    OBSIDIAN: ['#06060c', '#0d0e1a', '#17192e', '#282b4a', '#454978'].map((h) => hexToPacked(h)),
    ACID:     ['#283607', '#587810', '#99c421', '#d7ff3e', '#f3ffba'].map((h) => hexToPacked(h)),
    EMBER:    ['#3b1005', '#7d220d', '#c93c1a', '#ff5c2b', '#ffb59e'].map((h) => hexToPacked(h)),
    CYAN:     ['#072b36', '#105c73', '#1ea1c4', '#35e0ff', '#bff7ff'].map((h) => hexToPacked(h)),
    VIOLET:   ['#1a113d', '#372480', '#583cd1', '#7b5cff', '#c5b8ff'].map((h) => hexToPacked(h)),
    BRONZE:   ['#2b1705', '#5c350b', '#9e5f14', '#de9426', '#ffd447'].map((h) => hexToPacked(h)),
    SAFFRON:  ['#381605', '#78310c', '#c2561b', '#ff843d', '#ffd447'].map((h) => hexToPacked(h)),
    IVORY:    ['#38342d', '#6e6759', '#aba290', '#ded7c8', '#f4f1ea'].map((h) => hexToPacked(h)),
  };

  const MAT_KEYS = Object.keys(MAT);
  const MAT_RAMPS = MAT_KEYS.map((k) => MAT[k]);
  const MAT_ID = {};
  MAT_KEYS.forEach((k, idx) => { MAT_ID[k] = idx; });

  const RIM_UP_RAMP = ['#5d7d12', '#9ec724', '#d7ff3e', '#f2ffad'].map((h) => hexToPacked(h));
  const RIM_DN_RAMP = ['#7d220d', '#c93d1b', '#ff5c2b', '#ffb199'].map((h) => hexToPacked(h));

  /* --------------------------------------------------------------------------
     SCOPED STYLES INJECTION (<style id="pixl-voxel-styles">)
     -------------------------------------------------------------------------- */
  function injectStyles() {
    if (document.getElementById('pixl-voxel-styles')) return;
    const st = document.createElement('style');
    st.id = 'pixl-voxel-styles';
    st.textContent = `
      #voxelStage, #relayGlobeStage {
        position: relative;
        overflow: hidden;
        user-select: none;
        -webkit-user-select: none;
        touch-action: none;
        isolation: isolate;
      }
      #voxelStage { min-height: 210px; background: #07070f; }
      #relayGlobeStage { min-height: 200px; background: #06060c; }
      .vx-canvas, .rg-canvas {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
        display: block;
        image-rendering: pixelated;
        image-rendering: crisp-edges;
        cursor: grab;
      }
      .vx-canvas:active, .rg-canvas:active { cursor: grabbing; }
      .vx-hud-top, .vx-hud-bot, .rg-hud-top, .rg-hud-bot {
        position: absolute;
        left: 7px;
        right: 7px;
        z-index: 4;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 6px;
        pointer-events: none;
      }
      .vx-hud-top, .rg-hud-top { top: 6px; }
      .vx-hud-bot, .rg-hud-bot { bottom: 6px; }
      .vx-badge, .rg-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        padding: 3px 6px;
        background: rgba(5, 5, 10, 0.84);
        border: 1px solid rgba(244, 241, 234, 0.14);
        font-family: var(--pixel, "Silkscreen", monospace);
        font-size: 8px;
        line-height: 1.1;
        letter-spacing: 0.05em;
        color: var(--bone, #f4f1ea);
        white-space: nowrap;
        max-width: calc(100% - 48px);
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .vx-dot, .rg-dot {
        width: 5px;
        height: 5px;
        flex-shrink: 0;
        background: var(--acid, #d7ff3e);
        box-shadow: 0 0 6px rgba(215, 255, 62, 0.75);
        transition: background 0.18s, box-shadow 0.18s, transform 0.18s;
      }
      .vx-dot.is-down {
        background: var(--ember, #ff5c2b);
        box-shadow: 0 0 8px rgba(255, 92, 43, 0.85);
        transform: scale(1.35);
      }
      .vx-dot.is-up {
        background: var(--acid, #d7ff3e);
        box-shadow: 0 0 9px rgba(215, 255, 62, 0.95);
        transform: scale(1.35);
      }
      .vx-zoom-grp, .vx-presets, .rg-beacons {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        pointer-events: auto;
      }
      .vx-zbtn, .vx-pbtn, .rg-bbtn {
        pointer-events: auto;
        background: rgba(8, 8, 16, 0.88);
        border: 1px solid rgba(244, 241, 234, 0.16);
        color: rgba(244, 241, 234, 0.68);
        font-family: var(--pixel, "Silkscreen", monospace);
        font-size: 7.5px;
        line-height: 1;
        padding: 3px 4.5px;
        cursor: pointer;
        transition: background 0.14s, color 0.14s, border-color 0.14s;
      }
      .vx-zbtn { padding: 3px 5px; font-family: var(--mono, monospace); font-size: 9px; font-weight: 700; min-width: 26px; min-height: 26px; display: inline-flex; align-items: center; justify-content: center; }
      .vx-zbtn:hover, .vx-pbtn:hover, .rg-bbtn:hover {
        color: var(--bone, #f4f1ea);
        border-color: var(--bone, #f4f1ea);
        background: rgba(244, 241, 234, 0.08);
      }
      .vx-pbtn.is-on {
        background: var(--acid, #d7ff3e);
        color: var(--ink, #05050a);
        border-color: var(--acid, #d7ff3e);
      }
      .rg-bbtn.is-ping {
        border-color: var(--bcol, #d7ff3e);
        color: var(--bcol, #d7ff3e);
        background: rgba(244, 241, 234, 0.07);
      }
      .vx-hint, .rg-hint {
        padding: 2px 5px;
        background: rgba(5, 5, 10, 0.76);
        border: 1px solid rgba(244, 241, 234, 0.08);
        font-family: var(--mono, "JetBrains Mono", monospace);
        font-size: 7.2px;
        letter-spacing: 0.04em;
        color: rgba(244, 241, 234, 0.56);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .rg-pkt-pill {
        padding: 3px 6px;
        background: rgba(5, 5, 10, 0.84);
        border: 1px solid rgba(53, 224, 255, 0.28);
        font-family: var(--mono, "JetBrains Mono", monospace);
        font-size: 8px;
        letter-spacing: 0.06em;
        color: rgba(244, 241, 234, 0.72);
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
      }
      .rg-pkt-pill b { color: var(--cyan, #35e0ff); font-weight: 600; }
      .vx-corners {
        position: absolute;
        inset: 0;
        pointer-events: none;
        z-index: 3;
      }
      .vx-corners i {
        position: absolute;
        width: 7px;
        height: 7px;
        border-color: var(--acid, #d7ff3e);
        border-style: solid;
        border-width: 0;
        opacity: 0.65;
      }
      .vx-corners i:nth-child(1) { top: 0; left: 0; border-top-width: 2px; border-left-width: 2px; }
      .vx-corners i:nth-child(2) { top: 0; right: 0; border-top-width: 2px; border-right-width: 2px; }
      .vx-corners i:nth-child(3) { bottom: 0; left: 0; border-bottom-width: 2px; border-left-width: 2px; }
      .vx-corners i:nth-child(4) { bottom: 0; right: 0; border-bottom-width: 2px; border-right-width: 2px; }
      @media (max-width: 420px) {
        .vx-hint, .rg-hint { display: none; }
      }
    `;
    document.head.appendChild(st);
  }

  /* --------------------------------------------------------------------------
     INSTRUMENT -> 3D VOXEL MODEL CATALOG (ALL 32 INSTRUMENTS COVERED)
     -------------------------------------------------------------------------- */
  const INDIA_IDS = new Set([
    'NIFTY50', 'SENSEX', 'BANKNIFTY', 'INDIAVIX',
    'RELIANCE', 'TCS', 'HDFCBANK', 'INFY', 'ICICIBANK', 'SBIN',
  ]);
  const USA_IDS = new Set([
    'SP500', 'NASDAQ', 'DOW', 'USVIX',
    'AAPL', 'NVDA', 'MSFT', 'AMZN', 'GOOGL', 'META',
  ]);
  const FX_IDS = new Set([
    'DXY', 'USDINR', 'EURUSD', 'GBPUSD', 'USDJPY', 'USDCHF', 'EURINR', 'GBPINR',
  ]);

  function resolveModelKey(assetId, quote) {
    const id = String(assetId || 'XAU').toUpperCase();
    if (id === 'XAU') return 'AU';
    if (id === 'XAG') return 'AG';
    if (id === 'WTI' || id === 'BRENT') return 'OIL';
    if (FX_IDS.has(id) || (quote && quote.cat === 'currencies')) return 'FX';
    if (INDIA_IDS.has(id) || (quote && quote.cat === 'india')) return 'BULL';
    if (USA_IDS.has(id) || (quote && quote.cat === 'usa')) return 'WS';
    return 'AU';
  }

  /* --------------------------------------------------------------------------
     VOXEL SCULPTURE BUILDER HELPERS
     -------------------------------------------------------------------------- */
  function createVoxelBuilder() {
    const map = new Map();
    const keyOf = (x, y, z) => `${x}|${y}|${z}`;

    return {
      set(x, y, z, matName, part = 0, emissive = 0) {
        const ix = Math.round(x), iy = Math.round(y), iz = Math.round(z);
        map.set(keyOf(ix, iy, iz), {
          x: ix,
          y: iy,
          z: iz,
          mat: MAT_ID[matName] ?? 0,
          part,
          emissive,
        });
      },
      box(x0, y0, z0, x1, y1, z1, matName, part = 0, emissive = 0) {
        const ax = Math.min(x0, x1), bx = Math.max(x0, x1);
        const ay = Math.min(y0, y1), by = Math.max(y0, y1);
        const az = Math.min(z0, z1), bz = Math.max(z0, z1);
        for (let y = ay; y <= by; y++) {
          for (let z = az; z <= bz; z++) {
            for (let x = ax; x <= bx; x++) {
              this.set(x, y, z, matName, part, emissive);
            }
          }
        }
      },
      del(x, y, z) {
        map.delete(keyOf(Math.round(x), Math.round(y), Math.round(z)));
      },
      bake() {
        const arr = Array.from(map.values());
        // Compute exposed 6-face bitmask among static or matching-part neighbors
        const dirs = [
          [1, 0, 0],  // 0: +X
          [-1, 0, 0], // 1: -X
          [0, 1, 0],  // 2: +Y
          [0, -1, 0], // 3: -Y
          [0, 0, 1],  // 4: +Z
          [0, 0, -1], // 5: -Z
        ];
        for (let i = 0; i < arr.length; i++) {
          const v = arr[i];
          let mask = 0;
          for (let d = 0; d < 6; d++) {
            const nb = map.get(keyOf(v.x + dirs[d][0], v.y + dirs[d][1], v.z + dirs[d][2]));
            if (!nb || nb.part !== v.part) mask |= (1 << d);
          }
          v.mask = mask;
        }
        return arr;
      },
    };
  }

  /* --------------------------------------------------------------------------
     MODEL CATALOG (AU is the only model presented in the hero stage)
     parts: 0=static, 1=pumpBeam, 2=pumpRod, 3=pumpCrank, 4=orbitRing, 5=innerCore, 6=bullTail
     -------------------------------------------------------------------------- */
  function buildModels() {
    const models = {};

    // 1. AU — 3D Voxel Gold Bullion Vault Stack
    {
      const b = createVoxelBuilder();
      // Octagonal obsidian & steel vault door plinth
      for (let z = -5; z <= 5; z++) {
        for (let x = -6; x <= 6; x++) {
          if (Math.abs(x) + Math.abs(z) <= 9) {
            b.set(x, -6, z, 'OBSIDIAN');
            if (Math.abs(x) + Math.abs(z) <= 8) b.set(x, -5, z, 'STEEL');
          }
        }
      }
      // Vault corner lock rivets
      [[-5, -3], [5, -3], [-5, 3], [5, 3]].forEach(([rx, rz]) => {
        b.set(rx, -4, rz, 'VIOLET', 0, 0.35);
      });

      // Helper: beveled gold bullion bar along X or Z
      const barAlongX = (cx, y0, cz) => {
        b.box(cx - 3, y0, cz - 1, cx + 3, y0, cz + 1, 'BRONZE');
        b.box(cx - 2, y0 + 1, cz - 1, cx + 2, y0 + 1, 'GOLD');
        b.set(cx - 1, y0 + 1, cz, 'IVORY', 0, 0.3);
      };
      const barAlongZ = (cx, y0, cz) => {
        b.box(cx - 1, y0, cz - 3, cx + 1, y0, cz + 3, 'BRONZE');
        b.box(cx - 1, y0 + 1, cz - 2, cx + 1, y0 + 1, 'GOLD');
        b.set(cx, y0 + 1, cz - 1, 'IVORY', 0, 0.25);
      };

      // Tier 1: 3 parallel bullion bars along X
      barAlongX(-1, -4, -3);
      barAlongX(-1, -4, 0);
      barAlongX(-1, -4, 3);
      // Tier 2: 2 cross-stacked bullion bars along Z
      barAlongZ(-3, -2, 0);
      barAlongZ(1, -2, 0);
      // Tier 3: 2 bullion bars along X
      barAlongX(-1, 0, -2);
      barAlongX(-1, 0, 2);
      // Tier 4: Crown gleaming 999.9 Gold Ingot
      b.box(-4, 2, -1, 2, 2, 1, 'GOLD', 0, 0.15);
      b.box(-3, 3, -1, 1, 3, 1, 'GOLD', 0, 0.35);
      b.set(-2, 3, 0, 'ACID', 0, 0.55); // assay stamp glint

      // Stacked gold coin piles at front-right of vault
      b.box(4, -4, 1, 5, -2, 2, 'GOLD', 0, 0.2);
      b.box(3, -4, 3, 4, -3, 4, 'GOLD', 0, 0.2);

      // Orbiting golden & acid pixel sparkles (part 4)
      [[6, 2, 0, 'GOLD'], [-6, 3, 1, 'ACID'], [0, 5, -4, 'GOLD'], [2, 4, 4, 'IVORY']].forEach(([ox, oy, oz, m]) => {
        b.set(ox, oy, oz, m, 4, 0.8);
      });

      models.AU = {
        key: 'AU',
        label: '3D VOXEL // GOLD VAULT',
        defaultYaw: -0.62,
        defaultPitch: 0.38,
        voxels: b.bake(),
      };
    }

    // 2. AG — 3D Voxel Silver Ingot Obelisk / Crystal
    {
      const b = createVoxelBuilder();
      // Stepped metallic plinth
      b.box(-5, -6, -5, 5, -6, 5, 'OBSIDIAN');
      b.box(-4, -5, -4, 4, -5, 4, 'STEEL');
      b.box(-3, -4, -3, 3, -4, 3, 'SILVER');
      [[-4, -4], [4, -4], [-4, 4], [4, 4]].forEach(([x, z]) => b.set(x, -4, z, 'CYAN', 0, 0.6));

      // Central towering faceted silver-cyan crystal obelisk
      for (let y = -3; y <= 6; y++) {
        const rad = y < 1 ? 2 : y < 4 ? 1 : 0;
        for (let z = -rad; z <= rad; z++) {
          for (let x = -rad; x <= rad; x++) {
            if (rad === 2 && Math.abs(x) === 2 && Math.abs(z) === 2) continue;
            const isVein = (x === 0 && Math.abs(z) === rad && (y + 4) % 2 === 0);
            b.set(x, y, z, isVein ? 'CYAN' : (y >= 4 ? 'IVORY' : 'SILVER'), 0, isVein ? 0.65 : 0.15);
          }
        }
      }
      // Flanking angled crystal shards
      for (let i = 0; i < 5; i++) {
        b.box(-4 - (i >> 2), -3 + i, -1, -3, -3 + i, 0, i === 4 ? 'CYAN' : 'SILVER', 0, i === 4 ? 0.7 : 0.1);
        b.box(3, -3 + i, 0, 4 + (i >> 2), -3 + i, 1, i === 4 ? 'CYAN' : 'SILVER', 0, i === 4 ? 0.7 : 0.1);
      }
      // Levitating orbital silver-cyan ring nodes (part 4)
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * TAU;
        const rx = Math.round(Math.cos(ang) * 5.2);
        const rz = Math.round(Math.sin(ang) * 5.2);
        b.set(rx, 1 + (a % 2), rz, a % 2 === 0 ? 'CYAN' : 'SILVER', 4, 0.65);
      }

      models.AG = {
        key: 'AG',
        label: '3D VOXEL // SILVER OBELISK',
        defaultYaw: 0.55,
        defaultPitch: 0.32,
        voxels: b.bake(),
      };
    }

    // 3. OIL — 3D Voxel Oil Pumpjack / Barrel Rig (animated beam, polish rod & crank)
    {
      const b = createVoxelBuilder();
      // Heavy industrial rig deck
      b.box(-6, -6, -5, 6, -5, 5, 'OBSIDIAN');
      b.box(-5, -5, -4, 5, -5, 4, 'STEEL');
      // Hazard corner stripes
      [[-6, -5], [6, -5], [-6, 5], [6, 5]].forEach(([x, z]) => b.set(x, -4, z, 'EMBER', 0, 0.5));

      // Wellhead housing on left (-X)
      b.box(-5, -4, -1, -4, -3, 1, 'STEEL');
      b.set(-5, -2, 0, 'EMBER', 0, 0.55);

      // A-Frame Samson Derrick Post centered at (0, y, 0)
      for (let y = -4; y <= 2; y++) {
        const spread = y < -1 ? 2 : y < 1 ? 1 : 0;
        b.set(-spread, y, -1, 'STEEL');
        b.set(spread, y, -1, 'STEEL');
        b.set(-spread, y, 1, 'STEEL');
        b.set(spread, y, 1, 'STEEL');
      }
      b.box(-1, 2, -1, 1, 2, 1, 'SILVER'); // Saddle pivot bearing at y=2..3

      // Animated Walking Beam + Curved Horsehead (part 1 — pivots around (0, 3, 0))
      b.box(-4, 3, 0, 4, 4, 0, 'GOLD', 1, 0.15);
      b.box(-4, 3, -1, 3, 3, 1, 'SAFFRON', 1, 0.1);
      // Horsehead arc on left (-5..-4)
      for (let hy = 1; hy <= 5; hy++) {
        b.box(-5, hy, -1, -5, hy, 1, hy >= 4 ? 'GOLD' : 'EMBER', 1, 0.25);
      }
      b.set(-6, 3, 0, 'EMBER', 1, 0.4);
      // Beam tail pin on right
      b.box(4, 3, -1, 4, 4, 1, 'EMBER', 1, 0.25);

      // Animated Reciprocating Polish Rod (part 2)
      for (let ry = -2; ry <= 2; ry++) {
        b.set(-5, ry, 0, ry === 0 ? 'ACID' : 'SILVER', 2, ry === 0 ? 0.6 : 0.2);
      }

      // Gearbox & Animated Counterweight Crank (part 3 — pivots around (3, -2, 0))
      b.box(2, -4, -1, 4, -2, 1, 'STEEL');
      b.box(3, -2, 2, 5, -1, 2, 'EMBER', 3, 0.35);
      b.set(5, -2, 2, 'ACID', 3, 0.65);

      // Twin Ribbed Crude Oil Barrels on front-right deck
      const barrel = (bx, bz) => {
        for (let y = -4; y <= 0; y++) {
          const isRib = (y === -4 || y === -2 || y === 0);
          b.box(bx - 1, y, bz - 1, bx + 1, y, bz + 1, isRib ? 'EMBER' : 'OBSIDIAN', 0, isRib ? 0.35 : 0);
        }
        b.set(bx, -1, bz + 1, 'ACID', 0, 0.75); // Energy hazard badge
        b.set(bx, 1, bz, 'GOLD', 0, 0.3);       // Bung cap
      };
      barrel(-1, 3);
      barrel(3, 3);

      models.OIL = {
        key: 'OIL',
        label: '3D VOXEL // OIL RIG · BBL',
        defaultYaw: -0.48,
        defaultPitch: 0.32,
        voxels: b.bake(),
      };
    }

    // 4. FX — 3D Voxel Rotating Currency Hypercube ($ / ₹ / € / ¥)
    {
      const b = createVoxelBuilder();
      const R = 5;
      // Outer 11x11x11 hollow tesseract frame
      for (let i = -R; i <= R; i++) {
        const edges = [
          [i, -R, -R], [i, R, -R], [i, -R, R], [i, R, R],
          [-R, i, -R], [R, i, -R], [-R, i, R], [R, i, R],
          [-R, -R, i], [R, -R, i], [-R, R, i], [R, R, i],
        ];
        for (let e = 0; e < edges.length; e++) {
          const [x, y, z] = edges[e];
          const isCorner = Math.abs(x) === R && Math.abs(y) === R && Math.abs(z) === R;
          b.set(x, y, z, isCorner ? 'VIOLET' : 'STEEL', 0, isCorner ? 0.65 : 0.08);
        }
      }
      // 4D Tesseract diagonal struts
      [-3, 3].forEach((dx) => {
        [-3, 3].forEach((dy) => {
          [-3, 3].forEach((dz) => {
            b.set(dx, dy, dz, 'CYAN', 0, 0.45);
          });
        });
      });
      // Levitating inner hyper-core (part 5)
      b.box(-1, -1, -1, 1, 1, 1, 'VIOLET', 5, 0.55);
      b.set(0, 0, 0, 'ACID', 5, 0.85);

      // 5x7 Pixel Currency Glyph Inlays on the 4 vertical faces (oriented right-side-up from outside)
      const GLYPHS = {
        USD: [ // $ (+Z front face, ACID)
          '..#..',
          '.####',
          '#.#..',
          '.###.',
          '..#.#',
          '####.',
          '..#..',
        ],
        INR: [ // ₹ (+X right face, CYAN)
          '#####',
          '..#.#',
          '#####',
          '.###.',
          '.#...',
          '..#..',
          '...##',
        ],
        EUR: [ // € (-Z back face, GOLD)
          '..###',
          '.#...',
          '####.',
          '.#...',
          '####.',
          '.#...',
          '..###',
        ],
        JPY: [ // ¥ (-X left face, EMBER)
          '#...#',
          '.#.#.',
          '..#..',
          '#####',
          '..#..',
          '#####',
          '..#..',
        ],
      };

      const stampFace = (rows, matName, mapper) => {
        for (let r = 0; r < rows.length; r++) {
          const wy = 3 - r; // top row r=0 -> y=+3, bottom r=6 -> y=-3
          const line = rows[r];
          for (let c = 0; c < line.length; c++) {
            if (line[c] !== '#') continue;
            const [wx, wz] = mapper(c);
            b.set(wx, wy, wz, matName, 0, 0.72);
          }
        }
      };

      stampFace(GLYPHS.USD, 'ACID',  (c) => [c - 2, R]);     // +Z Front ($)
      stampFace(GLYPHS.INR, 'CYAN',  (c) => [R, 2 - c]);     // +X Right (₹)
      stampFace(GLYPHS.EUR, 'GOLD',  (c) => [2 - c, -R]);    // -Z Back (€)
      stampFace(GLYPHS.JPY, 'EMBER', (c) => [-R, c - 2]);    // -X Left (¥)

      models.FX = {
        key: 'FX',
        label: '3D VOXEL // FX HYPERCUBE',
        defaultYaw: -0.58,
        defaultPitch: 0.34,
        voxels: b.bake(),
      };
    }

    // 5. BULL — 3D Voxel Dalal Street Charging Bull (sculpted horns, hump, stance, tail)
    {
      const b = createVoxelBuilder();
      // Stepped Dalal Street plinth
      b.box(-6, -6, -3, 6, -6, 3, 'OBSIDIAN');
      b.box(-5, -5, -2, 5, -5, 2, 'STEEL');
      b.box(-5, -5, 2, 5, -5, 2, 'SAFFRON', 0, 0.25);

      // Powerful Bronze-Gold Charging Torso & Forequarters (facing +X)
      b.box(-4, -1, -2, 1, 2, 2, 'BRONZE');     // Barrel ribcage
      b.box(1, -2, -2, 4, 2, 2, 'GOLD');        // Muscular chest & shoulders
      b.box(1, 3, -1, 3, 4, 1, 'SAFFRON', 0, 0.2); // Iconic Dalal Street shoulder hump
      b.set(2, 4, 0, 'GOLD', 0, 0.45);          // Golden hump peak
      b.box(-5, -1, -2, -3, 2, 2, 'BRONZE');    // Haunches
      b.box(-2, 2, -1, 0, 2, 1, 'GOLD');        // Dorsal spine ridge

      // Lowered Charging Head & Flared Muzzle
      b.box(4, -1, -1, 6, 1, 1, 'GOLD');
      b.box(4, 1, -2, 5, 2, 2, 'BRONZE');       // Brow ridge
      b.box(6, -2, -1, 7, 0, 1, 'BRONZE');      // Snout
      b.set(7, -1, -1, 'EMBER', 0, 0.6);        // Flared nostrils
      b.set(7, -1, 1, 'EMBER', 0, 0.6);
      // Glowing Acid Eyes
      b.set(5, 1, -2, 'ACID', 0, 0.9);
      b.set(5, 1, 2, 'ACID', 0, 0.9);

      // Sweeping Curved 3D Voxel Horns (Ivory -> Gold tips)
      [-1, 1].forEach((side) => {
        b.set(5, 2, side * 2, 'IVORY', 0, 0.25);
        b.set(6, 2, side * 3, 'IVORY', 0, 0.3);
        b.set(7, 3, side * 3, 'IVORY', 0, 0.35);
        b.set(8, 4, side * 2, 'GOLD', 0, 0.55);
      });

      // 4 Dynamic Charging Legs (front-right hoof raised pawing!)
      // Front-left planted
      b.box(2, -4, -2, 3, -2, -1, 'BRONZE');
      b.set(3, -4, -2, 'GOLD');
      // Front-right raised / charging forward
      b.box(3, -3, 1, 4, -2, 2, 'GOLD');
      b.set(5, -3, 2, 'IVORY', 0, 0.3);
      // Back-left driving leg
      b.box(-5, -4, -2, -4, -2, -1, 'BRONZE');
      b.set(-5, -4, -2, 'GOLD');
      // Back-right braced leg
      b.box(-3, -4, 1, -2, -2, 2, 'BRONZE');
      b.set(-3, -4, 2, 'GOLD');

      // Whipped S-Curve Tail (part 6)
      b.set(-6, 1, 0, 'BRONZE', 6);
      b.set(-6, 2, 0, 'BRONZE', 6);
      b.set(-7, 3, 1, 'SAFFRON', 6, 0.3);
      b.set(-6, 4, 1, 'ACID', 6, 0.65);

      models.BULL = {
        key: 'BULL',
        label: '3D VOXEL // DALAL BULL',
        defaultYaw: -0.68,
        defaultPitch: 0.30,
        voxels: b.bake(),
      };
    }

    // 6. WS — 3D Voxel Wall Street Spire & Bull Crest
    {
      const b = createVoxelBuilder();
      // Manhattan financial plaza base
      b.box(-5, -6, -5, 5, -6, 5, 'OBSIDIAN');
      b.box(-4, -5, -4, 4, -5, 3, 'STEEL');

      // Mini Golden Wall Street Bull statue on front plaza steps (+Z)
      b.box(-1, -5, 4, 1, -5, 5, 'STEEL');
      b.box(-1, -4, 4, 1, -4, 4, 'GOLD', 0, 0.45);
      b.set(1, -3, 4, 'GOLD', 0, 0.6);

      // Tier 1 Skyscraper Podium (y = -4..-2)
      b.box(-3, -4, -3, 3, -2, 2, 'OBSIDIAN');
      // Illuminated vertical trading-floor windows & corner columns
      for (let y = -4; y <= -2; y++) {
        b.set(-3, y, -3, 'STEEL'); b.set(3, y, -3, 'STEEL');
        b.set(-3, y, 2, 'STEEL');  b.set(3, y, 2, 'STEEL');
        if (y === -3) {
          // Wrap-around glowing NASDAQ/NYSE ticker band
          for (let x = -3; x <= 3; x++) {
            b.set(x, y, 2, (x & 1) ? 'CYAN' : 'VIOLET', 0, 0.7);
            b.set(x, y, -3, (x & 1) ? 'VIOLET' : 'CYAN', 0, 0.6);
          }
        }
      }

      // Tier 2 Setback Tower (y = -1..2)
      b.box(-2, -1, -2, 2, 2, 1, 'STEEL');
      for (let y = -1; y <= 2; y++) {
        b.set(-2, y, 1, 'ACID', 0, 0.55);
        b.set(2, y, 1, 'ACID', 0, 0.55);
        b.set(0, y, 1, (y & 1) ? 'CYAN' : 'OBSIDIAN', 0, (y & 1) ? 0.65 : 0);
        b.set(0, y, -2, (y & 1) ? 'CYAN' : 'OBSIDIAN', 0, (y & 1) ? 0.55 : 0);
      }

      // Tier 3 Art-Deco Crown (y = 3..4)
      b.box(-1, 3, -1, 1, 4, 0, 'SILVER');
      b.set(-1, 4, 0, 'GOLD', 0, 0.4);
      b.set(1, 4, 0, 'GOLD', 0, 0.4);

      // Broadcast Spire + Beacon (y = 5..7)
      b.set(0, 5, 0, 'SILVER');
      b.set(0, 6, 0, 'SILVER');
      b.set(0, 7, 0, 'EMBER', 4, 0.95);

      // Orbiting cyber telemetry drones (part 4)
      b.set(4, 3, 2, 'CYAN', 4, 0.8);
      b.set(-4, 2, -2, 'ACID', 4, 0.8);

      models.WS = {
        key: 'WS',
        label: '3D VOXEL // WALL ST SPIRE',
        defaultYaw: -0.52,
        defaultPitch: 0.33,
        voxels: b.bake(),
      };
    }

    return models;
  }

  /* --------------------------------------------------------------------------
     CUBE UNIT GEOMETRY FOR SOFTWARE VOXEL RASTERIZER
     -------------------------------------------------------------------------- */
  const CUBE_VERTS = [
    [-0.5, -0.5, -0.5], // 0
    [ 0.5, -0.5, -0.5], // 1
    [ 0.5,  0.5, -0.5], // 2
    [-0.5,  0.5, -0.5], // 3
    [-0.5, -0.5,  0.5], // 4
    [ 0.5, -0.5,  0.5], // 5
    [ 0.5,  0.5,  0.5], // 6
    [-0.5,  0.5,  0.5], // 7
  ];

  // 6 outward faces matching bitmask [0:+X, 1:-X, 2:+Y, 3:-Y, 4:+Z, 5:-Z]
  const CUBE_FACES = [
    { bit: 1,  n: [ 1,  0,  0], idx: [5, 1, 2, 6] }, // +X
    { bit: 2,  n: [-1,  0,  0], idx: [0, 4, 7, 3] }, // -X
    { bit: 4,  n: [ 0,  1,  0], idx: [7, 6, 2, 3] }, // +Y
    { bit: 8,  n: [ 0, -1,  0], idx: [0, 1, 5, 4] }, // -Y
    { bit: 16, n: [ 0,  0,  1], idx: [4, 5, 6, 7] }, // +Z
    { bit: 32, n: [ 0,  0, -1], idx: [1, 0, 3, 2] }, // -Z
  ];

  /* --------------------------------------------------------------------------
     STAGE 1: #voxelStage — HERO 3D VOXEL SHOWCASE (single gold model)
     -------------------------------------------------------------------------- */
  function createVoxelStage(container, models, motionCtrl) {
    container.innerHTML = `
      <canvas class="vx-canvas" data-cursor="3D ORBIT" aria-label="Interactive 3D voxel market model"></canvas>
      <div class="vx-hud-top">
        <span class="vx-badge"><i class="vx-dot" id="vxDot"></i><span id="vxLabel">3D VOXEL // GOLD VAULT</span></span>
        <div class="vx-zoom-grp" role="group" aria-label="3D voxel zoom">
          <button type="button" class="vx-zbtn" data-cursor="ZOOM" data-vx-zoom="-1" title="Zoom out" aria-label="Zoom out">−</button>
          <button type="button" class="vx-zbtn" data-cursor="ZOOM" data-vx-zoom="1" title="Zoom in" aria-label="Zoom in">+</button>
        </div>
      </div>
      <div class="vx-hud-bot">
        <span class="vx-hint">DRAG TO ORBIT · CLICK BURST</span>
      </div>
      <span class="vx-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    `;

    const canvas = container.querySelector('.vx-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const offCanvas = document.createElement('canvas');
    const offCtx = offCanvas.getContext('2d');
    const dotEl = container.querySelector('#vxDot');

    const PIXEL_SCALE = 2; // Crisp 2x2 low-res pixel blocks with Bayer dithering
    let dispW = 0, dispH = 0, bufW = 0, bufH = 0;
    let imgData = null, pixBuf = null, zBuf = null, tagBuf = null;

    // Camera & orbit state
    const st = {
      visible: true,
      dirty: true,
      modelKey: 'AU',
      assetId: 'XAU',
      lastPrices: new Map(),
      yaw: models.AU.defaultYaw,
      pitch: models.AU.defaultPitch,
      velYaw: 0,
      velPitch: 0,
      zoom: 1.0,
      targetZoom: 1.0,
      punchScale: 0,
      dragging: false,
      dragId: -1,
      dragStartX: 0,
      dragStartY: 0,
      lastX: 0,
      lastY: 0,
      dragDist: 0,
      idleTimer: 0,
      morphT: 1,
      morphDur: 0.62,
      activeVoxels: [],
      particles: [],
      ambientDust: [],
      rimFlash: 0,
      rimUp: true,
      dotTimer: 0,
    };

    // Initialize floating 3D pixel dust around stage
    for (let i = 0; i < 10; i++) {
      st.ambientDust.push({
        ang: (i / 10) * TAU,
        rad: 6.2 + (i % 4) * 1.15,
        y: -4.5 + (i % 7) * 1.6,
        spd: 0.32 + (i % 3) * 0.14,
        col: i % 3 === 0 ? COL.ACID : i % 3 === 1 ? COL.CYAN : COL.GOLD,
      });
    }

    function setModel(nextKey, animate = true) {
      const targetModel = models.AU;
      if (st.activeVoxels.length && nextKey === st.modelKey) return;
      const prev = st.activeVoxels;
      st.modelKey = targetModel.key;

      const canAnim = animate && !motionCtrl.isPaused() && prev.length > 0;
      st.morphT = canAnim ? 0 : 1;

      st.activeVoxels = targetModel.voxels.map((tv, i) => {
        const src = prev.length ? prev[i % prev.length] : tv;
        const h1 = Math.sin(i * 12.9898 + 1.7) * 43758.5453;
        const h2 = Math.sin(i * 78.233 + 3.1) * 24634.6345;
        const h3 = Math.sin(i * 39.425 + 5.9) * 19532.1123;
        const rx = (h1 - Math.floor(h1) - 0.5) * 9.5;
        const ry = (h2 - Math.floor(h2) - 0.35) * 8.5;
        const rz = (h3 - Math.floor(h3) - 0.5) * 9.5;
        return {
          tx: tv.x, ty: tv.y, tz: tv.z,
          fx: src.cx ?? src.tx ?? tv.x,
          fy: src.cy ?? src.ty ?? tv.y,
          fz: src.cz ?? src.tz ?? tv.z,
          sx: rx, sy: ry, sz: rz,
          cx: tv.x, cy: tv.y, cz: tv.z,
          mat: tv.mat,
          part: tv.part,
          emissive: tv.emissive,
          mask: tv.mask,
        };
      });

      if (canAnim) {
        if (targetModel.key === 'FX') {
          const uid = String(st.assetId || '').toUpperCase();
          if (uid.includes('INR')) st.yaw = -0.82;        // Show both $ (+Z) and ₹ (+X) clearly!
          else if (uid.startsWith('EUR')) st.yaw = 2.55;  // Show € (-Z)
          else if (uid.includes('JPY')) st.yaw = 1.05;    // Show ¥ (-X) and $ (+Z)
        }
        st.velYaw += 0.045;
        spawnSparks(16, 0.75);
      }
      st.dirty = true;
      motionCtrl.wake();
    }

    // Single calm presentation: always the gold vault model
    const initSelected = window.PIXL?.getSelectedId?.() || 'XAU';
    st.assetId = initSelected;
    setModel('AU', false);

    function spawnSparks(count, power = 1.0, forceColor = 0) {
      const palette = [COL.GOLD, COL.ACID, COL.CYAN, COL.EMBER, COL.BONE];
      for (let i = 0; i < count; i++) {
        const a = Math.random() * TAU;
        const elev = (Math.random() - 0.2) * 1.8;
        const spd = (4.5 + Math.random() * 8.5) * power;
        st.particles.push({
          x: (Math.random() - 0.5) * 2.4,
          y: (Math.random() - 0.2) * 2.4,
          z: (Math.random() - 0.5) * 2.4,
          vx: Math.cos(a) * spd,
          vy: (2.8 + Math.abs(elev) * 4.2) * power,
          vz: Math.sin(a) * spd,
          life: 0,
          maxLife: 0.65 + Math.random() * 0.55,
          size: Math.random() > 0.35 ? 2 : 1,
          col: forceColor || palette[i % palette.length],
        });
      }
      if (st.particles.length > 96) {
        st.particles.splice(0, st.particles.length - 96);
      }
    }

    function triggerCoinBurst() {
      st.punchScale = 0.14;
      st.velYaw += (Math.random() > 0.5 ? 1 : -1) * 0.09;
      spawnSparks(34, 1.15);
      window.PIXL?.playSfx?.('coin');
      st.dirty = true;
      motionCtrl.wake();
    }

    function triggerTickFlash(isUp) {
      st.rimFlash = 1.0;
      st.rimUp = isUp;
      if (dotEl) {
        dotEl.classList.remove('is-up', 'is-down');
        dotEl.classList.add(isUp ? 'is-up' : 'is-down');
        clearTimeout(st.dotTimer);
        st.dotTimer = setTimeout(() => dotEl.classList.remove('is-up', 'is-down'), 420);
      }
      if (!motionCtrl.isPaused()) {
        spawnSparks(3, 0.5, isUp ? COL.ACID : COL.EMBER);
      }
      st.dirty = true;
      motionCtrl.wake();
    }

    function fit() {
      const r = container.getBoundingClientRect();
      const w = Math.max(64, Math.round(r.width));
      const h = Math.max(64, Math.round(r.height));
      if (w === dispW && h === dispH) return;
      dispW = w;
      dispH = h;
      canvas.width = dispW;
      canvas.height = dispH;
      ctx.imageSmoothingEnabled = false;

      bufW = Math.max(48, Math.floor(dispW / PIXEL_SCALE));
      bufH = Math.max(48, Math.floor(dispH / PIXEL_SCALE));
      offCanvas.width = bufW;
      offCanvas.height = bufH;
      imgData = offCtx.createImageData(bufW, bufH);
      pixBuf = new Uint32Array(imgData.data.buffer);
      zBuf = new Float32Array(bufW * bufH);
      tagBuf = new Uint8Array(bufW * bufH);
      st.dirty = true;
    }

    // Pointer Orbit + Click Burst + Zoom
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      st.dragging = true;
      st.dragId = e.pointerId;
      st.dragStartX = st.lastX = e.clientX;
      st.dragStartY = st.lastY = e.clientY;
      st.dragDist = 0;
      st.velYaw = 0;
      st.velPitch = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!st.dragging || e.pointerId !== st.dragId) return;
      const dx = e.clientX - st.lastX;
      const dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.dragDist += Math.hypot(dx, dy);

      const dYaw = dx * 0.011;
      const dPitch = dy * 0.009;
      st.yaw += dYaw;
      st.pitch = clamp(st.pitch + dPitch, -0.55, 0.85);
      st.velYaw = dYaw;
      st.velPitch = dPitch;
      st.idleTimer = 1.6;
      st.dirty = true;
      motionCtrl.wake();
    });

    const endDrag = (e) => {
      if (!st.dragging || e.pointerId !== st.dragId) return;
      st.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      if (st.dragDist < 6) {
        triggerCoinBurst();
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    canvas.addEventListener('wheel', (e) => {
      const prev = st.targetZoom;
      st.targetZoom = clamp(st.targetZoom - Math.sign(e.deltaY) * 0.09, 0.76, 1.36);
      if (Math.abs(st.targetZoom - prev) > 1e-4) {
        e.preventDefault();
        st.dirty = true;
        motionCtrl.wake();
      }
    }, { passive: false });

    // Zoom buttons
    container.querySelectorAll('.vx-zbtn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const dir = Number(btn.dataset.vxZoom) || 1;
        st.targetZoom = clamp(st.targetZoom + dir * 0.12, 0.76, 1.36);
        window.PIXL?.playSfx?.('click');
        st.dirty = true;
        motionCtrl.wake();
      });
    });

    // Preset switching retired — the hero shows a single gold vault model.

    // Rasterize one convex 3D triangle with Bayer ordered dithering + Z-buffer
    function rasterTri(x0, y0, z0, x1, y1, z1, x2, y2, z2, ramp, litVal, rimAmt, rimRamp) {
      let ax = x0, ay = y0, az = z0;
      let bx = x1, by = y1, bz = z1;
      let cx = x2, cy = y2, cz = z2;

      let area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (Math.abs(area) < 0.05) return;
      if (area < 0) {
        let t = bx; bx = cx; cx = t;
        t = by; by = cy; cy = t;
        t = bz; bz = cz; cz = t;
        area = -area;
      }
      const invArea = 1 / area;

      const minX = Math.max(0, Math.floor(Math.min(ax, bx, cx)));
      const maxX = Math.min(bufW - 1, Math.ceil(Math.max(ax, bx, cx)));
      const minY = Math.max(0, Math.floor(Math.min(ay, by, cy)));
      const maxY = Math.min(bufH - 1, Math.ceil(Math.max(ay, by, cy)));
      if (minX > maxX || minY > maxY) return;

      for (let py = minY; py <= maxY; py++) {
        const sy = py + 0.5;
        const bRow = (py & 3) << 2;
        const rowOff = py * bufW;
        for (let px = minX; px <= maxX; px++) {
          const sx = px + 0.5;
          const w0 = (bx - sx) * (cy - sy) - (by - sy) * (cx - sx);
          if (w0 < 0) continue;
          const w1 = (cx - sx) * (ay - sy) - (cy - sy) * (ax - sx);
          if (w1 < 0) continue;
          const w2 = area - w0 - w1;
          if (w2 < 0) continue;

          const z = (w0 * az + w1 * bz + w2 * cz) * invArea;
          const idx = rowOff + px;
          if (z >= zBuf[idx]) continue;
          zBuf[idx] = z;
          tagBuf[idx] = 1;

          const dither = BAYER4[bRow + (px & 3)] * 0.28;
          if (rimAmt > 0.12 && rimAmt + dither > 0.34) {
            const ri = clamp(Math.floor((rimAmt + dither) * 3.8), 0, 3);
            pixBuf[idx] = rimRamp[ri];
          } else {
            const shade = clamp(Math.floor((litVal + dither) * 5.0), 0, 4);
            pixBuf[idx] = ramp[shade];
          }
        }
      }
    }

    // Reusable vertex scratch buffers (zero per-frame GC churn)
    const projX = new Float32Array(8);
    const projY = new Float32Array(8);
    const projD = new Float32Array(8);

    function stepAndRender(now, dt) {
      if (!st.visible || !bufW || !bufH) return;
      const paused = motionCtrl.isPaused();

      if (!paused) {
        if (!st.dragging) {
          st.yaw += st.velYaw;
          st.pitch = clamp(st.pitch + st.velPitch, -0.55, 0.85);
          st.velYaw *= Math.pow(0.05, dt);
          st.velPitch *= Math.pow(0.05, dt);
          if (st.idleTimer > 0) {
            st.idleTimer = Math.max(0, st.idleTimer - dt);
          } else {
            st.yaw += dt * 0.14;
            const defP = models[st.modelKey]?.defaultPitch ?? 0.34;
            st.pitch = lerp(st.pitch, defP, dt * 1.2);
          }
        }

        if (st.morphT < 1) {
          st.morphT = Math.min(1, st.morphT + dt / st.morphDur);
        }
        st.zoom = lerp(st.zoom, st.targetZoom, Math.min(1, dt * 10));
        st.punchScale *= Math.pow(0.008, dt);
        st.rimFlash = Math.max(0, st.rimFlash - dt * 1.85);

        // Step burst particles with floor bounce
        for (let i = st.particles.length - 1; i >= 0; i--) {
          const p = st.particles[i];
          p.life += dt;
          if (p.life >= p.maxLife) {
            st.particles.splice(i, 1);
            continue;
          }
          p.vy -= 18.5 * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.z += p.vz * dt;
          if (p.y < -5.8) {
            p.y = -5.8;
            p.vy = Math.abs(p.vy) * 0.52;
            p.vx *= 0.78;
            p.vz *= 0.78;
          }
        }
      } else {
        st.zoom = st.targetZoom;
        st.morphT = 1;
        if (!st.dirty) return;
      }
      st.dirty = false;

      // 1. Clear low-res pixel & depth buffers
      pixBuf.fill(COL.STAGE_BG);
      zBuf.fill(1e9);
      tagBuf.fill(0);

      // Subtle dithered radial dark vignette on stage background
      const halfW = bufW * 0.5;
      const halfH = bufH * 0.52;
      for (let y = 0; y < bufH; y += 2) {
        const dy = (y - halfH) / halfH;
        const rowOff = y * bufW;
        for (let x = (y >> 1) & 1; x < bufW; x += 4) {
          const dx = (x - halfW) / halfW;
          if (dx * dx + dy * dy > 0.75) {
            pixBuf[rowOff + x] = COL.INK;
          }
        }
      }

      // Camera rotation basis
      const cy = Math.cos(st.yaw), sy = Math.sin(st.yaw);
      const cp = Math.cos(st.pitch), sp = Math.sin(st.pitch);
      const camDist = 26.5;
      const effZoom = st.zoom + st.punchScale;
      const fov = Math.min(bufW * 0.94, bufH * 1.24) * 1.32 * effZoom;

      const rotPoint = (wx, wy, wz) => {
        const x1 = wx * cy + wz * sy;
        const z1 = -wx * sy + wz * cy;
        const y2 = wy * cp - z1 * sp;
        const z2 = wy * sp + z1 * cp;
        return [x1, y2, z2];
      };

      // 2. Render 3D floor telemetry dot-grid & Bayer-dithered ground shadow at y = -6.3
      for (let gz = -7; gz <= 7; gz++) {
        for (let gx = -7; gx <= 7; gx++) {
          const r2 = gx * gx + gz * gz;
          if (r2 > 54) continue;
          const [vx, vy, vz] = rotPoint(gx, -6.35, gz);
          const depth = camDist - vz;
          if (depth <= 2) continue;
          const inv = fov / depth;
          const px = Math.round(halfW + vx * inv);
          const py = Math.round(halfH - vy * inv);
          if (px < 1 || px >= bufW - 1 || py < 1 || py >= bufH - 1) continue;
          const idx = py * bufW + px;
          if (r2 <= 22) {
            pixBuf[idx] = COL.SHADOW_A;
            if (px + 1 < bufW) pixBuf[idx + 1] = COL.SHADOW_B;
          } else {
            pixBuf[idx] = COL.PEDESTAL_DOT;
          }
        }
      }

      // Directional key light + fill + rim light in view space
      // Key light from upper-left-front: (-0.48, 0.74, 0.47)
      const lx = -0.48, ly = 0.74, lz = 0.47;
      // Rim light from upper-right-back: (0.72, 0.42, -0.55)
      const rlx = 0.72, rly = 0.42, rlz = -0.55;
      const rimRamp = st.rimUp ? RIM_UP_RAMP : RIM_DN_RAMP;

      const tSec = paused ? 0 : now * 0.001;
      const beamPitch = Math.sin(tSec * 2.8) * 0.27;
      const bCos = Math.cos(beamPitch), bSin = Math.sin(beamPitch);
      const rodDy = -Math.sin(beamPitch) * 4.8 * 0.25;
      const crankAng = tSec * 2.8;
      const orbAng = tSec * 1.15;
      const oCos = Math.cos(orbAng), oSin = Math.sin(orbAng);

      const morphActive = st.morphT < 0.999;
      const ease = morphActive ? 1 - Math.pow(1 - st.morphT, 3) : 1;
      const scatterArc = morphActive ? Math.sin(st.morphT * Math.PI) : 0;

      // 3. Rasterize all 3D voxels with Z-buffer & Bayer dithering
      const voxels = st.activeVoxels;
      for (let i = 0; i < voxels.length; i++) {
        const v = voxels[i];
        let wx = v.tx, wy = v.ty, wz = v.tz;

        // Sub-part procedural animations
        if (!paused && v.part !== 0) {
          if (v.part === 1) {
            // Pumpjack walking beam pivoting around (0, 3, 0) in X-Y plane
            const dx = wx, dy = wy - 3;
            wx = dx * bCos - dy * bSin;
            wy = 3 + dx * bSin + dy * bCos;
          } else if (v.part === 2) {
            // Reciprocating polish rod
            wy += rodDy;
          } else if (v.part === 3) {
            // Rotating counterweight crank around (3.5, -2, 2)
            const dx = wx - 3.5, dy = wy + 2;
            const cc = Math.cos(crankAng), cs = Math.sin(crankAng);
            wx = 3.5 + dx * cc - dy * cs;
            wy = -2 + dx * cs + dy * cc;
          } else if (v.part === 4) {
            // Orbiting crystal/gold/drone nodes
            const rx = wx * oCos + wz * oSin;
            const rz = -wx * oSin + wz * oCos;
            wx = rx;
            wz = rz;
            wy += Math.sin(tSec * 2.4 + i) * 0.45;
          } else if (v.part === 5) {
            // Levitating hypercube core
            wy += Math.sin(tSec * 3.1) * 0.45;
          } else if (v.part === 6) {
            // Bull tail whip
            wz += Math.sin(tSec * 4.5 + wy * 0.6) * 0.45;
          }
        }

        if (morphActive) {
          wx = lerp(v.fx, wx, ease) + v.sx * scatterArc;
          wy = lerp(v.fy, wy, ease) + v.sy * scatterArc;
          wz = lerp(v.fz, wz, ease) + v.sz * scatterArc;
        }
        v.cx = wx; v.cy = wy; v.cz = wz;

        const mask = morphActive ? 0x3F : v.mask;
        if (mask === 0) continue;

        // Transform the 8 cube corners
        let behind = false;
        for (let c = 0; c < 8; c++) {
          const cv = CUBE_VERTS[c];
          const [vx, vy, vz] = rotPoint(wx + cv[0], wy + cv[1], wz + cv[2]);
          const d = camDist - vz;
          if (d <= 2.0) { behind = true; break; }
          const inv = fov / d;
          projX[c] = halfW + vx * inv;
          projY[c] = halfH - vy * inv;
          projD[c] = d;
        }
        if (behind) continue;

        const [cvx, cvy, cvz] = rotPoint(wx, wy, wz);
        const ramp = MAT_RAMPS[v.mat];

        // Shimmer sweep across gleaming metallic faces
        const glint = (!paused && v.mat === 0)
          ? Math.max(0, Math.sin(tSec * 2.6 - (wx + wz) * 0.55) - 0.72) * 0.85
          : 0;

        for (let f = 0; f < 6; f++) {
          const face = CUBE_FACES[f];
          if ((mask & face.bit) === 0) continue;

          const [nx, ny, nz] = rotPoint(face.n[0], face.n[1], face.n[2]);
          // Exact perspective front-face test against vector to camera (0, 0, camDist)
          const viewDot = nx * (-cvx) + ny * (-cvy) + nz * (camDist - cvz);
          if (viewDot <= 0) continue;

          const ndotl = Math.max(0, nx * lx + ny * ly + nz * lz);
          const topBoost = face.n[1] > 0 ? 0.14 : face.n[1] < 0 ? -0.10 : 0;
          const lit = clamp(0.18 + ndotl * 0.68 + topBoost + v.emissive * 0.48 + glint, 0.04, 0.99);

          const rimDot = Math.max(0, nx * rlx + ny * rly + nz * rlz);
          const rimAmt = st.rimFlash > 0.01 ? rimDot * st.rimFlash : 0;

          const i0 = face.idx[0], i1 = face.idx[1], i2 = face.idx[2], i3 = face.idx[3];
          rasterTri(
            projX[i0], projY[i0], projD[i0],
            projX[i1], projY[i1], projD[i1],
            projX[i2], projY[i2], projD[i2],
            ramp, lit, rimAmt, rimRamp
          );
          rasterTri(
            projX[i0], projY[i0], projD[i0],
            projX[i2], projY[i2], projD[i2],
            projX[i3], projY[i3], projD[i3],
            ramp, lit, rimAmt, rimRamp
          );
        }
      }

      // 4. Crisp 1px Pixel-Art Outer Silhouette Outline Pass (+ rim halo when ticking!)
      const rimOutlineCol = st.rimFlash > 0.35 ? (st.rimUp ? COL.ACID : COL.EMBER) : COL.OUTLINE;
      for (let y = 1; y < bufH - 1; y++) {
        const row = y * bufW;
        for (let x = 1; x < bufW - 1; x++) {
          const idx = row + x;
          if (tagBuf[idx] !== 0) continue;
          if (tagBuf[idx - 1] === 1 || tagBuf[idx + 1] === 1 || tagBuf[idx - bufW] === 1 || tagBuf[idx + bufW] === 1) {
            pixBuf[idx] = (st.rimFlash > 0.35 && tagBuf[idx - 1] === 1) ? rimOutlineCol : COL.OUTLINE;
          }
        }
      }

      // 5. Floating Ambient 3D Pixel Dust + Explosive Coin/Sparkle Burst Particles
      for (let i = 0; i < st.ambientDust.length; i++) {
        const d = st.ambientDust[i];
        const a = d.ang + tSec * d.spd;
        const [vx, vy, vz] = rotPoint(Math.cos(a) * d.rad, d.y + Math.sin(tSec + i) * 0.4, Math.sin(a) * d.rad);
        const depth = camDist - vz;
        if (depth <= 2) continue;
        const inv = fov / depth;
        const px = Math.round(halfW + vx * inv);
        const py = Math.round(halfH - vy * inv);
        if (px >= 0 && px < bufW && py >= 0 && py < bufH) {
          const idx = py * bufW + px;
          if (depth < zBuf[idx]) pixBuf[idx] = d.col;
        }
      }

      for (let i = 0; i < st.particles.length; i++) {
        const p = st.particles[i];
        const [vx, vy, vz] = rotPoint(p.x, p.y, p.z);
        const depth = camDist - vz;
        if (depth <= 2) continue;
        const inv = fov / depth;
        const px = Math.round(halfW + vx * inv);
        const py = Math.round(halfH - vy * inv);
        const sz = p.life < p.maxLife * 0.7 ? p.size : 1;
        for (let oy = 0; oy < sz; oy++) {
          const yy = py + oy;
          if (yy < 0 || yy >= bufH) continue;
          for (let ox = 0; ox < sz; ox++) {
            const xx = px + ox;
            if (xx < 0 || xx >= bufW) continue;
            const idx = yy * bufW + xx;
            if (depth - 0.4 < zBuf[idx]) {
              pixBuf[idx] = p.col;
              zBuf[idx] = depth - 0.4;
            }
          }
        }
      }

      // 6. Blit crisp nearest-neighbor buffer onto display canvas
      offCtx.putImageData(imgData, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offCanvas, 0, 0, dispW, dispH);
    }

    return {
      el: container,
      fit,
      stepAndRender,
      isVisible: () => st.visible,
      setVisible(v) {
        st.visible = v;
        if (v) { st.dirty = true; motionCtrl.wake(); }
      },
      markDirty() { st.dirty = true; },
      onSelect(id) {
        const nextId = id || 'XAU';
        const prevId = st.assetId;
        st.assetId = nextId;
        if (prevId !== nextId && st.activeVoxels.length) {
          st.velYaw += 0.06;
          if (!motionCtrl.isPaused()) spawnSparks(10, 0.65);
          st.dirty = true;
          motionCtrl.wake();
        }
      },
      onSnapshot(quotes) {
        if (Array.isArray(quotes)) {
          quotes.forEach((q) => {
            if (q && q.id && q.price != null) st.lastPrices.set(q.id, q.price);
          });
        }
      },
      onTicks(updates) {
        if (!Array.isArray(updates) || !updates.length) return;
        const sel = window.PIXL?.getSelectedId?.() || st.assetId;
        for (let i = 0; i < updates.length; i++) {
          const u = updates[i];
          if (!u || !u.id) continue;
          const prev = st.lastPrices.get(u.id);
          if (u.price != null) st.lastPrices.set(u.id, u.price);
          if (u.id === sel) {
            const isUp = prev != null && u.price != null
              ? u.price >= prev
              : (u.changePct ?? 0) >= 0;
            triggerTickFlash(isUp);
          }
        }
      },
    };
  }

  /* --------------------------------------------------------------------------
     TINY 3x5 PIXEL FONT & CONTINENT LANDMASS GENERATOR FOR RELAY GLOBE
     -------------------------------------------------------------------------- */
  const TINY_FONT = {
    A: [2, 5, 7, 5, 5], B: [6, 5, 6, 5, 6], C: [3, 4, 4, 4, 3],
    E: [7, 4, 6, 4, 7], F: [7, 4, 6, 4, 4], H: [5, 5, 7, 5, 5],
    I: [7, 2, 2, 2, 7], K: [5, 5, 6, 5, 5], M: [5, 7, 5, 5, 5],
    N: [5, 7, 7, 5, 5], O: [2, 5, 5, 5, 2], R: [6, 5, 6, 5, 5],
    S: [3, 4, 2, 1, 6], T: [7, 2, 2, 2, 2], U: [5, 5, 5, 5, 7],
    X: [5, 5, 2, 5, 5], Y: [5, 5, 2, 2, 2], Z: [7, 1, 2, 4, 7],
  };

  function drawTinyText(pixBuf, bufW, bufH, text, startX, startY, col, bgCol) {
    const w = text.length * 4 + 1;
    for (let by = -1; by <= 5; by++) {
      const py = startY + by;
      if (py < 0 || py >= bufH) continue;
      for (let bx = -1; bx < w; bx++) {
        const px = startX + bx;
        if (px >= 0 && px < bufW) pixBuf[py * bufW + px] = bgCol;
      }
    }
    for (let i = 0; i < text.length; i++) {
      const glyph = TINY_FONT[text[i]];
      if (!glyph) continue;
      const gx = startX + i * 4;
      for (let r = 0; r < 5; r++) {
        const py = startY + r;
        if (py < 0 || py >= bufH) continue;
        const bits = glyph[r];
        for (let c = 0; c < 3; c++) {
          if ((bits >> (2 - c)) & 1) {
            const px = gx + c;
            if (px >= 0 && px < bufW) pixBuf[py * bufW + px] = col;
          }
        }
      }
    }
  }

  function latLonToUnit(latDeg, lonDeg) {
    const phi = latDeg * DEG;
    const lam = lonDeg * DEG;
    const cp = Math.cos(phi);
    return [cp * Math.sin(lam), -Math.sin(phi), cp * Math.cos(lam)];
  }

  // Geographically recognizable low-res world continent masks (lat, lon in degrees)
  function isContinent(lat, lon) {
    // North America & Alaska & Greenland
    if (lat >= 55 && lat <= 70 && lon >= -166 && lon <= -130) return true; // Alaska
    if (lat >= 46 && lat <= 68 && lon >= -132 && lon <= -60) return true;  // Canada
    if (lat >= 28 && lat <= 49 && lon >= -124 && lon <= -72 - (49 - lat) * 0.35) return true; // USA
    if (lat >= 15 && lat <= 30 && lon >= -112 + (30 - lat) * 1.1 && lon <= -86) return true;  // Mexico
    if (lat >= 8 && lat <= 18 && lon >= -90 && lon <= -77) return true;    // Central America
    if (lat >= 61 && lat <= 81 && lon >= -54 && lon <= -20) return true;   // Greenland

    // South America
    if (lat >= -18 && lat <= 11 && lon >= -80 && lon <= -35 - Math.max(0, lat) * 1.6) return true;
    if (lat >= -54 && lat < -18 && lon >= -74 && lon <= -40 - (-18 - lat) * 0.72) return true;

    // UK, Europe & Scandinavia
    if (lat >= 50 && lat <= 59 && lon >= -9 && lon <= 1) return true;      // UK & Ireland
    if (lat >= 37 && lat <= 55 && lon >= -9 && lon <= 32) return true;     // Western & Central Europe
    if (lat >= 56 && lat <= 70 && lon >= 5 && lon <= 31) return true;      // Scandinavia

    // Africa & Madagascar
    if (lat >= 5 && lat <= 36 && lon >= -17 && lon <= 50 - Math.max(0, lat - 14) * 0.7) return true;
    if (lat >= -34 && lat < 5 && lon >= 11 + Math.max(0, -16 - lat) * 0.45 && lon <= 41 - Math.max(0, -15 - lat) * 0.5) return true;
    if (lat >= -25 && lat <= -13 && lon >= 44 && lon <= 50) return true;   // Madagascar

    // Middle East, Russia & Mainland Asia
    if (lat >= 14 && lat <= 38 && lon >= 35 && lon <= 60) return true;     // Arabia & Levant
    if (lat >= 42 && lat <= 72 && lon >= 32 && lon <= 170) return true;    // Russia / Siberia
    if (lat >= 23 && lat <= 45 && lon >= 62 && lon <= 122) return true;    // Central Asia & China

    // Indian Subcontinent Peninsula (tapered accurately to Mumbai & Cape Comorin!)
    if (lat >= 8 && lat <= 28 && lon >= 68 + Math.max(0, 22 - lat) * 0.55 && lon <= 89 - Math.max(0, 22 - lat) * 0.65) return true;

    // SE Asia, Maritime Indonesia & Japanese Archipelago
    if (lat >= 9 && lat <= 23 && lon >= 94 && lon <= 109) return true;     // Indochina
    if (lat >= -8 && lat <= 6 && lon >= 96 && lon <= 140 && ((Math.floor(lon / 9) + Math.floor(lat / 5)) & 1) === 0) return true;
    if (lat >= 31 && lat <= 45 && lon >= 130 + (lat - 31) * 0.65 && lon <= 143 + (lat - 35) * 0.35) return true; // Japan

    // Australia & New Zealand
    if (lat >= -38 && lat <= -12 && lon >= 114 && lon <= 153) return true;
    if (lat >= -46 && lat <= -35 && lon >= 167 && lon <= 177) return true;
    return false;
  }

  function buildWorldLandPoints() {
    const pts = [];
    for (let lat = -78; lat <= 80; lat += 3) {
      const lonStep = Math.max(3, Math.round(3 / Math.max(0.28, Math.cos(lat * DEG))));
      for (let lon = -180; lon < 180; lon += lonStep) {
        if (!isContinent(lat, lon)) continue;
        const coast = !(
          isContinent(lat + 3, lon) &&
          isContinent(lat - 3, lon) &&
          isContinent(lat, lon + lonStep) &&
          isContinent(lat, lon - lonStep)
        );
        const [x, y, z] = latLonToUnit(lat, lon);
        pts.push({ x, y, z, coast });
      }
    }
    return pts;
  }

  /* --------------------------------------------------------------------------
     STAGE 2: #relayGlobeStage — 3D PIXEL GLOBAL EXCHANGE RELAY GLOBE
     -------------------------------------------------------------------------- */
  const EXCHANGES = [
    { id: 'MUM', name: 'MUMBAI // NSE',       lat: 19.08, lon: 72.88,  hex: '#d7ff3e', dy: 4 },
    { id: 'NYC', name: 'NEW YORK // NYSE',    lat: 40.71, lon: -74.01, hex: '#35e0ff', dy: 4 },
    { id: 'ZRH', name: 'ZURICH // SWISSQ',    lat: 46.20, lon: 6.50,   hex: '#ffd447', dy: 5 },
    { id: 'FRA', name: 'FRANKFURT // ECB',    lat: 52.20, lon: 12.20,  hex: '#7b5cff', dy: -8 },
    { id: 'TYO', name: 'TOKYO // FX',         lat: 35.68, lon: 139.69, hex: '#ff5c2b', dy: 4 },
  ].map((ex) => {
    const [ux, uy, uz] = latLonToUnit(ex.lat, ex.lon);
    return { ...ex, ux, uy, uz, col: hexToPacked(ex.hex), pulse: 0 };
  });

  function createRelayGlobeStage(container, motionCtrl) {
    container.innerHTML = `
      <canvas class="rg-canvas" data-cursor="3D GLOBE" aria-label="Interactive 3D pixelated global exchange relay globe"></canvas>
      <div class="rg-hud-top">
        <span class="rg-badge"><i class="rg-dot"></i><span>3D RELAY // 5 EXCHANGES</span></span>
        <span class="rg-pkt-pill">PKTS <b id="rgPktVal">0</b></span>
      </div>
      <div class="rg-hud-bot">
        <span class="rg-hint">DRAG SPIN · CLICK PING</span>
        <div class="rg-beacons" role="group" aria-label="Focus global exchange">
          ${EXCHANGES.map((ex, i) => `<button type="button" class="rg-bbtn" data-cursor="RELAY" style="--bcol:${ex.hex}" data-rg-idx="${i}" title="${ex.name}">${ex.id}</button>`).join('')}
        </div>
      </div>
      <span class="vx-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
    `;

    const canvas = container.querySelector('.rg-canvas');
    const ctx = canvas.getContext('2d', { alpha: false });
    const offCanvas = document.createElement('canvas');
    const offCtx = offCanvas.getContext('2d');
    const pktEl = container.querySelector('#rgPktVal');
    const beaconBtns = Array.from(container.querySelectorAll('.rg-bbtn'));

    const OCEAN_RAMP = ['#060711', '#090d1c', '#0e152b', '#152040', '#1d2d57'].map((h) => hexToPacked(h));
    const LAND_RAMP  = ['#12262b', '#1b3c40', '#275959', '#397d75', '#54ab98'].map((h) => hexToPacked(h));
    const COAST_COL  = hexToPacked('#2fa4b8');
    const GRID_COL   = hexToPacked('#1a2442');
    const EQ_COL     = hexToPacked('#283b69');
    const HALO_COL   = hexToPacked('#132238');
    const LABEL_BG   = hexToPacked('#05050a');

    const landPts = buildWorldLandPoints();
    // Prebuild lat/lon dot-grid points on unit sphere
    const gridPts = [];
    for (let lat = -60; lat <= 60; lat += 20) {
      for (let lon = -180; lon < 180; lon += 8) {
        const [x, y, z] = latLonToUnit(lat, lon);
        gridPts.push({ x, y, z, eq: lat === 0 });
      }
    }
    for (let lon = -180; lon < 180; lon += 30) {
      for (let lat = -72; lat <= 72; lat += 6) {
        const [x, y, z] = latLonToUnit(lat, lon);
        gridPts.push({ x, y, z, eq: false });
      }
    }

    const PIXEL_SCALE = 2;
    let dispW = 0, dispH = 0, bufW = 0, bufH = 0;
    let imgData = null, pixBuf = null;

    const st = {
      visible: false,
      dirty: true,
      yaw: -0.68, // Center Europe <-> India initially!
      pitch: 0.22,
      targetYaw: null,
      targetPitch: null,
      velYaw: 0,
      velPitch: 0,
      dragging: false,
      dragId: -1,
      lastX: 0,
      lastY: 0,
      dragDist: 0,
      idleTimer: 0,
      packets: 128,
      arcs: [],
      ambientAcc: 0,
    };
    if (pktEl) pktEl.textContent = String(st.packets);

    function spawnArc(fromIdx, toIdx, customCol = 0) {
      if (fromIdx === toIdx) toIdx = (fromIdx + 1) % EXCHANGES.length;
      const a = EXCHANGES[fromIdx];
      const b = EXCHANGES[toIdx];
      a.pulse = 1.0;

      // Midpoint elevated above unit sphere proportional to chord length
      const mx = (a.ux + b.ux) * 0.5;
      const my = (a.uy + b.uy) * 0.5;
      const mz = (a.uz + b.uz) * 0.5;
      const mLen = Math.hypot(mx, my, mz) || 0.001;
      const chord = Math.hypot(a.ux - b.ux, a.uy - b.uy, a.uz - b.uz);
      const lift = 1.24 + chord * 0.24;

      st.arcs.push({
        fromIdx,
        toIdx,
        x0: a.ux, y0: a.uy, z0: a.uz,
        xm: (mx / mLen) * lift,
        ym: (my / mLen) * lift,
        zm: (mz / mLen) * lift,
        x1: b.ux, y1: b.uy, z1: b.uz,
        t: 0,
        spd: 0.78 + Math.random() * 0.42,
        col: customCol || a.col,
      });
      if (st.arcs.length > 26) st.arcs.shift();

      st.packets++;
      if (pktEl) pktEl.textContent = st.packets.toLocaleString('en-US');

      const btn = beaconBtns[fromIdx];
      if (btn) {
        btn.classList.add('is-ping');
        clearTimeout(btn._pt);
        btn._pt = setTimeout(() => btn.classList.remove('is-ping'), 380);
      }
      st.dirty = true;
      motionCtrl.wake();
    }

    // Seed initial live arcs so first frame looks rich immediately
    spawnArc(0, 1); // Mumbai -> New York
    spawnArc(2, 0); // Zurich -> Mumbai
    spawnArc(4, 1); // Tokyo -> New York

    function fit() {
      const r = container.getBoundingClientRect();
      const w = Math.max(64, Math.round(r.width));
      const h = Math.max(64, Math.round(r.height));
      if (w === dispW && h === dispH) return;
      dispW = w;
      dispH = h;
      canvas.width = dispW;
      canvas.height = dispH;
      ctx.imageSmoothingEnabled = false;

      bufW = Math.max(48, Math.floor(dispW / PIXEL_SCALE));
      bufH = Math.max(48, Math.floor(dispH / PIXEL_SCALE));
      offCanvas.width = bufW;
      offCanvas.height = bufH;
      imgData = offCtx.createImageData(bufW, bufH);
      pixBuf = new Uint32Array(imgData.data.buffer);
      st.dirty = true;
    }

    // Pointer drag-to-spin + click-to-ping all 5 exchanges
    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      st.dragging = true;
      st.dragId = e.pointerId;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.dragDist = 0;
      st.targetYaw = null;
      st.targetPitch = null;
      st.velYaw = 0;
      st.velPitch = 0;
      try { canvas.setPointerCapture(e.pointerId); } catch {}
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!st.dragging || e.pointerId !== st.dragId) return;
      const dx = e.clientX - st.lastX;
      const dy = e.clientY - st.lastY;
      st.lastX = e.clientX;
      st.lastY = e.clientY;
      st.dragDist += Math.hypot(dx, dy);

      const dYaw = dx * 0.011;
      const dPitch = dy * 0.009;
      st.yaw += dYaw;
      st.pitch = clamp(st.pitch + dPitch, -0.75, 0.75);
      st.velYaw = dYaw;
      st.velPitch = dPitch;
      st.idleTimer = 2.0;
      st.dirty = true;
      motionCtrl.wake();
    });

    const endDrag = (e) => {
      if (!st.dragging || e.pointerId !== st.dragId) return;
      st.dragging = false;
      try { canvas.releasePointerCapture(e.pointerId); } catch {}
      if (st.dragDist < 6) {
        window.PIXL?.playSfx?.('click');
        for (let i = 0; i < EXCHANGES.length; i++) {
          spawnArc(i, (i + 2) % EXCHANGES.length);
        }
      }
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);

    // Exchange focus buttons
    beaconBtns.forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => e.stopPropagation());
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const idx = Number(btn.dataset.rgIdx) || 0;
        const ex = EXCHANGES[idx];
        // Rotate globe so ex.lon faces +Z camera: lam + yaw = 0 -> yaw = -lam
        st.targetYaw = -ex.lon * DEG;
        st.targetPitch = clamp(ex.lat * DEG * 0.55, -0.65, 0.65);
        st.idleTimer = 3.2;
        window.PIXL?.playSfx?.('click');
        spawnArc(idx, (idx + 1) % EXCHANGES.length);
        spawnArc(idx, (idx + 3) % EXCHANGES.length);
      });
    });

    function stepAndRender(now, dt) {
      if (!st.visible || !bufW || !bufH) return;
      const paused = motionCtrl.isPaused();

      if (!paused) {
        if (st.targetYaw !== null) {
          let diff = ((st.targetYaw - st.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI;
          st.yaw += diff * Math.min(1, dt * 6.5);
          st.pitch = lerp(st.pitch, st.targetPitch ?? 0.22, Math.min(1, dt * 6.5));
          if (Math.abs(diff) < 0.01) st.targetYaw = null;
        } else if (!st.dragging) {
          st.yaw += st.velYaw;
          st.pitch = clamp(st.pitch + st.velPitch, -0.75, 0.75);
          st.velYaw *= Math.pow(0.04, dt);
          st.velPitch *= Math.pow(0.04, dt);
          if (st.idleTimer > 0) {
            st.idleTimer = Math.max(0, st.idleTimer - dt);
          } else {
            st.yaw -= dt * 0.24;
            st.pitch = lerp(st.pitch, 0.22, dt * 0.9);
          }
        }

        // Ambient cross-exchange heartbeat packets
        st.ambientAcc += dt;
        if (st.ambientAcc >= 0.85) {
          st.ambientAcc = 0;
          const a = Math.floor(Math.random() * EXCHANGES.length);
          const b = (a + 1 + Math.floor(Math.random() * (EXCHANGES.length - 1))) % EXCHANGES.length;
          spawnArc(a, b);
        }

        for (let i = 0; i < EXCHANGES.length; i++) {
          EXCHANGES[i].pulse = Math.max(0, EXCHANGES[i].pulse - dt * 1.6);
        }

        for (let i = st.arcs.length - 1; i >= 0; i--) {
          const arc = st.arcs[i];
          arc.t += dt * arc.spd;
          if (arc.t >= 1) {
            EXCHANGES[arc.toIdx].pulse = Math.max(EXCHANGES[arc.toIdx].pulse, 0.85);
            st.arcs.splice(i, 1);
          }
        }
      } else if (!st.dirty) {
        return;
      }
      st.dirty = false;

      // 1. Clear background + subtle starfield telemetry pixels
      pixBuf.fill(COL.GLOBE_BG);
      for (let i = 0; i < 36; i++) {
        const sx = ((i * 73 + 19) % (bufW - 4)) + 2;
        const sy = ((i * 41 + 11) % (bufH - 4)) + 2;
        pixBuf[sy * bufW + sx] = (i & 3) === 0 ? COL.CYAN_DIM : COL.PEDESTAL_DOT;
      }

      const cx = Math.floor(bufW * 0.5);
      const cy = Math.floor(bufH * 0.51);
      const R = Math.max(22, Math.floor(Math.min(bufW * 0.30, bufH * 0.39)));
      const R2 = R * R;
      const haloR2 = (R + 2) * (R + 2);
      const invR = 1 / R;

      // 2. Analytic Bayer-dithered dark obsidian sphere + atmospheric rim halo
      const yMin = Math.max(0, cy - R - 2);
      const yMax = Math.min(bufH - 1, cy + R + 2);
      const xMin = Math.max(0, cx - R - 2);
      const xMax = Math.min(bufW - 1, cx + R + 2);

      for (let py = yMin; py <= yMax; py++) {
        const dy = py - cy;
        const dy2 = dy * dy;
        const bRow = (py & 3) << 2;
        const rowOff = py * bufW;
        for (let px = xMin; px <= xMax; px++) {
          const dx = px - cx;
          const d2 = dx * dx + dy2;
          if (d2 > haloR2) continue;
          const dither = BAYER4[bRow + (px & 3)];
          if (d2 > R2) {
            if (dither > -0.15) pixBuf[rowOff + px] = HALO_COL;
            continue;
          }
          const nx = dx * invR;
          const ny = dy * invR;
          const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
          // Directional solar key light + limb rim
          const lit = Math.max(0, nx * -0.45 + ny * -0.5 + nz * 0.74) * 0.72 + (1 - nz) * 0.25;
          const idx = clamp(Math.floor((lit + dither * 0.28) * 5), 0, 4);
          pixBuf[rowOff + px] = OCEAN_RAMP[idx];
        }
      }

      // Globe rotation matrix
      const cY = Math.cos(st.yaw), sY = Math.sin(st.yaw);
      const cP = Math.cos(st.pitch), sP = Math.sin(st.pitch);
      const rotG = (ux, uy, uz) => {
        const x1 = ux * cY + uz * sY;
        const z1 = -ux * sY + uz * cY;
        const y2 = uy * cP - z1 * sP;
        const z2 = uy * sP + z1 * cP;
        return [x1, y2, z2];
      };

      // 3. Lat/lon spherical dot-grid (front hemisphere)
      for (let i = 0; i < gridPts.length; i++) {
        const g = gridPts[i];
        const [rx, ry, rz] = rotG(g.x, g.y, g.z);
        if (rz <= 0.04) continue;
        const px = Math.round(cx + rx * R);
        const py = Math.round(cy + ry * R);
        if (px >= 0 && px < bufW && py >= 0 && py < bufH) {
          pixBuf[py * bufW + px] = g.eq ? EQ_COL : GRID_COL;
        }
      }

      // 4. Elevated Voxel Continent Landmasses (shaded with Bayer ordered dithering!)
      const landR = R * 1.015;
      for (let i = 0; i < landPts.length; i++) {
        const lp = landPts[i];
        const [rx, ry, rz] = rotG(lp.x, lp.y, lp.z);
        if (rz <= 0.02) continue;
        const px = Math.round(cx + rx * landR);
        const py = Math.round(cy + ry * landR);
        if (px < 1 || px >= bufW - 1 || py < 1 || py >= bufH - 1) continue;

        const dither = BAYER4[((py & 3) << 2) + (px & 3)] * 0.3;
        const lit = clamp(0.22 + Math.max(0, rx * -0.42 + ry * -0.45 + rz * 0.78) * 0.78, 0, 0.99);
        const col = lp.coast ? COAST_COL : LAND_RAMP[clamp(Math.floor((lit + dither) * 5), 0, 4)];

        const idx = py * bufW + px;
        pixBuf[idx] = col;
        if (rz > 0.35) {
          pixBuf[idx + 1] = col;
          pixBuf[idx + bufW] = col;
        }
      }

      // 5. Glowing 3D Elevated Bezier Pixel Relay Arcs (depth-tested against sphere!)
      for (let i = 0; i < st.arcs.length; i++) {
        const arc = st.arcs[i];
        const steps = 28;
        const headStep = Math.floor(( paused ? 0.65 : arc.t ) * steps);
        for (let s = 0; s <= steps; s++) {
          const u = s / steps;
          const om = 1 - u;
          const wx = om * om * arc.x0 + 2 * om * u * arc.xm + u * u * arc.x1;
          const wy = om * om * arc.y0 + 2 * om * u * arc.ym + u * u * arc.y1;
          const wz = om * om * arc.z0 + 2 * om * u * arc.zm + u * u * arc.z1;
          const [rx, ry, rz] = rotG(wx, wy, wz);

          // Occlude arc behind dark globe horizon when behind Z=0 & within sphere silhouette
          if (rz < 0 && (rx * rx + ry * ry) < 0.98) continue;

          const px = Math.round(cx + rx * R);
          const py = Math.round(cy + ry * R);
          if (px < 1 || px >= bufW - 1 || py < 1 || py >= bufH - 1) continue;

          const distFromHead = headStep - s;
          if (distFromHead === 0 || distFromHead === 1) {
            // Bright 2x2 glowing packet head
            pixBuf[py * bufW + px] = COL.BONE;
            pixBuf[py * bufW + px + 1] = arc.col;
            pixBuf[(py + 1) * bufW + px] = arc.col;
            pixBuf[(py + 1) * bufW + px + 1] = arc.col;
          } else if (distFromHead > 1 && distFromHead <= 9) {
            pixBuf[py * bufW + px] = arc.col;
          } else if ((s & 1) === 0 && s < headStep) {
            pixBuf[py * bufW + px] = GRID_COL;
          }
        }
      }

      // 6. 5 Glowing Exchange Beacons + Expanding Shockwave Rings + Crisp 3x5 Pixel Tags
      const tPulse = paused ? 0.5 : (now * 0.004) % 1;
      for (let i = 0; i < EXCHANGES.length; i++) {
        const ex = EXCHANGES[i];
        const [rx, ry, rz] = rotG(ex.ux, ex.uy, ex.uz);
        const px = Math.round(cx + rx * (R * 1.03));
        const py = Math.round(cy + ry * (R * 1.03));
        if (px < 2 || px >= bufW - 2 || py < 2 || py >= bufH - 2) continue;

        if (rz <= -0.05) {
          // Subtle horizon indicator when exchange is on far side of Earth
          if (rx * rx + ry * ry > 0.82) pixBuf[py * bufW + px] = ex.col;
          continue;
        }

        // Beacon core 3x3 pixel cross + white center
        pixBuf[py * bufW + px] = COL.BONE;
        pixBuf[py * bufW + px - 1] = ex.col;
        pixBuf[py * bufW + px + 1] = ex.col;
        pixBuf[(py - 1) * bufW + px] = ex.col;
        pixBuf[(py + 1) * bufW + px] = ex.col;

        // Expanding pixel ping ring when active
        const ringR = ex.pulse > 0.05
          ? Math.round((1 - ex.pulse) * 7) + 2
          : ((i === 0 || i === 1) ? Math.round(tPulse * 5) + 2 : 0);
        if (ringR >= 2 && ringR <= 8) {
          const pts = [
            [ringR, 0], [-ringR, 0], [0, ringR], [0, -ringR],
            [ringR - 1, ringR - 1], [-ringR + 1, ringR - 1],
            [ringR - 1, -ringR + 1], [-ringR + 1, -ringR + 1],
          ];
          for (let k = 0; k < pts.length; k++) {
            const rpx = px + pts[k][0], rpy = py + pts[k][1];
            if (rpx >= 0 && rpx < bufW && rpy >= 0 && rpy < bufH) {
              pixBuf[rpy * bufW + rpx] = ex.col;
            }
          }
        }

        // Crisp 3x5 bitmap callout tag when well in view
        if (rz > 0.18) {
          const lx = clamp(px + (rx >= 0 ? 4 : -15), 2, bufW - 15);
          const ly = clamp(py + ex.dy, 14, bufH - 18);
          drawTinyText(pixBuf, bufW, bufH, ex.id, lx, ly, ex.col, LABEL_BG);
        }
      }

      // 7. Blit crisp nearest-neighbor buffer onto display canvas
      offCtx.putImageData(imgData, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(offCanvas, 0, 0, dispW, dispH);
    }

    function sourceToExchangeIdx(u) {
      const src = String(u.source || '').toUpperCase();
      const id = String(u.id || '').toUpperCase();
      if (src.includes('NSE') || INDIA_IDS.has(id) || id.includes('INR')) return 0; // Mumbai
      if (src.includes('SWISS') || id === 'XAU' || id === 'XAG' || id === 'USDCHF') return 2; // Zurich
      if (src.includes('ECB') || id.startsWith('EUR')) return 3; // Frankfurt
      if (id === 'USDJPY') return 4; // Tokyo
      return 1; // New York (NYSE / NASDAQ / COMEX / NYMEX)
    }

    return {
      el: container,
      fit,
      stepAndRender,
      isVisible: () => st.visible,
      setVisible(v) {
        st.visible = v;
        if (v) { st.dirty = true; motionCtrl.wake(); }
      },
      markDirty() { st.dirty = true; },
      onTicks(updates) {
        if (!Array.isArray(updates) || !updates.length) return;
        const maxArcs = Math.min(3, updates.length);
        for (let i = 0; i < maxArcs; i++) {
          const u = updates[i];
          if (!u) continue;
          const from = sourceToExchangeIdx(u);
          const to = from === 0 ? 1 : from === 1 ? 0 : (from + 1 + (i % 2)) % EXCHANGES.length;
          const col = u.changePct != null ? (u.changePct >= 0 ? COL.ACID : COL.EMBER) : 0;
          spawnArc(from, to, col);
        }
        if (updates.length > maxArcs) {
          st.packets += (updates.length - maxArcs);
          if (pktEl) pktEl.textContent = st.packets.toLocaleString('en-US');
        }
      },
    };
  }

  /* --------------------------------------------------------------------------
     MASTER LOOP, INTERSECTION OBSERVERS & PIXL EVENT WIRING
     -------------------------------------------------------------------------- */
  function mountAll() {
    injectStyles();

    const reducedMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    let motionPaused = document.documentElement.classList.contains('motion-paused');
    let rafId = 0;
    let lastNow = performance.now();

    let voxelStage = null;
    let globeStage = null;
    const models = buildModels();

    const motionCtrl = {
      isPaused: () => reducedMQ.matches || motionPaused || document.hidden,
      wake() {
        if (rafId) return;
        lastNow = performance.now();
        rafId = requestAnimationFrame(loop);
      },
    };

    function bindStages() {
      const vEl = document.getElementById('voxelStage');
      if (vEl && !vEl.__pixlMounted) {
        vEl.__pixlMounted = true;
        voxelStage = createVoxelStage(vEl, models, motionCtrl);
        voxelStage.fit();
        observeStage(voxelStage);
      }

      // Relay globe retired: #relayGlobeStage is hidden and never mounted.
    }

    function observeStage(stageObj) {
      if ('IntersectionObserver' in window) {
        const io = new IntersectionObserver((entries) => {
          entries.forEach((ent) => stageObj.setVisible(ent.isIntersecting));
        }, { threshold: 0.01 });
        io.observe(stageObj.el);
      } else {
        stageObj.setVisible(true);
      }
      if ('ResizeObserver' in window) {
        const ro = new ResizeObserver(() => {
          stageObj.fit();
          stageObj.markDirty();
          motionCtrl.wake();
        });
        ro.observe(stageObj.el);
      }
    }

    function loop(now) {
      rafId = 0;
      const vVis = voxelStage ? voxelStage.isVisible() : false;
      const gVis = globeStage ? globeStage.isVisible() : false;

      // Zero off-screen CPU & respect document.hidden / motionPaused / reduced-motion
      if (motionCtrl.isPaused() || (!vVis && !gVis)) return;

      rafId = requestAnimationFrame(loop);
      // The voxel rasterizer is expensive: cap at ~30fps instead of display refresh.
      if (now - lastNow < 32) return;

      const dt = clamp((now - lastNow) / 1000, 0.001, 0.065);
      lastNow = now;

      if (voxelStage && vVis) voxelStage.stepAndRender(now, dt);
      if (globeStage && gVis) globeStage.stepAndRender(now, dt);
    }

    bindStages();

    // Observe DOM briefly if sibling shell mounts the stage asynchronously
    if (!voxelStage) {
      const mo = new MutationObserver(() => {
        bindStages();
        if (voxelStage) mo.disconnect();
      });
      mo.observe(document.body || document.documentElement, { childList: true, subtree: true });
      setTimeout(() => mo.disconnect(), 10000);
    }

    // Event Hooks: pixl:select, pixl:snapshot, pixl:ticks, pixl:motion
    window.addEventListener('pixl:select', (e) => {
      const d = e.detail || {};
      voxelStage?.onSelect(d.id, d.quote);
    });

    window.addEventListener('pixl:snapshot', (e) => {
      const d = e.detail || {};
      voxelStage?.onSnapshot(d.quotes);
    });

    window.addEventListener('pixl:ticks', (e) => {
      const d = e.detail || {};
      voxelStage?.onTicks(d.updates);
      globeStage?.onTicks(d.updates);
    });

    window.addEventListener('pixl:motion', (e) => {
      motionPaused = Boolean(e.detail?.paused) || document.documentElement.classList.contains('motion-paused');
      voxelStage?.markDirty();
      globeStage?.markDirty();
      motionCtrl.wake();
    });

    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        voxelStage?.markDirty();
        globeStage?.markDirty();
        motionCtrl.wake();
      }
    });

    reducedMQ.addEventListener?.('change', () => {
      voxelStage?.markDirty();
      globeStage?.markDirty();
      motionCtrl.wake();
    });

    window.addEventListener('resize', () => {
      voxelStage?.fit();
      globeStage?.fit();
      motionCtrl.wake();
    }, { passive: true });

    motionCtrl.wake();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAll, { once: true });
  } else {
    mountAll();
  }
})();
