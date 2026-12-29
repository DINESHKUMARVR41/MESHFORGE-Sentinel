# Design document — MESHFORGE Sentinel
## Problem
An on-call engineer receives abnormal data-platform telemetry and needs a supported root cause plus a risk-aware recommendation. The investigator must remain read-only.
## Components
- **Controlled Platform**: periodic shipment creation, producer authorization check, transform schema/destination validation, queue, filtering, storage adapter, structured logs, per-event trace IDs, configuration revision/change history and real counters. Independent operator controls fault scenario; optional Prometheus gauge endpoint.
- **Detection Agent**: evaluates recent metrics after 3 observations; flags persistent errors, low stored/generated ratio, growing queues, stale records and statistical throughput deviation relative to recent observed healthy baseline. Z-score is simple statistical detection, not Isolation Forest.
- **Coordinator**: autonomously polls metrics and deduplicates a detected incident by revision/window. Optional Groq plan orders six approved tools; remaining tools are still called. Offline planner prioritizes config for growing queues.
- **Specialists**: retrieve read-only logs, metrics, trace, topology, config, change history, code excerpt. Each result has a SHA-256 digest, evidence ID and observation timestamp. Optional repository commit history is contextual only.
- **Root Cause/Counter-Evidence**: generate five competing evidence signatures, record supported and missing checks, require sufficient unique support, available log/trace/config evidence and coverage. Recheck revision before diagnosis. Confidence = 70% check support + 20% tool coverage + 10% separation from competing cause (scaled to 0–100). Not a calibrated probability.
- **Recovery Specialist**: catches a tool failure, retries once through the same read-only gateway. Evidence already retrieved remains intact; a second failure records a coverage gap. The controlled drill interrupts one log retrieval. Optional LLM planning/review failures fall back to deterministic mode.
- **Approval Agent**: deterministic suggested change and scope, risks, validation, rollback considerations, evidence references and AWAITING_HUMAN_APPROVAL. Abstentions and normal signals receive no package.
- **Console**: real-time SSE audit activity, polling metrics, trend chart, topology, diagnosis, evidence details, saved reports and downloadable packages. Reports saved as unique JSON files under sentinel/data.
## Architecture
```
Operator Lab 8782 (fault control) -> Controlled Platform
                                      |
                              GET Telemetry 8781
                                      |
                           Allowed read-only gateway
                                      |
                          Detect -> Coordinate -> Collect
                             -> Hypotheses -> Counter-evidence
                             -> Verify / abstain -> Package -> STOP
                                      |
                           Sentinel UI 8780 + local audit
```
Original MESHFORGE React and Express procurement module remains separately runnable.
## LangGraph execution architecture
The coordinator invokes a compiled StateGraph with one thread ID per incident. Node functions update typed shared state; edges route tool errors to recover, repeat reads until the queue is empty, and branch at detection and revision validation. Rank, counter_evidence and verify are separate nodes. The package node routes diagnosed incidents to approval_gate, where LangGraph interrupt() pauses with a recommendation payload. No approval/execution API exists; even if resumed internally the only outgoing edge leads to END. Normal or insufficient-evidence cases end without a package. See WORKFLOW.mmd, generated directly from the compiled graph.

MemorySaver holds graph checkpoints for the current investigation only. It is not durable across process restarts, and no cross-request resume is offered. Disk reports retain evidence and audit summaries plus real graph status, node history, checkpoint count and interrupt payload. The tests assert native interruption, normal termination, recovery, read-only access and export consistency. Groq can optionally order allowed reads and provide advisory review; it does not independently control the final decision.

## Read-only contract
Configured trusted HTTP origin, no redirects, GET-only exact routes:
- /telemetry/metrics: {version,windowStart,latestTick,samples:[{tick,timestamp,generated,accepted,transformed,stored,errors,backlog,staleTicks,services}]}
- /telemetry/logs: [{timestamp,tick,service,level,code,message,traceId}]
- /telemetry/traces: [{traceId,tick,timestamp,service,status,code}]
- /telemetry/config: {revision:"lab-vN",components:{producer,transform,storage}}
- /telemetry/changes: [{timestamp,tick,component,key,before,after,revision}]
- /telemetry/topology: {services,edges}
- /telemetry/code: {revision,contract,source,sourceExcerpts,checks}
The local contract uses lab-vN consistently with the metric snapshot. An authorized real-world adapter must translate its identifiers, redact secrets, implement documented fields, and grant source-system credentials read-only at the source, not just in the client.
## Threat model
No shell or arbitrary URL tool, no dynamic command execution, no update/delete connectors, no apply endpoint. Operator lab is separate and loopback-only. Dashboard renders telemetry with HTML escaping. Requests for write methods and unrecognized tools are rejected. UI POSTs only start an investigation; report storage is local to investigator and is not an investigated system. Optional GitHub requests use a configured repo and fixed API origin. Groq input excludes raw logs/secrets; LLM tool order is schema/allowlist checked. Localhost is a demo trust boundary, not enterprise authentication. Production requires authenticated and authorized deployment, separate service identity, secret management, external read-only enforcement, log redaction, encrypted audit and verified adapter schemas.
## Evaluation
Run npm test and inspect evaluation/test-results.txt. Generate reports using npm run evaluate or node scripts/generate-evaluation.mjs. Tests include auto-open, supported scenarios, unknown, false alarm, retry, unavailable tool, revision inconsistency, blocked writes, native LangGraph interrupt, checkpoint metadata, graph routing and HTTP routes. Do not claim generalization or real production accuracy from these cases.

## Human-readable incident reports
The investigator and external-application workflow attach the same versioned report model to results before calculating their integrity digest. It presents executive summary, what/where/why, affected applications and components, rule-based severity, heuristic confidence with calculation, evidence references, competing hypotheses, impact limits, recommended next steps, limitations and the approval package. Healthy and insufficient-evidence outcomes explicitly state that no root cause was confirmed.

The browser offers Simple Explanation and Technical Investigation modes. The technical report includes only workflow events actually recorded by the investigation, observed metric samples, supplied topology edges, evidence details and hypothesis checks. It does not derive topology or fabricate progress. The incident assistant accepts a question scoped to one saved report, returns citations selected only from that report's evidence, defaults to a deterministic local response, and may optionally use Groq when enabled. Provider output is validated against available evidence IDs; provider failures are disclosed and use the local fallback.

Server exports provide PDF, standalone HTML, Markdown and JSON. These contain report timestamps, application context, diagnosis/abstention, evidence, confidence method, recommendation and human approval status. External HTTP availability alone is not treated as an internal root-cause diagnosis. Prometheus text exposition and normalized JSON logs/traces are accepted; native Loki and OTLP APIs are not directly queried. See EXTERNAL_APPLICATIONS.md for adapter contracts and setup.

The approval package remains a review-only proposal. The existing native LangGraph `interrupt()` at `approval_gate` is unchanged. No execution route, graph-resume route, deployment integration or target-side write connector is added.
