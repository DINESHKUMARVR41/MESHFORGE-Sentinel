import http from 'node:http';
import https from 'node:https';
import {lookup} from 'node:dns/promises';
import {isIP} from 'node:net';
import {randomUUID,createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename,readdir} from 'node:fs/promises';
import path from 'node:path';
import {Annotation,StateGraph,START,END,MemorySaver,interrupt} from '@langchain/langgraph';
import {createIncidentReport} from './incident-report.mjs';

const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const now=()=>new Date().toISOString();
const limit=256*1024;
const str=(x,n=100)=>String(x??'').replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,n);
const safeLabel=x=>str(x,70).replace(/[^a-zA-Z0-9_.: -]/g,'_');
const badWords=/^(?:down|unhealthy|error|failed|fail|critical|degraded|unavailable|not_ready|not ready|false)$/i;
const goodWords=/^(?:up|healthy|ok|ready|pass|success|true)$/i;
const idValid=x=>/^[a-f0-9-]{36}$/.test(x||'');
function addressClass(ip){
 if(isIP(ip)===6){const s=ip.toLowerCase();if(s==='::1')return 'local';if(s==='::'||s==='fd00:ec2::254'||/^fe[89ab]/.test(s)||s.startsWith('ff')||s.startsWith('::ffff:')||s.startsWith('64:ff9b:'))return 'blocked';if(/^f[cd]/.test(s))return 'local';return 'public';}
 const [a,b,c,d]=ip.split('.').map(Number);if(a===0||a>=224||a===169&&b===254||a===100&&b>=64&&b<=127||a===192&&b===0||ip==='168.63.129.16')return 'blocked';
 if(a===127||a===10||a===172&&b>=16&&b<=31||a===192&&b===168)return 'local';
 return 'public';
}
export function validateUrl(value,{optional=false,blockedPorts=[]}={}){
 if(!value&&optional)return '';
 let url;try{url=new URL(String(value));}catch{throw Error('Enter a valid HTTP or HTTPS URL.');}
 if(!['http:','https:'].includes(url.protocol)||url.username||url.password||url.hash||url.search)throw Error('Use an HTTP(S) endpoint without credentials, query strings or fragments.');
 let host=url.hostname.replace(/^\[|\]$/g,'').toLowerCase();
 if(host==='metadata.google.internal'||host.endsWith('.internal')||host==='metadata'||host.endsWith('.local')||host==='instance-data')throw Error('Metadata and internal service aliases are blocked. Use an explicit authorized IP.');
 if(isIP(host)&&addressClass(host)==='blocked')throw Error('Link-local, metadata and special addresses are blocked.');
 if(blockedPorts.includes(Number(url.port|| (url.protocol==='https:'?443:80))))throw Error('Sentinel and fault-control ports cannot be connected.');
 if(url.pathname.length>350||url.href.length>650)throw Error('Endpoint URL is too long.');
 // Conservative path checks: prevent known action routes and admin endpoints.
 if(/(?:^|\/)(?:delete|remove|destroy|reset|shutdown|restart|execute|apply|remediate|scenario|mutate|admin)(?:\/|$)/i.test(decodeURIComponent(url.pathname)))throw Error('Select a read-only health, metrics, log or trace endpoint, not a control route.');
 return url.href;
}
async function pinnedAddress(u){
 const host=u.hostname.replace(/^\[|\]$/g,'').toLowerCase();
 const rows=isIP(host)?[{address:host,family:isIP(host)}]:await lookup(host,{all:true,verbatim:true});
 if(!rows.length)throw Error('DNS_LOOKUP_FAILED');
 for(const row of rows){const c=addressClass(row.address);if(c==='blocked'||c==='local'&&!isIP(host)&&host!=='localhost')throw Error('ADDRESS_BLOCKED');}
 return rows[0];
}
export async function readEndpoint(url,{timeout=4500,blockedPorts=[]}={}){
 const start=Date.now();let safe;
 try{safe=new URL(validateUrl(url,{blockedPorts}));}catch{return {reachable:false,error:'ENDPOINT_BLOCKED',latencyMs:Date.now()-start};}
 try{
  const row=await Promise.race([pinnedAddress(safe),new Promise((_,reject)=>{const t=setTimeout(()=>reject(Error('DNS_TIMEOUT')),timeout);t.unref?.();})]);
  const remaining=Math.max(1,timeout-(Date.now()-start));
  return await new Promise(resolve=>{
   let done=false,bytes=0,chunks=[],truncated=false;
   const finish=value=>{if(done)return;done=true;clearTimeout(deadline);resolve({...value,latencyMs:Date.now()-start});};
   const transport=safe.protocol==='https:'?https:http;
   const req=transport.request(safe,{method:'GET',headers:{Accept:'application/json, text/plain, text/html','User-Agent':'MESHFORGE-Sentinel/1.2'},agent:false,autoSelectFamily:false,lookup:(_host,opts,cb)=>{if(opts?.all)cb(null,[row]);else cb(null,row.address,row.family);}},res=>{
    // Never follow redirects; response body retained in memory only and then normalized.
    const status=res.statusCode;const type=String(res.headers['content-type']||'').split(';')[0].toLowerCase();
    res.on('data',chunk=>{bytes+=chunk.length;if(bytes<=limit)chunks.push(chunk);else{truncated=true;res.destroy();finish({reachable:true,httpStatus:status,contentType:type,body:'',truncated:true});}});
    res.on('end',()=>finish({reachable:true,httpStatus:status,contentType:type,body:truncated?'':Buffer.concat(chunks).toString('utf8'),truncated}));
    res.on('error',()=>finish({reachable:true,httpStatus:status,contentType:type,body:'',truncated:true}));
   });
   const deadline=setTimeout(()=>{req.destroy();finish({reachable:false,error:'TIMEOUT'});},remaining);
   req.on('error',e=>finish({reachable:false,error:safeLabel(e.code||'CONNECTION_ERROR')}));req.end();
  });
 }catch(e){return {reachable:false,error:safeLabel(e.code||e.message||'CONNECTION_ERROR'),latencyMs:Date.now()-start};}
}
const normalizedStatus=x=>{if(typeof x==='object'&&x!==null)x=x.status??x.healthy??x.ok??x.ready;if(typeof x==='boolean')return x?'healthy':'unhealthy';if(typeof x==='string')return badWords.test(x)?'unhealthy':goodWords.test(x)?'healthy':'unknown';return 'unknown';};
function parseJSON(raw){try{return JSON.parse(raw);}catch{return null;}}
function healthResult(raw,latencyThreshold){
 const base={observedAt:now(),reachable:raw.reachable,httpStatus:raw.httpStatus??null,latencyMs:raw.latencyMs,transportError:raw.error??null,healthStatus:'unknown',checks:[],signals:[],truncated:!!raw.truncated};
 if(!raw.reachable)base.signals.push('unreachable');
 else if(raw.httpStatus>=500)base.signals.push('http_server_error');
 else if(raw.httpStatus===429)base.signals.push('rate_limited');
 else if(raw.httpStatus===401||raw.httpStatus===403)base.signals.push('monitor_access_denied');
 else if(raw.httpStatus<200||raw.httpStatus>=300)base.signals.push('unexpected_http_status');
 if(raw.reachable&&raw.latencyMs>latencyThreshold)base.signals.push('high_latency');
 if(raw.contentType==='application/json'||raw.contentType?.endsWith('+json')){
  const p=parseJSON(raw.body);
  if(p&&typeof p==='object'&&!Array.isArray(p)){
   base.healthStatus=normalizedStatus(p.status??p.healthy??p.ok??p.ready);
   const checks=p.checks??p.dependencies??p.components;
   if(checks&&typeof checks==='object'&&!Array.isArray(checks))base.checks=Object.entries(checks).slice(0,20).map(([name,v])=>({name:safeLabel(name),status:normalizedStatus(v)}));
   if(base.healthStatus==='unhealthy'||base.checks.some(c=>c.status==='unhealthy'))base.signals.push('reported_unhealthy');
  }
 }
 return base;
}
function normalizeMetrics(raw){
 if(!raw.reachable||raw.httpStatus!==200)return {available:false,httpStatus:raw.httpStatus??null,error:raw.error??null};
 const out=[];for(const line of raw.body.split('\n')){if(out.length>=30)break;const m=line.match(/^([a-zA-Z_:][a-zA-Z0-9_:]*)(?:\{[^}]*\})?\s+(-?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)(?:\s|$)/);if(m&&/^(?:up$|process_|http_|nodejs_|app_|application_|request_|requests_|error_|errors_|db_|database_|queue_|inventory_)/.test(m[1])){const value=Number(m[2]);if(Number.isFinite(value))out.push({metric:m[1],value});}}
 return {available:true,kind:'prometheus_exposition',samples:out,truncated:!!raw.truncated,notes:'Labels omitted; values are context, not causal proof.'};
}
function normalizeEvents(raw,kind){
 if(!raw.reachable||raw.httpStatus!==200)return {available:false,httpStatus:raw.httpStatus??null,error:raw.error??null};
 const parsed=parseJSON(raw.body);const arr=Array.isArray(parsed)?parsed:Array.isArray(parsed?.[kind])?parsed[kind]:Array.isArray(parsed?.events)?parsed.events:null;
 if(!arr)return {available:false,error:'Expected JSON array or events object'};
 return {available:true,kind,events:arr.slice(-40).filter(x=>x&&typeof x==='object').map(x=>{
  const ts=Date.parse(x.timestamp??x.time??x.observedAt);return {timestamp:Number.isFinite(ts)?new Date(ts).toISOString():null,service:safeLabel(x.service??x.component??x.name),code:safeLabel(x.code??x.errorCode),level:safeLabel(x.level??x.severity),status:safeLabel(x.status)};
 }),notes:'Only bounded structured metadata is retained; raw messages and trace payloads are omitted.'};
}
const State=Annotation.Root({data:Annotation()});
const repeated=(prior,current)=>Boolean(prior&&current&&Date.parse(current.observedAt)-Date.parse(prior.observedAt)>=0&&Date.parse(current.observedAt)-Date.parse(prior.observedAt)<=45000&&prior.signals.some(s=>current.signals.includes(s)));
const causeFor=(d)=>{
 const h=d.probe,prior=d.prior;const persistent=repeated(prior,h);
 if(!h.signals.length)return {status:'normal',rootCause:null,explanation:'Read-only probe did not observe an anomaly.',score:0,component:null};
 if(!persistent)return {status:'insufficient_evidence',rootCause:null,explanation:'Only a single or inconsistent abnormal observation; wait for repeat evidence.',score:0,component:null};
 const bad=h.checks.filter(c=>c.status==='unhealthy'&&prior.checks?.some(x=>x.name===c.name&&x.status==='unhealthy'));
 const context=d.evidence.find(e=>e.tool==='logs'),trace=d.evidence.find(e=>e.tool==='traces');
 const fresh=x=>x.timestamp&&Math.abs(Date.parse(x.timestamp)-Date.parse(h.observedAt))<=120000;
 const supporting=bad.filter(c=>[...(context?.data.events||[]),...(trace?.data.events||[])].some(x=>x.service.toLowerCase()===c.name.toLowerCase()&&fresh(x)&&(/error|fatal|critical/i.test(x.level)||/error|fail|down/i.test(x.status))&&x.code));
 if(supporting.length===1)return {status:'diagnosed',rootCause:'Reported dependency failure: '+supporting[0].name,component:supporting[0].name,explanation:'Two consecutive health observations report this dependency unhealthy, with recent structured error metadata for the same component. The underlying internal mechanism is not proven.',score:80,refs:d.evidence.filter(e=>e.tool==='health_probe'||e.tool==='prior_probe'||e.tool==='logs'||e.tool==='traces').map(e=>e.id),recommendation:'Have an authorized engineer investigate the reported '+supporting[0].name+' dependency, confirm its error code and restore its approved configuration or availability.'};
 if(h.httpStatus===429&&prior.httpStatus===429)return {status:'diagnosed',rootCause:'Repeated HTTP rate limiting at monitored endpoint',component:'monitored endpoint',explanation:'The endpoint returned HTTP 429 twice. The exact limiter or quota source remains unverified.',score:75,refs:d.evidence.filter(e=>e.tool==='health_probe'||e.tool==='prior_probe').map(e=>e.id),recommendation:'Inspect documented quotas and upstream/client retry configuration; consider approved backoff or capacity changes.'};
 return {status:'insufficient_evidence',rootCause:null,component:null,score:0,explanation: 'Persistent '+h.signals.join(', ').replaceAll('_',' ')+' observed, but available data does not prove an underlying cause. Configure existing structured logs/traces or consult the service owner. HTTP status alone is not root cause evidence.'};
};
function approval(d){const c=d.diagnosis;return {incidentId:d.id,status:'AWAITING_HUMAN_APPROVAL',recommendation:c.recommendation,impact:'Potential impact on '+c.component+' and its consumers; verify blast radius with the service owner.',risks:['Incorrect diagnosis can disrupt healthy dependencies','Retries may duplicate non-idempotent operations','Changes may require coordinated rollout'],validation:['Reproduce in staging','Confirm the reported dependency or limit with authoritative telemetry','Validate error rate, latency and representative requests'],rollback:['Record the previous approved configuration','Prepare a reversible change','Stop and revert if health or data integrity worsens'],evidenceIds:c.refs,confidence:{score:c.score,level:'moderate',method:'Heuristic evidence support; not probability'},execution:'PROHIBITED: no remediation execution or graph resume endpoint.'};}
export async function investigateExternal({profile,probe,prior,read=readEndpoint,blockedPorts=[]}){
 const id=randomUUID(),createdAt=now(),initial={id,createdAt,probe,prior,evidence:[],events:[],nodes:[],diagnosis:null,approvalPackage:null};
 const add=(d,tool,data)=>{const digest=hash(data);d.evidence.push({id:'E-'+tool+'-'+digest.slice(0,10),tool,data,digest,observedAt:now()});};
 const node=(name,agent,fn)=>async({data})=>{const d=structuredClone(data);d.nodes.push(name);await fn(d);d.events.push({sequence:d.events.length+1,timestamp:now(),agent,action:name});return {data:d};};
 const graph=new StateGraph(State)
 .addNode('observe',node('observe','Detection Agent',async d=>{add(d,'health_probe',d.probe);if(d.prior)add(d,'prior_probe',d.prior);}))
 .addNode('collect_context',node('collect_context','Evidence Agent',async d=>{for(const kind of ['metrics','logs','traces']){if(!profile[kind+'Url'])continue;let raw=await read(profile[kind+'Url'],{blockedPorts});if(!raw.reachable){d.events.push({sequence:d.events.length+1,timestamp:now(),agent:'Recovery Specialist',action:'retry_read_only',detail:kind});raw=await read(profile[kind+'Url'],{blockedPorts});}add(d,kind,kind==='metrics'?normalizeMetrics(raw):normalizeEvents(raw,kind));}}))
 .addNode('diagnose',node('diagnose','Root Cause Agent',async d=>{d.diagnosis=causeFor(d);}))
 .addNode('verify',node('verify','Verification Agent',async d=>{if(d.diagnosis.status==='diagnosed'&&!d.diagnosis.refs?.every(ref=>d.evidence.some(e=>e.id===ref))){d.diagnosis={status:'insufficient_evidence',rootCause:null,score:0,component:null,explanation:'Evidence references failed verification.'};}d.events.push({sequence:d.events.length+1,timestamp:now(),agent:'Verification Agent',action:d.diagnosis.status,detail:d.diagnosis.explanation});}))
 .addNode('package',node('package','Remediation Agent',async d=>{if(d.diagnosis.status==='diagnosed')d.approvalPackage=approval(d);}))
 .addNode('approval_gate',({data:d})=>{interrupt({incidentId:d.id,status:'AWAITING_HUMAN_APPROVAL',execution:'PROHIBITED'});return {};})
 .addEdge(START,'observe').addConditionalEdges('observe',({data:d})=>d.probe.signals.length?'collect_context':'diagnose',['collect_context','diagnose']).addEdge('collect_context','diagnose').addEdge('diagnose','verify').addEdge('verify','package').addConditionalEdges('package',({data:d})=>d.approvalPackage?'approval_gate':END,['approval_gate',END]).addEdge('approval_gate',END).compile({checkpointer:new MemorySaver()});
 const config={configurable:{thread_id:id}},output=await graph.invoke({data:initial},config),snap=await graph.getState(config),d=snap.values.data;
 const paused=Boolean(output.__interrupt__?.length)&&snap.next.includes('approval_gate');if(d.approvalPackage&&!paused)throw Error('Approval boundary failed');
 let checkpointCount=0;for await(const _ of graph.getStateHistory(config))checkpointCount++;
 const r={id,createdAt,applicationId:profile.id,applicationName:profile.name,status:d.diagnosis.status,rootCause:d.diagnosis.rootCause,explanation:d.diagnosis.explanation,confidence:{score:d.diagnosis.score,level:d.diagnosis.score?'moderate':'none',method:'Heuristic evidence support; not probability'},detection:{signals:probe.signals,observation:probe},evidence:d.evidence,events:d.events,approvalPackage:d.approvalPackage,readOnly:true,graph:{runtime:'@langchain/langgraph',threadId:id,visitedNodes:d.nodes,checkpointCount,status:paused?'interrupted_at_human_approval':'completed',nextNodes:snap.next,interrupts:output.__interrupt__||[]}};
 r.incidentReport=createIncidentReport(r,{source:'external',applicationName:profile.name});
 r.integrityDigest=hash(r);return r;
}
async function atomic(file,value){const tmp=file+'.'+randomUUID()+'.tmp';await writeFile(tmp,JSON.stringify(value,null,2),{mode:0o600});await rename(tmp,file);}
export async function createAppMonitor({dir,blockedPorts=[],interval=10000,read=readEndpoint,automatic=true}={}){
 await mkdir(dir,{recursive:true});const profilesFile=path.join(dir,'profiles.json');const reportsDir=path.join(dir,'reports');await mkdir(reportsDir,{recursive:true});
 const apps=new Map(),reports=new Map();try{for(const p of JSON.parse(await readFile(profilesFile,'utf8'))){try{if(idValid(p.id))apps.set(p.id,{profile:validateProfile(p),samples:[],busy:false,incidentOpen:false,latest:null});}catch{}}}catch{}
 for(const file of await readdir(reportsDir)){if(!/^[a-f0-9-]{36}\.json$/.test(file))continue;try{const r=JSON.parse(await readFile(path.join(reportsDir,file),'utf8'));reports.set(r.id,r);const a=apps.get(r.applicationId);if(a&&(!a.latest||r.createdAt>a.latest.createdAt))a.latest=r;}catch{}}
 function validateProfile(input){const name=str(input.name,60).trim();if(!name)throw Error('Application name is required.');const out={id:input.id||randomUUID(),name,healthUrl:validateUrl(input.healthUrl,{blockedPorts}),latencyMs:Math.min(30000,Math.max(100,Number(input.latencyMs)||1500)),enabled:input.enabled!==false};for(const k of ['metrics','logs','traces'])out[k+'Url']=validateUrl(input[k+'Url'],{optional:true,blockedPorts});return out;}
 let persistTail=Promise.resolve();function persist(){const value=[...apps.values()].map(a=>a.profile);persistTail=persistTail.catch(()=>{}).then(()=>atomic(profilesFile,value));return persistTail;}
 function summary(a){return {...a.profile,busy:a.busy,samples:a.samples.slice(-30),latest:a.latest?{id:a.latest.id,status:a.latest.status,rootCause:a.latest.rootCause,createdAt:a.latest.createdAt,confidence:a.latest.confidence}:null};}
 async function observe(profile){return healthResult(await read(profile.healthUrl,{blockedPorts}),profile.latencyMs);}
 async function test(input){const p=validateProfile(input),health=await observe(p),sources={};for(const k of ['metrics','logs','traces'])if(p[k+'Url']){const raw=await read(p[k+'Url'],{blockedPorts});const v=k==='metrics'?normalizeMetrics(raw):normalizeEvents(raw,k);sources[k]={available:v.available,count:v.samples?.length??v.events?.length??0,httpStatus:raw.httpStatus??null,error:v.error??null};}return {health,sources,connectionVerified:health.reachable};}
 async function addProfile(input){if(apps.size>=12)throw Error('Maximum 12 monitored applications.');const p=validateProfile({...input,id:randomUUID(),enabled:true});if([...apps.values()].some(a=>a.profile.healthUrl===p.healthUrl))throw Error('This health URL is already connected.');const a={profile:p,samples:[],busy:false,incidentOpen:false,latest:null};apps.set(p.id,a);await persist();return summary(a);}
 async function run(a,manual=false){if(a.busy||!manual&&!a.profile.enabled)return null;a.busy=true;try{const prior=a.samples.at(-1),probe=await observe(a.profile);a.samples.push(probe);if(a.samples.length>30)a.samples.shift();if(!probe.signals.length)a.incidentOpen=false;const persistent=repeated(prior,probe);if(!manual&&(!persistent||a.incidentOpen))return null;const r=await investigateExternal({profile:a.profile,probe,prior,read,blockedPorts});await atomic(path.join(reportsDir,r.id+'.json'),r);reports.set(r.id,r);a.latest=r;if(probe.signals.length&&persistent)a.incidentOpen=true;return r;}finally{a.busy=false;}}
 const timer=automatic?setInterval(()=>{for(const a of apps.values())if(a.profile.enabled)run(a).catch(()=>{});},interval):null;
 return {list:()=>[...apps.values()].map(summary),test,add:async input=>{const a=await addProfile(input);if(automatic)run(apps.get(a.id)).catch(()=>{});return a;},setEnabled:async(id,enabled)=>{const a=apps.get(id);if(!a)throw Error('Application not found');a.profile.enabled=!!enabled;if(!enabled){a.incidentOpen=false;a.samples=[];}await persist();return summary(a);},run:async id=>{const a=apps.get(id);if(!a)throw Error('Application not found');if(a.busy)throw Error('Application investigation already running');return run(a,true);},report:id=>reports.get(id)||null,history:id=>[...reports.values()].filter(r=>r.applicationId===id).sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).map(({id,createdAt,status,rootCause,confidence})=>({id,createdAt,status,rootCause,confidence})),close:async()=>{clearInterval(timer);while([...apps.values()].some(a=>a.busy))await new Promise(r=>setTimeout(r,30));await persistTail;}};
}
