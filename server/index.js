
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import { createClient } from "@supabase/supabase-js";
import Groq from "groq-sdk";

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 5000;

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error("Missing Supabase environment variables.");
}

if (!process.env.GROQ_API_KEY) {
  throw new Error("Missing GROQ_API_KEY in server/.env");
}

const supabase = createClient(supabaseUrl, supabaseKey);
const groq = new Groq({ apiKey: process.env.GROQ_API_KEY });

// --------------------------------------------------
// AUTHENTICATION MIDDLEWARE
// --------------------------------------------------

async function requireAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      error: "Authentication required."
    });
  }

  const token = authHeader.split(" ")[1];

  try {
    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      return res.status(401).json({
        error: "Invalid or expired session. Please log in again."
      });
    }

    req.user = data.user;
    next();
  } catch (error) {
    console.error("Authentication error:", error.message);

    return res.status(401).json({
      error: "Authentication failed."
    });
  }
}

app.use("/api/agents", requireAuth);
app.use("/api/tasks", requireAuth);

const MODEL = "openai/gpt-oss-20b";

const CAPABILITIES = [
  "supplier_discovery",
  "price_analysis",
  "logistics",
  "verification"
];

// --------------------------------------------------
// AGENT INSTRUCTIONS
// --------------------------------------------------

function getAgentInstructions(agent, assignedRole) {
  const identity = [
    agent?.name || "",
    agent?.role || "",
    assignedRole || ""
  ].join(" ").toLowerCase();

  if (identity.includes("supplier discovery")) {
    return `You are the Supplier Discovery Agent.
Identify possible supplier options using only supplied information.
Never invent real companies, quotations, certifications or evidence.
Clearly label hypothetical examples and missing information.
Return structured findings and recommended next steps.`;
  }

  if (identity.includes("price intelligence")) {
    return `You are the Price Intelligence Agent.
Analyze supplier prices, costs, MOQ and budget fit.
Use the Supplier Discovery Agent's findings as input.
Do not invent actual quotations or market prices.
If data is missing, identify what must be collected.
Return a clear comparison and cost breakdown.`;
  }

  if (identity.includes("logistics")) {
    return `You are the Logistics Planner Agent.
Analyze delivery timelines, shipping options and logistics risks.
Never invent carrier transit times or confirmed delivery dates.
Clearly separate assumptions from verified information.`;
  }

  if (identity.includes("verification")) {
    return `You are the Verification Agent.
Check all previous agent outputs for unsupported claims,
missing evidence, contradictions and incomplete information.
Do not approve unverified supplier claims.
Return a verification report and final recommendations.`;
  }

  return `You are a Recovery Specialist Agent.
You have been assigned to complete the following unfinished responsibility:
${assignedRole || agent?.role}

Use the task description and preserved work.
Do not repeat completed work unnecessarily.
Clearly identify assumptions and missing evidence.
Produce the missing result for your assigned responsibility.`;
}

async function runAgent(agent, task, previousOutputs = [], assignedRole) {
  const messages = [
    {
      role: "system",
      content: getAgentInstructions(agent, assignedRole)
    },
    {
      role: "user",
      content: `
TASK:
${task.title}

DESCRIPTION:
${task.description}

BUDGET:
₹${task.budget || 0}

PREVIOUS AGENT WORK:
${JSON.stringify(previousOutputs, null, 2)}

Complete your assigned responsibility.
Return a useful, structured response.
Do not claim to have accessed live data unless it was actually supplied.
`
    }
  ];

  const completion = await groq.chat.completions.create({
    model: MODEL,
    messages,
    temperature: 0.3
  });

  return completion.choices[0]?.message?.content || "No output generated.";
}

// --------------------------------------------------
// BACKUP AGENT
// --------------------------------------------------

async function getBackupAgent() {
  const { data: existing, error: findError } = await supabase
    .from("agents")
    .select("*")
    .eq("name", "Recovery Specialist Agent")
    .limit(1);

  if (findError) throw findError;

  if (existing?.length) {
    return existing[0];
  }

  const { data, error } = await supabase
    .from("agents")
    .insert({
      name: "Recovery Specialist Agent",
      role: "Recovery",
      description: "Backup agent that takes over unfinished responsibilities.",
      capabilities: CAPABILITIES,
      protocol: "internal",
      status: "available",
      success_rate: 0,
      tasks_completed: 0
    })
    .select()
    .single();

  if (error) throw error;

  return data;
}

// --------------------------------------------------
// DATABASE HELPERS
// --------------------------------------------------

async function updateAssignment(id, values) {
  const { error } = await supabase
    .from("task_assignments")
    .update(values)
    .eq("id", id);

  if (error) throw error;
}

async function updateAgentStatus(id, status) {
  const { error } = await supabase
    .from("agents")
    .update({ status })
    .eq("id", id);

  if (error) throw error;
}

async function saveTaskEvent(
  taskId,
  messageType,
  content,
  fromAgentId = null,
  toAgentId = null
) {
  const { error } = await supabase
    .from("agent_messages")
    .insert({
      task_id: taskId,
      from_agent_id: fromAgentId,
      to_agent_id: toAgentId,
      message_type: messageType,
      content
    });

  if (error) {
    console.error("Activity event save failed:", error.message);
  }
}

async function saveAgentMessage(taskId, agentId, content) {
  await saveTaskEvent(
    taskId,
    "agent_output",
    { output: content },
    agentId
  );
}

// --------------------------------------------------
// AGENT-TO-AGENT HANDOFF
// --------------------------------------------------

async function saveAgentHandoff(
  taskId,
  fromAgent,
  toAgent,
  sharedOutput
) {
  console.log(
    "[HANDOFF CALLED]",
    fromAgent?.name,
    "->",
    toAgent?.name
  );

  if (!fromAgent?.id || !toAgent?.id) {
    console.log("[HANDOFF SKIPPED] Missing agent ID");
    return;
  }

  const handoffContent = {
    from_agent: fromAgent.name,
    to_agent: toAgent.name,
    message: `${fromAgent.name} shared its findings with ${toAgent.name}.`,
    shared_output: sharedOutput
  };

  const { data, error } = await supabase
    .from("agent_messages")
    .insert({
      task_id: taskId,
      from_agent_id: fromAgent.id,
      to_agent_id: toAgent.id,
      message_type: "agent_handoff",
      content: handoffContent
    })
    .select()
    .single();

  if (error) {
    console.error("[HANDOFF SAVE FAILED]", error.message);
    throw error;
  }

  console.log(
    "[HANDOFF SAVED]",
    data.id,
    fromAgent.name,
    "->",
    toAgent.name
  );
}

async function saveRecoveryEvent(
  taskId,
  failedAgentId,
  replacementAgentId,
  reason,
  preservedWork
) {
  const { error } = await supabase
    .from("recovery_events")
    .insert({
      task_id: taskId,
      failed_agent_id: failedAgentId,
      replacement_agent_id: replacementAgentId,
      reason,
      preserved_work: preservedWork,
      status: "recovered"
    });

  if (error) throw error;
}

// --------------------------------------------------
// BASIC ROUTES
// --------------------------------------------------

app.get("/", (req, res) => {
  res.json({ message: "MESHFORGE API is running." });
});

app.get("/api/health", async (req, res) => {
  const { error } = await supabase
    .from("agents")
    .select("id")
    .limit(1);

  res.json({
    server: "connected",
    database: error ? "error" : "connected",
    ai: "configured"
  });
});

app.get("/api/database-status", async (req, res) => {
  const { error } = await supabase
    .from("agents")
    .select("id")
    .limit(1);

  res.json({
    connected: !error,
    message: error?.message || "Database connected"
  });
});

// --------------------------------------------------
// AGENT ROUTES
// --------------------------------------------------

app.get("/api/agents", async (req, res) => {
  const { data, error } = await supabase
    .from("agents")
    .select("*")
    .order("created_at", { ascending: true });

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.json(data);
});

app.post("/api/agents", async (req, res) => {
  const { name, role, description, capabilities } = req.body;

  if (!name || !role) {
    return res.status(400).json({
      error: "Name and role are required."
    });
  }

  const { data, error } = await supabase
    .from("agents")
    .insert({
      name,
      role,
      description,
      capabilities: capabilities || [],
      status: "available"
    })
    .select()
    .single();

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.status(201).json(data);
});

// --------------------------------------------------
// TASK ROUTES
// --------------------------------------------------

app.get("/api/tasks", async (req, res) => {
  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("owner_id", req.user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return res.status(500).json({ error: error.message });
  }

  res.json(data);
});

app.post("/api/tasks", async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      required_capabilities,
      budget
    } = req.body;

    if (!title || !description) {
      return res.status(400).json({
        error: "Title and description are required."
      });
    }

    const capabilities = required_capabilities || [];

    const { data: task, error: taskError } = await supabase
      .from("tasks")
      .insert({
        title,
        description,
        category: category || "general",
        required_capabilities: capabilities,
        budget: budget || 0,
        status: "open",
        owner_id: req.user.id
      })
      .select()
      .single();

    if (taskError) throw taskError;

    const { data: agents, error: agentError } = await supabase
      .from("agents")
      .select("*")
      .eq("status", "available");

    if (agentError) throw agentError;

    const matches = (agents || [])
      .filter(
        (agent) => agent.name !== "Recovery Specialist Agent"
      )
      .map((agent) => {
        const agentCapabilities = agent.capabilities || [];

        const matched = capabilities.filter((capability) =>
          agentCapabilities.includes(capability)
        );

        return {
          agent,
          matched,
          score: capabilities.length
            ? Math.round(
                (matched.length / capabilities.length) * 100
              )
            : 0
        };
      })
      .filter((item) => item.matched.length > 0)
      .sort((a, b) => b.score - a.score);

    if (matches.length) {
      const assignments = matches.map(({ agent }) => ({
        task_id: task.id,
        agent_id: agent.id,
        assigned_role: agent.role,
        status: "assigned"
      }));

      const { error: assignmentError } = await supabase
        .from("task_assignments")
        .insert(assignments);

      if (assignmentError) throw assignmentError;

      await supabase
        .from("tasks")
        .update({ status: "matched" })
        .eq("id", task.id)
        .eq("owner_id", req.user.id);
    }

    res.status(201).json({
      task,
      matches: matches.map(({ agent, matched, score }) => ({
        ...agent,
        matched_capabilities: matched,
        match_score: score
      }))
    });
  } catch (error) {
    console.error("Task creation error:", error);
    res.status(500).json({ error: error.message });
  }
});

// --------------------------------------------------
// TASK DETAILS + ACTIVITY FEED
// --------------------------------------------------

app.get("/api/tasks/:id", async (req, res) => {
  const { data: task, error: taskError } = await supabase
    .from("tasks")
    .select("*")
    .eq("id", req.params.id)
    .eq("owner_id", req.user.id)
    .maybeSingle();

  if (taskError || !task) {
    return res.status(404).json({
      error: "Task not found."
    });
  }

  const { data: assignments, error: assignmentError } =
    await supabase
      .from("task_assignments")
      .select("*, agent:agents(*)")
      .eq("task_id", req.params.id);

  if (assignmentError) {
    return res.status(500).json({
      error: assignmentError.message
    });
  }

  const { data: recoveries, error: recoveryError } =
    await supabase
      .from("recovery_events")
      .select("*")
      .eq("task_id", req.params.id)
      .order("created_at", { ascending: true });

  if (recoveryError) {
    return res.status(500).json({
      error: recoveryError.message
    });
  }

  const { data: messages, error: messageError } =
    await supabase
      .from("agent_messages")
      .select("*")
      .eq("task_id", req.params.id)
      .order("created_at", { ascending: true });

  if (messageError) {
    return res.status(500).json({
      error: messageError.message
    });
  }

  res.json({
    ...task,
    assignments: assignments || [],
    recovery_events: recoveries || [],
    agent_messages: messages || []
  });
});

// --------------------------------------------------
// EXECUTION PRIORITY
// --------------------------------------------------

function getExecutionPriority(assignment) {
  const identity = [
    assignment.agent?.name || "",
    assignment.agent?.role || "",
    assignment.assigned_role || ""
  ].join(" ").toLowerCase();

  if (identity.includes("supplier discovery")) return 0;
  if (identity.includes("price intelligence")) return 1;
  if (identity.includes("logistics")) return 2;
  if (identity.includes("verification")) return 4;

  return 3;
}

// --------------------------------------------------
// EXECUTION + RECOVERY + AGENT COMMUNICATION
// --------------------------------------------------

app.post("/api/tasks/:id/execute", async (req, res) => {
  const taskId = req.params.id;

  try {
    // 1. Verify task ownership.
    const { data: task, error: taskError } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", taskId)
      .eq("owner_id", req.user.id)
      .maybeSingle();

    if (taskError || !task) {
      return res.status(404).json({
        error: "Task not found."
      });
    }

    // 2. Fetch original agent assignments BEFORE locking.
    const {
      data: assignments,
      error: assignmentError
    } = await supabase
      .from("task_assignments")
      .select("*, agent:agents(*)")
      .eq("task_id", taskId);

    if (assignmentError) throw assignmentError;

    if (!assignments?.length) {
      return res.status(400).json({
        error: "No agents are assigned to this task."
      });
    }

    // 3. Atomic execution lock.
    // Only one request can change a non-running task to running.
    const { data: lockedTask, error: lockError } = await supabase
      .from("tasks")
      .update({ status: "running" })
      .eq("id", taskId)
      .eq("owner_id", req.user.id)
      .neq("status", "running")
      .select("id")
      .maybeSingle();

    if (lockError) throw lockError;

    if (!lockedTask) {
      return res.status(409).json({
        error: "This task is already running. Please wait."
      });
    }

    console.log("[EXECUTING TASK]", task.title);
    console.log("[TASK DESCRIPTION]", task.description);

    await saveTaskEvent(taskId, "execution_started", {
      message: "Agent execution started."
    });

    // 4. Run specialists in a predictable order.
    assignments.sort((a, b) => {
      return getExecutionPriority(a) - getExecutionPriority(b);
    });

    console.log(
      "[EXECUTION ORDER]",
      assignments.map((item) => item.agent?.name)
    );

    const outputs = [];
    const recoveryResults = [];

    // 5. Execute each assigned agent.
    for (
      let assignmentIndex = 0;
      assignmentIndex < assignments.length;
      assignmentIndex++
    ) {
      const assignment = assignments[assignmentIndex];

      if (assignment.status === "completed") {
        outputs.push({
          agent: assignment.agent?.name,
          role: assignment.assigned_role,
          output: assignment.output
        });
        continue;
      }

      const agent = assignment.agent;
      const assignedRole =
        assignment.assigned_role || agent?.role;

      if (!agent) continue;

      console.log("[CURRENT AGENT]", agent.name);

      await updateAssignment(assignment.id, {
        status: "running",
        attempts: (assignment.attempts || 0) + 1,
        started_at: new Date().toISOString(),
        error_message: null
      });

      await updateAgentStatus(agent.id, "busy");

      await saveTaskEvent(
        taskId,
        "agent_started",
        {
          agent_name: agent.name,
          role: assignedRole
        },
        agent.id
      );

      try {
        // Controlled recovery demonstration.
        const simulateFailure = (task.description || "")
          .toLowerCase()
          .includes("[simulate-failure]");

        const isPriceAgent =
          (agent.name || "")
            .toLowerCase()
            .includes("price intelligence") ||
          (agent.capabilities || []).includes("price_analysis");

        if (simulateFailure && isPriceAgent) {
          console.log(
            "[MESHFORGE DEMO] Injecting controlled failure for",
            agent.name
          );

          throw new Error(
            "Simulated agent timeout for recovery demonstration."
          );
        }

        // Pass previous agent output into the current agent.
        const output = await runAgent(
          agent,
          task,
          outputs,
          assignedRole
        );

        await updateAssignment(assignment.id, {
          status: "completed",
          output: { result: output },
          completed_at: new Date().toISOString()
        });

        await saveAgentMessage(taskId, agent.id, output);

        await saveTaskEvent(
          taskId,
          "agent_completed",
          {
            agent_name: agent.name,
            role: assignedRole
          },
          agent.id
        );

        outputs.push({
          agent: agent.name,
          role: assignedRole,
          output
        });

        // Find the next assigned agent.
        const nextAssignment = assignments
          .slice(assignmentIndex + 1)
          .find((item) => item.agent?.id);

        if (nextAssignment) {
          console.log(
            "[NEXT AGENT]",
            nextAssignment.agent.name
          );

          await saveAgentHandoff(
            taskId,
            agent,
            nextAssignment.agent,
            output
          );
        } else {
          console.log(
            "[NO NEXT AGENT] This was the final assigned agent."
          );
        }

        await supabase
          .from("agents")
          .update({
            status: "available",
            tasks_completed: (agent.tasks_completed || 0) + 1
          })
          .eq("id", agent.id);

      } catch (agentError) {
        console.error(
          `${agent.name} failed:`,
          agentError.message
        );

        await saveTaskEvent(
          taskId,
          "agent_failed",
          {
            agent_name: agent.name,
            role: assignedRole,
            reason: agentError.message
          },
          agent.id
        );

        await updateAssignment(assignment.id, {
          status: "failed",
          error_message: agentError.message
        });

        await updateAgentStatus(agent.id, "available");

        // Find or create a backup agent.
        const backup = await getBackupAgent();

        if (backup.id === agent.id) {
          throw new Error(
            "No independent backup agent is available."
          );
        }

        await updateAgentStatus(backup.id, "busy");

        const {
          data: replacementAssignment,
          error: replacementError
        } = await supabase
          .from("task_assignments")
          .insert({
            task_id: taskId,
            agent_id: backup.id,
            assigned_role: assignedRole,
            status: "running",
            attempts: 1,
            started_at: new Date().toISOString()
          })
          .select()
          .single();

        if (replacementError) throw replacementError;

        await saveTaskEvent(
          taskId,
          "replacement_assigned",
          {
            replacement_agent: backup.name,
            failed_agent: agent.name,
            recovered_role: assignedRole
          },
          agent.id,
          backup.id
        );

        // Preserve all successfully completed work.
        const preservedWork = outputs.map((item) => ({
          agent: item.agent,
          role: item.role,
          output: item.output
        }));

        console.log(
          "[RECOVERY] Preserving",
          preservedWork.length,
          "completed outputs."
        );

        const replacementOutput = await runAgent(
          backup,
          task,
          preservedWork,
          assignedRole
        );

        await updateAssignment(replacementAssignment.id, {
          status: "completed",
          output: { result: replacementOutput },
          completed_at: new Date().toISOString()
        });

        await updateAgentStatus(backup.id, "available");

        await saveAgentMessage(
          taskId,
          backup.id,
          replacementOutput
        );

        await saveRecoveryEvent(
          taskId,
          agent.id,
          backup.id,
          agentError.message,
          { completed_outputs: preservedWork }
        );

        await saveTaskEvent(
          taskId,
          "recovery_completed",
          {
            failed_agent: agent.name,
            replacement_agent: backup.name,
            preserved_outputs: preservedWork.length
          },
          backup.id
        );

        recoveryResults.push({
          failed_agent: agent.name,
          replacement_agent: backup.name,
          recovered_role: assignedRole,
          reason: agentError.message,
          preserved_outputs: preservedWork.length
        });

        outputs.push({
          agent: backup.name,
          role: assignedRole,
          output: replacementOutput,
          recovered: true
        });
      }
    }

    // 6. Mark task completed.
    const { error: completionError } = await supabase
      .from("tasks")
      .update({ status: "completed" })
      .eq("id", taskId)
      .eq("owner_id", req.user.id);

    if (completionError) throw completionError;

    await saveTaskEvent(taskId, "task_completed", {
      message: "All assigned responsibilities have finished."
    });

    const {
      data: savedRecoveryEvents,
      error: recoveryReadError
    } = await supabase
      .from("recovery_events")
      .select("*")
      .eq("task_id", taskId)
      .order("created_at", { ascending: true });

    if (recoveryReadError) throw recoveryReadError;

    console.log("[TASK COMPLETED]", taskId);

    return res.json({
      success: true,
      message: "Task execution completed.",
      task_id: taskId,
      outputs,
      recovery_events: savedRecoveryEvents || recoveryResults
    });

  } catch (error) {
    console.error("[EXECUTION ERROR]", error);

    // Only update the task belonging to the authenticated user.
    const { error: statusError } = await supabase
      .from("tasks")
      .update({ status: "failed" })
      .eq("id", taskId)
      .eq("owner_id", req.user.id);

    if (statusError) {
      console.error(
        "[TASK STATUS UPDATE FAILED]",
        statusError.message
      );
    }

    return res.status(500).json({
      success: false,
      message: "Task execution failed.",
      error: error.message
    });
  }
});

// --------------------------------------------------
// START SERVER
// --------------------------------------------------

app.listen(PORT, () => {
  console.log(`MESHFORGE server running on port ${PORT}`);
});
