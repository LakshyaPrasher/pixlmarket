/* ==========================================================================
   PIXL MARKET — Interactive Pixel Trading Pit Runtime (static/characters.js)
   01.5 // #tradingPitStage · 3 Lead 20×20 Pixel Traders · Live SSE AI
   ========================================================================== */
(() => {
  'use strict';

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rand = (a, b) => a + Math.random() * (b - a);

  /* ------------------------------------------------------------------------
     LIVE MARKET DATA BRIDGE (window.PIXL + CustomEvents + Safe Fallback)
     ------------------------------------------------------------------------ */
  const fallbackQuotes = new Map();
  let fallbackDerived = {};

  function getQuote(id) {
    if (!id) return null;
    const viaPixl = window.PIXL?.getQuote?.(id);
    if (viaPixl) return viaPixl;
    return fallbackQuotes.get(id) || null;
  }

  function getAllQuotes() {
    const viaPixl = window.PIXL?.getQuotes?.();
    if (Array.isArray(viaPixl) && viaPixl.length) return viaPixl;
    return Array.from(fallbackQuotes.values());
  }

  function getDerived() {
    const d = window.PIXL?.getDerived?.();
    if (d && Object.keys(d).length) return d;
    return fallbackDerived;
  }

  function playSfx(kind) {
    try {
      window.PIXL?.playSfx?.(kind);
    } catch {
      /* no-op */
    }
  }

  function selectMarketAsset(id, scrollTop = false) {
    if (!id) return;
    try {
      window.PIXL?.selectAsset?.(id, scrollTop);
    } catch {
      /* no-op */
    }
  }

  /* ------------------------------------------------------------------------
     FORMATTERS FOR REAL-TIME BUBBLES & RPG BIO BAR
     ------------------------------------------------------------------------ */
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

  function fmtQuotePrice(q) {
    if (!q || q.price === null || q.price === undefined) return '—';
    const dp = q.dp ?? 2;
    if (q.id === 'USDINR' || q.id === 'EURINR' || q.id === 'GBPINR') {
      return '₹' + fmtNum(q.price, dp > 2 ? 2 : dp);
    }
    if (q.currency === 'INR' && q.sub === 'equity') {
      return '₹' + fmtNum(q.price, dp);
    }
    if (q.cat === 'commodities' || (q.currency === 'USD' && q.sub === 'equity')) {
      return '$' + fmtNum(q.price, dp > 2 ? 2 : dp);
    }
    if (q.sub === 'index') {
      return fmtNum(q.price, q.price >= 1000 ? 0 : 2);
    }
    return fmtNum(q.price, dp);
  }

  function fmtPct(pct, dp = 2) {
    if (pct === null || pct === undefined || !Number.isFinite(Number(pct))) return '';
    const n = Number(pct);
    const arrow = n >= 0 ? '▲' : '▼';
    return `${arrow}${Math.abs(n).toFixed(dp)}%`;
  }

  /* ------------------------------------------------------------------------
     PROCEDURAL 20×20 MULTI-FRAME PIXEL SPRITE COMPILER
     Each character renders 6 frames × 2 directions onto cached offscreen canvases:
     'idle0', 'idle1', 'walk0', 'walk1', 'jump', 'panic'
     ------------------------------------------------------------------------ */
  const SHARED_PALETTE = {
    K: '#05050a', // obsidian outline
    O: '#131424', // dark slate shadow
    W: '#f4f1ea', // bone white
    S: '#35e0ff', // cyan sweat / visor
    Y: '#ffd447', // gold highlight
    Z: '#fff5b5', // bright gold glint
  };

  const SPRITE_SPECS = {
    bully: {
      pal: {
        G: '#ffd447', H: '#fff3a6', A: '#d7ff3e', E: '#6ce038', D: '#28701b',
        V: '#16192b', B: '#2a3154', R: '#ff5c2b', M: '#8a5a10',
      },
      // 15 rows × 20 cols (upper body: horns, emerald bull head, golden nose ring, pit vest)
      upper: [
        '..HH............HH..',
        '.HGGH..........HGGH.',
        '.GGM..KKKKKKKK..MGG.',
        '..GG.KAAAAAAAAK.GG..',
        '...GKAAAAAAAAAAKG...',
        '....KAAWKAAKWAAK....',
        '....KAARKAAKRAAK....',
        '....KAAEEEEEEAAK....',
        '.....KEEKGGKEEK.....',
        '......KGGGGGGK......',
        '...KKKVVBBBBVVKKK...',
        '..KAAVVBBBBBBVVAAK..',
        '..KAAVVBBYYBBVVAAK..',
        '..KDDKKKKKKKKKKDDK..',
        '...KK.KVVVVVVVK.KK..',
      ],
      legs: {
        idle: [
          '......KVVKKVVVK.....',
          '......KVVKKVVVK.....',
          '......KEEKKKEEK.....',
          '.....KDDDKKDDDK.....',
          '.....KKKK..KKKK.....',
        ],
        walk0: [
          '.....KVVVK.KVVVK....',
          '....KVVVK...KVVVK...',
          '....KEEK.....KEEK...',
          '...KDDDK.....KDDDK..',
          '...KKKK.......KKKK..',
        ],
        walk1: [
          '.....KVVVK.KVVVK....',
          '......KVVVK.KVVVK...',
          '......KEEK..KEEK....',
          '.....KDDDK..KDDDK...',
          '.....KKKK....KKKK...',
        ],
        jump: [
          '....KVVVK..KVVVK....',
          '...KVVVK....KVVVK...',
          '...KEEK......KEEK...',
          '..KDDDK......KDDDK..',
          '....................',
        ],
      },
    },

    ursa: {
      pal: {
        E: '#ff5c2b', M: '#c93318', D: '#6b170b', T: '#ffb294',
        P: '#7b5cff', V: '#1e1633', C: '#f4f1ea',
      },
      upper: [
        '...KKKK......KKKK...',
        '..KEEEEK....KEEEEK..',
        '..KEMMEKKKKKKEMMEK..',
        '...KEEEEEEEEEEEEK...',
        '...KEEEEEEEEEEEEK...',
        '...KEEWKEEEKEEWEK...',
        '...KEEKKEEEKEEK.K...',
        '...KEETTTTTTTTEEK...',
        '....KETTKWWKTTEK....',
        '.....KCCCCCCCCK.....',
        '...KKVVPPPPPPVVKK...',
        '..KEEVVPPPPPPVVEEK..',
        '.KCCEVVVVVVVVVVEECCK',
        '.KCCK.KKKKKKKK.KCCK.',
        '......KVVVVVVVK.....',
      ],
      legs: {
        idle: [
          '......KVVKKVVVK.....',
          '......KMMKKMMMK.....',
          '......KMMKKMMMK.....',
          '.....KDDDKKDDDK.....',
          '.....KCCK..KCCK.....',
        ],
        walk0: [
          '.....KVVVK.KVVVK....',
          '....KMMMK...KMMMK...',
          '....KMMK.....KMMK...',
          '...KDDDK.....KDDDK..',
          '...KCCK.......KCCK..',
        ],
        walk1: [
          '......KVVVKKVVVK....',
          '......KMMMK.KMMMK...',
          '.....KMMK....KMMK...',
          '....KDDDK....KDDDK..',
          '....KCCK......KCCK..',
        ],
        jump: [
          '....KVVVK..KVVVK....',
          '...KMMMK....KMMMK...',
          '..KDDDK......KDDDK..',
          '..KCCK........KCCK..',
          '....................',
        ],
      },
    },

    aurum: {
      pal: {
        G: '#ffd447', H: '#fff2a6', A: '#cc8f14', D: '#694406',
        C: '#35e0ff', R: '#171326', P: '#7b5cff',
      },
      upper: [
        '.........KK.........',
        '........KHHK........',
        '.......KHGGHK.......',
        '......KHGGGGHK......',
        '.....KGGGGGGGGK.....',
        '....KGAAKKKKAAGK....',
        '....KGAKKKKKKKAGK...',
        '....KGAKCCKKCCAGK...',
        '....KGAKKKKKKKAGK...',
        '.....KGGGGGGGGGK....',
        '...KKRRRRGGRRRRKK...',
        '..KGGRRRRHHGGGGGGK..',
        '..KGGRRHHHHHHHHGGK..',
        '..KAARRGGGGGGGGGAK..',
        '...KKKRRRRRRRRRKK...',
      ],
      legs: {
        idle: [
          '.....KRRRRRRRRK.....',
          '.....KRRGGGGGRK.....',
          '....KRRRRK.KRRRK....',
          '....KDDDDK.KDDDK....',
          '....KKKKK...KKKK....',
        ],
        walk0: [
          '.....KRRRRRRRRK.....',
          '....KRRGGK.KGGGRK...',
          '...KRRRRK...KRRRK...',
          '...KDDDDK....KDDDK..',
          '...KKKKK......KKKK..',
        ],
        walk1: [
          '.....KRRRRRRRRK.....',
          '.....KRRGGGGGRK.....',
          '.....KRRRK.KRRRRK...',
          '....KDDDK...KDDDDK..',
          '....KKKK.....KKKKK..',
        ],
        jump: [
          '....KRRRRRRRRRRK....',
          '...KRRGGGGGGGGRRK...',
          '...KDDDK....KDDDK...',
          '...KKKK......KKKK...',
          '....................',
        ],
      },
    },

    dalal: {
      pal: {
        T: '#ff843d', G: '#ffd447', R: '#d94e1f', E: '#5fe36a',
        F: '#e09f73', N: '#b5744a', V: '#1a2036', A: '#d7ff3e',
      },
      upper: [
        '......KKKKKKKK......',
        '....KKTTTTTTTTKK....',
        '...KTTGGGGGGGGTTK...',
        '...KTTTTEETTTTTTK...',
        '...KRRRRTTTTTTTTK...',
        '....KFFFFFFFFFFK....',
        '....KFKKWKKWKKFK....',
        '....KFFFFNNFFFFK....',
        '.....KFFKKKKFFK.....',
        '......KNNNNNNK......',
        '...KKVVVVWWVVVVKK...',
        '..KFFVVVVTWEVVVAAK..',
        '..KFFVVVVVVVVVAAAK..',
        '...KKVVVVVVVVVVKK...',
        '.....KVVVVVVVVVK....',
      ],
      legs: {
        idle: [
          '......KVVKKVVVK.....',
          '......KVVKKVVVK.....',
          '......KVVKKVVVK.....',
          '.....KOOOOKOOOOK....',
          '.....KKKK..KKKK.....',
        ],
        walk0: [
          '.....KVVVK.KVVVK....',
          '....KVVVK...KVVVK...',
          '....KVVK.....KVVK...',
          '...KOOOK.....KOOOK..',
          '...KKKK.......KKKK..',
        ],
        walk1: [
          '.....KVVVK.KVVVK....',
          '......KVVVK.KVVVK...',
          '.....KVVK....KVVK...',
          '....KOOOK....KOOOK..',
          '....KKKK......KKKK..',
        ],
        jump: [
          '....KVVVK..KVVVK....',
          '...KVVVK....KVVVK...',
          '...KOOOK....KOOOK...',
          '...KKKK......KKKK...',
          '....................',
        ],
      },
    },

    hudson: {
      pal: {
        H: '#2e2420', F: '#f0b895', N: '#c48762', B: '#2563eb',
        C: '#35e0ff', D: '#173885', R: '#ff5c2b', A: '#d7ff3e',
      },
      upper: [
        '.....KKKKKKKKKK.....',
        '....KHHHHHHHHHHK....',
        '....KHHHFFFFHHHK....',
        '...KCCFFFFFFFFFK....',
        '...KCCFFKFFKFFFK....',
        '...KCFFFFFFFFCFK....',
        '....KCCCFFFFCCCK....',
        '.....KFFFFFFFFK.....',
        '......KWWWWWWK......',
        '...KKBBBBWWBBBBKK...',
        '..KBBBBBBWRBBBBWWK..',
        '..KFFBBBBRRBBBBWAK..',
        '...KKDDDDBBDDDDKK...',
        '.....KBBBBBBBBK.....',
        '.....KDDDDDDDDK.....',
      ],
      legs: {
        idle: [
          '......KDDKKDDDK.....',
          '......KDDKKDDDK.....',
          '......KDDKKDDDK.....',
          '.....KOOOOKOOOOK....',
          '.....KKKK..KKKK.....',
        ],
        walk0: [
          '.....KDDDK.KDDDK....',
          '....KDDDK...KDDDK...',
          '....KDDK.....KDDK...',
          '...KOOOK.....KOOOK..',
          '...KKKK.......KKKK..',
        ],
        walk1: [
          '.....KDDDK.KDDDK....',
          '......KDDDK.KDDDK...',
          '.....KDDK....KDDK...',
          '....KOOOK....KOOOK..',
          '....KKKK......KKKK..',
        ],
        jump: [
          '....KDDDK..KDDDK....',
          '...KDDDK....KDDDK...',
          '...KOOOK....KOOOK...',
          '...KKKK......KKKK...',
          '....................',
        ],
      },
    },

    riggs: {
      pal: {
        G: '#ffd447', M: '#d99814', C: '#35e0ff', F: '#dca078',
        B: '#3a2921', U: '#2b334a', D: '#181e2e', E: '#ff5c2b', A: '#d7ff3e',
      },
      upper: [
        '.....KKKKKKKKKK.....',
        '....KGGGGGGGGGGK....',
        '...KGGGGGGGGCCGGK...',
        '..KMMMMMMMMMMMMMMK..',
        '....KFFFFFFFFFFK....',
        '....KFFKFFFFKFFK....',
        '....KFFFFFFFFFFK....',
        '....KBBBBBBBBBBK....',
        '.....KBBBBBBBBK.....',
        '...KKUUUUUUUUUUKK...',
        '..KFFUUEEEEEEEEUUK..',
        '..KFFUUAAAAAAAUUEK..',
        '...KKUUUUUUUUUUEEK..',
        '.....KDDDDDDDDEEK...',
        '.....KUUUUUUUUKK....',
      ],
      legs: {
        idle: [
          '......KUUUKUUUK.....',
          '......KDDDKDDDK.....',
          '......KUUUUUUUK.....',
          '.....KMMMMKMMMMK....',
          '.....KKKK..KKKK.....',
        ],
        walk0: [
          '.....KUUUK.KUUUK....',
          '....KDDDK...KDDDK...',
          '....KUUK.....KUUK...',
          '...KMMMK.....KMMMK..',
          '...KKKK.......KKKK..',
        ],
        walk1: [
          '.....KUUUK.KUUUK....',
          '......KDDDK.KDDDK...',
          '.....KUUK....KUUK...',
          '....KMMMK....KMMMK..',
          '....KKKK......KKKK..',
        ],
        jump: [
          '....KUUUK..KUUUK....',
          '...KDDDK....KDDDK...',
          '...KMMMK....KMMMK...',
          '...KKKK......KKKK...',
          '....................',
        ],
      },
    },

    fxbot: {
      pal: {
        A: '#d7ff3e', C: '#35e0ff', P: '#7b5cff', M: '#26294a',
        D: '#14162b', E: '#ff5c2b',
      },
      upper: [
        '.........AA.........',
        '.........CC.........',
        '........KPPK........',
        '....KKKKKKKKKKKK....',
        '...KPPPPCCCCCCCCK...',
        '...KPMKKKKKKKKMPK...',
        '...KPMKAAKKCCKMPK...',
        '...KPMKAAKKCCKMPK...',
        '...KPMKKKKKKKKMPK...',
        '....KCCCCCCCCCCK....',
        '..KKPPPPDDDDPPPPKK..',
        '.KCCPMMMDDAAADDMPCCK',
        '.KCCPMMMCCCCCCCMPCCK',
        '..KKDDDDDDDDDDDDKK..',
        '.....KPPPPPPPPK.....',
      ],
      legs: {
        idle: [
          '......KCCKKCCCK.....',
          '......KMMKKMMMK.....',
          '.....KDDDDDDDDDK....',
          '....KCCCCCCCCCCCK...',
          '....KKKKKKKKKKKKK...',
        ],
        walk0: [
          '.....KCCCK.KCCCK....',
          '.....KMMMK.KMMMK....',
          '....KDDDDDDDDDDDK...',
          '...KCCAKCCAKCCAKCK..',
          '...KKKKKKKKKKKKKKK..',
        ],
        walk1: [
          '.....KCCCK.KCCCK....',
          '.....KMMMK.KMMMK....',
          '....KDDDDDDDDDDDK...',
          '...KCKCCAKCCAKCCAK..',
          '...KKKKKKKKKKKKKKK..',
        ],
        jump: [
          '.....KCCCK.KCCCK....',
          '....KDDDDDDDDDDDK...',
          '....KCCCCCCCCCCCK...',
          '.....KAAK...KAAK....',
          '......EE.....EE.....',
        ],
      },
    },
  };

  function normalizeRow(str) {
    const clean = String(str || '');
    if (clean.length === 20) return clean;
    if (clean.length > 20) return clean.slice(0, 20);
    return clean.padEnd(20, '.');
  }

  function buildPoseRows(spec, pose) {
    const upper = spec.upper.map(normalizeRow);
    const legsMap = spec.legs;
    const rows = new Array(20).fill('....................');

    if (pose === 'idle0') {
      for (let y = 0; y < 15; y++) rows[y] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.idle[y]);
    } else if (pose === 'idle1') {
      // 1px breathing bob on upper body while boots stay grounded
      rows[0] = '....................';
      for (let y = 0; y < 14; y++) rows[y + 1] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.idle[y]);
    } else if (pose === 'walk0') {
      for (let y = 0; y < 15; y++) rows[y] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.walk0[y]);
    } else if (pose === 'walk1') {
      rows[0] = '....................';
      for (let y = 0; y < 14; y++) rows[y + 1] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.walk1[y]);
    } else if (pose === 'jump') {
      // Celebratory leap with raised pixel sparkles
      for (let y = 0; y < 15; y++) rows[y] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.jump[y]);
      rows[1] = setPixelChars(rows[1], [[1, 'Z'], [18, 'Z']]);
      rows[2] = setPixelChars(rows[2], [[0, 'Y'], [19, 'Y']]);
    } else if (pose === 'panic') {
      // Hunched panic pose + cyan pixel sweat drops
      rows[0] = '....................';
      for (let y = 0; y < 14; y++) rows[y + 1] = upper[y];
      for (let y = 0; y < 5; y++) rows[15 + y] = normalizeRow(legsMap.walk0[y]);
      rows[2] = setPixelChars(rows[2], [[1, 'S'], [18, 'S']]);
      rows[3] = setPixelChars(rows[3], [[0, 'S'], [1, 'W'], [18, 'W'], [19, 'S']]);
      rows[5] = setPixelChars(rows[5], [[19, 'S']]);
    }
    return rows;
  }

  function setPixelChars(row, edits) {
    const arr = row.split('');
    for (let i = 0; i < edits.length; i++) {
      const [x, ch] = edits[i];
      if (x >= 0 && x < 20) arr[x] = ch;
    }
    return arr.join('');
  }

  function rasterizeMatrix(rows, pal, flipX) {
    const c = document.createElement('canvas');
    c.width = 20;
    c.height = 20;
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    for (let y = 0; y < 20; y++) {
      const row = rows[y];
      for (let x = 0; x < 20; x++) {
        const rawCh = row[x];
        if (!rawCh || rawCh === '.') continue;
        const ch = rawCh.toUpperCase();
        const col = pal[ch] || SHARED_PALETTE[ch];
        if (!col) continue;
        const dx = flipX ? 19 - x : x;
        ctx.fillStyle = col;
        ctx.fillRect(dx, y, 1, 1);
      }
    }
    return c;
  }

  function compileAllSprites() {
    const cache = {};
    const poses = ['idle0', 'idle1', 'walk0', 'walk1', 'jump', 'panic'];
    Object.keys(SPRITE_SPECS).forEach((key) => {
      const spec = SPRITE_SPECS[key];
      cache[key] = { r: {}, l: {} };
      poses.forEach((pose) => {
        const rows = buildPoseRows(spec, pose);
        cache[key].r[pose] = rasterizeMatrix(rows, spec.pal, false);
        cache[key].l[pose] = rasterizeMatrix(rows, spec.pal, true);
      });
    });
    return cache;
  }

  /* ------------------------------------------------------------------------
     CAST OF 3 LEAD PIXEL TRADING PIT CHARACTERS
     (roles, tracked tickers and per-trader quote cards stay out of the UI)
     ------------------------------------------------------------------------ */
  const ROSTER_DEFS = [
    {
      key: 'bully',
      name: 'BULLY',
      lvl: '99',
      role: 'ACID PIT BULL // RISK-ON',
      accent: '#d7ff3e',
      primaryId: 'SP500',
      secondaryId: 'NASDAQ',
      tracked: ['SP500', 'NASDAQ', 'DOW', 'NIFTY50', 'NVDA'],
      homeFrac: 0.18,
      lore: 'Emerald horn-charger of the central turf. Pushes right whenever market breadth favors advancers.',
    },
    {
      key: 'ursa',
      name: 'URSA',
      lvl: '99',
      role: 'EMBER CLAW BEAR // VOL',
      accent: '#ff5c2b',
      primaryId: 'USVIX',
      secondaryId: 'INDIAVIX',
      tracked: ['USVIX', 'INDIAVIX', 'WTI', 'DXY'],
      homeFrac: 0.50,
      lore: 'Heavy-pawed short specialist watching CBOE & India VIX. Stomps left when decliners overtake.',
    },
    {
      key: 'aurum',
      name: 'AURUM',
      lvl: '96',
      role: 'BULLION ALCHEMIST // 24K',
      accent: '#ffd447',
      primaryId: 'XAU',
      secondaryId: 'XAG',
      tracked: ['XAU', 'XAG', 'USDINR'],
      homeFrac: 0.82,
      lore: 'Keeper of the COMEX & Mumbai 24K Gold Vault. Transmutes live XAU spot ticks into INR parity.',
    },
  ];

  function buildCharacterQuoteText(ch) {
    const d = getDerived();
    const b = d.breadth || { advancers: 16, decliners: 16 };
    const slot = ch.quoteSlot % 3;
    ch.quoteSlot++;

    if (ch.key === 'bully') {
      const sp = getQuote('SP500');
      const all = getAllQuotes().filter((q) => q.sub !== 'vol' && q.changePct != null);
      all.sort((a, z) => (z.changePct || 0) - (a.changePct || 0));
      const top = all[0];
      if (slot === 0 && b) {
        return {
          text: `BULLS ${b.advancers}▲ vs ${b.decliners}▼`,
          up: b.advancers >= b.decliners,
        };
      }
      if (slot === 1 && top && top.price != null) {
        return {
          text: `${top.name} ${fmtQuotePrice(top)} ${fmtPct(top.changePct)}`,
          up: (top.changePct || 0) >= 0,
        };
      }
      if (sp && sp.price != null) {
        return {
          text: `S&P ${fmtQuotePrice(sp)} ${fmtPct(sp.changePct)}`,
          up: (sp.changePct || 0) >= 0,
        };
      }
      return { text: 'BULL TURF CHARGE!', up: true };
    }

    if (ch.key === 'ursa') {
      const vix = getQuote('USVIX');
      const ivix = getQuote('INDIAVIX');
      const all = getAllQuotes().filter((q) => q.sub !== 'vol' && q.changePct != null);
      all.sort((a, z) => (a.changePct || 0) - (z.changePct || 0));
      const worst = all[0];
      if (slot === 0 && vix && vix.price != null) {
        return {
          text: `VIX ${fmtNum(vix.price, 2)} ${fmtPct(vix.changePct)}`,
          up: b.decliners <= b.advancers,
        };
      }
      if (slot === 1 && worst && worst.price != null) {
        return {
          text: `${worst.name} ${fmtPct(worst.changePct)}`,
          up: (worst.changePct || 0) >= 0,
        };
      }
      if (ivix && ivix.price != null) {
        return {
          text: `IN VIX ${fmtNum(ivix.price, 2)} · ${b.decliners} DEC`,
          up: false,
        };
      }
      return { text: `BEARS ${b.decliners}▼ STOMP`, up: false };
    }

    if (ch.key === 'aurum') {
      const xau = getQuote('XAU');
      const xag = getQuote('XAG');
      if (slot === 0 && xau && xau.price != null) {
        return {
          text: `GOLD ${fmtQuotePrice(xau)} ${fmtPct(xau.changePct, 1)}`,
          up: (xau.changePct || 0) >= 0,
        };
      }
      if (slot === 1 && d.goldInr10g) {
        return {
          text: `24K ${fmtInr(d.goldInr10g, 0)} /10g`,
          up: (xau?.changePct ?? 0) >= 0,
        };
      }
      if (xag && xag.price != null) {
        return {
          text: `SILVER ${fmtQuotePrice(xag)} ${fmtPct(xag.changePct, 1)}`,
          up: (xag.changePct || 0) >= 0,
        };
      }
      return { text: 'VAULT 999.9 AU SYNC', up: true };
    }

    if (ch.key === 'dalal') {
      const n50 = getQuote('NIFTY50');
      const snx = getQuote('SENSEX');
      const bnk = getQuote('BANKNIFTY');
      if (slot === 0 && n50 && n50.price != null) {
        return {
          text: `NIFTY ${fmtQuotePrice(n50)} ${fmtPct(n50.changePct)}`,
          up: (n50.changePct || 0) >= 0,
        };
      }
      if (slot === 1 && snx && snx.price != null) {
        return {
          text: `SENSEX ${fmtQuotePrice(snx)} ${fmtPct(snx.changePct)}`,
          up: (snx.changePct || 0) >= 0,
        };
      }
      if (bnk && bnk.price != null) {
        return {
          text: `BANKNIFTY ${fmtQuotePrice(bnk)}`,
          up: (bnk.changePct || 0) >= 0,
        };
      }
      return { text: 'DALAL ST // NSE LIVE', up: true };
    }

    if (ch.key === 'hudson') {
      const sp = getQuote('SP500');
      const nv = getQuote('NVDA');
      const ndq = getQuote('NASDAQ');
      if (slot === 0 && nv && nv.price != null) {
        return {
          text: `NVDA ${fmtQuotePrice(nv)} ${fmtPct(nv.changePct)}`,
          up: (nv.changePct || 0) >= 0,
        };
      }
      if (slot === 1 && sp && sp.price != null) {
        return {
          text: `S&P 500 ${fmtQuotePrice(sp)} ${fmtPct(sp.changePct)}`,
          up: (sp.changePct || 0) >= 0,
        };
      }
      if (ndq && ndq.price != null) {
        return {
          text: `NASDAQ ${fmtQuotePrice(ndq)} ${fmtPct(ndq.changePct)}`,
          up: (ndq.changePct || 0) >= 0,
        };
      }
      return { text: 'WALL ST // ORDER IN', up: true };
    }

    if (ch.key === 'riggs') {
      const wti = getQuote('WTI');
      const br = getQuote('BRENT');
      if (slot === 0 && wti && wti.price != null) {
        return {
          text: `WTI ${fmtQuotePrice(wti)} ${fmtPct(wti.changePct)}`,
          up: (wti.changePct || 0) >= 0,
        };
      }
      if (slot === 1 && br && br.price != null) {
        return {
          text: `BRENT ${fmtQuotePrice(br)} ${fmtPct(br.changePct)}`,
          up: (br.changePct || 0) >= 0,
        };
      }
      if (d.wtiInrBbl) {
        return {
          text: `CRUDE ${fmtInr(d.wtiInrBbl, 0)}/bbl`,
          up: (wti?.changePct ?? 0) >= 0,
        };
      }
      return { text: 'NYMEX RIG PRESSURE OK', up: true };
    }

    // fxbot
    const inr = getQuote('USDINR');
    const dxy = getQuote('DXY');
    const eur = getQuote('EURUSD');
    if (slot === 0 && inr && inr.price != null) {
      return {
        text: `USD/INR ₹${fmtNum(inr.price, 2)} ${fmtPct(inr.changePct)}`,
        up: (inr.changePct || 0) >= 0,
      };
    }
    if (slot === 1 && dxy && dxy.price != null) {
      return {
        text: `DXY ${fmtNum(dxy.price, 2)} ${fmtPct(dxy.changePct)}`,
        up: (dxy.changePct || 0) >= 0,
      };
    }
    if (eur && eur.price != null) {
      return {
        text: `EUR/USD ${fmtNum(eur.price, 4)}`,
        up: (eur.changePct || 0) >= 0,
      };
    }
    return { text: 'ARB LOCK // FX STREAM', up: true };
  }

  /* ------------------------------------------------------------------------
     MAIN TRADING PIT ENGINE INITIALIZER
     ------------------------------------------------------------------------ */
  let bootedPit = false;

  function mountTradingPit() {
    if (bootedPit) return;
    const host = document.getElementById('tradingPitStage');
    if (!host) return;
    bootedPit = true;
    host.classList.add('pit-sec');

    const sprites = compileAllSprites();

    // Render structured PEAK 01.5 section DOM inside #tradingPitStage
    host.innerHTML = `
      <div class="pit-inner">
        <header class="pit-head">
          <div class="pit-head-copy">
            <p class="sec-label"><span class="idx">01.5</span> INTERACTIVE TRADING FLOOR</p>
            <h2 class="pit-title">The pit, <em>alive.</em></h2>
          </div>
          <div class="pit-deck">
            <div class="pit-arcade-btns" role="toolbar" aria-label="Trading Pit Arcade Controls">
              <button class="pit-btn pit-btn--bell" id="pitBellBtn" type="button" data-cursor="BELL">
                <svg viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">
                  <rect x="6" y="1" width="2" height="1" fill="#fff3a6"/>
                  <rect x="4" y="2" width="6" height="2" fill="#ffd447"/>
                  <rect x="3" y="4" width="8" height="5" fill="#ffd447"/>
                  <rect x="4" y="4" width="2" height="4" fill="#fff3a6"/>
                  <rect x="2" y="9" width="10" height="2" fill="#d99814"/>
                  <rect x="6" y="11" width="2" height="2" fill="#fff3a6"/>
                </svg>
                <span>🔔 RING EXCHANGE BELL</span>
              </button>
              <button class="pit-btn pit-btn--coins" id="pitCoinsBtn" type="button" data-cursor="COINS">
                <svg viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">
                  <rect x="4" y="1" width="6" height="1" fill="#fff3a6"/>
                  <rect x="2" y="2" width="10" height="10" fill="#ffd447"/>
                  <rect x="4" y="12" width="6" height="1" fill="#b87d0e"/>
                  <rect x="6" y="4" width="2" height="6" fill="#05050a"/>
                  <rect x="4" y="3" width="2" height="2" fill="#fff3a6"/>
                </svg>
                <span>🪙 DROP PIXEL COINS</span>
              </button>
              <button class="pit-btn pit-btn--surge" id="pitSurgeBtn" type="button" data-cursor="CLASH">
                <svg viewBox="0 0 14 14" shape-rendering="crispEdges" aria-hidden="true">
                  <rect x="7" y="1" width="3" height="2" fill="#d7ff3e"/>
                  <rect x="5" y="3" width="4" height="2" fill="#d7ff3e"/>
                  <rect x="3" y="5" width="8" height="2" fill="#ffd447"/>
                  <rect x="6" y="7" width="4" height="2" fill="#ff5c2b"/>
                  <rect x="4" y="9" width="4" height="2" fill="#ff5c2b"/>
                  <rect x="3" y="11" width="3" height="2" fill="#ff5c2b"/>
                </svg>
                <span>⚡ SURGE TEST</span>
              </button>
            </div>
            <div class="pit-meta-row">
              <span class="pit-stat-pill">COINS <b id="pitCoinReadout" class="is-gold">0 AU</b></span>
              <span class="pit-stat-pill">CLICK TO CHART · DRAG &amp; DROP ANY TRADER</span>
            </div>
          </div>
        </header>

        <div class="pit-roster" id="pitRoster" role="tablist" aria-label="Trading Floor Specialists"></div>

        <div class="pit-stage-wrap" id="pitStageWrap">
          <canvas id="pitCanvas" aria-label="Interactive pixel-art trading pit floor with 3 live market characters"></canvas>
          <div class="pit-hud-overlay" aria-hidden="true">
            <span class="corners"><i></i><i></i><i></i><i></i></span>
          </div>
        </div>

        <div class="pit-bio" id="pitBioBar" aria-live="polite">
          <div class="pit-bio-portrait-box">
            <canvas id="pitBioPortrait" width="20" height="20" aria-hidden="true"></canvas>
            <span class="pit-bio-lvl" id="pitBioLvl">LV96</span>
          </div>
          <div class="pit-bio-ident">
            <div class="pit-bio-title-row">
              <span class="pit-bio-name" id="pitBioName">AURUM</span>
              <span class="pit-bio-mood" id="pitBioMood">BULLISH</span>
            </div>
            <p class="pit-bio-lore" id="pitBioLore">Keeper of the COMEX &amp; Mumbai 24K Gold Vault.</p>
            <div class="pit-bio-rpg">
              <span>COLLECTED <b id="pitBioCoins">0 COINS</b></span>
            </div>
          </div>
          <div class="pit-bio-cta">
            <button class="pit-chart-btn" id="pitChartSpecialtyBtn" type="button" data-cursor="CHART">[CHART SPECIALTY ↗]</button>
            <button class="pit-poke-btn" id="pitEmoteBtn" type="button" data-cursor="SHOUT">PING LIVE QUOTE</button>
          </div>
        </div>
      </div>
    `;

    const stageWrap = document.getElementById('pitStageWrap');
    const canvas = document.getElementById('pitCanvas');
    const ctx = canvas.getContext('2d');
    const rosterEl = document.getElementById('pitRoster');
    const bioBar = document.getElementById('pitBioBar');
    const bioPortrait = document.getElementById('pitBioPortrait');
    const bioPortraitCtx = bioPortrait.getContext('2d');
    bioPortraitCtx.imageSmoothingEnabled = false;

    /* ----------------------------------------------------------------------
       SIMULATION STATE
       ---------------------------------------------------------------------- */
    const sim = {
      w: 960,
      h: 212,
      dpr: 1,
      visible: true,
      reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      motionPaused: document.documentElement.classList.contains('motion-paused'),
      hoveredChar: null,
      inspectedChar: null,
      dragChar: null,
      dragPointerId: null,
      downX: 0,
      downY: 0,
      didDrag: false,
      totalCoinsCollected: 0,
      bellSwing: 0,
      bellVel: 0,
      bellGlow: 0,
      vaultAngle: 0,
      vaultGlow: 0,
      shakeTime: 0,
      shakeMag: 0,
      turfRatio: 0.5,       // smoothed 0 (all bear) .. 1 (all bull)
      turfTarget: 0.54,
      clashTimer: 0,        // >0 during [⚡ SURGE TEST]
      clashPhase: 0,
      coins: [],            // { x, y, floorY, vx, vy, spin, age, claimedBy }
      particles: [],        // { x, y, vx, vy, col, sz, life, maxLife, gravity }
      waves: [],            // { x, y, r, maxR, col, alpha }
      floatTexts: [],       // { x, y, vy, text, col, life, maxLife }
      chars: [],
      chipEls: new Map(),
    };

    // Instantiate the 3 lead characters across the floor
    ROSTER_DEFS.forEach((def, idx) => {
      const floorY = 182 + ((idx * 11) % 30); // y depth between 182..211
      const startX = 90 + def.homeFrac * 760;
      const ch = {
        ...def,
        x: startX,
        y: floorY,
        z: 0,               // height above floor (>= 0)
        vx: 0,
        vy: 0,
        vz: 0,
        dir: idx % 2 === 0 ? 1 : -1,
        targetX: startX,
        targetY: floorY,
        waitTimer: 0.6 + idx * 0.35,
        walkPhase: Math.random() * 10,
        bobPhase: idx * 0.9,
        emote: null,        // 'jump' | 'panic' | 'charge'
        emoteTimer: 0,
        coins: 0,
        quoteSlot: 0,
        bubble: null,       // { text, up, timer, maxTimer }
        nextAutoBubble: 1.2 + idx * 1.35,
        lastTickReact: 0,
        chasingCoin: null,
      };
      sim.chars.push(ch);
    });

    // Default inspected trader = AURUM (Gold Alchemist)
    sim.inspectedChar = sim.chars.find((c) => c.key === 'aurum') || sim.chars[0];

    // Build 3-Trader Quick Roster Chips with live 20×20 pixel avatar canvases
    ROSTER_DEFS.forEach((def) => {
      const ch = sim.chars.find((c) => c.key === def.key);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pit-chip';
      btn.style.setProperty('--chip-accent', def.accent);
      btn.setAttribute('role', 'tab');
      btn.setAttribute('data-cursor', def.name);
      btn.innerHTML = `
        <canvas class="pit-chip-ava" width="20" height="20" aria-hidden="true"></canvas>
        <span class="pit-chip-txt">
          <span class="pit-chip-name">${def.name}</span>
        </span>
      `;
      const ava = btn.querySelector('canvas');
      const actx = ava.getContext('2d');
      actx.imageSmoothingEnabled = false;
      actx.drawImage(sprites[def.key].r.idle0, 0, 0);

      btn.addEventListener('pointerenter', () => {
        setInspectedChar(ch);
      });
      btn.addEventListener('click', () => {
        triggerCharacterClick(ch, false);
      });
      rosterEl.appendChild(btn);
      sim.chipEls.set(def.key, btn);
    });

    /* ----------------------------------------------------------------------
       CANVAS SIZING & COORDINATE HELPERS
       ---------------------------------------------------------------------- */
    function fitCanvas() {
      const rect = stageWrap.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.round(rect.width);
      const h = Math.round(rect.height);
      const prevW = sim.w;
      sim.w = w;
      sim.h = h;
      sim.dpr = dpr;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.imageSmoothingEnabled = false;

      if (prevW > 0 && Math.abs(w - prevW) > 4) {
        const ratio = w / prevW;
        sim.chars.forEach((ch) => {
          ch.x = clamp(ch.x * ratio, 54, w - 54);
          ch.targetX = clamp(ch.targetX * ratio, 54, w - 54);
        });
      }
      renderFrame(performance.now());
    }

    /* ----------------------------------------------------------------------
       SPEECH BUBBLES, PARTICLES & ARCADE ACTIONS
       ---------------------------------------------------------------------- */
    function popSpeechBubble(ch, customText = null, customUp = null, duration = 3.8) {
      const built = customText
        ? { text: customText, up: customUp !== null ? customUp : true }
        : buildCharacterQuoteText(ch);
      ch.bubble = {
        text: built.text,
        up: built.up,
        timer: duration,
        maxTimer: duration,
      };
    }

    function spawnBurst(x, y, colors, count = 12, speed = 120) {
      if (sim.reducedMotion || sim.motionPaused) return;
      for (let i = 0; i < count; i++) {
        const ang = (Math.PI * 2 * i) / count + rand(-0.25, 0.25);
        const spd = rand(speed * 0.45, speed);
        sim.particles.push({
          x,
          y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - rand(25, 65),
          col: colors[i % colors.length],
          sz: Math.random() < 0.45 ? 4 : 3,
          life: rand(0.42, 0.78),
          maxLife: 0.78,
          gravity: 290,
        });
      }
    }

    function spawnDust(x, y, count = 5) {
      if (sim.reducedMotion || sim.motionPaused) return;
      for (let i = 0; i < count; i++) {
        sim.particles.push({
          x: x + rand(-10, 10),
          y: y + rand(-2, 2),
          vx: rand(-38, 38),
          vy: rand(-28, -8),
          col: 'rgba(244,241,234,0.42)',
          sz: 3,
          life: rand(0.24, 0.42),
          maxLife: 0.42,
          gravity: 40,
        });
      }
    }

    function flashButton(btnId) {
      const btn = document.getElementById(btnId);
      if (!btn) return;
      btn.classList.add('is-firing');
      setTimeout(() => btn.classList.remove('is-firing'), 240);
    }

    function ringExchangeBell() {
      flashButton('pitBellBtn');
      playSfx('bell');
      const bellX = getBellPos().x;
      const bellY = 88;
      sim.bellVel = 16;
      sim.bellGlow = 1.0;
      sim.shakeTime = 0.28;
      sim.shakeMag = 3.2;

      sim.waves.push(
        { x: bellX, y: bellY, r: 8, maxR: Math.max(sim.w * 0.65, 420), col: '#ffd447', alpha: 0.95 },
        { x: bellX, y: bellY, r: 2, maxR: Math.max(sim.w * 0.45, 290), col: '#d7ff3e', alpha: 0.75 }
      );
      spawnBurst(bellX, bellY, ['#ffd447', '#fff5b5', '#d7ff3e', '#35e0ff'], 18, 155);
      sim.floatTexts.push({
        x: bellX + 18,
        y: bellY - 14,
        vy: -34,
        text: 'CLANG!! SESSION BELL!',
        col: '#ffd447',
        life: 1.35,
        maxLife: 1.35,
      });

      // All 3 characters jump & shout real-time live market quotes!
      sim.chars.forEach((ch, idx) => {
        ch.vz = Math.max(ch.vz, 175 + (idx % 3) * 28);
        ch.emote = 'jump';
        ch.emoteTimer = 1.15;
        popSpeechBubble(ch, null, null, 4.2);
      });
      updateBioBar();
      requestRepaint();
    }

    function dropPixelCoins(count = 15, originX = null) {
      flashButton('pitCoinsBtn');
      playSfx('coin');
      const minX = 76;
      const maxX = Math.max(140, sim.w - 76);
      for (let i = 0; i < count; i++) {
        const cx = originX !== null
          ? clamp(originX + rand(-95, 95), minX, maxX)
          : rand(minX, maxX);
        const floorY = rand(174, Math.min(224, sim.h - 24));
        sim.coins.push({
          x: cx,
          y: rand(-48, -6) - i * 5,
          floorY,
          vx: rand(-36, 36),
          vy: rand(20, 95),
          spin: rand(0, 4),
          age: 0,
          claimedBy: null,
        });
      }
      sim.vaultGlow = 0.9;
      requestRepaint();
    }

    function triggerSurgeClash() {
      flashButton('pitSurgeBtn');
      playSfx('whoosh');
      sim.clashTimer = 2.6;
      sim.clashPhase = 0;

      const bully = sim.chars.find((c) => c.key === 'bully');
      const ursa = sim.chars.find((c) => c.key === 'ursa');
      const cx = sim.w * 0.5;
      const cy = Math.min(204, sim.h - 42);

      if (bully) {
        bully.chasingCoin = null;
        bully.y = cy;
        bully.targetY = cy;
        bully.x = clamp(cx - 118, 66, sim.w - 66);
        bully.dir = 1;
        bully.vz = 135;
        bully.emote = 'jump';
        bully.emoteTimer = 1.8;
        popSpeechBubble(bully, 'BULL SURGE CHARGE!! ▲', true, 3.2);
      }
      if (ursa) {
        ursa.chasingCoin = null;
        ursa.y = cy;
        ursa.targetY = cy;
        ursa.x = clamp(cx + 118, 66, sim.w - 66);
        ursa.dir = -1;
        ursa.vz = 135;
        ursa.emote = 'jump';
        ursa.emoteTimer = 1.8;
        popSpeechBubble(ursa, 'BEAR CLAW SLAM!! ▼', false, 3.2);
      }

      // Bystander traders cheer toward center
      sim.chars.forEach((ch) => {
        if (ch.key === 'bully' || ch.key === 'ursa') return;
        ch.dir = ch.x < cx ? 1 : -1;
        ch.vz = Math.max(ch.vz, 110);
        ch.emote = 'jump';
        ch.emoteTimer = 1.1;
      });

      requestRepaint();
    }

    function resolveCharacterSpecialtyId(ch) {
      if (ch.key === 'bully') {
        const quotes = getAllQuotes().filter((q) => q.sub !== 'vol' && q.changePct != null);
        if (quotes.length) {
          quotes.sort((a, z) => (z.changePct || 0) - (a.changePct || 0));
          if ((quotes[0].changePct || 0) > 0) return quotes[0].id;
        }
      }
      return ch.primaryId;
    }

    function triggerCharacterClick(ch, scrollToHero = false) {
      if (!ch) return;
      setInspectedChar(ch);
      ch.vz = Math.max(ch.vz, 195);
      ch.emote = 'jump';
      ch.emoteTimer = 1.05;
      popSpeechBubble(ch, null, null, 4.4);

      const px = ch.x;
      const py = ch.y - ch.z - 28;
      spawnBurst(px, py, ['#ffd447', ch.accent, '#d7ff3e', '#35e0ff'], 16, 138);
      sim.floatTexts.push({
        x: px,
        y: py - 12,
        vy: -38,
        text: `★ ${ch.primaryId} FOCUS`,
        col: ch.accent,
        life: 1.1,
        maxLife: 1.1,
      });

      playSfx('coin');
      const targetId = resolveCharacterSpecialtyId(ch);
      selectMarketAsset(targetId, scrollToHero);
      updateBioBar();
      requestRepaint();
    }

    /* ----------------------------------------------------------------------
       TRADER RPG BIO BAR & ROSTER SYNC
       ---------------------------------------------------------------------- */
    function setInspectedChar(ch) {
      if (!ch) return;
      sim.inspectedChar = ch;
      updateBioBar();
    }

    function updateRosterChips() {
      const d = getDerived();
      const b = d.breadth || { advancers: 16, decliners: 16 };
      const totalB = Math.max(1, (b.advancers || 0) + (b.decliners || 0));
      sim.turfTarget = clamp((b.advancers || 16) / totalB, 0.12, 0.88);

      const coinEl = document.getElementById('pitCoinReadout');
      if (coinEl) {
        coinEl.textContent = `${sim.totalCoinsCollected} AU`;
      }

      sim.chars.forEach((ch) => {
        const chip = sim.chipEls.get(ch.key);
        if (!chip) return;
        chip.classList.toggle('is-active', sim.inspectedChar === ch);
      });
    }

    function updateBioBar() {
      const ch = sim.hoveredChar || sim.inspectedChar || sim.chars[0];
      if (!ch || !bioBar) return;

      bioBar.style.setProperty('--bio-accent', ch.accent);

      // Crisp 20×20 pixel portrait
      bioPortraitCtx.clearRect(0, 0, 20, 20);
      const pose = ch.emote === 'panic' ? 'panic' : ch.emote === 'jump' ? 'jump' : 'idle0';
      bioPortraitCtx.drawImage(sprites[ch.key].r[pose], 0, 0);

      document.getElementById('pitBioLvl').textContent = `LV${ch.lvl}`;
      document.getElementById('pitBioName').textContent = ch.name;
      document.getElementById('pitBioLore').textContent = ch.lore;
      document.getElementById('pitBioCoins').textContent = `${ch.coins} COINS`;

      const d = getDerived();
      const b = d.breadth || { advancers: 16, decliners: 16 };
      const q1 = getQuote(ch.primaryId);

      // Mood calculation
      const moodEl = document.getElementById('pitBioMood');
      let moodTxt = 'ACTIVE';
      let isBearMood = false;
      if (ch.key === 'bully') {
        const bullWins = b.advancers >= b.decliners;
        moodTxt = bullWins ? 'CHARGING ▲' : 'HOLDING LINE';
        isBearMood = !bullWins;
      } else if (ch.key === 'ursa') {
        const bearWins = b.decliners > b.advancers;
        moodTxt = bearWins ? 'STOMPING ▼' : 'PROWLING';
        isBearMood = bearWins;
      } else if (q1 && q1.changePct != null) {
        const up = q1.changePct >= 0;
        moodTxt = up ? 'BULLISH ▲' : 'HEDGING ▼';
        isBearMood = !up;
      }
      moodEl.textContent = moodTxt;
      moodEl.classList.toggle('is-bear', isBearMood);

      const chartBtn = document.getElementById('pitChartSpecialtyBtn');
      if (chartBtn) {
        chartBtn.textContent = `[CHART ${q1 ? q1.name : ch.primaryId} ↗]`;
      }

      updateRosterChips();
    }

    /* ----------------------------------------------------------------------
       PROP POSITIONS & HIT TESTING
       ---------------------------------------------------------------------- */
    function getBellPos() {
      return { x: Math.max(48, Math.round(sim.w * 0.062)), y: 188 };
    }

    function getVaultPos() {
      return { x: Math.min(sim.w - 54, Math.round(sim.w * 0.935)), y: 188 };
    }

    function canvasPoint(e) {
      const r = canvas.getBoundingClientRect();
      return {
        x: e.clientX - r.left,
        y: e.clientY - r.top,
      };
    }

    function hitTestChar(px, py) {
      // Check front-most characters first (sorted descending by y)
      const ordered = [...sim.chars].sort((a, b) => b.y - a.y);
      for (let i = 0; i < ordered.length; i++) {
        const ch = ordered[i];
        const drawCenterX = ch.x;
        const drawBottomY = ch.y - ch.z;
        if (
          px >= drawCenterX - 28 &&
          px <= drawCenterX + 28 &&
          py >= drawBottomY - 62 &&
          py <= drawBottomY + 8
        ) {
          return ch;
        }
      }
      return null;
    }

    /* ----------------------------------------------------------------------
       POINTER EVENTS: HOVER, CLICK, DRAG & DROP
       ---------------------------------------------------------------------- */
    canvas.addEventListener('pointermove', (e) => {
      const pt = canvasPoint(e);

      if (sim.dragChar && e.pointerId === sim.dragPointerId) {
        const dist = Math.hypot(pt.x - sim.downX, pt.y - sim.downY);
        if (dist >= 6 && !sim.didDrag) {
          sim.didDrag = true;
          stageWrap.classList.add('is-dragging');
          popSpeechBubble(sim.dragChar, 'WHOA!! AIR TRADE!', true, 2.2);
          playSfx('click');
        }
        if (sim.didDrag) {
          const ch = sim.dragChar;
          ch.x = clamp(pt.x, 48, sim.w - 48);
          // Map pointer Y into floor depth + lift height Z!
          const baseFloor = clamp(pt.y + 38, 172, Math.min(226, sim.h - 20));
          ch.y = baseFloor;
          ch.targetY = baseFloor;
          ch.z = clamp(baseFloor - pt.y + 16, 18, 130);
          ch.vz = 0;
          ch.chasingCoin = null;
          requestRepaint();
        }
        return;
      }

      const hit = hitTestChar(pt.x, pt.y);
      if (hit !== sim.hoveredChar) {
        sim.hoveredChar = hit;
        if (hit) {
          canvas.dataset.cursor = hit.name;
          canvas.style.cursor = 'grab';
          sim.inspectedChar = hit;
        } else {
          const bell = getBellPos();
          const vault = getVaultPos();
          if (Math.hypot(pt.x - bell.x, pt.y - 146) < 34) {
            canvas.dataset.cursor = 'RING BELL';
            canvas.style.cursor = 'pointer';
          } else if (Math.hypot(pt.x - vault.x, pt.y - 146) < 38) {
            canvas.dataset.cursor = 'AU VAULT';
            canvas.style.cursor = 'pointer';
          } else {
            delete canvas.dataset.cursor;
            canvas.style.cursor = 'default';
          }
        }
        updateBioBar();
        requestRepaint();
      }
    });

    canvas.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      const pt = canvasPoint(e);
      sim.downX = pt.x;
      sim.downY = pt.y;
      sim.didDrag = false;

      const hit = hitTestChar(pt.x, pt.y);
      if (hit) {
        sim.dragChar = hit;
        sim.dragPointerId = e.pointerId;
        sim.hoveredChar = hit;
        sim.inspectedChar = hit;
        canvas.style.cursor = 'grabbing';
        try {
          canvas.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
        updateBioBar();
        requestRepaint();
        return;
      }

      // Direct scenery click: Bell stand on left or Gold Vault on right!
      const bell = getBellPos();
      if (Math.hypot(pt.x - bell.x, pt.y - 146) < 36) {
        ringExchangeBell();
        return;
      }
      const vault = getVaultPos();
      if (Math.hypot(pt.x - vault.x, pt.y - 146) < 42) {
        sim.vaultGlow = 1;
        dropPixelCoins(6, vault.x - 70);
      }
    });

    function finishPointer(e) {
      if (!sim.dragChar || e.pointerId !== sim.dragPointerId) return;
      const ch = sim.dragChar;
      const wasDragged = sim.didDrag;
      sim.dragChar = null;
      sim.dragPointerId = null;
      sim.didDrag = false;
      stageWrap.classList.remove('is-dragging');
      canvas.style.cursor = sim.hoveredChar ? 'grab' : 'default';
      try {
        canvas.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }

      if (wasDragged) {
        // Drop with arcade gravity bounce!
        ch.vz = -35;
        ch.targetX = ch.x;
        ch.waitTimer = 1.1;
        popSpeechBubble(ch, null, null, 3.6);
      } else {
        triggerCharacterClick(ch, false);
      }
      requestRepaint();
    }

    canvas.addEventListener('pointerup', finishPointer);
    canvas.addEventListener('pointercancel', finishPointer);
    canvas.addEventListener('pointerleave', () => {
      if (!sim.dragChar && sim.hoveredChar) {
        sim.hoveredChar = null;
        delete canvas.dataset.cursor;
        canvas.style.cursor = 'default';
        updateBioBar();
        requestRepaint();
      }
    });

    /* ----------------------------------------------------------------------
       BUTTON WIRING
       ---------------------------------------------------------------------- */
    document.getElementById('pitBellBtn')?.addEventListener('click', ringExchangeBell);
    document.getElementById('pitCoinsBtn')?.addEventListener('click', () => dropPixelCoins(15, null));
    document.getElementById('pitSurgeBtn')?.addEventListener('click', triggerSurgeClash);

    document.getElementById('pitChartSpecialtyBtn')?.addEventListener('click', () => {
      const ch = sim.inspectedChar || sim.chars[0];
      playSfx('click');
      selectMarketAsset(ch.primaryId, true);
    });

    document.getElementById('pitEmoteBtn')?.addEventListener('click', () => {
      const ch = sim.inspectedChar || sim.chars[0];
      triggerCharacterClick(ch, false);
    });

    /* ----------------------------------------------------------------------
       SIMULATION UPDATE STEP (AI, COINS, CLASH, PHYSICS)
       ---------------------------------------------------------------------- */
    function stepSimulation(dt, nowMs) {
      const w = sim.w;
      const floorMinX = 64;
      const floorMaxX = Math.max(140, w - 64);
      const d = getDerived();
      const b = d.breadth || { advancers: 16, decliners: 16 };
      const bullsLead = b.advancers >= b.decliners;

      // Smooth turf tug-of-war ratio
      let desiredTurf = sim.turfTarget;
      if (sim.clashTimer > 0) {
        desiredTurf = clamp(0.5 + Math.sin(sim.clashTimer * 14) * 0.24, 0.14, 0.86);
      }
      sim.turfRatio = lerp(sim.turfRatio, desiredTurf, Math.min(1, dt * 5.5));

      // Bell pendulum physics
      if (Math.abs(sim.bellSwing) > 0.002 || Math.abs(sim.bellVel) > 0.002) {
        sim.bellVel += -sim.bellSwing * 110 * dt;
        sim.bellVel *= Math.exp(-dt * 4.2);
        sim.bellSwing += sim.bellVel * dt;
      } else {
        sim.bellSwing = 0;
        sim.bellVel = 0;
      }
      sim.bellGlow = Math.max(0, sim.bellGlow - dt * 1.1);
      sim.vaultGlow = Math.max(0, sim.vaultGlow - dt * 1.1);
      if (sim.vaultGlow > 0.02) sim.vaultAngle += dt * 4.5;

      if (sim.shakeTime > 0) sim.shakeTime = Math.max(0, sim.shakeTime - dt);

      // Bull vs Bear Surge Clash sequence
      if (sim.clashTimer > 0) {
        const prev = sim.clashTimer;
        sim.clashTimer = Math.max(0, sim.clashTimer - dt);
        const cx = w * 0.5;
        const bully = sim.chars.find((c) => c.key === 'bully');
        const ursa = sim.chars.find((c) => c.key === 'ursa');

        if (sim.clashTimer > 1.55) {
          // Charge inward toward center!
          if (bully && sim.dragChar !== bully) {
            bully.dir = 1;
            bully.isMoving = true;
            bully.x = lerp(bully.x, cx - 22, Math.min(1, dt * 8));
            bully.walkPhase += dt * 18;
          }
          if (ursa && sim.dragChar !== ursa) {
            ursa.dir = -1;
            ursa.isMoving = true;
            ursa.x = lerp(ursa.x, cx + 22, Math.min(1, dt * 8));
            ursa.walkPhase += dt * 18;
          }
        } else if (prev > 1.55 && sim.clashTimer <= 1.55) {
          // Impact moment!
          sim.shakeTime = 0.34;
          sim.shakeMag = 4.5;
          playSfx('bell');
          sim.waves.push({ x: cx, y: 186, r: 6, maxR: 250, col: bullsLead ? '#d7ff3e' : '#ff5c2b', alpha: 0.95 });
          spawnBurst(cx, 176, ['#d7ff3e', '#ff5c2b', '#ffd447', '#35e0ff'], 26, 175);
          sim.floatTexts.push({
            x: cx,
            y: 146,
            vy: -42,
            text: bullsLead ? '⚡ BULLS WIN TURF!' : '⚡ BEARS TAKE TURF!',
            col: bullsLead ? '#d7ff3e' : '#ff5c2b',
            life: 1.5,
            maxLife: 1.5,
          });
          if (bully && ursa) {
            if (bullsLead) {
              bully.vz = 165;
              bully.emote = 'jump';
              bully.emoteTimer = 1.3;
              ursa.vz = 140;
              ursa.vx = 145;
              ursa.emote = 'panic';
              ursa.emoteTimer = 1.3;
            } else {
              ursa.vz = 165;
              ursa.emote = 'jump';
              ursa.emoteTimer = 1.3;
              bully.vz = 140;
              bully.vx = -145;
              bully.emote = 'panic';
              bully.emoteTimer = 1.3;
            }
          }
        }
      }

      // Coins physics & collection
      for (let i = sim.coins.length - 1; i >= 0; i--) {
        const c = sim.coins[i];
        c.age += dt;
        c.spin += dt * 11;
        if (c.y < c.floorY || c.vy < 0) {
          c.vy += 640 * dt;
          c.x = clamp(c.x + c.vx * dt, floorMinX, floorMaxX);
          c.y += c.vy * dt;
          if (c.y >= c.floorY) {
            c.y = c.floorY;
            if (Math.abs(c.vy) > 55) {
              c.vy = -c.vy * 0.46;
              c.vx *= 0.72;
            } else {
              c.vy = 0;
              c.vx = 0;
            }
          }
        }

        // Check if any character collects this coin
        let collected = false;
        for (let j = 0; j < sim.chars.length; j++) {
          const ch = sim.chars[j];
          if (sim.dragChar === ch) continue;
          if (Math.abs(ch.x - c.x) < 24 && Math.abs(ch.y - c.y) < 22 && ch.z < 26) {
            ch.coins += 1;
            sim.totalCoinsCollected += 1;
            sim.vaultGlow = 0.65;
            ch.vz = Math.max(ch.vz, 92);
            ch.emote = 'jump';
            ch.emoteTimer = 0.55;
            spawnBurst(c.x, c.y - 10, ['#ffd447', '#fff5b5', ch.accent], 7, 88);
            sim.floatTexts.push({
              x: c.x,
              y: c.y - 18,
              vy: -34,
              text: '+1 AU',
              col: '#ffd447',
              life: 0.85,
              maxLife: 0.85,
            });
            if (nowMs - (ch._lastCoinSfx || 0) > 140) {
              ch._lastCoinSfx = nowMs;
              playSfx('coin');
            }
            if (!ch.bubble || ch.bubble.timer < 0.6) {
              popSpeechBubble(ch, null, null, 2.8);
            }
            updateBioBar();
            collected = true;
            break;
          }
        }
        if (collected || c.age > 16) {
          sim.coins.splice(i, 1);
        }
      }

      // Character AI, locomotion, gravity & speech bubbles
      const turfCenterX = w * (0.28 + sim.turfRatio * 0.44);

      for (let i = 0; i < sim.chars.length; i++) {
        const ch = sim.chars[i];
        ch.bobPhase += dt * 4.2;
        if (!(sim.clashTimer > 1.55 && (ch.key === 'bully' || ch.key === 'ursa'))) {
          ch.isMoving = false;
        }

        if (ch.bubble) {
          ch.bubble.timer -= dt;
          if (ch.bubble.timer <= 0) ch.bubble = null;
        } else {
          ch.nextAutoBubble -= dt;
          if (ch.nextAutoBubble <= 0) {
            // Keep at most 3 simultaneous bubbles so the pit stays ultra-clean
            const activeBubbles = sim.chars.reduce((acc, item) => acc + (item.bubble ? 1 : 0), 0);
            if (activeBubbles < 3) {
              popSpeechBubble(ch, null, null, rand(3.4, 4.6));
            }
            ch.nextAutoBubble = rand(4.2, 8.4);
          }
        }

        if (ch.emoteTimer > 0) {
          ch.emoteTimer -= dt;
          if (ch.emoteTimer <= 0) ch.emote = null;
        }

        // Held by user pointer: kick legs mid-air!
        if (sim.dragChar === ch) {
          ch.walkPhase += dt * 22;
          continue;
        }

        // Knockback velocity decay
        if (Math.abs(ch.vx) > 1) {
          ch.x = clamp(ch.x + ch.vx * dt, floorMinX, floorMaxX);
          ch.vx *= Math.exp(-dt * 6);
        } else {
          ch.vx = 0;
        }

        // Vertical Z gravity + bounce on drop/jump
        if (ch.z > 0 || ch.vz !== 0) {
          ch.vz -= 680 * dt;
          ch.z += ch.vz * dt;
          if (ch.z <= 0) {
            ch.z = 0;
            if (ch.vz < -115) {
              // Gravity bounce after drag-drop or high leap!
              ch.vz = -ch.vz * 0.38;
              spawnDust(ch.x, ch.y, 6);
              playSfx('click');
            } else {
              if (ch.vz < -40) spawnDust(ch.x, ch.y, 3);
              ch.vz = 0;
            }
          }
        }

        // Skip normal patrol for Bully & Ursa while Surge Clash windup is active
        if (sim.clashTimer > 1.55 && (ch.key === 'bully' || ch.key === 'ursa')) {
          continue;
        }

        // Coin-chase AI: nearest unclaimed or close coin on floor
        let bestCoin = null;
        let bestDist = 260;
        for (let cIdx = 0; cIdx < sim.coins.length; cIdx++) {
          const coin = sim.coins[cIdx];
          if (coin.y < 110) continue;
          const dist = Math.hypot(coin.x - ch.x, coin.floorY - ch.y);
          if (dist < bestDist) {
            bestDist = dist;
            bestCoin = coin;
          }
        }

        if (bestCoin) {
          const dx = bestCoin.x - ch.x;
          const dy = bestCoin.floorY - ch.y;
          const dist = Math.hypot(dx, dy) || 1;
          const runSpeed = 132;
          ch.dir = dx >= 0 ? 1 : -1;
          ch.isMoving = true;
          ch.x = clamp(ch.x + (dx / dist) * runSpeed * dt, floorMinX, floorMaxX);
          ch.y = clamp(ch.y + (dy / dist) * runSpeed * 0.55 * dt, 174, Math.min(224, sim.h - 22));
          ch.walkPhase += dt * 15;
          continue;
        }

        // Autonomous Trading Floor Patrol AI
        const dx = ch.targetX - ch.x;
        const dy = ch.targetY - ch.y;
        const dist = Math.hypot(dx, dy);

        if (dist > 4) {
          const baseSpeed = ch.key === 'bully' || ch.key === 'ursa' ? 58 : 48;
          ch.dir = dx >= 0 ? 1 : -1;
          ch.isMoving = true;
          ch.x = clamp(ch.x + (dx / dist) * baseSpeed * dt, floorMinX, floorMaxX);
          ch.y = clamp(ch.y + (dy / dist) * baseSpeed * 0.45 * dt, 174, Math.min(224, sim.h - 22));
          ch.walkPhase += dt * 9.5;
        } else {
          // Face turf center for Bully & Ursa
          if (ch.key === 'bully') ch.dir = 1;
          else if (ch.key === 'ursa') ch.dir = -1;

          ch.waitTimer -= dt;
          if (ch.waitTimer <= 0) {
            ch.waitTimer = rand(1.4, 3.6);
            if (ch.key === 'bully') {
              // Bully pushes right when advancers >= decliners
              ch.targetX = clamp(turfCenterX - rand(18, 46), floorMinX + 40, floorMaxX - 90);
              ch.targetY = rand(184, 208);
              if (bullsLead && Math.random() < 0.42) {
                ch.vz = 95;
                ch.emote = 'jump';
                ch.emoteTimer = 0.65;
              }
            } else if (ch.key === 'ursa') {
              // Ursa stomps & pushes left when decliners > advancers
              ch.targetX = clamp(turfCenterX + rand(18, 46), floorMinX + 90, floorMaxX - 40);
              ch.targetY = rand(184, 208);
              if (!bullsLead && Math.random() < 0.45) {
                ch.vz = 90;
                spawnDust(ch.x, ch.y, 5);
              }
            } else {
              const anchor = floorMinX + ch.homeFrac * (floorMaxX - floorMinX);
              ch.targetX = clamp(anchor + rand(-95, 95), floorMinX, floorMaxX);
              ch.targetY = rand(176, Math.min(220, sim.h - 24));
            }
          }
        }
      }

      // Shockwaves
      for (let i = sim.waves.length - 1; i >= 0; i--) {
        const wv = sim.waves[i];
        wv.r += dt * 360;
        wv.alpha -= dt * 1.25;
        if (wv.alpha <= 0 || wv.r >= wv.maxR) sim.waves.splice(i, 1);
      }

      // Pixel particles
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.life -= dt;
        if (p.life <= 0) {
          sim.particles.splice(i, 1);
          continue;
        }
        p.vy += p.gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }

      // Floating pixel texts
      for (let i = sim.floatTexts.length - 1; i >= 0; i--) {
        const ft = sim.floatTexts[i];
        ft.life -= dt;
        if (ft.life <= 0) {
          sim.floatTexts.splice(i, 1);
          continue;
        }
        ft.y += ft.vy * dt;
      }
    }

    /* ----------------------------------------------------------------------
       DARK PIXEL-ART SCENERY & CHARACTER RENDERER
       ---------------------------------------------------------------------- */
    function renderFrame(nowMs) {
      const w = sim.w;
      const h = sim.h;
      if (!w || !h) return;

      ctx.setTransform(sim.dpr, 0, 0, sim.dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;

      let sx = 0;
      let sy = 0;
      if (sim.shakeTime > 0 && !sim.reducedMotion) {
        sx = Math.round(rand(-sim.shakeMag, sim.shakeMag));
        sy = Math.round(rand(-sim.shakeMag * 0.6, sim.shakeMag * 0.6));
      }
      ctx.save();
      ctx.translate(sx, sy);

      const horizonY = 112;

      // 1. Deep Obsidian Wall & Ceiling
      ctx.fillStyle = '#05050a';
      ctx.fillRect(-8, -8, w + 16, h + 16);

      ctx.fillStyle = '#080812';
      ctx.fillRect(0, 0, w, horizonY);

      // Architectural pixel wall columns
      ctx.fillStyle = '#0c0d1b';
      const pillarStep = Math.max(110, Math.round(w / 8));
      for (let px = 0; px < w; px += pillarStep) {
        ctx.fillRect(px, 0, 10, horizonY);
        ctx.fillStyle = 'rgba(244,241,234,0.035)';
        ctx.fillRect(px + 10, 0, 1, horizonY);
        ctx.fillStyle = '#0c0d1b';
      }

      // 2. Perspective Dark Pixel Trading Floor (y: 112..h)
      drawPixelFloor(w, h, horizonY);

      // 3. Midground Pixel Trading Desks + Tiny Pixel CRT Monitors
      drawTradingDesks(w, horizonY, nowMs);

      // 4. Left Landmark: Brass Pixel Opening Bell Stand + Right Landmark: Gold Vault
      drawOpeningBellStand(getBellPos().x, horizonY);
      drawGoldVault(getVaultPos().x, horizonY);

      // 5. Expanding Pixel Shockwaves
      for (let i = 0; i < sim.waves.length; i++) {
        const wv = sim.waves[i];
        ctx.save();
        ctx.globalAlpha = clamp(wv.alpha, 0, 1);
        ctx.strokeStyle = wv.col;
        ctx.lineWidth = 2;
        const r = Math.round(wv.r / 2) * 2;
        ctx.strokeRect(Math.round(wv.x - r), Math.round(wv.y - r * 0.42), r * 2, Math.round(r * 0.84));
        ctx.restore();
      }

      // 6. Depth-sorted Floor Entities (Coins + 3 Pixel Characters)
      const renderables = [];
      for (let i = 0; i < sim.coins.length; i++) {
        renderables.push({ kind: 'coin', y: sim.coins[i].floorY, obj: sim.coins[i] });
      }
      for (let i = 0; i < sim.chars.length; i++) {
        renderables.push({ kind: 'char', y: sim.chars[i].y, obj: sim.chars[i] });
      }
      renderables.sort((a, b) => a.y - b.y);

      for (let i = 0; i < renderables.length; i++) {
        const item = renderables[i];
        if (item.kind === 'coin') drawPixelCoin(item.obj);
        else drawCharacter(item.obj, nowMs);
      }

      // 7. Crisp Pixel Speech Bubbles (drawn above characters so text is never occluded)
      drawAllSpeechBubbles(w);

      // 8. Particles & Floating Arcade Popups
      for (let i = 0; i < sim.particles.length; i++) {
        const p = sim.particles[i];
        ctx.globalAlpha = clamp(p.life / p.maxLife, 0, 1);
        ctx.fillStyle = p.col;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), p.sz, p.sz);
      }
      ctx.globalAlpha = 1;

      ctx.font = '700 10px "Silkscreen", "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      for (let i = 0; i < sim.floatTexts.length; i++) {
        const ft = sim.floatTexts[i];
        ctx.globalAlpha = clamp(ft.life / ft.maxLife, 0, 1);
        ctx.fillStyle = '#05050a';
        ctx.fillText(ft.text, Math.round(ft.x) + 1, Math.round(ft.y) + 1);
        ctx.fillStyle = ft.col;
        ctx.fillText(ft.text, Math.round(ft.x), Math.round(ft.y));
      }
      ctx.globalAlpha = 1;

      ctx.restore();
    }

    // Retired: scrolling back-wall ticker strip (duplicated the registry).
    // Retired: back-wall exchange quote boards (duplicated the registry).
    function drawPixelFloor(w, h, horizonY) {
      ctx.fillStyle = '#070711';
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Checkerboard subtle pixel tiles
      const tileH = 16;
      const tileW = 36;
      for (let ry = horizonY, row = 0; ry < h; ry += tileH, row++) {
        ctx.fillStyle = 'rgba(244,241,234,0.035)';
        ctx.fillRect(0, ry, w, 1);
        for (let rx = (row % 2) * (tileW / 2); rx < w; rx += tileW) {
          ctx.fillStyle = 'rgba(123,92,255,0.025)';
          ctx.fillRect(rx, ry + 1, tileW / 2, tileH - 1);
        }
      }

      // Baseboard trim
      ctx.fillStyle = '#191b30';
      ctx.fillRect(0, horizonY - 2, w, 4);
      ctx.fillStyle = 'rgba(53,224,255,0.28)';
      ctx.fillRect(0, horizonY, w, 1);
    }

    function drawTradingDesks(w, horizonY, nowMs) {
      const deskFracs = w >= 720 ? [0.23, 0.5, 0.77] : [0.3, 0.7];
      const crtColors = ['#d7ff3e', '#35e0ff', '#7b5cff'];

      deskFracs.forEach((frac, idx) => {
        const dx = Math.round(w * frac) - 42;
        const dy = horizonY - 16;

        // Desk shadow
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fillRect(dx - 4, dy + 26, 92, 6);

        // Dual tiny pixel CRT monitors on desk
        for (let m = 0; m < 2; m++) {
          const mx = dx + 10 + m * 38;
          const my = dy - 16;
          // CRT casing
          ctx.fillStyle = '#1c2038';
          ctx.fillRect(mx, my, 26, 18);
          ctx.fillStyle = '#05050a';
          ctx.fillRect(mx + 2, my + 2, 22, 13);

          // Animated pixel trace inside CRT
          const traceCol = crtColors[(idx + m) % crtColors.length];
          ctx.fillStyle = traceCol;
          for (let px = 0; px < 18; px += 3) {
            const py = 4 + Math.round((Math.sin(nowMs * 0.005 + idx + m * 2 + px * 0.4) * 0.5 + 0.5) * 6);
            ctx.fillRect(mx + 4 + px, my + py, 2, 2);
          }
          // CRT stand
          ctx.fillStyle = '#2a3052';
          ctx.fillRect(mx + 10, my + 18, 6, 3);
        }

        // Desk top & obsidian front panel
        ctx.fillStyle = '#252a47';
        ctx.fillRect(dx, dy + 4, 84, 4);
        ctx.fillStyle = '#111324';
        ctx.fillRect(dx + 2, dy + 8, 80, 20);
        ctx.fillStyle = crtColors[idx % crtColors.length];
        ctx.fillRect(dx + 6, dy + 13, 14, 2);
        ctx.fillStyle = 'rgba(244,241,234,0.18)';
        ctx.fillRect(dx + 24, dy + 13, 52, 2);
      });
    }

    function drawOpeningBellStand(cx, horizonY) {
      const x = Math.round(cx);
      const baseY = horizonY + 34;

      // Floor plinth & iron arch
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(x - 24, baseY + 2, 48, 6);
      ctx.fillStyle = '#1c2036';
      ctx.fillRect(x - 20, baseY - 6, 40, 8);
      ctx.fillStyle = '#2d3354';
      ctx.fillRect(x - 16, baseY - 64, 5, 58);
      ctx.fillRect(x + 11, baseY - 64, 5, 58);
      ctx.fillRect(x - 18, baseY - 68, 36, 6);

      // Glow aura when rung
      if (sim.bellGlow > 0.02) {
        ctx.fillStyle = `rgba(255,212,71,${(sim.bellGlow * 0.25).toFixed(3)})`;
        ctx.fillRect(x - 26, baseY - 66, 52, 46);
      }

      // Swinging Pixel Brass Bell
      ctx.save();
      ctx.translate(x, baseY - 62);
      ctx.rotate(sim.bellSwing * 0.45);
      ctx.fillStyle = '#fff3a6';
      ctx.fillRect(-3, 0, 6, 4);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(-8, 4, 16, 12);
      ctx.fillStyle = '#fff3a6';
      ctx.fillRect(-6, 5, 4, 9);
      ctx.fillStyle = '#cc8e14';
      ctx.fillRect(-11, 16, 22, 4);
      ctx.fillStyle = '#fff3a6';
      ctx.fillRect(-2, 20, 4, 4);
      ctx.restore();

      // Pixel Plaque
      ctx.fillStyle = '#ffd447';
      ctx.font = '7px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('BELL', x, baseY - 9);
    }

    function drawGoldVault(cx, horizonY) {
      const x = Math.round(cx);
      const baseY = horizonY + 36;

      // Vault shadow & armored steel body
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(x - 28, baseY + 2, 56, 6);

      if (sim.vaultGlow > 0.02) {
        ctx.fillStyle = `rgba(255,212,71,${(sim.vaultGlow * 0.22).toFixed(3)})`;
        ctx.fillRect(x - 32, baseY - 78, 64, 82);
      }

      ctx.fillStyle = '#171a2e';
      ctx.fillRect(x - 26, baseY - 72, 52, 74);
      ctx.strokeStyle = '#ffd447';
      ctx.lineWidth = 2;
      ctx.strokeRect(x - 25, baseY - 71, 50, 72);

      // Inner vault door frame
      ctx.fillStyle = '#0c0e1a';
      ctx.fillRect(x - 20, baseY - 64, 40, 56);

      // Stacked glowing gold bullion ingots in upper window
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(x - 14, baseY - 56, 12, 5);
      ctx.fillRect(x + 2, baseY - 56, 12, 5);
      ctx.fillStyle = '#fff3a6';
      ctx.fillRect(x - 7, baseY - 62, 14, 5);

      // Rotating pixel combination wheel
      const wy = baseY - 28;
      ctx.fillStyle = '#d99814';
      ctx.fillRect(x - 10, wy - 10, 20, 20);
      ctx.fillStyle = '#05050a';
      ctx.fillRect(x - 7, wy - 7, 14, 14);
      ctx.save();
      ctx.translate(x, wy);
      ctx.rotate(sim.vaultAngle);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(-9, -2, 18, 4);
      ctx.fillRect(-2, -9, 4, 18);
      ctx.fillStyle = '#fff3a6';
      ctx.fillRect(-3, -3, 6, 6);
      ctx.restore();

      ctx.fillStyle = '#ffd447';
      ctx.font = '7px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('AU 999', x, baseY - 2);
    }

    // Retired: central turf meter bar (duplicated breadth readout).
    function drawPixelCoin(c) {
      // Floor shadow
      const lift = Math.max(0, c.floorY - c.y);
      const shW = clamp(12 - lift * 0.04, 4, 12);
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(Math.round(c.x - shW / 2), Math.round(c.floorY + 2), Math.round(shW), 3);

      // 4-frame spinning golden pixel coin
      const frame = Math.floor(c.spin) % 4;
      const widths = [12, 8, 4, 8];
      const cw = widths[frame];
      const cx = Math.round(c.x - cw / 2);
      const cy = Math.round(c.y - 12);

      ctx.fillStyle = '#05050a';
      ctx.fillRect(cx - 1, cy - 1, cw + 2, 14);
      ctx.fillStyle = '#ffd447';
      ctx.fillRect(cx, cy, cw, 12);
      ctx.fillStyle = '#fff5b5';
      ctx.fillRect(cx, cy, Math.max(2, Math.floor(cw / 2)), 3);
      if (cw >= 8) {
        ctx.fillStyle = '#9e6b08';
        ctx.fillRect(Math.round(c.x - 1), cy + 3, 2, 6);
      }
    }

    function selectSpritePose(ch) {
      if (sim.dragChar === ch) {
        return Math.floor(ch.walkPhase) % 2 === 0 ? 'walk0' : 'panic';
      }
      if (ch.emote === 'panic') return 'panic';
      if (ch.z > 6 || ch.emote === 'jump') return 'jump';
      if (ch.isMoving || Math.abs(ch.vx) > 8) {
        return Math.floor(ch.walkPhase) % 2 === 0 ? 'walk0' : 'walk1';
      }
      return Math.sin(ch.bobPhase) >= 0 ? 'idle0' : 'idle1';
    }

    function drawCharacter(ch, nowMs) {
      const scale = 3; // 20×20 art grid -> crisp 60×60 pixel character!
      const sw = 20 * scale;
      const sh = 20 * scale;
      const drawX = Math.round(ch.x - sw / 2);
      const drawY = Math.round(ch.y - ch.z - sh);

      // Pixel ground shadow (shrinks when lifted/jumping)
      const shadowScale = clamp(1 - ch.z / 160, 0.35, 1);
      const shW = Math.round(34 * shadowScale);
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.fillRect(Math.round(ch.x - shW / 2), Math.round(ch.y - 3), shW, 5);

      // Active / Inspected subtle floor ring
      const isHovered = sim.hoveredChar === ch || sim.dragChar === ch;
      const isInspected = sim.inspectedChar === ch;
      if (isHovered || isInspected) {
        ctx.fillStyle = isHovered ? ch.accent : 'rgba(244,241,234,0.22)';
        ctx.fillRect(Math.round(ch.x - 18), Math.round(ch.y - 1), 36, 2);
      }

      // Draw cached offscreen 20×20 sprite canvas
      const pose = selectSpritePose(ch);
      const facing = ch.dir >= 0 ? 'r' : 'l';
      const sprite = sprites[ch.key][facing][pose];
      ctx.drawImage(sprite, drawX, drawY, sw, sh);

      // Hover Pixel Cursor Bracket + Nameplate
      if (isHovered) {
        const pad = 4 + Math.round((Math.sin(nowMs * 0.01) + 1) * 1.5);
        const bx = drawX - pad;
        const by = drawY - pad;
        const bw = sw + pad * 2;
        const bh = sh + pad * 2;
        ctx.fillStyle = ch.accent;
        // 4 pixel corner brackets
        ctx.fillRect(bx, by, 8, 2);
        ctx.fillRect(bx, by, 2, 8);
        ctx.fillRect(bx + bw - 8, by, 8, 2);
        ctx.fillRect(bx + bw - 2, by, 2, 8);
        ctx.fillRect(bx, by + bh - 2, 8, 2);
        ctx.fillRect(bx, by + bh - 8, 2, 8);
        ctx.fillRect(bx + bw - 8, by + bh - 2, 8, 2);
        ctx.fillRect(bx + bw - 2, by + bh - 8, 2, 8);
      }

      // Tiny crisp character name tag below feet
      ctx.font = '7.5px "Silkscreen", "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = isHovered ? ch.accent : 'rgba(244,241,234,0.52)';
      ctx.fillText(ch.name, Math.round(ch.x), Math.round(ch.y + 4));
    }

    function drawAllSpeechBubbles(w) {
      ctx.font = '700 9.5px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';

      const placed = [];
      for (let i = 0; i < sim.chars.length; i++) {
        const ch = sim.chars[i];
        if (!ch.bubble) continue;
        const txt = ch.bubble.text;
        const tw = Math.ceil(ctx.measureText(txt).width);
        const bw = tw + 16;
        const bh = 20;
        let bx = Math.round(ch.x - bw / 2);
        bx = clamp(bx, 8, Math.max(8, w - bw - 8));
        let by = Math.round(ch.y - ch.z - 64 - bh);

        // Avoid vertical overlap with already placed bubbles
        for (let j = 0; j < placed.length; j++) {
          const other = placed[j];
          if (bx < other.x + other.w + 4 && bx + bw + 4 > other.x && Math.abs(by - other.y) < bh + 3) {
            by = other.y - bh - 4;
          }
        }
        by = Math.max(6, by);
        placed.push({ x: bx, y: by, w: bw, h: bh });

        const fade = clamp(Math.min(ch.bubble.timer * 4, (ch.bubble.maxTimer - ch.bubble.timer) * 8 + 0.25), 0, 1);
        const borderCol = ch.bubble.up ? '#d7ff3e' : '#ff5c2b';

        ctx.save();
        ctx.globalAlpha = fade;

        // Pixel drop shadow
        ctx.fillStyle = 'rgba(0,0,0,0.78)';
        ctx.fillRect(bx + 2, by + 2, bw, bh);

        // Obsidian bubble box + crisp pixel border
        ctx.fillStyle = '#070812';
        ctx.fillRect(bx, by, bw, bh);
        ctx.strokeStyle = borderCol;
        ctx.lineWidth = 1;
        ctx.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);

        // Left accent stripe
        ctx.fillStyle = ch.accent;
        ctx.fillRect(bx + 2, by + 2, 3, bh - 4);

        // Pixel pointer tail
        const tailX = clamp(Math.round(ch.x), bx + 8, bx + bw - 8);
        ctx.fillStyle = borderCol;
        ctx.fillRect(tailX - 2, by + bh, 4, 3);
        ctx.fillStyle = '#070812';
        ctx.fillRect(tailX - 1, by + bh - 1, 2, 2);

        // Crisp live market price text
        ctx.fillStyle = '#f4f1ea';
        ctx.fillText(txt, bx + 9, by + Math.round(bh / 2) + 0.5);
        ctx.restore();
      }
    }

    /* ----------------------------------------------------------------------
       LIVE PIXL EVENT LISTENERS ('pixl:snapshot', 'pixl:ticks', 'pixl:select', 'pixl:motion')
       ---------------------------------------------------------------------- */
    window.addEventListener('pixl:snapshot', (e) => {
      const snap = e.detail;
      if (snap?.quotes) {
        snap.quotes.forEach((q) => fallbackQuotes.set(q.id, q));
      }
      if (snap?.derived) fallbackDerived = snap.derived;

      // Seed initial live speech bubbles on all 3 characters right away
      ['aurum', 'bully', 'ursa'].forEach((k, idx) => {
        const c = sim.chars.find((it) => it.key === k);
        if (c) popSpeechBubble(c, null, null, 4.6 - idx * 0.5);
      });

      updateBioBar();
      requestRepaint();
    });

    window.addEventListener('pixl:ticks', (e) => {
      const detail = e.detail;
      if (!detail) return;
      if (detail.derived) fallbackDerived = detail.derived;
      const updates = detail.updates || [];
      const now = performance.now();

      for (let i = 0; i < updates.length; i++) {
        const u = updates[i];
        if (!u || !u.id) continue;
        const existing = fallbackQuotes.get(u.id) || {};
        const prevPrice = existing.price;
        fallbackQuotes.set(u.id, Object.assign(existing, u));

        // Notify any character tracking this live symbol
        sim.chars.forEach((ch) => {
          if (!ch.tracked.includes(u.id)) return;
          if (now - ch.lastTickReact < 2100) return;
          ch.lastTickReact = now;

          const q = getQuote(u.id);
          if (!q || q.price == null) return;
          const up = prevPrice != null ? q.price >= prevPrice : (q.changePct || 0) >= 0;

          popSpeechBubble(
            ch,
            `${q.name} ${fmtQuotePrice(q)} ${fmtPct(q.changePct, 2)}`,
            up,
            3.4
          );

          if (!sim.reducedMotion && !sim.motionPaused && sim.dragChar !== ch && ch.z === 0) {
            if (up) {
              ch.vz = 75;
              ch.emote = 'jump';
              ch.emoteTimer = 0.45;
            } else if ((q.changePct || 0) < -0.35) {
              ch.emote = 'panic';
              ch.emoteTimer = 0.55;
            }
          }
        });
      }

      updateBioBar();
      requestRepaint();
    });

    window.addEventListener('pixl:select', (e) => {
      const id = e.detail?.id;
      if (!id) return;
      const owner = sim.chars.find((c) => c.primaryId === id || c.secondaryId === id);
      if (owner && !sim.hoveredChar) {
        sim.inspectedChar = owner;
        updateBioBar();
        requestRepaint();
      }
    });

    window.addEventListener('pixl:motion', (e) => {
      sim.motionPaused = Boolean(e.detail?.paused);
      syncLoopState();
      requestRepaint();
    });

    const motionMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    motionMQ.addEventListener?.('change', (e) => {
      sim.reducedMotion = e.matches;
      syncLoopState();
      requestRepaint();
    });

    /* ----------------------------------------------------------------------
       PERFORMANCE-GATED rAF LOOP (IntersectionObserver + document.hidden)
       ---------------------------------------------------------------------- */
    let rafId = 0;
    let lastTs = performance.now();

    function shouldAnimate() {
      return sim.visible && !document.hidden && !sim.reducedMotion && !sim.motionPaused;
    }

    function loop(now) {
      if (!shouldAnimate()) {
        rafId = 0;
        return;
      }
      rafId = requestAnimationFrame(loop);
      // Pit is ambient: 30fps cap keeps it lively without burning the frame budget.
      if (now - lastTs < 32) return;
      const dt = clamp((now - lastTs) / 1000, 0.001, 0.05);
      lastTs = now;
      stepSimulation(dt, now);
      renderFrame(now);
    }

    function syncLoopState() {
      if (shouldAnimate()) {
        if (!rafId) {
          lastTs = performance.now();
          rafId = requestAnimationFrame(loop);
        }
      } else if (rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    }

    function requestRepaint() {
      if (!rafId && sim.visible && !document.hidden) {
        renderFrame(performance.now());
      }
    }

    if ('IntersectionObserver' in window) {
      new IntersectionObserver(
        (entries) => {
          sim.visible = Boolean(entries[0]?.isIntersecting);
          syncLoopState();
          if (sim.visible) requestRepaint();
        },
        { threshold: 0.01 }
      ).observe(host);
    }

    document.addEventListener('visibilitychange', () => {
      syncLoopState();
      if (!document.hidden) requestRepaint();
    });

    if ('ResizeObserver' in window) {
      new ResizeObserver(fitCanvas).observe(stageWrap);
    }
    window.addEventListener('resize', fitCanvas);

    // Hydrate immediately if window.PIXL already holds live quotes, or fallback after 750ms
    fitCanvas();
    if (getAllQuotes().length > 0) {
      const aurum = sim.chars.find((c) => c.key === 'aurum');
      if (aurum) popSpeechBubble(aurum, null, null, 4.2);
    } else {
      setTimeout(() => {
        if (getAllQuotes().length === 0) {
          fetch('/api/snapshot')
            .then((r) => (r.ok ? r.json() : null))
            .then((snap) => {
              if (!snap) return;
              (snap.quotes || []).forEach((q) => fallbackQuotes.set(q.id, q));
              if (snap.derived) fallbackDerived = snap.derived;
              const aurum = sim.chars.find((c) => c.key === 'aurum');
              if (aurum) popSpeechBubble(aurum, null, null, 4.2);
              updateBioBar();
              requestRepaint();
            })
            .catch(() => {});
        }
      }, 750);
    }

    updateBioBar();
    renderFrame(performance.now());
    syncLoopState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountTradingPit, { once: true });
  } else {
    mountTradingPit();
  }
})();
