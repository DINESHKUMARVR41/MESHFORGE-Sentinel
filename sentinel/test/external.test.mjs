import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {startDemoTarget} from '../scripts/demo-target.mjs';
import {createAppMonitor,readEndpoint,validateUrl,investigateExternal} from '../external.mjs';
import {startSentinel} from '../server.mjs';
import {startPlatform} from '../platform.mjs';
import {listen,json} from '../http.mjs';
const dir=()=>mkdtemp(path.join(tmpdir(),'sentinel-app-test-'));
const origin=s=>'http://127.0.0.1:'+s.address().port;
test('no-code external inventory connection, correlated fault, approval interrupt, recovery and persistence',async()=>{
 const demo=await startDemoTarget({port:0,operatorPort:0}),d=await dir(),base=origin(demo.app);
 let m=await createAppMonitor({dir:d,automatic:false,blockedPorts:[demo.operator.address().port]});
 try{
  const p={name:'Inventory external app',healthUrl:base+'/health',metricsUrl:base+'/metrics',logsUrl:base+'/logs'};
  const t=await m.test(p);assert.equal(t.connectionVerified,true);assert.equal(t.health.httpStatus,200);assert.equal(t.sources.metrics.available,true);
  const a=await m.add(p);const healthy=await m.run(a.id);assert.equal(healthy.status,'normal');assert.equal(healthy.approvalPackage,null);assert.equal(healthy.incidentReport.status,'normal');assert.match(healthy.incidentReport.executiveSummary,/No abnormal signal/);
  await demo.setFault(true);
  const first=await m.run(a.id);assert.equal(first.status,'insufficient_evidence');assert.equal(first.incidentReport.rootCause,null);assert.match(first.incidentReport.whyItHappened,/No root cause was confirmed/);
  const second=await m.run(a.id);assert.equal(second.status,'diagnosed');assert.match(second.rootCause,/inventory_store/);assert.equal(second.graph.status,'interrupted_at_human_approval');assert.deepEqual(second.graph.nextNodes,['approval_gate']);assert.equal(second.approvalPackage.status,'AWAITING_HUMAN_APPROVAL');assert.ok(second.evidence.some(e=>e.tool==='logs'));assert.ok(second.evidence.some(e=>e.tool==='metrics'));assert.equal(second.incidentReport.rootCause,second.rootCause);assert.ok(second.incidentReport.affectedComponents.includes('inventory_store'));assert.equal((await fetch(base+'/inventory')).status,503);
  await demo.setFault(false);assert.equal((await m.run(a.id)).status,'normal');assert.equal((await fetch(base+'/inventory')).status,200);
  await m.setEnabled(a.id,false);await m.close();m=await createAppMonitor({dir:d,automatic:false});assert.equal(m.list()[0].enabled,false);assert.equal(m.history(a.id).length,4);assert.deepEqual(m.report(second.id),second);
 }finally{await m.close();await demo.close();await rm(d,{recursive:true,force:true});}
});
test('URL-only failures abstain; monitor uses GET and does not follow redirects',async()=>{
 let requests=[],mode='error';const s=await listen((req,res)=>{requests.push(req.method+' '+req.url);if(req.url==='/redirect'){res.writeHead(302,{Location:origin(s)+'/secret'});return res.end();}if(req.url==='/health')return json(res,mode==='error'?500:429,{status:'unhealthy'});return json(res,200,{});},0);const d=await dir(),m=await createAppMonitor({dir:d,automatic:false});
 try{const p=await m.add({name:'Black box',healthUrl:origin(s)+'/health'});await m.run(p.id);const r=await m.run(p.id);assert.equal(r.status,'insufficient_evidence');assert.equal(r.approvalPackage,null);mode='rate';await m.run(p.id);const rate=await m.run(p.id);assert.equal(rate.status,'diagnosed');assert.match(rate.rootCause,/rate limiting/);assert.equal(rate.graph.status,'interrupted_at_human_approval');const redirected=await readEndpoint(origin(s)+'/redirect');assert.equal(redirected.httpStatus,302);assert.ok(!requests.some(x=>x.includes('/secret')));assert.ok(requests.every(x=>x.startsWith('GET ')));}finally{await m.close();await new Promise(r=>s.close(r));await rm(d,{recursive:true,force:true});}
});
test('blocked routes, unsafe URLs and credential-bearing endpoints',async()=>{
 for(const u of ['file:///etc/passwd','http://169.254.169.254/latest/meta-data','http://metadata.google.internal','http://user:pass@localhost:1234/health','http://localhost:1234/health?token=abc','http://localhost:1234/scenario','http://[fe90::1]/'])assert.throws(()=>validateUrl(u));
 assert.throws(()=>validateUrl('http://127.0.0.1:8782/',{blockedPorts:[8782]}));assert.match(validateUrl('http://127.0.0.1:8790/health'),/health$/);
});
test('automatic monitoring detects persistent external failure and deduplicates',async()=>{
 const demo=await startDemoTarget({port:0,operatorPort:0}),d=await dir(),m=await createAppMonitor({dir:d,interval:100,automatic:true});try{const a=await m.add({name:'Auto inventory',healthUrl:origin(demo.app)+'/health',logsUrl:origin(demo.app)+'/logs'});await demo.setFault(true);for(let i=0;i<50&&!m.history(a.id).length;i++)await new Promise(r=>setTimeout(r,80));assert.equal(m.history(a.id).length,1);assert.equal(m.history(a.id)[0].status,'diagnosed');await new Promise(r=>setTimeout(r,350));assert.equal(m.history(a.id).length,1);}finally{await m.close();await demo.close();await rm(d,{recursive:true,force:true});}
});
test('HTTP onboarding API, reports, static workspace, no target mutation or resume endpoints',async()=>{
 const demo=await startDemoTarget({port:0,operatorPort:0}),platform=await startPlatform({telemetryPort:0,operatorPort:0,interval:0}),d=await dir(),api=await startSentinel({port:0,base:origin(platform.telemetry),dataDir:d,automatic:false,enableAI:false});const base=origin(api.server),post=async(u,body)=>fetch(base+u,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body||{})});
 try{const p={name:'Demo via UI',healthUrl:origin(demo.app)+'/health',logsUrl:origin(demo.app)+'/logs'};assert.equal((await (await post('/api/apps/test',p)).json()).connectionVerified,true);const res=await post('/api/apps',p);assert.equal(res.status,201);const a=await res.json();assert.equal((await (await fetch(base+'/api/apps')).json()).length,1);await demo.setFault(true);await post('/api/apps/'+a.id+'/investigate');const r=await (await post('/api/apps/'+a.id+'/investigate')).json();assert.equal(r.status,'diagnosed');assert.equal(r.incidentReport.status,'diagnosed');assert.equal((await fetch(base+'/api/app-reports/'+r.id+'/approval')).status,200);for(const format of ['markdown','html','pdf','json']){const download=await fetch(base+'/api/app-reports/'+r.id+'/export/'+format);assert.equal(download.status,200);if(format==='pdf')assert.ok(Buffer.from(await download.arrayBuffer()).toString('latin1').startsWith('%PDF-'));else assert.ok((await download.text()).length>20);}const response=await post('/api/app-reports/'+r.id+'/assistant',{question:'Which component caused the problem?'});const answer=await response.json();assert.equal(answer.mode,'deterministic');assert.match(answer.answer,/inventory_store/);assert.ok(answer.evidenceIds.every(id=>r.evidence.some(item=>item.id===id)));assert.equal((await post('/api/apps/'+a.id+'/resume')).status,404);assert.equal((await post('/api/remediate')).status,404);assert.equal((await fetch(base+'/apps.js')).status,200);assert.equal((await fetch(base+'/report-ui.js')).status,200);assert.match(await (await fetch(base)).text(),/Connect application/);}finally{await api.close();await platform.close();await demo.close();await rm(d,{recursive:true,force:true});}
});
