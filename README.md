# MESHFORGE
### Fault-Tolerant Multi-Agent AI Orchestration Platform

MESHFORGE is an AI-powered multi-agent orchestration platform designed to coordinate specialized AI agents, manage complex workflows, facilitate agent-to-agent communication, and recover from execution failures while preserving completed work.

Instead of relying on a single AI response for an entire business problem, MESHFORGE divides tasks into specialized responsibilities and coordinates their execution through a centralized orchestration engine.

## Live Demo

**Frontend:** https://meshforge-frontend.onrender.com/

**Backend API:** https://meshforge-api-nh6c.onrender.com

## Problem Statement

Complex business workflows involve multiple interconnected responsibilities, such as supplier discovery, price analysis, logistics planning, and verification.

Traditional AI workflows can become difficult to manage when:
- A task requires multiple specialized responsibilities.
- Outputs from one stage must be passed to another.
- An individual execution step fails.
- Previously completed work needs to be preserved.
- The overall workflow needs visibility and monitoring.

MESHFORGE addresses these challenges through specialized AI agents, centralized orchestration, execution tracking, and a recovery mechanism.

## Our Solution

MESHFORGE provides a coordinated environment where:
1. Users submit complex business tasks.
2. The orchestration engine identifies suitable agents.
3. Specialized agents execute their assigned responsibilities.
4. Completed outputs are shared between agents.
5. Execution events and agent communications are recorded.
6. Failed assignments can be handled by a Recovery Specialist.
7. Previously completed outputs are preserved.
8. The platform produces a consolidated task result.

## Specialized AI Agents

MESHFORGE currently implements five specialized agents.

| Agent | Responsibility |
|---|---|
| Supplier Discovery Agent | Identifies potential alternative suppliers and generates supplier research recommendations. |
| Price Intelligence Agent | Analyzes pricing information and generates cost comparisons. |
| Logistics Planner Agent | Evaluates delivery options and logistics considerations. |
| Verification Agent | Reviews outputs and evaluates the consistency of recommendations. |
| Recovery Specialist Agent | Takes over unfinished responsibilities when an agent fails. |

Each agent has its own role, description, capabilities, and role-specific instructions.

The agents use a shared Groq-powered AI model with specialized prompts rather than five independently hosted AI models.

## Core Features

### 1. Multi-Agent Orchestration
- Automated task assignment based on agent capabilities.
- Role-specialized AI execution.
- Sequential workflow coordination.
- Centralized execution management.

### 2. Agent-to-Agent Communication
- Outputs are passed between agents.
- Handoffs are recorded.
- Previous execution results provide context for subsequent agents.
- Communication history is persisted.

### 3. Fault Tolerance and Recovery
- Failure detection during execution.
- Recovery Specialist assignment.
- Preservation of completed outputs.
- Continuation of unfinished responsibilities.
- Recovery event tracking.

### 4. Execution Monitoring
- Assignment status tracking.
- Agent execution records.
- Recovery timeline.
- Communication timeline.
- Task status monitoring.

### 5. Task History and Analytics
- Historical task records.
- Task status filtering.
- Searchable task history.
- Completion statistics.
- Budget overview.
- Execution analytics.

### 6. Authentication and Data Persistence
- Supabase authentication.
- Protected backend routes.
- Persistent task and agent information.
- Stored assignments, messages, and recovery events.

## System Architecture

```text
                 USER
                   |
                   v
           REACT FRONTEND
                   |
                   v
          NODE.JS + EXPRESS API
                   |
                   v
         TASK ORCHESTRATION ENGINE
                   |
          AGENT SELECTION
                   |
          +--------+--------+
          |        |        |
          v        v        v
       Supplier  Price   Logistics
       Discovery Intel   Planner
          |        |        |
          +--------+--------+
                   |
                   v
              Verification
                   |
           FAILURE DETECTED?
                   |
             +-----+-----+
             |           |
            YES          NO
             |           |
             v           |
        Recovery         |
        Specialist       |
             |           |
             +-----+-----+
                   |
                   v
           FINAL TASK RESULT
                   |
                   v
             SUPABASE DB
```

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React, Vite, JavaScript |
| UI | CSS, Lucide React |
| Backend | Node.js, Express.js |
| AI | Groq SDK |
| AI Model | openai/gpt-oss-20b |
| Database | Supabase |
| Authentication | Supabase Auth |
| Deployment | Render |

## How Agent Execution Works

1. A user creates a task with a title and description.
2. The backend identifies agents whose capabilities match the task.
3. Assignments are created and stored in Supabase.
4. The orchestration engine sends role-specific instructions and task context to the Groq model.
5. The agent generates its response.
6. Its output and execution status are stored.
7. Relevant outputs are passed to subsequent agents.
8. If an execution fails, the recovery mechanism attempts to complete the unfinished responsibility.
9. The final execution status and history are displayed in the dashboard.

## Recovery Demonstration

MESHFORGE includes a controlled failure simulation to demonstrate its recovery mechanism.

Example workflow:

- Supplier Discovery Agent completes its assignment.
- Price Intelligence Agent encounters a simulated timeout.
- The backend detects the failure.
- Recovery Specialist takes over the unfinished responsibility.
- Previously completed work is preserved and passed to the replacement.
- Logistics Planner and Verification continue their work.
- The overall task can reach completion.

This demonstrates the platform's ability to handle controlled execution failures without discarding completed outputs.

**Note:** The failure simulation is intentional and is used to demonstrate recovery behavior.

## Project Structure

```text
MESHFORGE/
|
|-- client/
|   |-- src/
|   |-- public/
|   |-- package.json
|   |-- vite.config.js
|   |
|-- server/
|   |-- index.js
|   |-- package.json
|   |
|-- README.md
```

## Local Installation and Setup

### Prerequisites
- Node.js
- npm
- Supabase project
- Groq API key

### 1. Clone the repository

```bash
git clone <YOUR_GITHUB_REPOSITORY_URL>
cd MESHFORGE
```

### 2. Configure the backend

```bash
cd server
npm install
```

Create a `.env` file inside the server directory:

```env
SUPABASE_URL=your_supabase_project_url
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key
GROQ_API_KEY=your_groq_api_key
```

Start the backend:

```bash
npm start
```

### 3. Configure the frontend

Open another terminal:

```bash
cd client
npm install
```

Create a `.env` file inside the client directory:

```env
VITE_API_URL=http://localhost:5000
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

Start the frontend:

```bash
npm run dev
```

Open the local Vite URL displayed in your terminal.

## Environment Variables

| Variable | Purpose |
|---|---|
| SUPABASE_URL | Supabase project connection |
| SUPABASE_SERVICE_ROLE_KEY | Backend database access |
| GROQ_API_KEY | Groq AI model access |
| VITE_API_URL | Backend API base URL |
| VITE_SUPABASE_URL | Frontend Supabase connection |
| VITE_SUPABASE_ANON_KEY | Supabase public client key |

**Security:** Never commit `.env` files or expose the Supabase service-role key in frontend code or public repositories.

## Current Implementation Scope

MESHFORGE currently provides:
- AI-powered role-specialized agents.
- Custom backend orchestration.
- Sequential task execution.
- Agent-to-agent handoffs.
- Persistent execution records.
- Controlled failure simulation.
- Recovery Specialist reassignment.
- Completed-output preservation.
- Task history and analytics.

Supplier recommendations, prices, and logistics information are currently AI-generated unless independently verified through external data sources.

Real supplier directory, live pricing, mapping, and shipping API integrations are planned enhancements.

## Future Enhancements

- Live supplier directory integrations.
- Real-time price intelligence.
- Mapping and shipping API integrations.
- Source-backed verification.
- More advanced agent retry and reassignment strategies.
- Expanded agent marketplace.
- Enhanced execution observability.
- More sophisticated multi-agent coordination.

## Project Vision

Our vision is to make complex AI workflows more coordinated, observable, and resilient.

MESHFORGE explores how specialized AI agents can collaborate through a centralized orchestration system while maintaining execution continuity when individual components fail.

---

**MESHFORGE — Building Resilient Multi-Agent AI Workflows.**

---

## MESHFORGE Sentinel — IITM FedEx incident intelligence extension

The original procurement workflow remains in `client/` and `server/`.
A new self-contained local incident investigation console is in `sentinel/`.
Sentinel now uses LangGraph.js (pinned in its lockfile). Install dependencies once using npm ci. No Docker, paid services, LangSmith account, or API key is required for its offline lab.

```powershell
cd sentinel
npm ci
npm start
```

Open [Sentinel](http://127.0.0.1:8780) and the separate [fault lab](http://127.0.0.1:8782).
The redesigned Sentinel console includes an external application onboarding wizard and five investigation workspaces, animated telemetry and execution views, searchable evidence and history, and a matching separate fault lab.
For no-code external application monitoring, open **Applications** inside Sentinel and use the connection wizard. See [external application guide](sentinel/docs/EXTERNAL_APPLICATIONS.md).
The original dashboard has a link to Sentinel (optional `VITE_SENTINEL_URL`);
its existing Supabase/Groq prerequisites are unchanged.

See [Sentinel README](sentinel/README.md), [design document](sentinel/docs/DESIGN_DOCUMENT.md),
[usage declaration](sentinel/docs/USAGE_DECLARATION.md),
and [test report](sentinel/evaluation/test-results.txt).
