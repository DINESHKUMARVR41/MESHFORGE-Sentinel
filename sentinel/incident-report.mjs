const toolLabels = {
  metrics: 'Metrics',
  logs: 'Structured logs',
  traces: 'Trace records',
  config: 'Configuration',
  changes: 'Change history',
  topology: 'Service topology',
  code: 'Code contract',
  health_probe: 'Health probe',
  prior_probe: 'Previous health probe'
};

const latest = (items) => items?.at(-1);
const unavailable = (tool, evidence) => !evidence.some((item) => item.tool === tool);

function localMetricSummary(evidence) {
  const samples = evidence.find((item) => item.tool === 'metrics')?.data?.samples || [];
  if (!samples.some((item) => 'generated' in item || 'stored' in item)) return null;
  const window = samples.slice(-3);
  if (!window.length) return null;
  return {
    generated: window.reduce((sum, item) => sum + (Number(item.generated) || 0), 0),
    stored: window.reduce((sum, item) => sum + (Number(item.stored) || 0), 0),
    errors: window.reduce((sum, item) => sum + (Number(item.errors) || 0), 0),
    backlog: Number(latest(window)?.backlog) || 0,
    ticks: window.map((item) => item.tick)
  };
}

function affectedComponents(result, evidence) {
  if (result.status === 'diagnosed' && result.hypotheses?.[0]?.component) {
    return [result.hypotheses[0].component];
  }
  const dependencyCause = /^Reported dependency failure: (.+)$/.exec(result.rootCause || '');
  if (result.status === 'diagnosed' && dependencyCause) return [dependencyCause[1]];
  if (result.status === 'diagnosed' && /rate limiting/i.test(result.rootCause || '')) {
    return ['monitored endpoint'];
  }
  if (result.status === 'diagnosed' && result.approvalPackage?.evidenceIds) {
    const health = evidence.find((item) => item.tool === 'health_probe')?.data;
    return (health?.checks || [])
      .filter((check) => check.status === 'unhealthy')
      .map((check) => check.name);
  }

  const observed = new Set();
  for (const sample of evidence.find((item) => item.tool === 'metrics')?.data?.samples || []) {
    for (const [name, service] of Object.entries(sample.services || {})) {
      if (Number(service.errors) > 0) observed.add(name);
    }
  }
  for (const item of evidence) {
    for (const event of item.data?.events || []) {
      if (event.service && (/error|fail|critical/i.test(event.level || '') || /error|fail|down/i.test(event.status || ''))) {
        observed.add(event.service);
      }
    }
  }
  const health = evidence.find((item) => item.tool === 'health_probe')?.data;
  for (const check of health?.checks || []) {
    if (check.status === 'unhealthy') observed.add(check.name);
  }
  return [...observed];
}

function evidenceSummary(item) {
  const data = item.data || {};
  if (item.tool === 'metrics') {
    const samples = data.samples || [];
    if (samples.length && 'generated' in samples[0]) {
      const observed = localMetricSummary([{ tool: 'metrics', data }]);
      return `Observed ${observed.generated} generated, ${observed.stored} stored, and ${observed.errors} error records across the last ${observed.ticks.length} ticks; latest backlog ${observed.backlog}.`;
    }
    return data.available
      ? `${data.samples?.length || 0} normalized metric samples retrieved. Metric labels were omitted; these values are context, not causal proof.`
      : 'Metrics were not available from the configured endpoint.';
  }
  if (item.tool === 'health_probe' || item.tool === 'prior_probe') {
    return `HTTP ${data.httpStatus ?? 'unavailable'}; ${data.reachable ? 'reachable' : 'unreachable'}; ${data.latencyMs ?? 'unknown'} ms; health status ${data.healthStatus || 'unknown'}${data.checks?.length ? `; ${data.checks.length} named checks` : ''}.`;
  }
  if (item.tool === 'logs' || item.tool === 'traces') {
    if (Array.isArray(data)) {
      const codes = [...new Set(data.map((event) => event.code).filter(Boolean))].slice(0, 6);
      return `${data.length} records retrieved${codes.length ? `; observed codes: ${codes.join(', ')}` : ''}.`;
    }
    return data.available
      ? `${data.events?.length || 0} normalized ${item.tool} records retrieved. Raw messages and payloads are not retained.`
      : `${toolLabels[item.tool]} were not available from the configured endpoint.`;
  }
  if (item.tool === 'config') return `Configuration revision ${data.revision || 'not reported'} was captured.`;
  if (item.tool === 'changes') return `${data.length || 0} relevant configuration changes were retrieved.`;
  if (item.tool === 'topology') return `${data.services?.length || 0} services and ${data.edges?.length || 0} dependency edges were retrieved.`;
  if (item.tool === 'code') return `A bounded code contract and ${data.checks?.length || 0} validation checks were captured.`;
  return 'Evidence was collected; inspect the technical view for the bounded source record.';
}

function severityFor(result, evidence, components) {
  const health = evidence.find((item) => item.tool === 'health_probe')?.data;
  const metrics = localMetricSummary(evidence);
  const signals = result.detection?.signals || result.detection?.observation?.signals || [];
  if (result.status === 'normal') return { label: 'None observed', basis: 'No abnormal signal was observed in this investigation.' };
  if (health && (!health.reachable || health.httpStatus >= 500)) {
    return { label: 'High triage priority', basis: 'The configured endpoint was unreachable or returned HTTP 5xx. This is a rule-based triage label, not a measured business-severity score.' };
  }
  if (metrics?.errors > 0) {
    return { label: 'High triage priority', basis: 'Errors were observed in the synthetic pipeline during the evaluation window. This rule-based label is not a calibrated business-severity score.' };
  }
  if (result.status === 'insufficient_evidence') {
    return { label: 'Undetermined', basis: 'An underlying impact level cannot be established from the available evidence.' };
  }
  if (signals.length || components.length) {
    return { label: 'Moderate triage priority', basis: 'A persistent abnormal signal was observed. This rule-based label is not a calibrated business-severity score.' };
  }
  return { label: 'Undetermined', basis: 'There is not enough evidence to estimate operational severity.' };
}

function nextStepsFor(result, evidence, applicationName) {
  if (result.approvalPackage) {
    return [
      result.approvalPackage.recommendation,
      'Have the service owner verify the cited evidence and blast radius.',
      'Use the validation and rollback plans in the approval package before considering any change.'
    ];
  }
  if (result.status === 'normal') {
    return ['Continue monitoring. No remediation recommendation was generated for this outcome.'];
  }
  const steps = ['Do not treat the observed symptom as a confirmed internal root cause.'];
  if (unavailable('metrics', evidence)) steps.push(`Expose a read-only Prometheus text-format metrics endpoint for ${applicationName}, including request/error rate, latency, and dependency health where available.`);
  if (unavailable('logs', evidence)) steps.push('Provide a read-only structured JSON log endpoint with timestamp, service/component, severity, error code, and correlation or trace ID.');
  if (unavailable('traces', evidence)) steps.push('Provide a read-only structured trace endpoint with timestamp, service, status, error code, and trace ID so failures can be correlated across components.');
  if (!steps.length || steps.length === 1) steps.push('Ask the service owner for the specific telemetry needed to distinguish competing causes, then investigate again.');
  return steps;
}

export function createIncidentReport(result, { source, applicationName } = {}) {
  const evidence = Array.isArray(result.evidence) ? result.evidence : [];
  const external = source === 'external' || Boolean(result.applicationId);
  const name = applicationName || result.applicationName || (external ? 'Connected application' : 'MESHFORGE synthetic shipment pipeline');
  const components = affectedComponents(result, evidence);
  const signals = result.detection?.signals || result.detection?.observation?.signals || [];
  const metrics = localMetricSummary(evidence);
  const reportedMetrics = external
    ? evidence.find((item) => item.tool === 'metrics')?.data?.samples || []
    : [];
  const observation = evidence.find((item) => item.tool === 'health_probe')?.data;
  const rootCause = result.status === 'diagnosed' ? result.rootCause : null;
  const explanation = result.explanation || result.detection?.reason || 'The investigation did not produce a diagnosis.';
  const hypotheses = (result.hypotheses || []).map((item) => ({
    name: item.name,
    component: item.component,
    supportedChecks: item.checks?.filter((check) => check.pass).map((check) => check.label) || [],
    missingChecks: item.checks?.filter((check) => !check.pass).map((check) => check.label) || [],
    score: item.score,
    total: item.total,
    explanation: item.explanation
  }));
  const availableTools = evidence.filter((item) => item.tool !== 'github_commits').length;
  const confidence = result.confidence || { score: 0, level: 'none', method: 'No diagnosis confidence was calculated.' };
  const statusText = result.status === 'diagnosed'
    ? 'A root cause is supported by the collected evidence.'
    : result.status === 'normal'
      ? 'No abnormal signal was observed during this investigation.'
      : 'An abnormal or incomplete observation did not provide enough evidence to confirm a root cause.';

  return {
    version: 1,
    id: result.id,
    createdAt: result.createdAt,
    source: external ? 'external_application' : 'synthetic_shipment_pipeline',
    applicationName: name,
    status: result.status,
    statusText,
    rootCause,
    explanation,
    severity: severityFor(result, evidence, components),
    executiveSummary: `${statusText} ${rootCause ? `The supported finding is: ${rootCause}.` : 'No cause is presented as confirmed.'}`,
    whatHappened: explanation,
    whereItHappened: rootCause
      ? `Evidence supports an issue in ${components.join(', ') || 'the reported component'}.`
      : components.length
        ? `Errors or unhealthy checks were observed for ${components.join(', ')}, but the underlying cause is not confirmed.`
        : external
          ? 'The configured application endpoint was observed; no internal component was confirmed as the source.'
          : 'The synthetic pipeline was evaluated from its available metrics; no individual component was confirmed as the source.',
    whyItHappened: rootCause ? explanation : 'No root cause was confirmed. The available evidence does not justify attributing the symptom to a specific cause.',
    affectedApplications: [name],
    affectedComponents: components,
    signals,
    businessImpact: external
      ? `The report contains endpoint reachability, HTTP status, and probe latency only where observed. Customer impact, affected request volume, and downstream business impact were not measured for ${name}.`
      : metrics
        ? `Synthetic pipeline window: ${metrics.generated} records generated, ${metrics.stored} stored, ${metrics.errors} errors, and a latest backlog of ${metrics.backlog}. These lab measurements do not establish impact to a real business or production service.`
        : 'No business-impact measures were available in the collected evidence.',
    confidence: {
      score: Number(confidence.score) || 0,
      level: confidence.level || 'none',
      method: confidence.method || 'No diagnosis confidence was calculated.',
      calculation: external
        ? 'Rule-based support from repeated health observations and corroborating normalized telemetry. This is a heuristic, not a calibrated probability.'
        : 'For a supported diagnosis: 70% supported checks + 20% investigation-tool coverage + 10% separation from the next hypothesis (capped); rounded to 0-100. This is a heuristic, not a calibrated probability.'
    },
    supportingEvidence: evidence.map((item) => ({
      id: item.id,
      tool: item.tool,
      label: toolLabels[item.tool] || item.tool,
      observedAt: item.observedAt,
      digest: item.digest,
      summary: evidenceSummary(item)
    })),
    competingHypotheses: hypotheses,
    hypothesisAvailability: hypotheses.length
      ? 'Ranked from explicit evidence checks; missing checks are shown and are not treated as supporting evidence.'
      : 'This workflow did not generate competing-cause rankings. No alternatives have been invented.',
    affectedTopology: evidence.find((item) => item.tool === 'topology')?.data || null,
    metricSeries: metrics
      ? (evidence.find((item) => item.tool === 'metrics')?.data?.samples || []).slice(-24).map((item) => ({
        timestamp: item.timestamp,
        tick: item.tick,
        stored: Number(item.stored) || 0,
        errors: Number(item.errors) || 0,
        generated: Number(item.generated) || 0,
        backlog: Number(item.backlog) || 0,
        latencyMs: null
      }))
      : [evidence.find((item) => item.tool === 'prior_probe')?.data, observation]
        .filter(Boolean).map((item) => ({
          timestamp: item.observedAt,
          tick: null,
          stored: null,
          errors: null,
          generated: null,
          backlog: null,
          latencyMs: Number(item.latencyMs) || 0,
          httpStatus: item.httpStatus,
          reachable: item.reachable
        })),
    reportedMetrics,
    recommendedNextSteps: nextStepsFor(result, evidence, name),
    limitations: [
      ...(rootCause ? [] : ['No root cause is confirmed; do not interpret a symptom as a diagnosis.']),
      ...(external && unavailable('metrics', evidence) ? ['No metrics endpoint was configured or available; request/error rates, saturation, and service-level trends cannot be assessed.'] : []),
      ...(external && unavailable('logs', evidence) ? ['No structured log endpoint was configured or available; timestamped service errors and error codes are missing.'] : []),
      ...(external && unavailable('traces', evidence) ? ['No structured trace endpoint was configured or available; cross-service request paths and trace-correlated failures are missing.'] : []),
      ...(external && !evidence.some((item) => item.tool === 'topology') ? ['No dependency topology endpoint is supported/configured; dependency edges are not inferred.'] : []),
      ...(external && observation ? ['Endpoint probe latency is request duration from this local monitor, not internal service latency.'] : []),
      ...(!external ? ['The shipment pipeline and injected faults are synthetic, not production or FedEx infrastructure.'] : []),
      ...(result.graph?.checkpointStorage ? [`Graph checkpoints are ${result.graph.checkpointStorage}.`] : []),
      'The severity label and confidence score are heuristic; neither is a calibrated probability or verified business-impact measure.'
    ],
    limitationSummary: [
      ...(rootCause ? [] : ['No root cause is confirmed.']),
      'Severity and confidence are heuristic.',
      ...(external && unavailable('logs', evidence) ? ['Structured logs are missing.'] : []),
      ...(external && unavailable('traces', evidence) ? ['Structured traces are missing.'] : [])
    ].join(' '),
    timeline: (result.events || []).map((event) => ({
      timestamp: event.timestamp,
      agent: event.agent,
      action: event.action,
      detail: typeof event.detail === 'string' ? event.detail : JSON.stringify(event.detail ?? '')
    })),
    graph: result.graph || null,
    approvalPackage: result.approvalPackage || null,
    approvalStatus: result.approvalPackage?.status || 'NO_APPROVAL_PACKAGE',
    readOnly: result.readOnly === true,
    availableEvidenceSourceCount: availableTools
  };
}
