import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {listen,json,body,html,safePost} from './http.mjs';
const clone=x=>structuredClone(x);
const sourceCode=readFileSync(fileURLToPath(import.meta.url),'utf8').split('\n').filter(line=>/config\.producer\.credential|Object\.hasOwn\(payload|!payload\.destination|config\.transform\.filter|config\.storage\.available|config\.transform\.capacity&&/.test(line)).map(x=>x.trim());
const iso=()=>new Date().toISOString();
const defaults={producer:{field:'shipment_id',credential:'valid',destination:'Chennai'},transform:{requiredField:'shipment_id',capacity:6,filter:'all'},storage:{available:true},version:1};
const faults={
 healthy:{}, schema:{producer:{field:'tracking_id'}}, storage:{storage:{available:false}},
 credential:{producer:{credential:'expired'}}, backlog:{transform:{capacity:1}}, silent:{transform:{filter:'discard'}},
 unknown:{producer:{destination:''}}, transient:{}
};
export class Platform {
 constructor(){this.config=clone(defaults);this.mode='healthy';this.samples=[];this.logs=[];this.changes=[];this.traces=[];this.queue=[];this.records=[];this.clock=0;this.lastWrite=0;this.windowStart=0;for(let i=0;i<6;i++)this.tick();}
 log(service,level,code,message,traceId){this.logs.push({timestamp:iso(),tick:this.clock,service,level,code,message,traceId});if(this.logs.length>1000)this.logs.shift();}
 setMode(mode){
  if(!Object.hasOwn(faults,mode))throw Error('Unknown lab scenario');
  const before=clone(this.config);this.config=clone(defaults); for(const [k,v] of Object.entries(faults[mode]))Object.assign(this.config[k],v);
  this.config.version=before.version+1;this.mode=mode;this.windowStart=this.clock+1;this.queue=[];this.lastWrite=this.clock;
  for(const component of ['producer','transform','storage'])for(const key of Object.keys(this.config[component]))if(before[component][key]!==this.config[component][key])this.changes.push({timestamp:iso(),tick:this.clock,component,key,before:before[component][key],after:this.config[component][key],revision:`lab-v${this.config.version}`});
  return {mode,version:this.config.version};
 }
 tick(){
  this.clock++;const m={tick:this.clock,timestamp:iso(),generated:0,accepted:0,transformed:0,stored:0,errors:0,backlog:0,staleTicks:0,services:{producer:{errors:0},transform:{errors:0},storage:{errors:0}}};
  const trace=(id,service,status,code)=>{this.traces.push({traceId:id,tick:this.clock,timestamp:iso(),service,status,code});if(this.traces.length>1500)this.traces.shift();};
  const fail=(id,service,code,message)=>{m.errors++;m.services[service].errors++;this.log(service,'error',code,message,id);trace(id,service,'error',code)};
  const count=this.mode==='transient'&&this.clock===this.windowStart?1:4;
  for(let i=0;i<count;i++){
   m.generated++;const id=randomUUID(),payload={[this.config.producer.field]:`PKG-${this.clock}-${i}`,destination:this.config.producer.destination};
   if(this.config.producer.credential!=='valid'){fail(id,'producer','AUTH_REJECTED','Ingestion rejected expired credential');continue;}
   m.accepted++;trace(id,'producer','ok','INGESTED');this.queue.push({id,payload});
  }
  for(let i=0;i<this.config.transform.capacity&&this.queue.length;i++){
   const {id,payload}=this.queue.shift();
   if(!Object.hasOwn(payload,this.config.transform.requiredField)){fail(id,'transform','REQUIRED_FIELD_MISSING',`Required field ${this.config.transform.requiredField}; fields present: ${Object.keys(payload).join(', ')}`);continue;}
   if(!payload.destination){fail(id,'transform','INVALID_DESTINATION','Shipment destination is missing');continue;}
   if(this.config.transform.filter==='discard'){this.log('transform','warn','FILTER_DROPPED','Filter discarded a valid shipment',id);trace(id,'transform','dropped','FILTER_DROPPED');continue;}
   m.transformed++;trace(id,'transform','ok','TRANSFORMED');
   if(!this.config.storage.available){fail(id,'storage','STORE_UNAVAILABLE','Storage adapter rejected write because connection is unavailable');continue;}
   this.records.push(payload);if(this.records.length>500)this.records.shift();m.stored++;this.lastWrite=this.clock;trace(id,'storage','ok','STORED');
  }
  m.backlog=this.queue.length;m.staleTicks=this.clock-this.lastWrite;
  if(m.backlog>0)this.log('transform','warn','QUEUE_GROWTH',`Queue length ${m.backlog}; processing capacity ${this.config.transform.capacity}`,null);
  this.samples.push(m);if(this.samples.length>300)this.samples.shift();return m;
 }
 snapshot(){return {windowStart:this.windowStart,latestTick:this.clock,version:this.config.version,samples:clone(this.samples.slice(-40))};}
 window(array){const cutoff=array===this.changes?this.windowStart-1:this.windowStart;return clone(array.filter(x=>x.tick>=cutoff).slice(-250));}
 configView(){return {revision:`lab-v${this.config.version}`,components:{producer:{field:this.config.producer.field,credentialStatus:this.config.producer.credential,destinationConfigured:Boolean(this.config.producer.destination)},transform:clone(this.config.transform),storage:clone(this.config.storage)}};}
}
export async function startPlatform({telemetryPort=Number(process.env.TELEMETRY_PORT||8781),operatorPort=Number(process.env.OPERATOR_PORT||8782),interval=700}={}){
 const p=new Platform();
 const telemetry=await listen((req,res)=>{
  if(req.method!=='GET')return json(res,405,{error:'Read-only telemetry; method denied'});
  const path=new URL(req.url,'http://localhost').pathname;
  const data={
   '/health':()=>({status:'up',kind:'controlled-local-platform'}),
   '/telemetry/metrics':()=>p.snapshot(),
   '/telemetry/logs':()=>p.window(p.logs),
   '/telemetry/config':()=>p.configView(),
   '/telemetry/changes':()=>p.window(p.changes),
   '/telemetry/traces':()=>p.window(p.traces),
   '/telemetry/topology':()=>({services:['producer','transform','storage'],edges:[['producer','transform'],['transform','storage']]}),
   '/telemetry/code':()=>({revision:`lab-v${p.config.version}`,contract:'Producer emits configured payload field; transform requires configured field; storage accepts valid transformed records only.',source:'platform.mjs',sourceExcerpts:sourceCode,checks:['credential validation','required field validation','destination validation','filter application','storage availability']})
  };
  if(path==='/metrics'){const m=p.samples.at(-1);res.writeHead(200,{'Content-Type':'text/plain; version=0.0.4'});return res.end(['generated','accepted','transformed','stored','errors','backlog','staleTicks'].map(k=>`meshforge_pipeline_${k.toLowerCase()} ${m[k]}`).join('\n')+'\n');}
  return data[path]?json(res,200,data[path]()):json(res,404,{error:'Unsupported telemetry route'});
 },telemetryPort);
 const op=await listen(async(req,res)=>{
  const path=new URL(req.url,'http://localhost').pathname;
  if(req.method==='GET'&&path==='/')return html(res,`<!doctype html><html><meta charset="utf-8"><title>MESHFORGE Lab</title><h1>Independent fault injection lab</h1><p>Operator only. The investigator cannot call this service. Data is synthetic, but the pipeline actually processes each event.</p>${Object.keys(faults).map(mode=>`<form method="post" action="/scenario?mode=${mode}"><button>${mode}</button></form>`).join('')}<p>Current: ${p.mode}</p><a href="http://127.0.0.1:${process.env.SENTINEL_PORT||8780}">Open investigation console</a></html>`);
  if(req.method==='POST'&&path==='/scenario'&&safePost(req,op.address().port)){const mode=new URL(req.url,'http://localhost').searchParams.get('mode');p.setMode(mode);res.writeHead(303,{Location:'/'});return res.end();}
  if(req.method==='GET'&&path==='/state')return json(res,200,{mode:p.mode,latest:p.samples.at(-1)});
  return json(res,404,{error:'Unknown operator route'});
 },operatorPort);
 const timer=interval?setInterval(()=>p.tick(),interval):null;
 return {platform:p,telemetry,operator:op,close:async()=>{clearInterval(timer);await Promise.all([telemetry,op].map(s=>new Promise(r=>s.close(r))))}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){await startPlatform();console.log('Telemetry and independent operator lab started');}
