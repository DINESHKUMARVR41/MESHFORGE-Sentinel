'use strict';
(()=>{
const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const human=value=>String(value??'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const date=value=>value?new Date(value).toLocaleString():'—';
const list=items=>'<ul>'+((items&&items.length)?items:['None recorded.']).map(item=>'<li>'+esc(item)+'</li>').join('')+'</ul>';
const fmt=value=>Number.isFinite(Number(value))?Number(value).toLocaleString():'—';

function exportLinks(base,id){
 if(!/^[a-f0-9-]{36}$/i.test(id||''))return '';
 return '<nav class="report-export-links" aria-label="Download incident report">'+
  ['pdf','markdown','html','json'].map(format=>'<a download href="'+esc(base+'/'+encodeURIComponent(id)+'/export/'+format)+'">Download '+esc(format==='markdown'?'Markdown':format.toUpperCase())+'</a>').join('')+
 '</nav>';
}

function chart(report){
 const samples=report.metricSeries||[];
 const points=samples.map(item=>({label:item.tick?'Tick '+item.tick:date(item.timestamp),a:item.stored??item.latencyMs,b:item.errors??null,unit:item.latencyMs!==null?' ms':' records'})).filter(item=>Number.isFinite(Number(item.a)));
 if(!points.length)return '<p class="report-muted">No usable time-series sample was collected. Provide repeated metrics or probes to build a trend.</p>';
 const width=540,height=164,left=42,right=14,top=14,bottom=28,plotW=width-left-right,plotH=height-top-bottom;
 const values=points.flatMap(point=>[Number(point.a),...(point.b===null?[]:[Number(point.b)])]);
 const max=Math.max(1,...values),min=Math.min(0,...values),span=Math.max(1,max-min);
 const x=index=>left+(points.length===1?plotW/2:index*plotW/(points.length-1));
 const y=value=>top+plotH-(Number(value)-min)/span*plotH;
 const primary=points.map((point,index)=>`${x(index)},${y(point.a)}`).join(' ');
 const secondary=points.every(point=>point.b!==null)?'<polyline class="series-secondary" points="'+points.map((point,index)=>`${x(index)},${y(point.b)}`).join(' ')+'"/>':'';
 const labels=[points[0],points.at(-1)].map((point,index)=>'<text x="'+(index?width-right:left)+'" y="'+(height-8)+'" text-anchor="'+(index?'end':'start')+'">'+esc(point.label)+'</text>').join('');
 return '<svg class="report-chart" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="'+esc(report.source==='external_application'?'Observed endpoint latency over available probes':'Stored records and errors per observed tick')+'">'+
  '<title>Observed incident metrics</title><desc>Only data present in this incident report is plotted.</desc>'+
  [0,1,2,3].map(step=>'<line class="gridline" x1="'+left+'" x2="'+(width-right)+'" y1="'+(top+step*plotH/3)+'" y2="'+(top+step*plotH/3)+'"/>').join('')+
  '<polyline class="series-main" points="'+primary+'"/>'+secondary+
  points.map((point,index)=>'<circle cx="'+x(index)+'" cy="'+y(point.a)+'" r="4"><title>'+esc(point.label)+': '+esc(point.a)+esc(point.unit)+'</title></circle>').join('')+labels+'</svg>'+
  '<p class="report-footnote">'+(report.source==='external_application'?'Endpoint latency in milliseconds; this is probe request duration, not internal service latency.':'Stored records (green) and errors (red) from actual local pipeline samples.')+'</p>';
}

function topology(report){
 const observed=report.affectedTopology;
 let nodes=Array.isArray(observed?.services)?observed.services.map(value=>typeof value==='string'?value:value.name).filter(Boolean):[];
 let edges=Array.isArray(observed?.edges)?observed.edges.filter(edge=>Array.isArray(edge)&&edge.length>=2):[];
 if(!nodes.length)nodes=[...new Set(report.affectedComponents||[])];
 if(!nodes.length)return '<p class="report-muted">No component topology or affected component was established; no dependency edges are inferred.</p>';
 nodes=[...new Set(nodes)];
 for(const edge of edges)for(const name of edge.slice(0,2))if(!nodes.includes(name))nodes.push(name);
 const width=Math.max(460,nodes.length*150+40),height=138,step=(width-70)/Math.max(1,nodes.length-1);
 const position=new Map(nodes.map((name,index)=>[name,{x:nodes.length===1?width/2:35+index*step,y:68}]));
 const links=edges.map(edge=>{const from=position.get(edge[0]),to=position.get(edge[1]);return from&&to?'<line x1="'+from.x+'" y1="'+from.y+'" x2="'+to.x+'" y2="'+to.y+'"/>':'';}).join('');
 const affected=new Set(report.affectedComponents||[]);
 const boxes=nodes.map(name=>{const p=position.get(name),w=Math.min(132,Math.max(88,name.length*7+22));return '<g><rect class="'+(affected.has(name)?'affected':'')+'" x="'+(p.x-w/2)+'" y="46" width="'+w+'" height="42" rx="8"/><text x="'+p.x+'" y="71" text-anchor="middle">'+esc(name.length>19?name.slice(0,17)+'…':name)+'</text><title>'+esc(name)+(affected.has(name)?' — affected/observed in report':'')+'</title></g>';}).join('');
 return '<svg class="report-topology" viewBox="0 0 '+width+' '+height+'" role="img" aria-label="Observed application dependency topology"><title>Application dependency graph</title>'+links+boxes+'</svg>'+
  '<p class="report-footnote">'+(edges.length?'Edges are taken from the report topology evidence. Amber nodes are affected or observed.':'Component names are observed, but no dependency edges were supplied; relationships are not inferred.')+'</p>';
}

function evidenceList(report){
 const raw=report.rawEvidence||[];
 if(!raw.length)return '<p class="report-muted">No raw evidence records are available in this report.</p>';
 return raw.map(item=>'<details><summary>'+esc(item.tool)+' · '+esc(item.id)+' · '+esc(date(item.observedAt))+'</summary><p>'+esc((report.supportingEvidence||[]).find(summary=>summary.id===item.id)?.summary||'Collected source evidence.')+'</p><small>'+esc(item.digest||'Digest unavailable')+'</small><pre>'+esc(JSON.stringify(item.data,null,2))+'</pre></details>').join('');
}

function render(report,base){
 if(!report)return '<div class="report-empty">Run or open an investigation to generate its incident report.</div>';
 const technicalOnly=report.source==='external_application'
  ? '<section class="report-section"><h3>Current metrics</h3>'+(report.reportedMetrics?.length?'<ul>'+report.reportedMetrics.map(item=>'<li><code>'+esc(item.metric)+'</code>: '+esc(fmt(item.value))+'</li>').join('')+'</ul>':'<p>No normalized Prometheus samples were collected.</p>')+'</section>'
  : '';
 const root=report.rootCause||'Not confirmed';
 const approval=report.approvalPackage;
 const events=report.timeline||[];
 const hypotheses=report.competingHypotheses||[];
 const rawEvidence=report.rawEvidence||[];
 return '<div class="report-viewer" data-mode="simple">'+
  '<header class="report-header"><div><div class="report-kicker">Evidence-bounded incident report · '+esc(report.source==='external_application'?'External application':'Controlled shipment pipeline')+'</div><h2>'+esc(report.applicationName)+'</h2><p>'+esc(report.executiveSummary)+'</p><div class="report-meta"><span>Incident '+esc(report.id)+'</span><span>Created '+esc(date(report.createdAt))+'</span></div></div><div class="report-actions"><div class="report-mode-switch" role="group" aria-label="Report viewing mode"><button type="button" data-report-mode="simple" aria-pressed="true">Simple Explanation</button><button type="button" data-report-mode="technical" aria-pressed="false">Technical Investigation</button></div></div></header>'+
  exportLinks(base,report.id)+
  '<div class="report-tags"><span>'+esc(report.statusText)+'</span><span class="'+(report.severity.label.includes('High')?'severity-high':report.severity.label.includes('Moderate')?'severity-moderate':report.severity.label==='None observed'?'severity-none':'')+'">'+esc(report.severity.label)+' · preliminary triage</span><span>'+esc(report.approvalPackage?.status?.replaceAll('_',' ')||'No approval package')+'</span></div>'+
  '<div class="report-grid report-simple">'+
   '<section class="report-section"><h3>What happened?</h3><p>'+esc(report.whatHappened)+'</p></section>'+
   '<section class="report-section"><h3>Where did it happen?</h3><p>'+esc(report.whereItHappened)+'</p><p><b>Applications:</b> '+esc(report.affectedApplications.join(', ')||'Not identified')+'</p><p><b>Components:</b> '+esc(report.affectedComponents.join(', ')||'Not confirmed')+'</p></section>'+
   '<section class="report-section"><h3>Why did it happen?</h3><p>'+esc(report.whyItHappened)+'</p><p><b>Root cause:</b> '+esc(root)+'</p></section>'+
   '<section class="report-section"><h3>Severity and confidence</h3><p><b>'+esc(report.severity.label)+'</b> — '+esc(report.severity.basis)+'</p><div class="report-confidence"><strong>'+esc(report.confidence.score)+'/100</strong><progress max="100" value="'+Math.min(100,Math.max(0,Number(report.confidence.score)||0))+'"></progress></div><p class="report-footnote">'+esc(report.confidence.level)+' evidence confidence. '+esc(report.confidence.calculation)+'</p></section>'+
   '<section class="report-section"><h3>Potential business impact</h3><p>'+esc(report.businessImpact)+'</p></section>'+
   '<section class="report-section"><h3>Recommended next steps</h3>'+list(report.recommendedNextSteps)+'</section>'+
   '<section class="report-section"><h3>What is still unknown?</h3>'+list(report.limitations)+'</section>'+
  '</div>'+
  '<div class="report-grid report-technical" hidden>'+
   '<section class="report-section"><h3>Root cause and confidence method</h3><p><b>'+esc(root)+'</b></p><p>'+esc(report.whyItHappened)+'</p><p>'+esc(report.confidence.method)+'</p><p>'+esc(report.confidence.calculation)+'</p></section>'+
   '<section class="report-section"><h3>Application dependency graph</h3>'+topology(report)+'</section>'+
   '<section class="report-section"><h3>Observed metrics and latency</h3>'+chart(report)+'</section>'+
   technicalOnly+
   '<section class="report-section"><h3>Competing hypotheses</h3><p>'+esc(report.hypothesisAvailability)+'</p>'+(hypotheses.length?hypotheses.map(item=>'<details class="report-hypothesis"><summary>'+esc(item.name)+' · '+esc(item.score)+'/'+esc(item.total)+' checks supported</summary><p>'+esc(item.explanation||'No additional explanation recorded.')+'</p><h4>Supporting checks</h4>'+list(item.supportedChecks)+'<h4>Missing checks</h4>'+list(item.missingChecks)+'</details>').join(''):'')+'</section>'+
   '<section class="report-section"><h3>Supporting evidence explorer</h3><p>Evidence is shown as captured; missing sources are not treated as proof.</p><div class="report-evidence">'+evidenceList({...report,rawEvidence})+'</div></section>'+
   '<section class="report-section"><h3>Agent execution timeline</h3>'+(events.length?'<ol class="report-timeline">'+events.map(event=>'<li><time>'+esc(date(event.timestamp))+'</time><strong>'+esc(event.agent)+'</strong><br><span>'+esc(human(event.action))+(event.detail?' · '+esc(event.detail):'')+'</span></li>').join('')+'</ol>':'<p>No workflow events were recorded.</p>')+'</section>'+
   '<section class="report-section"><h3>Workflow state</h3><p>'+esc(report.graph?.status||'No graph state recorded')+'</p><p>Visited nodes: '+esc((report.graph?.visitedNodes||[]).join(' → ')||'Not recorded')+'</p><p>Approval gate: '+esc(report.approvalStatus)+'</p></section>'+
  '</div>'+
  '<section class="report-section report-approval"><h3>Human approval package</h3><span class="report-approval-status">'+esc(approval?.status?.replaceAll('_',' ')||'No supported recommendation')+'</span><h4>Proposed remediation</h4><p>'+esc(approval?.recommendation||'No remediation is proposed because a supported diagnosis is not available.')+'</p><h4>Reason</h4><p>'+esc(report.whyItHappened)+'</p><h4>Expected impact</h4><p>'+esc(approval?.impact||'Not established; confirm impact with the service owner.')+'</p><div class="report-grid"><div><h4>Risks</h4>'+list(approval?.risks)+'</div><div><h4>Validation plan</h4>'+list(approval?.validation)+'</div><div><h4>Rollback considerations</h4>'+list(approval?.rollback)+'</div><div><h4>Supporting evidence</h4>'+list(approval?.evidenceIds)+'</div></div><p class="report-footnote">The LangGraph investigation stops at human approval. There is no resume, apply, deployment, or remediation action.</p></section>'+
  '<section class="report-assistant"><div class="report-assistant-head"><div><h3>Incident assistant</h3><p>Answers are grounded in this report. Unverified causes are identified as uncertain.</p></div><span class="report-kicker">Read-only</span></div><div class="report-assistant-prompts">'+['Why did my application fail?','Which component caused the problem?','What evidence supports this conclusion?','How serious is this incident?','What should my team do next?','What if this recommendation is incorrect?'].map(question=>'<button type="button" data-report-question="'+esc(question)+'">'+esc(question)+'</button>').join('')+'</div><div class="report-chat-log" role="log" aria-live="polite" aria-label="Incident assistant conversation"></div><form class="report-chat-form" data-assistant-form data-report-base="'+esc(base)+'" data-report-id="'+esc(report.id)+'"><input name="question" maxlength="1000" required placeholder="Ask about this incident…" aria-label="Question about this incident"><button type="submit">Ask</button></form></section>'+
  '<p class="report-footnote">All observations and events above come from this report. Severity and confidence are heuristic; this report is not a production-impact measurement. No monitored system is modified.</p>'+
 '</div>';
}

document.addEventListener('click',event=>{
 const mode=event.target.closest('[data-report-mode]');
 if(mode){const viewer=mode.closest('.report-viewer');if(!viewer)return;viewer.dataset.mode=mode.dataset.reportMode;viewer.querySelectorAll('[data-report-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button===mode)));viewer.querySelectorAll('.report-simple,.report-technical').forEach(section=>{section.hidden=section.classList.contains('report-simple')?viewer.dataset.mode!=='simple':viewer.dataset.mode!=='technical';});return;}
 const question=event.target.closest('[data-report-question]');
 if(question){const form=question.closest('.report-viewer')?.querySelector('[data-assistant-form]');if(!form)return;form.elements.question.value=question.dataset.reportQuestion;form.requestSubmit();}
});

document.addEventListener('submit',async event=>{
 const form=event.target.closest('[data-assistant-form]');
 if(!form)return;
 event.preventDefault();
 const question=form.elements.question.value.trim(),button=form.querySelector('button[type=submit]'),log=form.closest('.report-viewer').querySelector('.report-chat-log');
 if(!question)return;
 const addMessage=(kind,text,refs=[])=>{const message=document.createElement('div');message.className='report-chat-message '+kind;message.textContent=text;log.append(message);if(refs.length){const citation=document.createElement('div');citation.className='report-chat-citations';citation.textContent='Evidence: '+refs.join(', ');message.append(citation);}log.scrollTop=log.scrollHeight;};
 addMessage('user',question);
 button.disabled=true;button.textContent='Checking report…';
 try{const response=await fetch(form.dataset.reportBase+'/'+encodeURIComponent(form.dataset.reportId)+'/assistant',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({question})});const answer=await response.json();if(!response.ok)throw Error(answer.error||'Assistant request failed.');addMessage('assistant',answer.answer+'\n\nUncertainty: '+answer.uncertainty+(answer.mode==='deterministic'?' (deterministic report-grounded response)':' ('+answer.mode+')'),answer.evidenceIds||[]);form.elements.question.value='';}
 catch(error){addMessage('assistant','Could not answer from the report: '+error.message);}
 finally{button.disabled=false;button.textContent='Ask';}
});

window.SentinelReports={render};
})();
