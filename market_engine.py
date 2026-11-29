"""
PIXLMARKET — Multi-Source Direct Real-Time Market Engine
========================================================
Zero API keys. Zero paid third-party SaaS lock-in.

Sources (hierarchical direct feeds with automatic failover):
  1. Yahoo Finance Live Protobuf WebSocket (wss://streamer.finance.yahoo.com)
     -> Sub-second push ticks for Commodities, FX, US & Indian equities/indices
  2. Swissquote Institutional Public BBO Feed (forex-data-feed.swissquote.com)
     -> Real-time institutional Spot Gold (XAU/USD), Silver (XAG/USD), and Major FX bid/ask
  3. National Stock Exchange of India Direct API (nseindia.com/api/allIndices)
     -> Direct Indian exchange benchmark quotes (NIFTY 50, NIFTY BANK, INDIA VIX)
  4. European Central Bank Official FX via Frankfurter (api.frankfurter.dev)
     -> Official central-bank reference rates as FX baseline & failover
  5. Yahoo Finance Direct v8 Chart Endpoint (query1/query2.finance.yahoo.com)
     -> Initial hydration, intraday sparklines, multi-range OHLCV history, and polling backup
"""

from __future__ import annotations

import asyncio
import base64
import functools
import json
import logging
import math
import struct
import threading
import time
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any, AsyncGenerator

import httpx
import websocket

log = logging.getLogger("pixlmarket.engine")

TROY_OZ_TO_GRAMS = 31.1034768

# Upper bound on chart bars returned by /api/chart. "1y" at daily resolution
# needs ~250 bars, so 400 covers every configured range without truncating.
MAX_CHART_BARS = 400

BROWSER_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json, text/plain, */*",
    "Accept-Language": "en-US,en;q=0.9",
}

# ---------------------------------------------------------------------------
# Instrument Catalog (72 direct live market instruments + derived live ratios)
# ---------------------------------------------------------------------------
INSTRUMENTS: list[dict[str, Any]] = [
    # --- COMMODITIES (METALS & ENERGY) ---
    {"id": "XAU", "symbol": "GC=F", "name": "GOLD", "full": "Gold Spot / COMEX", "cat": "commodities", "sub": "metal", "unit": "USD/oz", "currency": "USD", "dp": 2, "icon": "gold", "featured": True, "sq": "XAU/USD"},
    {"id": "XAG", "symbol": "SI=F", "name": "SILVER", "full": "Silver Spot / COMEX", "cat": "commodities", "sub": "metal", "unit": "USD/oz", "currency": "USD", "dp": 3, "icon": "silver", "featured": True, "sq": "XAG/USD"},
    {"id": "WTI", "symbol": "CL=F", "name": "CRUDE WTI", "full": "WTI Crude Oil Futures", "cat": "commodities", "sub": "energy", "unit": "USD/bbl", "currency": "USD", "dp": 2, "icon": "oil", "featured": True},
    {"id": "BRENT", "symbol": "BZ=F", "name": "BRENT OIL", "full": "Brent Crude Oil Futures", "cat": "commodities", "sub": "energy", "unit": "USD/bbl", "currency": "USD", "dp": 2, "icon": "oil", "featured": True},

    # --- CURRENCIES & US DOLLAR ---
    {"id": "DXY", "symbol": "DX-Y.NYB", "name": "USD INDEX", "full": "US Dollar Index (DXY)", "cat": "currencies", "sub": "index", "unit": "PTS", "currency": "USD", "dp": 3, "icon": "usd", "featured": True},
    {"id": "USDINR", "symbol": "USDINR=X", "name": "USD / INR", "full": "US Dollar to Indian Rupee", "cat": "currencies", "sub": "inr", "unit": "INR", "currency": "INR", "dp": 3, "icon": "inr", "featured": True, "ecb": "INR"},
    {"id": "EURUSD", "symbol": "EURUSD=X", "name": "EUR / USD", "full": "Euro to US Dollar", "cat": "currencies", "sub": "major", "unit": "USD", "currency": "USD", "dp": 4, "icon": "eur", "featured": True, "sq": "EUR/USD", "ecb_inv": "EUR"},
    {"id": "GBPUSD", "symbol": "GBPUSD=X", "name": "GBP / USD", "full": "British Pound to US Dollar", "cat": "currencies", "sub": "major", "unit": "USD", "currency": "USD", "dp": 4, "icon": "gbp", "featured": True, "sq": "GBP/USD", "ecb_inv": "GBP"},
    {"id": "USDJPY", "symbol": "USDJPY=X", "name": "USD / JPY", "full": "US Dollar to Japanese Yen", "cat": "currencies", "sub": "major", "unit": "JPY", "currency": "JPY", "dp": 3, "icon": "jpy", "featured": True, "sq": "USD/JPY", "ecb": "JPY"},
    {"id": "USDCHF", "symbol": "USDCHF=X", "name": "USD / CHF", "full": "US Dollar to Swiss Franc", "cat": "currencies", "sub": "major", "unit": "CHF", "currency": "CHF", "dp": 4, "icon": "chf", "featured": True, "sq": "USD/CHF", "ecb": "CHF"},
    {"id": "EURINR", "symbol": "EURINR=X", "name": "EUR / INR", "full": "Euro to Indian Rupee", "cat": "currencies", "sub": "inr", "unit": "INR", "currency": "INR", "dp": 3, "icon": "eur"},
    {"id": "GBPINR", "symbol": "GBPINR=X", "name": "GBP / INR", "full": "British Pound to Indian Rupee", "cat": "currencies", "sub": "inr", "unit": "INR", "currency": "INR", "dp": 3, "icon": "gbp"},

    # --- INDIAN STOCK MARKET (NSE / BSE) ---
    {"id": "NIFTY50", "symbol": "^NSEI", "name": "NIFTY 50", "full": "NSE NIFTY 50 Benchmark", "cat": "india", "sub": "index", "unit": "PTS", "currency": "INR", "dp": 2, "icon": "india", "bench": True, "nse": "NIFTY 50"},
    {"id": "SENSEX", "symbol": "^BSESN", "name": "SENSEX", "full": "BSE SENSEX 30 Benchmark", "cat": "india", "sub": "index", "unit": "PTS", "currency": "INR", "dp": 2, "icon": "india", "bench": True},
    {"id": "BANKNIFTY", "symbol": "^NSEBANK", "name": "BANK NIFTY", "full": "NSE NIFTY Bank Index", "cat": "india", "sub": "index", "unit": "PTS", "currency": "INR", "dp": 2, "icon": "india", "bench": True, "nse": "NIFTY BANK"},
    {"id": "INDIAVIX", "symbol": "^INDIAVIX", "name": "INDIA VIX", "full": "NSE Volatility Index", "cat": "india", "sub": "vol", "unit": "VOL", "currency": "INR", "dp": 2, "icon": "india", "bench": True, "nse": "INDIA VIX"},
    {"id": "RELIANCE", "symbol": "RELIANCE.NS", "name": "RELIANCE", "full": "Reliance Industries (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},
    {"id": "TCS", "symbol": "TCS.NS", "name": "TCS", "full": "Tata Consultancy Services (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},
    {"id": "HDFCBANK", "symbol": "HDFCBANK.NS", "name": "HDFC BANK", "full": "HDFC Bank Ltd (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},
    {"id": "INFY", "symbol": "INFY.NS", "name": "INFOSYS", "full": "Infosys Ltd (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},
    {"id": "ICICIBANK", "symbol": "ICICIBANK.NS", "name": "ICICI BANK", "full": "ICICI Bank Ltd (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},
    {"id": "SBIN", "symbol": "SBIN.NS", "name": "SBI", "full": "State Bank of India (NSE)", "cat": "india", "sub": "equity", "unit": "INR", "currency": "INR", "dp": 2, "icon": "india"},

    # --- AMERICAN STOCK MARKET (NYSE / NASDAQ) ---
    {"id": "SP500", "symbol": "^GSPC", "name": "S&P 500", "full": "S&P 500 Index", "cat": "usa", "sub": "index", "unit": "PTS", "currency": "USD", "dp": 2, "icon": "usa", "bench": True},
    {"id": "NASDAQ", "symbol": "^IXIC", "name": "NASDAQ", "full": "NASDAQ Composite Index", "cat": "usa", "sub": "index", "unit": "PTS", "currency": "USD", "dp": 2, "icon": "usa", "bench": True},
    {"id": "DOW", "symbol": "^DJI", "name": "DOW JONES", "full": "Dow Jones Industrial Average", "cat": "usa", "sub": "index", "unit": "PTS", "currency": "USD", "dp": 2, "icon": "usa", "bench": True},
    {"id": "USVIX", "symbol": "^VIX", "name": "CBOE VIX", "full": "US Market Volatility Index", "cat": "usa", "sub": "vol", "unit": "VOL", "currency": "USD", "dp": 2, "icon": "usa", "bench": True},
    {"id": "AAPL", "symbol": "AAPL", "name": "APPLE", "full": "Apple Inc. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},
    {"id": "NVDA", "symbol": "NVDA", "name": "NVIDIA", "full": "NVIDIA Corp. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},
    {"id": "MSFT", "symbol": "MSFT", "name": "MICROSOFT", "full": "Microsoft Corp. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},
    {"id": "AMZN", "symbol": "AMZN", "name": "AMAZON", "full": "Amazon.com Inc. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},
    {"id": "GOOGL", "symbol": "GOOGL", "name": "ALPHABET", "full": "Alphabet Inc. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},
    {"id": "META", "symbol": "META", "name": "META", "full": "Meta Platforms Inc. (NASDAQ)", "cat": "usa", "sub": "equity", "unit": "USD", "currency": "USD", "dp": 2, "icon": "usa"},

    # --- GLOBAL INDICES (regional choropleth for the globe) ---
    {"id": "TSX", "symbol": "^GSPTSE", "name": "TSX", "full": "S&P/TSX Composite (Toronto)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "CAD", "dp": 2, "icon": "globe", "region": "north_america"},
    {"id": "BVSP", "symbol": "^BVSP", "name": "BOVESPA", "full": "B3 Bovespa Index (Sao Paulo)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "BRL", "dp": 2, "icon": "globe", "region": "south_america"},
    {"id": "FTSE", "symbol": "^FTSE", "name": "FTSE 100", "full": "FTSE 100 (London)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "GBP", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "DAX", "symbol": "^GDAXI", "name": "DAX 40", "full": "DAX 40 (Frankfurt)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "CAC", "symbol": "^FCHI", "name": "CAC 40", "full": "CAC 40 (Paris)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "SMI", "symbol": "^SSMI", "name": "SMI", "full": "Swiss Market Index (Zurich)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "CHF", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "IBEX", "symbol": "^IBEX", "name": "IBEX 35", "full": "IBEX 35 (Madrid)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "STOXX", "symbol": "^STOXX50E", "name": "EURO STOXX", "full": "Euro Stoxx 50", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe"},
    {"id": "NIKKEI", "symbol": "^N225", "name": "NIKKEI 225", "full": "Nikkei 225 (Tokyo)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "JPY", "dp": 2, "icon": "globe", "region": "east_asia"},
    {"id": "HSI", "symbol": "^HSI", "name": "HANG SENG", "full": "Hang Seng Index (Hong Kong)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "HKD", "dp": 2, "icon": "globe", "region": "east_asia"},
    {"id": "SSEC", "symbol": "000001.SS", "name": "SHANGHAI", "full": "SSE Composite (Shanghai)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "CNY", "dp": 2, "icon": "globe", "region": "east_asia"},
    {"id": "KOSPI", "symbol": "^KS11", "name": "KOSPI", "full": "KOSPI Composite (Seoul)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "KRW", "dp": 2, "icon": "globe", "region": "east_asia"},
    {"id": "ASX", "symbol": "^AXJO", "name": "ASX 200", "full": "S&P/ASX 200 (Sydney)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "AUD", "dp": 2, "icon": "globe", "region": "oceania"},
    {"id": "TA125", "symbol": "^TA125.TA", "name": "TA-125", "full": "Tel Aviv 125", "cat": "world", "sub": "index", "unit": "PTS", "currency": "ILS", "dp": 2, "icon": "globe", "region": "middle_east"},
    {"id": "JSE", "symbol": "^J203.JO", "name": "JSE ALL SHARE", "full": "JSE All Share (Johannesburg)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "ZAR", "dp": 2, "icon": "globe", "region": "africa"},

    # --- COUNTRY INDICES (expanded globe coverage) ---
    {"id": "FTSEMIB", "symbol": "FTSEMIB.MI", "name": "FTSE MIB", "full": "FTSE MIB (Milan)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "AEX", "symbol": "^AEX", "name": "AEX", "full": "AEX 25 (Amsterdam)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "OMX", "symbol": "^OMX", "name": "OMX 30", "full": "OMX Stockholm 30", "cat": "world", "sub": "index", "unit": "PTS", "currency": "SEK", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "OBX", "symbol": "OSEBX.OL", "name": "OSEBX", "full": "Oslo Bors Benchmark", "cat": "world", "sub": "index", "unit": "PTS", "currency": "NOK", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "OMXC25", "symbol": "^OMXC25", "name": "OMXC 25", "full": "OMX Copenhagen 25", "cat": "world", "sub": "index", "unit": "PTS", "currency": "DKK", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "WIG20", "symbol": "WIG20.WA", "name": "WIG 20", "full": "WIG 20 (Warsaw)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "PLN", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "ATG", "symbol": "GD.AT", "name": "ATHEX", "full": "Athens Composite (Athens)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "BIST100", "symbol": "XU100.IS", "name": "BIST 100", "full": "Borsa Istanbul 100", "cat": "world", "sub": "index", "unit": "PTS", "currency": "TRY", "dp": 2, "icon": "globe", "region": "middle_east", "featured": False},
    {"id": "TASI", "symbol": "^TASI.SR", "name": "TASI", "full": "Tadawul All Share (Riyadh)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "SAR", "dp": 2, "icon": "globe", "region": "middle_east", "featured": False},
    {"id": "JKSE", "symbol": "^JKSE", "name": "JKSE", "full": "Jakarta Composite Index", "cat": "world", "sub": "index", "unit": "PTS", "currency": "IDR", "dp": 2, "icon": "globe", "region": "east_asia", "featured": False},
    {"id": "KLCI", "symbol": "^KLSE", "name": "KLCI", "full": "FTSE Bursa Malaysia KLCI", "cat": "world", "sub": "index", "unit": "PTS", "currency": "MYR", "dp": 2, "icon": "globe", "region": "east_asia", "featured": False},
    {"id": "NZ50", "symbol": "^NZ50", "name": "NZX 50", "full": "S&P/NZX 50 (Auckland)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "NZD", "dp": 2, "icon": "globe", "region": "oceania", "featured": False},
    {"id": "IPC", "symbol": "^MXX", "name": "IPC", "full": "S&P/BMV IPC (Mexico City)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "MXN", "dp": 2, "icon": "globe", "region": "north_america", "featured": False},
    {"id": "IPSA", "symbol": "SPIPSA.SN", "name": "IPSA", "full": "S&P IPSA (Santiago)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "CLP", "dp": 2, "icon": "globe", "region": "south_america", "featured": False},
    {"id": "MERVAL", "symbol": "^MERV", "name": "MERVAL", "full": "S&P MERVAL (Buenos Aires)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "ARS", "dp": 2, "icon": "globe", "region": "south_america", "featured": False},
    {"id": "PSI20", "symbol": "PSI20.LS", "name": "PSI 20", "full": "PSI 20 (Lisbon)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "SET", "symbol": "^SET.BK", "name": "SET", "full": "SET Index (Bangkok)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "THB", "dp": 2, "icon": "globe", "region": "east_asia", "featured": False},
    {"id": "EGX30", "symbol": "^CASE30", "name": "EGX 30", "full": "EGX 30 (Cairo)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EGP", "dp": 2, "icon": "globe", "region": "africa", "featured": False},
    {"id": "ATX", "symbol": "^ATX", "name": "ATX", "full": "Austrian Traded Index (Vienna)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},
    {"id": "ISEQ", "symbol": "^ISEQ", "name": "ISEQ", "full": "ISEQ All Share (Dublin)", "cat": "world", "sub": "index", "unit": "PTS", "currency": "EUR", "dp": 2, "icon": "globe", "region": "europe", "featured": False},

    # --- CRYPTO (the only 24/7 instruments in the app) ---
    {"id": "BTC", "symbol": "BTC-USD", "name": "BITCOIN", "full": "Bitcoin / USD Spot", "cat": "crypto", "sub": "crypto", "unit": "USD", "currency": "USD", "dp": 2, "icon": "crypto", "region": "global", "featured": False},
    {"id": "ETH", "symbol": "ETH-USD", "name": "ETHEREUM", "full": "Ethereum / USD Spot", "cat": "crypto", "sub": "crypto", "unit": "USD", "currency": "USD", "dp": 2, "icon": "crypto", "region": "global", "featured": False},
    {"id": "SOL", "symbol": "SOL-USD", "name": "SOLANA", "full": "Solana / USD Spot", "cat": "crypto", "sub": "crypto", "unit": "USD", "currency": "USD", "dp": 4, "icon": "crypto", "region": "global", "featured": False},
    {"id": "XRP", "symbol": "XRP-USD", "name": "XRP", "full": "XRP / USD Spot", "cat": "crypto", "sub": "crypto", "unit": "USD", "currency": "USD", "dp": 4, "icon": "crypto", "region": "global", "featured": False},
    {"id": "DOGE", "symbol": "DOGE-USD", "name": "DOGECOIN", "full": "Dogecoin / USD Spot", "cat": "crypto", "sub": "crypto", "unit": "USD", "currency": "USD", "dp": 4, "icon": "crypto", "region": "global", "featured": False},
]

# Every instrument carries a coarse region for the globe choropleth.
for _inst in INSTRUMENTS:
    if "region" not in _inst:
        _inst["region"] = (
            "south_asia" if _inst["cat"] == "india"
            else "north_america" if _inst["cat"] == "usa"
            else "global"
        )

BY_ID: dict[str, dict[str, Any]] = {x["id"]: x for x in INSTRUMENTS}
BY_SYMBOL: dict[str, dict[str, Any]] = {x["symbol"]: x for x in INSTRUMENTS}
BY_SQ: dict[str, dict[str, Any]] = {x["sq"]: x for x in INSTRUMENTS if "sq" in x}
BY_NSE: dict[str, dict[str, Any]] = {x["nse"]: x for x in INSTRUMENTS if "nse" in x}

# ---------------------------------------------------------------------------
# Pure-Python Protobuf Wire Decoder for Yahoo Finance PricingData
# ---------------------------------------------------------------------------
def _decode_varint(buf: bytes, pos: int) -> tuple[int, int]:
    result = 0
    shift = 0
    length = len(buf)
    while pos < length:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if not (b & 0x80):
            return result, pos
        shift += 7
    return result, pos


def _decode_sint64(n: int) -> int:
    return (n >> 1) ^ -(n & 1)


def decode_yahoo_pricing(raw_b64: str) -> dict[str, Any] | None:
    """Decode base64-encoded Yahoo Finance PricingData protobuf without generated stubs."""
    try:
        buf = base64.b64decode(raw_b64)
    except Exception:
        return None

    pos = 0
    n = len(buf)
    fields: dict[int, Any] = {}
    while pos < n:
        try:
            tag, pos = _decode_varint(buf, pos)
        except Exception:
            break
        field_num = tag >> 3
        wire_type = tag & 7
        if wire_type == 0:
            val, pos = _decode_varint(buf, pos)
            fields[field_num] = val
        elif wire_type == 1:
            if pos + 8 > n:
                break
            fields[field_num] = struct.unpack("<d", buf[pos : pos + 8])[0]
            pos += 8
        elif wire_type == 2:
            ln, pos = _decode_varint(buf, pos)
            if pos + ln > n:
                break
            fields[field_num] = buf[pos : pos + ln].decode("utf-8", errors="replace")
            pos += ln
        elif wire_type == 5:
            if pos + 4 > n:
                break
            fields[field_num] = struct.unpack("<f", buf[pos : pos + 4])[0]
            pos += 4
        else:
            break

    symbol = fields.get(1)
    price = fields.get(2)
    if not isinstance(symbol, str) or not isinstance(price, (int, float)) or not math.isfinite(price):
        return None

    # Field 3 is sint64 epoch-ms; field 9 is sint64 dayVolume
    ts_raw = fields.get(3)
    ts_ms = _decode_sint64(ts_raw) if isinstance(ts_raw, int) else int(time.time() * 1000)
    if ts_ms < 1_000_000_000_000:
        ts_ms = int(time.time() * 1000)

    vol_raw = fields.get(9)
    day_vol = _decode_sint64(vol_raw) if isinstance(vol_raw, int) else None
    if day_vol is not None and day_vol < 0:
        day_vol = None

    mh_map = {0: "PRE", 1: "LIVE", 2: "POST", 3: "EXT", 4: "CLOSED"}
    market_state = mh_map.get(fields.get(7, 1), "LIVE")

    out: dict[str, Any] = {
        "symbol": symbol,
        "price": float(price),
        "ts": ts_ms,
        "exchange": fields.get(5) if isinstance(fields.get(5), str) else None,
        "state": market_state,
    }
    if isinstance(fields.get(8), float) and math.isfinite(fields[8]):
        out["changePct"] = float(fields[8])
    if isinstance(fields.get(12), float) and math.isfinite(fields[12]):
        out["change"] = float(fields[12])
    if day_vol is not None:
        out["volume"] = int(day_vol)
    if isinstance(fields.get(10), float) and fields[10] > 0:
        out["high"] = float(fields[10])
    if isinstance(fields.get(11), float) and fields[11] > 0:
        out["low"] = float(fields[11])
    if isinstance(fields.get(23), float) and fields[23] > 0:
        out["bid"] = float(fields[23])
    if isinstance(fields.get(25), float) and fields[25] > 0:
        out["ask"] = float(fields[25])
    return out


# ---------------------------------------------------------------------------
# Market-Hours-Aware State (Pure stdlib datetime — no zoneinfo/tzdata needed)
# ---------------------------------------------------------------------------
def compute_market_state(meta: dict[str, Any], now_utc: datetime | None = None) -> str:
    """Return 'LIVE', 'PRE', 'POST', or 'CLOSED' for an instrument at now_utc."""
    if now_utc is None:
        now_utc = datetime.now(timezone.utc)
    elif now_utc.tzinfo is None:
        now_utc = now_utc.replace(tzinfo=timezone.utc)
    else:
        now_utc = now_utc.astimezone(timezone.utc)

    cat = meta.get("cat")
    if cat == "crypto":
        # Crypto trades 24/7/365 — always live, regardless of weekday or session.
        return "LIVE"

    if cat == "india":
        ist = now_utc.astimezone(timezone(timedelta(hours=5, minutes=30)))
        if ist.weekday() >= 5:
            return "CLOSED"
        mins = ist.hour * 60 + ist.minute
        if 9 * 60 + 15 <= mins < 15 * 60 + 30:
            return "LIVE"
        if 9 * 60 <= mins < 9 * 60 + 15:
            return "PRE"
        return "CLOSED"

    if cat == "usa":
        year = now_utc.year
        mar1 = datetime(year, 3, 1, tzinfo=timezone.utc)
        nov1 = datetime(year, 11, 1, tzinfo=timezone.utc)
        # US DST: 2nd Sunday in March 07:00 UTC to 1st Sunday in November 06:00 UTC
        dst_start = datetime(year, 3, 8 + (6 - mar1.weekday()) % 7, 7, 0, tzinfo=timezone.utc)
        dst_end = datetime(year, 11, 1 + (6 - nov1.weekday()) % 7, 6, 0, tzinfo=timezone.utc)
        et_offset = timedelta(hours=-4) if dst_start <= now_utc < dst_end else timedelta(hours=-5)
        et = now_utc.astimezone(timezone(et_offset))
        if et.weekday() >= 5:
            return "CLOSED"
        mins = et.hour * 60 + et.minute
        if 9 * 60 + 30 <= mins < 16 * 60:
            return "LIVE"
        if 4 * 60 <= mins < 9 * 60 + 30:
            return "PRE"
        if 16 * 60 <= mins < 20 * 60:
            return "POST"
        return "CLOSED"

    if cat == "world":
        # Regional index sessions, approximated in UTC (weekday only).
        if now_utc.weekday() >= 5:
            return "CLOSED"
        windows = {
            "north_america": (13 * 60 + 30, 20 * 60 + 30),
            "south_america": (13 * 60, 20 * 60),
            "europe": (7 * 60 + 30, 16 * 60),
            "africa": (7 * 60, 15 * 60),
            "oceania": (23 * 60 + 30, 5 * 60 + 30),
            "middle_east": (7 * 60 + 45, 15 * 60 + 25),
            "east_asia": (0, 7 * 60),
        }
        start, end = windows.get(meta.get("region"), (0, 24 * 60))
        mins = now_utc.hour * 60 + now_utc.minute
        live = (start <= mins < end) if start <= end else (mins >= start or mins < end)
        return "LIVE" if live else "CLOSED"

    if cat in ("commodities", "currencies"):
        wd = now_utc.weekday()
        if (wd == 4 and now_utc.hour >= 22) or wd == 5 or (wd == 6 and now_utc.hour < 22):
            return "CLOSED"
        return "LIVE"

    return "LIVE"


# ---------------------------------------------------------------------------
# Derived Local Computations (Zero extra network requests)
# ---------------------------------------------------------------------------
def compute_derived_metrics(quotes: dict[str, dict[str, Any]]) -> dict[str, Any]:
    xau = quotes.get("XAU", {}).get("price")
    xag = quotes.get("XAG", {}).get("price")
    wti = quotes.get("WTI", {}).get("price")
    usdinr = quotes.get("USDINR", {}).get("price")
    eurusd = quotes.get("EURUSD", {}).get("price")
    gbpusd = quotes.get("GBPUSD", {}).get("price")
    usdjpy = quotes.get("USDJPY", {}).get("price")
    usdchf = quotes.get("USDCHF", {}).get("price")
    eurinr = quotes.get("EURINR", {}).get("price")
    gbpinr = quotes.get("GBPINR", {}).get("price")

    derived: dict[str, Any] = {}
    if xau and usdinr:
        gold_10g_inr = (xau * usdinr / TROY_OZ_TO_GRAMS) * 10.0
        derived["goldInr10g"] = round(gold_10g_inr, 2)
    if xag and usdinr:
        silver_1kg_inr = (xag * usdinr / TROY_OZ_TO_GRAMS) * 1000.0
        derived["silverInr1kg"] = round(silver_1kg_inr, 2)
    if xau and xag and xag > 0:
        derived["goldSilverRatio"] = round(xau / xag, 2)
    if xau and wti and wti > 0:
        derived["goldOilRatio"] = round(xau / wti, 2)
    if wti and usdinr:
        derived["wtiInrBbl"] = round(wti * usdinr, 2)
    if usdinr and usdjpy and usdjpy > 0:
        derived["jpy100Inr"] = round((usdinr / usdjpy) * 100.0, 3)
    if usdinr and usdchf and usdchf > 0:
        derived["chfInr"] = round(usdinr / usdchf, 3)
    if eurinr:
        derived["eurInr"] = round(eurinr, 3)
    elif eurusd and usdinr:
        derived["eurInr"] = round(eurusd * usdinr, 3)
    if gbpinr:
        derived["gbpInr"] = round(gbpinr, 3)
    elif gbpusd and usdinr:
        derived["gbpInr"] = round(gbpusd * usdinr, 3)
    if usdinr:
        derived["usdInr"] = round(usdinr, 3)

    # Market breadth & sector impulse (used by the Pixel-Matrix Pulse Canvas!)
    sectors: dict[str, list[float]] = {"commodities": [], "currencies": [], "india": [], "usa": [], "world": [], "crypto": []}
    adv = 0
    dec = 0
    unch = 0
    abs_moves: list[float] = []
    for item in INSTRUMENTS:
        q = quotes.get(item["id"])
        if not q or ("price" in q and q["price"] is None) or q.get("changePct") is None:
            continue
        pct = float(q["changePct"])
        sectors[item["cat"]].append(pct)
        if item["sub"] == "vol":
            continue
        if pct > 0.005:
            adv += 1
        elif pct < -0.005:
            dec += 1
        else:
            unch += 1
        abs_moves.append(abs(pct))

    sector_avg = {
        k: round(sum(v) / len(v), 3) if v else 0.0
        for k, v in sectors.items()
    }
    vol_index = round(sum(abs_moves) / len(abs_moves), 3) if abs_moves else 0.5
    derived["breadth"] = {
        "advancers": adv,
        "decliners": dec,
        "unchanged": unch,
        "evaluated": adv + dec + unch,
        "volatility": vol_index,
        "sectors": sector_avg,
    }
    return derived


# ---------------------------------------------------------------------------
# Real-Time Market Engine
# ---------------------------------------------------------------------------
@dataclass
class SourceHealth:
    name: str
    status: str = "INIT"
    latency_ms: float = 0.0
    last_ok: float = 0.0
    ticks: int = 0
    errors: int = 0

    def to_dict(self) -> dict[str, Any]:
        return {
            "name": self.name,
            "status": self.status,
            "latencyMs": round(self.latency_ms, 1),
            "ageSec": round(time.time() - self.last_ok, 1) if self.last_ok else None,
            "ticks": self.ticks,
            "errors": self.errors,
        }


class MarketEngine:
    def __init__(self) -> None:
        self.quotes: dict[str, dict[str, Any]] = {}
        self.sparklines: dict[str, list[float]] = {}
        self.chart_cache: dict[tuple[str, str], tuple[float, dict[str, Any]]] = {}
        self.dirty_ids: set[str] = set()
        self.subscribers: set[asyncio.Queue[str]] = set()
        self.loop: asyncio.AbstractEventLoop | None = None
        self._stop = False
        self._ws_thread: threading.Thread | None = None
        self._hydrate_task: asyncio.Task[Any] | None = None
        self._hydrated = asyncio.Event()
        self._tasks: list[asyncio.Task[Any]] = []
        self._client: httpx.AsyncClient | None = None
        self._backoff_until: dict[str, float] = {}
        self._backoff_sec: dict[str, float] = {}
        self._tick_times: list[float] = []
        self.total_ticks: int = 0
        self.started_at: float = time.time()

        self.sources: dict[str, SourceHealth] = {
            "yahoo_ws": SourceHealth("YAHOO PROTOBUF WS"),
            "swissquote": SourceHealth("SWISSQUOTE BBO"),
            "nse_direct": SourceHealth("NSE INDIA DIRECT"),
            "yahoo_chart": SourceHealth("YAHOO V8 CHART"),
            "ecb_fx": SourceHealth("ECB FRANKFURTER"),
        }

        # Seed empty skeletons so every instrument always has metadata
        for meta in INSTRUMENTS:
            self.quotes[meta["id"]] = {
                "id": meta["id"],
                "symbol": meta["symbol"],
                "name": meta["name"],
                "full": meta["full"],
                "cat": meta["cat"],
                "sub": meta["sub"],
                "unit": meta["unit"],
                "currency": meta["currency"],
                "dp": meta["dp"],
                "icon": meta["icon"],
                "featured": bool(meta.get("featured")),
                "bench": bool(meta.get("bench")),
                "region": meta.get("region", "global"),
                "price": None,
                "prevClose": None,
                "open": None,
                "high": None,
                "low": None,
                "change": 0.0,
                "changePct": 0.0,
                "volume": None,
                "bid": None,
                "ask": None,
                "state": "SYNC",
                "source": "INIT",
                "ts": int(time.time() * 1000),
                "spark": [],
            }

    async def start(self) -> None:
        self.loop = asyncio.get_running_loop()
        self._stop = False
        self._hydrated.clear()
        log.info("starting engine with %d instruments", len(INSTRUMENTS))

        # Kick off initial hydration in the background so startup returns immediately
        self._hydrate_task = asyncio.create_task(
            self._run_initial_hydration(),
            name="initial-hydration",
        )

        # Start live WebSocket thread (real-time sub-second protobuf push)
        self._ws_thread = threading.Thread(target=self._run_yahoo_ws_loop, daemon=True, name="yahoo-ws")
        self._ws_thread.start()

        # Start lightweight background async loops
        self._tasks = [
            asyncio.create_task(self._swissquote_loop(), name="swissquote-loop"),
            asyncio.create_task(self._nse_loop(), name="nse-loop"),
            asyncio.create_task(self._yahoo_refresh_loop(), name="yahoo-refresh-loop"),
            asyncio.create_task(self._ecb_loop(), name="ecb-loop"),
            asyncio.create_task(self._broadcast_loop(), name="sse-broadcast-loop"),
            asyncio.create_task(self._health_loop(), name="sse-health-loop"),
        ]

    async def _run_initial_hydration(self) -> None:
        """Run initial feed hydration without blocking server startup."""
        try:
            await asyncio.gather(
                self.hydrate_yahoo_charts(initial=True),
                self.poll_swissquote_once(),
                self.poll_nse_once(),
                self.poll_ecb_once(),
                return_exceptions=True,
            )
            priced = sum(1 for q in self.quotes.values() if q["price"] is not None)
            log.info("initial hydration complete: %d/%d instruments priced", priced, len(INSTRUMENTS))
        finally:
            self._hydrated.set()

    async def wait_hydrated(self, timeout: float = 10.0) -> bool:
        """Wait up to timeout seconds for initial hydration to finish."""
        try:
            await asyncio.wait_for(self._hydrated.wait(), timeout=timeout)
            return True
        except asyncio.TimeoutError:
            return False

    async def stop(self) -> None:
        self._stop = True
        if self._hydrate_task is not None:
            if not self._hydrate_task.done():
                self._hydrate_task.cancel()
                await asyncio.gather(self._hydrate_task, return_exceptions=True)
            self._hydrate_task = None
        for t in self._tasks:
            t.cancel()
        await asyncio.gather(*self._tasks, return_exceptions=True)
        self._tasks = []
        if self._client is not None and not self._client.is_closed:
            await self._client.aclose()
        self._client = None
        log.info("engine stopped")

    # -----------------------------------------------------------------------
    # Shared Pooled HTTP Client (one connection set for every direct feed)
    # -----------------------------------------------------------------------
    @asynccontextmanager
    async def _http(self) -> AsyncGenerator[httpx.AsyncClient, None]:
        """Yield the engine's pooled client without closing it on call-site exit."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                headers=BROWSER_HEADERS,
                timeout=6.0,
                limits=httpx.Limits(max_connections=40, max_keepalive_connections=20),
            )
        yield self._client

    def _set_source_status(self, key: str, status: str) -> None:
        """Update a source status and log only real transitions."""
        src = self.sources[key]
        if src.status == status:
            return
        level = logging.INFO if status in ("LIVE", "STANDBY", "FALLBACK", "RECONNECT", "RATE_LIMITED") else logging.DEBUG
        log.log(level, "source %s: %s -> %s", key, src.status, status)
        src.status = status

    def _is_backed_off(self, key: str) -> bool:
        """Return True while the source is inside an active HTTP backoff window."""
        until = self._backoff_until.get(key)
        return until is not None and time.monotonic() < until

    def _record_http_error(self, key: str, status_code: int, retry_after: str | None = None) -> None:
        """Apply Retry-After or exponential backoff (10s..180s) on HTTP 429 or 5xx."""
        if status_code != 429 and not (500 <= status_code <= 599):
            return
        delay: float | None = None
        if retry_after is not None:
            try:
                parsed = float(str(retry_after).strip())
                if math.isfinite(parsed):
                    delay = max(5.0, min(180.0, parsed))
            except ValueError:
                delay = None
        if delay is None:
            prev = self._backoff_sec.get(key, 0.0)
            delay = 10.0 if prev <= 0.0 else min(180.0, prev * 2.0)
        self._backoff_sec[key] = delay
        self._backoff_until[key] = time.monotonic() + delay
        self.sources[key].errors += 1
        if status_code == 429:
            self._set_source_status(key, "RATE_LIMITED")
        else:
            self._set_source_status(key, "FALLBACK" if key == "nse_direct" else "STANDBY")
        log.warning("source %s http %s: backing off %.1fs", key, status_code, delay)

    def _reset_backoff(self, key: str) -> None:
        """Clear any active HTTP backoff state after a successful response."""
        self._backoff_until.pop(key, None)
        self._backoff_sec.pop(key, None)

    # -----------------------------------------------------------------------
    # Internal Quote Updater (thread-safe via loop.call_soon_threadsafe)
    # -----------------------------------------------------------------------
    def _apply_quote(
        self,
        asset_id: str,
        price: float,
        *,
        source: str,
        prev_close: float | None = None,
        change: float | None = None,
        change_pct: float | None = None,
        high: float | None = None,
        low: float | None = None,
        open_p: float | None = None,
        volume: int | None = None,
        bid: float | None = None,
        ask: float | None = None,
        state: str | None = None,
        ts: int | None = None,
        spark: list[float] | None = None,
    ) -> None:
        q = self.quotes.get(asset_id)
        if q is None or not math.isfinite(price) or price <= 0:
            return

        if prev_close is not None and math.isfinite(prev_close) and prev_close > 0:
            q["prevClose"] = float(prev_close)

        old_price = q["price"]
        q["price"] = float(price)
        if open_p is not None and math.isfinite(open_p) and open_p > 0:
            q["open"] = float(open_p)
        if high is not None and math.isfinite(high) and high > 0:
            q["high"] = max(float(high), float(price)) if q["high"] is None else max(float(q["high"]), float(high), float(price))
        elif q["high"] is not None:
            q["high"] = max(float(q["high"]), float(price))
        if low is not None and math.isfinite(low) and low > 0:
            q["low"] = min(float(low), float(price)) if q["low"] is None else min(float(q["low"]), float(low), float(price))
        elif q["low"] is not None:
            q["low"] = min(float(q["low"]), float(price))

        if volume is not None and volume >= 0:
            q["volume"] = int(volume)
        if bid is not None and math.isfinite(bid) and bid > 0:
            q["bid"] = float(bid)
        if ask is not None and math.isfinite(ask) and ask > 0:
            q["ask"] = float(ask)
        meta = BY_ID.get(asset_id)
        if meta is not None:
            resolved_state = state if state in ("REF", "PRE", "POST", "EXT") else compute_market_state(meta)
        else:
            resolved_state = state
        if resolved_state:
            q["state"] = resolved_state

        pc = q["prevClose"]
        if change is not None and math.isfinite(change):
            q["change"] = float(change)
        elif pc and pc > 0:
            q["change"] = float(price) - pc

        if change_pct is not None and math.isfinite(change_pct):
            q["changePct"] = float(change_pct)
        elif pc and pc > 0:
            q["changePct"] = ((float(price) - pc) / pc) * 100.0

        q["source"] = source
        q["ts"] = ts or int(time.time() * 1000)

        if spark is not None and len(spark) >= 2:
            q["spark"] = spark[-48:]
        elif old_price is None or abs(price - old_price) > 1e-9:
            sp = q["spark"]
            if not sp:
                q["spark"] = [round(price, 5)]
            elif len(sp) < 48:
                sp.append(round(price, 5))
            else:
                sp[-1] = round(price, 5)

        now = time.time()
        self.total_ticks += 1
        self._tick_times.append(now)
        # keep last 10s for ticks/sec metric
        cutoff = now - 10.0
        while self._tick_times and self._tick_times[0] < cutoff:
            self._tick_times.pop(0)

        self.dirty_ids.add(asset_id)

    # -----------------------------------------------------------------------
    # Source 1: Yahoo Finance Live Protobuf WebSocket
    # -----------------------------------------------------------------------
    def _run_yahoo_ws_loop(self) -> None:
        all_syms = [m["symbol"] for m in INSTRUMENTS]
        backoff = 1.5
        while not self._stop:
            ws = None
            try:
                t0 = time.perf_counter()
                self._set_source_status("yahoo_ws", "CONNECTING")
                ws = websocket.create_connection(
                    "wss://streamer.finance.yahoo.com/",
                    timeout=12,
                    header=[f"User-Agent: {BROWSER_HEADERS['User-Agent']}"],
                )
                ws.send(json.dumps({"subscribe": all_syms}))
                self._set_source_status("yahoo_ws", "LIVE")
                self.sources["yahoo_ws"].latency_ms = (time.perf_counter() - t0) * 1000.0
                self.sources["yahoo_ws"].last_ok = time.time()
                backoff = 1.5
                ws.settimeout(20.0)

                while not self._stop:
                    try:
                        raw = ws.recv()
                    except websocket.WebSocketTimeoutException:
                        # keepalive re-subscribe gently
                        ws.send(json.dumps({"subscribe": all_syms}))
                        continue
                    if not raw:
                        break
                    parsed = decode_yahoo_pricing(raw)
                    if not parsed:
                        continue
                    meta = BY_SYMBOL.get(parsed["symbol"])
                    if not meta:
                        continue

                    self.sources["yahoo_ws"].ticks += 1
                    self.sources["yahoo_ws"].last_ok = time.time()

                    # Don't overwrite Swissquote spot metals with futures tick unless Swissquote stale
                    if meta.get("sq") and (time.time() - self.sources["swissquote"].last_ok) < 12.0:
                        # Still update volume/high/low metadata quietly if needed, keep spot price crisp
                        continue

                    if self.loop and not self.loop.is_closed():
                        self.loop.call_soon_threadsafe(
                            functools.partial(
                                self._apply_quote,
                                meta["id"],
                                parsed["price"],
                                source="YAHOO WS",
                                change=parsed.get("change"),
                                change_pct=parsed.get("changePct"),
                                high=parsed.get("high"),
                                low=parsed.get("low"),
                                volume=parsed.get("volume"),
                                bid=parsed.get("bid"),
                                ask=parsed.get("ask"),
                                state=parsed.get("state", "LIVE"),
                                ts=parsed.get("ts"),
                            )
                        )
            except Exception as exc:
                self.sources["yahoo_ws"].errors += 1
                self._set_source_status("yahoo_ws", "RECONNECT")
                log.warning("yahoo ws error: %s", exc)
            finally:
                if ws is not None:
                    try:
                        ws.close()
                    except Exception:
                        pass
            if not self._stop:
                time.sleep(min(backoff, 15.0))
                backoff = min(backoff * 1.6, 15.0)

    # -----------------------------------------------------------------------
    # Source 2: Swissquote Institutional Direct BBO Feed (Spot Gold, Silver, Major FX)
    # -----------------------------------------------------------------------
    async def poll_swissquote_once(self) -> None:
        if self._is_backed_off("swissquote"):
            return
        pairs = list(BY_SQ.keys())
        t0 = time.perf_counter()
        ok_count = 0
        http_err: tuple[int, str | None] | None = None
        async with self._http() as client:
            async def fetch_pair(pair: str) -> None:
                nonlocal ok_count, http_err
                if self._is_backed_off("swissquote"):
                    return
                try:
                    url = f"https://forex-data-feed.swissquote.com/public-quotes/bboquotes/instrument/{pair}"
                    r = await client.get(url, timeout=5.0)
                    if r.status_code == 429 or 500 <= r.status_code <= 599:
                        if http_err is None or r.status_code == 429:
                            http_err = (r.status_code, r.headers.get("Retry-After"))
                        return
                    if r.status_code != 200:
                        return
                    data = r.json()
                    if not data or not isinstance(data, list):
                        return
                    # Prefer 'standard' or 'prime' or first available spread profile
                    profiles = data[0].get("spreadProfilePrices") or []
                    if not profiles:
                        return
                    chosen = next((p for p in profiles if p.get("spreadProfile") in ("prime", "standard")), profiles[0])
                    bid = float(chosen["bid"])
                    ask = float(chosen["ask"])
                    mid = (bid + ask) / 2.0
                    meta = BY_SQ[pair]
                    ts = int(data[0].get("ts") or time.time() * 1000)
                    # Note: For Gold/Silver spot, keep previousClose aligned with spot baseline if futures differed
                    q = self.quotes[meta["id"]]
                    if q["prevClose"] is not None and q["source"] != "SWISSQUOTE BBO" and meta["id"] in ("XAU", "XAG"):
                        # Adjust prevClose proportionally from futures pct if spot differs slightly from futures
                        if q["changePct"] is not None and abs(q["changePct"]) < 25:
                            q["prevClose"] = mid / (1.0 + (q["changePct"] / 100.0))
                    self._apply_quote(
                        meta["id"],
                        mid,
                        source="SWISSQUOTE BBO",
                        bid=bid,
                        ask=ask,
                        state=compute_market_state(meta),
                        ts=ts,
                    )
                    ok_count += 1
                except Exception as exc:
                    self.sources["swissquote"].errors += 1
                    log.debug("swissquote %s quote failed: %s", pair, exc)

            await asyncio.gather(*(fetch_pair(p) for p in pairs))

        if http_err is not None and http_err[0] == 429:
            self._record_http_error("swissquote", http_err[0], http_err[1])
        elif ok_count > 0:
            self._reset_backoff("swissquote")
            self._set_source_status("swissquote", "LIVE")
            self.sources["swissquote"].latency_ms = (time.perf_counter() - t0) * 1000.0
            self.sources["swissquote"].last_ok = time.time()
            self.sources["swissquote"].ticks += ok_count
        elif http_err is not None:
            self._record_http_error("swissquote", http_err[0], http_err[1])
        else:
            self._set_source_status("swissquote", "STANDBY")

    async def _swissquote_loop(self) -> None:
        while not self._stop:
            await asyncio.sleep(3.5)
            try:
                await self.poll_swissquote_once()
            except Exception as exc:
                self.sources["swissquote"].errors += 1
                log.warning("swissquote poll failed: %s", exc)

    # -----------------------------------------------------------------------
    # Source 3: NSE India Direct Official Exchange API
    # -----------------------------------------------------------------------
    async def poll_nse_once(self) -> None:
        if self._is_backed_off("nse_direct"):
            return
        t0 = time.perf_counter()
        nse_headers = {
            **BROWSER_HEADERS,
            "Referer": "https://www.nseindia.com/",
        }
        try:
            async with self._http() as client:
                req_kw = {"headers": nse_headers, "timeout": 6.0, "follow_redirects": True}
                r = await client.get("https://www.nseindia.com/api/allIndices", **req_kw)
                if r.status_code == 429 or 500 <= r.status_code <= 599:
                    self._record_http_error("nse_direct", r.status_code, r.headers.get("Retry-After"))
                    return
                if r.status_code != 200:
                    # Warm cookie once and retry
                    await client.get("https://www.nseindia.com/", **req_kw)
                    r = await client.get("https://www.nseindia.com/api/allIndices", **req_kw)
                if r.status_code == 429 or 500 <= r.status_code <= 599:
                    self._record_http_error("nse_direct", r.status_code, r.headers.get("Retry-After"))
                    return
                if r.status_code != 200:
                    self._set_source_status("nse_direct", "FALLBACK")
                    log.debug("nse allIndices returned http %s", r.status_code)
                    return
                self._reset_backoff("nse_direct")
                payload = r.json()
                rows = payload.get("data") or []
                ok_count = 0
                for row in rows:
                    idx_name = row.get("index")
                    if idx_name not in BY_NSE:
                        continue
                    meta = BY_NSE[idx_name]
                    last = row.get("last")
                    if last is None:
                        continue
                    prev = row.get("previousClose")
                    var = row.get("variation")
                    pct = row.get("percentChange")
                    high = row.get("high")
                    low = row.get("low")
                    open_p = row.get("open")
                    self._apply_quote(
                        meta["id"],
                        float(last),
                        source="NSE DIRECT",
                        prev_close=float(prev) if prev else None,
                        change=float(var) if var is not None else None,
                        change_pct=float(pct) if pct is not None else None,
                        high=float(high) if high else None,
                        low=float(low) if low else None,
                        open_p=float(open_p) if open_p else None,
                        state=compute_market_state(meta),
                    )
                    ok_count += 1
                if ok_count > 0:
                    self._set_source_status("nse_direct", "LIVE")
                    self.sources["nse_direct"].latency_ms = (time.perf_counter() - t0) * 1000.0
                    self.sources["nse_direct"].last_ok = time.time()
                    self.sources["nse_direct"].ticks += ok_count
        except Exception as exc:
            self.sources["nse_direct"].errors += 1
            self._set_source_status("nse_direct", "FALLBACK")
            log.warning("nse poll failed: %s", exc)

    async def _nse_loop(self) -> None:
        while not self._stop:
            await asyncio.sleep(10.0)
            try:
                await self.poll_nse_once()
            except Exception as exc:
                self.sources["nse_direct"].errors += 1
                log.warning("nse loop error: %s", exc)

    # -----------------------------------------------------------------------
    # Source 4: ECB Official FX Baseline via Frankfurter (Failover & Verification)
    # -----------------------------------------------------------------------
    async def poll_ecb_once(self) -> None:
        if self._is_backed_off("ecb_fx"):
            return
        t0 = time.perf_counter()
        try:
            async with self._http() as client:
                r = await client.get("https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR,EUR,GBP,JPY,CHF", timeout=6.0)
                if r.status_code == 429 or 500 <= r.status_code <= 599:
                    self._record_http_error("ecb_fx", r.status_code, r.headers.get("Retry-After"))
                    return
                if r.status_code != 200:
                    log.debug("frankfurter returned http %s", r.status_code)
                    return
                self._reset_backoff("ecb_fx")
                rates = (r.json() or {}).get("rates") or {}
                for meta in INSTRUMENTS:
                    q = self.quotes[meta["id"]]
                    if q["price"] is not None:
                        continue  # only fill if primary live FX hasn't populated yet
                    if "ecb" in meta and meta["ecb"] in rates:
                        val = float(rates[meta["ecb"]])
                        self._apply_quote(meta["id"], val, source="ECB REF", prev_close=val, state="REF")
                    elif "ecb_inv" in meta and meta["ecb_inv"] in rates and rates[meta["ecb_inv"]] > 0:
                        val = 1.0 / float(rates[meta["ecb_inv"]])
                        self._apply_quote(meta["id"], val, source="ECB REF", prev_close=val, state="REF")
                self._set_source_status("ecb_fx", "LIVE")
                self.sources["ecb_fx"].latency_ms = (time.perf_counter() - t0) * 1000.0
                self.sources["ecb_fx"].last_ok = time.time()
                self.sources["ecb_fx"].ticks += 1
        except Exception as exc:
            self.sources["ecb_fx"].errors += 1
            self._set_source_status("ecb_fx", "STANDBY")
            log.warning("frankfurter poll failed: %s", exc)

    async def _ecb_loop(self) -> None:
        while not self._stop:
            await asyncio.sleep(300.0)
            await self.poll_ecb_once()

    # -----------------------------------------------------------------------
    # Source 5: Yahoo Direct v8 Chart Hydration + Intraday Sparklines
    # -----------------------------------------------------------------------
    async def hydrate_yahoo_charts(self, initial: bool = False) -> None:
        if self._is_backed_off("yahoo_chart"):
            return
        t0 = time.perf_counter()
        sem = asyncio.Semaphore(10)
        ok_count = 0
        saw_429: tuple[int, str | None] | None = None
        saw_5xx: tuple[int, str | None] | None = None

        async with self._http() as client:
            async def fetch_one(meta: dict[str, Any]) -> None:
                nonlocal ok_count, saw_429, saw_5xx
                async with sem:
                    if self._is_backed_off("yahoo_chart") or saw_429 is not None:
                        return
                    sym = meta["symbol"]
                    for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                        try:
                            url = f"https://{host}/v8/finance/chart/{sym}?interval=5m&range=1d"
                            r = await client.get(url, timeout=7.0)
                            if r.status_code == 429:
                                saw_429 = (429, r.headers.get("Retry-After"))
                                return
                            if 500 <= r.status_code <= 599:
                                if saw_5xx is None:
                                    saw_5xx = (r.status_code, r.headers.get("Retry-After"))
                                continue
                            if r.status_code != 200:
                                continue
                            data = r.json()
                            res_list = (data.get("chart") or {}).get("result") or []
                            if not res_list:
                                continue
                            res = res_list[0]
                            m = res.get("meta") or {}
                            price = m.get("regularMarketPrice")
                            prev = m.get("chartPreviousClose") or m.get("previousClose")
                            high = m.get("regularMarketDayHigh")
                            low = m.get("regularMarketDayLow")
                            vol = m.get("regularMarketVolume")
                            closes_raw = ((res.get("indicators") or {}).get("quote") or [{}])[0].get("close") or []
                            opens_raw = ((res.get("indicators") or {}).get("quote") or [{}])[0].get("open") or []
                            closes = [round(float(x), 5) for x in closes_raw if x is not None and math.isfinite(x)]
                            open_p = next((float(x) for x in opens_raw if x is not None and math.isfinite(x)), None)

                            # Downsample sparkline evenly to <= 44 points
                            if len(closes) > 44:
                                step = (len(closes) - 1) / 43.0
                                spark = [closes[round(i * step)] for i in range(44)]
                            else:
                                spark = closes

                            if price is None and closes:
                                price = closes[-1]
                            if price is None:
                                continue

                            # Preserve fresher Swissquote BBO spot price for metals/FX if active
                            q_cur = self.quotes[meta["id"]]
                            if not initial and q_cur["source"] == "SWISSQUOTE BBO" and (time.time() - self.sources["swissquote"].last_ok) < 12.0:
                                if spark:
                                    q_cur["spark"] = spark
                                if prev:
                                    # keep ratio consistent for spot vs futures
                                    if meta["id"] not in ("XAU", "XAG"):
                                        q_cur["prevClose"] = float(prev)
                                ok_count += 1
                                return

                            # Preserve fresher NSE direct quote if active
                            if not initial and q_cur["source"] == "NSE DIRECT" and (time.time() - self.sources["nse_direct"].last_ok) < 20.0:
                                if spark:
                                    q_cur["spark"] = spark
                                ok_count += 1
                                return

                            state = compute_market_state(meta)

                            self._apply_quote(
                                meta["id"],
                                float(price),
                                source="YAHOO V8",
                                prev_close=float(prev) if prev else None,
                                high=float(high) if high else (max(closes) if closes else None),
                                low=float(low) if low else (min(closes) if closes else None),
                                open_p=open_p,
                                volume=int(vol) if vol else None,
                                state=state,
                                spark=spark,
                            )
                            ok_count += 1
                            return
                        except Exception as exc:
                            log.debug("yahoo chart %s via %s failed: %s", sym, host, exc)
                            continue
                    self.sources["yahoo_chart"].errors += 1

            await asyncio.gather(*(fetch_one(m) for m in INSTRUMENTS))

        if saw_429 is not None:
            self._record_http_error("yahoo_chart", saw_429[0], saw_429[1])
        elif ok_count > 0:
            self._reset_backoff("yahoo_chart")
            self._set_source_status("yahoo_chart", "LIVE")
            self.sources["yahoo_chart"].latency_ms = (time.perf_counter() - t0) * 1000.0
            self.sources["yahoo_chart"].last_ok = time.time()
            self.sources["yahoo_chart"].ticks += ok_count
        elif saw_5xx is not None:
            self._record_http_error("yahoo_chart", saw_5xx[0], saw_5xx[1])
        else:
            log.warning("yahoo chart hydration returned no quotes")

    async def _yahoo_refresh_loop(self) -> None:
        while not self._stop:
            await asyncio.sleep(30.0)
            try:
                await self.hydrate_yahoo_charts(initial=False)
            except Exception as exc:
                self.sources["yahoo_chart"].errors += 1
                log.warning("yahoo chart refresh failed: %s", exc)

    # -----------------------------------------------------------------------
    # On-Demand Multi-Range OHLCV Chart History (Cached)
    # -----------------------------------------------------------------------
    async def get_chart(self, asset_id: str, range_key: str = "1d") -> dict[str, Any]:
        meta = BY_ID.get(asset_id.upper())
        if not meta:
            return {"error": "Unknown asset"}

        range_cfg = {
            "1d": ("1d", "2m", 15.0),
            "5d": ("5d", "15m", 60.0),
            "1mo": ("1mo", "1h", 180.0),
            "3mo": ("3mo", "1d", 600.0),
            "1y": ("1y", "1d", 900.0),
        }
        yrange, interval, ttl = range_cfg.get(range_key, range_cfg["1d"])
        cache_key = (meta["id"], yrange)
        now = time.time()
        cached = self.chart_cache.get(cache_key)
        if cached and (now - cached[0]) < ttl:
            return cached[1]

        sym = meta["symbol"]
        if not self._is_backed_off("yahoo_chart"):
            last_5xx: tuple[int, str | None] | None = None
            async with self._http() as client:
                for host in ("query1.finance.yahoo.com", "query2.finance.yahoo.com"):
                    try:
                        url = f"https://{host}/v8/finance/chart/{sym}?interval={interval}&range={yrange}"
                        r = await client.get(url, timeout=7.0)
                        if r.status_code == 429:
                            self._record_http_error("yahoo_chart", 429, r.headers.get("Retry-After"))
                            break
                        if 500 <= r.status_code <= 599:
                            last_5xx = (r.status_code, r.headers.get("Retry-After"))
                            continue
                        if r.status_code != 200:
                            continue
                        res_list = ((r.json() or {}).get("chart") or {}).get("result") or []
                        if not res_list:
                            continue
                        self._reset_backoff("yahoo_chart")
                        res = res_list[0]
                        m = res.get("meta") or {}
                        ts_list = res.get("timestamp") or []
                        q_ind = ((res.get("indicators") or {}).get("quote") or [{}])[0]
                        opens = q_ind.get("open") or []
                        highs = q_ind.get("high") or []
                        lows = q_ind.get("low") or []
                        closes = q_ind.get("close") or []
                        vols = q_ind.get("volume") or []

                        bars: list[dict[str, Any]] = []
                        for i, ts_val in enumerate(ts_list):
                            c = closes[i] if i < len(closes) else None
                            if c is None or not math.isfinite(c):
                                continue
                            o = opens[i] if i < len(opens) and opens[i] is not None else c
                            h = highs[i] if i < len(highs) and highs[i] is not None else max(o, c)
                            lo = lows[i] if i < len(lows) and lows[i] is not None else min(o, c)
                            v = vols[i] if i < len(vols) and vols[i] is not None else 0
                            bars.append({
                                "t": int(ts_val) * 1000,
                                "o": round(float(o), 5),
                                "h": round(float(h), 5),
                                "l": round(float(lo), 5),
                                "c": round(float(c), 5),
                                "v": int(v),
                            })

                        # If 1d returned sparse bars (e.g. weekend/holiday), gracefully widen once to 5d
                        if yrange == "1d" and len(bars) < 8:
                            url5 = f"https://{host}/v8/finance/chart/{sym}?interval=15m&range=5d"
                            r5 = await client.get(url5, timeout=7.0)
                            if r5.status_code == 429 or 500 <= r5.status_code <= 599:
                                self._record_http_error("yahoo_chart", r5.status_code, r5.headers.get("Retry-After"))
                            elif r5.status_code == 200:
                                res5 = (((r5.json() or {}).get("chart") or {}).get("result") or [None])[0]
                                if res5:
                                    ts5 = res5.get("timestamp") or []
                                    q5 = ((res5.get("indicators") or {}).get("quote") or [{}])[0]
                                    c5, o5, h5, l5, v5 = (
                                        q5.get("close") or [],
                                        q5.get("open") or [],
                                        q5.get("high") or [],
                                        q5.get("low") or [],
                                        q5.get("volume") or [],
                                    )
                                    bars = []
                                    for i, tv in enumerate(ts5[-90:]):
                                        idx = len(ts5) - min(90, len(ts5)) + i
                                        c = c5[idx] if idx < len(c5) else None
                                        if c is None or not math.isfinite(c):
                                            continue
                                        o = o5[idx] if idx < len(o5) and o5[idx] is not None else c
                                        h = h5[idx] if idx < len(h5) and h5[idx] is not None else max(o, c)
                                        lo = l5[idx] if idx < len(l5) and l5[idx] is not None else min(o, c)
                                        v = v5[idx] if idx < len(v5) and v5[idx] is not None else 0
                                        bars.append({
                                            "t": int(tv) * 1000,
                                            "o": round(float(o), 5),
                                            "h": round(float(h), 5),
                                            "l": round(float(lo), 5),
                                            "c": round(float(c), 5),
                                            "v": int(v),
                                        })

                        payload = {
                            "id": meta["id"],
                            "symbol": sym,
                            "range": yrange,
                            "interval": interval,
                            "prevClose": m.get("chartPreviousClose") or m.get("previousClose"),
                            "currency": meta["currency"],
                            "bars": bars[-MAX_CHART_BARS:],
                            "fetchedAt": int(time.time() * 1000),
                        }
                        self.chart_cache[cache_key] = (now, payload)
                        return payload
                    except Exception as exc:
                        log.debug("chart %s %s via %s failed: %s", meta["id"], yrange, host, exc)
                        continue
            if last_5xx is not None and not self._is_backed_off("yahoo_chart"):
                self._record_http_error("yahoo_chart", last_5xx[0], last_5xx[1])

        # Fallback: build minimal series from current sparkline
        q = self.quotes[meta["id"]]
        now_ms = int(time.time() * 1000)
        sp = q.get("spark") or ([q["price"]] if q["price"] else [])
        bars = [
            {"t": now_ms - (len(sp) - i) * 300_000, "o": v, "h": v, "l": v, "c": v, "v": 0}
            for i, v in enumerate(sp)
        ]
        return {"id": meta["id"], "symbol": sym, "range": yrange, "bars": bars, "fetchedAt": now_ms}

    # -----------------------------------------------------------------------
    # Snapshot & Health Payloads
    # -----------------------------------------------------------------------
    def get_health(self) -> dict[str, Any]:
        now = time.time()
        cutoff = now - 10.0
        recent = [t for t in self._tick_times if t >= cutoff]
        return {
            "serverTime": int(now * 1000),
            "uptimeSec": round(now - self.started_at, 1),
            "hydrated": self._hydrated.is_set(),
            "totalTicks": self.total_ticks,
            "ticksPerSec": round(len(recent) / 10.0, 2),
            "clients": len(self.subscribers),
            "sources": {k: v.to_dict() for k, v in self.sources.items()},
        }

    def get_snapshot(self) -> dict[str, Any]:
        return {
            "type": "snapshot",
            "ts": int(time.time() * 1000),
            "quotes": [self.quotes[m["id"]] for m in INSTRUMENTS],
            "derived": compute_derived_metrics(self.quotes),
            "health": self.get_health(),
        }

    # -----------------------------------------------------------------------
    # Coalesced Server-Sent Events (SSE) Broadcast Hub
    # -----------------------------------------------------------------------
    def subscribe(self) -> asyncio.Queue[str]:
        q: asyncio.Queue[str] = asyncio.Queue(maxsize=64)
        self.subscribers.add(q)
        return q

    def unsubscribe(self, q: asyncio.Queue[str]) -> None:
        self.subscribers.discard(q)

    def _fanout(self, event_name: str, payload: dict[str, Any]) -> None:
        if not self.subscribers:
            return
        msg = f"event: {event_name}\ndata: {json.dumps(payload, separators=(',', ':'))}\n\n"
        stale: list[asyncio.Queue[str]] = []
        for q in list(self.subscribers):
            try:
                if q.full():
                    q.get_nowait()  # drop oldest stale frame rather than stalling
                q.put_nowait(msg)
            except Exception:
                stale.append(q)
        for q in stale:
            self.subscribers.discard(q)

    async def _broadcast_loop(self) -> None:
        """Coalesce high-frequency ticks into smooth 250ms SSE delta frames."""
        while not self._stop:
            await asyncio.sleep(0.25)
            if not self.dirty_ids or not self.subscribers:
                continue
            ids = list(self.dirty_ids)
            self.dirty_ids.clear()
            updates = []
            for aid in ids:
                q = self.quotes[aid]
                updates.append({
                    "id": aid,
                    "price": q["price"],
                    "change": q["change"],
                    "changePct": q["changePct"],
                    "high": q["high"],
                    "low": q["low"],
                    "volume": q["volume"],
                    "bid": q["bid"],
                    "ask": q["ask"],
                    "state": q["state"],
                    "source": q["source"],
                    "ts": q["ts"],
                })
            self._fanout("ticks", {
                "ts": int(time.time() * 1000),
                "updates": updates,
                "derived": compute_derived_metrics(self.quotes),
            })

    async def _health_loop(self) -> None:
        while not self._stop:
            await asyncio.sleep(4.0)
            if self.subscribers:
                self._fanout("health", self.get_health())
