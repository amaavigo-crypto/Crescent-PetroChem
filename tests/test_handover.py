import importlib.util,json,pathlib,sqlite3,tempfile,unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
spec=importlib.util.spec_from_file_location('migration',ROOT/'tools/export_sqlite_to_mysql.py');migration=importlib.util.module_from_spec(spec);spec.loader.exec_module(migration)
class HandoverTests(unittest.TestCase):
 def setUp(self):
  self.temp=tempfile.TemporaryDirectory();self.directory=pathlib.Path(self.temp.name);self.database=self.directory/'source.sqlite';self.db=sqlite3.connect(self.database)
  for file in sorted((ROOT/'source-current/drizzle').glob('*.sql')):self.db.executescript(file.read_text())
 def tearDown(self):self.db.close();self.temp.cleanup()
 def user(self):
  self.db.execute("INSERT INTO admin_users VALUES ('owner','test.owner','Test Owner','test@example.test','super_admin','pbkdf2$100000$test$hash',1,0,NULL,1,1)")
  self.db.commit()
 def test_schema_parity_and_seed(self):
  schema=(ROOT/'mysql/01-schema.sql').read_text()
  for table,columns in migration.MANIFEST.items():
   self.assertIn('CREATE TABLE `'+table+'`',schema)
   self.assertEqual([r[1] for r in self.db.execute('PRAGMA table_info('+table+')')],[c['name'] for c in columns])
  seed=(ROOT/'mysql/02-optional-original-catalogue.sql').read_text();self.assertEqual(seed.count('INSERT INTO `catalog_products`'),4);self.assertEqual(seed.count('INSERT INTO `catalog_grades`'),50);self.assertNotIn('INSERT INTO `admin_users`',seed)
 def test_safe_literals_unicode_controls_and_apostrophes(self):
  value="Quote ' \\ newline\nNUL\0 मराठी 😀";encoded=migration.literal(value)
  self.assertEqual(encoded,"CONVERT(X'"+value.encode().hex()+"' USING utf8mb4)");self.assertEqual(migration.literal(None),'NULL');self.assertEqual(migration.literal(1796687400000),'1796687400000')
  with self.assertRaises(ValueError):migration.literal(float('nan'))
 def test_empty_schema_and_private_output(self):
  output=self.directory/'data.sql';counts=migration.export(self.database,output);self.assertEqual(sum(c['exported'] for c in counts.values()),0);self.assertEqual(output.stat().st_mode & 0o777,0o600)
  with self.assertRaises(FileExistsError):migration.export(self.database,output)
 def test_user_hash_kept_sessions_dropped(self):
  self.user();self.db.execute("INSERT INTO admin_sessions VALUES ('hash','owner','platform','csrf',999999)");self.db.execute("INSERT INTO admin_auth_limits VALUES ('hash',3,1)");self.db.commit()
  data,counts,objects=migration.inspect_database(self.database);self.assertEqual(data['admin_users'][0]['password_hash'],'pbkdf2$100000$test$hash');self.assertEqual(counts['admin_sessions'],{'source':1,'exported':0});self.assertEqual(data['admin_auth_limits'],[])
 def test_invalid_lengths_stop_before_output(self):
  self.user();self.db.execute('UPDATE admin_users SET username=?',('a'*65,));self.db.commit();output=self.directory/'bad.sql'
  with self.assertRaisesRegex(ValueError,'column length'):migration.export(self.database,output)
  self.assertFalse(output.exists())
 def test_served_reports_preserved_pending_grants_excluded(self):
  values=('id','request','fingerprint','grant','visitor',99999,'price','product','Product','List','2020-01-01','price.xlsx','+919876543210','/price-updates.html',1,2)
  self.db.execute('INSERT INTO price_downloads VALUES ('+','.join('?'*16)+')',values);self.db.execute('INSERT INTO price_downloads VALUES ('+','.join('?'*16)+')',('pending','request2','fingerprint','grant2','visitor',99999,'price','product','Product','List','2020-01-01','price.xlsx','+919876543210','/price-updates.html',1,None));self.db.commit()
  data,counts,objects=migration.inspect_database(self.database);self.assertEqual(counts['price_downloads'],{'source':2,'exported':1});self.assertEqual(data['price_downloads'][0]['expires_at'],0)
 def test_schema_mismatch_fails(self):
  self.db.execute('ALTER TABLE admin_users ADD COLUMN surprise TEXT');self.db.commit()
  with self.assertRaisesRegex(ValueError,'Schema mismatch'):migration.inspect_database(self.database)
 def test_annual_pdf_versions_and_drafts_migrate(self):
  self.db.execute("INSERT INTO annual_reports(id,financial_year,title,current_file_id,published,created_at,updated_at) VALUES('report','2026-2027','Annual Report','file',1,1,1)")
  self.db.execute("INSERT INTO annual_report_files VALUES('file','report','annual-reports/original.pdf','annual-report.pdf',100,'hash','owner',1)")
  self.db.execute("INSERT INTO annual_report_requests(id,reference,request_key,request_fingerprint,report_id,file_id,financial_year,report_title,name,company,email,mobile,source_page,draft_subject,draft_body,status,created_at,updated_at) VALUES('request','AR-TEST','key','fingerprint','report','file','2026-2027','Annual Report','Test Visitor','Test Co','test@example.test','+12025550100','/about.html','Subject','Note','prepared',1,1)")
  self.db.execute("INSERT INTO annual_report_limits VALUES('visitor',1,1)");self.db.commit()
  data,counts,objects=migration.inspect_database(self.database)
  self.assertEqual(len(migration.MANIFEST),16);self.assertEqual(counts['annual_report_requests']['exported'],1);self.assertEqual(data['annual_report_requests'][0]['draft_body'],'Note');self.assertIn('annual-reports/original.pdf',objects);self.assertEqual(data['annual_report_limits'],[])
 def test_annual_attachment_mismatch_is_rejected(self):
  self.db.execute("INSERT INTO annual_reports(id,financial_year,title,current_file_id,published,created_at,updated_at) VALUES('report','2026-2027','Annual Report','missing',1,1,1)");self.db.commit()
  with self.assertRaisesRegex(ValueError,'current PDF mismatch'):migration.inspect_database(self.database)
if __name__=='__main__':unittest.main()
