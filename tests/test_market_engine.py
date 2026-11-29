"""Automated tests for PIXLMARKET backend decoding, derived INR parity, and API endpoints.

The default suite is fully offline: network-facing engine methods are stubbed so
runs are fast and deterministic. Set PIXLMARKET_LIVE=1 to additionally exercise
the real upstream feeds.
"""

from __future__ import annotations

import asyncio
import base64
import json
import os
import re
import struct
import time
from datetime import datetime, timezone
from pathlib import Path

import httpx
import pytest
from fastapi.testclient import TestClient

import market_engine as me
from market_engine import (
    BY_ID,
    INSTRUMENTS,
    TROY_OZ_TO_GRAMS,
    MarketEngine,
    compute_derived_metrics,
    compute_market_state,
    decode_yahoo_pricing,
)
from server import app, engine


def _encode_varint(value: int) -> bytes:
    out = bytearray()
    while True:
        b = value & 0x7F
        value >>= 7
        if value:
            out.append(b | 0x80)
        else:
            out.append(b)
            break
    return bytes(out)


def _encode_sint(value: int) -> int:
    return (value << 1) ^ (value >> 63)


@pytest.fixture
def offline_feeds(monkeypatch: pytest.MonkeyPatch):
    """Replace every outbound feed with a deterministic in-process stub."""

    async def no_hydrate(self, initial: bool = False) -> None:
        return None

    async def no_poll(self) -> None:
        return None

    async def fake_chart(self, asset_id: str, range_key: str = "1d") -> dict:
        meta = BY_ID.get(asset_id.upper())
        if meta is None:
            return {"error": "Unknown asset"}
        return {
            "id": meta["id"],
            "symbol": meta["symbol"],
            "range": range_key,
            "bars": [{"t": 1_700_000_000_000, "o": 100.0, "h": 101.0, "l": 99.0, "c": 100.5, "v": 10}],
            "fetchedAt": 1_700_000_000_000,
        }

    monkeypatch.setattr(MarketEngine, "_run_yahoo_ws_loop", lambda self: None)
    monkeypatch.setattr(MarketEngine, "hydrate_yahoo_charts", no_hydrate)
    monkeypatch.setattr(MarketEngine, "poll_swissquote_once", no_poll)
    monkeypatch.setattr(MarketEngine, "poll_nse_once", no_poll)
    monkeypatch.setattr(MarketEngine, "poll_ecb_once", no_poll)
    monkeypatch.setattr(MarketEngine, "get_chart", fake_chart)
    yield


def test_decode_yahoo_pricing_protobuf():
    # Build synthetic Yahoo PricingData protobuf packet:
    # field 1 (string id) = "GC=F"
    # field 2 (float price) = 3650.5
    # field 3 (sint64 time) = 1795797875000
    # field 8 (float changePct) = 1.25
    # field 12 (float change) = 45.1
    buf = bytearray()
    sym = b"GC=F"
    buf += _encode_varint((1 << 3) | 2) + _encode_varint(len(sym)) + sym
    buf += _encode_varint((2 << 3) | 5) + struct.pack("<f", 3650.5)
    buf += _encode_varint((3 << 3) | 0) + _encode_varint(_encode_sint(1795797875000))
    buf += _encode_varint((8 << 3) | 5) + struct.pack("<f", 1.25)
    buf += _encode_varint((12 << 3) | 5) + struct.pack("<f", 45.1)

    decoded = decode_yahoo_pricing(base64.b64encode(bytes(buf)).decode("ascii"))
    assert decoded is not None
    assert decoded["symbol"] == "GC=F"
    assert abs(decoded["price"] - 3650.5) < 1e-2
    assert decoded["ts"] == 1795797875000
    assert abs(decoded["changePct"] - 1.25) < 1e-3
    assert abs(decoded["change"] - 45.1) < 1e-2


def test_compute_derived_inr_bullion_and_breadth():
    quotes = {
        "XAU": {"price": 3600.0, "changePct": 1.2},
        "XAG": {"price": 40.0, "changePct": 2.4},
        "WTI": {"price": 80.0, "changePct": -0.8},
        "USDINR": {"price": 90.0, "changePct": 0.2},
        "USDJPY": {"price": 150.0, "changePct": 0.1},
        "USDCHF": {"price": 0.85, "changePct": -0.1},
    }
    derived = compute_derived_metrics(quotes)

    expected_gold_10g = round((3600.0 * 90.0 / TROY_OZ_TO_GRAMS) * 10.0, 2)
    expected_silver_1kg = round((40.0 * 90.0 / TROY_OZ_TO_GRAMS) * 1000.0, 2)
    assert derived["goldInr10g"] == expected_gold_10g
    assert derived["silverInr1kg"] == expected_silver_1kg
    assert derived["goldSilverRatio"] == 90.0
    assert derived["wtiInrBbl"] == 7200.0
    assert derived["jpy100Inr"] == 60.0
    assert derived["breadth"]["advancers"] == 4
    assert derived["breadth"]["decliners"] == 2
    assert derived["breadth"]["unchanged"] == 0
    assert derived["breadth"]["evaluated"] == 6


def test_server_endpoints_and_catalog_size(offline_feeds):
    assert len(INSTRUMENTS) == 72

    with TestClient(app) as client:
        # Seed every instrument so snapshot assertions do not depend on the network.
        for i, meta in enumerate(INSTRUMENTS):
            engine._apply_quote(meta["id"], 100.0 + i, source="TEST")

        r_idx = client.get("/")
        assert r_idx.status_code == 200
        assert "PIXL MARKET" in r_idx.text

        r_snap = client.get("/api/snapshot")
        assert r_snap.status_code == 200
        snap = r_snap.json()
        assert snap["type"] == "snapshot"
        assert len(snap["quotes"]) == 72
        assert all(q["price"] is not None for q in snap["quotes"])

        r_chart = client.get("/api/chart/XAU?range=1d")
        assert r_chart.status_code == 200
        chart = r_chart.json()
        assert chart["id"] == "XAU"
        assert len(chart["bars"]) > 0

        r_missing = client.get("/api/chart/NOPE?range=1d")
        assert r_missing.status_code == 404

        r_health = client.get("/api/health")
        assert r_health.status_code == 200
        health_payload = r_health.json()
        assert "sources" in health_payload
        assert "hydrated" in health_payload


EXPANDED_COUNTRY_INDICES = {
    "IT": "FTSEMIB",
    "NL": "AEX",
    "SE": "OMX",
    "NO": "OBX",
    "DK": "OMXC25",
    "PL": "WIG20",
    "GR": "ATG",
    "TR": "BIST100",
    "SA": "TASI",
    "ID": "JKSE",
    "MY": "KLCI",
    "NZ": "NZ50",
    "MX": "IPC",
    "CL": "IPSA",
    "AR": "MERVAL",
    "PT": "PSI20",
    "TH": "SET",
    "EG": "EGX30",
    "AT": "ATX",
    "IE": "ISEQ",
}


def test_expanded_country_indices_are_world_and_mapped_in_worldgeo():
    assert len(EXPANDED_COUNTRY_INDICES) == 20
    allowed_regions = {
        "europe",
        "middle_east",
        "east_asia",
        "oceania",
        "north_america",
        "south_america",
        "africa",
    }
    for index_id in EXPANDED_COUNTRY_INDICES.values():
        meta = BY_ID[index_id]
        assert meta["cat"] == "world"
        assert meta["sub"] == "index"
        assert meta["unit"] == "PTS"
        assert meta["dp"] == 2
        assert meta["icon"] == "globe"
        assert meta["featured"] is False
        assert meta["region"] in allowed_regions

    # Each new region must resolve to a LIVE session inside its own window.
    sessions = {
        "europe": datetime(2026, 1, 12, 10, 0, tzinfo=timezone.utc),
        "middle_east": datetime(2026, 1, 12, 10, 0, tzinfo=timezone.utc),
        "east_asia": datetime(2026, 1, 12, 3, 0, tzinfo=timezone.utc),
        "oceania": datetime(2026, 1, 12, 0, 0, tzinfo=timezone.utc),
        "north_america": datetime(2026, 1, 12, 15, 0, tzinfo=timezone.utc),
        "south_america": datetime(2026, 1, 12, 15, 0, tzinfo=timezone.utc),
        "africa": datetime(2026, 1, 12, 10, 0, tzinfo=timezone.utc),
    }
    for index_id in EXPANDED_COUNTRY_INDICES.values():
        meta = BY_ID[index_id]
        assert compute_market_state(meta, sessions[meta["region"]]) == "LIVE"

    geo_path = Path(__file__).resolve().parents[1] / "static" / "worldgeo.js"
    geo = geo_path.read_text(encoding="utf-8")
    pairs = dict(re.findall(r'iso:\s*"([A-Z\-]+)",\s*indexId:\s*"([^"]+)"', geo))
    for iso, index_id in EXPANDED_COUNTRY_INDICES.items():
        assert pairs.get(iso) == index_id, f"{iso} should map to {index_id}"

    # Italy, Austria and Ireland previously shared the STOXX proxy.
    for iso in ("IT", "AT", "IE"):
        assert pairs[iso] != "STOXX"


def test_start_nonblocking_background_hydration(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(MarketEngine, "_run_yahoo_ws_loop", lambda self: None)

    async def scenario():
        eng = MarketEngine()
        gate = asyncio.Event()

        async def slow_hydrate(initial: bool = False) -> None:
            await gate.wait()
            eng._apply_quote("XAU", 3550.0, source="TEST")

        async def noop() -> None:
            return None

        monkeypatch.setattr(eng, "hydrate_yahoo_charts", slow_hydrate)
        monkeypatch.setattr(eng, "poll_swissquote_once", noop)
        monkeypatch.setattr(eng, "poll_nse_once", noop)
        monkeypatch.setattr(eng, "poll_ecb_once", noop)

        t0 = time.perf_counter()
        await eng.start()
        elapsed = time.perf_counter() - t0
        try:
            assert elapsed < 0.2, f"start() blocked for {elapsed:.3f}s"
            assert not eng._hydrated.is_set()
            assert eng.get_health()["hydrated"] is False
            assert await eng.wait_hydrated(timeout=0.05) is False

            gate.set()
            assert await eng.wait_hydrated(timeout=2.0) is True
            assert eng._hydrated.is_set()
            assert eng.get_health()["hydrated"] is True
            assert eng.quotes["XAU"]["price"] == 3550.0
        finally:
            await eng.stop()

    asyncio.run(scenario())


def test_stop_cancels_pending_hydration(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setattr(MarketEngine, "_run_yahoo_ws_loop", lambda self: None)

    async def scenario():
        eng = MarketEngine()
        cancelled = False

        async def hanging_hydrate(initial: bool = False) -> None:
            nonlocal cancelled
            try:
                await asyncio.sleep(60.0)
            except asyncio.CancelledError:
                cancelled = True
                raise

        async def noop() -> None:
            return None

        monkeypatch.setattr(eng, "hydrate_yahoo_charts", hanging_hydrate)
        monkeypatch.setattr(eng, "poll_swissquote_once", noop)
        monkeypatch.setattr(eng, "poll_nse_once", noop)
        monkeypatch.setattr(eng, "poll_ecb_once", noop)

        await eng.start()
        await asyncio.sleep(0.02)
        await eng.stop()
        assert cancelled is True
        assert eng._hydrate_task is None

    asyncio.run(scenario())


def test_http_backoff_retry_after_and_reset():
    async def scenario():
        eng = MarketEngine()

        # Exponential doubling without Retry-After: 10 -> 20 -> 40 -> 80 -> 160 -> 180
        expected_delays = [10.0, 20.0, 40.0, 80.0, 160.0, 180.0, 180.0]
        for expected in expected_delays:
            eng._record_http_error("ecb_fx", 429)
            assert eng.sources["ecb_fx"].status == "RATE_LIMITED"
            assert eng._backoff_sec["ecb_fx"] == expected
            assert eng._is_backed_off("ecb_fx") is True

        eng._reset_backoff("ecb_fx")
        assert eng._is_backed_off("ecb_fx") is False

        # Retry-After parsing and clamping (5..180)
        eng._record_http_error("swissquote", 429, retry_after="2")
        assert eng._backoff_sec["swissquote"] == 5.0
        eng._record_http_error("swissquote", 429, retry_after="37")
        assert eng._backoff_sec["swissquote"] == 37.0
        eng._record_http_error("swissquote", 503, retry_after="999")
        assert eng._backoff_sec["swissquote"] == 180.0
        assert eng.sources["swissquote"].status == "STANDBY"

        # End-to-end mocked HTTP transport across pollers & get_chart
        ecb_mode = {"status": 429, "calls": 0}
        sq_mode = {"status": 429, "calls": 0}
        nse_mode = {"status": 503, "calls": 0}
        yahoo_mode = {"status": 429, "calls": 0}

        def handler(request: httpx.Request) -> httpx.Response:
            host = request.url.host
            if "frankfurter.dev" in host:
                ecb_mode["calls"] += 1
                if ecb_mode["status"] == 429:
                    return httpx.Response(429, headers={"Retry-After": "30"})
                return httpx.Response(200, json={"rates": {"INR": 86.25}})

            if "swissquote.com" in host:
                sq_mode["calls"] += 1
                if sq_mode["status"] != 200:
                    return httpx.Response(sq_mode["status"], headers={"Retry-After": "12"})
                return httpx.Response(
                    200,
                    json=[{"ts": 1_700_000_000_000, "spreadProfilePrices": [{"spreadProfile": "prime", "bid": 3500.0, "ask": 3501.0}]}],
                )

            if "nseindia.com" in host:
                nse_mode["calls"] += 1
                if nse_mode["status"] != 200:
                    return httpx.Response(nse_mode["status"])
                return httpx.Response(200, json={"data": [{"index": "NIFTY 50", "last": 24500.0, "previousClose": 24400.0}]})

            if "finance.yahoo.com" in host:
                yahoo_mode["calls"] += 1
                if yahoo_mode["status"] != 200:
                    return httpx.Response(yahoo_mode["status"], headers={"Retry-After": "15"})
                return httpx.Response(
                    200,
                    json={
                        "chart": {
                            "result": [
                                {
                                    "meta": {"regularMarketPrice": 123.4, "chartPreviousClose": 120.0},
                                    "timestamp": [1_700_000_000 + i * 300 for i in range(10)],
                                    "indicators": {"quote": [{"open": [123.0] * 10, "high": [124.0] * 10, "low": [122.0] * 10, "close": [123.4] * 10, "volume": [100] * 10}]},
                                }
                            ]
                        }
                    },
                )
            return httpx.Response(404)

        eng._client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
        try:
            # 1) ECB 429 skips second poll, then resets on 200
            eng._reset_backoff("ecb_fx")
            await eng.poll_ecb_once()
            assert ecb_mode["calls"] == 1
            assert eng.sources["ecb_fx"].status == "RATE_LIMITED"
            assert eng._is_backed_off("ecb_fx") is True
            await eng.poll_ecb_once()
            assert ecb_mode["calls"] == 1  # skipped while backed off

            eng._backoff_until["ecb_fx"] = time.monotonic() - 1.0
            ecb_mode["status"] = 200
            await eng.poll_ecb_once()
            assert ecb_mode["calls"] == 2
            assert eng._is_backed_off("ecb_fx") is False
            assert eng.sources["ecb_fx"].status == "LIVE"
            assert eng.quotes["USDINR"]["price"] == 86.25

            # 2) Swissquote 429 skips second poll, then resets on 200
            eng._reset_backoff("swissquote")
            await eng.poll_swissquote_once()
            sq_calls_after_429 = sq_mode["calls"]
            assert eng.sources["swissquote"].status == "RATE_LIMITED"
            assert eng._is_backed_off("swissquote") is True
            await eng.poll_swissquote_once()
            assert sq_mode["calls"] == sq_calls_after_429  # skipped while backed off

            eng._backoff_until["swissquote"] = time.monotonic() - 1.0
            sq_mode["status"] = 200
            await eng.poll_swissquote_once()
            assert eng._is_backed_off("swissquote") is False
            assert eng.sources["swissquote"].status == "LIVE"

            # 3) NSE 503 sets FALLBACK + backoff, skips second poll, resets on 200
            await eng.poll_nse_once()
            assert nse_mode["calls"] == 1
            assert eng.sources["nse_direct"].status == "FALLBACK"
            assert eng._is_backed_off("nse_direct") is True
            await eng.poll_nse_once()
            assert nse_mode["calls"] == 1

            eng._backoff_until["nse_direct"] = time.monotonic() - 1.0
            nse_mode["status"] = 200
            await eng.poll_nse_once()
            assert nse_mode["calls"] == 2
            assert eng.sources["nse_direct"].status == "LIVE"
            assert eng.quotes["NIFTY50"]["price"] == 24500.0

            # 4) Yahoo chart hydration + get_chart share yahoo_chart backoff
            await eng.hydrate_yahoo_charts(initial=True)
            y_calls = yahoo_mode["calls"]
            assert eng.sources["yahoo_chart"].status == "RATE_LIMITED"
            assert eng._is_backed_off("yahoo_chart") is True

            # get_chart skips network when backed off and falls back to spark/empty bars
            chart = await eng.get_chart("XAU", "1d")
            assert yahoo_mode["calls"] == y_calls
            assert chart["id"] == "XAU"

            # When backoff expires and Yahoo recovers, get_chart succeeds and resets backoff
            eng._backoff_until["yahoo_chart"] = time.monotonic() - 1.0
            yahoo_mode["status"] = 200
            chart_ok = await eng.get_chart("AAPL", "1d")
            assert len(chart_ok["bars"]) == 10
            assert eng._is_backed_off("yahoo_chart") is False
        finally:
            await eng.stop()

    asyncio.run(scenario())


def test_compute_market_state_sessions_and_dst():
    india_meta = BY_ID["NIFTY50"]
    usa_meta = BY_ID["SP500"]
    fx_meta = BY_ID["EURUSD"]
    comm_meta = BY_ID["XAU"]

    # India IST (UTC+5:30): Mon 2026-01-12
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 3, 29, tzinfo=timezone.utc)) == "CLOSED"  # 08:59 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 3, 30, tzinfo=timezone.utc)) == "PRE"     # 09:00 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 3, 44, tzinfo=timezone.utc)) == "PRE"     # 09:14 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 3, 45, tzinfo=timezone.utc)) == "LIVE"    # 09:15 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 9, 59, tzinfo=timezone.utc)) == "LIVE"    # 15:29 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 12, 10, 0, tzinfo=timezone.utc)) == "CLOSED"  # 15:30 IST
    assert compute_market_state(india_meta, datetime(2026, 1, 10, 6, 0, tzinfo=timezone.utc)) == "CLOSED"   # Sat

    # USA EST (UTC-5): Thu 2026-01-15
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 8, 59, tzinfo=timezone.utc)) == "CLOSED"   # 03:59 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 9, 0, tzinfo=timezone.utc)) == "PRE"       # 04:00 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 14, 29, tzinfo=timezone.utc)) == "PRE"     # 09:29 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 14, 30, tzinfo=timezone.utc)) == "LIVE"    # 09:30 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 20, 59, tzinfo=timezone.utc)) == "LIVE"    # 15:59 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 15, 21, 0, tzinfo=timezone.utc)) == "POST"     # 16:00 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 16, 0, 59, tzinfo=timezone.utc)) == "POST"     # 19:59 EST Thu
    assert compute_market_state(usa_meta, datetime(2026, 1, 16, 1, 0, tzinfo=timezone.utc)) == "CLOSED"    # 20:00 EST Thu

    # USA EDT (UTC-4): Wed 2026-07-15
    assert compute_market_state(usa_meta, datetime(2026, 7, 15, 7, 59, tzinfo=timezone.utc)) == "CLOSED"   # 03:59 EDT
    assert compute_market_state(usa_meta, datetime(2026, 7, 15, 8, 0, tzinfo=timezone.utc)) == "PRE"       # 04:00 EDT
    assert compute_market_state(usa_meta, datetime(2026, 7, 15, 13, 30, tzinfo=timezone.utc)) == "LIVE"    # 09:30 EDT
    assert compute_market_state(usa_meta, datetime(2026, 7, 15, 20, 0, tzinfo=timezone.utc)) == "POST"     # 16:00 EDT
    assert compute_market_state(usa_meta, datetime(2026, 7, 16, 0, 0, tzinfo=timezone.utc)) == "CLOSED"    # 20:00 EDT Wed

    # USA DST transitions in 2026: 2nd Sun in Mar (Mar 8 07:00 UTC) and 1st Sun in Nov (Nov 1 06:00 UTC)
    assert compute_market_state(usa_meta, datetime(2026, 3, 9, 13, 30, tzinfo=timezone.utc)) == "LIVE"     # 09:30 EDT
    assert compute_market_state(usa_meta, datetime(2026, 11, 2, 13, 30, tzinfo=timezone.utc)) == "PRE"     # 08:30 EST
    assert compute_market_state(usa_meta, datetime(2026, 1, 17, 15, 0, tzinfo=timezone.utc)) == "CLOSED"   # Sat

    # 24/5 FX & Commodities: closed Fri >= 22:00 UTC through Sun < 22:00 UTC
    assert compute_market_state(fx_meta, datetime(2026, 1, 16, 21, 59, tzinfo=timezone.utc)) == "LIVE"     # Fri 21:59 UTC
    assert compute_market_state(fx_meta, datetime(2026, 1, 16, 22, 0, tzinfo=timezone.utc)) == "CLOSED"    # Fri 22:00 UTC
    assert compute_market_state(comm_meta, datetime(2026, 1, 17, 12, 0, tzinfo=timezone.utc)) == "CLOSED"  # Sat
    assert compute_market_state(fx_meta, datetime(2026, 1, 18, 21, 59, tzinfo=timezone.utc)) == "CLOSED"   # Sun 21:59 UTC
    assert compute_market_state(comm_meta, datetime(2026, 1, 18, 22, 0, tzinfo=timezone.utc)) == "LIVE"    # Sun 22:00 UTC


def test_crypto_is_live_24_7_and_has_sector_bucket():
    crypto = {"BTC", "ETH", "SOL", "XRP", "DOGE"}
    assert crypto <= set(BY_ID)
    for cid in crypto:
        assert BY_ID[cid]["cat"] == "crypto"
        # Saturday 2026-01-17 12:00 UTC and Sunday 22:00 UTC are closed for FX/equities
        assert compute_market_state(BY_ID[cid], datetime(2026, 1, 17, 12, 0, tzinfo=timezone.utc)) == "LIVE"
        assert compute_market_state(BY_ID[cid], datetime(2026, 1, 18, 22, 0, tzinfo=timezone.utc)) == "LIVE"

    derived = compute_derived_metrics({"BTC": {"price": 90000.0, "changePct": 2.5}})
    assert "crypto" in derived["breadth"]["sectors"]
    assert derived["breadth"]["sectors"]["crypto"] == 2.5


def test_apply_quote_uses_compute_market_state_guard(monkeypatch: pytest.MonkeyPatch):
    eng = MarketEngine()
    # Suppose it's Saturday: Yahoo mistakenly says "LIVE" for NIFTY50 -> guard overrides to "CLOSED"
    monkeypatch.setattr(me, "compute_market_state", lambda meta, now_utc=None: "CLOSED")
    eng._apply_quote("NIFTY50", 24500.0, source="YAHOO WS", state="LIVE")
    assert eng.quotes["NIFTY50"]["state"] == "CLOSED"

    # Extended/Pre/Post/Ref states from upstream are preserved
    eng._apply_quote("SP500", 5900.0, source="YAHOO WS", state="PRE")
    assert eng.quotes["SP500"]["state"] == "PRE"
    eng._apply_quote("USDINR", 86.0, source="ECB REF", state="REF")
    assert eng.quotes["USDINR"]["state"] == "REF"


def test_breadth_ignores_unpopulated_and_vol_indices():
    eng = MarketEngine()
    # Initially all skeleton quotes have price=None, changePct=0.0 -> nothing evaluated
    empty_breadth = compute_derived_metrics(eng.quotes)["breadth"]
    assert empty_breadth["advancers"] == 0
    assert empty_breadth["decliners"] == 0
    assert empty_breadth["unchanged"] == 0
    assert empty_breadth["evaluated"] == 0

    # Populate 4 non-vol instruments (1 adv, 1 dec, 2 unch) + 2 vol indices
    eng._apply_quote("XAU", 3600.0, source="TEST", change_pct=1.25)
    eng._apply_quote("AAPL", 220.0, source="TEST", change_pct=-0.85)
    eng._apply_quote("EURUSD", 1.10, source="TEST", change_pct=0.004)
    eng._apply_quote("USDINR", 86.0, source="TEST", change_pct=-0.005)
    eng._apply_quote("INDIAVIX", 14.5, source="TEST", change_pct=6.5)
    eng._apply_quote("USVIX", 16.2, source="TEST", change_pct=0.0)

    breadth = compute_derived_metrics(eng.quotes)["breadth"]
    assert breadth["advancers"] == 1
    assert breadth["decliners"] == 1
    assert breadth["unchanged"] == 2
    assert breadth["evaluated"] == 4
    # Volatility index still participates in its sector average
    assert breadth["sectors"]["india"] == 6.5


@pytest.mark.skipif(
    os.environ.get("PIXLMARKET_LIVE") != "1",
    reason="set PIXLMARKET_LIVE=1 to exercise the live upstream feeds",
)
def test_live_feeds_smoke():
    for q in engine.quotes.values():
        q["price"] = None
        q["source"] = "INIT"

    with TestClient(app) as client:
        deadline = time.monotonic() + 12.0
        hydrated = False
        while time.monotonic() < deadline:
            if client.get("/api/health").json().get("hydrated"):
                hydrated = True
                break
            time.sleep(0.2)
        assert hydrated, "Engine did not finish initial hydration within 12s"
        snap = client.get("/api/snapshot").json()
        populated = [q for q in snap["quotes"] if q["price"] is not None]
        assert len(populated) >= 24, f"Expected live hydrated quotes, got {len(populated)}"
