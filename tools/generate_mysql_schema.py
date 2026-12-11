#!/usr/bin/env python3
"""Regenerate MySQL 8.4 DDL from the exported source migrations, without a database connection."""
from pathlib import Path
import sqlite3,json,re
root=Path(__file__).resolve().parents[1];db=sqlite3.connect(':memory:')
for f in sorted((root/'source-current/drizzle').glob('*.sql')):db.executescript(f.read_text())
provenance=json.loads((root/'docs/source-provenance.json').read_text());commit=provenance['commit']
header=['-- Crescent PetroChem | MySQL 8.4 | source commit '+commit,'-- Run once in a NEW empty database. No DROP/TRUNCATE and no seeded admin password.','-- DDL auto-commits in MySQL. Run without --force.',"SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin;","SET SESSION time_zone = '+00:00';",'']
lengths={'username':64,'display_name':100,'email':254,'role':16,'password_hash':255,'platform_id':255,'actor_name':100,'action':100,'legacy_key':100,'slug':80,'name':255,'short_code':24,'tagline':200,'family_label':250,'tone':16,'catalogue_url':1000,'price_url':1000,'grade_code':100,'family':100,'pdf_key':512,'pdf_name':160,'import_key':191,'reference':32,'company':255,'product_name':255,'industry':80,'source_page':500,'status':20,'updated_by':100,'title':255,'file_key':512,'file_name':160,'file_type':100,'mobile':16,'uploaded_by':100,'financial_year':9,'report_title':180,'draft_subject':180,'sha256':64}
longtext={'description','application_points','application','message','notes','target','draft_body'};manifest={};statements={}
for (table,) in db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall():
 columns=[];parts=[];primary=[]
 for _,name,kind,required,default,pk in db.execute('PRAGMA table_info('+table+')'):
  limit=lengths.get(name,64 if name in ['token_hash','grant_hash','request_fingerprint','visitor_key','csrf','key'] else 36 if name=='request_key' else 100)
  sqltype='BIGINT' if kind=='INTEGER' else 'DATE' if name=='effective_date' else 'LONGTEXT' if name in longtext else 'VARCHAR('+str(limit)+')'
  if name in ['username','slug','grade_code']:sqltype+=' COLLATE utf8mb4_0900_as_ci'
  line='  `'+name+'` '+sqltype+(' NOT NULL' if required or pk else ' NULL')
  if default is not None:line+=' DEFAULT '+('('+default+')' if name in longtext else default)
  parts.append(line);columns.append({'name':name,'nullable':not(required or pk),'kind':'integer' if kind=='INTEGER' else 'date' if name=='effective_date' else 'string','max_length':limit if kind!='INTEGER' and name!='effective_date' and name not in longtext else None})
  if pk:primary.append(name)
 parts.append('  PRIMARY KEY ('+','.join('`'+n+'`' for n in primary)+')')
 for idx in db.execute('PRAGMA index_list('+table+')').fetchall():
  if idx[3]=='pk':continue
  ic=[r for r in db.execute('PRAGMA index_xinfo("'+idx[1]+'")') if r[5]]
  label=idx[1] if not idx[1].startswith('sqlite_autoindex') else table+'_'+'_'.join(r[2] for r in ic)+'_uq'
  parts.append('  '+('UNIQUE KEY' if idx[2] else 'KEY')+' `'+label+'` ('+','.join('`'+r[2]+'`'+(' DESC' if r[3] else '') for r in ic)+')')
 for fk in db.execute('PRAGMA foreign_key_list('+table+')'):parts.append('  CONSTRAINT `fk_'+table+'_'+fk[3]+'` FOREIGN KEY (`'+fk[3]+'`) REFERENCES `'+fk[2]+'` (`'+fk[4]+'`) ON DELETE RESTRICT ON UPDATE RESTRICT')
 if table=='admin_users':parts.append("  CONSTRAINT `ck_admin_role` CHECK (`role` IN ('super_admin','admin','viewer'))")
 if table=='website_enquiries':parts.append("  CONSTRAINT `ck_enquiry_status` CHECK (`status` IN ('new','in_progress','closed'))")
 if table=='annual_report_requests':parts.append("  CONSTRAINT `ck_annual_request_status` CHECK (`status` IN ('new','prepared','sent','closed'))")
 if table=='catalog_products':parts.append("  CONSTRAINT `ck_product_points` CHECK (JSON_VALID(`application_points`) AND JSON_TYPE(`application_points`)='ARRAY')")
 statements[table]='CREATE TABLE `'+table+'` (\n'+',\n'.join(parts)+'\n) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_bin;\n';manifest[table]=columns
(root/'mysql/01-schema.sql').write_text('\n'.join(header+list(statements.values())))
(root/'mysql/04-upgrade-annual-reports.sql').write_text('\n'.join(['-- Existing MySQL 8.4 installation with the original 12 tables only.','-- Back up first; do not also run full 01-schema.sql on this populated database.']+header[3:]+[sql for name,sql in statements.items() if name.startswith('annual_')]))
(root/'tools/schema-manifest.json').write_text(json.dumps(manifest,indent=2)+'\n')
p=root/'mysql/03-verification.sql';old=p.read_text();start=old.index("SELECT 'admin_users'");end=old.index(';',start);new='\nUNION ALL\n'.join("SELECT '"+name+"' AS table_name, COUNT(*) AS row_count FROM `"+name+'`' for name in manifest);p.write_text(old[:start]+new+old[end:])
print('Generated schema and manifest for '+str(len(manifest))+' tables; upgrade adds four annual-report tables.')
