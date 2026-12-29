

import { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Boxes,
  CheckCircle2,
  Clock3,
  GitBranch,
  LayoutDashboard,
  LoaderCircle,
  Lock,
  Mail,
  MessageSquare,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Truck,
  XCircle,
  Zap
} from "lucide-react";
import { createClient } from "@supabase/supabase-js";
import "./App.css";

const API = (
  import.meta.env.VITE_API_URL || "http://localhost:5000"
).replace(/\/$/, "");

const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY
);

const defaultCapabilityOptions = [
  { value: "supplier_discovery", label: "Supplier Discovery" },
  { value: "price_analysis", label: "Price Analysis" },
  { value: "logistics", label: "Logistics Planning" },
  { value: "verification", label: "Verification" }
];

function formatCapabilityLabel(value) {
  return value
    .replaceAll("_", " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

const agentIcons = {
  "Supplier Discovery Agent": Boxes,
  "Price Intelligence Agent": Activity,
  "Logistics Planner Agent": Truck,
  "Verification Agent": ShieldCheck,
  "Recovery Specialist Agent": Zap
};

function formatDate(value) {
  if (!value) return "Not recorded";

  return new Date(value).toLocaleString("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  });
}

async function fetchDashboardData(authHeaders, signal) {
  const [agentResponse, taskResponse] = await Promise.all([
    fetch(`${API}/api/agents`, { headers: authHeaders, signal }),
    fetch(`${API}/api/tasks`, { headers: authHeaders, signal })
  ]);
  const [agentData, taskData] = await Promise.all([
    agentResponse.json(),
    taskResponse.json()
  ]);

  if (!agentResponse.ok) {
    throw new Error(agentData.error || "Could not load agents.");
  }

  if (!taskResponse.ok) {
    throw new Error(taskData.error || "Could not load tasks.");
  }

  return {
    agents: Array.isArray(agentData) ? agentData : agentData.agents || [],
    tasks: Array.isArray(taskData) ? taskData : taskData.tasks || []
  };
}

async function fetchTaskData(taskId, authHeaders, signal) {
  const response = await fetch(`${API}/api/tasks/${taskId}`, {
    headers: authHeaders,
    signal
  });
  const data = await response.json();

  if (!response.ok) {
    throw new Error(data.error || "Could not load task details.");
  }

  return data;
}

function getActivityInfo(event) {
  const content = event.content || {};

  switch (event.message_type) {
    case "execution_started":
      return {
        title: "Task execution started",
        description: content.message || "Agent execution started.",
        status: "running",
        icon: Play
      };

    case "agent_started":
      return {
        title: `${content.agent_name || "Agent"} started`,
        description: `Assigned role: ${content.role || "Processing"}`,
        status: "running",
        icon: Bot
      };

    case "agent_completed":
      return {
        title: `${content.agent_name || "Agent"} completed`,
        description: `Successfully completed: ${content.role || "Assigned responsibility"}`,
        status: "completed",
        icon: CheckCircle2
      };

    case "agent_failed":
      return {
        title: `${content.agent_name || "Agent"} failed`,
        description: content.reason || "Agent execution failed.",
        status: "failed",
        icon: XCircle
      };

    case "replacement_assigned":
      return {
        title: "Recovery handoff initiated",
        description: `${content.failed_agent || "Failed agent"} → ${content.replacement_agent || "Replacement agent"} took over ${content.recovered_role || "the unfinished role"}.`,
        status: "recovered",
        icon: GitBranch
      };

    case "recovery_completed":
      return {
        title: "Agent recovery completed",
        description: `${content.replacement_agent || "Replacement agent"} recovered the failed responsibility. ${content.preserved_outputs ?? 0} previous outputs were preserved.`,
        status: "completed",
        icon: ShieldCheck
      };

    case "task_completed":
      return {
        title: "Task completed",
        description: content.message || "All assigned responsibilities have finished.",
        status: "completed",
        icon: CheckCircle2
      };

    default:
      return null;
  }
}

function formatHandoffOutput(output) {
  if (!output) return "No shared output recorded.";

  if (typeof output === "string") return output;

  try {
    return JSON.stringify(output, null, 2);
  } catch {
    return "Shared output available.";
  }
}

/* =====================================================
   MAIN APPLICATION
===================================================== */

function App() {
  const [session, setSession] = useState(null);
  const [checkingSession, setCheckingSession] = useState(true);

  useEffect(() => {
    let mounted = true;

    async function restoreSession() {
      const { data, error } = await supabase.auth.getSession();

      if (mounted) {
        if (error) {
          console.error("Session restore error:", error.message);
        }

        setSession(data?.session || null);
        setCheckingSession(false);
      }
    }

    restoreSession();

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
      setCheckingSession(false);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  async function handleLogout() {
    const { error } = await supabase.auth.signOut();

    if (error) {
      alert(error.message);
    }
  }

  if (checkingSession) {
    return (
      <div className="auth-loading">
        <LoaderCircle className="spin" size={25} />
        <p>Loading MESHFORGE...</p>
      </div>
    );
  }

  return session ? (
    <Dashboard session={session} onLogout={handleLogout} />
  ) : (
    <AuthPage />
  );
}

/* =====================================================
   LANDING PAGE + AUTHENTICATION
===================================================== */

function AuthPage() {
  const [mode, setMode] = useState("landing");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  function changeMode(nextMode) {
    setMode(nextMode);
    setError("");
    setMessage("");
  }

  async function handleSubmit(event) {
    event.preventDefault();

    setLoading(true);
    setError("");
    setMessage("");

    try {
      if (mode === "signup") {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              full_name: name
            }
          }
        });

        if (error) throw error;

        if (data.session) {
          setMessage("Your account has been created successfully.");
        } else {
          setMessage(
            "Account created! Please check your email to confirm your account before signing in."
          );
          setMode("login");
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email,
          password
        });

        if (error) throw error;
      }
    } catch (err) {
      setError(err.message || "Authentication failed.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="auth-page">
      <nav className="auth-nav">
        <div className="auth-brand">
          <div className="auth-brand-icon">
            <GitBranch size={23} />
          </div>
          <span>MESHFORGE</span>
        </div>

        {mode === "landing" ? (
          <button
            className="auth-nav-button"
            onClick={() => changeMode("login")}
          >
            Sign in
          </button>
        ) : (
          <button
            className="auth-nav-button"
            onClick={() => changeMode("landing")}
          >
            Back to home
          </button>
        )}
      </nav>

      {mode === "landing" ? (
        <section className="auth-hero">
          <div className="auth-eyebrow">
            <Sparkles size={15} />
            THE AUTONOMOUS AGENT ECONOMY
          </div>

          <h1>
            Intelligent agents.
            <br />
            <span>One collaborative network.</span>
          </h1>

          <p>
            Bring specialized AI agents together to solve complex tasks,
            coordinate responsibilities, and recover from execution failures.
          </p>

          <div className="auth-actions">
            <button onClick={() => changeMode("signup")}>
              Get started <ArrowRight size={17} />
            </button>

            <button
              className="auth-secondary-button"
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>
          </div>

          <div className="auth-features">
            <div>
              <strong>01</strong>
              <span>Agent collaboration</span>
            </div>
            <div>
              <strong>02</strong>
              <span>Intelligent delegation</span>
            </div>
            <div>
              <strong>03</strong>
              <span>Failure recovery</span>
            </div>
          </div>

          <div className="auth-decoration">
            <div className="auth-decoration-orbit orbit-a"></div>
            <div className="auth-decoration-orbit orbit-b"></div>
            <div className="auth-decoration-center">
              <GitBranch size={35} />
            </div>
            <span className="auth-decoration-node node-a">
              <Bot size={21} />
            </span>
            <span className="auth-decoration-node node-b">
              <Zap size={21} />
            </span>
            <span className="auth-decoration-node node-c">
              <ShieldCheck size={21} />
            </span>
          </div>
        </section>
      ) : (
        <section className="auth-card">
          <div className="auth-card-icon">
            <GitBranch size={27} />
          </div>

          <span className="auth-eyebrow">YOUR AGENT WORKSPACE</span>

          <h1>
            {mode === "signup"
              ? "Create your account"
              : "Welcome back"}
          </h1>

          <p>
            {mode === "signup"
              ? "Join the MESHFORGE collaboration network."
              : "Sign in to access your agent workspace."}
          </p>

          <form onSubmit={handleSubmit}>
            {mode === "signup" && (
              <label className="auth-field">
                Full name
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Your name"
                  required
                />
              </label>
            )}

            <label className="auth-field">
              Email address
              <div className="auth-input">
                <Mail size={17} />
                <input
                  type="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="you@example.com"
                  required
                />
              </div>
            </label>

            <label className="auth-field">
              Password
              <div className="auth-input">
                <Lock size={17} />
                <input
                  type="password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </div>
            </label>

            {error && (
              <div className="auth-error">
                <AlertTriangle size={16} />
                {error}
              </div>
            )}

            {message && (
              <div className="auth-message">
                <CheckCircle2 size={16} />
                {message}
              </div>
            )}

            <button
              type="submit"
              className="auth-submit"
              disabled={loading}
            >
              {loading
                ? "Please wait..."
                : mode === "signup"
                  ? "Create account"
                  : "Sign in"}

              {!loading && <ArrowRight size={17} />}
            </button>
          </form>

          <div className="auth-switch">
            {mode === "signup"
              ? "Already have an account?"
              : "New to MESHFORGE?"}

            <button
              onClick={() =>
                changeMode(mode === "signup" ? "login" : "signup")
              }
            >
              {mode === "signup" ? "Sign in" : "Create account"}
            </button>
          </div>
        </section>
      )}
    </main>
  );
}

/* =====================================================
   AUTHENTICATED DASHBOARD
===================================================== */

function Dashboard({ session, onLogout }) {
  const [agents, setAgents] = useState([]);
  const [tasks, setTasks] = useState([]);
  const taskDetailController = useRef(null);
  const [historySearch, setHistorySearch] = useState("");
const [historyFilter, setHistoryFilter] = useState("all");

  const availableCapabilityOptions = [
    ...defaultCapabilityOptions,
    ...Array.from(
      new Set(
        agents
          .filter(
            (agent) => agent.name !== "Recovery Specialist Agent"
          )
          .flatMap((agent) => agent.capabilities || [])
      )
    )
      .filter(
        (capability) =>
          !defaultCapabilityOptions.some(
            (option) => option.value === capability
          )
      )
      .map((capability) => ({
        value: capability,
        label: formatCapabilityLabel(capability)
      }))
  ];

  const [selectedTaskId, setSelectedTaskId] = useState("");
  const [taskDetail, setTaskDetail] = useState(null);

  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [executing, setExecuting] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [lastMatches, setLastMatches] = useState([]);
  const [demoFailure, setDemoFailure] = useState(false);

  const [form, setForm] = useState({
    title: "",
    description: "",
    budget: "50000",
    capabilities: [
      "supplier_discovery",
      "price_analysis",
      "logistics",
      "verification"
    ]
  });

  const authHeaders = {
    Authorization: `Bearer ${session.access_token}`
  };

  async function loadTaskDetail(taskId) {
    taskDetailController.current?.abort();

    if (!taskId) {
      taskDetailController.current = null;
      setTaskDetail(null);
      setDetailLoading(false);
      return;
    }

    const controller = new AbortController();
    taskDetailController.current = controller;
    setDetailLoading(true);

    try {
      const detail = await fetchTaskData(
        taskId,
        authHeaders,
        controller.signal
      );

      if (!controller.signal.aborted) {
        setTaskDetail(detail);
      }
    } catch (err) {
      if (!controller.signal.aborted) {
        setError(err.message);
      }
    } finally {
      if (taskDetailController.current === controller) {
        taskDetailController.current = null;
        setDetailLoading(false);
      }
    }
  }

  async function loadDashboard() {
    setLoading(true);
    setError("");

    try {
      const { agents: nextAgents, tasks: nextTasks } =
        await fetchDashboardData(authHeaders);

      setAgents(nextAgents);
      setTasks(nextTasks);

      const selectedStillExists = nextTasks.some(
        (task) => task.id === selectedTaskId
      );

      const nextSelectedId = selectedStillExists
        ? selectedTaskId
        : nextTasks[0]?.id || "";

      setSelectedTaskId(nextSelectedId);

      if (nextSelectedId) {
        await loadTaskDetail(nextSelectedId);
      } else {
        setTaskDetail(null);
      }
    } catch (err) {
      setError(err.message || "Unable to connect to the backend.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const initialAuthHeaders = {
      Authorization: `Bearer ${session.access_token}`
    };

    async function initializeDashboard() {
      try {
        const { agents: nextAgents, tasks: nextTasks } =
          await fetchDashboardData(initialAuthHeaders, controller.signal);

        setAgents(nextAgents);
        setTasks(nextTasks);

        const nextSelectedId = nextTasks[0]?.id || "";
        setSelectedTaskId(nextSelectedId);

        if (nextSelectedId) {
          setTaskDetail(
            await fetchTaskData(
              nextSelectedId,
              initialAuthHeaders,
              controller.signal
            )
          );
        } else {
          setTaskDetail(null);
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setError(err.message || "Unable to connect to the backend.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void initializeDashboard();
    return () => {
      controller.abort();
      taskDetailController.current?.abort();
    };
  }, [session.access_token]);

  function updateField(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value
    }));
  }

  function toggleCapability(value) {
    setForm((previous) => ({
      ...previous,
      capabilities: previous.capabilities.includes(value)
        ? previous.capabilities.filter((item) => item !== value)
        : [...previous.capabilities, value]
    }));
  }

  async function createTask(event) {
    event.preventDefault();

    setCreating(true);
    setError("");
    setSuccess("");
    setLastMatches([]);

    try {
      let description = form.description.trim();

      if (demoFailure) {
        description += "\n\n[simulate-failure]";
      }

      const response = await fetch(`${API}/api/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders
        },
        body: JSON.stringify({
          title: form.title,
          description,
          category: "supply_chain",
          required_capabilities: form.capabilities,
          budget: Number(form.budget)
        })
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Task creation failed.");
      }

      setSuccess("Task created and matching agents assigned.");
      setLastMatches(data.matches || []);

      setForm({
        title: "",
        description: "",
        budget: "50000",
        capabilities: [
          "supplier_discovery",
          "price_analysis",
          "logistics",
          "verification"
        ]
      });

      setDemoFailure(false);

      await loadDashboard();

      if (data.task?.id) {
        setSelectedTaskId(data.task.id);
        await loadTaskDetail(data.task.id);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  }

  async function executeTask(taskId) {
    if (!taskId || executing) return;

    setExecuting(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API}/api/tasks/${taskId}/execute`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...authHeaders
        }
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Task execution failed.");
      }

      setSuccess(
        data.recovery_events?.length
          ? "Execution completed. Agent recovery was recorded."
          : "Task execution completed successfully."
      );

      await loadTaskDetail(taskId);
      await loadDashboard();
    } catch (err) {
      setError(err.message);
      await loadTaskDetail(taskId);
    } finally {
      setExecuting(false);
    }
  }

  async function selectTask(taskId) {
    setSelectedTaskId(taskId);
    setError("");
    await loadTaskDetail(taskId);
  }

  const availableAgents = agents.filter(
    (agent) => agent.status === "available"
  ).length;

  const completedTasks = tasks.filter(
    (task) => task.status === "completed"
  ).length;
  const failedTasks = tasks.filter(
  (task) => task.status === "failed"
).length;

const runningTasks = tasks.filter(
  (task) => task.status === "running"
).length;

const totalBudget = tasks.reduce(
  (sum, task) => sum + Number(task.budget || 0),
  0
);

const completionRate = tasks.length
  ? Math.round((completedTasks / tasks.length) * 100)
  : 0;

const filteredTasks = tasks.filter((task) => {
  const matchesSearch = task.title
    ?.toLowerCase()
    .includes(historySearch.toLowerCase());

  const matchesStatus =
    historyFilter === "all" || task.status === historyFilter;

  return matchesSearch && matchesStatus;
});

  const assignments = taskDetail?.assignments || [];
  const recoveries = taskDetail?.recovery_events || [];
  const agentMessages = taskDetail?.agent_messages || [];

  const handoffEvents = agentMessages
    .filter((event) => event.message_type === "agent_handoff")
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() -
        new Date(b.created_at).getTime()
    );

  function getHandoffAgentName(agentId, fallback) {
    const assignment = assignments.find(
      (item) => item.agent_id === agentId
    );

    return assignment?.agent?.name || fallback || "Unknown Agent";
  }

  const activityEvents = agentMessages
    .map((event) => ({
      ...event,
      activity: getActivityInfo(event)
    }))
    .filter((event) => event.activity)
    .sort(
      (a, b) =>
        new Date(a.created_at).getTime() -
        new Date(b.created_at).getTime()
    );

  const preservedCount = recoveries.reduce((total, event) => {
    return total + (
      event.preserved_work?.completed_outputs?.length || 0
    );
  }, 0);

  const canExecute =
    taskDetail &&
    ["matched", "open"].includes(taskDetail.status) &&
    assignments.length > 0;

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <GitBranch size={23} />
          </div>
          <div>
            <h2>MESHFORGE</h2>
            <span>Autonomous Agent Economy</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>
        

        <a className="nav-item active" href="#overview">
          <LayoutDashboard size={18} />
          Overview
        </a>

        <a className="nav-item" href="#marketplace">
          <Bot size={18} />
          Agent Marketplace
        </a>

        <a className="nav-item" href="#orchestration">
          <GitBranch size={18} />
          Task Orchestration
        </a>

        <a className="nav-item" href="#execution">
          <Activity size={18} />
          Execution Monitor
        </a>
        <a className="nav-item" href="#history">
  <Clock3 size={18} />
  Task History
</a>
<a className="nav-item" href="#analytics">
  <Activity size={18} />
  Analytics
</a>

        <a className="nav-item" href={import.meta.env.VITE_SENTINEL_URL || "http://127.0.0.1:8780"} target="_blank" rel="noopener noreferrer"><Activity size={18} /> Incident Intelligence</a>

        <div className="sidebar-bottom">
          <div className="connection-indicator">
            <span className="online-dot"></span>
            Backend connected
          </div>
          <p>Built for autonomous collaboration.</p>
          <span className="version">MESHFORGE v1.1</span>
        </div>
      </aside>

      <main className="main-content" id="overview">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Workspace / Overview</span>
            <h1>Agent Command Center</h1>
            <small className="signed-in-user">
              Signed in as {session.user.email}
            </small>
          </div>

          <div className="topbar-actions">
            <button
              className="refresh-button"
              onClick={loadDashboard}
              disabled={loading}
            >
              <RefreshCw size={16} />
              Refresh
            </button>

            <button className="refresh-button" onClick={onLogout}>
              Sign out
            </button>
          </div>
        </header>

        <section className="welcome-section">
          <div>
            <div className="eyebrow">
              <Sparkles size={14} />
              THE AUTONOMOUS AGENT ECONOMY
            </div>
            <h2>Build. Connect. Orchestrate.</h2>
            <p>
              Bring specialized AI agents together to solve complex tasks
              through intelligent collaboration and failure recovery.
            </p>
          </div>

          <div className="welcome-graphic">
            <div className="orbit orbit-one"></div>
            <div className="orbit orbit-two"></div>
            <div className="orbit-core">
              <GitBranch size={35} />
            </div>
            <span className="orbit-node node-one"><Bot /></span>
            <span className="orbit-node node-two"><Zap /></span>
            <span className="orbit-node node-three"><ShieldCheck /></span>
          </div>
        </section>

        {error && (
          <div className="alert error-alert">
            <AlertTriangle size={18} />
            <span>{error}</span>
          </div>
        )}

        <section className="stats-grid">
          <div className="stat-card">
            <div className="stat-icon purple"><Bot /></div>
            <div>
              <span>Total Agents</span>
              <h3>{loading ? "..." : agents.length}</h3>
              <small>Registered in marketplace</small>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon green"><Activity /></div>
            <div>
              <span>Available Agents</span>
              <h3>{loading ? "..." : availableAgents}</h3>
              <small>Ready for assignment</small>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon blue"><GitBranch /></div>
            <div>
              <span>Total Tasks</span>
              <h3>{loading ? "..." : tasks.length}</h3>
              <small>Stored in Supabase</small>
            </div>
          </div>

          <div className="stat-card">
            <div className="stat-icon orange"><CheckCircle2 /></div>
            <div>
              <span>Completed Tasks</span>
              <h3>{loading ? "..." : completedTasks}</h3>
              <small>Successfully completed</small>
            </div>
          </div>
        </section>

        <section className="section-block" id="marketplace">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">DISCOVER YOUR WORKFORCE</span>
              <h2>Agent Marketplace</h2>
              <p>Specialized agents registered in your network.</p>
            </div>
            <span className="count-pill">{agents.length} agents</span>
          </div>

          {loading ? (
            <div className="empty-state">Loading agents...</div>
          ) : (
            <div className="agent-grid">
              {agents.map((agent) => {
                const Icon = agentIcons[agent.name] || Bot;

                return (
                  <article className="agent-card" key={agent.id}>
                    <div className="agent-card-top">
                      <div className="agent-icon">
                        <Icon size={22} />
                      </div>
                      <span className={`status ${agent.status}`}>
                        <span className="status-dot"></span>
                        {agent.status}
                      </span>
                    </div>

                    <h3>{agent.name}</h3>
                    <span className="agent-role">{agent.role}</span>
                    <p>{agent.description}</p>

                    <div className="capability-list">
                      {(agent.capabilities || []).map((capability) => (
                        <span key={capability}>
                          {capability.replaceAll("_", " ")}
                        </span>
                      ))}
                    </div>

                    <div className="agent-footer">
                      <span>Protocol</span>
                      <strong>{agent.protocol || "internal"}</strong>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="orchestration-section" id="orchestration">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">INTELLIGENT DELEGATION</span>
              <h2>Create a Collaborative Task</h2>
              <p>Describe a challenge and let MESHFORGE find matching agents.</p>
            </div>
            <div className="orchestration-icon">
              <Sparkles size={23} />
            </div>
          </div>

          <form className="task-form" onSubmit={createTask}>
            <div className="form-group">
              <label>Task title</label>
              <input
                name="title"
                value={form.title}
                onChange={updateField}
                placeholder="e.g. Find alternative electronics suppliers"
                required
              />
            </div>

            <div className="form-group">
              <label>Describe your challenge</label>
              <textarea
                name="description"
                value={form.description}
                onChange={updateField}
                placeholder="Explain what you want the agents to accomplish..."
                rows="4"
                required
              />
            </div>

            <div className="form-group">
              <label>Research budget (₹)</label>
              <input
                name="budget"
                type="number"
                min="0"
                value={form.budget}
                onChange={updateField}
                required
              />
            </div>

            <div className="form-group">
              <label>Required agent capabilities</label>
              <div className="capability-options">
                {availableCapabilityOptions.map((option) => (
                  <label className="capability-option" key={option.value}>
                    <input
                      type="checkbox"
                      checked={form.capabilities.includes(option.value)}
                      onChange={() => toggleCapability(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </div>
            </div>

            <label className="demo-toggle">
              <input
                type="checkbox"
                checked={demoFailure}
                onChange={(event) => setDemoFailure(event.target.checked)}
              />
              <span>
                <strong>Enable recovery demonstration</strong>
                <small>
                  Inject a controlled failure into the Price Intelligence Agent.
                </small>
              </span>
            </label>

            <button
              type="submit"
              className="create-button"
              disabled={creating || form.capabilities.length === 0}
            >
              {creating ? (
                <>
                  <LoaderCircle size={17} className="spin" />
                  Matching agents...
                </>
              ) : (
                <>
                  <Plus size={18} />
                  Create Task & Find Agents
                </>
              )}
            </button>
          </form>

          {success && (
            <div className="alert success-alert">
              <CheckCircle2 size={18} />
              {success}
            </div>
          )}

          {lastMatches.length > 0 && (
            <div className="match-results">
              <h3>
                <Sparkles size={18} />
                Matched Agents
              </h3>

              {lastMatches.map((match) => (
                <div className="match-row" key={match.id}>
                  <div>
                    <strong>{match.name}</strong>
                    <span>
                      {(match.matched_capabilities || [])
                        .map((item) => item.replaceAll("_", " "))
                        .join(", ")}
                    </span>
                  </div>
                  <span className="match-score">
                    {match.match_score}% match
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="monitor-section" id="execution">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">ORCHESTRATION INTELLIGENCE</span>
              <h2>Execution Monitor</h2>
              <p>Inspect persisted agent assignments and recovery records.</p>
            </div>
            <Activity size={23} />
          </div>
        

          <div className="monitor-layout">
            <div className="monitor-task-list">
              <h3>Task History</h3>

              {tasks.length === 0 ? (
                <div className="empty-state">No tasks available.</div>
              ) : (
                tasks.map((task) => (
                  <button
                    type="button"
                    key={task.id}
                    className={`monitor-task ${
                      selectedTaskId === task.id ? "selected" : ""
                    }`}
                    onClick={() => selectTask(task.id)}
                  >
                    <span className="monitor-task-title">{task.title}</span>
                    <span className={`task-status ${task.status}`}>
                      {task.status}
                    </span>
                  </button>
                ))
              )}
            </div>

            <div className="monitor-detail">
              {detailLoading ? (
                <div className="empty-state">
                  <LoaderCircle className="spin" size={20} />
                  Loading execution record...
                </div>
              ) : !taskDetail ? (
                <div className="empty-state">
                  Select a task to inspect its execution.
                </div>
              ) : (
                <>
                  <div className="monitor-detail-header">
                    <div>
                      <span className="section-eyebrow">SELECTED TASK</span>
                      <h3>{taskDetail.title}</h3>
                      <p>{taskDetail.description}</p>
                    </div>
                    <span className={`task-status ${taskDetail.status}`}>
                      {taskDetail.status}
                    </span>
                  </div>

                  <div className="monitor-metrics">
                    <div>
                      <strong>{assignments.length}</strong>
                      <span>Assignments</span>
                    </div>
                    <div>
                      <strong>{recoveries.length}</strong>
                      <span>Recoveries</span>
                    </div>
                    <div>
                      <strong>{preservedCount}</strong>
                      <span>Preserved outputs</span>
                    </div>
                  </div>

                  {canExecute && (
                    <button
                      className="execute-button"
                      onClick={() => executeTask(taskDetail.id)}
                      disabled={executing}
                    >
                      {executing ? (
                        <>
                          <LoaderCircle size={17} className="spin" />
                          Executing agents...
                        </>
                      ) : (
                        <>
                          <Play size={17} />
                          Execute Task
                        </>
                      )}
                    </button>
                  )}

                  <div className="execution-flow">
                    <h4>Agent Execution Record</h4>

                    {assignments.length === 0 ? (
                      <div className="empty-state">
                        No agent assignments found for this task.
                      </div>
                    ) : (
                      assignments.map((assignment) => {
                        const agent = assignment.agent || {};
                        const Icon = agentIcons[agent.name] || Bot;

                        return (
                          <div
                            className="execution-agent"
                            key={assignment.id}
                          >
                            <div className="execution-agent-icon">
                              <Icon size={19} />
                            </div>

                            <div className="execution-agent-info">
                              <strong>{agent.name || "Unknown agent"}</strong>
                              <span>
                                {assignment.assigned_role || agent.role}
                              </span>
                              {assignment.error_message && (
                                <small className="execution-error">
                                  {assignment.error_message}
                                </small>
                              )}
                            </div>

                            <span
                              className={`execution-status ${assignment.status}`}
                            >
                              {assignment.status === "completed" && (
                                <CheckCircle2 size={14} />
                              )}
                              {assignment.status === "failed" && (
                                <XCircle size={14} />
                              )}
                              {assignment.status === "running" && (
                                <LoaderCircle size={14} />
                              )}
                              {assignment.status}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="recovery-panel">
                    <div className="recovery-heading">
                      <div>
                        <span className="section-eyebrow">FAULT TOLERANCE</span>
                        <h4>Recovery Timeline</h4>
                      </div>
                      <span className="recovery-count">
                        {recoveries.length} event(s)
                      </span>
                    </div>

                    {recoveries.length === 0 ? (
                      <div className="no-recovery">
                        <ShieldCheck size={22} />
                        <div>
                          <strong>No recovery events recorded</strong>
                          <span>
                            A recovery event will appear here if an agent fails
                            and a replacement completes its assignment.
                          </span>
                        </div>
                      </div>
                    ) : (
                      recoveries.map((event) => {
                        const failedAgent = assignments.find(
                          (item) => item.agent_id === event.failed_agent_id
                        )?.agent?.name || "Failed agent";

                        const replacementAgent = assignments.find(
                          (item) => item.agent_id === event.replacement_agent_id
                        )?.agent?.name || "Replacement agent";

                        const preserved =
                          event.preserved_work?.completed_outputs || [];

                        return (
                          <div className="recovery-event" key={event.id}>
                            <div className="recovery-event-top">
                              <span className="recovery-success">
                                <CheckCircle2 size={15} />
                                RECOVERED
                              </span>
                              <small>{formatDate(event.created_at)}</small>
                            </div>

                            <div className="recovery-handoff">
                              <div className="recovery-person failed">
                                <XCircle size={17} />
                                <div>
                                  <small>Failed agent</small>
                                  <strong>{failedAgent}</strong>
                                </div>
                              </div>

                              <ArrowRight size={20} />

                              <div className="recovery-person replacement">
                                <Zap size={17} />
                                <div>
                                  <small>Replacement</small>
                                  <strong>{replacementAgent}</strong>
                                </div>
                              </div>
                            </div>

                            <div className="recovery-reason">
                              <strong>Failure reason</strong>
                              <span>{event.reason}</span>
                            </div>

                            <div className="preserved-work">
                              <CheckCircle2 size={16} />
                              {preserved.length} completed output(s) preserved
                              and passed to the replacement.
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>

                  {/* AGENT COMMUNICATION TIMELINE */}
                  <div className="recovery-panel communication-panel">
                    <div className="recovery-heading">
                      <div>
                        <span className="section-eyebrow">
                          AUTONOMOUS COLLABORATION
                        </span>
                        <h4>
                          <MessageSquare
                            size={18}
                            style={{
                              display: "inline",
                              verticalAlign: "middle",
                              marginRight: 7
                            }}
                          />
                          Agent Communication Timeline
                        </h4>
                        <p>Actual agent handoffs recorded in Supabase.</p>
                      </div>

                      <span className="recovery-count">
                        {handoffEvents.length} handoffs
                      </span>
                    </div>

                    {handoffEvents.length === 0 ? (
                      <div className="no-recovery">
                        <MessageSquare size={22} />
                        <div>
                          <strong>No agent handoffs recorded</strong>
                          <span>
                            Execute a task with multiple agents to see their
                            communication here.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="activity-event-list">
                        {handoffEvents.map((event, index) => {
                          const content = event.content || {};

                          const sender = getHandoffAgentName(
                            event.from_agent_id,
                            content.from_agent
                          );

                          const receiver = getHandoffAgentName(
                            event.to_agent_id,
                            content.to_agent
                          );

                          return (
                            <div className="recovery-event" key={event.id}>
                              <div className="recovery-event-top">
                                <span className="recovery-success">
                                  <CheckCircle2 size={15} />
                                  HANDOFF #{index + 1}
                                </span>
                                <small>{formatDate(event.created_at)}</small>
                              </div>

                              <div className="recovery-handoff">
                                <div className="recovery-person replacement">
                                  <Bot size={18} />
                                  <div>
                                    <small>Sender</small>
                                    <strong>{sender}</strong>
                                  </div>
                                </div>

                                <ArrowRight size={22} />

                                <div className="recovery-person replacement">
                                  <Bot size={18} />
                                  <div>
                                    <small>Receiver</small>
                                    <strong>{receiver}</strong>
                                  </div>
                                </div>
                              </div>

                              <div className="recovery-reason">
                                <strong>Message</strong>
                                <span>
                                  {content.message ||
                                    "Agent shared its completed output with the next agent."}
                                </span>
                              </div>

                              <details className="handoff-output">
                                <summary>View shared agent output</summary>
                                <pre>
                                  {formatHandoffOutput(content.shared_output)}
                                </pre>
                              </details>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* AGENT ACTIVITY FEED */}
                  <div className="recovery-panel activity-feed-panel">
                    <div className="recovery-heading">
                      <div>
                        <span className="section-eyebrow">
                          LIVE EXECUTION HISTORY
                        </span>
                        <h4>
                          <MessageSquare
                            size={18}
                            style={{
                              display: "inline",
                              verticalAlign: "middle",
                              marginRight: 7
                            }}
                          />
                          Agent Activity Feed
                        </h4>
                        <p>Recorded events retrieved from the database.</p>
                      </div>

                      <span className="recovery-count">
                        {activityEvents.length} events
                      </span>
                    </div>

                    {activityEvents.length === 0 ? (
                      <div className="no-recovery">
                        <Activity size={22} />
                        <div>
                          <strong>No activity recorded yet</strong>
                          <span>
                            Agent execution events will appear here after
                            the task starts.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <div className="activity-event-list">
                        {activityEvents.map((event) => {
                          const Icon = event.activity.icon;

                          return (
                            <div
                              className="execution-agent activity-event"
                              key={event.id}
                            >
                              <div className="execution-agent-icon">
                                <Icon size={19} />
                              </div>

                              <div className="execution-agent-info">
                                <strong>{event.activity.title}</strong>
                                <span>{event.activity.description}</span>
                                <small>
                                  <Clock3
                                    size={12}
                                    style={{
                                      display: "inline",
                                      verticalAlign: "middle",
                                      marginRight: 4
                                    }}
                                  />
                                  {formatDate(event.created_at)}
                                </small>
                              </div>

                              <span
                                className={`execution-status ${event.activity.status}`}
                              >
                                {event.activity.status === "failed" ? (
                                  <XCircle size={14} />
                                ) : event.activity.status === "completed" ||
                                  event.activity.status === "recovered" ? (
                                  <CheckCircle2 size={14} />
                                ) : (
                                  <Activity size={14} />
                                )}
                                {event.activity.status}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="task-meta">
                    <span>
                      <Clock3 size={14} />
                      Created: {formatDate(taskDetail.created_at)}
                    </span>
                    <span>
                      Budget: ₹
                      {Number(taskDetail.budget || 0).toLocaleString("en-IN")}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>

        <section className="section-block tasks-section" id="tasks">
          <div className="section-heading">
            <div>
              <span className="section-eyebrow">RECENT ACTIVITY</span>
              <h2>Recent Tasks</h2>
              <p>Tasks currently recorded in your database.</p>
            </div>
            <Clock3 size={22} />
          </div>

          {tasks.length === 0 ? (
            <div className="empty-state">
              No tasks yet. Create your first collaborative task above.
            </div>
          ) : (
            <div className="task-list">
              {tasks.slice(0, 6).map((task) => (
                <button
                  type="button"
                  className="task-row"
                  key={task.id}
                  onClick={() => selectTask(task.id)}
                >
                  <div className="task-row-icon">
                    <GitBranch size={19} />
                  </div>
                  <div className="task-info">
                    <strong>{task.title}</strong>
                    <span>{task.description}</span>
                  </div>
                  <span className={`task-status ${task.status}`}>
                    {task.status}
                  </span>
                  <span className="task-budget">
                    ₹{Number(task.budget || 0).toLocaleString("en-IN")}
                  </span>
                </button>
              ))}
            </div>
          )}
        </section>

<section className="section-block" id="history">
  <div className="section-heading">
    <div>
      <span className="section-eyebrow">YOUR EXECUTION RECORDS</span>
      <h2>Task History</h2>
      <p>Search and review all your previous tasks.</p>
    </div>
    <Clock3 size={22} />
  </div>

  <div className="task-form">
    <input
      value={historySearch}
      onChange={(e) => setHistorySearch(e.target.value)}
      placeholder="Search tasks by title..."
    />

    <select
      value={historyFilter}
      onChange={(e) => setHistoryFilter(e.target.value)}
    >
      <option value="all">All tasks</option>
      <option value="completed">Completed</option>
      <option value="failed">Failed</option>
      <option value="running">Running</option>
      <option value="matched">Matched</option>
      <option value="open">Open</option>
    </select>
  </div>

  <div className="task-list">
    {filteredTasks.length === 0 ? (
      <div className="empty-state">No matching tasks found.</div>
    ) : (
      filteredTasks.map((task) => (
        <button
          type="button"
          className="task-row"
          key={task.id}
          onClick={() => {
            selectTask(task.id);
            document.getElementById("execution")?.scrollIntoView({
              behavior: "smooth"
            });
          }}
        >
          <div className="task-row-icon">
            <GitBranch size={19} />
          </div>

          <div className="task-info">
            <strong>{task.title}</strong>
            <span>{formatDate(task.created_at)}</span>
          </div>

          <span className={`task-status ${task.status}`}>
            {task.status}
          </span>

          <span className="task-budget">
            ₹{Number(task.budget || 0).toLocaleString("en-IN")}
          </span>
        </button>
      ))
    )}
  </div>
</section>

<section className="section-block" id="analytics">
  <div className="section-heading">
    <div>
      <span className="section-eyebrow">PERFORMANCE INSIGHTS</span>
      <h2>Analytics Dashboard</h2>
      <p>A summary of your agent orchestration activity.</p>
    </div>
    <Activity size={22} />
  </div>

  <div className="stats-grid">
    <div className="stat-card">
      <div className="stat-icon blue"><GitBranch /></div>
      <div>
        <span>Total Tasks</span>
        <h3>{tasks.length}</h3>
        <small>All recorded tasks</small>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon green"><CheckCircle2 /></div>
      <div>
        <span>Completion Rate</span>
        <h3>{completionRate}%</h3>
        <small>{completedTasks} completed</small>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon orange"><AlertTriangle /></div>
      <div>
        <span>Failed Tasks</span>
        <h3>{failedTasks}</h3>
        <small>Recorded failures</small>
      </div>
    </div>

    <div className="stat-card">
      <div className="stat-icon purple"><Clock3 /></div>
      <div>
        <span>Running Tasks</span>
        <h3>{runningTasks}</h3>
        <small>Currently running</small>
      </div>
    </div>
  </div>

  <div className="monitor-layout">
    <div className="monitor-detail">
      <h3>Task Status Distribution</h3>

      {[
        { label: "Completed", count: completedTasks },
        { label: "Failed", count: failedTasks },
        { label: "Running", count: runningTasks },
        {
          label: "Other",
          count: tasks.length - completedTasks - failedTasks - runningTasks
        }
      ].map((item) => (
        <div key={item.label} style={{ margin: "18px 0" }}>
          <div style={{
            display: "flex",
            justifyContent: "space-between",
            marginBottom: 7
          }}>
            <strong>{item.label}</strong>
            <span>{item.count}</span>
          </div>

          <div style={{
            height: 9,
            background: "var(--border, #e5e7eb)",
            borderRadius: 20,
            overflow: "hidden"
          }}>
            <div style={{
              width: `${tasks.length ? (item.count / tasks.length) * 100 : 0}%`,
              height: "100%",
              background: "#6475d8",
              borderRadius: 20
            }} />
          </div>
        </div>
      ))}
    </div>

    <div className="monitor-detail">
      <h3>Workspace Summary</h3>

      <div className="monitor-metrics">
        <div>
          <strong>{agents.length}</strong>
          <span>Total agents</span>
        </div>
        <div>
          <strong>{availableAgents}</strong>
          <span>Available agents</span>
        </div>
        <div>
          <strong>{completionRate}%</strong>
          <span>Success rate</span>
        </div>
      </div>

      <div className="task-meta">
        <span>Total task budget</span>
        <strong>₹{totalBudget.toLocaleString("en-IN")}</strong>
      </div>
    </div>
  </div>
</section>


        <footer className="app-footer">
          MESHFORGE · Autonomous Agent Economy · Connected to Supabase
        </footer>
      </main>
    </div>
  );
}

export default App;
