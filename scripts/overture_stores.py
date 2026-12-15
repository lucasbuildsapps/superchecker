"""
Extract Dutch supermarket branches from Overture Maps Places (CDLA-Permissive-2.0).

  pip install pyarrow
  python scripts/overture_stores.py 2026-11-18.0 apps/api/src/ingest/data/stores_nl.json

Reads only the row groups whose bounding box overlaps the Netherlands (anonymous S3, ~1 GB transferred),
keeps places with a Dutch address whose brand or name clearly belongs to a supported supermarket chain,
and writes a compact JSON list. Nothing is invented: every row is an Overture record with its id.
"""
import json, re, sys, time
import pyarrow as pa, pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as pfs, pyarrow.parquet as pq

release = sys.argv[1] if len(sys.argv) > 1 else '2026-11-18.0'
out_path = sys.argv[2] if len(sys.argv) > 2 else 'stores_nl.json'
s3 = pfs.S3FileSystem(anonymous=True, region='us-west-2')
d = ds.dataset(f'overturemaps-us-west-2/release/{release}/theme=places/type=place/', filesystem=s3, format='parquet')
BOX = (3.3, 50.7, 7.3, 53.6)

# Order matters: more specific patterns first. Matched against brand name, then place name.
CHAINS = [
    ('ah', r'^(albert heijn|ah)( |$)(?!.*\b(to go|xl)\b)|^albert heijn xl'),
    ('ah', r'^albert heijn to go|^ah to go'),
    ('jumbo', r'^jumbo( supermarkt(en)?| foodmarkt| city)?( |$)'),
    ('lidl', r'^lidl( |$)'),
    ('aldi', r'^aldi( |$)'),
    ('plus', r'^plus( supermarkt)?( |$)'),
    ('dirk', r'^dirk( van den broek)?( |$)'),
    ('vomar', r'^vomar( voordeelmarkt)?( |$)'),
    ('hoogvliet', r'^hoogvliet( supermarkt)?( |$)'),
    ('spar', r'^spar( express| city| university)?( |$)'),
    ('dekamarkt', r'^deka ?markt( |$)'),
    ('poiesz', r'^poiesz( supermarkten)?( |$)'),
    ('ekoplaza', r'^ekoplaza( |$)'),
]
NOT_SHOPS = re.compile(r'distributiecentrum|distribution|hoofdkantoor|head office|parkeer|parking|tankstation|apotheek|bezorg|pick ?up point|afhaalpunt|kantoor', re.I)
OK_CATS = re.compile(r'grocer|supermarket|convenience|food_and_beverage_store|food_store|organic|discount_store|shopping|warehouse_club|^$')

def chain_of(brand, name):
    for txt in (brand, name):
        t = (txt or '').strip().lower()
        if not t: continue
        for rid, pat in CHAINS:
            if re.search(pat, t): return rid
    return None

rows, seen = [], set()
cols = ['id', 'names', 'brand', 'addresses', 'basic_category', 'confidence', 'bbox', 'operating_status']
for fr in d.get_fragments():
    md = fr.metadata
    keep = []
    for rg in range(md.num_row_groups):
        r = md.row_group(rg); st = {}
        for c in range(r.num_columns):
            col = r.column(c)
            if col.path_in_schema.startswith('bbox.') and col.statistics is not None and col.statistics.has_min_max:
                st[col.path_in_schema] = (col.statistics.min, col.statistics.max)
        if len(st) == 4 and (st['bbox.xmax'][0] > BOX[2] or st['bbox.xmin'][1] < BOX[0] or st['bbox.ymax'][0] > BOX[3] or st['bbox.ymin'][1] < BOX[1]):
            continue
        keep.append(rg)
    if not keep: continue
    t0 = time.time()
    for rec in pq.ParquetFile(fr.path, filesystem=s3).read_row_groups(keep, columns=cols).to_pylist():
        addr = (rec['addresses'] or [{}])[0] or {}
        if addr.get('country') != 'NL': continue
        if rec.get('operating_status') not in (None, 'open'): continue
        name = (rec['names'] or {}).get('primary') or ''
        brand = ((rec['brand'] or {}).get('names') or {}).get('primary')
        rid = chain_of(brand, name)
        if not rid or NOT_SHOPS.search(name) or not OK_CATS.search(rec.get('basic_category') or ''): continue
        if (rec['confidence'] or 0) < 0.5: continue
        b = rec['bbox']
        lat, lon = round((b['ymin'] + b['ymax']) / 2, 6), round((b['xmin'] + b['xmax']) / 2, 6)
        key = (rid, round(lat, 3), round(lon, 3))   # ~100 m: drop duplicates of the same branch
        if key in seen: continue
        seen.add(key)
        rows.append({'id': rec['id'], 'retailer_id': rid, 'name': name[:100], 'street': (addr.get('freeform') or '')[:120] or None,
                     'postcode': addr.get('postcode'), 'city': (addr.get('locality') or '').title() or None,
                     'lat': lat, 'lon': lon, 'confidence': round(rec['confidence'], 2)})
    print(fr.path.split('/')[-1][:12], len(keep), 'row groups', round(time.time() - t0, 1), 's', len(rows), 'stores', flush=True)

rows.sort(key=lambda r: (r['retailer_id'], r['city'] or '', r['name']))
json.dump({'source': 'overture_places', 'release': release, 'license': 'CDLA-Permissive-2.0', 'stores': rows},
          open(out_path, 'w'), ensure_ascii=False, separators=(',', ':'))
print('wrote', len(rows), 'stores to', out_path)
