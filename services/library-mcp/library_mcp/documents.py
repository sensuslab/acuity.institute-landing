"""Read from a derived passage cache whose visible scope is set by the active release."""
import asyncio
import contextlib
import hashlib
import json
import logging
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path

import httpx2 as httpx

from .catalogue import Asset, Catalogue, Filters, LibraryError, Record, match_query, read_bytes

LOG = logging.getLogger("library_mcp.index")
EXTRACTOR_VERSION = 1
MAX_INPUT = 50 * 1024 * 1024
FORMAT_ORDER = ("markdown", "text", "epub", "pdf", "pptx")


class Documents:
    def __init__(self, cache: Path):
        self.db = sqlite3.connect(cache)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        self.db.executescript("""
            CREATE TABLE IF NOT EXISTS extracted(
                hash TEXT PRIMARY KEY, version INT, chunks INT
            );
            CREATE TABLE IF NOT EXISTS passages(
                hash TEXT, seq INT, heading TEXT, locator TEXT, text TEXT,
                UNIQUE(hash, seq)
            );
            CREATE VIRTUAL TABLE IF NOT EXISTS passage_search USING fts5(
                heading, text, content='passages', content_rowid='rowid',
                tokenize='unicode61 remove_diacritics 2'
            );
            CREATE TRIGGER IF NOT EXISTS passage_insert AFTER INSERT ON passages BEGIN
                INSERT INTO passage_search(rowid, heading, text) VALUES(new.rowid, new.heading, new.text);
            END;
            CREATE TRIGGER IF NOT EXISTS passage_delete AFTER DELETE ON passages BEGIN
                INSERT INTO passage_search(passage_search,rowid,heading,text)
                VALUES('delete',old.rowid,old.heading,old.text);
            END;
        """)
        self.indexed = {row["hash"]: row["chunks"] for row in self.db.execute(
            "SELECT hash,chunks FROM extracted WHERE version=?", (EXTRACTOR_VERSION,))}
        self.failed: set[str] = set()

    def candidates(self, record: Record) -> tuple[Asset, ...]:
        if not record.allows_text():
            return ()
        return tuple(a for fmt in FORMAT_ORDER for a in record.assets if a.format == fmt
                     and a.bytes <= MAX_INPUT and (fmt != "pdf" or not record.details["imageOnly"]))

    def selected(self, record: Record, sha256: str | None = None) -> Asset | None:
        return next((a for a in self.candidates(record) if self.indexed.get(a.sha256)
                     and (sha256 is None or sha256 == a.sha256)), None)

    def indexed_ids(self, catalogue: Catalogue) -> set[str]:
        return {r.id for r in catalogue.all_records() if self.selected(r)}

    def status(self, record: Record) -> dict:
        candidates = self.candidates(record)
        if not record.allows_text():
            state = "full_text_permission_required"
        elif asset := self.selected(record):
            return {"status": "available", "asset": asset.public(), "passage_count": self.indexed[asset.sha256]}
        elif not candidates:
            state = "no_supported_asset_within_size_limit"
        elif all(a.sha256 in self.indexed or a.sha256 in self.failed for a in candidates):
            state = "no_extracted_text"
        else:
            state = "indexing"
        return {"status": state, "passage_count": 0}

    def store(self, asset: Asset, rows: list):
        with self.db:
            self.db.execute("DELETE FROM passages WHERE hash=?", (asset.sha256,))
            self.db.executemany(
                "INSERT INTO passages VALUES (?,?,?,?,?)",
                ((asset.sha256, seq, heading, json.dumps(locator), text)
                 for seq, (heading, locator, text) in enumerate(rows, 1)),
            )
            self.db.execute("INSERT OR REPLACE INTO extracted VALUES (?,?,?)",
                            (asset.sha256, EXTRACTOR_VERSION, len(rows)))
        self.indexed[asset.sha256] = len(rows)

    async def index(self, client: httpx.AsyncClient, catalogue: Catalogue):
        queue = asyncio.Queue()
        records = sorted(catalogue.all_records(), key=lambda r: (
            bool(not self.candidates(r) or self.candidates(r)[0].format != "markdown"),
            r.id.startswith("atlas-"),
        ))
        locks: dict[str, asyncio.Lock] = {}
        self.failed = set()
        for record in records:
            if self.candidates(record):
                queue.put_nowait(record)

        async def work():
            while not queue.empty():
                record = queue.get_nowait()
                for asset in self.candidates(record):
                    async with locks.setdefault(asset.sha256, asyncio.Lock()):
                        if asset.sha256 not in self.indexed and asset.sha256 not in self.failed:
                            try:
                                async with asyncio.timeout(90):
                                    data = await read_bytes(client, asset.url, asset.bytes)
                                    if len(data) != asset.bytes or hashlib.sha256(data).hexdigest() != asset.sha256:
                                        raise ValueError("Asset failed checksum")
                                    extracted = await self.extract(asset, data)
                                self.store(asset, extracted)
                            except (OSError, httpx.HTTPError, ValueError, TimeoutError) as exc:
                                self.failed.add(asset.sha256)
                                LOG.warning("asset extraction failed format=%s type=%s", asset.format, type(exc).__name__)
                        if self.indexed.get(asset.sha256):
                            break

        await asyncio.gather(*(work() for _ in range(4)))
        LOG.info("release=%s passages available for %s editions", catalogue.release, len(self.indexed_ids(catalogue)))

    @staticmethod
    async def extract(asset: Asset, data: bytes) -> list:
        if asset.format in {"markdown", "text"}:
            from .extract import extract
            return await asyncio.to_thread(extract, asset.format, data)
        process = await asyncio.create_subprocess_exec(
            sys.executable, "-m", "library_mcp.extract", asset.format,
            stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.DEVNULL,
        )
        try:
            stdout, _ = await process.communicate(data)
            if process.returncode:
                raise ValueError("Extraction failed")
            return json.loads(stdout)
        finally:
            if process.returncode is None:
                with contextlib.suppress(ProcessLookupError):
                    process.kill()
                await process.wait()

    @staticmethod
    def identifier(record: Record, sha: str, seq: int) -> str:
        return f"{record.id}~{sha}~{EXTRACTOR_VERSION}~{seq}"

    def passage(self, catalogue: Catalogue, record: Record, row: sqlite3.Row, *, include_text=True) -> dict:
        passage = dict(
            passage_id=self.identifier(record, row["hash"], row["seq"]),
            edition_id=record.id, title=record.title, asset_sha256=row["hash"],
            source_url=catalogue.url(record), asset_url=catalogue.assets[row["hash"]].url,
            heading=row["heading"], locator=json.loads(row["locator"]),
            extraction_method=catalogue.assets[row["hash"]].format,
            rights_status=record.rights.get("status", "unspecified"),
            rights_jurisdiction=record.rights.get("jurisdiction"),
            catalogue_release=catalogue.release,
        )
        if include_text:
            passage["text"] = row["text"]
        return passage

    def read_id(self, catalogue: Catalogue, identifier: str) -> dict:
        try:
            slug, sha, version, seq = identifier.split("~")
            seq = int(seq)
        except ValueError as exc:
            raise LibraryError("Invalid passage ID. Use an ID returned by a Library tool.") from exc
        if version != str(EXTRACTOR_VERSION):
            raise LibraryError("That passage uses an older extraction. Run a new search for the edition.")
        record = catalogue.record(slug)
        if self.selected(record, sha) is None:
            raise LibraryError("That passage is unavailable for this catalogue release.")
        result = self.db.execute("SELECT * FROM passages WHERE hash=? AND seq=?", (sha, seq)).fetchone()
        if result is None:
            raise LibraryError("No passage for that ID.")
        return self.passage(catalogue, record, result)

    def outline(self, catalogue: Catalogue, record: Record, sha: str | None, offset: int, limit: int) -> dict:
        asset = self.selected(record, sha)
        if asset is None:
            return self.status(record) | {"entries": [], "next_offset": None}
        rows = self.db.execute(
            "SELECT hash,seq,heading,locator FROM passages WHERE hash=? ORDER BY seq LIMIT ? OFFSET ?",
            (asset.sha256, limit + 1, offset)).fetchall()
        return {"status": "available", "asset": asset.public(),
                "entries": [self.passage(catalogue, record, row, include_text=False) for row in rows[:limit]],
                "next_offset": offset + limit if len(rows) > limit else None}

    def search(self, catalogue: Catalogue, query: str, ids: list[str] | None,
               filters: Filters, limit: int) -> list[dict]:
        match = match_query(query)
        if not match:
            return []
        approved: dict[str, list[Record]] = defaultdict(list)
        indexed = self.indexed_ids(catalogue)
        records = [catalogue.record(slug) for slug in dict.fromkeys(ids)] if ids else catalogue.all_records()
        for record in records:
            if (asset := self.selected(record)) and catalogue.matching(record, filters, indexed):
                approved[asset.sha256].append(record)
        if not approved:
            return []
        matches = self.db.execute("""
            SELECT p.* FROM passage_search
            JOIN passages p ON p.rowid = passage_search.rowid
            WHERE passage_search MATCH ? AND p.hash IN (SELECT value FROM json_each(?))
            ORDER BY bm25(passage_search, 4, 1), p.hash, p.seq LIMIT ?
        """, (match, json.dumps(list(approved)), limit)).fetchall()
        hits = []
        for row in matches:
            for record in approved[row["hash"]]:
                hit = self.passage(catalogue, record, row)
                hit["text"] = hit["text"][:1600]
                hits.append(hit)
                if len(hits) == limit:
                    return hits
        return hits

    def slide(self, catalogue: Catalogue, record: Record, slide_number: int) -> dict:
        asset = next((a for a in self.candidates(record) if a.format == "pptx" and self.indexed.get(a.sha256)), None)
        if asset is None:
            return self.status(record) | {"slide_number": slide_number, "text": None}
        rows = self.db.execute("""
            SELECT * FROM passages WHERE hash=? AND json_extract(locator,'$.slide')=?
            ORDER BY seq LIMIT 5
        """, (asset.sha256, slide_number)).fetchall()
        return {"status": "available" if rows else "no_slide_text", "slide_number": slide_number,
                "passages": [self.passage(catalogue, record, row) for row in rows[:4]],
                "additional_parts_available": len(rows) > 4}
