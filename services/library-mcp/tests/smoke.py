"""Exercise the legacy compatibility and modern MCP clients over real HTTP."""
import asyncio
import json
import sys

import httpx2
from mcp import ClientSession
from mcp.client.streamable_http import streamable_http_client


async def check(url: str):
    async with httpx2.AsyncClient(timeout=20) as http:
        root = url.removesuffix("/mcp")
        ready = await http.get(root + "/ready")
        ready.raise_for_status()
        release = ready.json()["release"]
        legacy = await http.post(url, headers={"Accept": "application/json, text/event-stream"}, json={
            "jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {
                "protocolVersion": "2025-11-25", "capabilities": {},
                "clientInfo": {"name": "Acuity compatibility check", "version": "1"},
            },
        })
        legacy.raise_for_status()
        assert legacy.json()["result"]["protocolVersion"] == "2025-11-25"
        assert "mcp-session-id" not in legacy.headers
        legacy_tools = await http.post(url, headers={"Accept": "application/json, text/event-stream",
                                                     "MCP-Protocol-Version": "2025-11-25"}, json={
            "jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {},
        })
        legacy_tools.raise_for_status()
        assert len(legacy_tools.json()["result"]["tools"]) == 18

    async with streamable_http_client(url) as (read, write):
        async with ClientSession(read, write) as session:
            await session.discover()
            assert session.protocol_version == "2026-07-28"
            tools = {tool.name: tool for tool in (await session.list_tools()).tools}
            assert len(tools) == 18
            assert all(t.annotations.read_only_hint for t in tools.values())
            assert all(tools[name].output_schema for name in ("search", "fetch"))

            async def call(tool, **kwargs):
                outcome = await session.call_tool(tool, kwargs)
                assert not outcome.is_error, (tool, outcome.content)
                assert outcome.meta["catalogue_release"] == release
                assert json.loads(outcome.content[0].text) == outcome.structured_content
                return outcome.structured_content

            stats = await call("get_library_stats")
            assert stats["records"] > 0 and stats["assets"] >= stats["records"]
            rows = await call("search_library", query="Tao Te Ching", limit=1)
            book = rows["records"][0]
            assert book["id"] == "tao-te-ching-legge", rows
            if rows["next_cursor"]:
                page = await call("search_library", query="Tao Te Ching", limit=1, cursor=rows["next_cursor"])
                assert page["records"][0]["id"] != book["id"]
            results = await call("search", query="Tao Te Ching")
            assert any(r["id"] == book["id"] for r in results["results"])
            edition = await call("fetch", id=book["id"])
            assert edition["metadata"]["translator"] == "James Legge"
            details = await call("get_record", record_id=book["id"])
            links = await call("get_download_links", record_id=book["id"], formats=["epub"])
            assert links["links"][0]["url"].startswith("https://assets.acuity.institute/library/assets/")
            assert (await call("list_collections"))["collections"]
            assert (await call("get_institute_info", topic="library"))["links"][0]["url"] == "https://acuity.institute/library/"
            await call("get_editions", record_id=book["id"])
            assert (await call("get_related_records", record_id=book["id"]))["related"]
            await call("get_document_info", record_id=book["id"])
            outline = await call("get_document_outline", record_id=book["id"], limit=2)
            passage_id = outline["entries"][0]["passage_id"]
            passage = await call("read_document", record_id=book["id"], locator=passage_id)
            fetched = await call("fetch", id=passage_id)
            assert passage["text"] == fetched["text"]
            for item in (passage, fetched["metadata"]):
                assert item["library_card_url"] == edition["url"]
                assert edition["url"] in item["attribution"] and "James Legge" in item["attribution"]
            assert (await call("get_citation", passage_id=passage_id))["source_url"] == edition["url"]
            assert (await call("search_document", query="Tao", record_id=book["id"]))["passages"]
            assert (await call("search_passages", query="Tao", record_ids=[book["id"]]))["passages"]
            overview = await call("get_presentation", record_id=details["overview_ids"][0])
            assert overview["source_editions"][0]["id"] == book["id"]
            slide = await call("read_slide", presentation_id=overview["id"], slide_number=1)
            for item in slide.get("passages", []):
                assert item["library_card_url"] in item["attribution"]
            missing = await session.call_tool("get_record", {"record_id": "no-such-public-record"})
            assert missing.is_error
            print(json.dumps({"protocol": session.protocol_version, "legacy": "2025-11-25",
                              "tools": len(tools), "release": release, "stats": stats, "sample_citation": edition["url"]}))


if __name__ == "__main__":
    asyncio.run(check(sys.argv[1]))
