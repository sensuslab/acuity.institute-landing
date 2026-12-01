# Cloudflare upload — library expansion

Upload the 86 new editions to the `acuity` R2 bucket, check every byte, then publish them without removing the current release.

The public library is still `2026-11-18-r2-v5`: 674 records and 1,362 assets. Pointer: `https://assets.acuity.institute/library/catalogues/public-latest.json`. Its catalogue SHA-256 is `f29292659fb6e41ba93c8d5c5e7f4eff516b8e93b6bc16dc26a13a72d742c570`.

Nothing from this expansion is in the bucket yet. The connected Cloudflare API key can list the account and the bucket. It cannot carry these files: the Composio upload action sends each object as one base64 body. Wrangler is not logged in. The old ingest host `library-ingest.acuity.institute` does not resolve, so `scripts/migrate-library-r2.py` cannot be used until that worker exists again.

## Account

| Item | Value |
| --- | --- |
| Account | `de2545c9ecc96b244815562f08e0a521` |
| Bucket | `acuity` |
| S3 endpoint | `https://de2545c9ecc96b244815562f08e0a521.r2.cloudflarestorage.com` |
| Public host | `https://assets.acuity.institute` |
| Proposed release | `2026-11-30-r2-v6` |

Use `acuity` only. Do not write to `acuity-codex-private`.

Create an R2 API token in the Cloudflare dashboard: R2, Manage R2 API tokens, object read and write, bucket `acuity`. Save the access key id and secret in a file outside the repository, for example `../migration-private/r2.env`:

```sh
export AWS_ACCESS_KEY_ID='…'
export AWS_SECRET_ACCESS_KEY='…'
export AWS_DEFAULT_REGION=auto
export AWS_EC2_METADATA_DISABLED=true
```

Do not commit that file, print the secret, or put it in a Wrangler config, a Vite variable, or Git.

## What goes up

The transfer list is `/tmp/acuity-expansion-inventory.json`. Copy it out of `/tmp` before a reboot:

```sh
mkdir -p ../migration-private
cp /tmp/acuity-expansion-inventory.json ../migration-private/expansion-2026-11-30-inventory.json
```

That file has 86 records and 155 assets: 84 PDFs and 71 EPUBs, 2,867,850,482 bytes. Each object key is `library/assets/<sha256>.<ext>`. Local paths point at the iCloud `downloads` folder. The sidecars and timeline rows are already in this repository.

Blank `sourceUrl` on the private transfer copy before any upload. Archive.org can serve different bytes from the reviewed file. Upload the local path only.

Leave these two editions out. They are recorded under `held` and have no sidecars:

- Vedantasara, or the Essence of Vedanta. The supplied file is the 1931 Advaita Ashrama edition. It enters the US public domain on 1 January 2027.
- The Serpent Power. The supplied file is the 1950 fourth edition and is still in copyright. The 1919 first edition is a different publication.

Carmina Gadelica Volume II stays in. The 1900 text is public domain. The digital file is the National Library of Scotland scan under CC BY-NC-SA 2.5 UK: Scotland, and the sidecar already says so.

## Do not use these publishers

- `scripts/publish-library-r2.py` rebuilds `publicKeys` from the inventory you pass. A delta inventory would unpublish the existing 1,362 assets. It also refuses catalogue bodies over the old ingest limit and talks to the dead ingest host.
- `scripts/prepare-sacred-release.mjs` stops unless the corpus is still the older 607-record release.
- `CLOUDFLARE_API_KEY_UPLOAD_R2_OBJECT` base64-encodes the whole file. The largest EPUB is 407,764,585 bytes.

## 1. Upload the 155 objects

Save the uploader outside the repository as `../migration-private/upload-expansion-r2.py`, then run it from the repository root with `r2.env` loaded:

```sh
set -a && source ../migration-private/r2.env && set +a
python3 ../migration-private/upload-expansion-r2.py
```

```python
#!/usr/bin/env python3
"""Upload exact local bytes to R2 and verify each object with a full GET."""
import hashlib, json, os, subprocess, sys
from pathlib import Path

endpoint = "https://de2545c9ecc96b244815562f08e0a521.r2.cloudflarestorage.com"
bucket = "acuity"
inventory_path = Path("../migration-private/expansion-2026-11-30-inventory.json")
ledger_path = Path("../migration-private/expansion-2026-11-30-verification.jsonl")
inventory = json.loads(inventory_path.read_text())
verified = {}
if ledger_path.exists():
    for line in ledger_path.read_text().splitlines():
        row = json.loads(line)
        if row.get("status") == "verified":
            verified[row["sha256"]] = row

def aws(*args, capture=False):
    command = ["aws", "--endpoint-url", endpoint, *args]
    result = subprocess.run(command, check=False, capture_output=capture)
    if result.returncode:
        raise SystemExit(result.stderr.decode() if capture else f"aws failed: {args[0]}")
    return result.stdout if capture else b""

for asset in inventory["assets"]:
    digest, size, key = asset["sha256"], asset["bytes"], asset["key"]
    local = Path(asset["path"])
    if asset.get("sourceUrl"):
        raise SystemExit(f"Blank sourceUrl before upload: {asset['originalFilename']}")
    if digest in verified and verified[digest]["bytes"] == size:
        print("skip", asset["originalFilename"])
        continue
    data = local.read_bytes()
    if len(data) != size or hashlib.sha256(data).hexdigest() != digest:
        raise SystemExit(f"Local file does not match inventory: {local}")
    aws("s3", "cp", str(local), f"s3://{bucket}/{key}",
        "--only-show-errors", "--content-type", asset["mime"],
        "--metadata", f"sha256={digest}")
    out = Path("/tmp/r2-readback.bin")
    aws("s3api", "get-object", "--bucket", bucket, "--key", key, str(out))
    body = out.read_bytes()
    out.unlink()
    got = hashlib.sha256(body).hexdigest()
    if len(body) != size or got != digest:
        raise SystemExit(f"Read-back mismatch: {key}")
    row = {"sha256": digest, "key": key, "bytes": size, "status": "verified",
           "verification": "independent GET byte count and SHA-256"}
    with ledger_path.open("a") as ledger:
        ledger.write(json.dumps(row) + "\n")
    verified[digest] = row
    print("verified", asset["originalFilename"], size)

missing = [a["sha256"] for a in inventory["assets"] if a["sha256"] not in verified]
if missing:
    raise SystemExit(f"{len(missing)} assets unverified")
print("verified", len(verified))
```

`aws s3 cp` uses multipart for the large files. A verified ledger line is the resume marker. Do not mark a row verified from an ETag or a HEAD size. The public URL returns 404 until the policy in step 4 includes the key, so this check uses the authenticated S3 API.

A new key must not reuse a SHA-256 already in `content/library-r2-registry.json`. The intake check found no collision with the 1,362 current assets. Stop if `aws s3api head-object` shows an existing key whose size differs.

## 2. Append verified rows to the registry

After all 155 ledger lines are `verified`, append them to `content/library-r2-registry.json`. Keep the existing 1,362 rows. Each new row uses the registry fields only:

`format`, `sha256`, `bytes`, `key`, `url`, `legacyUrl`, `visibility`, `role`, `recordIds`, `status`, `verifiedAt`, `verification`.

`recordIds` is a one-element array of the inventory `recordId`. `status` is `verified` only after the read-back above. `verification` is `independent GET byte count and SHA-256`. Leave Dropbox URLs and the local `path` out of the registry.

Keep `bucket` as `acuity` and `baseUrl` as `https://assets.acuity.institute`. Set `release` to `2026-11-30-r2-v6` when the catalogue body is actually different from v5. Set `sourceCommit` to the commit that contains these sidecars and the registry update. Do not leave the v5 commit on a catalogue that contains the new books.

## 3. Build the catalogues

```sh
npm run catalogue:sync
```

The compiler reads the sidecars and the registry. It fails while a sidecar has no PDF, EPUB, or PPTX row. Use the compiled record count, text count, presentation count, and asset count. The expected result of adding 86 editions and 155 files to the live release is 760 records (663 texts and 97 presentations) and 1,517 assets. If the build reports other totals, publish those totals.

Build the private release JSON from the compiled books plus the full verified asset list, including the previous 1,362 assets and any `corpora` or provenance already on the authenticated v5 catalogue. Read that private catalogue with the R2 credentials and preserve fields the public projection does not carry.

Sanitize it with the existing projector:

```sh
node scripts/library-public-catalogue.mjs < ../migration-private/2026-11-30-r2-v6.json \
  > ../migration-private/public-2026-11-30-r2-v6.json
```

Hash the exact file bytes, including a final newline. The pointer stores that SHA-256, the byte length, `recordCount`, and `assetCount`.

Pointer shape:

```json
{
  "version": 1,
  "release": "2026-11-30-r2-v6",
  "catalogueUrl": "https://assets.acuity.institute/library/catalogues/public-2026-11-30-r2-v6.json",
  "sha256": "<sha256 of the public catalogue bytes>",
  "bytes": 0,
  "recordCount": 0,
  "assetCount": 0
}
```

The private pointer uses `library/catalogues/2026-11-30-r2-v6.json` and the private catalogue hash. A saved release id is immutable. If the body changes, pick a new id.

## 4. Publish without dropping the current library

Save copies of the current objects before writing:

- `library/catalogues/public-latest.json` (this URL is anonymous)
- `library/catalogues/latest.json` (anonymous GET must stay 401)
- `library/control/published-policy.json`

Read `published-policy.json` through the S3 API. Build the next policy from that live list. Keep every existing `publicKeys` entry. Add the 155 new asset keys, `library/catalogues/public-2026-11-30-r2-v6.json`, and `library/catalogues/public-latest.json`. Leave the private catalogue and `library/catalogues/latest.json` off the allowlist.

Write in this order, to the `acuity` bucket:

1. `library/catalogues/2026-11-30-r2-v6.json`
2. `library/catalogues/public-2026-11-30-r2-v6.json`
3. `library/control/policy-2026-11-30-r2-v6.json`
4. Read the three live pointers and the policy again. If another release moved them, stop and merge.
5. `library/control/published-policy.json`
6. `library/catalogues/latest.json`
7. `library/catalogues/public-latest.json`

The public pointer must not move until the new catalogue and the new asset keys are already allowed.

## 5. Check the public result

Anonymous `GET` of `public-latest.json` returns `2026-11-30-r2-v6`, and a second GET of `catalogueUrl` hashes to the pointer SHA-256. Counts match the compiled catalogue.

Pick one new PDF and one new EPUB. `GET` with `Range: bytes=0-15` and `Origin: https://acuity.institute` returns 206, `Access-Control-Allow-Origin`, and the expected first bytes (`%PDF-` for a PDF). A v5 asset still returns 200. Anonymous `GET` of `library/catalogues/latest.json` returns 401.

Then run the site build (`npm run build`, typecheck, lint, test) and deploy the same commit to Railway `acuity-landing`. The interactive Library reads this R2 pointer directly. The homepage, FAQ, static Library pages, sitemap, and `llms.txt` change only when that deployment is built from the new registry. Submit IndexNow after the live sitemap contains the new record URLs.

Open one new EPUB in the site reader before calling the release done. Reader repair stays in memory. Do not change the uploaded bytes.
