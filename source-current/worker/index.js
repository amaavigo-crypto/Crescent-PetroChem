/* ASSET_MAP */
const COOKIE='__Host-crescent_admin';
const SESSION_MS=8*60*60*1000;
const PERMISSIONS={super_admin:['users.view','users.manage','audit.view','catalog.manage','enquiries.manage','prices.manage','reports.manage'],admin:['users.view','users.manage','audit.view','catalog.manage','enquiries.manage','prices.manage','reports.manage'],viewer:[]};
const encoder=new TextEncoder();
class AppError extends Error{constructor(status,message){super(message);this.status=status}}
function fail(status,message){throw new AppError(status,message)}
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...headers}})}
function cleanUser(u){return {id:u.id,username:u.username,display_name:u.display_name,email:u.email,role:u.role,active:!!u.active,must_change:!!u.must_change,setup_required:!u.password_hash,last_login:u.last_login,created_at:u.created_at,updated_at:u.updated_at}}
function hex(bytes){return Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('')}
function random(){return hex(crypto.getRandomValues(new Uint8Array(32)))}
async function digest(value){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)))}
function equal(a,b){if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
async function passwordHash(password,salt=random().slice(0,32)){const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);const bits=await crypto.subtle.deriveBits({name:'PBKDF2',salt:encoder.encode(salt),iterations:100000,hash:'SHA-256'},key,256);return `pbkdf2$100000$${salt}$${hex(bits)}`}
async function verifyPassword(password,hash){const salt=hash?.split('$')[2]||'00000000000000000000000000000000';const result=await passwordHash(password,salt);return !!hash&&equal(result,hash)}
function passwordRule(password){if(typeof password!=='string'||password.length<12||password.length>128)fail(400,'Use a password of 12–128 characters.');}
function identity(request){const id=request.headers.get('oai-authenticated-user-id');if(!id)fail(401,'Sign in with ChatGPT to access this private site.');return id;}
function owner(request,env){const email=request.headers.get('oai-authenticated-user-email');return !!email&&!!env.INITIAL_ADMIN_EMAIL&&email.toLowerCase()===env.INITIAL_ADMIN_EMAIL.toLowerCase();}
function originCheck(request){const origin=request.headers.get('Origin');if(origin!==new URL(request.url).origin)fail(403,'Request origin could not be verified.');const type=request.headers.get('Content-Type')||'';const pdfUpload=/^\/api\/admin\/annual-reports(?:\/[a-zA-Z0-9-]+)?$/.test(new URL(request.url).pathname)||new URL(request.url).pathname==='/api/admin/prices'||/\/api\/admin\/catalog\/grades\/[^/]+\/pdf$/.test(new URL(request.url).pathname);if(!type.startsWith('application/json')&&!(pdfUpload&&type.startsWith('multipart/form-data;')))fail(415,'JSON or a supported file upload is required.');}
async function body(request){const text=await request.text();if(text.length>12000)fail(413,'Request too large.');try{const data=JSON.parse(text);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data}catch{fail(400,'Invalid request.')}}
async function audit(db,actor,action,target=''){await db.prepare('INSERT INTO admin_audit (id, actor_id, actor_name, action, target, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(),actor?.id||null,actor?.username||'system',action,String(target).slice(0,150),Date.now()).run()}
function statement(db,sql,args){return db.prepare(sql).bind(...args)}
async function current(request,env){const pid=identity(request);const raw=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);if(!raw)return null;const hash=await digest(raw);const row=await env.DB.prepare('SELECT s.csrf, s.platform_id, s.expires_at, u.* FROM admin_sessions s JOIN admin_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>? AND u.active=1').bind(hash,Date.now()).first();if(!row||row.platform_id!==pid)return null;return {user:row,hash,csrf:row.csrf};}
async function requireSession(request,env,permission){const s=await current(request,env);if(!s)fail(401,'Please log in to the admin panel.');if(permission&&!PERMISSIONS[s.user.role]?.includes(permission))fail(403,'Your account does not have access to this section.');return s;}
function csrf(request,s){if(!equal(request.headers.get('X-CSRF-Token'),s.csrf))fail(403,'Session verification failed. Refresh the page and try again.');}
async function newSession(db,user,platformId){const token=random(),hash=await digest(token),csrfValue=random();const expires=Date.now()+SESSION_MS;await db.batch([statement(db,'DELETE FROM admin_sessions WHERE expires_at < ?',[Date.now()]),statement(db,'INSERT INTO admin_sessions (token_hash,user_id,platform_id,csrf,expires_at) VALUES (?,?,?,?,?)',[hash,user.id,platformId,csrfValue,expires])]);return {csrf:csrfValue,cookie:`${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_MS/1000}`};}
function profile(data){const name=String(data.display_name||'').trim();const email=String(data.email||'').trim();if(name.length<1||name.length>100)fail(400,'Enter a name of up to 100 characters.');if(email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)))fail(400,'Enter a valid email address.');return {name,email};}
async function rateKey(request,username){return digest(identity(request)+'|'+username)}
async function checkRate(db,key){const row=await db.prepare('SELECT attempts,window_start FROM admin_auth_limits WHERE key=?').bind(key).first();if(row&&row.window_start>Date.now()-15*60000&&row.attempts>=5)fail(429,'Too many attempts. Please try again after 15 minutes.');}
async function failedAttempt(db,key){await db.prepare('INSERT INTO admin_auth_limits (key,attempts,window_start) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN window_start<? THEN 1 ELSE attempts+1 END, window_start=CASE WHEN window_start<? THEN excluded.window_start ELSE window_start END').bind(key,Date.now(),Date.now()-15*60000,Date.now()-15*60000).run()}
async function api(request,env,path){
 if(!env.DB)fail(503,'The account database is not available.');
 if(path==='/bootstrap'&&request.method==='POST'){
  const secret=request.headers.get('X-Bootstrap-Token');if(!env.ADMIN_BOOTSTRAP_TOKEN||!equal(secret,env.ADMIN_BOOTSTRAP_TOKEN))fail(403,'Access denied.');
  const existing=await env.DB.prepare('SELECT id FROM admin_users LIMIT 1').first();if(existing)return json({created:false});
  const now=Date.now(),id=crypto.randomUUID();
  await env.DB.batch([statement(env.DB,'INSERT INTO admin_users (id,username,display_name,email,role,password_hash,active,must_change,created_at,updated_at) VALUES (?,?,?,?,?,NULL,1,1,?,?)',[id,'vishal.shah','Vishal Shah',env.INITIAL_ADMIN_EMAIL||'','super_admin',now,now]),statement(env.DB,'INSERT INTO admin_audit(id,actor_id,actor_name,action,target,created_at) VALUES(?,?,?,?,?,?)',[crypto.randomUUID(),id,'system','initial_account_created','vishal.shah',now])]);return json({created:true,username:'vishal.shah',setup_required:true},201);
 }
 if(path==='/catalog/import-initial'&&request.method==='POST'){if(!env.CATALOG_IMPORT_TOKEN||!equal(request.headers.get('X-Catalog-Import-Token'),env.CATALOG_IMPORT_TOKEN))fail(403,'Access denied.');return json(await initialCatalog(env));}
 const platformId=identity(request);
 if(path==='/session'&&request.method==='GET'){
  const s=await current(request,env);if(s)return json({authenticated:true,user:cleanUser(s.user),permissions:PERMISSIONS[s.user.role],csrf:s.csrf});
  const first=owner(request,env)?await env.DB.prepare("SELECT * FROM admin_users WHERE role='super_admin' AND password_hash IS NULL LIMIT 1").first():null;
  return json({authenticated:false,setup_allowed:!!first,username:first?.username});
 }
 if(request.method!=='GET')originCheck(request);
 if(path==='/setup'&&request.method==='POST'){
  if(!owner(request,env))fail(403,'Only the site owner can finish the first account setup.');const data=await body(request);passwordRule(data.password);
  const u=await env.DB.prepare("SELECT * FROM admin_users WHERE role='super_admin' AND password_hash IS NULL LIMIT 1").first();if(!u)fail(409,'The first account is already configured. Please log in.');
  const result=await env.DB.prepare('UPDATE admin_users SET password_hash=?,must_change=0,updated_at=? WHERE id=? AND password_hash IS NULL').bind(await passwordHash(data.password),Date.now(),u.id).run();if(!result.meta.changes)fail(409,'Setup has already been completed.');
  await audit(env.DB,u,'initial_password_set',u.username);const s=await newSession(env.DB,u,platformId);return json({ok:true},200,{'Set-Cookie':s.cookie});
 }
 if(path==='/login'&&request.method==='POST'){
  const data=await body(request);const username=String(data.username||'').trim().toLowerCase().slice(0,64),password=typeof data.password==='string'?data.password:'';if(password.length>128)fail(400,'Invalid login details.');
  const key=await rateKey(request,username);await checkRate(env.DB,key);
  const u=await env.DB.prepare('SELECT * FROM admin_users WHERE username=?').bind(username).first();const valid=await verifyPassword(password,u?.password_hash);
  if(!u||!valid||!u.active){await failedAttempt(env.DB,key);fail(401,'Login ID or password is incorrect, or this account is inactive.');}
  await env.DB.batch([statement(env.DB,'DELETE FROM admin_auth_limits WHERE key=?',[key]),statement(env.DB,'UPDATE admin_users SET last_login=? WHERE id=?',[Date.now(),u.id])]);await audit(env.DB,u,'login',u.username);const s=await newSession(env.DB,u,platformId);return json({ok:true},200,{'Set-Cookie':s.cookie});
 }
 const session=await requireSession(request,env);const actor=session.user;
 if(request.method!=='GET')csrf(request,session);
 if(path==='/logout'&&request.method==='POST'){await env.DB.prepare('DELETE FROM admin_sessions WHERE token_hash=?').bind(session.hash).run();return json({ok:true},200,{'Set-Cookie':`${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`});}
 if(path==='/password'&&request.method==='POST'){
  const data=await body(request);passwordRule(data.password);if(!await verifyPassword(String(data.current_password||''),actor.password_hash))fail(400,'Current password is incorrect.');if(data.password===data.current_password)fail(400,'Choose a different password.');
  const hash=await passwordHash(data.password);await env.DB.batch([statement(env.DB,'UPDATE admin_users SET password_hash=?,must_change=0,updated_at=? WHERE id=?',[hash,Date.now(),actor.id]),statement(env.DB,'DELETE FROM admin_sessions WHERE user_id=?',[actor.id])]);await audit(env.DB,actor,'password_changed',actor.username);const s=await newSession(env.DB,actor,platformId);return json({ok:true},200,{'Set-Cookie':s.cookie});
 }
 if(actor.must_change)fail(403,'Change your temporary password before continuing.');
 if(path==='/annual-reports'||path.startsWith('/annual-reports/')||path==='/annual-report-requests'||path.startsWith('/annual-report-requests/'))return annualAdmin(request,env,path,actor);
 if(path==='/prices'||path.startsWith('/prices/')||path==='/price-downloads')return priceAdmin(request,env,path,actor);
 if(path==='/enquiries'||path.startsWith('/enquiries/'))return adminEnquiries(request,env,path,actor);
 if(path.startsWith('/catalog/'))return catalogAdmin(request,env,path,actor);
 if(path==='/profile'&&request.method==='POST'){const data=await body(request),p=profile(data);await env.DB.prepare('UPDATE admin_users SET display_name=?,email=?,updated_at=? WHERE id=?').bind(p.name,p.email,Date.now(),actor.id).run();await audit(env.DB,actor,'profile_updated',actor.username);return json({ok:true});}
 if(path==='/stats'&&request.method==='GET'){const counts=await env.DB.prepare('SELECT COUNT(*) AS total, SUM(active) AS active FROM admin_users').first();return json({total:counts.total,active:counts.active||0});}
 if(path==='/audit'&&request.method==='GET'){if(!PERMISSIONS[actor.role].includes('audit.view'))fail(403,'Access denied.');return json({events:(await env.DB.prepare('SELECT actor_name,action,target,created_at FROM admin_audit ORDER BY created_at DESC LIMIT 100').all()).results});}
 if(path==='/users'&&request.method==='GET'){if(!PERMISSIONS[actor.role].includes('users.view'))fail(403,'Access denied.');return json({users:(await env.DB.prepare('SELECT * FROM admin_users ORDER BY created_at').all()).results.map(cleanUser)});}
 if(path==='/users'&&request.method==='POST'){
  if(!PERMISSIONS[actor.role].includes('users.manage'))fail(403,'Access denied.');const data=await body(request),p=profile(data);const username=String(data.username||'').trim().toLowerCase();if(!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(username))fail(400,'Use a login ID of 3–64 letters, numbers, dots, underscores or hyphens.');if(!['admin','viewer'].includes(data.role))fail(400,'Choose Administrator or Staff.');passwordRule(data.password);
  if(await env.DB.prepare('SELECT id FROM admin_users WHERE username=?').bind(username).first())fail(409,'This login ID is already in use.');
  const id=crypto.randomUUID(),now=Date.now();try{await env.DB.prepare('INSERT INTO admin_users (id,username,display_name,email,role,password_hash,active,must_change,created_at,updated_at) VALUES (?,?,?,?,?,?,1,1,?,?)').bind(id,username,p.name,p.email,data.role,await passwordHash(data.password),now,now).run()}catch(e){if(String(e).includes('UNIQUE'))fail(409,'This login ID is already in use.');throw e;}
  await audit(env.DB,actor,'user_created',username);return json({ok:true},201);
 }
 const match=path.match(/^\/users\/([^/]+)(?:\/(reset-password))?$/);
 if(match&&request.method==='POST'){
  if(!PERMISSIONS[actor.role].includes('users.manage'))fail(403,'Access denied.');const target=await env.DB.prepare('SELECT * FROM admin_users WHERE id=?').bind(match[1]).first();if(!target)fail(404,'Account not found.');if(target.role==='super_admin')fail(403,'The Super Admin is managed through its own profile and password settings.');if(target.id===actor.id)fail(400,'Manage your own account under My account.');
  const data=await body(request);
  if(match[2]){passwordRule(data.password);await env.DB.batch([statement(env.DB,'UPDATE admin_users SET password_hash=?,must_change=1,updated_at=? WHERE id=?',[await passwordHash(data.password),Date.now(),target.id]),statement(env.DB,'DELETE FROM admin_sessions WHERE user_id=?',[target.id])]);await audit(env.DB,actor,'password_reset',target.username);return json({ok:true});}
  const p=profile(data);if(!['admin','viewer'].includes(data.role)||typeof data.active!=='boolean')fail(400,'Choose a valid role and account status.');
  await env.DB.batch([statement(env.DB,'UPDATE admin_users SET display_name=?,email=?,role=?,active=?,updated_at=? WHERE id=?',[p.name,p.email,data.role,data.active?1:0,Date.now(),target.id]),statement(env.DB,'DELETE FROM admin_sessions WHERE user_id=?',[target.id])]);await audit(env.DB,actor,'user_updated',target.username);return json({ok:true});
 }
 fail(404,'This action was not found.');
}
/* ENQUIRIES_CODE */
/* CATALOG_CODE */
/* PRICES_CODE */
/* ANNUAL_CODE */
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.png':'image/png','.jpg':'image/jpeg','.svg':'image/svg+xml'};
export default{async fetch(request,env){const url=new URL(request.url);try{
 if(url.pathname==='/api/annual-reports'||url.pathname==='/api/annual-report-requests')return await annualPublic(request,env);
 if(url.pathname==='/api/enquiries')return await submitEnquiry(request,env);
 if(url.pathname.startsWith('/api/admin/'))return await api(request,env,url.pathname.slice('/api/admin'.length));
 if(url.pathname==='/price-updates.html'||url.pathname.startsWith('/price-updates/')||url.pathname==='/api/prices'||url.pathname.startsWith('/api/prices/')||url.pathname.startsWith('/price-downloads/'))return await publicPrices(request,env);
 if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
 if(!url.pathname.startsWith('/admin')){const response=await cataloguePublic(request,env,url.pathname);if(response)return response;}
 let path=url.pathname;const admin=path==='/admin'||path.startsWith('/admin/');if(admin&&(!path.split('/').pop().includes('.')||path==='/admin/'))path='/admin/index.html';if(path==='/')path='/index.html';
 const encoded=ASSETS[path];if(!encoded)return new Response('Page not found',{status:404});const bytes=Uint8Array.from(atob(encoded),x=>x.charCodeAt(0));
 const headers={'Content-Type':mime[path.slice(path.lastIndexOf('.'))]||'application/octet-stream','X-Content-Type-Options':'nosniff','Cache-Control':admin?'no-store':'public, max-age=300','Referrer-Policy':'strict-origin-when-cross-origin'};
 if(admin)headers['Content-Security-Policy']="default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'self' https://chatgpt.com; base-uri 'self'; form-action 'self'";
 return new Response(request.method==='HEAD'?null:bytes,{headers});
 }catch(e){if(e instanceof AppError)return json({error:e.message},e.status);console.error('Admin request failed',e.name);return json({error:'The request could not be completed. Please try again.'},500);}}};
export {passwordHash};
