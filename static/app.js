/* ============================================================================
   PIXL MARKET — Real-Time Pixel Market Observatory Runtime
   Single master rAF loop · Native SSE · Canvas 2D Pixel Charts · Simulated Closed-Session Tape
   ============================================================================ */
(() => {
  'use strict';

  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => Array.from((c || document).querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const pad = (n) => String(n).padStart(2, '0');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(pointer: fine)').matches;

  /* --------------------------------------------------------------------------
     STATE
     -------------------------------------------------------------------------- */
  const state = {
    quotes: new Map(),      // id -> quote object
    order: [],              // initial canonical id order
    derived: {},            // computed INR bullion & breadth
    health: null,           // server feed health
    selectedId: 'XAU',      // focal asset in hero scope
    chartRange: '1d',
    chartStyle: 'pixel',    // 'pixel' | 'candle' | 'wave'
    chartData: null,        // { bars, prevClose, ... }
    chartHoverIdx: -1,
    chartDirty: true,
    feedPaused: false,
    filterCat: 'all',
    searchQuery: '',
    sortKey: 'changePct',
    sortDir: -1,
    sseStatus: 'CONNECTING',
    crtOn: true,
    motionPaused: false,
    perfOpen: false,
    sfxOn: false,
    simOn: true,            // simulated tape for closed equity/FX quotes
    built: false,
    recentMovers: [],       // rolling incoming tick movers for [TAPE FEED]
  };

  /* --------------------------------------------------------------------------
     PERSISTED PREFERENCES (localStorage, best-effort)
     -------------------------------------------------------------------------- */
  const PREF_KEY = 'pixlmarket.prefs.v1';
  function readPrefs() {
    try { return JSON.parse(localStorage.getItem(PREF_KEY)) || {}; } catch { return {}; }
  }
  function savePrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify({
        selectedId: state.selectedId,
        chartRange: state.chartRange,
        chartStyle: state.chartStyle,
        crtOn: state.crtOn,
        motionPaused: state.motionPaused,
        simOn: state.simOn,
      }));
    } catch {}
  }
  const prefs = readPrefs();
  if (typeof prefs.selectedId === 'string') state.selectedId = prefs.selectedId;
  if (['1d', '5d', '1mo', '3mo', '1y'].includes(prefs.chartRange)) state.chartRange = prefs.chartRange;
  if (['pixel', 'candle', 'wave'].includes(prefs.chartStyle)) state.chartStyle = prefs.chartStyle;
  if (typeof prefs.crtOn === 'boolean') state.crtOn = prefs.crtOn;
  if (typeof prefs.motionPaused === 'boolean') state.motionPaused = prefs.motionPaused;
  if (typeof prefs.simOn === 'boolean') state.simOn = prefs.simOn;
  if (!state.crtOn) document.documentElement.classList.add('crt-off');
  if (state.motionPaused) document.documentElement.classList.add('motion-paused');
  $$('[data-range]').forEach((b) => b.classList.toggle('is-on', b.dataset.range === state.chartRange));
  $$('[data-chart-style]').forEach((b) => b.classList.toggle('is-on', b.dataset.chartStyle === state.chartStyle));
  updateSimButton();

  /* --------------------------------------------------------------------------
     ZERO-DEPENDENCY 8-BIT WEBAUDIO MICRO-SFX SYNTHESIZER
     -------------------------------------------------------------------------- */
  let audioCtx = null;
  let noiseBuf = null;
  let lastTickSfxAt = 0;

  function ensureAudio() {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playSfx(kind = 'click') {
    if (!state.sfxOn) return;
    try {
      const nowMs = performance.now();
      if ((kind === 'tickUp' || kind === 'tickDown') && nowMs - lastTickSfxAt < 280) return;
      const ctx = ensureAudio();
      if (!ctx) return;
      const t = ctx.currentTime;

      if (kind === 'click') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(880, t);
        osc.frequency.setValueAtTime(1320, t + 0.018);
        g.gain.setValueAtTime(0.038, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.045);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.048);
      } else if (kind === 'tickUp' || kind === 'tickDown') {
        lastTickSfxAt = nowMs;
        const up = kind === 'tickUp';
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(up ? 640 : 520, t);
        osc.frequency.setValueAtTime(up ? 960 : 370, t + 0.024);
        g.gain.setValueAtTime(0.024, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.06);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.064);
      } else if (kind === 'coin') {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(987.77, t);          // B5
        osc.frequency.setValueAtTime(1318.51, t + 0.055); // E6
        g.gain.setValueAtTime(0.05, t);
        g.gain.setValueAtTime(0.048, t + 0.055);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.24);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + 0.25);
      } else if (kind === 'bell') {
        const freqs = [783.99, 1567.98, 2351.97];
        const gains = [0.052, 0.03, 0.018];
        freqs.forEach((f, idx) => {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(f, t);
          g.gain.setValueAtTime(gains[idx], t);
          g.gain.exponentialRampToValueAtTime(0.0006, t + 0.52 - idx * 0.1);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(t);
          osc.stop(t + 0.54);
        });
      } else if (kind === 'whoosh') {
        if (!noiseBuf) {
          const len = Math.floor(ctx.sampleRate * 0.18);
          noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
          const ch = noiseBuf.getChannelData(0);
          for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        }
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.6, t);
        bp.frequency.setValueAtTime(260, t);
        bp.frequency.exponentialRampToValueAtTime(1180, t + 0.08);
        bp.frequency.exponentialRampToValueAtTime(340, t + 0.17);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.048, t);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.17);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        src.start(t);
        src.stop(t + 0.18);
      }
    } catch {
      // ignore WebAudio restrictions cleanly
    }
  }

  /* --------------------------------------------------------------------------
     PUBLIC CROSS-MODULE BRIDGE (window.PIXL)
     -------------------------------------------------------------------------- */
  window.PIXL = {
    getQuotes: () => state.order.map((id) => state.quotes.get(id)).filter(Boolean),
    getQuote: (id) => state.quotes.get(id) || null,
    getDerived: () => state.derived || {},
    getSelectedId: () => state.selectedId,
    isSimOn: () => state.simOn,
    selectAsset: (id, scrollTop = false) => selectAsset(id, scrollTop),
    playSfx: (kind) => playSfx(kind),
  };
  window.PIXL_SIM_ON = state.simOn;

  /* --------------------------------------------------------------------------
     FORMATTERS
     -------------------------------------------------------------------------- */
  function fmtNum(val, dp = 2) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
    return Number(val).toLocaleString('en-US', {
      minimumFractionDigits: dp,
      maximumFractionDigits: dp,
    });
  }

  function fmtInr(val, dp = 0) {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
    return '₹' + Number(val).toLocaleString('en-IN', {
      minimumFractionDigits: dp,
      maximumFractionDigits: dp,
    });
  }

  function fmtPrice(q) {
    if (!q || q.price === null || q.price === undefined) return '—';
    const num = fmtNum(q.price, q.dp ?? 2);
    if (q.sub === 'equity' || q.id === 'USDINR' || q.id === 'EURINR' || q.id === 'GBPINR') {
      if (q.currency === 'INR') return '₹' + num;
      if (q.currency === 'USD') return '$' + num;
    }
    if (q.cat === 'commodities') return '$' + num;
    return num;
  }

  function fmtSigned(val, dp = 2, suffix = '') {
    if (val === null || val === undefined || !Number.isFinite(Number(val))) return '—';
    const n = Number(val);
    const arrow = n >= 0 ? '▲' : '▼';
    return `${arrow} ${Math.abs(n).toFixed(dp)}${suffix}`;
  }

  function shortSource(src) {
    if (!src) return 'LIVE';
    const map = {
      'SWISSQUOTE BBO': 'SQ BBO',
      'YAHOO WS': 'Y! WS',
      'NSE DIRECT': 'NSE',
      'YAHOO V8': 'Y! V8',
      'ECB REF': 'ECB',
    };
    return map[src] || src;
  }

  function rangePct(q) {
    if (!q || q.price == null || q.high == null || q.low == null) return 50;
    const span = q.high - q.low;
    if (span <= 1e-9) return 50;
    return clamp(((q.price - q.low) / span) * 100, 0, 100);
  }

  let toastTimer = 0;
  function showToast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 2400);
  }

  /* --------------------------------------------------------------------------
     01 — COLD-START PIXEL BOOT SEQUENCE
     -------------------------------------------------------------------------- */
  (function bootSequence() {
    const boot = $('#boot');
    const linesEl = $('#bootLines');
    if (!boot || !linesEl) {
      document.body.classList.add('booted');
      return;
    }
    document.body.classList.add('is-booting');

    const bd = $('#bootDate');
    if (bd) {
      const n = new Date();
      bd.textContent = `UTC ${n.getUTCFullYear()}.${pad(n.getUTCMonth() + 1)}.${pad(n.getUTCDate())} — MULTI-EXCHANGE DIRECT RELAY`;
    }

    const lines = [
      { ts: '00:00:00.012', msg: 'YAHOO PROTOBUF WS // SUB-SECOND STREAM', st: '[ OK ]', tone: 'ok' },
      { ts: '00:00:00.128', msg: 'SWISSQUOTE BBO // XAU · XAG · MAJOR FX', st: '[SYNC]', tone: 'sync' },
      { ts: '00:00:00.244', msg: 'NSE INDIA DIRECT // NIFTY · BANK · VIX', st: '[ OK ]', tone: 'ok' },
      { ts: '00:00:00.380', msg: 'ECB FRANKFURTER // CENTRAL BANK FX', st: '[ OK ]', tone: 'ok' },
      { ts: '00:00:00.520', msg: 'PIXL MARKET // 72 INSTRUMENTS LOCKED', st: '[LIVE]', tone: 'live' },
    ];

    const rows = lines.map((d) => {
      const li = document.createElement('li');
      li.className = 'boot-line';
      li.innerHTML = `<span class="ts">${d.ts}</span><span class="msg"><span class="txt"></span></span><span class="st" data-tone="${d.tone}">${d.st}</span>`;
      linesEl.appendChild(li);
      return { li, txt: $('.txt', li), st: $('.st', li), len: d.msg.length, msg: d.msg };
    });

    const total = rows.reduce((a, r) => a + r.len, 0);
    const bar = $('#bootBar');
    const status = $('#bootStatus');
    const start = performance.now();
    let done = false;

    function finish() {
      if (done) return;
      done = true;
      rows.forEach((r) => {
        r.txt.textContent = r.msg;
        r.li.classList.add('on');
        r.st.classList.add('on');
      });
      if (bar) bar.style.width = '100%';
      if (status) status.textContent = 'UPLINK ESTABLISHED // STREAM ACTIVE';
      boot.classList.add('done');
      document.body.classList.add('booted');
      document.body.classList.remove('is-booting');
      setTimeout(() => { if (boot.parentNode) boot.remove(); }, 350);
    }

    function step(now) {
      if (done) return;
      const n = Math.min(total, Math.floor(((now - start) / 1000) * 340));
      let acc = 0;
      rows.forEach((r) => {
        const vis = Math.max(0, Math.min(r.len, n - acc));
        if (vis > 0) {
          r.li.classList.add('on');
          r.txt.textContent = r.msg.slice(0, vis);
        }
        if (vis >= r.len) r.st.classList.add('on');
        acc += r.len;
      });
      if (bar) bar.style.width = ((n / total) * 100).toFixed(1) + '%';
      if (n >= total) setTimeout(finish, 180);
      else requestAnimationFrame(step);
    }

    const skip = () => finish();
    window.addEventListener('pointerdown', skip, { once: true });
    window.addEventListener('keydown', skip, { once: true });
    window.addEventListener('wheel', skip, { passive: true, once: true });

    if (reduced) finish();
    else {
      requestAnimationFrame(step);
      setTimeout(finish, 1100);
    }
  })();

  /* --------------------------------------------------------------------------
     02 — LIVE GLOBAL MARKET CLOCKS & SESSION STATUS
     -------------------------------------------------------------------------- */
  function getZoneParts(date, timeZone) {
    try {
      const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone,
        weekday: 'short',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).formatToParts(date);
      const map = {};
      parts.forEach((p) => { map[p.type] = p.value; });
      return {
        weekday: map.weekday || 'Mon',
        h: parseInt(map.hour || '0', 10),
        m: parseInt(map.minute || '0', 10),
        s: parseInt(map.second || '0', 10),
      };
    } catch {
      return { weekday: 'Mon', h: date.getUTCHours(), m: date.getUTCMinutes(), s: date.getUTCSeconds() };
    }
  }

  function updateClocks() {
    const now = new Date();
    const utcStr = `${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}:${pad(now.getUTCSeconds())}`;
    const ist = getZoneParts(now, 'Asia/Kolkata');
    const est = getZoneParts(now, 'America/New_York');

    const istHM = `${pad(ist.h)}:${pad(ist.m)}`;
    const estHM = `${pad(est.h)}:${pad(est.m)}`;

    const utcEl = $('#utcClock');
    if (utcEl) {
      utcEl.textContent = utcStr;
      utcEl.setAttribute('datetime', now.toISOString());
    }
    const utcDate = $('#utcDate');
    if (utcDate) {
      utcDate.textContent = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())} / IST ${istHM} · EST ${estHM}`;
    }
    const tIst = $('#timeIst');
    const tEst = $('#timeEst');
    if (tIst) tIst.textContent = istHM;
    if (tEst) tEst.textContent = estHM;

    // NSE/BSE session: Mon-Fri 09:15 - 15:30 IST
    const istMin = ist.h * 60 + ist.m;
    const isWeekdayIn = !['Sat', 'Sun'].includes(ist.weekday);
    const inOpen = isWeekdayIn && istMin >= 555 && istMin <= 930;

    // NYSE/NASDAQ session: Mon-Fri 09:30 - 16:00 ET (Pre 04:00-09:30, Post 16:00-20:00)
    const estMin = est.h * 60 + est.m;
    const isWeekdayUs = !['Sat', 'Sun'].includes(est.weekday);
    const usOpen = isWeekdayUs && estMin >= 570 && estMin <= 960;
    const usExt = isWeekdayUs && !usOpen && ((estMin >= 240 && estMin < 570) || (estMin > 960 && estMin <= 1200));

    const dotIn = $('#dotIn');
    const dotUs = $('#dotUs');
    if (dotIn) dotIn.className = 'mk-dot ' + (inOpen ? 'is-open' : '');
    if (dotUs) dotUs.className = 'mk-dot ' + (usOpen ? 'is-open' : usExt ? 'is-pre' : '');

    const sessIn = $('#sessIn b');
    const sessUs = $('#sessUs b');
    if (sessIn) {
      sessIn.textContent = inOpen ? 'OPEN' : 'CLOSED';
      sessIn.className = inOpen ? 'is-open' : 'is-closed';
    }
    if (sessUs) {
      sessUs.textContent = usOpen ? 'OPEN' : usExt ? 'EXT' : 'CLOSED';
      sessUs.className = usOpen ? 'is-open' : 'is-closed';
    }

    // FX / commodities: Sun 22:00 UTC → Fri 22:00 UTC
    const sessFx = $('#sessFx b');
    if (sessFx) {
      const wd = now.getUTCDay();
      const utcMin = now.getUTCHours() * 60 + now.getUTCMinutes();
      const fxOpen = (wd >= 1 && wd <= 4) || (wd === 0 && utcMin >= 1320) || (wd === 5 && utcMin < 1320);
      sessFx.textContent = fxOpen ? 'OPEN' : 'CLOSED';
      sessFx.className = fxOpen ? 'is-open' : 'is-closed';
    }

    const arIn = $('#arenaStatusIn');
    const arUs = $('#arenaStatusUs');
    if (arIn) {
      arIn.textContent = `IST ${istHM} · ${inOpen ? 'OPEN' : 'CLOSED'}`;
      arIn.classList.toggle('is-open', inOpen);
    }
    if (arUs) {
      arUs.textContent = `EST ${estHM} · ${usOpen ? 'OPEN' : usExt ? 'EXTENDED' : 'CLOSED'}`;
      arUs.classList.toggle('is-open', usOpen);
    }
  }
  updateClocks();
  setInterval(updateClocks, 1000);

  /* --------------------------------------------------------------------------
     03 — PIXEL SPARKLINE SVG BUILDER (crispEdges)
     -------------------------------------------------------------------------- */
  function buildPixelSparkSvg(points, isUp, w = 160, h = 34, duotone = false) {
    if (!points || points.length < 2) {
      return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">
        <line x1="0" y1="${h / 2}" x2="${w}" y2="${h / 2}" stroke="currentColor" stroke-opacity="0.2" stroke-dasharray="3 3"/>
      </svg>`;
    }
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < points.length; i++) {
      if (points[i] < min) min = points[i];
      if (points[i] > max) max = points[i];
    }
    const span = max - min || 1;
    const padY = 4;
    const usableH = h - padY * 2;
    const stepX = w / (points.length - 1);
    const stroke = duotone ? 'currentColor' : (isUp ? '#d7ff3e' : '#ff5c2b');
    const barFill = duotone ? 'currentColor' : (isUp ? 'rgba(215,255,62,0.16)' : 'rgba(255,92,43,0.16)');

    let stepPath = '';
    let rects = '';
    const barW = Math.max(2, Math.floor(stepX - 1));
    for (let i = 0; i < points.length; i++) {
      const x = Math.round(i * stepX);
      const norm = (points[i] - min) / span;
      const y = Math.round(h - padY - norm * usableH);
      if (i === 0) {
        stepPath += `M${x} ${y}`;
      } else {
        stepPath += ` H${x} V${y}`;
      }
      if (i % 2 === 0 || points.length <= 24) {
        const rh = Math.max(2, h - y);
        rects += `<rect x="${x}" y="${y}" width="${barW}" height="${rh}" fill="${barFill}" opacity="${duotone ? 0.22 : 1}"/>`;
      }
    }
    const lastY = Math.round(h - padY - ((points[points.length - 1] - min) / span) * usableH);
    return `<svg viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" shape-rendering="crispEdges" aria-hidden="true">
      ${rects}
      <path d="${stepPath}" fill="none" stroke="${stroke}" stroke-width="1.6"/>
      <rect x="${w - 4}" y="${clamp(lastY - 2, 0, h - 4)}" width="4" height="4" fill="${stroke}"/>
    </svg>`;
  }

  /* --------------------------------------------------------------------------
     04 — DOM BUILDERS (BUILT ONCE, THEN PATCHED IN-PLACE ON LIVE TICKS)
     -------------------------------------------------------------------------- */
  const tiltItems = [];
  const tableRows = new Map();
  // Cached live-patch targets: avoids ~2k querySelector calls/sec on every SSE frame.
  const uiRefs = new Map();
  const ribbonCells = [];

  function buildAllViews() {
    if (state.built) return;
    state.built = true;

    const allQuotes = state.order.map((id) => state.quotes.get(id)).filter(Boolean);

    // 1. Live Ticker Band
    buildTicker(allQuotes);

    // 2. Macro Spatial Cards (Commodities & Currencies)
    const commQuotes = allQuotes.filter((q) => q.cat === 'commodities');
    const fxQuotes = allQuotes.filter((q) => q.cat === 'currencies' && q.featured);

    const commGrid = $('#commoditiesGrid');
    const fxGrid = $('#currenciesGrid');
    if (commGrid) commGrid.innerHTML = commQuotes.map((q) => macroCardHTML(q, true)).join('');
    if (fxGrid) fxGrid.innerHTML = fxQuotes.map((q) => macroCardHTML(q, false)).join('');

    // Wire 3D spatial tilt physics + click-to-focus on macro cards
    $$('.mcard').forEach((card) => {
      const inner = $('.mcard-tilt', card);
      const item = { card, inner, rx: 0, ry: 0, trx: 0, try: 0, gx: 50, gy: 50, tgx: 50, tgy: 50, glow: 0, tglow: 0, lift: 0, tlift: 0 };
      tiltItems.push(item);

      card.addEventListener('pointermove', (e) => {
        if (!finePointer || reduced || state.motionPaused) return;
        const r = card.getBoundingClientRect();
        const px = clamp((e.clientX - r.left) / r.width, 0, 1);
        const py = clamp((e.clientY - r.top) / r.height, 0, 1);
        item.trx = (0.5 - py) * 7.5;
        item.try = (px - 0.5) * 9.0;
        item.tgx = px * 100;
        item.tgy = py * 100;
        item.tglow = 1;
        item.tlift = -4;
      });
      card.addEventListener('pointerleave', () => {
        item.trx = 0; item.try = 0; item.tglow = 0; item.tlift = 0;
      });
      card.addEventListener('click', () => selectAsset(card.dataset.id, true));
    });

    // 3. Twin Equity Arenas (India & USA)
    const inBench = allQuotes.filter((q) => q.cat === 'india' && q.bench);
    const inStocks = allQuotes.filter((q) => q.cat === 'india' && !q.bench);
    const usBench = allQuotes.filter((q) => q.cat === 'usa' && q.bench);
    const usStocks = allQuotes.filter((q) => q.cat === 'usa' && !q.bench);

    const tones = ['var(--acid)', 'var(--cyan)', 'var(--violet)', 'var(--ember)'];
    const ibg = $('#indiaBenchGrid');
    const ubg = $('#usaBenchGrid');
    const isg = $('#indiaStocksGrid');
    const usg = $('#usaStocksGrid');

    if (ibg) ibg.innerHTML = inBench.map((q, i) => duoCardHTML(q, tones[i % tones.length])).join('');
    if (ubg) ubg.innerHTML = usBench.map((q, i) => duoCardHTML(q, tones[i % tones.length])).join('');
    if (isg) isg.innerHTML = inStocks.map(stockTileHTML).join('');
    if (usg) usg.innerHTML = usStocks.map(stockTileHTML).join('');

    $$('.duo-card, .stile').forEach((btn) => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.id, true));
    });

    // 4. Complete Registry Table (with FLIP sort)
    const tbody = $('#marketTableBody');
    if (tbody) {
      tbody.innerHTML = allQuotes.map(tableRowHTML).join('');
      $$('tr', tbody).forEach((tr) => {
        tableRows.set(tr.dataset.id, tr);
        tr.addEventListener('click', () => selectAsset(tr.dataset.id, true));
      });
      sortTable(state.sortKey, false);
      buildUiRefs();
    }

    // 5. Refresh derived INR ribbon & breadth
    if (!state.quotes.has(state.selectedId)) state.selectedId = 'XAU';
    renderDerived();
    renderHeroHeader();
    highlightSelected();
    loadChart(state.selectedId, state.chartRange);
    window.dispatchEvent(new CustomEvent('pixl:select', {
      detail: { id: state.selectedId, quote: state.quotes.get(state.selectedId) },
    }));
  }

  function macroCardHTML(q, showParity) {
    const isUp = (q.changePct || 0) >= 0;
    const dirCls = isUp ? 'up' : 'down';
    return `<button class="mcard" type="button" data-id="${q.id}" data-cursor="CHART">
      <div class="mcard-tilt">
        <div class="mc-top">
          <div class="mc-id-wrap">
            <svg class="mc-ico" viewBox="0 0 16 16" aria-hidden="true"><use href="#px-${q.icon}"/></svg>
            <span class="mc-name">${q.name}</span>
          </div>
          <span class="mc-badge" data-m-src="${q.id}">${shortSource(q.source)}</span>
        </div>
        <div class="mc-price" data-m-price="${q.id}">${fmtPrice(q)}</div>
        <div class="mc-delta-row">
          <span class="${dirCls}" data-m-chg="${q.id}">${fmtSigned(q.changePct, 2, '%')}</span>
          <span class="mc-sub">${q.unit}</span>
        </div>
        <div class="mc-spark" data-m-spark="${q.id}">${buildPixelSparkSvg(q.spark, isUp, 180, 34, false)}</div>
        <div class="mc-foot">
          <span data-m-hl="${q.id}">L ${fmtNum(q.low, q.dp)} · H ${fmtNum(q.high, q.dp)}</span>
          ${showParity ? `<b data-m-parity="${q.id}"></b>` : `<span data-m-bbo="${q.id}">${q.symbol}</span>`}
        </div>
      </div>
    </button>`;
  }

  function duoCardHTML(q, tone) {
    const isUp = (q.changePct || 0) >= 0;
    const dirCls = isUp ? 'up' : 'down';
    return `<button class="duo-card" type="button" style="--tone:${tone}" data-id="${q.id}" data-cursor="CHART">
      <div class="duo-head">
        <span>${q.name}</span>
        <span data-d-src="${q.id}">${q.source || 'LIVE'}</span>
      </div>
      <div class="duo-val">
        <b data-d-price="${q.id}">${fmtNum(q.price, q.dp)}</b>
        <span class="delta ${dirCls}" data-d-chg="${q.id}">${fmtSigned(q.changePct, 2, '%')}</span>
      </div>
      <div class="duo-stage" data-d-spark="${q.id}">${buildPixelSparkSvg(q.spark, isUp, 220, 52, true)}</div>
    </button>`;
  }

  function stockTileHTML(q) {
    const isUp = (q.changePct || 0) >= 0;
    const dirCls = isUp ? 'up' : 'down';
    return `<button class="stile" type="button" data-id="${q.id}" data-cursor="CHART">
      <div class="stile-top">
        <span class="stile-sym">${q.name}</span>
        <span class="stile-chg ${dirCls}" data-s-chg="${q.id}">${fmtSigned(q.changePct, 2, '%')}</span>
      </div>
      <div class="stile-price" data-s-price="${q.id}">${fmtPrice(q)}</div>
      <div class="stile-spark" data-s-spark="${q.id}">${buildPixelSparkSvg(q.spark, isUp, 120, 22, false)}</div>
    </button>`;
  }

  function tableRowHTML(q) {
    const isUp = (q.changePct || 0) >= 0;
    const dirCls = isUp ? 'up' : 'down';
    const rp = rangePct(q);
    const sim = q.sim === true;
    const srcCls = sim ? 's-sim' : q.source === 'SWISSQUOTE BBO' ? 's-sq' : q.source === 'NSE DIRECT' ? 's-nse' : 's-live';
    const srcText = sim ? `SIM · ${q.state || 'CLOSE'}` : `${q.source || 'SYNC'} · ${q.state || 'LIVE'}`;
    return `<tr data-id="${q.id}" data-cat="${q.cat}" data-search="${(q.id + ' ' + q.name + ' ' + q.full + ' ' + q.symbol + ' ' + q.cat).toLowerCase()}">
      <td>
        <span class="td-asset">
          <svg class="px-ico-sm" viewBox="0 0 16 16" aria-hidden="true"><use href="#px-${q.icon}"/></svg>
          <span class="td-id">${q.name}</span>
          <span class="td-full">${q.symbol}</span>
          <span class="td-cat">${q.cat}</span>
        </span>
      </td>
      <td class="num" data-t-price>${fmtPrice(q)}</td>
      <td class="num ${dirCls}" data-t-chg>${fmtSigned(q.change, q.dp)}</td>
      <td class="num ${dirCls}" data-t-pct>${fmtSigned(q.changePct, 2, '%')}</td>
      <td>
        <div class="mini-range">
          <span data-t-lo>${fmtNum(q.low, q.dp)}</span>
          <div class="mini-range-bar"><i data-t-pin style="left:${rp.toFixed(1)}%"></i></div>
          <span data-t-hi>${fmtNum(q.high, q.dp)}</span>
        </div>
      </td>
      <td><span class="state-pill ${srcCls}" data-t-src${sim ? ' title="Simulated tape for a closed session — not real prices"' : ''}><i></i>${srcText}</span></td>
    </tr>`;
  }

  /* --------------------------------------------------------------------------
     05 — VELOCITY-REACTIVE PIXEL TICKER TAPE
     -------------------------------------------------------------------------- */
  const ticker = { track: $('#tickerTrack'), x: 0, width: 1, hovered: false, base: 54 };

  function buildTicker(quotes) {
    if (!ticker.track) return;
    const itemsHTML = quotes.map((q) => {
      const isUp = (q.changePct || 0) >= 0;
      return `<button class="tick-item" type="button" data-tick-id="${q.id}" data-cursor="CHART">
        <span class="tk-n">${q.name}</span>
        <span class="tk-v" data-tv="${q.id}">${fmtPrice(q)}</span>
        <span class="tk-d ${isUp ? 'up' : 'down'}" data-td="${q.id}">${fmtSigned(q.changePct, 2, '%')}</span>
      </button>`;
    }).join('');
    ticker.track.innerHTML = `<div class="ticker-seq">${itemsHTML}</div><div class="ticker-seq" aria-hidden="true" inert>${itemsHTML}</div>`;
    measureTicker();

    $$('.tick-item', ticker.track).forEach((btn) => {
      btn.addEventListener('click', () => selectAsset(btn.dataset.tickId, true));
    });
    const win = $('#tickerWindow');
    if (win) {
      win.addEventListener('pointerenter', () => { ticker.hovered = true; });
      win.addEventListener('pointerleave', () => { ticker.hovered = false; });
    }
  }

  function measureTicker() {
    if (!ticker.track) return;
    const firstSeq = $('.ticker-seq', ticker.track);
    if (firstSeq) ticker.width = Math.max(1, firstSeq.getBoundingClientRect().width);
  }

  /* --------------------------------------------------------------------------
     06 — INCREMENTAL IN-PLACE TICK PATCHER (ZERO LAYOUT THRASH)
     -------------------------------------------------------------------------- */
  function flashEl(el, cls) {
    if (!el || reduced) return;
    el.classList.remove('flash-up', 'flash-down', 'up-flash', 'down-flash');
    void el.offsetWidth;
    el.classList.add(cls);
    clearTimeout(el._ft);
    el._ft = setTimeout(() => el.classList.remove(cls), 580);
  }

  function buildUiRefs() {
    uiRefs.clear();
    state.order.forEach((id) => {
      const tr = tableRows.get(id) || null;
      const mp = $('[data-m-price="' + id + '"]');
      uiRefs.set(id, {
        tv: $$('[data-tv="' + id + '"]'),
        td: $$('[data-td="' + id + '"]'),
        mp,
        mcard: mp ? mp.closest('.mcard') : null,
        mchg: $('[data-m-chg="' + id + '"]'),
        msrc: $('[data-m-src="' + id + '"]'),
        mhl: $('[data-m-hl="' + id + '"]'),
        mspark: $('[data-m-spark="' + id + '"]'),
        dp: $('[data-d-price="' + id + '"]'),
        dchg: $('[data-d-chg="' + id + '"]'),
        dsrc: $('[data-d-src="' + id + '"]'),
        dspark: $('[data-d-spark="' + id + '"]'),
        sp: $('[data-s-price="' + id + '"]'),
        schg: $('[data-s-chg="' + id + '"]'),
        tr,
        tp: tr ? $('[data-t-price]', tr) : null,
        tc: tr ? $('[data-t-chg]', tr) : null,
        tpct: tr ? $('[data-t-pct]', tr) : null,
        tlo: tr ? $('[data-t-lo]', tr) : null,
        thi: tr ? $('[data-t-hi]', tr) : null,
        tpin: tr ? $('[data-t-pin]', tr) : null,
        tsrc: tr ? $('[data-t-src]', tr) : null,
        mSparkAt: 0, dSparkAt: 0,
        mSparkSig: '', dSparkSig: '',
        srcText: '',
      });
    });
  }

  function patchAssetUI(q, prevPrice) {
    const ref = uiRefs.get(q.id);
    if (!ref) return;
    const isUp = (q.changePct || 0) >= 0;
    const dirCls = isUp ? 'up' : 'down';
    const movedUp = prevPrice !== null && q.price !== null ? q.price >= prevPrice : isUp;
    const didMove = prevPrice !== null && q.price !== null && Math.abs(q.price - prevPrice) > 1e-9;

    // 1. Ticker tape items (both duplicates)
    ref.tv.forEach((el) => { el.textContent = fmtPrice(q); });
    ref.td.forEach((el) => {
      el.textContent = fmtSigned(q.changePct, 2, '%');
      el.className = `tk-d ${dirCls}`;
    });

    // 2. Macro spatial card
    if (ref.mp) {
      ref.mp.textContent = fmtPrice(q);
      if (didMove) flashEl(ref.mp, movedUp ? 'flash-up' : 'flash-down');
      if (ref.mcard && didMove && !reduced) {
        ref.mcard.classList.remove('tick-up', 'tick-down');
        ref.mcard.classList.add(movedUp ? 'tick-up' : 'tick-down');
        clearTimeout(ref.mcard._tt);
        ref.mcard._tt = setTimeout(() => ref.mcard.classList.remove('tick-up', 'tick-down'), 550);
      }
    }
    if (ref.mchg) { ref.mchg.textContent = fmtSigned(q.changePct, 2, '%'); ref.mchg.className = dirCls; }
    if (ref.msrc) ref.msrc.textContent = shortSource(q.source);
    if (ref.mhl) ref.mhl.textContent = `L ${fmtNum(q.low, q.dp)} · H ${fmtNum(q.high, q.dp)}`;

    // 3. Duotone benchmark card
    if (ref.dp) ref.dp.textContent = fmtNum(q.price, q.dp);
    if (ref.dchg) { ref.dchg.textContent = fmtSigned(q.changePct, 2, '%'); ref.dchg.className = `delta ${dirCls}`; }
    if (ref.dsrc) ref.dsrc.textContent = q.source || 'LIVE';

    // 4. Stock tile
    if (ref.sp) ref.sp.textContent = fmtPrice(q);
    if (ref.schg) { ref.schg.textContent = fmtSigned(q.changePct, 2, '%'); ref.schg.className = `stile-chg ${dirCls}`; }

    // Sparklines are decorative: rebuild at most ~1.2fps, plus instantly on direction flip.
    const nowMs = performance.now();
    const sparkSig = q.spark && q.spark.length ? `${q.spark.length}:${q.spark[q.spark.length - 1]}:${isUp ? 1 : 0}` : '';
    if (ref.mspark && q.spark && q.spark.length > 1 &&
        sparkSig !== ref.mSparkSig &&
        (nowMs - ref.mSparkAt > 800 || ref.mSparkSig.slice(-1) !== (isUp ? '1' : '0'))) {
      ref.mspark.innerHTML = buildPixelSparkSvg(q.spark, isUp, 180, 34, false);
      ref.mSparkAt = nowMs; ref.mSparkSig = sparkSig;
    }
    if (ref.dspark && q.spark && q.spark.length > 1 &&
        sparkSig !== ref.dSparkSig &&
        (nowMs - ref.dSparkAt > 800 || ref.dSparkSig.slice(-1) !== (isUp ? '1' : '0'))) {
      ref.dspark.innerHTML = buildPixelSparkSvg(q.spark, isUp, 220, 52, true);
      ref.dSparkAt = nowMs; ref.dSparkSig = sparkSig;
    }

    // 5. Table row
    if (ref.tr) {
      if (ref.tp) {
        ref.tp.textContent = fmtPrice(q);
        if (didMove) flashEl(ref.tp, movedUp ? 'up-flash' : 'down-flash');
      }
      if (ref.tc) { ref.tc.textContent = fmtSigned(q.change, q.dp); ref.tc.className = `num ${dirCls}`; }
      if (ref.tpct) { ref.tpct.textContent = fmtSigned(q.changePct, 2, '%'); ref.tpct.className = `num ${dirCls}`; }
      if (ref.tlo) ref.tlo.textContent = fmtNum(q.low, q.dp);
      if (ref.thi) ref.thi.textContent = fmtNum(q.high, q.dp);
      if (ref.tpin) ref.tpin.style.left = `${rangePct(q).toFixed(1)}%`;
      if (ref.tsrc) {
        const sim = q.sim === true;
        const nextSrc = sim ? `SIM · ${q.state || 'CLOSE'}` : `${q.source || 'SYNC'} · ${q.state || 'LIVE'}`;
        if (ref.srcText !== nextSrc) {
          ref.srcText = nextSrc;
          const srcCls = sim ? 's-sim' : q.source === 'SWISSQUOTE BBO' ? 's-sq' : q.source === 'NSE DIRECT' ? 's-nse' : 's-live';
          ref.tsrc.className = `state-pill ${srcCls}`;
          ref.tsrc.innerHTML = `<i></i>${nextSrc}`;
          if (sim) ref.tsrc.title = 'Simulated tape for a closed session — not real prices';
          else ref.tsrc.removeAttribute('title');
        }
      }
    }

    // 6. Hero focal asset + live chart append
    if (q.id === state.selectedId) {
      renderHeroHeader(didMove, movedUp);
      appendLivePointToChart(q);
    }
  }

  function renderDerived() {
    const d = state.derived || {};

    // Card inline INR parity tags
    const pXau = $('[data-m-parity="XAU"]');
    const pXag = $('[data-m-parity="XAG"]');
    const pWti = $('[data-m-parity="WTI"]');
    const pBr = $('[data-m-parity="BRENT"]');
    if (pXau && d.goldInr10g) pXau.textContent = `${fmtInr(d.goldInr10g, 0)}/10g`;
    if (pXag && d.silverInr1kg) pXag.textContent = `${fmtInr(d.silverInr1kg, 0)}/kg`;
    if (pWti && d.wtiInrBbl) pWti.textContent = `${fmtInr(d.wtiInrBbl, 0)}/bbl`;
    if (pBr && d.goldSilverRatio) pBr.textContent = `Au/Ag ${d.goldSilverRatio}×`;

    // INR Parity Ribbon (built once, text-patched thereafter)
    const ribbon = $('#inrRibbon');
    if (ribbon) {
      const cells = [
        { k: 'GOLD 24K / 10G', v: d.goldInr10g ? fmtInr(d.goldInr10g, 0) : '—', gold: true },
        { k: 'SILVER / 1KG', v: d.silverInr1kg ? fmtInr(d.silverInr1kg, 0) : '—', gold: true },
        { k: '1 USD → INR', v: d.usdInr ? `₹${fmtNum(d.usdInr, 3)}` : '—' },
        { k: '1 EUR → INR', v: d.eurInr ? `₹${fmtNum(d.eurInr, 3)}` : '—' },
        { k: '1 GBP → INR', v: d.gbpInr ? `₹${fmtNum(d.gbpInr, 3)}` : '—' },
        { k: '100 JPY → INR', v: d.jpy100Inr ? `₹${fmtNum(d.jpy100Inr, 3)}` : '—' },
        { k: 'AU / AG RATIO', v: d.goldSilverRatio ? `${d.goldSilverRatio}×` : '—' },
      ];
      if (!ribbonCells.length) {
        ribbon.innerHTML = cells.map((c) => `<div class="inr-cell${c.gold ? ' is-gold' : ''}"><span>${c.k}</span><b></b></div>`).join('');
        ribbon.querySelectorAll('b').forEach((el) => ribbonCells.push(el));
      }
      cells.forEach((c, i) => {
        const el = ribbonCells[i];
        if (el && el.textContent !== c.v) el.textContent = c.v;
      });
    }
  }

  function anySessionLive() {
    for (const q of state.quotes.values()) if (q.state === 'LIVE') return true;
    return false;
  }

  function anyTradfiLive() {
    for (const q of state.quotes.values()) {
      if (q.cat === 'crypto') continue;
      if (q.state === 'LIVE' || q.state === 'PRE' || q.state === 'POST' || q.state === 'EXT') return true;
    }
    return false;
  }

  function updateMarketMode() {
    const label = $('#tickerLabel');
    if (!label) return;
    const simTape = state.simOn && !anyTradfiLive();
    label.textContent = simTape ? 'SIM TAPE' : anySessionLive() ? 'LIVE TAPE' : 'LAST CLOSE';
    label.classList.toggle('is-sim', simTape);
  }

  /* --------------------------------------------------------------------------
     08 — HERO HEADER & ASSET SELECTION
     -------------------------------------------------------------------------- */
  function renderHeroHeader(didMove = false, movedUp = true) {
    const q = state.quotes.get(state.selectedId);
    if (!q) return;
    const isUp = (q.changePct || 0) >= 0;

    $('#heroCat').textContent = `${q.cat.toUpperCase()} // ${q.sub.toUpperCase()}`;
    $('#heroFull').textContent = q.full;
    $('#heroSym').textContent = q.symbol;
    $('#heroIcon').innerHTML = `<use href="#px-${q.icon}"/>`;

    const nameEl = $('#heroName');
    if (nameEl && nameEl.textContent !== q.name) {
      nameEl.textContent = q.name;
      nameEl.setAttribute('data-text', q.name);
      if (!reduced) {
        nameEl.classList.add('on');
        clearTimeout(nameEl._gt);
        nameEl._gt = setTimeout(() => nameEl.classList.remove('on'), 380);
      }
    }

    const badge = $('#heroStateBadge');
    if (badge) {
      const sim = q.sim === true;
      badge.textContent = sim ? 'SIM' : `${q.source || 'LIVE'} · ${q.state || 'LIVE'}`;
      badge.classList.toggle('is-sim', sim);
      badge.classList.toggle('is-closed', !sim && q.state === 'CLOSED');
      if (sim) badge.title = 'Simulated tape for a closed session — not real prices';
      else badge.removeAttribute('title');
    }

    const priceEl = $('#heroPrice');
    if (priceEl) {
      priceEl.textContent = fmtPrice(q);
      if (didMove) flashEl(priceEl, movedUp ? 'flash-up' : 'flash-down');
    }
    $('#heroUnit').textContent = q.unit;

    const deltaEl = $('#heroDelta');
    if (deltaEl) {
      const sign = isUp ? '▲' : '▼';
      deltaEl.textContent = `${sign} ${Math.abs(q.change || 0).toFixed(q.dp)} (${Math.abs(q.changePct || 0).toFixed(2)}%)`;
      deltaEl.className = `ht-delta ${isUp ? 'up' : 'down'}`;
    }

    // INR Parity / Spread strip
    const d = state.derived || {};
    const parityVal = $('#heroParityVal');
    const spreadVal = $('#heroSpreadVal');
    if (parityVal) {
      if (q.id === 'XAU' && d.goldInr10g) parityVal.textContent = `${fmtInr(d.goldInr10g, 0)} per 10g (24K Spot Parity)`;
      else if (q.id === 'XAG' && d.silverInr1kg) parityVal.textContent = `${fmtInr(d.silverInr1kg, 0)} per 1kg (Spot Parity)`;
      else if (q.id === 'WTI' && d.wtiInrBbl) parityVal.textContent = `${fmtInr(d.wtiInrBbl, 0)} per barrel`;
      else if (q.currency === 'USD' && q.price && d.usdInr && q.sub !== 'index' && q.sub !== 'vol') {
        parityVal.textContent = `${fmtInr(q.price * d.usdInr, 2)} equivalent`;
      } else if (q.currency === 'INR' && q.price && d.usdInr && q.sub === 'equity') {
        parityVal.textContent = `$${fmtNum(q.price / d.usdInr, 2)} USD equivalent`;
      } else {
        parityVal.textContent = `${q.full} · ${q.currency}`;
      }
    }
    if (spreadVal) {
      if (q.bid && q.ask) {
        spreadVal.textContent = `BID ${fmtNum(q.bid, q.dp)} / ASK ${fmtNum(q.ask, q.dp)}`;
      } else if (q.volume) {
        spreadVal.textContent = `VOL ${Number(q.volume).toLocaleString('en-US')}`;
      } else {
        spreadVal.textContent = `SOURCE: ${q.source || 'DIRECT'}`;
      }
    }

    $('#hcPrev').textContent = fmtNum(q.prevClose, q.dp);
    $('#hcHigh').textContent = fmtNum(q.high, q.dp);
    $('#hcLow').textContent = fmtNum(q.low, q.dp);
    const rp = rangePct(q);
    $('#hcRangeFill').style.width = `${rp.toFixed(1)}%`;
    $('#hcRangePin').style.left = `${rp.toFixed(1)}%`;

    $('#scopeTag').textContent = q.id;
  }

  function highlightSelected() {
    $$('.qpill').forEach((b) => {
      const on = b.dataset.focus === state.selectedId;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    $$('.mcard, .duo-card, .stile').forEach((el) => {
      el.classList.toggle('is-selected', el.dataset.id === state.selectedId);
    });
    tableRows.forEach((tr, id) => tr.classList.toggle('is-selected', id === state.selectedId));
  }

  function selectAsset(id, scrollTop = false) {
    if (!state.quotes.has(id)) return;
    const changed = state.selectedId !== id;
    state.selectedId = id;
    state.chartHoverIdx = -1;
    savePrefs();
    renderHeroHeader();
    highlightSelected();
    if (changed || !state.chartData) {
      loadChart(id, state.chartRange);
    }
    if (scrollTop) {
      $('#scope-sec')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    window.dispatchEvent(new CustomEvent('pixl:select', {
      detail: { id: state.selectedId, quote: state.quotes.get(state.selectedId) },
    }));
  }

  $$('.qpill').forEach((btn) => {
    btn.addEventListener('click', () => {
      playSfx('click');
      selectAsset(btn.dataset.focus, false);
    });
  });

  /* --------------------------------------------------------------------------
     09 — HERO INTERACTIVE PIXEL CANVAS CHART (PIXEL / CANDLE / WAVE)
     -------------------------------------------------------------------------- */
  const chartCanvas = $('#heroChart');
  const chartCtx = chartCanvas ? chartCanvas.getContext('2d') : null;
  const chartBox = { w: 0, h: 0, dpr: 1 };

  async function loadChart(id, range) {
    try {
      const r = await fetch(`/api/chart/${encodeURIComponent(id)}?range=${encodeURIComponent(range)}`);
      if (!r.ok) return;
      const data = await r.json();
      if (state.selectedId !== id || state.chartRange !== range) return;
      state.chartData = data;
      state.chartDirty = true;
      const barsEl = $('#scopeFootBars');
      if (barsEl) barsEl.textContent = `BARS: ${(data.bars || []).length} · ${range.toUpperCase()}`;
    } catch {
      // keep existing bars cleanly
    }
  }

  function appendLivePointToChart(q) {
    if (!state.chartData || state.chartRange !== '1d' || q.price == null) return;
    const bars = state.chartData.bars;
    if (!bars || !bars.length) return;
    const last = bars[bars.length - 1];
    const nowMs = q.ts || Date.now();
    if (nowMs - last.t > 120_000) {
      bars.push({ t: nowMs, o: last.c, h: q.price, l: q.price, c: q.price, v: 0 });
      if (bars.length > 200) bars.shift();
    } else {
      last.c = q.price;
      if (q.price > last.h) last.h = q.price;
      if (q.price < last.l) last.l = q.price;
    }
    state.chartDirty = true;
  }

  function fitChart() {
    if (!chartCanvas || !chartCanvas.parentElement) return;
    const r = chartCanvas.parentElement.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(r.width), h = Math.round(r.height);
    if (w === chartBox.w && h === chartBox.h && dpr === chartBox.dpr) return;
    chartBox.w = w; chartBox.h = h; chartBox.dpr = dpr;
    chartCanvas.width = Math.round(w * dpr);
    chartCanvas.height = Math.round(h * dpr);
    state.chartDirty = true;
  }

  function drawHeroChart(now) {
    if (!chartCtx || !chartBox.w || !chartBox.h) return;
    const ctx = chartCtx;
    const w = chartBox.w, h = chartBox.h;
    ctx.setTransform(chartBox.dpr, 0, 0, chartBox.dpr, 0, 0);

    // Obsidian canvas background
    ctx.fillStyle = '#07070e';
    ctx.fillRect(0, 0, w, h);

    // Subtle 20px architectural pixel grid
    ctx.strokeStyle = 'rgba(244,241,234,0.045)';
    ctx.lineWidth = 1;
    const gxCols = 12, gyRows = 4;
    for (let i = 1; i < gxCols; i++) {
      const x = Math.round((w * i) / gxCols) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (let j = 1; j < gyRows; j++) {
      const y = Math.round((h * j) / gyRows) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    const q = state.quotes.get(state.selectedId);
    const bars = (state.chartData && state.chartData.bars) || [];
    if (!bars.length) {
      ctx.fillStyle = 'rgba(244,241,234,0.35)';
      ctx.font = '11px "JetBrains Mono", monospace';
      ctx.fillText('AWAITING LIVE SERIES…', 18, h / 2);
      return;
    }

    const dp = q ? q.dp : 2;
    const padL = 62, padR = 16, padT = 18, padB = 28;
    const plotW = Math.max(10, w - padL - padR);
    const plotH = Math.max(10, h - padT - padB);

    let minP = Infinity, maxP = -Infinity, maxV = 1;
    for (let i = 0; i < bars.length; i++) {
      if (bars[i].l < minP) minP = bars[i].l;
      if (bars[i].h > maxP) maxP = bars[i].h;
      if ((bars[i].v || 0) > maxV) maxV = bars[i].v;
    }
    const prevClose = (state.chartData && state.chartData.prevClose) || (q && q.prevClose) || bars[0].o;
    if (prevClose && state.chartRange === '1d') {
      minP = Math.min(minP, prevClose);
      maxP = Math.max(maxP, prevClose);
    }
    const padSpan = (maxP - minP) * 0.08 || Math.abs(maxP) * 0.005 || 1;
    minP -= padSpan;
    maxP += padSpan;
    const span = maxP - minP;

    const toX = (i) => padL + (bars.length > 1 ? (i / (bars.length - 1)) * plotW : plotW / 2);
    const toY = (p) => padT + (1 - (p - minP) / span) * plotH;

    // Update axis overlays
    $('#axisMax').textContent = fmtNum(maxP, dp);
    $('#axisMid').textContent = fmtNum((maxP + minP) / 2, dp);
    $('#axisMin').textContent = fmtNum(minP, dp);

    // Previous close reference dashed line
    if (prevClose >= minP && prevClose <= maxP) {
      const py = Math.round(toY(prevClose)) + 0.5;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(244,241,234,0.22)';
      ctx.beginPath(); ctx.moveTo(padL, py); ctx.lineTo(w - padR, py); ctx.stroke();
      ctx.setLineDash([]);
    }

    // Bottom pixel volume bars
    const volH = 22;
    const barStep = plotW / Math.max(1, bars.length);
    for (let i = 0; i < bars.length; i++) {
      const v = bars[i].v || 0;
      if (v <= 0) continue;
      const vh = Math.max(2, Math.round((v / maxV) * volH));
      const x = Math.round(toX(i));
      const upBar = bars[i].c >= bars[i].o;
      ctx.fillStyle = upBar ? 'rgba(215,255,62,0.16)' : 'rgba(255,92,43,0.16)';
      ctx.fillRect(x - 1, h - vh - 2, Math.max(2, Math.floor(barStep * 0.6)), vh);
    }

    const isUp = bars[bars.length - 1].c >= prevClose;
    const mainColor = isUp ? '#d7ff3e' : '#ff5c2b';
    const ditherColor = isUp ? 'rgba(215,255,62,0.14)' : 'rgba(255,92,43,0.14)';

    if (state.chartStyle === 'candle') {
      const cw = Math.max(3, Math.min(10, Math.floor(barStep * 0.68)));
      for (let i = 0; i < bars.length; i++) {
        const b = bars[i];
        const x = Math.round(toX(i));
        const yo = Math.round(toY(b.o));
        const yc = Math.round(toY(b.c));
        const yh = Math.round(toY(b.h));
        const yl = Math.round(toY(b.l));
        const col = b.c >= b.o ? '#d7ff3e' : '#ff5c2b';
        ctx.fillStyle = col;
        // 1px crisp pixel wick
        ctx.fillRect(x, yh, 1, Math.max(1, yl - yh));
        // candle body
        const top = Math.min(yo, yc);
        const bh = Math.max(2, Math.abs(yc - yo));
        ctx.fillRect(x - Math.floor(cw / 2), top, cw, bh);
      }
    } else if (state.chartStyle === 'wave') {
      // Dual-trace oscilloscope style
      ctx.beginPath();
      for (let i = 0; i < bars.length; i++) {
        const x = toX(i) - 4;
        const y = toY(bars[i].c) + 5;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = 'rgba(123,92,255,0.52)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      ctx.beginPath();
      for (let i = 0; i < bars.length; i++) {
        const x = toX(i);
        const y = toY(bars[i].c);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      // PIXEL mode: quantized stepped pixel trajectory + pixel-block dither matrix under curve
      const qStep = 4;
      const quant = (v) => Math.round(v / qStep) * qStep;

      // Dithered pixel matrix beneath curve
      ctx.fillStyle = ditherColor;
      for (let i = 0; i < bars.length; i++) {
        const x = quant(toX(i));
        const y = quant(toY(bars[i].c));
        for (let py = y + 4; py < h - padB; py += 6) {
          if (((x + py) >> 2) % 2 === 0) {
            ctx.fillRect(x, py, 3, 3);
          }
        }
      }

      // Stepped pixel line
      ctx.beginPath();
      let px0 = quant(toX(0)), py0 = quant(toY(bars[0].c));
      ctx.moveTo(px0, py0);
      for (let i = 1; i < bars.length; i++) {
        const nx = quant(toX(i));
        const ny = quant(toY(bars[i].c));
        ctx.lineTo(nx, py0);
        ctx.lineTo(nx, ny);
        px0 = nx; py0 = ny;
      }
      ctx.strokeStyle = mainColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Live blinking pixel lead head
    const lastBar = bars[bars.length - 1];
    const lx = Math.round(toX(bars.length - 1));
    const ly = Math.round(toY(lastBar.c));
    const pulse = reduced ? 1 : (Math.sin(now / 260) > -0.2 ? 1 : 0.35);
    ctx.fillStyle = mainColor;
    ctx.globalAlpha = pulse;
    ctx.fillRect(lx - 3, ly - 3, 6, 6);
    ctx.strokeStyle = mainColor;
    ctx.lineWidth = 1;
    ctx.strokeRect(lx - 6.5, ly - 6.5, 13, 13);
    ctx.globalAlpha = 1;

    // Interactive Crosshair
    if (state.chartHoverIdx >= 0 && state.chartHoverIdx < bars.length) {
      const idx = state.chartHoverIdx;
      const b = bars[idx];
      const cx = Math.round(toX(idx)) + 0.5;
      const cy = Math.round(toY(b.c)) + 0.5;

      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(244,241,234,0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padT); ctx.lineTo(cx, h - padB);
      ctx.moveTo(padL, cy); ctx.lineTo(w - padR, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#f4f1ea';
      ctx.fillRect(cx - 3.5, cy - 3.5, 7, 7);

      const tip = $('#chartTip');
      if (tip) {
        const dt = new Date(b.t);
        const timeStr = state.chartRange === '1d'
          ? `${pad(dt.getHours())}:${pad(dt.getMinutes())} LOCAL`
          : `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
        const diffPct = prevClose ? ((b.c - prevClose) / prevClose) * 100 : 0;
        $('#ctTime').textContent = timeStr;
        $('#ctVal').textContent = `${fmtNum(b.c, dp)} (${fmtSigned(diffPct, 2, '%')})`;
        $('#ctSub').textContent = `O ${fmtNum(b.o, dp)} · H ${fmtNum(b.h, dp)} · L ${fmtNum(b.l, dp)}`;
        tip.classList.add('is-on');
      }
    } else {
      const tip = $('#chartTip');
      if (tip) tip.classList.remove('is-on');
    }
  }

  // Scope range & style buttons + hover crosshair
  $$('[data-range]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playSfx('click');
      state.chartRange = btn.dataset.range;
      savePrefs();
      $$('[data-range]').forEach((b) => b.classList.toggle('is-on', b === btn));
      loadChart(state.selectedId, state.chartRange);
    });
  });

  $$('[data-chart-style]').forEach((btn) => {
    btn.addEventListener('click', () => {
      playSfx('click');
      state.chartStyle = btn.dataset.chartStyle;
      savePrefs();
      $$('[data-chart-style]').forEach((b) => b.classList.toggle('is-on', b === btn));
      state.chartDirty = true;
    });
  });

  const scopeScreen = $('#scopeScreen');
  if (scopeScreen) {
    scopeScreen.addEventListener('pointermove', (e) => {
      const bars = (state.chartData && state.chartData.bars) || [];
      if (!bars.length) return;
      const r = scopeScreen.getBoundingClientRect();
      const padL = 62, padR = 16;
      const plotW = Math.max(10, r.width - padL - padR);
      const frac = clamp((e.clientX - r.left - padL) / plotW, 0, 1);
      state.chartHoverIdx = Math.round(frac * (bars.length - 1));
      state.chartDirty = true;
    });
    scopeScreen.addEventListener('pointerleave', () => {
      state.chartHoverIdx = -1;
      state.chartDirty = true;
    });
  }

  /* --------------------------------------------------------------------------
     10 — FLIP ANIMATED TABLE SORT + CATEGORY FILTER + SEARCH
     -------------------------------------------------------------------------- */
  function sortValue(q, key) {
    if (!q) return 0;
    if (key === 'name') return q.name;
    if (key === 'source') return `${q.source || ''}-${q.state || ''}`;
    if (key === 'rangePos') return rangePct(q);
    return q[key] ?? -Infinity;
  }

  function applyTableFilter() {
    const query = state.searchQuery.trim().toLowerCase();
    tableRows.forEach((tr) => {
      const catOk = state.filterCat === 'all' || tr.dataset.cat === state.filterCat;
      const txtOk = !query || tr.dataset.search.includes(query);
      tr.classList.toggle('is-hidden', !(catOk && txtOk));
    });
  }

  function sortTable(key, toggle = true) {
    if (toggle) {
      if (state.sortKey === key) state.sortDir *= -1;
      else { state.sortKey = key; state.sortDir = key === 'name' || key === 'source' ? 1 : -1; }
    }
    const tbody = $('#marketTableBody');
    if (!tbody) return;

    const rows = $$('tr', tbody);
    const first = new Map();
    rows.forEach((r) => first.set(r, r.getBoundingClientRect().top));

    rows.sort((a, b) => {
      const av = sortValue(state.quotes.get(a.dataset.id), state.sortKey);
      const bv = sortValue(state.quotes.get(b.dataset.id), state.sortKey);
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * state.sortDir;
      return String(av).localeCompare(String(bv)) * state.sortDir;
    });
    rows.forEach((r) => tbody.appendChild(r));

    if (!reduced && toggle) {
      rows.forEach((r) => {
        if (r.classList.contains('is-hidden')) return;
        const dy = first.get(r) - r.getBoundingClientRect().top;
        if (Math.abs(dy) > 1) {
          r.animate(
            [{ transform: `translateY(${dy}px)` }, { transform: 'translateY(0px)' }],
            { duration: 460, easing: 'cubic-bezier(.22,1,.36,1)' }
          );
        }
      });
    }

    $$('#marketTable th').forEach((th) => {
      const btn = $('[data-sort]', th);
      if (!btn) return;
      const active = btn.dataset.sort === state.sortKey;
      th.setAttribute('aria-sort', active ? (state.sortDir === 1 ? 'ascending' : 'descending') : 'none');
      const ind = $('.sort-ind', btn);
      if (ind) ind.textContent = active ? (state.sortDir === 1 ? '↑' : '↓') : '↕';
    });
  }

  $$('[data-sort]').forEach((btn) => btn.addEventListener('click', () => {
    playSfx('click');
    sortTable(btn.dataset.sort, true);
  }));
  $$('.ftab').forEach((tab) => {
    tab.addEventListener('click', () => {
      playSfx('click');
      state.filterCat = tab.dataset.cat;
      $$('.ftab').forEach((t) => {
        t.classList.toggle('is-on', t === tab);
        t.setAttribute('aria-selected', String(t === tab));
      });
      applyTableFilter();
    });
  });

  const tableSearch = $('#tableSearch');
  if (tableSearch) {
    tableSearch.addEventListener('input', () => {
      state.searchQuery = tableSearch.value;
      applyTableFilter();
    });
  }

  const feedBtn = $('#feedBtn');
  if (feedBtn) {
    feedBtn.addEventListener('click', () => {
      state.feedPaused = !state.feedPaused;
      feedBtn.setAttribute('aria-pressed', String(state.feedPaused));
      $('#feedLabel').textContent = state.feedPaused ? 'Feed paused' : 'SSE stream';
      showToast(state.feedPaused ? 'LIVE STREAM PAUSED' : 'LIVE STREAM RESUMED');
    });
  }

  const forceRefreshBtn = $('#forceRefreshBtn');
  if (forceRefreshBtn) {
    forceRefreshBtn.addEventListener('click', forceSyncNow);
  }

  async function forceSyncNow() {
    showToast('SYNCING ALL DIRECT FEEDS…');
    try {
      const r = await fetch('/api/refresh', { method: 'POST' });
      if (r.ok) {
        const snap = await r.json();
        handleSnapshot(snap);
        showToast('ALL 72 INSTRUMENTS SYNCED');
      }
    } catch {
      showToast('SYNC FAILED — RETRYING SSE');
    }
  }

  /* --------------------------------------------------------------------------
     12 — SPATIAL ⌘K COMMAND PALETTE
     -------------------------------------------------------------------------- */
  const paletteEl = $('#palette');
  const paletteInput = $('#paletteInput');
  const paletteResults = $('#paletteResults');
  let paletteActiveIdx = 0;
  let paletteItems = [];

  function systemCommands() {
    return [
      { type: 'cmd', tag: 'AUDIO', title: state.sfxOn ? 'Mute 8-Bit Terminal Micro-SFX' : 'Enable 8-Bit Terminal Micro-SFX', meta: state.sfxOn ? 'SFX ON' : 'SFX OFF', run: toggleSfx },
      { type: 'cmd', tag: 'CHART', title: 'Switch Hero Chart → PIXEL Mode', meta: 'STEPPED LED', run: () => setChartStyle('pixel') },
      { type: 'cmd', tag: 'CHART', title: 'Switch Hero Chart → CANDLESTICK Mode', meta: 'OHLC BARS', run: () => setChartStyle('candle') },
      { type: 'cmd', tag: 'CHART', title: 'Switch Hero Chart → WAVE Oscilloscope', meta: 'DUAL TRACE', run: () => setChartStyle('wave') },
      { type: 'cmd', tag: 'VISUAL', title: state.crtOn ? 'Disable CRT Scanlines & Grain' : 'Enable CRT Scanlines & Grain', meta: 'DISPLAY', run: toggleCRT },
      { type: 'cmd', tag: 'MOTION', title: state.motionPaused ? 'Resume Ambient Animations' : 'Pause Ambient Animations', meta: 'PERF', run: toggleMotion },
      { type: 'cmd', tag: 'TELEMETRY', title: state.perfOpen ? 'Hide Performance & Feed HUD' : 'Show Performance & Feed HUD', meta: 'FPS / SSE', run: togglePerfHud },
      { type: 'cmd', tag: 'TAPE', title: 'Toggle Simulated Closed-Market Tape', meta: state.simOn ? 'SIM ON' : 'SIM OFF', run: toggleSim },
      { type: 'cmd', tag: 'STREAM', title: 'Force Sync All 5 Upstream Feeds', meta: 'REFRESH', run: forceSyncNow },
    ];
  }

  function setChartStyle(style) {
    state.chartStyle = style;
    savePrefs();
    $$('[data-chart-style]').forEach((b) => b.classList.toggle('is-on', b.dataset.chartStyle === style));
    state.chartDirty = true;
    playSfx('click');
    showToast(`CHART MODE → ${style.toUpperCase()}`);
  }

  function toggleCRT() {
    state.crtOn = !state.crtOn;
    document.documentElement.classList.toggle('crt-off', !state.crtOn);
    savePrefs();
    playSfx('click');
    showToast(state.crtOn ? 'CRT SCANLINES ENABLED' : 'CRT SCANLINES DISABLED');
  }

  function toggleMotion() {
    state.motionPaused = !state.motionPaused;
    document.documentElement.classList.toggle('motion-paused', state.motionPaused);
    savePrefs();
    playSfx('click');
    showToast(state.motionPaused ? 'AMBIENT MOTION PAUSED' : 'AMBIENT MOTION RESUMED');
    window.dispatchEvent(new CustomEvent('pixl:motion', {
      detail: { paused: state.motionPaused },
    }));
  }

  function toggleSfx() {
    state.sfxOn = !state.sfxOn;
    const btn = $('#sfxToggle');
    const st = $('#sfxState');
    if (btn) btn.setAttribute('aria-pressed', String(state.sfxOn));
    if (st) st.textContent = state.sfxOn ? 'ON' : 'OFF';
    if (state.sfxOn) {
      ensureAudio();
      playSfx('coin');
    }
    showToast(state.sfxOn ? '8-BIT TERMINAL SFX ENABLED' : '8-BIT TERMINAL SFX MUTED');
  }

  function updateSimButton() {
    const btn = $('#simToggle');
    const badge = $('#simBadge');
    if (btn) btn.setAttribute('aria-pressed', String(state.simOn));
    if (badge) badge.textContent = state.simOn ? 'SIM ON' : 'SIM';
  }

  function toggleSim() {
    state.simOn = !state.simOn;
    window.PIXL_SIM_ON = state.simOn;
    savePrefs();
    playSfx('click');
    updateSimButton();
    if (!state.simOn) {
      // Drop simulated labels immediately; prices stay at their last simulated close.
      state.quotes.forEach((q) => {
        if (q.sim) {
          delete q.sim;
          if (state.built) patchAssetUI(q, null);
        }
      });
      if (state.built) renderHeroHeader();
    }
    updateMarketMode();
    showToast(state.simOn ? 'SIMULATED CLOSED-MARKET TAPE ON' : 'SIMULATED TAPE OFF — REAL FEEDS ONLY');
  }

  function togglePerfHud() {
    state.perfOpen = !state.perfOpen;
    playSfx('click');
    $('#perfHud')?.classList.toggle('is-on', state.perfOpen);
    $('#perfToggle')?.setAttribute('aria-pressed', String(state.perfOpen));
  }

  function renderPaletteList(query = '') {
    const q = query.trim().toLowerCase();
    const assetItems = state.order.map((id) => state.quotes.get(id)).filter(Boolean).map((a) => ({
      type: 'asset',
      id: a.id,
      tag: a.name,
      title: `${a.full} (${a.symbol})`,
      meta: `${fmtPrice(a)}  ${fmtSigned(a.changePct, 2, '%')}`,
      search: `${a.id} ${a.name} ${a.full} ${a.symbol} ${a.cat}`.toLowerCase(),
      run: () => selectAsset(a.id, true),
    }));
    const cmdItems = systemCommands().map((c) => ({ ...c, search: `${c.tag} ${c.title} ${c.meta}`.toLowerCase() }));
    const combined = [...assetItems, ...cmdItems];
    paletteItems = q ? combined.filter((it) => it.search.includes(q)) : combined;
    paletteActiveIdx = 0;

    $('#paletteCount').textContent = `${paletteItems.length} RESULTS`;
    if (!paletteItems.length) {
      paletteResults.innerHTML = `<div class="palette-empty">No matching instrument or command for “${query.replace(/[<>&"]/g, '')}”.</div>`;
      return;
    }
    paletteResults.innerHTML = paletteItems.slice(0, 24).map((it, idx) => `
      <button class="palette-item" type="button" role="option" data-pidx="${idx}" aria-selected="${idx === 0}">
        <span class="pi-tag">${it.tag}</span>
        <span class="pi-main">${it.title}</span>
        <span class="pi-meta">${it.meta}</span>
      </button>
    `).join('');

    $$('.palette-item', paletteResults).forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.pidx, 10);
        executePalette(idx);
      });
      btn.addEventListener('pointerenter', () => setPaletteActive(parseInt(btn.dataset.pidx, 10)));
    });
  }

  function setPaletteActive(idx) {
    const btns = $$('.palette-item', paletteResults);
    if (!btns.length) return;
    paletteActiveIdx = clamp(idx, 0, btns.length - 1);
    btns.forEach((b, i) => b.setAttribute('aria-selected', String(i === paletteActiveIdx)));
    btns[paletteActiveIdx].scrollIntoView({ block: 'nearest' });
  }

  function executePalette(idx) {
    const item = paletteItems[idx];
    closePalette();
    if (item && item.run) item.run();
  }

  function openPalette() {
    if (!paletteEl) return;
    playSfx('whoosh');
    paletteEl.classList.add('is-open');
    paletteEl.setAttribute('aria-hidden', 'false');
    document.body.classList.add('palette-open');
    paletteInput.value = '';
    renderPaletteList('');
    setTimeout(() => paletteInput.focus(), 30);
  }

  function closePalette() {
    if (!paletteEl) return;
    paletteEl.classList.remove('is-open');
    paletteEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('palette-open');
  }

  $('#openPaletteBtn')?.addEventListener('click', openPalette);
  $('#paletteClose')?.addEventListener('click', closePalette);
  $('#paletteScrim')?.addEventListener('click', closePalette);
  $('#perfToggle')?.addEventListener('click', togglePerfHud);
  $('#sfxToggle')?.addEventListener('click', toggleSfx);
  $('#simToggle')?.addEventListener('click', toggleSim);

  paletteInput?.addEventListener('input', () => renderPaletteList(paletteInput.value));
  paletteInput?.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setPaletteActive(paletteActiveIdx + 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setPaletteActive(paletteActiveIdx - 1); }
    else if (e.key === 'Enter') { e.preventDefault(); executePalette(paletteActiveIdx); }
    else if (e.key === 'Escape') { e.preventDefault(); closePalette(); }
  });

  window.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (paletteEl.classList.contains('is-open')) closePalette(); else openPalette();
    } else if (e.key === 'Escape' && paletteEl.classList.contains('is-open')) {
      closePalette();
    } else if (e.key === '/' && document.activeElement.tagName !== 'INPUT') {
      e.preventDefault();
      openPalette();
    }
  });

  /* --------------------------------------------------------------------------
     13 — CUSTOM PIXEL CROSSHAIR CURSOR (FINE POINTER DESKTOP ONLY)
     -------------------------------------------------------------------------- */
  const cursor = {
    el: $('#cursor'),
    label: $('#cursorLabel'),
    x: -100, y: -100, tx: -100, ty: -100, visible: false,
  };
  if (finePointer && !reduced && cursor.el) {
    document.documentElement.classList.add('has-cursor');
    window.addEventListener('pointermove', (e) => {
      cursor.tx = e.clientX;
      cursor.ty = e.clientY;
      if (!cursor.visible) {
        cursor.visible = true;
        cursor.x = cursor.tx; cursor.y = cursor.ty;
        cursor.el.classList.add('is-visible');
      }
      const target = e.target.closest('[data-cursor]');
      if (target) {
        cursor.el.classList.add('is-active');
        cursor.label.textContent = target.dataset.cursor;
      } else {
        cursor.el.classList.remove('is-active');
      }
    }, { passive: true });
    document.addEventListener('pointerleave', () => {
      cursor.visible = false;
      cursor.el.classList.remove('is-visible');
    });
  }

  /* --------------------------------------------------------------------------
     14 — LIVE HEALTH & TELEMETRY RENDERER
     -------------------------------------------------------------------------- */
  function renderHealth(h) {
    if (!h) return;
    state.health = h;
    const sources = Object.values(h.sources || {});
    const liveCount = sources.filter((s) => s.status === 'LIVE').length;

    const sf = $('#statFeeds');
    const sb = $('#statFeedBar');
    const st = $('#statTicks');
    if (sf) sf.textContent = `${liveCount}/${sources.length} ONLINE`;
    if (sb) sb.style.width = `${Math.round((liveCount / Math.max(1, sources.length)) * 100)}%`;
    if (st) st.textContent = `${h.totalTicks.toLocaleString('en-US')} · ${h.ticksPerSec}/s`;

    const tr = $('#hudTickRate');
    if (tr) tr.textContent = `${h.ticksPerSec} / s (${h.totalTicks})`;
    const up = $('#footUptime');
    if (up) up.textContent = `RELAY UPTIME ${Math.floor(h.uptimeSec)}s · ${h.totalTicks} TICKS`;

    const srcList = $('#hudSources');
    if (srcList) {
      srcList.innerHTML = sources.map((s) => {
        const cls = s.status === 'LIVE' ? 'st-ok' : (s.status === 'CONNECTING' || s.status === 'STANDBY') ? 'st-warn' : 'st-err';
        return `<div class="hud-src"><span>${s.name}</span><b class="${cls}">${s.status} ${s.latencyMs ? Math.round(s.latencyMs) + 'ms' : ''}</b></div>`;
      }).join('');
    }
  }

  function setStreamBadge(mode, text) {
    const el = $('#streamBadge');
    const txt = $('#streamText');
    if (!el || !txt) return;
    el.classList.remove('is-live', 'is-err');
    if (mode === 'live') el.classList.add('is-live');
    if (mode === 'err') el.classList.add('is-err');
    txt.textContent = text;
    const ht = $('#hudTransport');
    if (ht) ht.textContent = text;
  }

  /* --------------------------------------------------------------------------
     14.5 — LIVE [TAPE FEED] MOVERS CALLOUT STRIP
     -------------------------------------------------------------------------- */
  const tapeAlertStrip = $('#tapeAlertStrip');
  const tapeAlertText = $('#tapeAlertText');
  const tapeAlertMeta = $('#tapeAlertMeta');
  let tapePulseTimer = 0;

  if (tapeAlertText) {
    tapeAlertText.addEventListener('click', (e) => {
      const target = e.target.closest('[data-alert-id]');
      if (!target) return;
      playSfx('click');
      selectAsset(target.dataset.alertId, false);
    });
  }

  function pushMoversAndRender(ids, pulseCount = 0) {
    if (!tapeAlertText) return;
    ids.forEach((id) => {
      if (!state.quotes.has(id)) return;
      const idx = state.recentMovers.indexOf(id);
      if (idx !== -1) state.recentMovers.splice(idx, 1);
      state.recentMovers.unshift(id);
    });
    if (state.recentMovers.length > 4) state.recentMovers.length = 4;
    if (!state.recentMovers.length) return;

    const parts = state.recentMovers.map((id) => {
      const q = state.quotes.get(id);
      if (!q) return '';
      const isUp = (q.changePct || 0) >= 0;
      const pct = fmtSigned(q.changePct, 2, '%');
      return `<span class="ta-item" data-alert-id="${q.id}" data-cursor="CHART"><b class="ta-sym">${q.name}</b>${fmtPrice(q)}<i class="${isUp ? 'up' : 'down'}">${pct}</i></span>`;
    }).filter(Boolean);

    tapeAlertText.innerHTML = `<span class="ta-bolt">⚡</span><span class="ta-lbl">${anySessionLive() ? 'LIVE TICK' : 'LAST UPDATE'}:</span>${parts.join('<span class="ta-sep">·</span>')}`;

    if (tapeAlertMeta) {
      const d = new Date();
      const utc = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
      tapeAlertMeta.textContent = pulseCount > 0 ? `+${pulseCount} RX · ${utc} UTC` : `72 CH · ${utc} UTC`;
    }

    if (pulseCount > 0 && tapeAlertStrip && !reduced && !state.motionPaused) {
      tapeAlertStrip.classList.add('is-pulsing');
      clearTimeout(tapePulseTimer);
      tapePulseTimer = setTimeout(() => tapeAlertStrip.classList.remove('is-pulsing'), 420);
    }
  }

  /* --------------------------------------------------------------------------
     15 — NATIVE SERVER-SENT EVENTS (SSE) CLIENT + FALLBACK
     -------------------------------------------------------------------------- */
  function handleSnapshot(snap) {
    if (!snap || !snap.quotes) return;
    if (!state.order.length) {
      state.order = snap.quotes.map((q) => q.id);
    }
    snap.quotes.forEach((q) => {
      const old = state.quotes.get(q.id);
      const prevPrice = old ? old.price : null;
      state.quotes.set(q.id, q);
      if (state.built) patchAssetUI(q, prevPrice);
    });
    if (snap.derived) state.derived = snap.derived;
    if (!state.built) buildAllViews();
    else renderDerived();
    updateMarketMode();
    if (snap.health) renderHealth(snap.health);
    stampSync();

    if (!state.recentMovers.length) {
      const seeds = ['NVDA', 'XAU', 'NIFTY50', 'USDINR', 'SP500', 'WTI'].filter((id) => state.quotes.has(id));
      pushMoversAndRender(seeds.length ? seeds.slice(0, 4) : state.order.slice(0, 4), 0);
    } else {
      pushMoversAndRender([], 0);
    }

    window.dispatchEvent(new CustomEvent('pixl:snapshot', {
      detail: { quotes: window.PIXL.getQuotes(), derived: state.derived, health: state.health },
    }));
  }

  function handleTicks(msg, opts = {}) {
    if (state.feedPaused || !msg || !msg.updates) return;
    const silent = opts.silent === true;
    const movedIds = [];
    let selectedDir = 0;

    msg.updates.forEach((u) => {
      const q = state.quotes.get(u.id);
      if (!q) return;
      const prevPrice = q.price;
      Object.assign(q, u);
      if (u.sim === true) q.sim = true;
      else delete q.sim; // real upstream data always wins over the simulator
      if (q.price != null) {
        if (!q.spark) q.spark = [q.price];
        else if (q.spark.length < 48) q.spark.push(q.price);
        else q.spark[q.spark.length - 1] = q.price;
      }
      if (prevPrice != null && q.price != null && Math.abs(q.price - prevPrice) > 1e-9) {
        movedIds.push(q.id);
        if (q.id === state.selectedId) {
          selectedDir = q.price >= prevPrice ? 1 : -1;
        }
      }
      if (state.built) patchAssetUI(q, prevPrice);
    });
    if (msg.derived) {
      state.derived = msg.derived;
      renderDerived();
    }
    updateMarketMode();
    if (!silent) stampSync();

    if (!silent) {
      const alertIds = movedIds.length ? movedIds.slice(0, 4) : msg.updates.slice(0, 3).map((u) => u.id);
      if (alertIds.length) pushMoversAndRender(alertIds, msg.updates.length);

      if (selectedDir !== 0) {
        playSfx(selectedDir > 0 ? 'tickUp' : 'tickDown');
      } else if (movedIds.length) {
        const lead = state.quotes.get(movedIds[0]);
        playSfx((lead && (lead.changePct || 0) >= 0) ? 'tickUp' : 'tickDown');
      }
    }

    window.dispatchEvent(new CustomEvent('pixl:ticks', {
      detail: { updates: msg.updates, derived: state.derived },
    }));
  }

  /* --------------------------------------------------------------------------
     15.5 — SIMULATED CLOSED-MARKET TAPE (CLIENT-SIDE, NO NETWORK)
     Closed equity/FX quotes drift around prevClose so the observatory keeps
     moving. LIVE quotes and 24/7 crypto are never touched.
     -------------------------------------------------------------------------- */
  function simulateClosedTape() {
    if (!state.simOn || document.hidden) return;
    const updates = [];
    const now = Date.now();

    state.quotes.forEach((q) => {
      if (q.price == null || q.state === 'LIVE' || q.cat === 'crypto') return;
      const price = Number(q.price);
      const prev = Number(q.prevClose);
      const hasPrev = Number.isFinite(prev) && prev > 0;
      const anchor = hasPrev ? prev : price;
      if (!Number.isFinite(price) || !Number.isFinite(anchor) || price <= 0 || anchor <= 0) return;

      const step = price * (0.0001 + Math.random() * 0.0004); // 0.01%–0.05% of price
      const drift = hasPrev ? (anchor - price) * 0.04 : 0;     // mean-revert toward prevClose
      const band = anchor * 0.025;                             // clamp within ±2.5%
      const walk = price + (Math.random() < 0.5 ? -step : step) + drift;
      let next = hasPrev ? clamp(walk, anchor - band, anchor + band) : walk;
      next = Math.max(0, next);
      const dp = Number.isFinite(Number(q.dp)) ? clamp(Number(q.dp), 0, 6) : 2;
      next = Number(next.toFixed(dp));
      if (hasPrev) next = clamp(next, anchor * 0.975, anchor * 1.025);
      if (!(next > 0) || Math.abs(next - price) < 1e-12) return;

      const basis = hasPrev ? prev : (price - Number(q.change || 0)) || anchor;
      const change = next - basis;
      updates.push({
        id: q.id,
        price: next,
        change,
        changePct: (change / basis) * 100,
        high: Math.max(q.high ?? next, next),
        low: Math.min(q.low ?? next, next),
        ts: now,
        sim: true,
      });
    });

    if (updates.length) handleTicks({ updates }, { silent: true });
  }
  setInterval(simulateClosedTape, 1000);

  function stampSync() {
    const s = $('#tableSync');
    if (!s) return;
    const d = new Date();
    s.textContent = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
  }

  let es = null;
  function connectSSE() {
    if (es) { try { es.close(); } catch {} }
    setStreamBadge('sync', 'SSE CONNECT');
    es = new EventSource('/api/stream');

    es.addEventListener('snapshot', (e) => {
      setStreamBadge('live', 'SSE LIVE');
      try { handleSnapshot(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('ticks', (e) => {
      setStreamBadge('live', 'SSE LIVE');
      try { handleTicks(JSON.parse(e.data)); } catch {}
    });
    es.addEventListener('health', (e) => {
      try { renderHealth(JSON.parse(e.data)); } catch {}
    });
    es.onerror = () => {
      setStreamBadge('err', 'RECONNECTING');
    };
  }

  // Immediate snapshot fetch + SSE attach so first paint is instant
  fetch('/api/snapshot').then((r) => r.ok ? r.json() : null).then((snap) => {
    if (snap) handleSnapshot(snap);
  }).catch(() => {});
  connectSSE();

  /* --------------------------------------------------------------------------
     16 — SCROLL REVEALS & PROGRESS BAR
     -------------------------------------------------------------------------- */
  const observedRevealSet = new WeakSet();
  const revealEls = [];
  function markIn(el) {
    if (el.classList.contains('in')) return;
    el.classList.add('in');
    setTimeout(() => el.classList.add('settled'), 1000);
  }
  let revIO = null;
  function registerReveals(root = document) {
    $$('.rv, .wipe', root).forEach((el) => {
      if (observedRevealSet.has(el)) return;
      observedRevealSet.add(el);
      revealEls.push(el);
      if (reduced || !revIO) {
        markIn(el);
        return;
      }
      const wipe = el.classList.contains('wipe');
      const host = wipe && el.parentElement ? el.parentElement : el;
      if (wipe) { host._targets = host._targets || []; host._targets.push(el); }
      revIO.observe(host);
    });
  }
  if ('IntersectionObserver' in window && !reduced) {
    revIO = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const targets = entry.target._targets || [entry.target];
        targets.forEach(markIn);
        revIO.unobserve(entry.target);
      });
    }, { threshold: 0.05, rootMargin: '0px 0px -2% 0px' });
    registerReveals(document);
    const revealVisible = () => {
      registerReveals(document);
      const vh = window.innerHeight || 0;
      revealEls.forEach((el) => {
        if (el.classList.contains('in')) return;
        const host = el.classList.contains('wipe') && el.parentElement ? el.parentElement : el;
        const r = host.getBoundingClientRect();
        if (r.top < vh * 0.96 && r.bottom > -40) markIn(el);
      });
    };
    window.addEventListener('DOMContentLoaded', () => setTimeout(revealVisible, 60));
    window.addEventListener('load', () => setTimeout(revealVisible, 150));
    setTimeout(revealVisible, 300);
    // No scroll listener: IntersectionObserver already reveals every target off the main thread.
  } else {
    registerReveals(document);
    window.addEventListener('DOMContentLoaded', () => registerReveals(document));
  }

  /* --------------------------------------------------------------------------
     17 — SINGLE MASTER rAF LOOP (DELTA-TIME, VISIBILITY-GATED)
     -------------------------------------------------------------------------- */
  const loadLine = $('#loadLine');
  let lastFrame = performance.now();
  let lastY = window.scrollY || 0;
  let scrollVelSmooth = 0;
  let lastChartDraw = 0;
  let fpsSmooth = 60;
  let lastFpsUI = 0;
  let rafId = 0;

  function masterLoop(now) {
    rafId = requestAnimationFrame(masterLoop);
    if (document.hidden) return;
    // UI chrome doesn't need 144Hz; 60 is smooth and halves style/layout work.
    if (now - lastFrame < 14) return;

    const dt = clamp((now - lastFrame) / 1000, 0.001, 0.05);
    lastFrame = now;

    // FPS tracking
    const instFps = 1 / dt;
    fpsSmooth = lerp(fpsSmooth, instFps, 0.08);
    if (now - lastFpsUI > 500) {
      lastFpsUI = now;
      const f = Math.round(fpsSmooth);
      const mini = $('#perfFpsMini');
      const full = $('#hudFps');
      if (mini) mini.textContent = String(f);
      if (full) full.textContent = `${f} FPS`;
    }

    // Scroll progress + smooth velocity for reactive ticker
    const y = window.scrollY || 0;
    const vel = (y - lastY) / dt;
    lastY = y;
    scrollVelSmooth = lerp(scrollVelSmooth, vel, Math.min(1, dt * 8));
    if (loadLine) {
      const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      loadLine.style.transform = `scaleX(${clamp(y / maxS, 0, 1).toFixed(4)})`;
    }

    // 1. Custom pixel cursor
    if (cursor.visible && cursor.el) {
      const ease = 1 - Math.exp(-dt * 24);
      cursor.x = lerp(cursor.x, cursor.tx, ease);
      cursor.y = lerp(cursor.y, cursor.ty, ease);
      cursor.el.style.transform = `translate3d(${cursor.x.toFixed(1)}px,${cursor.y.toFixed(1)}px,0)`;
    }

    // 2. Magnetic 3D-tilt spatial cards
    if (!reduced && !state.motionPaused && tiltItems.length) {
      const ease = 1 - Math.exp(-dt * 10);
      for (let i = 0; i < tiltItems.length; i++) {
        const it = tiltItems[i];
        it.rx = lerp(it.rx, it.trx, ease);
        it.ry = lerp(it.ry, it.try, ease);
        it.gx = lerp(it.gx, it.tgx, ease);
        it.gy = lerp(it.gy, it.tgy, ease);
        it.glow = lerp(it.glow, it.tglow, ease);
        it.lift = lerp(it.lift, it.tlift, ease);
        if (Math.abs(it.rx) > 0.01 || Math.abs(it.ry) > 0.01 || it.glow > 0.005 || Math.abs(it.lift) > 0.01) {
          it.inner.style.setProperty('--rx', `${it.rx.toFixed(2)}deg`);
          it.inner.style.setProperty('--ry', `${it.ry.toFixed(2)}deg`);
          it.inner.style.setProperty('--sx', `${it.gx.toFixed(1)}%`);
          it.inner.style.setProperty('--sy', `${it.gy.toFixed(1)}%`);
          it.inner.style.setProperty('--glow', it.glow.toFixed(3));
          it.inner.style.setProperty('--lift', `${it.lift.toFixed(2)}px`);
        }
      }
    }

    // 3. Velocity-reactive live ticker tape
    if (ticker.track && !ticker.hovered && !reduced && !state.motionPaused && ticker.width > 10) {
      const boost = clamp(Math.abs(scrollVelSmooth) * 0.06, 0, 180);
      ticker.x -= (ticker.base + boost) * dt;
      if (ticker.x <= -ticker.width) ticker.x += ticker.width;
      ticker.track.style.transform = `translate3d(${ticker.x.toFixed(1)}px,0,0)`;
    }

    // 4. Hero Pixel Chart (repaint immediately when dirty, else pulse lead pixel @ 8fps)
    if (state.chartDirty || (!reduced && !state.motionPaused && now - lastChartDraw > 140)) {
      state.chartDirty = false;
      lastChartDraw = now;
      drawHeroChart(now);
    }
  }

  function startLoop() {
    if (rafId) return;
    lastFrame = performance.now();
    rafId = requestAnimationFrame(masterLoop);
  }
  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopLoop();
      // Drop the SSE pipe while hidden: no DOM churn/network, fresh snapshot on return.
      if (es) {
        try { es.close(); } catch {}
        es = null;
        setStreamBadge('sync', 'SSE PAUSED');
      }
    } else {
      startLoop();
      if (!es) connectSSE();
    }
  });

  if (window.ResizeObserver) {
    if (chartCanvas?.parentElement) new ResizeObserver(fitChart).observe(chartCanvas.parentElement);
  }
  window.addEventListener('resize', () => { fitChart(); measureTicker(); });

  fitChart();
  startLoop();
})();

