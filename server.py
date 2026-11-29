"""
PIXLMARKET — HTTP + SSE Real-Time Market Server
===============================================
Serves the zero-framework PIXLMARKET frontend and streams coalesced live
market ticks over native Server-Sent Events (SSE).

Run:
    python server.py
Then open http://127.0.0.1:8765
"""

from __future__ import annotations

import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path
from typing import AsyncGenerator

import uvicorn
from fastapi import FastAPI, Query
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles

from market_engine import MarketEngine

logging.basicConfig(
    level=os.environ.get("PIXLMARKET_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)-7s %(name)s: %(message)s",
)
# Upstream request logs are too chatty at INFO; keep engine status transitions only.
for _noisy in ("httpx", "httpcore"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"

engine = MarketEngine()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await engine.start()
    try:
        yield
    finally:
        await engine.stop()


app = FastAPI(title="PIXLMARKET", version="1.0.0", lifespan=lifespan)


@app.get("/", include_in_schema=False)
async def serve_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html", media_type="text/html; charset=utf-8")


@app.get("/api/snapshot")
async def api_snapshot() -> JSONResponse:
    return JSONResponse(
        content=engine.get_snapshot(),
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/health")
async def api_health() -> JSONResponse:
    return JSONResponse(
        content=engine.get_health(),
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/chart/{asset_id}")
async def api_chart(
    asset_id: str,
    range: str = Query(default="1d", pattern="^(1d|5d|1mo|3mo|1y)$"),
) -> JSONResponse:
    data = await engine.get_chart(asset_id, range)
    status = 404 if "error" in data else 200
    return JSONResponse(content=data, status_code=status, headers={"Cache-Control": "no-store"})


@app.post("/api/refresh")
async def api_refresh() -> JSONResponse:
    await asyncio.gather(
        engine.poll_swissquote_once(),
        engine.poll_nse_once(),
        engine.hydrate_yahoo_charts(initial=False),
        return_exceptions=True,
    )
    return JSONResponse(content=engine.get_snapshot(), headers={"Cache-Control": "no-store"})


@app.get("/api/stream")
async def api_stream() -> StreamingResponse:
    queue = engine.subscribe()

    async def event_gen() -> AsyncGenerator[str, None]:
        try:
            # Send full initial snapshot immediately on connect
            snap = json.dumps(engine.get_snapshot(), separators=(",", ":"))
            yield f"retry: 2500\nevent: snapshot\ndata: {snap}\n\n"
            while True:
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=15.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            engine.unsubscribe(queue)

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


if __name__ == "__main__":
    host = os.environ.get("PIXLMARKET_HOST", "127.0.0.1")
    port = int(os.environ.get("PIXLMARKET_PORT", "8765"))
    uvicorn.run(
        "server:app",
        host=host,
        port=port,
        log_level="info",
        access_log=False,
    )
