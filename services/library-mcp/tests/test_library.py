import asyncio
import hashlib
import io
import json
import time
import zipfile
from contextlib import asynccontextmanager

import httpx2 as httpx
import pytest

from library_mcp.catalogue import ASSETS, LIBRARY, POINTER, Asset, Catalogue, Filters, LibraryError
from library_mcp.documents import Documents
from library_mcp.extract import extract
from library_mcp.runtime import Runtime
from library_mcp.server import create_app

TEXT = b"---\ninternal_metadata: ignored\n---\n# A Chapter\nA source passage about harmony and inquiry."


@pytest.fixture
def library():
    asset = Asset("markdown", hashlib.sha256(TEXT).hexdigest(), len(TEXT))
    public = asset.public() | {"visibility": "public"}
    base = dict(id="known-edition", title="The Known Edition", kind="book", author="Named Author",
                categoryKey="Wisdom/Examples", categoryPath=["Wisdom", "Examples"], translator="Known Translator",
                rightsMetadata={"full_text": "allowed", "status": "public_domain", "jurisdiction": "US"},
                assets=[public])
    other = base | dict(id="alternate-edition", title="An Alternate Edition",
                        relatedEditionIds=["known-edition", "withdrawn-edition"], rightsMetadata={},
                        translator="Another Translator")
    withdrawn = base | dict(id="withdrawn-edition", withdrawn=True)
    return asset, dict(version=1, release="release-fixture", assets=[public], books=[base, other, withdrawn])


def test_rank_filter_cursor_and_related_records(library):
    _, body = library
    catalogue = Catalogue(body, {"known-edition"}, set())
    assert catalogue.url(catalogue.record("known-edition")) == f"{LIBRARY}known-edition/"
    assert catalogue.url(catalogue.record("alternate-edition")) == f"{LIBRARY}?book=alternate-edition"
    assert catalogue.editions["known-edition"] == {"alternate-edition"}
    rows, _, count = catalogue.search("known edition", Filters(translator="Known"), "relevance", None, 5, set())
    assert [r.id for r in rows] == ["known-edition"] and count == 1
    rows, cursor, count = catalogue.search("", Filters(), "title", None, 1, set())
    assert count == 2 and rows[0].id == "alternate-edition"
    rows, _, _ = catalogue.search("", Filters(), "title", cursor, 1, set())
    assert rows[0].id == "known-edition"
    with pytest.raises(LibraryError, match="Invalid cursor"):
        catalogue.search("", Filters(author="other"), "title", cursor, 1, set())
    with pytest.raises(LibraryError, match="No public"):
        catalogue.record("withdrawn-edition")
    catalogue.db.close()


def test_passage_scope_and_release_withdrawal(library, tmp_path):
    asset, body = library
    docs = Documents(tmp_path / "passages.sqlite")
    docs.store(asset, extract("markdown", TEXT))
    catalogue = Catalogue(body, set(), set())
    indexed = docs.indexed_ids(catalogue)
    assert indexed == {"known-edition"}
    rights = catalogue.record("alternate-edition")
    assert docs.status(rights)["status"] == "full_text_permission_required"
    assert docs.search(catalogue, "harmony", [rights.id], Filters(), 10) == []
    match = docs.search(catalogue, "harmony", None, Filters(), 10)[0]
    assert match["edition_id"] == "known-edition" and match["heading"] == "A Chapter"
    assert "internal_metadata" not in match["text"]
    assert docs.read_id(catalogue, match["passage_id"])["text"] == match["text"]
    with pytest.raises(LibraryError, match="unavailable"):
        docs.read_id(catalogue, match["passage_id"].replace("known-edition", "alternate-edition"))
    restricted = Catalogue(body, set(), {"known-edition"})
    assert docs.search(restricted, "harmony", None, Filters(), 10) == []
    with pytest.raises(LibraryError):
        docs.read_id(restricted, match["passage_id"])
    assert restricted.editions["alternate-edition"] == set()
    docs.db.close()
    catalogue.db.close()
    restricted.db.close()


def test_checksum_failure_retains_last_snapshot(library, tmp_path):
    _, body = library
    remote = json.dumps(body).encode()
    use_wrong_bytes = False

    def respond(request):
        if str(request.url) == POINTER:
            data = dict(version=1, release=body["release"], bytes=len(remote),
                        sha256="0" * 64 if use_wrong_bytes else hashlib.sha256(remote).hexdigest(),
                        catalogueUrl=ASSETS + "/library/catalogues/public-release-fixture.json")
            return httpx.Response(200, json=data)
        if request.url.path == "/sitemap.xml":
            return httpx.Response(200, text='<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"/>')
        return httpx.Response(200, content=remote)

    async def check():
        nonlocal use_wrong_bytes
        runtime = Runtime(tmp_path)
        async with httpx.AsyncClient(transport=httpx.MockTransport(respond)) as client:
            await runtime.refresh_once(client)
            first = runtime.current()
            use_wrong_bytes = True
            with pytest.raises(ValueError, match="checksum mismatch"):
                await runtime.refresh_once(client)
            assert runtime.current() is first
        restored = Runtime(tmp_path)
        restored.load_cache()
        assert restored.current().release == first.release and restored.stale
        first.db.close()
        restored.current().db.close()

    asyncio.run(check())


def test_rejects_asset_outside_public_origin(library):
    _, body = library
    body["assets"][0]["url"] = "https://example.net/library/assets/non-public.md"
    with pytest.raises(ValueError, match="immutable asset URL"):
        Catalogue(body, set(), set())


def test_epub_spine_order_and_presentation_locators():
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, mode="w") as book:
        book.writestr("META-INF/container.xml", '<container><rootfiles><rootfile full-path="OPS/book.opf"/></rootfiles></container>')
        book.writestr("OPS/book.opf", '<package><manifest><item id="a" href="a.html" media-type="text/html"/>'
                      '<item id="b" href="b.html" media-type="text/html"/></manifest><spine><itemref idref="b"/>'
                      '<itemref idref="a"/></spine></package>')
        book.writestr("OPS/a.html", "<h1>First filename</h1><p>A</p>")
        book.writestr("OPS/b.html", "<h1>First section</h1><script>skip</script><p>B</p>")
    rows = extract("epub", buffer.getvalue())
    assert [row[0] for row in rows] == ["First section", "First filename"]
    assert "skip" not in rows[0][2]
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, mode="w") as slides:
        slides.writestr("ppt/presentation.xml", '<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="s9"/></p:sldIdLst></p:presentation>')
        slides.writestr("ppt/_rels/presentation.xml.rels", '<Relationships><Relationship Id="s9" Type="type/slide" Target="slides/slide9.xml"/></Relationships>')
        slides.writestr("ppt/slides/slide9.xml", '<root xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:p><a:t>Slide text</a:t></a:p></root>')
    assert extract("pptx", buffer.getvalue())[0][1]["slide"] == 1


def test_anonymous_transport_origin_body_and_request_limits(library, tmp_path, monkeypatch):
    _, body = library
    runtime = Runtime(tmp_path)
    runtime.catalogue = Catalogue(body, set(), set())
    runtime.documents = Documents(tmp_path / "passages.sqlite")
    runtime.checked_at = time.time()
    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "3")

    @asynccontextmanager
    async def fixture_lifespan(_server):
        yield

    runtime.lifespan = fixture_lifespan

    async def check():
        app = create_app(runtime)
        transport = httpx.ASGITransport(app=app, client=("192.0.2.20", 1234))
        async with app.app.router.lifespan_context(app.app):
            async with httpx.AsyncClient(transport=transport, base_url="http://localhost") as client:
                headers = {"Accept": "application/json, text/event-stream"}
                untrusted = await client.post("/mcp", headers=headers | {"Origin": "https://other.example"}, json={})
                assert untrusted.status_code == 403
                too_large = await client.post("/mcp", headers=headers, content=b"x" * 33000)
                assert too_large.status_code == 413
                assert (await client.get("/mcp", headers=headers)).status_code == 405
                initialized = await client.post("/mcp", headers=headers, json={"jsonrpc": "2.0", "id": 1,
                    "method": "initialize", "params": {"protocolVersion": "2025-11-25", "capabilities": {},
                    "clientInfo": {"name": "test", "version": "1"}}})
                assert initialized.status_code == 200
                limited = await client.post("/mcp", headers=headers, json={})
                assert limited.status_code == 429 and "Retry-After" in limited.headers
                assert (await client.get("/ready")).status_code == 200

    asyncio.run(check())
    runtime.documents.db.close()
    runtime.catalogue.db.close()


def test_personal_mcp_scope_and_credit(library, tmp_path):
    asset, body = library
    raw = body["books"][1]
    raw["rightsMetadata"] = {"mcp_use": "personal_use"}
    catalogue = Catalogue(body, {"alternate-edition"}, set())
    docs = Documents(tmp_path / "text.sqlite")
    docs.store(asset, extract("markdown", TEXT))
    record = catalogue.record("alternate-edition")
    match = docs.search(catalogue, "harmony", [record.id], Filters(), 1)[0]
    assert match["author"] == "Named Author" and match["translator"] == "Another Translator"
    assert match["library_card_url"] == LIBRARY + "alternate-edition/"
    assert match["library_card_url"] in match["attribution"] and "rights" in match["attribution"]
    assert "Named Author" in match["attribution"]
    record.details["author"] = "Traditional · Scottish Gaelic"
    assert docs.read_id(catalogue, match["passage_id"])["author"] is None
    record.rights["full_text"] = "denied"
    assert not docs.selected(record)
    record.rights.update(full_text="allowed", mcp_use="denied")
    assert not docs.selected(record)
    docs.db.close()
    catalogue.db.close()


def test_stream_verified_asset_and_skip_scans(library, tmp_path):
    asset, body = library
    async def check():
        async with httpx.AsyncClient(transport=httpx.MockTransport(
                lambda request: httpx.Response(200, content=TEXT))) as client:
            assert await Documents.extract(client, asset) == extract("markdown", TEXT)
            with pytest.raises(ValueError, match="checksum"):
                await Documents.extract(client, Asset("markdown", "a" * 64, len(TEXT)))
    asyncio.run(check())
    docs = Documents(tmp_path / "text.sqlite")
    cat = Catalogue(body, set(), set())
    record = cat.record("known-edition")
    record.assets = (Asset("pdf", "0"*64, 100*1024**2),)
    assert docs.candidates(record)
    record.details["imageOnly"] = True
    assert not docs.candidates(record)
    assert docs.status(record)["status"] == "no_extracted_text"
    cat.db.close()
    docs.db.close()


def test_embedded_pdf_fallback_preserves_page_numbers(monkeypatch):
    def convert(command, **kwargs):
        assert command[0] == "pdftotext"
        kwargs["stdout"].write(b"One\f\fThree\f")
    monkeypatch.setattr("library_mcp.extract.subprocess.run", convert)
    rows = extract("pdf-text", io.BytesIO())
    assert [(row[1]["page"], row[2]) for row in rows] == [(1, "One"), (3, "Three")]
