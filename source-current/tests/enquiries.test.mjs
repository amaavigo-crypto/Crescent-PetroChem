import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile,readdir} from 'node:fs/promises';import worker from '../dist/server/index.js';
const sqlite=new DatabaseSync(':memory:');for(const f of (await readdir('drizzle')).sort())if(f.endsWith('.sql'))sqlite.exec(await readFile('drizzle/'+f,'utf8'));
function prepare(sql,args=[]){return{bind(...values){return prepare(sql,values)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return{results:sqlite.prepare(sql).all(...args)}},async run(){const r=sqlite.prepare(sql).run(...args);return{meta:{changes:r.changes}}}}}
const DB={prepare,async batch(ss){sqlite.exec('BEGIN');try{const rows=[];for(const s of ss)rows.push(await s.run());sqlite.exec('COMMIT');return rows}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const env={DB,INITIAL_ADMIN_EMAIL:'owner@example.test',ADMIN_BOOTSTRAP_TOKEN:'test-admin',CATALOG_IMPORT_TOKEN:'test-import'};
const owner={pid:'owner',email:'owner@example.test'},staff={pid:'staff'};
async function admin(c,path,method='GET',data,extra={}){const headers={...(c.pid?{'oai-authenticated-user-id':c.pid}:{}),...(c.email?{'oai-authenticated-user-email':c.email}:{}),...(c.cookie?{Cookie:c.cookie}:{}),...(c.csrf?{'X-CSRF-Token':c.csrf}:{}),...(method!=='GET'?{Origin:'https://crescent.test','Content-Type':'application/json'}:{}),...extra};for(const key in headers)if(headers[key]===null)delete headers[key];const response=await worker.fetch(new Request('https://crescent.test/api/admin'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);const cookie=response.headers.get('Set-Cookie');if(cookie)c.cookie=cookie.split(';')[0];const result=await response.json();if(path==='/session'&&result.csrf)c.csrf=result.csrf;return{status:response.status,data:result};}
function enquiry(changes={}){return{submission_id:crypto.randomUUID(),name:'Visitor Example',company:'Example Company',email:'visitor@example.test',product_id:'product-pp',grade_code:'H029SG',industry:'Packaging',message:'Please confirm availability and a quotation for 2 tonnes.',source_page:'/polypropylene.html#grades',website:'',...changes};}
async function submit(data,extra={}){const headers={Origin:'https://crescent.test','Content-Type':'application/json','oai-authenticated-user-id':'visitor',...extra};for(const key in headers)if(headers[key]===null)delete headers[key];const r=await worker.fetch(new Request('https://crescent.test/api/enquiries',{method:'POST',headers,body:JSON.stringify(data)}),env);return{status:r.status,data:await r.json()};}
let saved;
test('Website submissions persist contextual fields and retries do not duplicate or expose private data',async()=>{
 await admin({},'/catalog/import-initial','POST',{}, {'X-Catalog-Import-Token':'test-import'});
 const request=enquiry({message:'Please quote.\nDelivery in Mumbai. <script>test</script>'});const first=await submit(request);assert.equal(first.status,201,JSON.stringify(first));assert.match(first.data.reference,/^CP-[A-F0-9]{12}$/);assert.deepEqual(Object.keys(first.data).sort(),['ok','reference']);
 saved=sqlite.prepare('SELECT * FROM website_enquiries WHERE reference=?').get(first.data.reference);assert.equal(saved.name,request.name);assert.equal(saved.product_name,'Polypropylene');assert.equal(saved.grade_code,'H029SG');assert.equal(saved.grade_id,'grade-pp-001');assert.equal(saved.industry,'Packaging');assert.equal(saved.source_page,'/polypropylene.html#grades');assert.equal(saved.status,'new');assert.equal(saved.message,request.message);
 const retry=await submit(request);assert.equal(retry.status,200);assert.equal(retry.data.reference,first.data.reference);assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM website_enquiries').get().n,1);
 assert.equal((await submit({...request,message:'Different message'})).status,409);
 const general=await submit(enquiry({product_id:'',grade_code:'Unknown grade',industry:'Other',source_page:'/index.html?secret=discarded'}));assert.equal(general.status,201);assert.equal(sqlite.prepare('SELECT source_page FROM website_enquiries WHERE reference=?').get(general.data.reference).source_page,'/index.html');
 assert.equal((await worker.fetch(new Request('https://crescent.test/api/enquiries'),env)).status,405);assert.equal((await admin({},'/enquiries')).status,401);
});
test('Validation, same-origin enforcement and submission rate limit',async()=>{
 assert.equal((await submit(enquiry(),{Origin:'https://other.test'})).status,403);assert.equal((await submit(enquiry(),{Origin:null})).status,403);assert.equal((await submit(enquiry(),{'Content-Type':'text/plain'})).status,415);
 for(const changes of [{name:''},{email:'invalid'},{company:''},{message:''},{industry:'Not a valid option'},{source_page:'https://other.test/page'},{source_page:'/admin'},{product_id:'missing-product'},{message:'a'.repeat(5001)},{submission_id:'bad-key'},{website:'spam'}])assert.equal((await submit(enquiry(changes))).status,400,JSON.stringify(changes).slice(0,100));
 assert.equal((await submit(enquiry({message:'a'.repeat(26000)}))).status,413);
 for(let i=0;i<10;i++)assert.equal((await submit(enquiry({message:'Rate test '+i}),{'oai-authenticated-user-id':'rate-limited-visitor'})).status,201);
 assert.equal((await submit(enquiry(),{'oai-authenticated-user-id':'rate-limited-visitor'})).status,429);
});
test('Admin list, details, statuses, search, filters and permission boundaries',async()=>{
 await admin(owner,'/bootstrap','POST',{}, {'X-Bootstrap-Token':'test-admin'});await admin(owner,'/setup','POST',{password:'Owner-test-password-001'});await admin(owner,'/session');
 let result=await admin(owner,'/enquiries?q='+encodeURIComponent(saved.reference));assert.equal(result.status,200);assert.equal(result.data.total,1);assert.ok(!JSON.stringify(result.data).includes('request_key'));assert.equal(result.data.enquiries[0].reference,saved.reference);
 const detail=await admin(owner,'/enquiries/'+saved.id);assert.equal(detail.data.enquiry.message,saved.message);assert.ok(!('request_fingerprint' in detail.data.enquiry));
 assert.equal((await admin(owner,'/enquiries/'+saved.id,'POST',{status:'in_progress',revision:1},{'X-CSRF-Token':null})).status,403);
 assert.equal((await admin(owner,'/enquiries/'+saved.id,'POST',{status:'bad',revision:1})).status,400);
 result=await admin(owner,'/enquiries/'+saved.id,'POST',{status:'in_progress',revision:1});assert.equal(result.status,200);assert.equal(result.data.enquiry.updated_by,'vishal.shah');assert.equal(result.data.enquiry.status,'in_progress');assert.equal((await admin(owner,'/enquiries/'+saved.id,'POST',{status:'closed',revision:1})).status,409);
 result=await admin(owner,'/enquiries?status=in_progress&product=product-pp');assert.equal(result.data.total,1);assert.equal(result.data.enquiries[0].id,saved.id);
 result=await admin(owner,'/enquiries?product=__general__');assert.equal(result.data.total,1);assert.equal(result.data.enquiries[0].product_name,'');
 assert.equal((await admin(owner,'/enquiries?q='+encodeURIComponent("' OR 1=1 --"))).data.total,0);assert.equal((await admin(owner,'/enquiries?page=-1')).status,400);assert.equal((await admin(owner,'/enquiries?status=invalid')).status,400);assert.equal((await admin(owner,'/enquiries?from=2026-02-30')).status,400);assert.equal((await admin(owner,'/enquiries?from=2026-02-03&to=2026-02-01')).status,400);
 await admin(owner,'/users','POST',{username:'enquiry.staff',display_name:'Staff',email:'',role:'viewer',password:'Temporary-staff-password'});await admin(staff,'/login','POST',{username:'enquiry.staff',password:'Temporary-staff-password'});await admin(staff,'/session');await admin(staff,'/password','POST',{current_password:'Temporary-staff-password',password:'Changed-staff-password'});await admin(staff,'/session');
 assert.equal((await admin(staff,'/enquiries')).status,403);assert.equal((await admin(staff,'/enquiries/'+saved.id)).status,403);assert.equal((await admin(staff,'/enquiries/'+saved.id,'POST',{status:'closed',revision:2})).status,403);
 result=await admin(owner,'/enquiries/'+saved.id,'POST',{status:'closed',revision:2});assert.equal(result.status,200);assert.equal((await admin(owner,'/enquiries?status=closed')).data.total,1);
 const audits=(await admin(owner,'/audit')).data.events;assert.ok(audits.some(e=>e.action==='enquiry_status_updated'));assert.ok(!JSON.stringify(audits).includes(saved.message));
 sqlite.prepare("UPDATE catalog_products SET name='Renamed PP' WHERE id='product-pp'").run();assert.equal((await admin(owner,'/enquiries/'+saved.id)).data.enquiry.product_name,'Polypropylene');
});
test('Pagination and Indian date boundaries are exact',async()=>{
 const insert=sqlite.prepare('INSERT INTO website_enquiries(id,reference,request_key,request_fingerprint,name,company,email,message,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?)');
 for(let i=0;i<30;i++){const id=crypto.randomUUID();insert.run(id,'FIXTURE-'+i,crypto.randomUUID(),'test','Pagination Visitor','Example','test@example.test','Page fixture',Date.now()+i,Date.now()+i);}
 let result=await admin(owner,'/enquiries?q=Pagination');assert.equal(result.data.total,30);assert.equal(result.data.enquiries.length,25);result=await admin(owner,'/enquiries?q=Pagination&page=2');assert.equal(result.data.enquiries.length,5);
 for(const [ref,date] of [['BEFORE','2026-01-01T18:29:59Z'],['AFTER','2026-01-01T18:30:00Z']]){const id=crypto.randomUUID(),time=Date.parse(date);insert.run(id,ref,crypto.randomUUID(),'test','Boundary Visitor','Example','date@example.test','Boundary fixture',time,time);}
 result=await admin(owner,'/enquiries?q=Boundary&from=2026-01-02&to=2026-01-02');assert.equal(result.data.total,1);assert.equal(result.data.enquiries[0].reference,'AFTER');
});
