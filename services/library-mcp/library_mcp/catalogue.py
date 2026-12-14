"""Verify and index the Library's published catalogue."""
import base64
import hashlib
import json
import re
import sqlite3
import unicodedata
from collections import Counter, defaultdict
from dataclasses import dataclass
from urllib.parse import urljoin
from xml.etree import ElementTree

import httpx2 as httpx
from pydantic import BaseModel, ConfigDict, Field

SITE = "https://acuity.institute"
LIBRARY = f"{SITE}/library/"
ASSETS = "https://assets.acuity.institute"
POINTER = f"{ASSETS}/library/catalogues/public-latest.json"
CATALOGUE_LIMIT = 16 * 1024 * 1024
FORMATS = {"markdown": "md", "text": "txt", "epub": "epub", "pdf": "pdf", "pptx": "pptx"}
ID = re.compile(r"[a-z0-9][a-z0-9-]{0,159}")
SHA = re.compile(r"[a-f0-9]{64}")
RELEASE = re.compile(r"[a-z0-9][a-z0-9.-]{0,79}")


class LibraryError(ValueError):
    """An error safe to return to an MCP caller."""


class Filters(BaseModel):
    model_config = ConfigDict(extra="forbid")

    collection: str | None = Field(None, max_length=100)
    tradition: str | None = Field(None, max_length=100)
    author: str | None = Field(None, max_length=150)
    translator: str | None = Field(None, max_length=150)
    language: str | None = Field(None, max_length=80)
    period: str | None = Field(None, max_length=100)
    theme: str | None = Field(None, max_length=100)
    publication_year: int | None = None
    kind: str | None = Field(None, max_length=30)
    format: str | None = Field(None, max_length=10)
    rights_status: str | None = Field(None, max_length=80)
    full_text_available: bool | None = None


@dataclass(frozen=True)
class Asset:
    format: str
    sha256: str
    bytes: int

    @property
    def url(self) -> str:
        return f"{ASSETS}/library/assets/{self.sha256}.{FORMATS[self.format]}"

    def public(self) -> dict:
        return dict(format=self.format, sha256=self.sha256, bytes=self.bytes, url=self.url)


def valid_id(value) -> bool:
    return isinstance(value, str) and ID.fullmatch(value) is not None


def words(value: str) -> str:
    value = unicodedata.normalize("NFKD", value.casefold())
    return "".join(char for char in value if not unicodedata.combining(char))


def match_query(query: str) -> str:
    tokens = re.findall(r"[^\W_]+", query, flags=re.UNICODE)[:16]
    return " AND ".join(f'"{token}"*' for token in tokens)


async def read_bytes(client: httpx.AsyncClient, url: str, cap: int) -> bytes:
    async with client.stream("GET", url, follow_redirects=False) as response:
        response.raise_for_status()
        chunks = bytearray()
        async for chunk in response.aiter_bytes(chunk_size=65536):
            chunks.extend(chunk)
            if len(chunks) > cap:
                raise ValueError("Published object exceeds size budget")
        return bytes(chunks)


@dataclass(frozen=True)
class Pointer:
    release: str
    sha256: str
    bytes: int
    url: str

    @classmethod
    def parse(cls, data: bytes):
        body = json.loads(data)
        release, digest, size = (body.get(key) for key in ("release", "sha256", "bytes"))
        if (body.get("version") != 1 or not isinstance(release, str) or not RELEASE.fullmatch(release)
                or not isinstance(digest, str) or not SHA.fullmatch(digest)
                or type(size) is not int or not 0 < size <= CATALOGUE_LIMIT):
            raise ValueError("Invalid public release pointer")
        url = urljoin(ASSETS + "/", body.get("catalogueUrl", ""))
        if url != f"{ASSETS}/library/catalogues/public-{release}.json":
            raise ValueError("Invalid public catalogue URL")
        return cls(release, digest, size, url)

    def verify(self, data: bytes) -> dict:
        if len(data) != self.bytes or hashlib.sha256(data).hexdigest() != self.sha256:
            raise ValueError("Public catalogue checksum mismatch")
        body = json.loads(data)
        if body.get("version") != 1 or body.get("release") != self.release:
            raise ValueError("Public catalogue release mismatch")
        return body


def asset_of(data: dict) -> Asset:
    fmt, digest, size = data.get("format"), data.get("sha256"), data.get("bytes")
    if (fmt not in FORMATS or not isinstance(digest, str) or not SHA.fullmatch(digest)
            or type(size) is not int or size < 1):
        raise ValueError("Invalid Library asset")
    asset = Asset(fmt, digest, size)
    if data.get("url") != asset.url:
        raise ValueError("Invalid immutable asset URL")
    return asset


def as_text(value, limit=6000) -> str:
    return value[:limit] if isinstance(value, str) else ""


def as_strings(value, count=100, length=160) -> list[str]:
    return [part[:length] for part in value[:count] if isinstance(part, str)] if isinstance(value, list) else []


def read_rights(raw: dict) -> dict:
    fields = ("status", "jurisdiction", "license_url", "training_use", "full_text", "notes",
              "personal_use", "download", "redistribution", "mcp_use")
    structured = raw.get("rightsMetadata")
    rights = {key: as_text(structured.get(key)) for key in fields if structured.get(key)} if isinstance(structured, dict) else {}
    if rights.get("license_url") and not rights["license_url"].startswith("https://"):
        rights.pop("license_url")
    rights["notice"] = as_text(raw.get("rights"))
    return rights


@dataclass
class Record:
    id: str
    title: str
    kind: str
    details: dict
    assets: tuple[Asset, ...]
    related: set[str]
    sources: set[str]
    rights: dict

    def summary(self, url: str) -> dict:
        return {key: self.details[key] for key in ("author", "translator", "collection", "language")} | {
            "id": self.id, "title": self.title, "kind": self.kind, "url": url,
            "formats": [asset.format for asset in self.assets],
        }

    def allows_text(self) -> bool:
        full = self.rights.get("full_text")
        scope = self.rights.get("mcp_use")
        if scope is not None and scope != "personal_use":
            return False
        return full == "allowed" or (full is None and scope == "personal_use")


def parse_record(raw, seen_assets, *, kind=None) -> Record | None:
    if raw.get("visibility", "public") != "public" or raw.get("withdrawn") is True:
        return None
    slug, title = raw.get("id"), as_text(raw.get("title"), 350).strip()
    if not valid_id(slug) or not title:
        raise ValueError("Invalid Library record")
    assets = []
    for entry in raw.get("assets", []):
        if entry.get("visibility") == "public":
            asset = asset_of(entry)
            if seen_assets.get(asset.sha256) != asset:
                raise ValueError("Asset missing from public release inventory")
            if asset not in assets:
                assets.append(asset)
    if not assets:
        return None
    meta = raw.get("sourceMetadata") or {}
    provenance = meta.get("provenance") or {}
    details = {key: as_text(raw.get(key), 6000 if key in ("description", "editionNote") else 350)
               for key in ("author", "translator", "subtitle", "collection", "language", "period",
                           "description", "editionNote", "categoryKey", "categoryLabel")}
    details.update(
        tradition=as_text(meta.get("tradition"), 100),
        categoryPath=as_strings(raw.get("categoryPath"), 12),
        alternateTitles=as_strings(meta.get("alternate_titles"), 40),
        tags=as_strings(raw.get("tags"), 40),
        publicationYear=provenance.get("publication_year") if type(provenance.get("publication_year")) is int else None,
        pages=raw.get("pages") if type(raw.get("pages")) is int and raw["pages"] > 0 else None,
        imageOnly=raw.get("imageOnly") is True,
    )
    classification = kind or raw.get("kind")
    if classification not in ("book", "presentation", "overview"):
        raise ValueError("Invalid record classification")
    return Record(slug, title, classification, details, tuple(assets),
                  set(filter(valid_id, raw.get("relatedEditionIds") or [])),
                  set(filter(valid_id, raw.get("sourceBookIds") or [])), read_rights(raw))


def published_pages(sitemap: bytes) -> set[str]:
    prefix = "{http://www.sitemaps.org/schemas/sitemap/0.9}"
    locators = (loc.text or "" for loc in ElementTree.fromstring(sitemap).iter(prefix + "loc"))
    return {url[len(LIBRARY):-1] for url in locators
            if url.startswith(LIBRARY) and url.endswith("/") and valid_id(url[len(LIBRARY):-1])}


class Catalogue:
    def __init__(self, body: dict, pages: set[str], denied: set[str]):
        self.release = body["release"]
        self.pages = pages
        self.records: dict[str, Record] = {}
        self.overviews: dict[str, Record] = {}
        self.children: dict[str, set[str]] = defaultdict(set)
        self.editions: dict[str, set[str]] = defaultdict(set)
        self.categories: dict[str, dict] = {}
        self.assets = {}
        for data in body["assets"]:
            if data.get("visibility") == "public":
                asset = asset_of(data)
                if asset.sha256 in self.assets:
                    raise ValueError("Duplicate asset")
                self.assets[asset.sha256] = asset
        for raw in body["books"]:
            if raw.get("id") in denied:
                continue
            record = parse_record(raw, self.assets)
            if record is None:
                continue
            if record.id in self.records:
                raise ValueError("Duplicate edition ID")
            self.records[record.id] = record
            segments = record.details["categoryKey"].split("/")
            for level, label in enumerate(record.details["categoryPath"], 1):
                key = "/".join(segments[:level])
                category = self.categories.setdefault(key, dict(key=key, label=label, count=0))
                category["count"] += 1
            for data in raw.get("overviews", []):
                if data.get("id") in denied:
                    continue
                overview = parse_record(data, self.assets, kind="overview")
                if overview is None:
                    continue
                existing = self.overviews.setdefault(overview.id, overview)
                if (existing.title != overview.title or existing.assets != overview.assets
                        or existing.rights != overview.rights):
                    raise ValueError("Conflicting overview records")
                existing.sources.update(overview.sources | {record.id})
                self.children[record.id].add(overview.id)
        if set(self.records) & set(self.overviews) or not self.records:
            raise ValueError("Invalid public record inventory")
        for overview in self.overviews.values():
            overview.sources.intersection_update(self.records)
            for source in overview.sources:
                self.children[source].add(overview.id)
        for record in self.records.values():
            for related in record.related.intersection(self.records) - {record.id}:
                self.editions[record.id].add(related)
                self.editions[related].add(record.id)
        self.counts = dict(Counter(record.kind for record in self.records.values()))
        self.asset_count = len({asset.sha256 for record in self.all_records() for asset in record.assets})
        self.db = sqlite3.connect(":memory:")
        self.db.execute("CREATE VIRTUAL TABLE catalogue USING fts5(id UNINDEXED,title,names,tags,category,description, tokenize='unicode61 remove_diacritics 2')")
        self.db.executemany("INSERT INTO catalogue VALUES (?,?,?,?,?,?)", (
            (r.id, " ".join([r.title, r.details["subtitle"], *r.details["alternateTitles"]]),
             " ".join((r.details["author"], r.details["translator"])), " ".join(r.details["tags"]),
             " ".join((r.details["collection"], r.details["categoryLabel"], r.details["tradition"])),
             " ".join((r.details["description"], r.details["period"]))) for r in self.all_records()
        ))

    def all_records(self) -> list[Record]:
        return [*self.records.values(), *self.overviews.values()]

    def record(self, slug: str) -> Record:
        record = self.records.get(slug) or self.overviews.get(slug)
        if record is None:
            raise LibraryError("No public Library record for that ID.")
        return record

    def url(self, record: Record) -> str:
        if record.id in self.pages and record.kind != "overview":
            return f"{LIBRARY}{record.id}/"
        if record.kind == "overview":
            if record.sources:
                return self.url(self.records[min(record.sources)])
            return LIBRARY
        return f"{LIBRARY}?book={record.id}"

    def summary(self, record: Record) -> dict:
        return record.summary(self.url(record))

    def matching(self, record: Record, filters: Filters, indexed: set[str]) -> bool:
        d = record.details
        exact = dict(language=d["language"], period=d["period"], kind=record.kind,
                     rights_status=record.rights.get("status", "unspecified"))
        partial = dict(collection=" ".join([d["collection"], d["categoryKey"], d["categoryLabel"]]),
                       tradition=" ".join([d["tradition"], d["categoryLabel"]]),
                       author=d["author"], translator=d["translator"], theme=" ".join(d["tags"]))
        for key, value in filters.model_dump(exclude_none=True).items():
            if key in exact and words(value) != words(exact[key]):
                return False
            if key in partial and words(value) not in words(partial[key]):
                return False
            if key == "format" and value not in [asset.format for asset in record.assets]:
                return False
            if key == "publication_year" and value != d["publicationYear"]:
                return False
            if key == "full_text_available" and value != (record.id in indexed):
                return False
        return True

    def search(self, query: str, filters: Filters, sort: str, cursor: str | None,
               limit: int, indexed: set[str]) -> tuple[list[Record], str | None, int]:
        exact = words(query.strip())
        match = match_query(query)
        if match:
            rows = self.db.execute("SELECT id,bm25(catalogue,0,10,8,7,6,4) FROM catalogue WHERE catalogue MATCH ?", (match,))
            ranked = [(self.record(slug), score) for slug, score in rows]
        else:
            ranked = [(r, 0.0) for r in self.all_records()] if not exact else []
        ranked = [(r, score) for r, score in ranked if self.matching(r, filters, indexed)]
        if sort == "title":
            ranked.sort(key=lambda hit: (words(hit[0].title), hit[0].id))
        elif sort == "publication_year":
            ranked.sort(key=lambda hit: (hit[0].details["publicationYear"] is None,
                                         hit[0].details["publicationYear"] or 0, words(hit[0].title), hit[0].id))
        else:
            ranked.sort(key=lambda hit: (words(hit[0].title) != exact,
                                         exact not in map(words, hit[0].details["alternateTitles"]),
                                         hit[1], words(hit[0].title), hit[0].id))
        shape = json.dumps([self.release, query, filters.model_dump(), sort], sort_keys=True).encode()
        scope = hashlib.sha256(shape).hexdigest()[:20]
        offset = 0
        if cursor:
            try:
                bound, number = base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode().split(":")
                offset = int(number)
                if bound != scope or not 0 < offset < len(ranked):
                    raise ValueError
            except (ValueError, UnicodeError) as exc:
                raise LibraryError("Invalid cursor for this search and catalogue release.") from exc
        end = offset + limit
        next_cursor = base64.urlsafe_b64encode(f"{scope}:{end}".encode()).decode().rstrip("=") if end < len(ranked) else None
        return [r for r, _ in ranked[offset:end]], next_cursor, len(ranked)
