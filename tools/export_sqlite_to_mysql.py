#!/usr/bin/env python3
"""Offline conversion of an owner-provided SQLite snapshot; never connects to production.
Run from any directory. Python 3.10+ standard library only. Output contains personal data.
"""
import argparse, datetime, json, math, os, pathlib, sqlite3, sys
MANIFEST=json.loads(pathlib.Path(__file__).with_name('schema-manifest.json').read_text())
EPHEMERAL={'admin_sessions','admin_auth_limits','enquiry_rate_limits','price_download_limits','annual_report_limits'}

def literal(value):
    if value is None:return 'NULL'
    if isinstance(value,bool):return str(int(value))
    if isinstance(value,int):return str(value)
    if isinstance(value,float):
        if not math.isfinite(value):raise ValueError('Non-finite value')
        raise ValueError('Floating point values are unsupported by this schema')
    if not isinstance(value,str):raise ValueError('Expected text, integer or null')
    # Hex Unicode expressions avoid quoting/backslash/sql_mode and mysql-client escape issues.
    return "CONVERT(X'"+value.encode('utf-8').hex()+"' USING utf8mb4)"

def inspect_database(path):
    connection=sqlite3.connect(pathlib.Path(path).resolve().as_uri()+'?mode=ro',uri=True)
    connection.row_factory=sqlite3.Row;connection.execute('PRAGMA query_only=ON')
    dataset={};counts={};seen={};objects=set();errors=[]
    try:
        for table,columns in MANIFEST.items():
            found={r['name'] for r in connection.execute('PRAGMA table_info("'+table+'")')}
            expected={c['name'] for c in columns}
            if found!=expected:raise ValueError('Schema mismatch for '+table+'; use an export matching the supplied migrations.')
            counts[table]={'source':connection.execute('SELECT COUNT(*) FROM "'+table+'"').fetchone()[0],'exported':0}
            dataset[table]=[]
            if table in EPHEMERAL:continue
            for index,row in enumerate(connection.execute('SELECT * FROM "'+table+'"'),1):
                row=dict(row)
                if table=='price_downloads':
                    if row['served_at'] is None:continue
                    row['expires_at']=0 # Keep the report; revoke pre-migration file grants.
                for column in columns:
                    key=column['name'];value=row[key]
                    if value is None:
                        if not column['nullable']:errors.append(f'{table} row {index}: null {key}')
                        continue
                    kind=column['kind']
                    if kind=='integer':
                        if not isinstance(value,int) or not -(2**63)<=value<2**63:errors.append(f'{table} row {index}: invalid integer {key}')
                    elif not isinstance(value,str):errors.append(f'{table} row {index}: invalid text {key}')
                    elif kind=='date':
                        try:
                            date=datetime.date.fromisoformat(value)
                            if date.isoformat()!=value or date.year<1000:raise ValueError()
                        except ValueError:errors.append(f'{table} row {index}: invalid MySQL date {key}')
                    elif column['max_length'] and len(value)>column['max_length']:errors.append(f'{table} row {index}: {key} exceeds MySQL column length')
                if table=='admin_users' and row['role'] not in ['super_admin','admin','viewer']:errors.append('Invalid admin role')
                if table=='annual_report_requests' and row['status'] not in ['new','prepared','sent','closed']:errors.append('Invalid annual report request status')
                if table=='annual_reports':
                    year=row['financial_year']
                    if not isinstance(year,str) or not __import__('re').fullmatch(r'[0-9]{4}-[0-9]{4}',year) or int(year[:4])<1900 or int(year[5:])!=int(year[:4])+1:errors.append('Invalid annual report financial year')
                if table=='website_enquiries' and row['status'] not in ['new','in_progress','closed']:errors.append('Invalid enquiry status')
                if table=='catalog_products':
                    try:
                        if not isinstance(json.loads(row['application_points']),list):raise ValueError()
                    except (ValueError,TypeError):errors.append('Invalid application_points array')
                for key in ({'admin_users':['username'],'catalog_products':['slug'],'catalog_grades':['grade_code']}.get(table,[])):
                    value=row[key]
                    if not isinstance(value,str):continue
                    if not value.isascii() or value!=value.strip():errors.append(f'{table} row {index}: {key} needs manual MySQL collation review (non-ASCII or whitespace)')
                    unique=(table,row.get('product_id') if table=='catalog_grades' else None,key,value.lower())
                    if unique in seen:errors.append(f'{table} row {index}: case-insensitive duplicate {key}')
                    seen[unique]=True
                if table=='catalog_grades' and row.get('pdf_key'):objects.add(row['pdf_key'])
                if table in ['price_updates','annual_report_files'] and row.get('file_key'):objects.add(row['file_key'])
                dataset[table].append(row)
            counts[table]['exported']=len(dataset[table])
        for table,column,parent in [('catalog_grades','product_id','catalog_products'),('price_updates','product_id','catalog_products'),('annual_report_files','report_id','annual_reports'),('annual_report_requests','report_id','annual_reports'),('annual_report_requests','file_id','annual_report_files')]:
            parents={r['id'] for r in dataset[parent]}
            if any(r[column] not in parents for r in dataset[table]):errors.append(table+' has an orphan '+column)
        report_files={r['id']:r for r in dataset['annual_report_files']}
        for r in dataset['annual_reports']:
            if r['current_file_id'] and (r['current_file_id'] not in report_files or report_files[r['current_file_id']]['report_id']!=r['id']):errors.append('Annual report current PDF mismatch')
        for r in dataset['annual_report_requests']:
            if r['file_id'] in report_files and report_files[r['file_id']]['report_id']!=r['report_id']:errors.append('Annual report request PDF mismatch')
        if errors:raise ValueError('\n'.join(errors[:30]))
        return dataset,counts,sorted(objects)
    finally:connection.close()

def export(path,output):
    data,counts,objects=inspect_database(path)
    lines=['-- Private data export. Import into an EMPTY MySQL 8.4 schema; do not combine with seed SQL.',"SET NAMES utf8mb4 COLLATE utf8mb4_0900_bin;","SET SESSION time_zone = '+00:00';",'START TRANSACTION;']
    for table,rows in data.items():
        columns=[c['name'] for c in MANIFEST[table]]
        for row in rows:lines.append('INSERT INTO `'+table+'` ('+','.join('`'+c+'`' for c in columns)+') VALUES ('+','.join(literal(row[c]) for c in columns)+');')
    lines.append('COMMIT;')
    target=pathlib.Path(output)
    descriptor=os.open(target,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
    with os.fdopen(descriptor,'w',encoding='utf-8') as file:file.write('\n'.join(lines)+'\n')
    # Sidecars are separate private files. Refuse to replace an existing sidecar.
    for suffix,value in [('.counts.json',counts),('.objects.json',objects)]:
        side=pathlib.Path(str(target)+suffix)
        descriptor=os.open(side,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(descriptor,'w',encoding='utf-8') as file:json.dump(value,file,indent=2);file.write('\n')
    return counts

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('--sqlite',required=True);parser.add_argument('--output',required=True)
    args=parser.parse_args()
    try:
        for suffix in ['', '.counts.json','.objects.json']:
            if pathlib.Path(args.output+suffix).exists():raise ValueError('Output or sidecar exists; choose a new output name.')
        counts=export(args.sqlite,args.output)
        print('Created private MySQL data script, row counts and object-key checklist. No database was changed.')
        print('Exported '+str(sum(r['exported'] for r in counts.values()))+' rows. Sessions, limits and pending downloads are excluded.')
    except (ValueError,OSError,sqlite3.Error) as error:
        print('Conversion stopped: '+str(error),file=sys.stderr);sys.exit(1)
