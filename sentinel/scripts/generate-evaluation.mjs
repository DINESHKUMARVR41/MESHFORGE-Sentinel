import {mkdir,writeFile} from 'node:fs/promises';
import {startPlatform} from '../platform.mjs';
import {gateway,investigate} from '../investigator.mjs';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
for(const name of ['reasoning_traces','approval_packages','sentinel/evaluation/reports'])await mkdir(root+name,{recursive:true});
const lab=await startPlatform({telemetryPort:0,operatorPort:0,interval:0});
const get=gateway('http://127.0.0.1:'+lab.telemetry.address().port);
const rows=[];
try{
for(const mode of ['healthy','schema','storage','credential','backlog','silent','unknown','transient']){
 lab.platform.setMode(mode);for(let i=0;i<5;i++)lab.platform.tick();
 const report=await investigate({get,enableAI:false,drill:mode==='schema'});
 await writeFile(root+'sentinel/evaluation/reports/'+mode+'.json',JSON.stringify(report,null,2));
 await writeFile(root+'reasoning_traces/'+mode+'.json',JSON.stringify({scenario:mode,incidentId:report.id,status:report.status,graph:report.graph,events:report.events,evidence:report.evidence.map(({id,tool,digest,observedAt})=>({id,tool,digest,observedAt})),hypotheses:report.hypotheses,confidence:report.confidence,reportDigest:report.integrityDigest},null,2));
 if(report.approvalPackage)await writeFile(root+'approval_packages/'+mode+'.json',JSON.stringify(report.approvalPackage,null,2));
 rows.push({scenario:mode,outcome:report.status,cause:report.rootCause,heuristicScore:report.confidence.score,approval:!!report.approvalPackage,graphStatus:report.graph.status,checkpoints:report.graph.checkpointCount});
}
await writeFile(root+'sentinel/evaluation/scenarios.json',JSON.stringify({mode:'controlled synthetic lab; real local pipeline execution; LangGraph.js; no LLM or external API',generatedAt:new Date().toISOString(),rows},null,2));console.table(rows);
}finally{await lab.close();}
