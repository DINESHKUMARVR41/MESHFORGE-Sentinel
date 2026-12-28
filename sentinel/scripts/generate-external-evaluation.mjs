import {startDemoTarget} from './demo-target.mjs';
import {createAppMonitor} from '../external.mjs';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
const dir=await mkdtemp(path.join(tmpdir(),'sentinel-evaluate-app-'));
const out=fileURLToPath(new URL('../evaluation/external/',import.meta.url));await mkdir(out,{recursive:true});
const demo=await startDemoTarget({port:0,operatorPort:0});
const monitor=await createAppMonitor({dir,automatic:false,blockedPorts:[demo.operator.address().port]});
const base='http://127.0.0.1:'+demo.app.address().port;
try{
 const p=await monitor.add({name:'Independent inventory demo',healthUrl:base+'/health',metricsUrl:base+'/metrics',logsUrl:base+'/logs'});
 const black=await monitor.add({name:'Black-box inventory URL',healthUrl:base+'/inventory'});
 const rows=[];
 async function record(name,id){const r=await monitor.run(id);await writeFile(path.join(out,name+'.json'),JSON.stringify(r,null,2));if(r.approvalPackage)await writeFile(path.join(out,name+'-approval.json'),JSON.stringify(r.approvalPackage,null,2));rows.push({scenario:name,status:r.status,rootCause:r.rootCause,confidence:r.confidence.score,graphStatus:r.graph.status,checkpoints:r.graph.checkpointCount});}
 await record('healthy',p.id);await demo.setFault(true);await record('first_failure',p.id);await record('correlated_failure',p.id);await record('black_box_first',black.id);await record('black_box_repeat',black.id);await demo.setFault(false);await record('recovered',p.id);
 await writeFile(path.join(out,'summary.json'),JSON.stringify({mode:'controlled independent application, actual file-backed inventory failure, offline, no external API',generatedAt:new Date().toISOString(),rows},null,2));console.table(rows);
}finally{await monitor.close();await demo.close();await rm(dir,{recursive:true,force:true});}
