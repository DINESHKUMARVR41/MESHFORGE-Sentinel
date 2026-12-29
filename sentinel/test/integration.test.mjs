import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {startPlatform} from '../platform.mjs';
import {startSentinel} from '../server.mjs';
import {gateway,investigate,digest,detect} from '../investigator.mjs';
test('live local platform and read-only investigator',async t=>{
 const lab=await startPlatform({telemetryPort:0,operatorPort:0,interval:0});
 const base='http://127.0.0.1:'+lab.telemetry.address().port;
 const get=gateway(base);const p=lab.platform;
 const dir=await mkdtemp(path.join(tmpdir(),'meshforge-'));
 const api=await startSentinel({port:0,base,dataDir:dir,automatic:false,enableAI:false});
 const url='http://127.0.0.1:'+api.server.address().port;
 try{
  const cases=[['healthy',null,'normal'],['schema','Incompatible shipment field contract','diagnosed'],['storage','Storage connection unavailable','diagnosed'],['credential','Ingestion credential rejected','diagnosed'],['backlog','Transformation capacity saturation','diagnosed'],['silent','Valid shipments discarded by filter','diagnosed'],['unknown',null,'insufficient_evidence'],['transient',null,'normal']];
  for(const [mode,cause,state] of cases)await t.test(mode,async()=>{
   p.setMode(mode);for(let i=0;i<5;i++)p.tick();
   const before=JSON.stringify(p.config);
   const result=await api.run(mode==='schema');
   assert.equal(result.status,state);assert.equal(result.rootCause,cause);
   assert.equal(result.incidentReport.status,state);assert.ok(result.incidentReport.executiveSummary);assert.ok(result.incidentReport.severity.label);assert.ok(result.incidentReport.businessImpact);assert.equal(result.incidentReport.readOnly,true);
   assert.equal(JSON.stringify(p.config),before);
   assert.ok(result.events.length);assert.ok(result.evidence.length);
   for(const e of result.evidence)assert.equal(e.digest,digest(e.data));
   const {integrityDigest,...rest}=result;assert.equal(integrityDigest,digest(rest));
   if(cause){assert.ok(result.approvalPackage);assert.equal(result.approvalPackage.status,'AWAITING_HUMAN_APPROVAL');assert.ok(result.confidence.score>=70);assert.ok(result.hypotheses[0].refs.length);}
   else assert.equal(result.approvalPackage,null);
   if(mode==='schema'){assert.ok(result.events.some(e=>e.action==='evidence_recovered'));assert.ok(result.graph.visitedNodes.includes('recover'));}
   assert.equal(result.graph.runtime,'@langchain/langgraph');
   assert.equal(result.graph.threadId,result.id);
   assert.ok(result.graph.checkpointCount>0);
   if(cause){assert.equal(result.graph.status,'interrupted_at_human_approval');assert.deepEqual(result.graph.nextNodes,['approval_gate']);assert.equal(result.graph.interrupts[0].value.incidentId,result.id);assert.ok(result.graph.visitedNodes.includes('counter_evidence'));}
   else {assert.equal(result.graph.status,'completed');assert.deepEqual(result.graph.nextNodes,[]);assert.deepEqual(result.graph.interrupts,[]);}
   if(state==='normal')assert.ok(!result.graph.visitedNodes.includes('plan'));
   const stored=JSON.parse(await readFile(path.join(dir,result.id+'.json'),'utf8'));assert.equal(stored.integrityDigest,integrityDigest);
   const response=await fetch(url+'/api/reports/'+result.id+'/trace');assert.equal(response.status,200);assert.deepEqual((await response.json()).graph,result.graph);
   if(['healthy','schema','unknown'].includes(mode)){
    for(const format of ['markdown','html','pdf','json']){
     const download=await fetch(url+'/api/reports/'+result.id+'/export/'+format);assert.equal(download.status,200);assert.match(download.headers.get('content-disposition'),new RegExp('\\.'+(format==='markdown'?'md':format)+'"'));
     if(format==='markdown')assert.match(await download.text(),/Executive summary/);
     if(format==='html')assert.match(await download.text(),/<!doctype html>/i);
     if(format==='pdf')assert.ok(Buffer.from(await download.arrayBuffer()).toString('latin1').startsWith('%PDF-'));
     if(format==='json')assert.equal((await download.json()).status,state);
    }
    const answerResponse=await fetch(url+'/api/reports/'+result.id+'/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question:'What evidence supports this conclusion?'})});
    assert.equal(answerResponse.status,200);const answer=await answerResponse.json();assert.equal(answer.mode,'deterministic');assert.ok(answer.answer);assert.ok(answer.evidenceIds.every(id=>result.evidence.some(item=>item.id===id)));
   }
  });
  await t.test('diagnosis abstains on unavailable evidence',async()=>{p.setMode('schema');for(let i=0;i<5;i++)p.tick();const r=await investigate({get:async tool=>{if(tool==='logs'||tool==='traces')throw Error('Unavailable');return get(tool)},enableAI:false});assert.equal(r.status,'insufficient_evidence');assert.equal(r.approvalPackage,null);assert.ok(r.graph.visitedNodes.includes('recover'));assert.equal(r.graph.status,'completed');});
  await t.test('read-only gateway and telemetry reject writes',async()=>{await assert.rejects(get('config','POST'),/Blocked/);await assert.rejects(get('scenario'),/Blocked/);assert.equal((await fetch(base+'/telemetry/config',{method:'POST'})).status,405);assert.equal((await fetch(url+'/api/remediate',{method:'POST'})).status,404);assert.equal((await fetch(url+'/api/resume',{method:'POST'})).status,404);});
  await t.test('revision changes require abstention',async()=>{p.setMode('schema');for(let i=0;i<5;i++)p.tick();let n=0;const r=await investigate({get:async tool=>{if(tool==='config'&&++n===2)p.setMode('healthy');return get(tool)},enableAI:false});assert.equal(r.status,'insufficient_evidence');});
  await t.test('redesigned dashboard and separate operator assets',async()=>{
   const consoleResponse=await fetch(url);
   const consoleHTML=await consoleResponse.text();
   assert.match(consoleHTML,/Evidence explorer/);assert.match(consoleHTML,/evidence-dialog/);
   for(const asset of ['/app.js','/style.css'])assert.equal((await fetch(url+asset)).status,200);
   assert.equal((await fetch(url+'/lab.js')).status,404);
   const operator='http://127.0.0.1:'+lab.operator.address().port;
   const labHTML=await (await fetch(operator)).text();
   assert.match(labHTML,/Fault injection lab/);assert.match(labHTML,/mode=schema/);
   assert.equal((await fetch(operator+'/lab.js')).status,200);
   assert.equal((await fetch(operator+'/style.css')).status,200);
   assert.equal((await fetch(operator+'/app.js')).status,404);
   assert.equal((await fetch(operator+'/state')).status,200);
  });
  await t.test('HTTP dashboard and history',async()=>{assert.equal((await fetch(url)).status,200);assert.equal((await fetch(url+'/app.js')).status,200);assert.equal((await (await fetch(url+'/api/history')).json()).length,8);assert.ok((await fetch(base+'/metrics')).ok);});
 }finally{await api.close();await lab.close();await rm(dir,{recursive:true,force:true});}
});
