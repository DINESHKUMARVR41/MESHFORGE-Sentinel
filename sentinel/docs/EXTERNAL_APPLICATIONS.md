# Connecting external applications (no target-side code changes)

## Quick start

1. From the repository root run `cd sentinel`, `npm ci`, `npm start`.
2. Open http://127.0.0.1:8780/#apps and choose **Connect application**.
3. Enter a name and an existing **read-only GET** health URL or a landing page you own/are authorized to monitor (example: `http://127.0.0.1:5000/health`).
4. Optionally enter URLs of existing Prometheus text exposition, structured JSON logs and traces. Leave blank if unavailable. Set a latency threshold. Confirm authorization and click **Test connection**.
5. If the target responds, click **Connect & monitor**. Up to 12 profiles are supported. Monitoring begins immediately and repeats roughly every 10 seconds while enabled. Pause/resume controls stop/start Sentinel polling only, not the target. A test can show HTTP 5xx while still proving connectivity.
6. An investigation opens after two consistent abnormal observations. Manual investigation evaluates the latest observed probe and prior probe. Open Workspace to read reports, evidence, audit events, native LangGraph pause, and recommendation if justified. Download report, trace, and approval as JSON.

No code change is necessary for URL health monitoring if the application has a safe existing GET endpoint. Deep root cause diagnosis requires suitable telemetry that the application already exposes or an authorized adapter/observability setup. A bare URL does not expose private logs, infrastructure, or source code. No credentials, token query strings, or authenticated provider-specific connectors are supported in this build. GitHub and the existing shipment-specific workflow remain separate.

## Worked demo: independent Inventory API

From the same `sentinel` directory, in a separate terminal:

```bash
npm run demo-app
```

This starts a small standalone inventory application on port 8790 and its separate operator control page at http://127.0.0.1:8791. The application reads actual inventory records from a temporary JSON file. No Sentinel SDK or special agent is embedded in the target. Its ordinary health, metrics and logs endpoints are:

- http://127.0.0.1:8790/health
- http://127.0.0.1:8790/metrics
- http://127.0.0.1:8790/logs
- http://127.0.0.1:8790/inventory

In Applications → Connect application, click **Use local demo endpoint**, authorize, test and connect. Let healthy telemetry appear. Open the operator page and choose Make inventory store unavailable. The independent operator renames the inventory file; the application now really returns HTTP 503 at /inventory and /health and records an error. After two consistent probes, Sentinel reads the structured error metadata and reports a supported dependency failure. It stops at the native approval interrupt. The operator can restore the file to demonstrate recovery. Sentinel never changes the file or calls the operator endpoint. The demo is synthetic, not a production deployment.

## Connector contracts and evidence limits

- Health: HTTP status, network error, elapsed time. JSON health may expose `status`, `healthy`, `ok`, `ready` or a map named `checks`, `dependencies`, `components`. Common healthy/unhealthy status values are normalized. HTML bodies are not saved. Probe measures elapsed request duration, not internal service latency.
- Metrics: standard Prometheus text exposition. A bounded subset of numeric metrics (up, process_, http_, nodejs_, app_, application_, request_, requests_, error_, errors_, db_, database_, queue_, inventory_) is captured as context; metric labels are omitted. This is not a PromQL or Prometheus server query connector.
- Logs and traces: existing JSON arrays or JSON object with corresponding list or events list. Normalizes timestamp/time/observedAt, service/component/name, code/errorCode, level/severity and status only. Timestamp is needed for cross-evidence correlation. Raw log messages, headers, trace bodies and credentials are not persisted. Generic format only; Loki, Jaeger and OpenTelemetry Collector adapters are not included.
- Diagnosis: repeated HTTP 429 confirms observed rate limiting, not the quota source. A reported dependency failure requires two consecutive health observations naming the same failed dependency and recent structured error metadata with matching service, failure indicator, timestamp and code. Other persistent symptoms (500, unreachable, timeout, 401/403, latency) abstain rather than invent a cause. If multiple dependencies are corroborated, abstain. The confidence score is heuristic, not a probability.
- LangGraph: observe, optional collect_context (one read retry on transport failure), diagnose, verify, package, native approval_gate interrupt. Graph state checkpoints are in-process only. Profiles and reports are saved separately under `sentinel/data/applications/`. Approval packages have risks, impact, validation, rollback and references. No target-side write or remediation API.

## Security boundary
Only explicitly configured HTTP(S) GET URLs are requested. No redirects, credentials, URL query strings or fragments, known action/control paths or Sentinel/operator ports. Metadata, link-local and special network addresses are blocked; private-address DNS names are rejected except localhost; authorized numeric private IPs can be supplied. DNS is resolved and pinned for each request. Request timeout and body-size cap are enforced. The built-in lab and independent sample operator remain separate. Profile changes and JSON report persistence are local control-plane operations. If a target's GET has side effects it is unsuitable; only connect known safe endpoints. Run loopback-only. Production deployment needs authentication, tenant isolation, approved egress policy, secrets management and source-enforced read-only credentials. No cloud credentials, arbitrary shell commands, execution tools or write connectors are present.

## Existing applications
For MARKETMIND, CargoProof, or another owned service, enter its actual reachable read-only GET URL in the wizard. If its deployed backend exposes health/log/metric/trace endpoints, enter those too. If it doesn't, only availability, status and latency monitoring is possible without instrumentation. Those projects' live deployments have not been tested or modified by this release.
