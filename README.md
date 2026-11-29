```text
  ╔══════════════════════════════════════════════════════════════════════╗
  ║  ██████╗ ██╗██╗  ██╗██╗         ███╗   ███╗ █████╗ ██████╗ ██╗  ██╗  ║
  ║  ██╔══██╗██║╚██╗██╔╝██║         ████╗ ████║██╔══██╗██╔══██╗██║ ██╔╝  ║
  ║  ██████╔╝██║ ╚███╔╝ ██║         ██╔████╔██║███████║██████╔╝█████╔╝   ║
  ║  ██╔═══╝ ██║ ██╔██╗ ██║         ██║╚██╔╝██║██╔══██║██╔══██╗██╔═██╗   ║
  ║  ██║     ██║██╔╝ ██╗███████╗    ██║ ╚═╝ ██║██║  ██║██║  ██║██║  ██╗  ║
  ║  ╚═╝     ╚═╝╚═╝  ╚═╝╚══════╝    ╚═╝     ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝  ║
  ║   ◈ DARK PIXELATED REAL-TIME GLOBAL MARKET OBSERVATORY // 72 FEEDS ◈ ║
  ╚══════════════════════════════════════════════════════════════════════╝
```

# PIXL MARKET

A completely dark, pixelated real-time global market observatory — featuring a **3D pixelated country globe**, **72 live instruments** (Gold, Silver, Oil, DXY, INR & major FX, Indian NSE/BSE, US NYSE/NASDAQ, 35 world indices, and 24/7 crypto), **interactive 3D Bayer-dithered voxel sculptures**, an **interactive pixel trading pit** with 7 animated characters, a living Mumbai ↔ Wall Street pixel background world, velocity-reactive ticker tape, magnetic 3D-tilt cards, duotone benchmark arenas, a FLIP-sorted registry, 8-bit WebAudio micro-SFX, `⌘K` command palette, and `PERF` telemetry HUD. Crypto streams around the clock; when equity/FX sessions are closed, a clearly badged **simulated tape** keeps every displayed value moving — without ever faking LIVE or crypto quotes.

## Tracked Markets (72 Instruments + Local Derived Parity)

- **Commodities**: Gold (`XAU/USD` + live `₹/10g 24K`), Silver (`XAG/USD` + live `₹/kg`), WTI Crude Oil (`CL=F`), Brent Crude (`BZ=F`)
- **US Dollar & Top Currencies**: US Dollar Index (`DXY`), `USD/INR`, `EUR/USD`, `GBP/USD`, `USD/JPY`, `USD/CHF`, `EUR/INR`, `GBP/INR` (+ live INR parity ribbon)
- **Indian Stock Market (NSE / BSE)**: `NIFTY 50`, `SENSEX`, `BANK NIFTY`, `INDIA VIX`, plus `RELIANCE`, `TCS`, `HDFC BANK`, `INFOSYS`, `ICICI BANK`, `SBI`
- **Global Indices (35 country benchmarks on the 3D globe, cyan political borders)**: `S&P/TSX`, `BOVESPA`, `FTSE 100`, `DAX 40`, `CAC 40`, `SMI`, `IBEX 35`, `EURO STOXX 50`, `NIKKEI 225`, `HANG SENG`, `SHANGHAI`, `KOSPI`, `ASX 200`, `TA-125`, `JSE ALL SHARE`, plus 20 more national benchmarks
- **American Stock Market (NYSE / NASDAQ)**: `S&P 500`, `NASDAQ`, `DOW JONES`, `CBOE VIX`, plus `APPLE`, `NVIDIA`, `MICROSOFT`, `AMAZON`, `ALPHABET`, `META`
- **Crypto (24/7)**: `BTC-USD`, `ETH-USD`, `SOL-USD`, `XRP-USD`, `DOGE-USD` — the only instruments that never close

## Simulated Closed-Session Tape

Real exchanges stop printing on weekends and outside session hours, so PIXLMARKET runs a **client-side simulated tape** for closed equity, FX and commodity quotes. It is on by default, applies a small mean-reverting walk around `prevClose` (clamped to ±2.5%), and labels affected rows, the hero badge and ticker with **SIM**. Simulated moves update the same tables, cards, charts and globe events as real ticks, but are silent (no SFX). **LIVE quotes and crypto are never simulated**, and any real SSE update immediately clears the `SIM` flag. Turn the tape off with the **SIM** chrome control or the command palette.

## Zero-API-Key Direct Real-Time Architecture

Instead of relying on a single paid/rate-limited third-party aggregator, `market_engine.py` streams directly from multiple primary public endpoints and fans out coalesced 250 ms micro-deltas to the browser over a single persistent **Server-Sent Events (SSE)** pipe:

1. **Yahoo Finance Live Protobuf WebSocket** (`wss://streamer.finance.yahoo.com`) — sub-second push ticks decoded with a pure-Python protobuf wire parser
2. **Swissquote Institutional Public BBO Feed** — live spot Gold (`XAU/USD`), Silver (`XAG/USD`), and Major FX bid/ask quotes
3. **NSE India Direct Official API** (`nseindia.com/api/allIndices`) — direct Indian exchange indices
4. **ECB Official Reference FX** (`api.frankfurter.dev`) — central-bank FX baseline & failover
5. **Yahoo Direct v8 Chart API** — initial hydration & cached multi-timeframe (`1D`, `5D`, `1M`, `3M`, `1Y`) OHLCV history

## Run Locally

```bash
python server.py
```

Then open **http://127.0.0.1:8765**.

Set `PIXLMARKET_LOG_LEVEL=DEBUG` for verbose engine/feed diagnostics (status transitions are logged at `INFO`).

## Tests

```bash
pip install -r requirements-dev.txt
python -m pytest tests -q           # offline + deterministic
PIXLMARKET_LIVE=1 python -m pytest  # optional live-feed smoke test
```

## Controls

- **`⌘K` / `Ctrl+K` / `/`** — Open the command palette (jump to any of the 72 instruments, switch chart mode, toggle the simulated tape, CRT or motion)
- **Click any ticker, card, or table row** — Load its interactive pixelated chart (`PIXEL` / `CANDLE` / `WAVE`, `1D`–`1Y`)
- **Drag the globe / hover a country / click a hub or mover** — Spin the 3D globe, inspect regional index moves, and chart a leader
- **`SIM` toggle (top chrome)** — Turn the simulated closed-session tape on/off; closed-market values are badged `SIM`, LIVE and crypto quotes stay real
- **`SFX` toggle** — Enable 8-bit terminal micro-sound effects
- **`PERF` toggle** — Inspect live FPS, SSE transport state, tick rate and upstream feed latencies
