# MESHFORGE Sentinel
A local, CPU-only incident intelligence extension of the original MESHFORGE procurement application. The investigator monitors a **running, controlled shipment pipeline**; shipments and faults are synthetic, while telemetry comes from actual execution of the pipeline. It does not make external production changes.

## Start (Windows / macOS / Linux)
Install Node.js 22 LTS or newer from https://nodejs.org/ (the original project uses Node.js too). Open VS Code in the extracted repository. In PowerShell:
```powershell
cd sentinel
npm ci
npm start
```
The first npm ci requires access to the npm registry (or a populated npm cache). No Docker, paid service, LangSmith account, or API key is required. Open http://127.0.0.1:8780 for the console and http://127.0.0.1:8782 for the independent lab. Port 8781 exposes GET-only telemetry. All three bind to loopback; do not expose the lab or console to the public internet.

## LangGraph.js orchestration
The investigation is executed by a compiled @langchain/langgraph 1.8.2 StateGraph, not a mock or a graph visualization over the old sequential coordinator. Named graph nodes share a serializable investigation state. Conditional edges retry failed reads, reject non-incidents, abstain when evidence is insufficient or inconsistent, and route supported diagnoses to the native interrupt() approval gate. MemorySaver checkpoints preserve state across graph steps within the current investigation. Each report records actual visited nodes, checkpoint count, graph status, interrupt payload and pending nodes; the console and audit export expose them. See [generated graph](docs/WORKFLOW.mmd).

Checkpoints are in-process only: they are not restart-durable, and the graph instance is scoped to a single investigation. Reports and evidence are saved to disk separately. There is deliberately no resume or remediation execution endpoint, and even an internal resume would only terminate the graph. The optional Groq planner/review remains independent of the graph and was not live-tested. Offline signatures remain deterministic and bounded.

## Plug-and-play external applications
Open **Applications** at http://127.0.0.1:8780/#apps. Add a name and an authorized read-only HTTP(S) URL, optionally add existing metrics/log/trace URLs, test and connect. The external workflow uses a separate LangGraph graph and conservatively abstains when evidence is inadequate. Run `npm run demo-app` in another terminal to try the independent Inventory API without coding. [Integration guide](docs/EXTERNAL_APPLICATIONS.md).

## Redesigned operations console
The Sentinel frontend now provides separate Overview, Investigation, Evidence Explorer, Approval Package and Incident History workspaces, with accessible navigation, responsive layout, live canvas charts (selectable 12/24/40-tick window and hover values), evidence search and detail drawers, audit filters, reports and export links. UI motion follows real telemetry and audit events, with reduced-motion support; no animated fake results. The independent fault lab has a matching design, live state and controls. Both remain separate loopback services. The original procurement client is unchanged.

## Human-readable incident reports
Open an investigation and scroll to **Human-readable incident report**. **Simple Explanation** summarizes the observed behavior, component scope, preliminary severity, confidence, impact limits and next steps. **Technical Investigation** exposes the actual workflow timeline, topology when supplied, measured metric/latency samples, hypothesis checks, evidence details and workflow/approval state. Switch modes at any time.

The report links download PDF, HTML, Markdown or the full JSON record. The incident assistant answers from that report and cites only its evidence IDs. It works deterministically without a model key. If `ENABLE_GROQ=1` and `GROQ_API_KEY` are set, the assistant may use Groq for an advisory answer; connected-application report summaries and normalized evidence are then sent to the configured provider. Do not opt in for sensitive data without authorization. Failed provider calls fall back to a deterministic response and disclose that fallback.

Severity is a preliminary rule-based triage label, confidence is heuristic, and both are explicitly explained in the report. An endpoint-only signal remains an availability observation, not an internal root-cause diagnosis. The LangGraph workflow still interrupts at human approval; there is no report action to resume the graph or execute a recommendation.

## Demo walkthrough
1. Start on Healthy, allow 3 ticks or more. Press Investigate now; no incident and no approval package should appear.
2. Open Fault lab, choose Schema. The operator changes the synthetic producer field. Watch the throughput fall.
3. Sentinel automatically opens an incident when persistent abnormal metrics are observed. It retrieves the source logs, traces, operating configuration, changes, topology and code excerpts. Compare the supported and unsupported hypotheses.
4. Open **Human-readable incident report**. Compare Simple Explanation and Technical Investigation, inspect evidence and the actual agent timeline, ask the assistant a question, and download PDF/HTML/Markdown/JSON. Review the proposed change, risks, validation, rollback, and AWAITING_HUMAN_APPROVAL state. No execution button or remediation endpoint exists.
5. Press Recovery drill while an incident is active. This deliberately interrupts the first log retrieval inside the investigation worker; Recovery Specialist retries via the same read-only connector, retaining earlier evidence.
6. Repeat Storage, Credential, Backlog, and Silent scenarios. Unknown demonstrates abstention. Transient demonstrates rejection of a short drop. Healthy resets the lab (operator only).
7. Run `npm test` to reproduce the integration suite. Run `node scripts/generate-evaluation.mjs` to regenerate controlled evidence, audit summaries and packages. No private model chain-of-thought is collected.

## Optional AI and external API configuration (all optional)
### Groq
The default offline path uses deterministic multi-agent evidence reasoning, anomaly rules and a baseline z-score; it is not a local LLM. For actual LLM planning and review, optionally create a free account at https://console.groq.com/keys and generate an API key. Follow https://console.groq.com/docs/quickstart and check account plan/limits at https://console.groq.com/docs/rate-limits. Choose Free plan, do not enable billing or a paid plan. Availability and free usage are subject to provider quotas and policies.
```powershell
Copy-Item .env.example .env
notepad .env
```
Set `ENABLE_GROQ=1`, `GROQ_API_KEY=your_key`, and keep or replace `GROQ_MODEL=openai/gpt-oss-20b` with a model available on your free account. Restart npm start. Set ENABLE_GROQ=0 for guaranteed no external LLM charges. The provider receives summarized synthetic metrics and check outcomes, not raw log contents, credentials or secrets. The AI can choose the order of six allowlisted read tools; all remaining tools are still checked. Its advisory review cannot change cause, confidence, evidence or the approval gate. On timeout, invalid output, HTTP 429 or provider error, offline fallback is used. Do not enable this for sensitive real platform evidence without permission.

### GitHub (optional commit history)
For public repos no key is required. In sentinel/.env set `GITHUB_REPO=kajolkcse2025-debug/MESHFORGE`. For higher rate limits or private repo access, create a fine-grained PAT in GitHub Settings > Developer settings > Personal access tokens > Fine-grained tokens; restrict to the selected repository and Contents: Read-only (metadata read is implicit). Set `GITHUB_TOKEN=your_token`. Docs: https://docs.github.com/en/rest/repos/contents. This connector retrieves up to five commits via GET only. Commit context is advisory because source repo commits are not automatically proof of a lab or production deployment. No token is mandatory. Live GitHub request was not tested in this environment.

### Prometheus-compatible metrics
GET http://127.0.0.1:8781/metrics for text exposition of current gauges. A separately installed free Prometheus server can scrape it with the included optional config, but is not required. There is no hosted monitoring subscription. Sentinel's native JSON telemetry and trace IDs are separate from OpenTelemetry (no collector/SDK is bundled).

### Incident report assistant
The assistant is deterministic and report-grounded by default; no key is required. The optional Groq path is controlled by the same `ENABLE_GROQ=1` and `GROQ_API_KEY` opt-in. For connected applications it sends only the bounded human-readable report context and normalized evidence summaries, not raw log bodies or credentials. These summaries can still disclose operational details. A provider response is advisory, evidence IDs are checked against the report, provider failures are disclosed, and deterministic fallback remains available.

### Original procurement workflow (optional)
This remains the pre-existing React/Express/Supabase/Groq application. A navigation link, correction to the example key name, and an optional untested fresh database schema were added. For a fresh Supabase Free project, open https://supabase.com/dashboard, create a Free project, run server/supabase_schema.sql in SQL Editor, copy Project URL and server-only service-role/secret key from Settings > API Keys, and use a publishable/anon key on the frontend. See https://supabase.com/docs/guides/getting-started/api-keys. Use the same Groq Free account key. Existing deployments should retain their existing database and config; do not run a new schema blindly against them. The original app was not end-to-end re-tested and is not needed for Sentinel.
```powershell
# From repository root, separate terminals:
cd server
Copy-Item .env.example .env
# edit .env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GROQ_API_KEY
npm ci
npm start
# New terminal from project root
cd client
# create .env with VITE_API_URL=http://localhost:5000, VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY
# optional VITE_SENTINEL_URL=http://127.0.0.1:8780
npm ci
npm run dev
```
Do not commit keys. The original cloud app may be limited by external free quotas. A secret/service-role key belongs only on the original backend, never in Sentinel or the frontend.

## Scope and limitations
- Supported diagnoses use observable signatures and evidence checks; unexpected/ambiguous incidents abstain. This is not universal autonomous root cause analysis and the heuristic score is not statistically calibrated.
- The lab is two distinct HTTP listeners in one lab process. The control listener is outside the investigator's allowlist. It models storage and credentials locally; it is not FedEx production infrastructure or a live production database.
- A real platform must supply the documented telemetry contract (see design document) via an authorized read-only gateway. Configure TELEMETRY_BASE only to a trusted origin. No generic cloud integrations, actual code change deployment, or automated corrective action is included.
- Approval packages are recommendations, require engineer review, and have no apply action. Local report digests detect content changes when independently checked; they are not signatures or immutable storage.
- Optional Groq and GitHub live calls have not been verified with real credentials. All included test and evaluation results ran offline.
