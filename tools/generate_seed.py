#!/usr/bin/env python3
"""Generate the optional original catalogue seed; not a live-data export."""
import json,pathlib,sys,time
from export_sqlite_to_mysql import literal
root=pathlib.Path(__file__).resolve().parents[1]
source=json.loads((root/'source-current/data/catalog-initial.json').read_text())
now=1796668200000 # 8 December 2026 00:00 IST; provenance timestamp, not a price date.
lines=['-- OPTIONAL: original source catalogue only: 4 products / 50 grades.', '-- Not current production content. Do not run on a migrated/existing database.', '-- Plain INSERT deliberately fails on duplicates instead of overwriting current records.', 'SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin;', 'START TRANSACTION;']
def insert(table,row):lines.append('INSERT INTO `'+table+'` ('+','.join('`'+k+'`' for k in row)+') VALUES ('+','.join(literal(v) for v in row.values())+');')
for product in source['products']:
 row={k:v for k,v in product.items() if k!='grades'};row['application_points']=json.dumps(row['application_points'],ensure_ascii=False);row.update(published=1,created_at=now,updated_at=now);insert('catalog_products',row)
 for grade in product['grades']:insert('catalog_grades',{**grade,'product_id':product['id'],'published':1,'created_at':now,'updated_at':now})
insert('catalog_imports',{'import_key':source['import_key'],'applied_at':now});lines.append('COMMIT;')
(root/'mysql/02-optional-original-catalogue.sql').write_text('\n'.join(lines)+'\n')
print('Generated original catalogue seed. No database changed.')
