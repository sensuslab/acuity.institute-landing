#!/usr/bin/env python3
"""Incremental bulk TTS generation for Acuity Open Library descriptions (Deepgram Aura-2).

Reads DEEPGRAM_API_KEY from the environment (never hardcoded).
Hashes (normalized text + model + speed) with SHA-256 so unchanged records are never re-billed.

Examples:
  python3 scripts/generate-library-tts.py --dry-run
  python3 scripts/generate-library-tts.py --limit 5 --out-dir /tmp/acuity-tts
  python3 scripts/generate-library-tts.py --concurrency 5 --upload-url https://library-ingest.acuity.institute
"""

from __future__ import annotations

import argparse
import concurrent.futures
import datetime as dt
import hashlib
import json
import os
import pathlib
import re
import sys
import threading
import time
import urllib.error
import urllib.request
from typing import Any

DEFAULT_SOURCE = "src/data/libraryCatalogue.json"
DEFAULT_MANIFEST = "content/library-tts.json"
DEFAULT_ERRORS = "content/library-tts-errors.json"
DEFAULT_OUT_DIR = "build/library-tts"
DEFAULT_MODEL = "aura-2-orpheus-en"
DEFAULT_SPEED = 1.0
DEFAULT_BASE_URL = "https://assets.acuity.institute"
PAYG_USD_PER_1K_CHARS = 0.030
MIN_MP3_BYTES = 1024

_TAG_RE = re.compile(r"<[^>]+>")
_MD_LINK_RE = re.compile(r"\[([^\]]+)\]\([^)]+\)")
_WS_RE = re.compile(r"[\s\u00a0]+")
_YEAR_RANGE_RE = re.compile(r"\b(\d{1,4})\?\s*(BCE|CE)?\s*[-–—]\s*(\d{1,4})\?\s*(BCE|CE)?\b")
_UNCERTAIN_YEAR_RE = re.compile(r"\b(\d{1,4})\?\s*(BCE|CE)\b")


def normalize_for_tts(text: str) -> str:
    """Clean markdown, HTML, whitespace, and uncertain-date punctuation for natural speech."""
    cleaned = str(text or "")
    cleaned = _MD_LINK_RE.sub(r"\1", cleaned)
    cleaned = _TAG_RE.sub(" ", cleaned)
    cleaned = cleaned.replace("“", '"').replace("”", '"').replace("’", "'").replace("‘", "'")
    cleaned = cleaned.replace("—", ", ").replace("–", " to ")
    cleaned = _YEAR_RANGE_RE.sub(
        lambda m: f"circa {m.group(1)}{' ' + m.group(2) if m.group(2) else ''} to {m.group(3)}{' ' + m.group(4) if m.group(4) else ''}",
        cleaned,
    )
    cleaned = _UNCERTAIN_YEAR_RE.sub(r"circa \1 \2", cleaned)
    cleaned = _WS_RE.sub(" ", cleaned).strip()
    return cleaned


def content_hash(text: str, model: str, speed: float) -> str:
    payload = json.dumps(
        {"text": text, "model": model, "speed": round(float(speed), 3)},
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
    ).encode("utf-8")
    return hashlib.sha256(payload).hexdigest()


def load_records(source_path: pathlib.Path, field: str) -> list[dict[str, str]]:
    raw = json.loads(source_path.read_text(encoding="utf-8"))
    if not isinstance(raw, list):
        raise SystemExit(f"Expected a JSON array in {source_path}")
    records: list[dict[str, str]] = []
    for item in raw:
        rec_id = str(item.get("id") or "").strip()
        if not rec_id:
            continue
        text = str(item.get(field) or item.get("description") or item.get("shortDescription") or "").strip()
        if not text:
            continue
        records.append({
            "id": rec_id,
            "title": str(item.get("title") or "").strip(),
            "author": str(item.get("author") or "").strip(),
            "text": text,
        })
    return records


def load_manifest(path: pathlib.Path, model: str, speed: float) -> dict[str, Any]:
    if not path.exists():
        return {"version": 1, "model": model, "speed": speed, "items": {}}
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict) or not isinstance(data.get("items"), dict):
        raise SystemExit(f"Invalid TTS manifest format in {path}")
    return data


def save_json_atomic(path: pathlib.Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2, sort_keys=True) + "\n", encoding="utf-8")
    tmp.replace(path)


def synthesize_deepgram_rest(text: str, model: str, speed: float, api_key: str) -> bytes:
    """Call Deepgram Aura-2 TTS over REST with retry/backoff (works with or without deepgram-sdk)."""
    # Prefer the official SDK when installed, otherwise use direct HTTPS streaming.
    try:
        from deepgram import DeepgramClient  # type: ignore

        client = DeepgramClient(api_key=api_key)
        buf = bytearray()
        for chunk in client.speak.v1.audio.generate(text=text, model=model, speed=speed):
            buf.extend(chunk)
        return bytes(buf)
    except ImportError:
        pass

    from urllib.parse import urlencode

    params = urlencode({"model": model, "encoding": "mp3", "speed": speed})
    url = f"https://api.deepgram.com/v1/speak?{params}"
    body = json.dumps({"text": text}).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Token {api_key}",
            "Content-Type": "application/json",
            "User-Agent": "Acuity-Library-TTS/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=90) as resp:
        return resp.read()


def synthesize_with_retries(text: str, model: str, speed: float, api_key: str, retries: int = 4) -> bytes:
    delay = 1.5
    last_exc: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            audio = synthesize_deepgram_rest(text, model, speed, api_key)
            if len(audio) < MIN_MP3_BYTES:
                raise RuntimeError(f"Generated MP3 unexpectedly small ({len(audio)} bytes)")
            return audio
        except urllib.error.HTTPError as exc:
            last_exc = exc
            if exc.code in (429, 500, 502, 503, 504) and attempt < retries:
                retry_after = exc.headers.get("Retry-After")
                wait = float(retry_after) if retry_after and retry_after.isdigit() else delay
                time.sleep(min(wait, 30.0))
                delay *= 2
                continue
            raise
        except Exception as exc:  # noqa: BLE001
            last_exc = exc
            if attempt < retries:
                time.sleep(min(delay, 30.0))
                delay *= 2
                continue
            raise
    assert last_exc is not None
    raise last_exc


def upload_to_r2_ingest(key: str, audio: bytes, sha256_hex: str, upload_url: str, token: str) -> None:
    target = f"{upload_url.rstrip('/')}/publish/{key}"
    req = urllib.request.Request(
        target,
        data=audio,
        method="PUT",
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "audio/mpeg",
            "X-Content-SHA256": sha256_hex,
            "User-Agent": "Acuity-Library-TTS/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        payload = json.load(resp)
        if int(payload.get("bytes", -1)) != len(audio):
            raise RuntimeError(f"Upload size mismatch for {key}: {payload}")


def parse_args() -> argparse.Namespace:
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--source", default=DEFAULT_SOURCE)
    ap.add_argument("--field", default="description", choices=["description", "shortDescription"])
    ap.add_argument("--manifest", default=DEFAULT_MANIFEST)
    ap.add_argument("--errors", default=DEFAULT_ERRORS)
    ap.add_argument("--out-dir", default=DEFAULT_OUT_DIR)
    ap.add_argument("--base-url", default=DEFAULT_BASE_URL)
    ap.add_argument("--model", default=DEFAULT_MODEL)
    ap.add_argument("--speed", type=float, default=DEFAULT_SPEED)
    ap.add_argument("--concurrency", type=int, default=5)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--ids", default="", help="Comma-separated record IDs to process")
    ap.add_argument("--force", action="store_true", help="Regenerate even if hash matches")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--upload-url", default=os.getenv("LIBRARY_INGEST_URL", ""))
    ap.add_argument("--upload", action="store_true", help="Upload generated MP3s to R2 ingest worker")
    return ap.parse_args()


def main() -> int:
    args = parse_args()
    source_path = pathlib.Path(args.source)
    manifest_path = pathlib.Path(args.manifest)
    errors_path = pathlib.Path(args.errors)
    out_dir = pathlib.Path(args.out_dir)

    records = load_records(source_path, args.field)
    if args.ids.strip():
        wanted = {item.strip() for item in args.ids.split(",") if item.strip()}
        records = [r for r in records if r["id"] in wanted]

    manifest = load_manifest(manifest_path, args.model, args.speed)
    items: dict[str, dict[str, Any]] = manifest["items"]

    pending: list[dict[str, Any]] = []
    for rec in records:
        spoken = normalize_for_tts(rec["text"])
        if not spoken:
            continue
        digest = content_hash(spoken, args.model, args.speed)
        existing = items.get(rec["id"])
        if not args.force and existing and existing.get("contentSha256") == digest:
            continue
        pending.append({**rec, "spoken": spoken, "contentSha256": digest})

    if args.limit and args.limit > 0:
        pending = pending[: args.limit]

    total_chars = sum(len(r["spoken"]) for r in pending)
    est_usd = (total_chars / 1000.0) * PAYG_USD_PER_1K_CHARS
    print(
        json.dumps(
            {
                "event": "library_tts_plan",
                "source": str(source_path),
                "field": args.field,
                "model": args.model,
                "speed": args.speed,
                "total_records": len(records),
                "up_to_date": len(records) - len(pending),
                "pending": len(pending),
                "pending_chars": total_chars,
                "estimated_usd_payg": round(est_usd, 2),
                "dry_run": args.dry_run,
            },
            indent=2,
        )
    )

    if args.dry_run or not pending:
        return 0

    api_key = (os.getenv("DEEPGRAM_API_KEY") or "").strip()
    if not api_key:
        raise SystemExit("DEEPGRAM_API_KEY is required in the environment (never hardcode it).")

    ingest_token = (os.getenv("LIBRARY_INGEST_TOKEN") or "").strip()
    if args.upload and (not args.upload_url or not ingest_token):
        raise SystemExit("--upload requires --upload-url (or LIBRARY_INGEST_URL) and LIBRARY_INGEST_TOKEN.")

    out_dir.mkdir(parents=True, exist_ok=True)
    lock = threading.Lock()
    errors: dict[str, str] = {}
    completed = 0

    def work(rec: dict[str, Any]) -> tuple[str, dict[str, Any] | None, str | None]:
        rec_id = rec["id"]
        try:
            audio = synthesize_with_retries(rec["spoken"], args.model, args.speed, api_key)
            file_sha256 = hashlib.sha256(audio).hexdigest()
            key = f"library/tts/{file_sha256}.mp3"
            local_file = out_dir / f"{file_sha256}.mp3"
            local_file.write_bytes(audio)
            if args.upload:
                upload_to_r2_ingest(key, audio, file_sha256, args.upload_url, ingest_token)
            entry = {
                "sha256": file_sha256,
                "contentSha256": rec["contentSha256"],
                "key": key,
                "url": f"{args.base_url.rstrip('/')}/{key}",
                "bytes": len(audio),
                "chars": len(rec["spoken"]),
                "model": args.model,
                "speed": args.speed,
                "sourceField": args.field,
                "generatedAt": dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z"),
            }
            return rec_id, entry, None
        except Exception as exc:  # noqa: BLE001
            return rec_id, None, f"{type(exc).__name__}: {exc}"

    with concurrent.futures.ThreadPoolExecutor(max_workers=max(1, args.concurrency)) as pool:
        futures = [pool.submit(work, rec) for rec in pending]
        for fut in concurrent.futures.as_completed(futures):
            rec_id, entry, err = fut.result()
            with lock:
                if err:
                    errors[rec_id] = err
                    print(f"[error] {rec_id}: {err}", file=sys.stderr)
                elif entry:
                    items[rec_id] = entry
                    completed += 1
                    if completed % 10 == 0 or completed == len(pending):
                        manifest["model"] = args.model
                        manifest["speed"] = args.speed
                        manifest["updatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
                        save_json_atomic(manifest_path, manifest)
                        print(f"[progress] {completed}/{len(pending)} generated")

    manifest["model"] = args.model
    manifest["speed"] = args.speed
    manifest["updatedAt"] = dt.datetime.now(dt.timezone.utc).isoformat().replace("+00:00", "Z")
    save_json_atomic(manifest_path, manifest)

    if errors:
        save_json_atomic(errors_path, {"updatedAt": manifest["updatedAt"], "errors": errors})
        print(f"Finished with {completed} succeeded, {len(errors)} failed. See {errors_path}.", file=sys.stderr)
        return 1

    if errors_path.exists():
        errors_path.unlink()
    print(f"Completed {completed} TTS description file(s). Manifest updated at {manifest_path}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
