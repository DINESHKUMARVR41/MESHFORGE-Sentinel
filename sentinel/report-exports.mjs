import PDFDocument from 'pdfkit';

const md = (value) => String(value ?? 'Not available').replace(/\r/g, '');
const html = (value) => md(value).replace(/[&<>"']/g, (character) => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[character]));
const list = (items) => items?.length ? items.map((item) => `- ${md(item)}`).join('\n') : '- None recorded.';

export function markdownReport(report) {
  const evidence = report.supportingEvidence.map((item) =>
    `- **${md(item.label)}** (\`${md(item.id)}\`, ${md(item.observedAt)})  \n  ${md(item.summary)}  \n  SHA-256: \`${md(item.digest)}\``
  );
  const hypotheses = report.competingHypotheses.map((item) =>
    `- **${md(item.name)}** (${item.score}/${item.total} checks supported; component: ${md(item.component)})  \n  Supported: ${list(item.supportedChecks)}  \n  Missing: ${list(item.missingChecks)}`
  );
  const approval = report.approvalPackage;
  return `# Incident report: ${md(report.applicationName)}

**Incident:** \`${md(report.id)}\`  
**Created:** ${md(report.createdAt)}  
**Exported:** ${new Date().toISOString()}  
**Status:** ${md(report.statusText)}  
**Severity:** ${md(report.severity.label)} — ${md(report.severity.basis)}  
**Source:** ${md(report.source)}  
**Read-only investigation:** ${report.readOnly ? 'Yes' : 'Not verified'}

## Executive summary

${md(report.executiveSummary)}

## What happened?

${md(report.whatHappened)}

## Where did it happen?

${md(report.whereItHappened)}

## Why did it happen?

${md(report.whyItHappened)}

## Affected applications and components

Applications:
${list(report.affectedApplications)}

Components:
${list(report.affectedComponents)}

## Business and operational impact

${md(report.businessImpact)}

## Root cause and confidence

**Root cause:** ${md(report.rootCause || 'Not confirmed')}  
**Confidence:** ${md(report.confidence.score)}/100 (${md(report.confidence.level)})  
**Method:** ${md(report.confidence.method)}

${md(report.confidence.calculation)}

## Supporting evidence

${evidence.length ? evidence.join('\n\n') : '- No evidence records were collected.'}

## Competing hypotheses

${hypotheses.length ? hypotheses.join('\n\n') : md(report.hypothesisAvailability)}

## Recommended next steps

${list(report.recommendedNextSteps)}

## Approval package

**Human approval status:** ${md(approval?.status || report.approvalStatus)}  
**Proposed remediation:** ${md(approval?.recommendation || 'No remediation recommendation was generated.')}  
**Reason:** ${md(report.whyItHappened)}  
**Expected impact:** ${md(approval?.impact || 'Not assessed; no supported remediation package exists.')}

### Risks
${list(approval?.risks)}

### Validation plan
${list(approval?.validation)}

### Rollback considerations
${list(approval?.rollback)}

## Investigation limitations and missing evidence

${list(report.limitations)}

## Investigation timeline

${report.timeline.length ? report.timeline.map((event) => `- ${md(event.timestamp)} — **${md(event.agent)}:** ${md(event.action)}${event.detail ? ` — ${md(event.detail)}` : ''}`).join('\n') : '- No workflow events recorded.'}

---

This report is evidence-bounded. Severity and confidence are heuristic, not calibrated business-impact measures or probabilities. Sentinel does not execute recommendations.
`;
}

export function htmlReport(report) {
  const section = (title, body) => `<section><h2>${html(title)}</h2>${body}</section>`;
  const items = (values) => `<ul>${(values?.length ? values : ['None recorded.']).map((item) => `<li>${html(item)}</li>`).join('')}</ul>`;
  const evidence = report.supportingEvidence.map((item) => `<article class="evidence"><h3>${html(item.label)} <code>${html(item.id)}</code></h3><p>${html(item.summary)}</p><small>${html(item.observedAt)} · SHA-256 ${html(item.digest)}</small></article>`).join('') || '<p>No evidence records were collected.</p>';
  const hypotheses = report.competingHypotheses.map((item) => `<article class="evidence"><h3>${html(item.name)} — ${html(item.score)}/${html(item.total)}</h3><p>${html(item.explanation)}</p><p><b>Supported checks:</b> ${html(item.supportedChecks.join(', ') || 'None')}</p><p><b>Missing checks:</b> ${html(item.missingChecks.join(', ') || 'None')}</p></article>`).join('') || `<p>${html(report.hypothesisAvailability)}</p>`;
  const approval = report.approvalPackage;
  const timeline = report.timeline.map((event) => `<li><time>${html(event.timestamp)}</time> <b>${html(event.agent)}</b> — ${html(event.action)}${event.detail ? `: ${html(event.detail)}` : ''}</li>`).join('');
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Incident report — ${html(report.applicationName)}</title>
<style>
body{font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif;color:#172222;background:#f4f7f6;margin:0;padding:40px}main{max-width:920px;margin:auto;background:#fff;padding:48px;border:1px solid #dce5e2;border-radius:12px}h1{font-size:2rem;margin:.2rem 0}h2{font-size:1.2rem;border-bottom:1px solid #dce5e2;padding-bottom:8px;margin-top:34px}h3{font-size:1rem}p,li{max-width:78ch}.meta,.muted,small{color:#526461}.badge{display:inline-block;border:1px solid #aebfba;border-radius:20px;padding:3px 12px;font-size:.85rem}.evidence{border-left:3px solid #4d8e74;padding:8px 16px;margin:12px 0;background:#f7faf8}code{font-size:.84em;overflow-wrap:anywhere}.callout{background:#edf5f1;padding:16px;border-radius:8px}.footer{border-top:1px solid #dce5e2;margin-top:36px;padding-top:16px;color:#526461;font-size:.9rem}@media print{body{background:#fff;padding:0}main{max-width:none;border:0;padding:0;border-radius:0}section{break-inside:avoid}.evidence{break-inside:avoid}}
</style></head><body><main>
<p class="meta">MESHFORGE SENTINEL · INCIDENT REPORT</p>
<h1>${html(report.applicationName)}</h1>
<p class="meta">Incident ${html(report.id)} · Created ${html(report.createdAt)} · Exported ${html(new Date().toISOString())}</p>
<p><span class="badge">${html(report.statusText)}</span> <span class="badge">${html(report.severity.label)} triage</span></p>
${section('Executive summary', `<p class="callout">${html(report.executiveSummary)}</p>`)}
${section('What happened?', `<p>${html(report.whatHappened)}</p>`)}
${section('Where did it happen?', `<p>${html(report.whereItHappened)}</p><p><b>Affected applications:</b> ${html(report.affectedApplications.join(', ') || 'Not identified')}</p><p><b>Affected components:</b> ${html(report.affectedComponents.join(', ') || 'Not confirmed')}</p>`)}
${section('Why did it happen?', `<p>${html(report.whyItHappened)}</p><p><b>Root cause:</b> ${html(report.rootCause || 'Not confirmed')}</p><p><b>Confidence:</b> ${html(report.confidence.score)}/100 (${html(report.confidence.level)}). ${html(report.confidence.method)}</p><p>${html(report.confidence.calculation)}</p>`)}
${section('Business and operational impact', `<p>${html(report.businessImpact)}</p><p><b>Triage basis:</b> ${html(report.severity.basis)}</p>`)}
${section('Supporting evidence', evidence)}
${section('Competing hypotheses', hypotheses)}
${section('Recommended next steps', items(report.recommendedNextSteps))}
${section('Approval package', `<p><b>Human approval status:</b> ${html(approval?.status || report.approvalStatus)}</p><p><b>Proposed remediation:</b> ${html(approval?.recommendation || 'No remediation recommendation was generated.')}</p><p><b>Reason:</b> ${html(report.whyItHappened)}</p><p><b>Expected impact:</b> ${html(approval?.impact || 'Not assessed; no supported package exists.')}</p><h3>Risks</h3>${items(approval?.risks)}<h3>Validation plan</h3>${items(approval?.validation)}<h3>Rollback considerations</h3>${items(approval?.rollback)}`)}
${section('Investigation limitations and missing evidence', items(report.limitations))}
${section('Investigation timeline', timeline ? `<ol>${timeline}</ol>` : '<p>No workflow events recorded.</p>')}
<p class="footer">Read-only investigation. Severity and confidence are heuristic, not calibrated impact measures or probabilities. Sentinel never executes recommendations.</p>
</main></body></html>`;
}

export async function pdfReport(report) {
  const document = new PDFDocument({
    size: 'A4',
    margins: { top: 50, bottom: 50, left: 52, right: 52 },
    info: { Title: `Incident report - ${report.applicationName}`, Author: 'MESHFORGE Sentinel' }
  });
  const chunks = [];
  const complete = new Promise((resolve, reject) => {
    document.on('data', (chunk) => chunks.push(chunk));
    document.on('end', resolve);
    document.on('error', reject);
  });
  const heading = (title) => {
    document.moveDown(0.7).font('Helvetica-Bold').fontSize(13).fillColor('#21443b').text(title);
    document.moveDown(0.25).font('Helvetica').fontSize(10).fillColor('#182522');
  };
  const paragraph = (value) => document.text(String(value || 'Not available'), { lineGap: 3 });
  const bullets = (values) => {
    for (const value of values?.length ? values : ['None recorded.']) {
      document.list([String(value)], { bulletRadius: 2, textIndent: 12, bulletIndent: 1, lineGap: 2 });
    }
  };

  document.font('Helvetica-Bold').fontSize(9).fillColor('#54746b').text('MESHFORGE SENTINEL  /  INCIDENT REPORT');
  document.moveDown(0.5).fontSize(22).fillColor('#172222').text(report.applicationName);
  document.moveDown(0.3).font('Helvetica').fontSize(9).fillColor('#526461')
    .text(`Incident ${report.id}  |  Created ${report.createdAt}  |  Exported ${new Date().toISOString()}`);
  document.moveDown(0.4).font('Helvetica-Bold').fontSize(10).fillColor('#21443b')
    .text(`Status: ${report.statusText}  |  Preliminary severity: ${report.severity.label}`);

  heading('Executive summary');
  paragraph(report.executiveSummary);
  heading('What happened?');
  paragraph(report.whatHappened);
  heading('Where did it happen?');
  paragraph(report.whereItHappened);
  paragraph(`Affected applications: ${report.affectedApplications.join(', ') || 'Not identified'}`);
  paragraph(`Affected components: ${report.affectedComponents.join(', ') || 'Not confirmed'}`);
  heading('Why did it happen?');
  paragraph(`Root cause: ${report.rootCause || 'Not confirmed'}`);
  paragraph(report.whyItHappened);
  heading('Business and operational impact');
  paragraph(report.businessImpact);
  paragraph(`Severity basis: ${report.severity.basis}`);
  heading('Root cause confidence');
  paragraph(`${report.confidence.score}/100 (${report.confidence.level}). ${report.confidence.method}`);
  paragraph(report.confidence.calculation);
  heading('Supporting evidence');
  for (const item of report.supportingEvidence) {
    document.font('Helvetica-Bold').text(`${item.label} · ${item.id}`);
    paragraph(`${item.summary} Observed ${item.observedAt}. SHA-256 ${item.digest}`);
    document.moveDown(0.2);
  }
  heading('Competing hypotheses');
  if (report.competingHypotheses.length) {
    for (const item of report.competingHypotheses) {
      document.font('Helvetica-Bold').text(`${item.name} · ${item.score}/${item.total}`);
      paragraph(`Supported checks: ${item.supportedChecks.join(', ') || 'None'}`);
      paragraph(`Missing checks: ${item.missingChecks.join(', ') || 'None'}`);
    }
  } else paragraph(report.hypothesisAvailability);
  heading('Recommended next steps');
  bullets(report.recommendedNextSteps);
  heading('Approval package');
  paragraph(`Human approval status: ${report.approvalPackage?.status || report.approvalStatus}`);
  paragraph(`Proposed remediation: ${report.approvalPackage?.recommendation || 'No remediation recommendation was generated.'}`);
  paragraph(`Reason: ${report.whyItHappened}`);
  paragraph(`Expected impact: ${report.approvalPackage?.impact || 'Not assessed; no supported package exists.'}`);
  heading('Risks');
  bullets(report.approvalPackage?.risks);
  heading('Validation plan');
  bullets(report.approvalPackage?.validation);
  heading('Rollback considerations');
  bullets(report.approvalPackage?.rollback);
  heading('Investigation limitations and missing evidence');
  bullets(report.limitations);
  heading('Investigation timeline');
  bullets(report.timeline.map((event) => `${event.timestamp} - ${event.agent}: ${event.action}${event.detail ? ` - ${event.detail}` : ''}`));
  document.moveDown().fontSize(8).fillColor('#526461')
    .text('Read-only investigation. Severity and confidence are heuristic, not calibrated impact measures or probabilities. Sentinel never executes recommendations.');
  document.end();
  await complete;
  return Buffer.concat(chunks);
}
