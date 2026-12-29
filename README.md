<div align="center">

# MESHFORGE Sentinel

### Evidence-first incident intelligence for modern data platforms

**Detect abnormal signals. Investigate autonomously. Diagnose with evidence. Stop at human approval.**

**Team CTRL+CODE** · IITM FedEx SMART Center Hackathon 2026–27 · Self-Healing Platform

[Presentation](https://docs.google.com/presentation/d/10ZDawfXCM2y8pxzsY069R3NXeT2A4qZx/edit?usp=sharing&ouid=101378371120300030451&rtpof=true&sd=true) · [Quick start](#quick-start) · [Live demonstration](#live-demonstration) · [Architecture](#system-architecture) · [Evaluation](#verification-and-evaluation) · [Submission artifacts](#submission-artifacts)

![MESHFORGE Sentinel operations console showing a live controlled shipment pipeline, component topology, historic diagnosis and recent agent activity](docs/screenshots/sentinel-overview.webp)

</div>

> **The difference between an alert and a diagnosis is evidence.** Sentinel turns an abnormal signal into an inspectable incident decision, without granting an AI agent permission to change the system it investigates.

## The problem

Modern logistics and data platforms depend on ingestion services, transformation workers, storage, cloud infrastructure and application code. When records stop flowing or an API becomes unavailable, an on-call engineer must manually investigate fragmented metrics, logs, traces and recent changes. An alert identifies a symptom; it rarely proves what actually failed.

Sentinel addresses the investigation gap: it collects authorized evidence, compares plausible causes, verifies its conclusions, reports uncertainty and prepares a remediation proposal for an engineer. It deliberately does **not** execute the proposed change.

## Why Sentinel?

| Capability | What it means in practice |
|---|---|
| **Evidence-first diagnosis** | A root cause is grounded in observed telemetry, not an unsupported AI assertion. |
| **Counter-evidence and abstention** | Competing explanations are considered. Missing or contradictory evidence can lead to an insufficient-evidence result rather than a fabricated fix. |
| **Fault-tolerant investigations** | A controlled failed evidence read triggers a bounded retry; previously collected evidence is retained. |
| **Plug-and-play monitoring** | Authorized applications can be connected through the UI using an existing HTTP endpoint, without changing target code for basic availability checks. |
| **Human-readable incident intelligence** | Simple and technical report views, evidence-linked assistant answers, visual investigation context and PDF, HTML, Markdown or JSON exports. |
| **Approval, not automatic execution** | Every supported remediation proposal includes impact, risks, validation and rollback, then stops at a human approval gate. |

## Real application monitoring

![Applications workspace showing MarketMind as abnormal with HTTP 503 and CargoProof as healthy with HTTP 200](docs/screenshots/application-monitoring.webp)

**User-captured demonstration, 29 December 2026.** Two deployed applications were connected to the local Sentinel console. These are point-in-time observations from the screenshot, not a continuous availability benchmark.

| Connected application | Observed HTTP status | Response time | Latest displayed outcome |
|---|---:|---:|---|
| MarketMind | 503 | 2,488 ms | Insufficient evidence |
| CargoProof AI | 200 | 1,484 ms | Normal |

The significant result is the distinction: Sentinel detected an abnormal endpoint response without falsely identifying an internal MarketMind failure. A URL alone provides availability and latency evidence; it cannot establish why a private backend, database or agent failed. An HTTP 200 also does not prove every internal component is healthy.

## Alignment with the IITM FedEx challenge

| Hackathon level | Required outcome | Sentinel implementation |
|---|---|---|
| **Level 1** | Observe and detect an abnormal signal | Running controlled shipment pipeline and configurable external endpoint monitoring |
| **Level 1** | Determine what failed, where and why | LangGraph-orchestrated evidence collection, hypothesis comparison and verification |
| **Level 1** | Confidence and supporting evidence | Inspectable heuristic score, evidence references, audit events and explicit uncertainty |
| **Level 1** | Read-only investigation | Bounded, configured GET requests to authorized evidence endpoints |
| **Level 2** | Recommend remediation | Evidence-linked proposal for a supported diagnosis |
| **Level 2** | Risks, impact, validation and rollback | Structured approval package and human-readable report |
| **Level 2** | Stop at human approval | Native graph approval interrupt; no remediation execution or resume route |

The term self-healing refers to the hackathon challenge and investigation resilience. It does not imply that Sentinel automatically repairs a target application.

## System architecture

```mermaid
flowchart LR
    subgraph LAB["Controlled shipment lab"]
        OP["Operator-only fault lab"] --> PIPE["Producer / Transform / Storage"]
        PIPE --> T["Read-only telemetry"]
    end
    EXT["Authorized external application"] --> GET["Health URL + optional telemetry adapters"]

    T --> DET["Observe and detect"]
    GET --> DET
    subgraph SENTINEL["Sentinel · LangGraph state graph"]
        DET --> INV["Collect evidence"]
        INV -->|Read fails| RET["Bounded read retry"]
        RET --> INV
        INV --> RCA["Rank candidate causes"]
        RCA --> VER["Verify and consider counter-evidence"]
        VER -->|Insufficient evidence| ABS["Abstain"]
        VER -->|Supported diagnosis| PKG["Build approval package"]
        PKG --> GATE["Human approval gate — STOP"]
    end

    ABS --> REPORT["Console / report / evidence / audit"]
    GATE --> REPORT
    REPORT --> EXPORT["PDF / HTML / Markdown / JSON"]
    REPORT --> AI["Evidence-linked incident assistant"]
```

The diagram is a functional overview. The implemented graph contains additional nodes and conditional transitions. The fault operator is a separate lab service and is not an investigation tool. **No execution path leads from the approval package back to a target system.**

### Five core investigation responsibilities

| Functional role | Responsibility |
|---|---|
| **Detection** | Examine signals and distinguish persistent abnormalities from normal operation or transient noise. |
| **Investigation** | Collect permitted metrics, logs, traces, configuration, topology and change context; recover bounded evidence reads when possible. |
| **Diagnosis** | Rank supported hypotheses and identify the affected component and likely mechanism. |
| **Verification** | Check consistency, counter-evidence, coverage and uncertainty before accepting a diagnosis. |
| **Remediation recommendation** | Package a supported recommendation with risk, impact, validation and rollback for human review. |

The coordinator and recovery logic operate across these responsibilities. These are functional roles in an actual LangGraph.js state graph, not a claim that five independently trained LLMs are running. The default reasoning pathway is deterministic and evidence-bounded; Groq is optional.

## From incident to understandable report

The console includes application monitoring, pipeline overview, investigation, evidence explorer, approval package and incident history.

The report upgrade provides two complementary modes:

- **Simple Explanation:** what happened, where it occurred, what is known or unknown, potential impact, and next steps in accessible language.
- **Technical Investigation:** evidence, supported and competing explanations, confidence methodology, missing evidence, timeline, report metrics, available topology and investigation events.

The incident assistant answers questions using collected report evidence. It has a deterministic fallback; optional Groq can enrich the experience. It must not invent missing facts. Exports are available as PDF, HTML, Markdown and JSON, so engineers and stakeholders do not need to read raw JSON to understand an incident.

## Live demonstration

### The fault challenge

The primary demonstration uses synthetic shipment records flowing through a real, running local pipeline.

1. Run Sentinel and open the overview on a healthy pipeline.
2. Allow several observations and check the producer, transform and storage status.
3. Open the separate fault lab and select **Schema mismatch**.
4. Return to Sentinel and observe detection and the investigation workflow.
5. Inspect the root cause, confidence explanation, supporting evidence and audit timeline.
6. Open the approval package and inspect the proposed change, risks, impact, validation and rollback.
7. Download a human-readable report and demonstrate the incident assistant.
8. Trigger the investigation **Recovery drill** to show recovery from a failed evidence read.
9. Select **Unknown** and demonstrate abstention. Reset the lab to Healthy using the separate operator controls.

### Example incident: incompatible shipment contract

The supplied overview screenshot records a previously diagnosed schema incident with seven evidence sources and a displayed heuristic score of 100/100. At the time of that screenshot the current pipeline was healthy; the diagnosis is the most recent stored incident, not evidence of an active outage.

| Question | Example answer |
|---|---|
| What went wrong? | Producer and transform use incompatible shipment field contracts. |
| Where? | The producer-to-transform interface; downstream storage receives fewer valid records. |
| Why? | In the controlled scenario, the field mapping changes while the consumer still expects the previous contract. |
| What should change? | Restore compatibility or introduce a backward-compatible mapping. |
| What are the risks? | Disrupted healthy traffic, lost records or duplicate replay if the change is incorrect. |
| How to validate? | Reproduce in staging and check error counts, queue depth, output freshness, trace completion and record reconciliation. |
| How to roll back? | Preserve the previous approved configuration/version and plan a reversible revert if errors rise. |

**Confidence is a heuristic, not a calibrated probability or production accuracy percentage.** The displayed score belongs to this controlled scenario only.

### Independent application failure demonstration

Start the separate Inventory API demo in a second terminal. Connect its existing read-only endpoints using the Applications wizard, observe the healthy state, and then use its separate operator page to make the underlying inventory store unavailable. Observe the subsequent HTTP failure and correlated dependency evidence. If the evidence is sufficient, Sentinel prepares a recommendation and pauses at approval. If not, it abstains.

The operator, not Sentinel, may restore the demo store.

### Try another controlled scenario

| Fault lab mode | Expected evaluation behavior |
|---|---|
| Healthy | Normal; no remediation package required |
| Schema | Incompatible shipment field contract |
| Storage | Unavailable storage connection |
| Credential | Rejected ingestion credentials |
| Backlog | Transformation capacity saturation |
| Silent | Valid records discarded by a filter |
| Unknown | Insufficient evidence; no speculative remediation |
| Transient | Short-lived anomaly should not become a persistent incident |

These are supported controlled scenarios, not guarantees about arbitrary production anomalies.

## Quick start

**Prerequisites:** Node.js 22 LTS recommended, npm, and internet access for the initial dependency installation (or cached dependencies). The core investigation does not require Docker, hosted databases, a paid API or a LangSmith account.

```bash
git clone https://github.com/DINESHKUMARVR41/MESHFORGE-Sentinel.git
cd MESHFORGE-Sentinel/sentinel
npm ci
npm start
```

| Local service | Address |
|---|---|
| Sentinel console | [http://127.0.0.1:8780](http://127.0.0.1:8780) |
| Controlled pipeline telemetry | [http://127.0.0.1:8781](http://127.0.0.1:8781) |
| Independent fault lab | [http://127.0.0.1:8782](http://127.0.0.1:8782) |

Run the standalone Inventory application in another terminal from the repository root:

```bash
cd sentinel
npm run demo-app
```

| Independent demo service | Address |
|---|---|
| Inventory health endpoint | [http://127.0.0.1:8790/health](http://127.0.0.1:8790/health) |
| Inventory operator page | [http://127.0.0.1:8791](http://127.0.0.1:8791) |

Keep the local services on loopback. They are not an authenticated multi-user production deployment.

## Connect your own application

1. Open **Applications → Connect application**.
2. Enter a name and an existing authorized HTTP(S) GET endpoint. Local or deployed applications are supported by the onboarding workflow.
3. Choose a latency threshold appropriate for the service.
4. Optionally add existing Prometheus-compatible text metrics and structured JSON log and trace endpoints.
5. Confirm authorization, test the connection, and enable monitoring.

The console supports up to 12 application profiles and checks active applications approximately every ten seconds. Leave telemetry fields empty for basic availability monitoring.

| Data available | What Sentinel can establish |
|---|---|
| HTTP status and latency | Availability symptoms, persistent errors or slow responses |
| Metrics | Observable operational signals |
| Logs and traces | Correlated error context and failing service/dependency, where supported |
| Configuration, code or change context | Stronger evidence in the controlled lab or when explicitly available through supported connectors |
| Insufficient or contradictory evidence | An explicit uncertainty result, not a fabricated diagnosis |

**Prometheus:** supply an existing compatible metrics endpoint. **Loki and OpenTelemetry:** use the documented read-only adapters for supported evidence formats; this release does not directly query Loki or OTLP. See the [Sentinel documentation](sentinel/docs/) for integration guidance.

## Technology stack

| Layer | Technology |
|---|---|
| Workflow orchestration | LangGraph.js StateGraph, conditional edges and native approval interrupt |
| Application runtime | Node.js, JavaScript ES modules, HTTP services |
| Interface | HTML, CSS and JavaScript |
| Observability | Read-only HTTP, metrics exposition, structured JSON logs/traces and adapter guidance |
| Reasoning | Deterministic evidence rules and optional Groq advisory integration |
| Persistence | Local incident/evidence reports; in-process graph checkpoints in the current documented release |
| Verification | Node.js automated tests, controlled scenario evaluation, browser validation |

### Optional AI configuration

The default offline workflow needs no model API key. For optional Groq-assisted planning and advisory review, from `sentinel/`:

```powershell
Copy-Item .env.example .env
```

Set the documented configuration:

```dotenv
ENABLE_GROQ=0
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
```

Set `ENABLE_GROQ=1` only after supplying an authorized key and confirming model availability and account quotas. Keep keys local and never commit secrets. Optional read-only GitHub commit context is also documented in the Sentinel guide. Neither an external LLM nor repository access is required for the controlled offline demonstration.

## Verification and evaluation

| Reported result | Scope |
|---|---|
| **21 passed / 0 failed** | Latest report-upgrade developer test run |
| **0 vulnerabilities reported** | Latest developer run of `npm audit --omit=dev --audit-level=high` |
| **JavaScript syntax checks passed** | Latest developer validation |
| Browser validation | Controlled local diagnosis, external insufficient-evidence report, mode switching, evidence/timeline, assistant citations and telemetry guidance |
| Report exports | Developer-reported tests for PDF, HTML, Markdown and JSON |
| Read-only and approval protections | Developer-reported integration tests |
| External endpoint monitoring | Team-provided MarketMind and CargoProof screenshot showing actual HTTP observations |

The figures above are from the latest developer-reported validation and supplied demonstration screenshots, not an independent benchmark or a guarantee of future results. An earlier build reported a different test count; this README does not combine results from different versions. Re-run the commands on the exact submission commit:

```bash
cd sentinel
npm ci
npm test
npm run evaluate
npm audit --omit=dev --audit-level=high
```

Evaluation outputs are stored in [sentinel/evaluation/](sentinel/evaluation/). A production study of diagnosis accuracy, time saved, reliability across unfamiliar incidents, and mean time to resolution is future work; no production performance improvement is claimed.

## Safety, transparency and limitations

- Investigation connectors are bounded to configured, authorized read-only endpoints. Credentials in URLs and redirects are unsupported.
- Fault injection exists only in the separate controlled operator environment. Sentinel does not expose a remediation apply or graph resume endpoint.
- An approval package is a proposal; the human engineer retains authority over any external change.
- The checkpoint implementation documented by the current repository uses in-process MemorySaver. Persistent incident reports are distinct from durable graph checkpoints; automatic graph recovery after process restart is not claimed.
- Authentication/RBAC and production deployment hardening are not implemented for Sentinel.
- Local synthetic shipment data is not FedEx production data. The screenshot of external web applications proves endpoint observation only, not direct access to their private infrastructure.
- Confidence and severity are heuristic. Deep diagnosis depends on available evidence; unsupported causes may produce abstention.
- The latest reported browser and automated validation used the controlled local lab. Optional live Groq credentials and direct production observability-system behavior have not been verified.
- Connect only applications and data that you are authorized to monitor. Avoid confidential telemetry without appropriate access approval and review.

## Submission artifacts

| Deliverable | Location |
|---|---|
| Presentation | [IITM FedEx SMART Center Hackathon deck](https://docs.google.com/presentation/d/10ZDawfXCM2y8pxzsY069R3NXeT2A4qZx/edit?usp=sharing&ouid=101378371120300030451&rtpof=true&sd=true) |
| Source code | [Sentinel implementation](sentinel/) |
| Setup and live demo | [Sentinel README](sentinel/README.md), [Live demonstration](#live-demonstration) |
| Design document, workflow and usage declaration | [Sentinel documentation](sentinel/docs/) |
| Approval package examples | [approval_packages/](approval_packages/) |
| Investigation/audit traces | [reasoning_traces/](reasoning_traces/) |
| Evaluation evidence | [sentinel/evaluation/](sentinel/evaluation/) |
| Automated tests | [sentinel/test/](sentinel/test/) |

Investigation traces are audit events and evidence records, not private model chain-of-thought. The presentation is a team-provided link; the live demo is run locally following the instructions above.

## Repository layout

```text
.
├── sentinel/                 # Incident intelligence application
│   ├── docs/                 # Design, workflow, usage and integrations
│   ├── evaluation/           # Controlled evaluation artifacts
│   ├── public/               # Operations console
│   ├── scripts/              # Evaluation and demo utilities
│   └── test/                 # Automated tests
├── approval_packages/         # Example remediation approval artifacts
├── reasoning_traces/          # Example evidence and investigation audit events
├── docs/screenshots/          # Actual user-captured console screenshots
├── client/                    # Original React/Vite procurement UI (separate)
├── server/                    # Original Express procurement API (separate)
└── README.md
```

The original MESHFORGE procurement application remains in [client/](client/) and [server/](server/). It is independent of the Sentinel hackathon workflow and requires its own Supabase and Groq configuration. Running Sentinel does not require starting the procurement application.

## Future work

- Authorized pilot with production-grade telemetry, calibrated confidence and independent evaluation.
- Authentication, role-based access control, protected secrets and production security hardening.
- Durable graph state and recovery across restarts for the current release, without enabling remediation execution.
- Wider investigation signatures, connector validation and measured diagnosis quality on unfamiliar incidents.
- More comprehensive report analytics and controlled evaluation of time savings against a manual investigation baseline.

## Team and license

**CTRL+CODE** — Dinesh Kumar V R and Kajol K, Chennai Institute of Technology.

Built for the IITM FedEx SMART Center Hackathon, Self-Healing Platform challenge. The repository did not declare a reuse license when its README was reviewed; no open-source license is asserted here.

---

<div align="center">

**Observe → Investigate → Verify → Explain → Recommend → Stop**

**Evidence or abstention. Human authority, always.**

</div>
