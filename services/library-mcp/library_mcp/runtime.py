"""Refresh the public snapshot independently of document extraction and tool requests."""
import asyncio
import contextlib
import json
import logging
import os
import ssl
import time
from dataclasses import asdict
from pathlib import Path
from xml.etree.ElementTree import ParseError

import httpx2 as httpx
import truststore

from .catalogue import CATALOGUE_LIMIT, POINTER, SITE, Catalogue, LibraryError, Pointer, published_pages, read_bytes
from .documents import Documents

LOG = logging.getLogger("library_mcp")
MAX_STALE_SECONDS = 24 * 3600


class Runtime:
    def __init__(self, cache_dir: Path, *, refresh: int = 300, denied: set[str] | None = None):
        self.cache_dir = cache_dir
        self.refresh_seconds = refresh
        self.denied = denied or set()
        self.catalogue: Catalogue | None = None
        self.pointer: Pointer | None = None
        self.documents: Documents | None = None
        self.checked_at = 0.0
        self.stale = False
        self.index: asyncio.Task | None = None

    def current(self) -> Catalogue:
        if self.catalogue is None or time.time() - self.checked_at > MAX_STALE_SECONDS:
            raise LibraryError("No verified public catalogue is currently ready. Please retry later.")
        return self.catalogue

    def load_cache(self):
        source = self.cache_dir / "catalogue.json"
        try:
            stored = source.read_bytes()
            if len(stored) > CATALOGUE_LIMIT + 2_000_000:
                raise ValueError("Cached catalogue exceeds size budget")
            cache = json.loads(stored)
            pointer = Pointer.parse(json.dumps(cache["pointer"]).encode())
            checked_at = max(cache["checked_at"], source.stat().st_mtime)
            if not 0 <= time.time() - checked_at <= MAX_STALE_SECONDS:
                return
            self.catalogue = Catalogue(pointer.verify(cache["catalogue"].encode()), set(cache["pages"]), self.denied)
            self.pointer = pointer
            self.checked_at = checked_at
            self.stale = True
        except FileNotFoundError:
            pass
        except (OSError, ValueError, KeyError, TypeError, AttributeError):
            LOG.warning("Failed to restore the verified public snapshot")

    def save_cache(self, data: bytes):
        pointer = asdict(self.pointer)
        pointer["version"] = 1
        pointer["catalogueUrl"] = pointer.pop("url")
        payload = dict(pointer=pointer, checked_at=self.checked_at,
                       pages=sorted(self.catalogue.pages), catalogue=data.decode())
        target = self.cache_dir / "catalogue.json"
        pending = self.cache_dir / "catalogue.pending"
        pending.write_text(json.dumps(payload, ensure_ascii=False), encoding="utf-8")
        pending.replace(target)

    async def refresh_once(self, client: httpx.AsyncClient) -> bool:
        pointer = Pointer.parse(await read_bytes(client, POINTER, 16384))
        changed = pointer != self.pointer or self.catalogue is None
        if changed:
            data = await read_bytes(client, pointer.url, pointer.bytes)
            body = pointer.verify(data)
        try:
            pages = published_pages(await read_bytes(client, SITE + "/sitemap.xml", 2_000_000))
        except (httpx.HTTPError, ParseError, ValueError):
            pages = self.catalogue.pages if self.catalogue else set()
        if changed:
            next_catalogue = Catalogue(body, pages, self.denied)
            old = self.catalogue
            self.catalogue = next_catalogue
            self.pointer = pointer
            if old:
                old.db.close()
            LOG.info("public catalogue release=%s editions=%s", pointer.release, len(next_catalogue.records))
        else:
            self.catalogue.pages = pages
        self.checked_at = time.time()
        self.stale = False
        if changed:
            try:
                self.save_cache(data)
            except OSError as exc:
                LOG.warning("Could not cache the validated catalogue type=%s", type(exc).__name__)
        else:
            target = self.cache_dir / "catalogue.json"
            with contextlib.suppress(OSError):
                os.utime(target, None)
        return changed

    async def cancel_index(self):
        if self.index:
            self.index.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self.index

    async def run(self, client: httpx.AsyncClient):
        while True:
            try:
                async with asyncio.timeout(30):
                    changed = await self.refresh_once(client)
            except (httpx.HTTPError, OSError, ValueError, TypeError, AttributeError, KeyError, TimeoutError) as exc:
                LOG.warning("public catalogue refresh failed type=%s", type(exc).__name__)
                self.stale = True
                changed = False
            if changed:
                await self.cancel_index()
            if self.catalogue and (self.index is None or self.index.done()):
                self.index = asyncio.create_task(self.documents.index(client, self.catalogue))
            await asyncio.sleep(self.refresh_seconds if self.catalogue else min(15, self.refresh_seconds))

    @contextlib.asynccontextmanager
    async def lifespan(self, _server):
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.documents = Documents(self.cache_dir / "passages.sqlite")
        self.load_cache()
        context = truststore.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        async with httpx.AsyncClient(verify=context, timeout=httpx.Timeout(18), headers={
            "User-Agent": "Acuity-Library-MCP/1.0", "Accept-Encoding": "identity",
        }) as client:
            refresh = asyncio.create_task(self.run(client))
            try:
                yield
            finally:
                refresh.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await refresh
                await self.cancel_index()
                if self.catalogue:
                    self.catalogue.db.close()
                self.documents.db.close()
