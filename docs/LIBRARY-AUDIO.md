# Acuity Library Audio & Explainer Companions

## Overview

To improve accessibility and support listening alongside reading, curated Library entries can carry a YouTube-hosted audio or explainer companion defined in [`content/library-audio.csv`](../content/library-audio.csv).

Audiobooks are always preferred when a full or substantial English audiobook exists (`audiobook_single` or `audiobook_playlist`). When no public audiobook exists on YouTube, an explainer or commentary video (`explainer_overview`) can be linked instead. Standalone Acuity research presentations (`not_applicable_presentation`) and works without a suitable match (`none_found`) carry no audio companion.

## Source Database (`content/library-audio.csv`)

Each row maps a Library record `id` (slug) to its audio/video metadata:

| Column | Purpose |
| --- | --- |
| `id` | Must match an existing `id` in the compiled Library catalogue |
| `media_type` | One of `audiobook_single`, `audiobook_playlist`, `explainer_overview`, `none_found`, `not_applicable_presentation` |
| `youtube_url` | Canonical HTTPS YouTube watch URL (`?v=...`) or playlist URL (`?list=...`) |
| `youtube_title` | Display title of the YouTube recording or playlist |
| `channel` | YouTube channel name |
| `duration` | Human-readable duration or video count summary (e.g. `1:42:47`, `80 videos`) |
| `playlist_video_count` | Integer video count for `audiobook_playlist` entries |
| `playlist_chapters` | Pipe-delimited numbered chapter list (`1. Title (https://www.youtube.com/watch?v=...) \| ...`) |
| `match_confidence` | `high`, `medium`, or `low` |
| `notes` | Editorial curation notes |

## Build & Compilation Pipeline

1. [`scripts/library-audio.mjs`](../scripts/library-audio.mjs) parses `content/library-audio.csv`, validates every playable URL and ID, parses playlist chapter lists (preserving titles that contain `|`), and attaches a normalized `audio` object to each matching book.
2. [`scripts/build-library-catalogue.mjs`](../scripts/build-library-catalogue.mjs) runs `attachLibraryAudio` after `mergeSacredTexts` so both editorial books and `atlas-*` Sacred Texts records are enriched without modifying `kind`, `capabilities`, or R2 `assets`. It also regenerates [`content/library-manifest.csv`](../content/library-manifest.csv) via [`scripts/library-manifest.mjs`](../scripts/library-manifest.mjs) so all 760 records, R2 assets, visual overviews, audio companions, and timeline dating metadata stay synchronized.
3. [`scripts/library-public-catalogue.mjs`](../scripts/library-public-catalogue.mjs) includes `audio` in its allowlist for R2 public catalogue releases, and [`src/data/publicLibrary.ts`](../src/data/publicLibrary.ts) validates incoming `audio` metadata at runtime.
4. `mergeBundledAudio` and `mergeCatalogueWithBundled` in [`src/data/libraryAudio.ts`](../src/data/libraryAudio.ts) preserve bundled `audio`, `overviews`, and newly added codebase records whenever an older live R2 catalogue release omits them.
5. [`scripts/library-seo.mjs`](../scripts/library-seo.mjs) surfaces embedded player (`/library/?book=<id>&audio=1`) and YouTube links on static `/library/<id>/` record pages.

## UI Surfaces

- **Embedded Player (`src/components/AudioPlayerModal.tsx`)**: Privacy-enhanced `https://www.youtube-nocookie.com/embed/...` player inside an accessible `<dialog>`, with playlist chapter navigation and search for multi-part playlists, recording metadata, and an **Open on YouTube** link.
- **Open Library (`/library/`)**: Cards display **Audio version available** (`audiobook_single` / `audiobook_playlist`) or **Explainer video available** (`explainer_overview`), list view exposes quick-launch icon actions, the Format filter adds **Audiobook** and **Audio & explainer**, and book details include a dedicated audio section.
- **Timeline, Atlas of Ages, Journey through time & Cover timeline (`/library/timeline/`)**: Every card, shelf entry, journey card, drawer row, cover preview, cluster dialog, and record dialog carries the audio/explainer badge and launches the embedded player directly.

## Expanding the Library

When adding new texts or updating YouTube links:

1. Add or update the corresponding row in `content/library-audio.csv` (preferring `audiobook_single` or `audiobook_playlist` over `explainer_overview`).
2. Run `npm run catalogue:sync` (or `npm run build`) to regenerate `src/data/libraryCatalogue.json` and static pages.
3. Run `npm test`, `npm run typecheck`, and `npm run lint` to validate all records, URLs, and UI views.


## Staged companions for records awaiting ingestion (`content/library-audio-pending.csv`)

`scripts/library-audio.mjs` rejects a playable row in `content/library-audio.csv` whose `id` is not yet in the catalogue. Companions researched for books that an ingestion batch has not published yet are therefore staged in [`content/library-audio-pending.csv`](../content/library-audio-pending.csv). It has the same columns as `content/library-audio.csv`, plus `source_sha256` (the SHA-256 of the book's source file).

- [`scripts/build-library-audio-pending.py`](../scripts/build-library-audio-pending.py) builds the pending file from the enriched expansion sheet and the library-ingestion `plan.json`, keying each row by the plan's final Library `id`.
- On every catalogue build, `mergePendingLibraryAudio` validates every pending row. It merges a row into the curated audio data in memory only once that `id` exists in the compiled catalogue. The row's `source_sha256` must then match one of the record's assets, and the `id` must not already have a curated row. `content/library-audio.csv` is never rewritten.
- Because of this, the pending file can be merged before or after the ingestion release. The `library-ingestion` runner builds from a `git archive` of `main` and commits the regenerated catalogue, manifest and client catalogue, so staged companions are attached automatically when the books land. Nothing is clobbered in either order.
- Once the staged records are live, the pending rows may optionally be moved into `content/library-audio.csv`. Remove them from the pending file in the same change, otherwise the duplicate check fails the build.
