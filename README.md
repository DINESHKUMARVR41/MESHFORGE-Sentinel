# MESHFORGE Sentinel

**A multi-agent orchestration project with a local, read-only incident investigation lab.**

MESHFORGE brings together two distinct applications:

- **MESHFORGE Procurement** — a React and Express application for coordinating supplier discovery, price analysis, logistics planning, verification, and recovery.
- **Sentinel** — a standalone incident intelligence console that investigates a controlled shipment pipeline or connects to an explicitly authorized application's existing read-only HTTP endpoints.

Sentinel is the quickest way to explore the repository: it runs locally, works offline, and needs no API key, Docker, hosted database, or LangSmith account.

> **Scope:** Sentinel is an engineering demonstration, not a production incident-management service. Its lab data is synthetic, its diagnoses are bounded and heuristic, and it does not apply remediations.

---

## Get started with Sentinel

### Requirements

- Node.js 22 LTS recommended (Node.js 20 or newer is declared by the Sentinel package).
- npm.
- Internet access for the initial dependency install, unless the packages are already cached.

### Run the local lab

From a terminal at the repository root:

```bash
cd sentinel
npm ci
npm start
```

Open the console at **http://127.0.0.1:8780**. The starter command launches the local console, the synthetic shipment pipeline, and its independent fault lab:

| Local service | Address | Purpose |
|---|---|---|
| Sentinel console | http://127.0.0.1:8780 | Investigations, evidence, external application connections, and reports |
| Telemetry API | http://127.0.0.1:8781 | Read-only telemetry exposed by the synthetic pipeline |
| Fault lab | http://127.0.0.1:8782 | Operator-controlled synthetic scenarios; separate from the investigator |

These listeners bind to loopback. Keep them local; do not expose the lab or console directly to the public internet.

### Try an investigation

1. Open the console and let the healthy synthetic pipeline produce several observations.
2. Open the **Fault lab** at `http://127.0.0.1:8782` and select a controlled scenario.
3. Watch Sentinel collect evidence and display its investigation status.
4. Inspect the evidence, audit history, and any generated approval recommendation.
5. Try **Unknown** or **Transient** to see how Sentinel abstains or rejects a short-lived signal.

For a step-by-step walkthrough and scenario details, see the [Sentinel guide](sentinel/README.md).

### Run the tests

In the `sentinel/` directory:

```bash
npm test
```

Regenerate the controlled evaluation artifacts with:

```bash
npm run evaluate
```

The test and evaluation scenarios are local and synthetic; they are not a benchmark of real production incidents.

---

## Sentinel capabilities

### Local incident investigation

- Monitors a controlled shipment-processing pipeline and detects persistent abnormal signals.
- Uses a compiled **LangGraph.js** state graph to coordinate evidence collection, competing hypotheses, counter-evidence, verification, and approval gating.
- Collects read-only metrics, logs, traces, configuration, changes, topology, and selected code context.
- Preserves evidence and audit events in local JSON reports.
- Generates a human-readable report with simple and technical views, an evidence-linked assistant, dependency and metrics visualizations, and PDF, HTML, Markdown, and JSON exports.
- Includes a recovery drill that interrupts an evidence read and exercises a bounded retry while retaining previously collected evidence.
- Abstains when evidence is unavailable, contradictory, insufficient, or inconsistent with a supported diagnosis.

### Connect an existing application

Sentinel can monitor an application through its **Applications** workspace without installing an SDK in the target application:

1. Open **Applications** in the console.
2. Add a name and a safe, authorized HTTP(S) GET endpoint.
3. Optionally provide existing Prometheus-compatible metrics and structured JSON log or trace endpoints.
4. Test the connection, then connect to begin local monitoring.

An application does not need to be modified for basic endpoint availability checks. Deeper investigation depends on telemetry the application already exposes; a health URL alone does not provide private logs, infrastructure, or source-code context. The onboarding flow supports up to 12 profiles and checks approximately every 10 seconds while monitoring is enabled.

For setup examples, supported evidence formats, and the precise diagnosis limits, see the [external application guide](sentinel/docs/EXTERNAL_APPLICATIONS.md).

### Try the independent Inventory API demo

The optional demo is a separate sample application; it is not embedded in or controlled by Sentinel. In another terminal, from `sentinel/`:

```bash
npm run demo-app
```

The demo API uses temporary local JSON storage and serves its own operator page at `http://127.0.0.1:8791`. Follow the [worked example](sentinel/docs/EXTERNAL_APPLICATIONS.md#worked-demo-independent-inventory-api) to connect its read-only endpoints and observe a controlled dependency failure.

---

## How Sentinel is structured

```mermaid
flowchart LR
    subgraph LocalLab["Local synthetic lab"]
        Operator["Fault lab<br/>operator controls"]
        Pipeline["Shipment pipeline"]
        Telemetry["Read-only telemetry"]
        Operator --> Pipeline --> Telemetry
    end

    subgraph Investigator["Sentinel investigator"]
        Detect["Detect signal"]
        Collect["Collect bounded evidence"]
        Compare["Compare hypotheses<br/>and counter-evidence"]
        Verify["Verify or abstain"]
        Gate["Approval recommendation<br/>and stop"]
        Detect --> Collect --> Compare --> Verify --> Gate
    end

    Telemetry --> Detect
    Target["Authorized external application<br/>optional GET endpoints"] --> Detect
    Investigator --> Console["Local console,<br/>audit, and reports"]
```

The local scenario is synthetic and separate from any connected external application. External endpoints are contacted only after the user configures them. Sentinel has no remediation or target-side execution endpoint.

### Investigation graph and state

The investigator uses a compiled LangGraph.js state graph with named nodes and conditional routes. It records the nodes visited and graph status in its reports. **MemorySaver checkpoints exist only in process**: they are not durable across restarts, and this release does not provide a resume API. Reports and evidence are saved separately under `sentinel/data/`.

The diagnosis logic is deliberately conservative. Its confidence score is a heuristic, not a calibrated probability. A recommendation is an approval package for human review, not an instruction that Sentinel can apply.

---

## Optional integrations

Sentinel works in offline mode by default. Optional integrations can be enabled in `sentinel/.env`; copy the example file first:

```bash
cd sentinel
cp .env.example .env
```

On Windows PowerShell, use `Copy-Item .env.example .env`. Edit the file locally and restart Sentinel after changing settings.

| Setting | Purpose |
|---|---|
| `ENABLE_GROQ` | Set to `1` to opt in to optional Groq planning and advisory review. Defaults to offline behavior. |
| `GROQ_API_KEY` | Groq API key, required only when enabling the optional Groq integration. |
| `GROQ_MODEL` | Optional model override; defaults to `openai/gpt-oss-20b`. The model must be available to your account. |
| `GITHUB_REPO` | Optional `owner/repository` for read-only public commit context. |
| `GITHUB_TOKEN` | Optional fine-grained token for higher API limits or private-repository access; grant only the needed read permission. |
| `TELEMETRY_BASE` | Optional base URL for an administrator-configured, trusted telemetry source. |
| `SENTINEL_PORT` | Console port; defaults to `8780`. |
| `TELEMETRY_PORT` | Local telemetry port; defaults to `8781`. |
| `OPERATOR_PORT` | Local fault-lab port; defaults to `8782`. |

When Groq is enabled, Sentinel sends summarized synthetic metrics and check outcomes for planning or advisory review. It does not send raw log contents, credentials, or secrets. Provider calls can incur usage under your account and are subject to provider availability and limits. Leave `ENABLE_GROQ=0` for the offline path.

The optional GitHub connector reads a bounded list of commits for context; commit history is not proof of a deployment. Optional live integrations have not been independently verified with real user credentials.

---

## Security and operational boundaries

- The built-in services bind to loopback by default. They are a local demonstration, not an authenticated multi-user deployment.
- Sentinel's investigation connectors use configured read-only HTTP(S) endpoints. Requests are restricted and bounded; credentials in URLs and redirects are not supported.
- Only connect to endpoints you own or are explicitly authorized to monitor, and only if their GET requests are safe and side-effect-free.
- Sentinel does not include shell execution, arbitrary command tools, target-side writes, or a remediation apply endpoint.
- An approval package is a recommendation for an engineer to review. It is not executed by the application.
- External telemetry can contain sensitive operational information. Do not connect real or confidential systems without the data owner's approval and an appropriate security review.
- The lab models synthetic shipment behavior; it is not FedEx production infrastructure or a live production database.
- Review the detailed [security boundary and evidence limitations](sentinel/docs/EXTERNAL_APPLICATIONS.md#security-boundary) before connecting an external service.

---

## MESHFORGE Procurement application

The original procurement workflow is maintained in `client/` (React/Vite) and `server/` (Express). It coordinates specialized supplier discovery, price intelligence, logistics, verification, and recovery agents. It uses Supabase for authentication and persistence and Groq for model calls.

The procurement application is **separate from Sentinel** and requires its own Supabase project and Groq API key. It is not needed to run the Sentinel lab.

### Local setup

1. Create a Supabase project and configure the database schema as described below.
2. Configure and start the backend in one terminal:

   ```bash
   cd server
   npm ci
   ```

   Create `server/.env` using `server/.env.example` as a reference:

   ```env
   PORT=5000
   SUPABASE_URL=your_supabase_project_url
   SUPABASE_SERVICE_ROLE_KEY=your_server_only_supabase_key
   GROQ_API_KEY=your_groq_api_key
   ```

   Start the API:

   ```bash
   npm start
   ```

3. In a second terminal, configure and start the frontend:

   ```bash
   cd client
   npm ci
   ```

   Create `client/.env`:

   ```env
   VITE_API_URL=http://localhost:5000
   VITE_SUPABASE_URL=your_supabase_project_url
   VITE_SUPABASE_ANON_KEY=your_supabase_publishable_or_anon_key
   VITE_SENTINEL_URL=http://127.0.0.1:8780
   ```

   `VITE_SENTINEL_URL` is optional and is only used for the Sentinel navigation link. Start Vite:

   ```bash
   npm run dev
   ```

   Open the local URL printed by Vite.

4. To run Sentinel alongside the procurement app, start it separately by following [Get started with Sentinel](#get-started-with-sentinel).

### Supabase schema setup

For a **new Supabase project only**, review and run [`server/supabase_schema.sql`](server/supabase_schema.sql) in the Supabase SQL Editor. Do not run it blindly against an existing project. The backend expects the schema and tables used by the procurement application.

### Procurement environment variables

| Variable | Location | Purpose |
|---|---|---|
| `PORT` | `server/.env` | Express API port; defaults to `5000`. |
| `SUPABASE_URL` | `server/.env` and `client/.env` | Supabase project URL. |
| `SUPABASE_SERVICE_ROLE_KEY` | `server/.env` only | Server-side Supabase access. Never expose it to Vite or commit it. |
| `GROQ_API_KEY` | `server/.env` | API key for the procurement agents. |
| `VITE_API_URL` | `client/.env` | Express API base URL. |
| `VITE_SUPABASE_ANON_KEY` | `client/.env` | Public Supabase client key; configure access policies appropriately. |
| `VITE_SENTINEL_URL` | `client/.env` | Optional Sentinel console URL for the dashboard link. |

The deployed procurement demo links below are the original hosted application; hosted availability and external service quotas may change.

- **Frontend:** [meshforge-frontend.onrender.com](https://meshforge-frontend.onrender.com/)
- **Backend API:** [meshforge-api-nh6c.onrender.com](https://meshforge-api-nh6c.onrender.com)

---

## Repository layout

```text
.
├── client/                    # React + Vite procurement dashboard
├── server/                    # Express API, Supabase schema, and env example
├── sentinel/                  # Standalone local incident intelligence lab
│   ├── docs/                  # Design, safety, and external-application guides
│   ├── evaluation/            # Controlled scenarios and generated test artifacts
│   ├── public/                # Sentinel console assets
│   ├── scripts/               # Evaluation and independent demo utilities
│   └── test/                  # Sentinel automated tests
├── approval_packages/         # Example synthetic approval packages
├── reasoning_traces/          # Example synthetic investigation traces
├── docs/                      # Additional project documentation
└── README.md
```

---

## Development checks

Run Sentinel's automated suite:

```bash
cd sentinel
npm test
```

Build and lint the procurement frontend:

```bash
cd client
npm ci
npm run lint
npm run build
```

The repository does not currently define a root-level package script or a CI status badge. Run checks from the package directory indicated above.

---

## Documentation

- [Sentinel setup and walkthrough](sentinel/README.md)
- [External application onboarding and supported evidence](sentinel/docs/EXTERNAL_APPLICATIONS.md)
- [Sentinel design document](sentinel/docs/DESIGN_DOCUMENT.md)
- [Usage declaration](sentinel/docs/USAGE_DECLARATION.md)
- [Generated workflow diagram](sentinel/docs/WORKFLOW.mmd)
- [Controlled evaluation results](sentinel/evaluation/test-results.txt)

---

## License

No license file is currently included. Until a license is added, the project is not granted an open-source reuse license.
