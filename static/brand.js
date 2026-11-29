/* ============================================================================
   PIXL MARKET — Signature ASCII Symbol Logo & Live Brand Telemetry System
   Mounts into: #asciiBootLogo, #asciiBrandNav, #asciiBrandHero
   ============================================================================ */
(() => {
  'use strict';

  const reducedQuery = window.matchMedia('(prefers-reduced-motion: reduce)');

  function isMotionBlocked() {
    return (
      reducedQuery.matches ||
      document.hidden ||
      document.documentElement.classList.contains('motion-paused')
    );
  }

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  /* --------------------------------------------------------------------------
     EXACT-WIDTH MONOSPACE LINE BUILDERS
     -------------------------------------------------------------------------- */
  function fitWidth(text, width, fill = ' ') {
    const chars = Array.from(text);
    if (chars.length >= width) return chars.slice(0, width).join('');
    return chars.join('') + fill.repeat(width - chars.length);
  }

  function framedBar(leftCap, content, rightCap, fillChar, totalWidth) {
    const innerW = Math.max(0, totalWidth - Array.from(leftCap).length - Array.from(rightCap).length);
    const cLen = Array.from(content).length;
    if (cLen >= innerW) {
      return leftCap + Array.from(content).slice(0, innerW).join('') + rightCap;
    }
    const padTotal = innerW - cLen;
    const padL = Math.min(3, padTotal);
    const padR = padTotal - padL;
    return leftCap + fillChar.repeat(padL) + content + fillChar.repeat(padR) + rightCap;
  }

  /* --------------------------------------------------------------------------
     SIGNATURE ASCII EMBLEMS (17 COLS x 9 ROWS) & SCULPTED WORDMARKS (71 COLS x 9 ROWS)
     -------------------------------------------------------------------------- */

  // Mode 1: CREST — Geometric Bull-Horns + Voxel Diamond Core + Bear-Fang Base (17x9)
  const CREST_EMBLEM = [
    '  ▲▄         ▄▲  ',
    '  ██▀▄ ╔═╗ ▄▀██  ',
    '  ▀███▓║◈║▓███▀  ',
    ' ╔═╬███▓▓▓███╬═╗ ',
    ' ║▲║▓▓█◈█◈█▓▓║▼║ ',
    ' ╚═╬███▒▒▒███╬═╝ ',
    '  ▄███▒║◈║▒███▄  ',
    '  ██▄▀ ╚═╝ ▀▄██  ',
    '  ▼▀         ▀▼  ',
  ].map((l) => fitWidth(l, 17));

  // Mode 2: SIGIL — Cybernetic Octagonal All-Seeing Exchange Relay Prism (17x9)
  const SIGIL_EMBLEM = [
    '   ╔═══╦◈╦═══╗   ',
    '  ╔╝░▒▓║▲║▓▒░╚╗  ',
    ' ╔╝▒▓██╬═╬██▓▒╚╗ ',
    ' ║▓█╔══╩◈╩══╗█▓║ ',
    ' ╠◈╣║ ▲◈█◈▼ ║╠◈╣ ',
    ' ║▒█╚══╦◈╦══╝█▒║ ',
    ' ╚╗░▒██╬═╬██▒░╔╝ ',
    '  ╚╗░▒▓║▼║▓▒░╔╝  ',
    '   ╚═══╩◈╩═══╝   ',
  ].map((l) => fitWidth(l, 17));

  // Sculpted Block-Glyph Wordmark: PIXL (cols 0..21) + // (cols 22..32) + MARKET (cols 33..70) = 71 cols
  const WORDMARK_GLYPHS = [
    '████▄ ████ ██ ██ ██       ██ ██    ██▄ ▄██ ▄███▄ ████▄ ██ ██ █████ ██████',
    '██ ██  ██  ▀█▄█▀ ██      ██ ██     ███████ ██ ██ ██ ██ ██▄█▀ ██      ██  ',
    '████▀  ██    █   ██      ██ ██     ██ █ ██ █████ ████▀ ████  ████    ██  ',
    '██     ██  ▄█▀█▄ ██     ██ ██      ██   ██ ██ ██ ██▀█▄ ██▀█▄ ██      ██  ',
    '██    ████ ██ ██ █████ ██ ██       ██   ██ ██ ██ ██ ██ ██ ██ █████   ██  ',
  ].map((l) => fitWidth(l, 71));

  const WORDMARK_PLINTH = fitWidth(
    '░░    ░░░░ ░░ ░░ ░░░░░ ░░ ░░       ░░   ░░ ░░ ░░ ░░ ░░ ░░ ░░ ░░░░░   ░░  ',
    71
  );

  const CREST_WORDMARK = [
    framedBar('╔', '◈ [ OBSERVATORY // 01 ] ═══════════════ [ ZERO-KEY DIRECT RELAY ] ', '╗', '═', 71),
    ...WORDMARK_GLYPHS,
    WORDMARK_PLINTH,
    framedBar('╠', '▲ PIXL MARKET // LIVE GLOBAL OBSERVATORY ◈ GOLD · FX · NSE · US ▼ ', '╣', '═', 71),
    framedBar('╚', ' [ 32 LIVE INSTRUMENTS · 5 DIRECT FEEDS · SUB-SECOND SSE STREAM ] ', '╝', '═', 71),
  ];

  // Mode 2: SIGIL Wordmark — Cyber-Scan Shaded Glyphs + Global Exchange Topology
  const SIGIL_GLYPHS = WORDMARK_GLYPHS.map((line, idx) => {
    if (idx === 1) return line.replace(/██/g, '▓▓');
    if (idx === 3) return line.replace(/██/g, '▒▒');
    return line;
  });

  const SIGIL_WORDMARK = [
    framedBar('╔', '◈ [ TOPOLOGY // MUMBAI ◈ ZURICH ◈ FRANKFURT ◈ NEW YORK ◈ TOKYO ] ', '╗', '═', 71),
    ...SIGIL_GLYPHS,
    framedBar('╟', '░▒▓█ QUANTIZED BITMAP ENGINE · 4x4 BAYER DITHER · ZERO LOCK-IN █▓▒░', '╢', '─', 71),
    framedBar('╠', '◈ PIXL // MARKET CYBERNETIC SIGIL ═══ DIRECT PROTOBUF + BBO MESH  ', '╣', '═', 71),
    framedBar('╚', ' [ SWISSQUOTE BBO · YAHOO WS · NSE INDIA · ECB REF · LOCAL PARITY ]', '╝', '═', 71),
  ];

  // Compact Boot Mark — brand + connection line only (boot copy lives in app.js)
  const BOOT_ASCII = [
    ' ◈ PIXL // MARKET ◈ ',
    ' CONNECTING TO DIRECT FEEDS ',
  ];

  /* --------------------------------------------------------------------------
     RUN-LENGTH MULTI-TONE COLORIZER
     -------------------------------------------------------------------------- */
  function renderAsciiLines(lines, toneResolver, waveState = null) {
    const numRows = lines.length;
    const outRows = new Array(numRows);

    for (let r = 0; r < numRows; r++) {
      const chars = Array.from(lines[r]);
      const len = chars.length;
      let rowHtml = '';
      let curCls = null;
      let buf = '';

      for (let c = 0; c < len; c++) {
        let ch = chars[c];
        let cls = ch === ' ' ? '' : toneResolver(ch, r, c, len);

        if (waveState && ch !== ' ') {
          const normX = c / Math.max(1, len);
          const diag = normX + (r - waveState.focusRow) * 0.045;
          const dist = Math.abs(diag - waveState.front);
          if (dist < 0.055) {
            cls = 'c-wave';
            if (ch === '░') ch = '▓';
            else if (ch === '▒') ch = '█';
          } else if (dist < 0.115) {
            cls = 'c-wave-sub';
            if (ch === '░') ch = '▒';
          }
        }

        if (cls !== curCls) {
          if (buf) {
            rowHtml += curCls ? `<span class="${curCls}">${escHtml(buf)}</span>` : escHtml(buf);
          }
          curCls = cls;
          buf = ch;
        } else {
          buf += ch;
        }
      }
      if (buf) {
        rowHtml += curCls ? `<span class="${curCls}">${escHtml(buf)}</span>` : escHtml(buf);
      }
      outRows[r] = rowHtml;
    }

    return outRows.join('\n');
  }

  function crestEmblemTone(ch, r, c) {
    if (ch === '◈') return 'c-gold';
    if (ch === '▲') return 'c-acid';
    if (ch === '▼') return 'c-ember';
    if ('╔═╗║╚╝╬╠╣╦╩'.includes(ch)) return 'c-frame';
    if (r === 4 && c >= 6 && c <= 10) return 'c-cyan';
    if (r <= 2) return 'c-acid';
    if (r === 3) return ch === '▓' ? 'c-cyan' : 'c-acid';
    if (r === 4) return 'c-cyan';
    if (r === 5) return ch === '▒' ? 'c-violet' : 'c-ember';
    return 'c-ember';
  }

  function sigilEmblemTone(ch, r) {
    if (ch === '◈') return 'c-gold';
    if (ch === '▲') return 'c-acid';
    if (ch === '▼') return 'c-ember';
    if ('╔═╗║╚╝╬╠╣╦╩'.includes(ch)) return 'c-cyan';
    if (ch === '█') return r <= 4 ? 'c-acid' : 'c-violet';
    if (ch === '▓') return 'c-cyan';
    if (ch === '▒') return 'c-violet';
    return 'c-dim';
  }

  function wordmarkTone(ch, r, c) {
    if (ch === '◈') return 'c-gold';
    if (ch === '▲') return 'c-acid';
    if (ch === '▼') return 'c-ember';
    if ('╔═╗║╚╝╠╣╟╢─'.includes(ch)) return 'c-frame';

    // Frame header / footer rows
    if (r === 0 || r === 7 || r === 8) {
      if (ch === '[' || ch === ']') return 'c-cyan';
      if (r === 7) return 'c-bone';
      return 'c-dim';
    }

    // Plinth / shadow row (row 6)
    if (r === 6) {
      if ('░▒▓'.includes(ch)) return c < 22 ? 'c-cyan' : c < 31 ? 'c-violet' : 'c-dim';
      return 'c-cyan';
    }

    // Sculpted PIXL // MARKET block glyphs (rows 1..5)
    if (c < 22) {
      // PIXL
      return r === 5 ? 'c-cyan' : 'c-bone';
    }
    if (c < 33) {
      // //
      return r <= 2 ? 'c-violet' : 'c-cyan';
    }
    // MARKET
    if (r === 1 || r === 2) return 'c-acid';
    if (r === 3 || r === 4) return 'c-acid';
    return 'c-gold';
  }

  function bootTone(ch, r) {
    if (ch === '◈') return 'c-gold';
    return r === 0 ? 'c-bone' : 'c-dim';
  }

  /* --------------------------------------------------------------------------
     LIVE TELETYPE MODE BUILDER (MODE 3: [TELETYPE])
     -------------------------------------------------------------------------- */
  const SPARK_BLOCKS = ['░', '▒', '▓', '█'];

  function miniAsciiSpark(sparkArr, width = 10) {
    if (!Array.isArray(sparkArr) || sparkArr.length < 2) {
      return '░▒▓████▓▒░'.slice(0, width);
    }
    let min = Infinity;
    let max = -Infinity;
    for (let i = 0; i < sparkArr.length; i++) {
      const v = Number(sparkArr[i]);
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const span = max - min || 1;
    let out = '';
    for (let i = 0; i < width; i++) {
      const idx = Math.min(sparkArr.length - 1, Math.floor((i / width) * sparkArr.length));
      const norm = (Number(sparkArr[idx]) - min) / span;
      const bIdx = Math.max(0, Math.min(3, Math.floor(norm * 3.99)));
      out += SPARK_BLOCKS[bIdx];
    }
    return out;
  }

  function fmtCompactQuote(q, fallbackSym) {
    if (!q || q.price == null) return { price: '---.--', chg: ' 0.00%', up: true, sym: fallbackSym };
    const dp = q.dp != null ? Math.min(q.dp, 3) : 2;
    const prefix = q.currency === 'INR' && (q.id === 'USDINR' || q.sub === 'equity') ? '₹'
      : (q.cat === 'commodities' || (q.currency === 'USD' && q.sub === 'equity')) ? '$' : '';
    const num = Number(q.price).toLocaleString('en-US', {
      minimumFractionDigits: dp,
      maximumFractionDigits: dp,
    });
    const pct = Number(q.changePct || 0);
    const up = pct >= 0;
    const chg = `${up ? '▲' : '▼'}${Math.abs(pct).toFixed(2)}%`;
    return { price: `${prefix}${num}`, chg, up, sym: q.name || fallbackSym };
  }

  function buildTeletypeArt() {
    const pixl = window.PIXL;
    const derived = pixl?.getDerived?.() || {};
    const breadth = derived.breadth || { advancers: 16, decliners: 16, volatility: 0.45 };
    const total = Math.max(1, (breadth.advancers || 0) + (breadth.decliners || 0));
    const bullRows = Math.max(1, Math.min(6, Math.round(((breadth.advancers || 0) / total) * 7)));

    // Dynamic 17x9 Candlestick Depth Tower Emblem
    const tower = [
      '  ╔═══╦═◈═╦═══╗  ',
      `  ║▲ ${bullRows >= 6 ? '██' : '░░'}║ │ ║${bullRows <= 2 ? '██' : '░░'} ▼║  `,
      `  ║  ${bullRows >= 5 ? '██' : '░░'}║ █ ║${bullRows <= 3 ? '██' : '░░'}  ║  `,
      `  ║  ${bullRows >= 4 ? '▓▓' : '░░'}║ █ ║${bullRows <= 4 ? '▒▒' : '░░'}  ║  `,
      '  ╠═══╬═◈═╬═══╣  ',
      `  ║  ${bullRows >= 3 ? '▓▓' : '░░'}║ █ ║${bullRows <= 5 ? '▒▒' : '░░'}  ║  `,
      `  ║  ${bullRows >= 2 ? '▒▒' : '░░'}║ │ ║${bullRows <= 6 ? '▓▓' : '░░'}  ║  `,
      '  ║BULL║◈║BEAR║  ',
      '  ╚═══╩═══╩═══╝  ',
    ].map((l) => fitWidth(l, 17));

    // Dynamic 71x9 Multi-Exchange Punch-Tape Matrix
    const ids = [
      ['XAU', 'GOLD SPOT'],
      ['XAG', 'SILVER   '],
      ['WTI', 'WTI CRUDE'],
      ['USDINR', 'USD / INR'],
      ['NIFTY50', 'NIFTY 50 '],
      ['SP500', 'S&P 500  '],
    ];

    const tapeRows = ids.map(([id, label]) => {
      const q = pixl?.getQuote?.(id);
      const fq = fmtCompactQuote(q, label.trim());
      const spk = miniAsciiSpark(q?.spark, 12);
      const colLabel = fitWidth(label, 10);
      const colPrice = fitWidth(fq.price, 13);
      const colChg = fitWidth(fq.chg, 9);
      const src = fitWidth(q?.source || 'DIRECT', 14);
      return framedBar('║', `${colLabel} │ ${colPrice} │ ${colChg} │ [${spk}] │ ${src}`, '║', ' ', 71);
    });

    const auInr = derived.goldInr10g
      ? '₹' + Math.round(derived.goldInr10g).toLocaleString('en-IN') + '/10g'
      : 'SYNCING';

    const tapeMatrix = [
      framedBar('╔', '◈ PIXL // MARKET LIVE PUNCH-TAPE ══ ASSET · LAST · CHG · TRACE · SRC ', '╗', '═', 71),
      ...tapeRows,
      framedBar('╠', `◈ 24K PARITY: ${auInr} ══ BREADTH: ${breadth.advancers || 0} ADV / ${breadth.decliners || 0} DEC `, '╣', '═', 71),
      framedBar('╚', ' [ LIVE TELETYPE STREAM · CLICK ANY BENCHMARK TILE ON RIGHT TO CHART ]', '╝', '═', 71),
    ];

    return { emblem: tower, wordmark: tapeMatrix };
  }

  function teletypeEmblemTone(ch, r, c) {
    if (ch === '◈') return 'c-gold';
    if (ch === '▲' || (c >= 3 && c <= 6 && '█▓▒'.includes(ch))) return 'c-acid';
    if (ch === '▼' || (c >= 10 && c <= 13 && '█▓▒'.includes(ch))) return 'c-ember';
    if (r === 7 && c >= 3 && c <= 6) return 'c-acid';
    if (r === 7 && c >= 10 && c <= 13) return 'c-ember';
    if ('╔═╗║╚╝╠╣╦╩╬│'.includes(ch)) return 'c-frame';
    if (c === 8) return 'c-cyan';
    return 'c-dim';
  }

  function teletypeWordmarkTone(ch, r, c, len, lineStr) {
    if (ch === '◈') return 'c-gold';
    if (ch === '▲') return 'c-acid';
    if (ch === '▼') return 'c-ember';
    if ('╔═╗║╚╝╠╣│'.includes(ch)) return 'c-frame';
    if (r === 0 || r === 7 || r === 8) {
      return ch === '[' || ch === ']' ? 'c-cyan' : r === 7 ? 'c-gold' : 'c-dim';
    }
    // Rows 1..6: punch-tape asset rows
    if (c < 14) return 'c-bone';
    if (c >= 16 && c < 30) return 'c-cyan';
    if (c >= 32 && c < 42) {
      return lineStr && lineStr.includes('▼') ? 'c-ember' : 'c-acid';
    }
    if (c >= 44 && c < 59) {
      if ('█▓'.includes(ch)) return lineStr && lineStr.includes('▼') ? 'c-ember' : 'c-acid';
      return 'c-dim';
    }
    return 'c-dim';
  }

  /* --------------------------------------------------------------------------
     BRAND RUNTIME STATE & DOM REFS
     -------------------------------------------------------------------------- */
  const brandState = {
    mode: 'crest', // 'crest' | 'sigil' | 'teletype'
    waveActive: false,
    waveFront: -0.2,
    waveTargetRow: 4,
    waveRaf: 0,
    pointerInside: false,
    morphTimer: 0,
    navGlintTimer: 0,
    ttDotTimer: 0,
    prevPrices: new Map(),
  };

  const els = {
    boot: null,
    nav: null,
    navBadge: null,
    hero: null,
    stage: null,
    modeLabel: null,
    emblemPre: null,
    wordmarkPre: null,
    ttDot: null,
    regimeTag: null,
    volVal: null,
    modeBtns: [],
    quoteBtns: new Map(),
  };

  /* --------------------------------------------------------------------------
     1. MOUNT #asciiBootLogo
     -------------------------------------------------------------------------- */
  function mountBootLogo() {
    const host = document.getElementById('asciiBootLogo');
    if (!host) return;
    els.boot = host;
    const html = renderAsciiLines(BOOT_ASCII, bootTone);
    host.innerHTML = `<pre class="pxb-boot-pre" aria-hidden="true">${html}</pre>`;
  }

  /* --------------------------------------------------------------------------
     2. MOUNT #asciiBrandNav
     -------------------------------------------------------------------------- */
  function mountNavLogo() {
    const host = document.getElementById('asciiBrandNav');
    if (!host) return;
    els.nav = host;
    host.innerHTML = `<span class="pxb-nav-badge" title="PIXL MARKET Live ASCII Beacon"><span class="abn-br">[</span><span class="abn-gem">◈</span><span class="abn-px">PX</span><span class="abn-sl">//</span><span class="abn-mk">MK</span><span class="abn-gem">◈</span><span class="abn-br">]</span></span>`;
    els.navBadge = host.querySelector('.pxb-nav-badge');
    if (els.navBadge) {
      els.navBadge.addEventListener('click', (e) => {
        e.stopPropagation();
        window.PIXL?.playSfx?.('click');
        const nextOrder = ['crest', 'sigil', 'teletype'];
        const next = nextOrder[(nextOrder.indexOf(brandState.mode) + 1) % nextOrder.length];
        setHeroMode(next, true);
      });
    }
  }

  function glintNavOnTicks(updates) {
    if (!els.navBadge || isMotionBlocked()) return;
    let upCount = 0;
    let downCount = 0;
    if (Array.isArray(updates)) {
      for (let i = 0; i < updates.length; i++) {
        const u = updates[i];
        const prev = brandState.prevPrices.get(u.id);
        if (prev != null && u.price != null) {
          if (u.price > prev) upCount++;
          else if (u.price < prev) downCount++;
        } else if ((u.changePct || 0) >= 0) {
          upCount++;
        } else {
          downCount++;
        }
      }
    }
    const cls = downCount > upCount ? 'is-glint-down' : 'is-glint-up';
    els.navBadge.classList.remove('is-glint-up', 'is-glint-down');
    els.navBadge.classList.add(cls);
    clearTimeout(brandState.navGlintTimer);
    brandState.navGlintTimer = setTimeout(() => {
      els.navBadge?.classList.remove('is-glint-up', 'is-glint-down');
    }, 360);
  }

  /* --------------------------------------------------------------------------
     3. MOUNT #asciiBrandHero (MASTHEAD + LIVE TELETYPE REGIME MONITOR)
     -------------------------------------------------------------------------- */
  const TELETYPE_ASSETS = [
    { id: 'XAU', label: 'XAU' },
    { id: 'NIFTY50', label: 'NIFTY50' },
    { id: 'SP500', label: 'SP500' },
    { id: 'USDINR', label: 'USDINR' },
  ];

  function mountHeroMasthead() {
    const host = document.getElementById('asciiBrandHero');
    if (!host) return;
    els.hero = host;

    const quoteTilesHtml = TELETYPE_ASSETS.map(
      (a) => `<button type="button" class="tt-quote" data-tt-asset="${a.id}" data-cursor="CHART" title="Focus ${a.label} in Hero Scope">
        <span class="tt-q-sym">${a.label}</span>
        <span class="tt-q-val" data-tt-val="${a.id}">---.--</span>
        <span class="tt-q-chg up" data-tt-chg="${a.id}">▲0.00%</span>
      </button>`
    ).join('');

    host.innerHTML = `
      <span class="pxb-corners" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
      <div class="pxb-masthead">
        <div class="pxb-stage" id="pxbHeroStage">
          <div class="pxb-stage-head">
            <span class="pxb-stage-kicker"><i></i><span id="pxbModeLabel">SIGNATURE CREST // VOXEL BULL-BEAR</span></span>
            <span class="pxb-stage-hint">HOVER ART FOR PHOSPHOR SHIMMER</span>
          </div>
          <div class="pxb-lockup" id="pxbHeroLockup" role="img" aria-label="PIXL MARKET - Live Global Observatory">
            <pre class="pxb-emblem" id="pxbHeroEmblem" aria-hidden="true"></pre>
            <pre class="pxb-wordmark" id="pxbHeroWordmark" aria-hidden="true"></pre>
          </div>
        </div>

        <div class="pxb-teletype" aria-label="Live ASCII Teletype Regime Monitor">
          <div class="pxb-tt-head">
            <span class="pxb-tt-title"><i class="pxb-tt-dot" id="pxbTtDot"></i>TELETYPE REGIME</span>
            <div class="pxb-mode-bar" role="group" aria-label="ASCII Masthead Display Mode">
              <button type="button" class="ascii-mode-btn is-active" data-ascii-mode="crest" aria-pressed="true" data-cursor="MODE">[CREST]</button>
              <button type="button" class="ascii-mode-btn" data-ascii-mode="sigil" aria-pressed="false" data-cursor="MODE">[SIGIL]</button>
              <button type="button" class="ascii-mode-btn" data-ascii-mode="teletype" aria-pressed="false" data-cursor="MODE">[TELETYPE]</button>
            </div>
          </div>

          <div class="pxb-tt-body">
            <div class="pxb-regime-row">
              <span class="pxb-regime-tag" id="pxbRegimeTag" data-regime="balanced">◈ BALANCED</span>
              <span class="pxb-vol-stat">DISPERSION <b id="pxbVolVal">0.00%</b></span>
            </div>

            <div class="pxb-tt-quotes">
              ${quoteTilesHtml}
            </div>
          </div>
        </div>
      </div>
    `;

    els.stage = document.getElementById('pxbHeroStage');
    els.modeLabel = document.getElementById('pxbModeLabel');
    els.emblemPre = document.getElementById('pxbHeroEmblem');
    els.wordmarkPre = document.getElementById('pxbHeroWordmark');
    els.ttDot = document.getElementById('pxbTtDot');
    els.regimeTag = document.getElementById('pxbRegimeTag');
    els.volVal = document.getElementById('pxbVolVal');
    els.modeBtns = Array.from(host.querySelectorAll('.ascii-mode-btn'));

    els.modeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetMode = btn.dataset.asciiMode || 'crest';
        window.PIXL?.playSfx?.('click');
        setHeroMode(targetMode, true);
      });
    });

    host.querySelectorAll('.tt-quote').forEach((btn) => {
      const id = btn.dataset.ttAsset;
      if (id) els.quoteBtns.set(id, btn);
      btn.addEventListener('click', () => {
        if (!id) return;
        window.PIXL?.playSfx?.('click');
        window.PIXL?.selectAsset?.(id, false);
      });
    });

    // Pointer-hover character wave/shimmer on Left ASCII Stage
    const lockup = document.getElementById('pxbHeroLockup');
    if (lockup && els.stage) {
      lockup.addEventListener('pointerenter', (e) => {
        if (isMotionBlocked()) return;
        brandState.pointerInside = true;
        updatePointerCoords(e, lockup);
        triggerShimmerWave();
      });

      lockup.addEventListener('pointermove', (e) => {
        if (isMotionBlocked()) return;
        updatePointerCoords(e, lockup);
        if (!brandState.waveActive) {
          triggerShimmerWave();
        }
      });

      lockup.addEventListener('pointerleave', () => {
        brandState.pointerInside = false;
      });
    }

    paintHeroAscii(null);
  }

  function updatePointerCoords(e, container) {
    const r = container.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const nx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    const ny = Math.max(0, Math.min(1, (e.clientY - r.top) / r.height));
    brandState.waveTargetRow = ny * 8;
    if (els.stage) {
      els.stage.style.setProperty('--pxb-mx', `${(nx * 100).toFixed(1)}%`);
      els.stage.style.setProperty('--pxb-my', `${(ny * 100).toFixed(1)}%`);
    }
  }

  function triggerShimmerWave() {
    if (isMotionBlocked()) return;
    brandState.waveFront = -0.15;
    if (brandState.waveActive) return;
    brandState.waveActive = true;
    let lastTs = performance.now();

    function stepWave(now) {
      if (isMotionBlocked()) {
        brandState.waveActive = false;
        paintHeroAscii(null);
        return;
      }
      // ASCII shimmer at ~30fps: text repaint is the expensive part.
      if (now - lastTs < 32) {
        brandState.waveRaf = requestAnimationFrame(stepWave);
        return;
      }
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTs) / 1000));
      lastTs = now;
      brandState.waveFront += dt * 1.45;

      if (brandState.waveFront <= 1.35) {
        paintHeroAscii({
          front: brandState.waveFront,
          focusRow: brandState.waveTargetRow,
        });
        brandState.waveRaf = requestAnimationFrame(stepWave);
      } else if (brandState.pointerInside) {
        brandState.waveFront = -0.25;
        brandState.waveRaf = requestAnimationFrame(stepWave);
      } else {
        brandState.waveActive = false;
        brandState.waveRaf = 0;
        paintHeroAscii(null);
      }
    }

    brandState.waveRaf = requestAnimationFrame(stepWave);
  }

  function getActiveHeroModel() {
    if (brandState.mode === 'sigil') {
      return {
        label: 'CYBER SIGIL // ORBITAL RELAY PRISM',
        emblem: SIGIL_EMBLEM,
        wordmark: SIGIL_WORDMARK,
        eTone: sigilEmblemTone,
        wTone: wordmarkTone,
      };
    }
    if (brandState.mode === 'teletype') {
      const tt = buildTeletypeArt();
      return {
        label: 'LIVE PUNCH-TAPE // 6-CHANNEL MATRIX',
        emblem: tt.emblem,
        wordmark: tt.wordmark,
        eTone: teletypeEmblemTone,
        wTone: (ch, r, c, len) => teletypeWordmarkTone(ch, r, c, len, tt.wordmark[r]),
      };
    }
    return {
      label: 'SIGNATURE CREST // VOXEL BULL-BEAR',
      emblem: CREST_EMBLEM,
      wordmark: CREST_WORDMARK,
      eTone: crestEmblemTone,
      wTone: wordmarkTone,
    };
  }

  function paintHeroAscii(waveState = null) {
    if (!els.emblemPre || !els.wordmarkPre) return;
    const model = getActiveHeroModel();
    if (els.modeLabel) els.modeLabel.textContent = model.label;
    els.emblemPre.innerHTML = renderAsciiLines(model.emblem, model.eTone, waveState);
    els.wordmarkPre.innerHTML = renderAsciiLines(model.wordmark, model.wTone, waveState);
  }

  function setHeroMode(nextMode, animate = true) {
    if (!['crest', 'sigil', 'teletype'].includes(nextMode)) return;
    brandState.mode = nextMode;

    els.modeBtns.forEach((btn) => {
      const on = btn.dataset.asciiMode === nextMode;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    });

    if (!animate || isMotionBlocked()) {
      paintHeroAscii(null);
      return;
    }

    if (els.stage) els.stage.classList.add('is-morphing');
    clearTimeout(brandState.morphTimer);
    brandState.morphTimer = setTimeout(() => {
      els.stage?.classList.remove('is-morphing');
    }, 280);

    // Trigger a fast phosphor sweep across the newly morphed ASCII art
    brandState.waveFront = -0.1;
    if (!brandState.waveActive) {
      triggerShimmerWave();
    } else {
      paintHeroAscii({ front: brandState.waveFront, focusRow: 4 });
    }
  }

  /* --------------------------------------------------------------------------
     LIVE REGIME MONITOR & QUOTE UPDATER
     -------------------------------------------------------------------------- */
  function syncTelemetryUI(tickUpdates = null) {
    const pixl = window.PIXL;
    const derived = pixl?.getDerived?.() || {};
    const breadth = derived.breadth;

    if (breadth) {
      const adv = Number(breadth.advancers || 0);
      const dec = Number(breadth.decliners || 0);
      const vol = Number(breadth.volatility || 0);
      const net = adv - dec;

      let regimeKey = 'balanced';
      let regimeText = '◈ BALANCED';
      if (net > 2) {
        regimeKey = 'risk-on';
        regimeText = '▲ RISK-ON';
      } else if (net < -2) {
        regimeKey = 'risk-off';
        regimeText = '▼ RISK-OFF';
      }

      if (els.regimeTag) {
        els.regimeTag.dataset.regime = regimeKey;
        els.regimeTag.textContent = regimeText;
      }
      if (els.volVal) {
        els.volVal.textContent = `${vol.toFixed(2)}%`;
      }
    }

    const updatedSet = new Set();
    if (Array.isArray(tickUpdates)) {
      for (let i = 0; i < tickUpdates.length; i++) {
        if (tickUpdates[i]?.id) updatedSet.add(tickUpdates[i].id);
      }
    }

    const selectedId = pixl?.getSelectedId?.() || 'XAU';

    TELETYPE_ASSETS.forEach(({ id, label }) => {
      const q = pixl?.getQuote?.(id);
      const btn = els.quoteBtns.get(id);
      if (!btn) return;
      btn.classList.toggle('is-selected', id === selectedId);
      if (!q || q.price == null) return;

      const fq = fmtCompactQuote(q, label);
      const valEl = btn.querySelector(`[data-tt-val="${id}"]`);
      const chgEl = btn.querySelector(`[data-tt-chg="${id}"]`);
      if (valEl) valEl.textContent = fq.price;
      if (chgEl) {
        chgEl.textContent = fq.chg;
        chgEl.className = `tt-q-chg ${fq.up ? 'up' : 'down'}`;
      }

      const prevPrice = brandState.prevPrices.get(id);
      const moved = prevPrice != null && Math.abs(q.price - prevPrice) > 1e-9;
      brandState.prevPrices.set(id, q.price);

      if (updatedSet.has(id) && moved && !isMotionBlocked()) {
        const upMove = q.price >= prevPrice;
        btn.classList.remove('flash-up', 'flash-down');
        btn.classList.add(upMove ? 'flash-up' : 'flash-down');
        clearTimeout(btn._ft);
        btn._ft = setTimeout(() => btn.classList.remove('flash-up', 'flash-down'), 460);
      }
    });

    // Track all quote prices so nav glint knows tick direction
    const allQuotes = pixl?.getQuotes?.();
    if (Array.isArray(allQuotes)) {
      for (let i = 0; i < allQuotes.length; i++) {
        const q = allQuotes[i];
        if (q && q.id && q.price != null && !TELETYPE_ASSETS.some((a) => a.id === q.id)) {
          brandState.prevPrices.set(q.id, q.price);
        }
      }
    }

    // If currently in [TELETYPE] mode, live-refresh the ASCII punch-tape rows too!
    if (brandState.mode === 'teletype' && !brandState.waveActive) {
      paintHeroAscii(null);
    }
  }

  /* --------------------------------------------------------------------------
     EVENT WIRING & INITIALIZATION
     -------------------------------------------------------------------------- */
  function bindGlobalEvents() {
    window.addEventListener('pixl:snapshot', () => {
      syncTelemetryUI(null);
    });

    window.addEventListener('pixl:ticks', (e) => {
      const updates = e?.detail?.updates || null;
      glintNavOnTicks(updates);

      if (els.ttDot && !isMotionBlocked()) {
        const up = !Array.isArray(updates) || updates.filter((u) => (u.changePct || 0) >= 0).length >= updates.length / 2;
        els.ttDot.classList.remove('is-up', 'is-down');
        els.ttDot.classList.add(up ? 'is-up' : 'is-down');
        clearTimeout(brandState.ttDotTimer);
        brandState.ttDotTimer = setTimeout(() => {
          els.ttDot?.classList.remove('is-up', 'is-down');
        }, 380);
      }

      syncTelemetryUI(updates);
    });

    window.addEventListener('pixl:select', (e) => {
      const selectedId = e?.detail?.id || window.PIXL?.getSelectedId?.();
      els.quoteBtns.forEach((btn, id) => {
        btn.classList.toggle('is-selected', id === selectedId);
      });
    });

    window.addEventListener('pixl:motion', () => {
      if (isMotionBlocked() && brandState.waveActive) {
        if (brandState.waveRaf) cancelAnimationFrame(brandState.waveRaf);
        brandState.waveActive = false;
        brandState.waveRaf = 0;
        paintHeroAscii(null);
      }
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && brandState.waveActive) {
        if (brandState.waveRaf) cancelAnimationFrame(brandState.waveRaf);
        brandState.waveActive = false;
        brandState.waveRaf = 0;
        paintHeroAscii(null);
      }
    });
  }

  function initBrandSystem() {
    mountBootLogo();
    mountNavLogo();
    mountHeroMasthead();
    bindGlobalEvents();
    syncTelemetryUI(null);

    // Secondary hydration pass if initial snapshot resolved right around defer boundary
    setTimeout(() => {
      syncTelemetryUI(null);
    }, 650);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBrandSystem, { once: true });
  } else {
    initBrandSystem();
  }
})();
