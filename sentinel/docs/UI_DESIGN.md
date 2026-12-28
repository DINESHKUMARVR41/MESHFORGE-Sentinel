# Sentinel operations console — UI redesign

The interface is a local-first operational console with five hash-routed workspaces, a responsive sidebar, deliberate typography and a charcoal/lime visual system. No additional client runtime dependency, paid service, image CDN, or bundler is required.

- Overview: actual metric counters, sparklines, responsive canvas series toggles and 12/24/40-tick windows, pointer inspection, service topology and recent audit events.
- Investigation: LangGraph stages derived from real audit events and recorded visited nodes, conditional recovery status, confidence heuristic and competing-hypothesis checks.
- Evidence: report-scoped searchable source list, accessible native dialog with full payload and SHA-256 digest, clipboard actions.
- Approval: recommendation, impact, risks, validation and rollback, evidence references and JSON export. No apply/resume action.
- History: searchable persisted reports and report selection; return to most recent report.
- Separate lab: eight operator-only scenarios, active selection, live counters, asynchronous scenario submission. Its UI is served on the independent operator listener.
- Motion: route entrances, staggered cards, metric-change animation, flow connector pulses, control micro-interactions, audit-entry animation, drawer transitions. Reduced-motion system preference disables the animations.

Both pages use the existing local HTTP APIs. The investigator and its read-only tool gateway are unchanged. Only the lab HTML/static asset serving and the lab state response's console link are changed on the platform side. The separate original procurement app is unchanged.

## Reproduce the demo
Run `cd sentinel`, `npm ci`, `npm start` from the project root. Open http://127.0.0.1:8780 and http://127.0.0.1:8782. Select Schema mismatch in the lab; wait for automatic detection. Inspect Investigation, use Recovery drill, filter the audit events by Recovery, inspect logs in Evidence Explorer, download the approval package, open a historical report and return to latest. Select Unknown failure to verify abstention and select Healthy to reset the platform.
