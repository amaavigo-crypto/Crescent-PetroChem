import {readdir,readFile,mkdir,rm,writeFile,cp} from 'node:fs/promises';
import path from 'node:path';
const assets={};
async function walk(dir,prefix=''){for(const item of await readdir(dir,{withFileTypes:true})){const name=prefix+item.name;if(item.isDirectory())await walk(path.join(dir,item.name),name+'/');else assets['/'+name]=(await readFile(path.join(dir,item.name))).toString('base64')}}
await walk('public');
const catalog=(await readFile('worker/catalog.js','utf8')).replace('/* CATALOG_SEED */','const CATALOG_SEED='+await readFile('data/catalog-initial.json','utf8')+';');
const code=(await readFile('worker/index.js','utf8')).replace('/* ENQUIRIES_CODE */',await readFile('worker/enquiries.js','utf8')).replace('/* CATALOG_CODE */',catalog).replace('/* PRICES_CODE */',await readFile('worker/prices.js','utf8')).replace('/* ANNUAL_CODE */',await readFile('worker/annual-reports.js','utf8')).replace('/* ASSET_MAP */',`const ASSETS=${JSON.stringify(assets)};`);
await rm('dist',{recursive:true,force:true});await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
await writeFile('dist/server/index.js',code);await cp('.openai/hosting.json','dist/.openai/hosting.json');await cp('drizzle','dist/drizzle',{recursive:true});
console.log(`Built Worker with ${Object.keys(assets).length} assets and database migrations.`);
