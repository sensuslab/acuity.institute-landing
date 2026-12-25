# Catalogue field guide and retrieval

## Releases and recent additions

Use `get_library_stats` for the MCP record count, indexed count and `stale` flag. Read `_meta.catalogue_release` where the host exposes MCP result metadata. Compare it with `release` in the [public manifest](https://assets.acuity.institute/library/catalogues/public-latest.json) when a release matters. Follow the manifest’s `catalogueUrl` to the immutable public catalogue, whose root `books` array contains books and research presentations. Linked overviews can be nested under their source.

For requests about titles added on a particular date, use the [December changelog](https://acuity.institute/blog/acuity-open-library-changelog-2026-12-03/) for the December 22 astrology editions and December 24 additions. Use the linked card or its record ID to verify the edition, assets and index status. `publication_year` describes the edition’s publication date. If the MCP is stale, behind the manifest or unavailable, verify holdings and files in the catalogue or on the [Library site](https://acuity.institute/library/) and report any limit on live passage retrieval.

## Schema (optional fields may be absent)

- **Identity.** `id`, `title`, `subtitle`, `author`, `translator`, `kind`, `editionNote`.
- **Discovery.** `description`, `shortDescription`, `tags`, `collection`, `categoryKey`, `categoryPath`, `categoryLabel`, `language`, `period`, `order`.
- **Source.** `sourceMetadata` can include `alternate_titles`, `tradition`, `culture`, `region`, `source_language`, `text_language`, `date_range`, `provenance`, `transcription`, `tags`, `motifs` and `figures`. Check `sourceUrl` and `sourceBodySha256` where present.
- **Rights.** Read `rights`, `rightsMetadata`, source-level terms and `trademark`. Treat missing rights metadata as unknown. `mcp_use: personal_use` permits personal study through the MCP, subject to edition terms. Check distribution and trademark terms separately.
- **Public files.** Use `assets[]` entries with `visibility: public` and the requested `format`. Report the listed `url` and `bytes` where useful. Treat `pdf`, `epub`, `markdown`, `pptx` and `capabilities` as convenience fields. Confirm actual download formats from public assets or `get_download_links`. A record can carry a single format, as with the December 22 Sepharial handbook’s EPUB. `overviews[]` may include `sourceBookIds`, `imageOnly`, `pages`, separate public assets and a title.
- **Media.** The optional `audio` object holds a YouTube companion. Use its `mediaType`, `youtubeUrl`, `title` and `channel` as described below.

## Search

Normalize case, Unicode and accents for matching and retain original display spelling. In the catalogue, match a known record ID against `books[].id`. For a title search, weigh exact and alternate titles, authors and translators, followed by tags, tradition, motifs, figures and descriptions. Search synonyms when useful. Apply requested category, language, period, kind and format constraints. For example, use the returned `Esoteric/Astrology and Cosmology` category key to scope an MCP search for the December 22 editions. Separate volumes and editions even when titles match. Report counts only if you processed the complete set. If you can only browse the site, verify each shortlisted result on its edition card and report the scope of the search.

## Audiobooks and explainer videos

The Library MCP exposes document and deck formats. For media discovery, use the catalogue’s `audio` field or the Library site’s audiobook and explainer filters. Match companions by record ID, especially for multi-volume works. Use `audio.mediaType` to distinguish `audiobook_single`, `audiobook_playlist` and `explainer_overview` (third-party commentary). Keep the playlist’s `youtubeUrl` intact and credit `channel` for all three types. Confirm the match before stating that the recording covers the exact edition.

If `audio` is absent and the reader asks about a specific title, check its edition card for a newer listing. For example, the [card for William Ralph Inge’s *Christian Mysticism*](https://acuity.institute/library/inge-christian-mysticism-1899/) lists the audiobook announced on December 24. Share the verified Library media link or the listed provider link. For an unclassified companion, say what the listing confirms. Verify any download rights separately.

## Source-reading workflow

For full-document analysis, resolve a stable record ID, select a public asset and verify rights and retrievability. Prefer Markdown where available. An EPUB’s extracted sections can supply headings and locators. A PDF’s indexed pages can supply page citations. Use the asset and locator returned for the actual passage, especially when the edition has more than one format. In a host with file access, retrieve the specific chosen asset where permitted and work in sections. Preserve edition identification throughout follow-up turns. If retrieval yields metadata alone, label it as catalogue information and offer the verified card, listed file or a user-supplied copy. Quote only text actually read and use the verified card with each extract.
