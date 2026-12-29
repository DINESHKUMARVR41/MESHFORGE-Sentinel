import {fileURLToPath} from 'node:url';
import {mkdir,readFile,writeFile,readdir} from 'node:fs/promises';
import path from 'node:path';
import {listen,json,html,body,safePost} from './http.mjs';
import {gateway,detect,investigate} from './investigator.mjs';
import {createAppMonitor} from './external.mjs';
import {createIncidentReport} from './incident-report.mjs';
import {answerIncidentQuestion} from './incident-assistant.mjs';
import {htmlReport,markdownReport,pdfReport} from './report-exports.mjs';
const here=path.dirname(fileURLToPath(import.meta.url));
const incidentReport=value=>value.incidentReport||createIncidentReport(value,{source:value.applicationId?'external':undefined,applicationName:value.applicationName});
async function exportReport(res,value,format){
 const report=incidentReport(value);
 const outputs={
  json:async()=>({body:Buffer.from(JSON.stringify(value,null,2)),type:'application/json; charset=utf-8',extension:'json'}),
  markdown:async()=>({body:Buffer.from(markdownReport(report)),type:'text/markdown; charset=utf-8',extension:'md'}),
  html:async()=>({body:Buffer.from(htmlReport(report)),type:'text/html; charset=utf-8',extension:'html'}),
  pdf:async()=>({body:await pdfReport(report),type:'application/pdf',extension:'pdf'})
 };
 const output=await outputs[format]();
 res.writeHead(200,{'Content-Type':output.type,'Content-Disposition':`attachment; filename="meshforge-incident-${value.id}.${output.extension}"`,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 res.end(output.body);
}
export async function startSentinel({port=Number(process.env.SENTINEL_PORT||8780),base=process.env.TELEMETRY_BASE||`http://127.0.0.1:${process.env.TELEMETRY_PORT||8781}`,dataDir=path.join(here,'data'),automatic=true,enableAI=true,externalInterval=10000}={}){
 await mkdir(dataDir,{recursive:true}); const get=gateway(base);
 const blockedPorts=[8780,8781,8782,8791,Number(process.env.OPERATOR_PORT||8782),Number(process.env.TELEMETRY_PORT||8781),port].filter(Boolean);
 const external=await createAppMonitor({dir:path.join(dataDir,'applications'),blockedPorts,automatic,interval:externalInterval});
 const clients=new Set();let running=false,latest=null,lastKey=null,monitorError=null;
 function emit(type,payload){for(const res of clients)res.write(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`)}
 const existing=(await readdir(dataDir)).filter(x=>/^[a-f0-9-]{36}\.json$/.test(x));
 const history=[];
 for(const file of existing){try{const r=JSON.parse(await readFile(path.join(dataDir,file),'utf8'));history.push({id:r.id,createdAt:r.createdAt,status:r.status,rootCause:r.rootCause,confidence:r.confidence});}catch{}}
 history.sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
 if(history.length)try{latest=JSON.parse(await readFile(path.join(dataDir,history[0].id+'.json'),'utf8'));latest.incidentReport=incidentReport(latest);}catch{}
 async function run(drill=false){
  if(running)throw Error('Investigation already running');running=true;emit('start',{});
  try{const result=await investigate({get,drill,enableAI,onEvent:event=>emit('event',event)});
    await writeFile(path.join(dataDir,result.id+'.json'),JSON.stringify(result,null,2),{flag:'wx'});
    latest=result;history.unshift({id:result.id,createdAt:result.createdAt,status:result.status,rootCause:result.rootCause,confidence:result.confidence});emit('result',result);return result;
  }finally{running=false;emit('done',{});}
 }
 let server;
 server=await listen(async(req,res)=>{
  const u=new URL(req.url,'http://localhost'),p=u.pathname;
  if(req.method==='GET'&&p==='/')return html(res,await readFile(path.join(here,'public/index.html'),'utf8'));
  if(req.method==='GET'&&['/app.js','/style.css','/apps.js','/report-ui.js','/report.css'].includes(p)){res.writeHead(200,{'Content-Type':p.endsWith('.js')?'text/javascript':'text/css','X-Content-Type-Options':'nosniff'});return res.end(await readFile(path.join(here,'public',p.slice(1))));}
  if(req.method==='GET'&&p==='/api/state'){let snapshot=null,detection=null;try{snapshot=await get('metrics');detection=detect(snapshot);}catch(error){monitorError=error.message;}return json(res,200,{snapshot,detection,latest,running,monitorError,operatorUrl:`http://127.0.0.1:${process.env.OPERATOR_PORT||8782}`,llm:process.env.ENABLE_GROQ==='1'&&!!process.env.GROQ_API_KEY?'LangGraph.js · optional Groq review':'LangGraph.js · offline evidence engine'});}
  if(req.method==='GET'&&p==='/api/apps')return json(res,200,external.list());
  if(req.method==='POST'&&p==='/api/apps/test'&&safePost(req,server.address().port))return json(res,200,await external.test(await body(req)));
  if(req.method==='POST'&&p==='/api/apps'&&safePost(req,server.address().port))return json(res,201,await external.add(await body(req)));
  const appRoute=p.match(/^\/api\/apps\/([a-f0-9-]{36})\/(history|investigate|monitoring)$/);
  if(appRoute){const [,id,action]=appRoute;if(req.method==='GET'&&action==='history')return json(res,200,external.history(id));
   if(req.method==='POST'&&safePost(req,server.address().port)){if(action==='investigate')return json(res,200,await external.run(id));if(action==='monitoring'){const input=await body(req);if(typeof input.enabled!=='boolean')return json(res,400,{error:'enabled must be boolean'});return json(res,200,await external.setEnabled(id,input.enabled));}}}
  const appReport=p.match(/^\/api\/app-reports\/([a-f0-9-]{36})(?:\/(approval|trace))?$/);
  const appExport=p.match(/^\/api\/app-reports\/([a-f0-9-]{36})\/export\/(pdf|markdown|html|json)$/);
  if(req.method==='GET'&&appExport){const value=external.report(appExport[1]);if(!value)return json(res,404,{error:'Report unavailable'});return exportReport(res,value,appExport[2]);}
  const appAssistant=p.match(/^\/api\/app-reports\/([a-f0-9-]{36})\/assistant$/);
  if(req.method==='POST'&&appAssistant&&safePost(req,server.address().port)){const value=external.report(appAssistant[1]);if(!value)return json(res,404,{error:'Report unavailable'});const input=await body(req);return json(res,200,await answerIncidentQuestion(incidentReport(value),input.question,{enableAI}));}
  if(req.method==='GET'&&appReport){const value=external.report(appReport[1]);if(!value)return json(res,404,{error:'Report unavailable'});value.incidentReport=incidentReport(value);const result=appReport[2]==='approval'?value.approvalPackage:appReport[2]==='trace'?{incidentId:value.id,events:value.events,graph:value.graph,evidence:value.evidence.map(({id,tool,digest,observedAt})=>({id,tool,digest,observedAt})),integrityDigest:value.integrityDigest}:value;if(!result)return json(res,404,{error:'No approval package'});res.setHeader('Content-Disposition',`attachment; filename="meshforge-app-${value.id}${appReport[2]?'-'+appReport[2]:''}.json"`);return json(res,200,result);}
  if(req.method==='GET'&&p==='/api/history')return json(res,200,history);
  if(req.method==='GET'&&p==='/api/events'){res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive'});res.write(': connected\n\n');clients.add(res);req.on('close',()=>clients.delete(res));return;}
  const report=p.match(/^\/api\/reports\/([a-f0-9-]{36})(?:\/(approval|trace))?$/);
  const reportExport=p.match(/^\/api\/reports\/([a-f0-9-]{36})\/export\/(pdf|markdown|html|json)$/);
  if(req.method==='GET'&&reportExport){let value;try{value=JSON.parse(await readFile(path.join(dataDir,reportExport[1]+'.json'),'utf8'));}catch{return json(res,404,{error:'Report unavailable'});}return exportReport(res,value,reportExport[2]);}
  const reportAssistant=p.match(/^\/api\/reports\/([a-f0-9-]{36})\/assistant$/);
  if(req.method==='POST'&&reportAssistant&&safePost(req,server.address().port)){let value;try{value=JSON.parse(await readFile(path.join(dataDir,reportAssistant[1]+'.json'),'utf8'));}catch{return json(res,404,{error:'Report unavailable'});}const input=await body(req);return json(res,200,await answerIncidentQuestion(incidentReport(value),input.question,{enableAI}));}
  if(req.method==='GET'&&report){try{const value=JSON.parse(await readFile(path.join(dataDir,report[1]+'.json'),'utf8'));value.incidentReport=incidentReport(value);const output=report[2]==='approval'?value.approvalPackage:report[2]==='trace'?{incidentId:value.id,events:value.events,graph:value.graph,evidence:value.evidence.map(({id,tool,observedAt,digest})=>({id,tool,observedAt,digest})),integrityDigest:value.integrityDigest}:value;if(!output)return json(res,404,{error:'No approval package for this outcome'});res.setHeader('Content-Disposition',`attachment; filename="meshforge-${report[1]}${report[2]?'-'+report[2]:''}.json"`);return json(res,200,output);}catch{return json(res,404,{error:'Report unavailable'});}}
  if(req.method==='POST'&&p==='/api/investigate'&&safePost(req,server.address().port)){if(running)return json(res,409,{error:'Investigation already running'});const input=await body(req);return json(res,200,await run(input.drill===true));}
  return json(res,404,{error:'Unknown endpoint. No remediation execution endpoint exists.'});
 },port);
 blockedPorts.push(server.address().port);
 const timer=automatic?setInterval(async()=>{if(running)return;try{const s=await get('metrics');monitorError=null;const d=detect(s);const key=`${s.version}:${s.windowStart}`;if(d.incident&&lastKey!==key){lastKey=key;await run();}}catch(err){monitorError=err.message;}},1200):null;
 return {server,run,close:async()=>{clearInterval(timer);await external.close();for(const res of clients)res.end();await new Promise(r=>server.close(r));}};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){await startSentinel();console.log('Sentinel console started on http://127.0.0.1:'+(process.env.SENTINEL_PORT||8780));}
