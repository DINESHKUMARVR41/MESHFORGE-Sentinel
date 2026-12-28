// Independent sample application; no Sentinel SDK or agent integration.
// The operator controls are separate from the health/metrics/log interfaces.
import {listen,json,html,safePost} from '../http.mjs';
import {fileURLToPath} from 'node:url';
import {readFile,mkdtemp,writeFile,rename,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
export async function startDemoTarget({port=8790,operatorPort=8791}={}){
 const dir=await mkdtemp(path.join(tmpdir(),'meshforge-inventory-')),db=path.join(dir,'inventory.json'),offline=path.join(dir,'inventory.offline');
 await writeFile(db,JSON.stringify([{sku:'A-104',quantity:25},{sku:'B-210',quantity:17}]));
 let reads=0,errors=0,failed=false,logs=[];
 const add=(code,level='error')=>{logs.push({timestamp:new Date().toISOString(),service:'inventory_store',code,level,status:level==='error'?'error':'ok'});logs=logs.slice(-40);};
 async function load(){reads++;try{return JSON.parse(await readFile(db,'utf8'));}catch(e){errors++;add('INVENTORY_STORE_UNAVAILABLE');throw e;}}
 const app=await listen(async(req,res)=>{if(req.method!=='GET')return json(res,405,{error:'Read-only demo application'});const u=new URL(req.url,'http://localhost');if(u.pathname==='/health'){try{await load();return json(res,200,{status:'healthy',checks:{inventory_store:'healthy'}});}catch{return json(res,503,{status:'unhealthy',checks:{inventory_store:'unhealthy'}});}}
 if(u.pathname==='/inventory'){try{return json(res,200,{items:await load()});}catch{return json(res,503,{error:'inventory unavailable'});}}
 if(u.pathname==='/logs')return json(res,200,logs);
 if(u.pathname==='/metrics'){res.writeHead(200,{'Content-Type':'text/plain'});return res.end('inventory_reads_total '+reads+'\ninventory_errors_total '+errors+'\nup '+(failed?0:1)+'\n');}
 if(u.pathname==='/')return html(res,'<!doctype html><html lang="en"><meta charset="utf-8"><title>Inventory service</title><h1>Independent inventory application</h1><p>Read inventory through its existing public GET endpoint.</p><a href="/inventory">Inventory API</a> · <a href="/health">Health</a> · <a href="/metrics">Metrics</a> · <a href="/logs">Logs</a></html>');return json(res,404,{error:'Not found'});},port);
 async function setFault(value){if(value===failed)return;await rename(value?db:offline,value?offline:db);failed=value;add(value?'STORE_FILE_UNAVAILABLE':'STORE_FILE_RESTORED',value?'error':'info');}
 const operator=await listen(async(req,res)=>{const route=new URL(req.url,'http://localhost').pathname;if(req.method==='GET'&&route==='/')return html(res,'<!doctype html><html lang="en"><meta charset="utf-8"><title>Inventory operator</title><h1>Inventory application — independent operator</h1><p>Store state: '+(failed?'Unavailable':'Available')+'</p><form method="post" action="/scenario?mode=fault"><button>Make inventory store unavailable</button></form><form method="post" action="/scenario?mode=healthy"><button>Restore inventory store</button></form><p>Sentinel has no access to these operator actions.</p></html>');if(req.method==='POST'&&route==='/scenario'&&safePost(req,operator.address().port)){const mode=new URL(req.url,'http://localhost').searchParams.get('mode');if(!['fault','healthy'].includes(mode))return json(res,400,{error:'Invalid scenario'});await setFault(mode==='fault');res.writeHead(303,{Location:'/'});return res.end();}return json(res,404,{error:'Not found'});},operatorPort);
 return {app,operator,setFault,close:async()=>{await Promise.all([app,operator].map(s=>new Promise(resolve=>s.close(resolve))));await rm(dir,{recursive:true,force:true});}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){const d=await startDemoTarget();console.log('Independent Inventory API http://127.0.0.1:8790/health');console.log('Separate operator controls http://127.0.0.1:8791');async function close(){await d.close();process.exit(0);}process.on('SIGINT',close);process.on('SIGTERM',close);}
