#!/usr/bin/env python3
"""Build content/library-audio-pending.csv from the expansion YouTube audiobook sheet.

Usage:
  python3 scripts/build-library-audio-pending.py SHEET.csv PLAN.json [--catalogue src/data/libraryCatalogue.json]

SHEET.csv is the 351-row expansion index enriched with YouTube audiobook / explainer columns.
PLAN.json is the library-ingestion plan whose approved articles carry the final Library ids.
Rows are keyed by the plan id and the source file SHA-256 so the companion attaches automatically
once the ingestion release adds the record. Books outside the approved plan are reported, not written.
"""
import csv, json, sys, argparse, collections

AUDIO_COLUMNS = ['id','title','author','translator','language','collection','kind','page_url',
  'media_type','youtube_url','youtube_title','channel','view_count','duration','playlist_video_count',
  'free_no_membership','uk_available','eu_available','us_available','available_countries_count',
  'rights_region_status','match_confidence','notes','playlist_chapters']
PENDING_COLUMNS = ['id', 'source_sha256'] + AUDIO_COLUMNS[1:]

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('sheet'); ap.add_argument('plan')
    ap.add_argument('--catalogue', default='src/data/libraryCatalogue.json')
    ap.add_argument('--audio', default='content/library-audio.csv')
    ap.add_argument('--out', default='content/library-audio-pending.csv')
    ap.add_argument('--report', default=None)
    a = ap.parse_args()

    sheet = list(csv.DictReader(open(a.sheet, encoding='utf-8-sig')))
    plan = json.load(open(a.plan))
    by_sha = {}
    for art in plan['articles']:
        if not art.get('approved', True):
            continue
        for f in art['files']:
            by_sha[f['sha256']] = art
    existing_audio = {r['id'] for r in csv.DictReader(open(a.audio, encoding='utf-8-sig'))}
    catalogue = {b['id'] for b in json.load(open(a.catalogue))}

    out, deferred = [], []
    for r in sheet:
        art = by_sha.get(r['sha256'])
        if art is None:
            deferred.append({'sha256': r['sha256'], 'title': r['title'], 'media_type': r['media_type'],
                             'match_confidence': r['match_confidence'], 'youtube_url': r['youtube_url']})
            continue
        if art['id'] in existing_audio:
            raise SystemExit(f"{art['id']}: already has a row in {a.audio}")
        row = {c: r.get(c, '') for c in AUDIO_COLUMNS}
        row['id'] = art['id']
        row['source_sha256'] = r['sha256']
        row['title'] = art['title']
        row['author'] = art.get('author', r['author'])
        row['translator'] = art.get('translator', '')
        row['language'] = art.get('language', '')
        row['collection'] = art.get('category', '')
        row['kind'] = 'book'
        row['page_url'] = f"https://acuity.institute/library/{art['id']}/"
        if row['media_type'] == 'audiobook_playlist' and not row['youtube_url']:
            row['youtube_url'] = r.get('youtube_playlist_url', '')
        out.append(row)

    ids = collections.Counter(r['id'] for r in out)
    dup = [k for k, v in ids.items() if v > 1]
    if dup:
        raise SystemExit(f'duplicate pending ids: {dup}')
    out.sort(key=lambda r: r['id'])
    with open(a.out, 'w', encoding='utf-8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=PENDING_COLUMNS, lineterminator='\r\n')
        w.writeheader(); w.writerows(out)
    summary = {
        'sheet_rows': len(sheet),
        'pending_rows': len(out),
        'pending_by_media_type': dict(collections.Counter(r['media_type'] for r in out)),
        'pending_already_in_catalogue': sum(1 for r in out if r['id'] in catalogue),
        'deferred_rows': len(deferred),
        'deferred': deferred,
    }
    print(json.dumps({k: v for k, v in summary.items() if k != 'deferred'}, indent=2))
    if a.report:
        json.dump(summary, open(a.report, 'w'), indent=2, ensure_ascii=False)

if __name__ == '__main__':
    main()
