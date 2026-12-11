import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFile,readdir} from 'node:fs/promises';import worker from '../dist/server/index.js';
const sqlite=new DatabaseSync(':memory:');for(const f of (await readdir('drizzle')).sort())if(f.endsWith('.sql'))sqlite.exec(await readFile('drizzle/'+f,'utf8'));
function prepared(sql,args=[]){return{bind(...v){return prepared(sql,v)},async first(){return sqlite.prepare(sql).get(...args)||null},async all(){return{results:sqlite.prepare(sql).all(...args)}},async run(){const r=sqlite.prepare(sql).run(...args);return{meta:{changes:r.changes}}}}}
const db={prepare:prepared,async batch(statements){sqlite.exec('BEGIN');try{const out=[];for(const s of statements)out.push(await s.run());sqlite.exec('COMMIT');return out}catch(e){sqlite.exec('ROLLBACK');throw e}}};
const env={DB:db,INITIAL_ADMIN_PLATFORM_ID:'owner-platform',INITIAL_ADMIN_EMAIL:'owner@example.test',ADMIN_BOOTSTRAP_TOKEN:'test-bootstrap-secret',CATALOG_IMPORT_TOKEN:'test-catalog-token'};
const owner={platform:'owner-platform'},staff={platform:'staff-platform'},manager={platform:'manager-platform'};
async function call(client,path,method='GET',data,overrides={}){const headers={'oai-authenticated-user-id':client.platform,...(client.platform==='owner-platform'?{'oai-authenticated-user-email':'owner@example.test'}:{}),'Origin':'https://crescent.test',...(client.cookie?{Cookie:client.cookie}:{}),...(client.csrf?{'X-CSRF-Token':client.csrf}:{}),...(data!==undefined?{'Content-Type':'application/json'}:{}),...overrides};for(const k of Object.keys(headers))if(headers[k]===null)delete headers[k];const r=await worker.fetch(new Request('https://crescent.test/api/admin'+path,{method,headers,body:data===undefined?undefined:JSON.stringify(data)}),env);const cookie=r.headers.get('Set-Cookie');if(cookie)client.cookie=cookie.split(';')[0];let result;try{result=await r.json()}catch{}if(path==='/session'&&result?.csrf)client.csrf=result.csrf;return{status:r.status,data:result,headers:r.headers};}
async function login(c,username,password){const r=await call(c,'/login','POST',{username,password});assert.equal(r.status,200,JSON.stringify(r.data));await call(c,'/session');}
const initial='Owner-test-passphrase-01',temporary='Staff-test-passphrase-01',changed='Staff-test-passphrase-02';
test('Account setup, authorization, lifecycle, CSRF, session revocation and rate limiting',async()=>{
 await call(owner,'/catalog/import-initial','POST',{}, {'X-Catalog-Import-Token':'test-catalog-token'});
 assert.equal((await call({platform:null},'/session')).status,401);
 assert.equal((await call(owner,'/bootstrap','POST',{}, {'X-Bootstrap-Token':'wrong'})).status,403);
 assert.equal((await call(owner,'/bootstrap','POST',{}, {'X-Bootstrap-Token':env.ADMIN_BOOTSTRAP_TOKEN})).status,201);
 assert.equal((await call(owner,'/bootstrap','POST',{}, {'X-Bootstrap-Token':env.ADMIN_BOOTSTRAP_TOKEN})).data.created,false);
 assert.equal((await call(owner,'/session')).data.setup_allowed,true);
 assert.equal((await call(staff,'/setup','POST',{password:initial})).status,403);
 assert.equal((await call(owner,'/setup','POST',{password:'short'})).status,400);
 assert.equal((await call(owner,'/setup','POST',{password:initial})).status,200);
 assert.equal((await call(owner,'/setup','POST',{password:initial})).status,409);
 const me=await call(owner,'/session');assert.equal(me.data.user.username,'vishal.shah');assert.equal(me.data.user.role,'super_admin');assert.ok(!JSON.stringify(me.data).includes('password_hash'));
 assert.match(me.headers.get('Cache-Control'),/no-store/);
 const payload={username:'staff.one',display_name:'Staff One',email:'staff@example.test',role:'viewer',password:temporary};
 assert.equal((await call(owner,'/users','POST',payload,{'X-CSRF-Token':null})).status,403);
 assert.equal((await call(owner,'/users','POST',payload,{Origin:'https://evil.test'})).status,403);
 assert.equal((await call(owner,'/users','POST',payload)).status,201);
 assert.equal((await call(owner,'/users','POST',{...payload,username:'STAFF.ONE'})).status,409);
 assert.equal((await call(owner,'/users','POST',{...payload,username:'bad.role',role:'super_admin'})).status,400);
 await login(staff,'staff.one',temporary);assert.equal((await call(staff,'/stats')).status,403);
 assert.equal((await call(staff,'/password','POST',{current_password:'wrong',password:changed})).status,400);
 const before=staff.cookie;assert.equal((await call(staff,'/password','POST',{current_password:temporary,password:changed})).status,200);await call(staff,'/session');assert.notEqual(staff.cookie,before);
 assert.equal((await call(staff,'/stats')).status,200);assert.equal((await call(staff,'/users')).status,403);assert.equal((await call(staff,'/audit')).status,403);assert.equal((await call(staff,'/users','POST',payload)).status,403);
 assert.equal((await call({...staff,platform:'different-platform'},'/stats')).status,401);
 const list=(await call(owner,'/users')).data.users;const user=list.find(u=>u.username==='staff.one'),superUser=list.find(u=>u.role==='super_admin');assert.ok(user);assert.equal(sqlite.prepare('SELECT password_hash FROM admin_users WHERE id=?').get(user.id).password_hash.startsWith('pbkdf2$100000$'),true);
 assert.equal((await call(owner,'/users/'+superUser.id,'POST',{display_name:'Hacked',email:'',role:'viewer',active:false})).status,403);
 assert.equal((await call(owner,'/users/'+user.id+'/reset-password','POST',{password:temporary})).status,200);
 assert.equal((await call(staff,'/stats')).status,401);
 await login(staff,'staff.one',temporary);assert.equal((await call(staff,'/password','POST',{current_password:temporary,password:changed})).status,200);await call(staff,'/session');
 assert.equal((await call(owner,'/users/'+user.id,'POST',{display_name:'Staff One',email:'staff@example.test',role:'viewer',active:false})).status,200);
 assert.equal((await call(staff,'/stats')).status,401);assert.equal((await call(staff,'/login','POST',{username:'staff.one',password:changed})).status,401);
 assert.equal((await call(owner,'/users/'+user.id,'POST',{display_name:'Staff One',email:'staff@example.test',role:'admin',active:true})).status,200);
 await login(manager,'staff.one',changed);assert.equal((await call(manager,'/users')).status,200);assert.equal((await call(manager,'/users/'+superUser.id+'/reset-password','POST',{password:temporary})).status,403);
 for(let i=0;i<5;i++)assert.equal((await call({platform:'rate-test'},'/login','POST',{username:'unknown',password:'incorrect-password'})).status,401);
 assert.equal((await call({platform:'rate-test'},'/login','POST',{username:'unknown',password:'incorrect-password'})).status,429);
 const log=(await call(owner,'/audit')).data.events;assert.ok(log.some(x=>x.action==='password_reset'));assert.ok(!JSON.stringify(log).includes(temporary));
 assert.equal((await call(manager,'/logout','POST',{})).status,200);assert.equal((await call(manager,'/users')).status,401);
});
test('Existing website assets are preserved and admin responses are protected',async()=>{
 for(const path of ['/','/about.html','/industries.html','/polypropylene.html','/polyethylene.html','/polyvinyl-chloride.html','/elastomers.html','/assets/hero.png']){const r=await worker.fetch(new Request('https://crescent.test'+path),env);assert.equal(r.status,200,path);const file='public'+(path==='/'?'/index.html':path);if(path.includes('/assets/'))assert.deepEqual(Buffer.from(await r.arrayBuffer()),await readFile(file));else assert.match(await r.text(),/Crescent/);}
 const admin=await worker.fetch(new Request('https://crescent.test/admin'),env);assert.equal(admin.status,200);assert.match(admin.headers.get('Content-Security-Policy'),/default-src 'self'/);assert.match(admin.headers.get('Cache-Control'),/no-store/);
 assert.equal((await worker.fetch(new Request('https://crescent.test/not-found'),env)).status,404);
});
