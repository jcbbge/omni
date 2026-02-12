# Omni Schema Specification

Version: 2.0.0

---

## 1. Base Schema Contract

### 1.1 Required Fields

Every event MUST contain these 11 fields:

```typescript
{
  schema_version: string;        // "2.0.0" - semver
  ts: string;                    // ISO 8601 with milliseconds, UTC
  event_id: string;              // ULID (preferred) or UUID v4

  machine: {
    id: string;                  // Short machine identifier
  };

  context: {
    workspace: string;           // Logical workspace/domain
    session: string;             // Session identifier
    phase: string;               // "meta" | "build" | "prod" | custom
    actor: string;               // "builder" | "worker" | "user" | "sys" | custom
  };

  event: {
    kind: string;                // Event type (extensible)
    severity: string;            // "debug" | "info" | "warn" | "error" | "critical"
    message: string;             // Human-readable summary
  };
}
```

### 1.2 Optional Fields

```typescript
{
  machine: {
    hostname?: string;
    os?: string;
    arch?: string;
  };

  context: {
    project?: string;            // Specific project name
  };

  event: {
    tags?: string[];             // Filtering tags
  };

  source?: {
    type?: string;               // "application" | "system" | "editor" | "terminal" | custom
    name?: string;               // Tool/app name
    version?: string;
    pid?: number;
    cwd?: string;
  };

  data?: Record<string, any>;   // Free-form structured data (see §4)

  parent?: {
    trace_id?: string;           // Distributed trace ID
    span_id?: string;            // Parent span ID
    session_id?: string;         // Parent session
  };
}
```

### 1.3 Minimal Valid Event

```json
{
  "schema_version": "2.0.0",
  "ts": "2026-02-11T10:30:45.123Z",
  "event_id": "01JGXYZ123ABC456DEF789",
  "machine": { "id": "mbp-16" },
  "context": {
    "workspace": "project-x",
    "session": "dev-2026-02-11-01",
    "phase": "build",
    "actor": "builder"
  },
  "event": {
    "kind": "note",
    "severity": "info",
    "message": "Started working on user authentication"
  }
}
```

---

## 2. Naming Conventions

### 2.1 Field Names
- **snake_case** for all field names
- **lowercase** for enum values
- Descriptive names; avoid abbreviations except standard ones: `ts`, `id`, `ms`, `usd`

### 2.2 IDs
- **event_id**: ULID (26 chars, sortable, preferred) or UUID v4 (36 chars)
- **session**: Human-readable: `{type}-{date}-{sequence}` — e.g. `dev-2026-02-11-01`
- **machine.id**: Short, memorable — e.g. `mbp-16`, `homelab`, `prod-web-01`
- **workspace**: Kebab-case — e.g. `project-x`, `client-acme`

### 2.3 Timestamps
- ISO 8601 with milliseconds: `2026-02-11T10:30:45.123Z`
- Always UTC (`Z` suffix)

### 2.4 Units
- **Time**: milliseconds — `latency_ms`, `duration_ms`
- **Money**: smallest unit + currency — `cost_usd`, `price_cents`
- **Data size**: bytes — `memory_bytes`, `file_size_bytes`
- **Percentages**: 0-100 — `cpu_percent`, `progress_percent`

---

## 3. Extension Rules

### 3.1 Custom Event Kinds

Any string is valid for `event.kind`. Standard kinds are listed in §4. For project-specific kinds, use a namespace prefix:

```
your_domain:kind_name
```

Examples: `ecommerce:checkout`, `ci:pipeline_run`, `auth:token_refresh`

### 3.2 Custom Actors

`context.actor` accepts any string. Standard actors: `builder`, `worker`, `user`, `sys`, `monitor`.

### 3.3 Custom Phases

`context.phase` accepts any string. Standard phases: `meta` (reflection), `build` (development), `prod` (runtime). Add `test`, `staging`, `ci` as needed.

### 3.4 The `data` Field

All domain-specific information lives in `data`. Structure it however the domain needs. Document your `data` shape per `event.kind` in your domain extension (see `omni-metaprompt.md`).

---

## 4. Data Conventions by Event Kind

These are recommended `data` shapes for standard event kinds. They are conventions, not requirements. A simple emitter can use `kind: "error"` with just `data.message` and that's valid. A sophisticated emitter can include the full error contract. Progressive enrichment.

### 4.1 `kind: "error"`

Emitted when something fails or violates an expectation.

| Field | Type | Description |
|-------|------|-------------|
| `error_type` | string | Error class name (`TypeError`, `ConnectionError`, `ValidationError`) |
| `code` | string | Machine-readable code (`ECONNREFUSED`, `23505`, `TOOL_SCHEMA_MISMATCH`) |
| `message` | string | Description of what went wrong |
| `stack` | string | Stack trace |
| `file` | string | File path where the error originated |
| `line` | number | Line number |
| `raw_output` | any | Original response/exception from the underlying system |
| `retryable` | boolean | Whether this error is worth retrying |
| `transient` | boolean | Whether this is a transient failure (network, rate limit, infra) |
| `invariants_violated` | string[] | Machine-readable list of what rules were broken (e.g. `["unique_email_constraint"]`) |
| `request_context` | object | Inputs that were in play: parameters, SQL, tool arguments, config |

```json
{
  "event": { "kind": "error", "severity": "error", "message": "Database connection failed" },
  "data": {
    "error_type": "ConnectionError",
    "code": "ECONNREFUSED",
    "message": "Connection refused to postgres://db.example.com:5432",
    "stack": "Error: Connection refused\n  at Connection.connect (/app/db.js:42:15)",
    "file": "/app/db.js",
    "line": 42,
    "retryable": true,
    "transient": true,
    "invariants_violated": [],
    "request_context": {
      "endpoint": "/api/users",
      "user_id": "usr_abc123"
    }
  }
}
```

### 4.2 `kind: "metric"`

Emitted for numeric measurements.

| Field | Type | Description |
|-------|------|-------------|
| `metric_name` | string | Dotted metric name (`api.latency`, `db.connections`) |
| `value` | number | The measurement |
| `unit` | string | Unit of measurement (`ms`, `bytes`, `percent`, `count`) |
| `aggregation` | string | Aggregation type if applicable (`p95`, `avg`, `sum`) |
| `dimensions` | object | Key-value pairs for slicing (endpoint, method, region) |

```json
{
  "event": { "kind": "metric", "severity": "info", "message": "API endpoint latency recorded" },
  "data": {
    "metric_name": "api.latency",
    "value": 123.45,
    "unit": "ms",
    "aggregation": "p95",
    "dimensions": {
      "endpoint": "/api/users",
      "method": "GET",
      "status": 200
    }
  }
}
```

### 4.3 `kind: "llm_call"`

Emitted when an LLM API call is made.

| Field | Type | Description |
|-------|------|-------------|
| `provider` | string | Provider name (`openai`, `anthropic`, `ollama`) |
| `model` | string | Model identifier |
| `tokens_in` | number | Input tokens |
| `tokens_out` | number | Output tokens |
| `latency_ms` | number | Call duration |
| `cost_usd` | number | Estimated cost |
| `temperature` | number | Sampling temperature |

```json
{
  "event": { "kind": "llm_call", "severity": "info", "message": "Asked agent to scaffold user signup flow" },
  "data": {
    "provider": "openai",
    "model": "gpt-4.5-mini",
    "tokens_in": 650,
    "tokens_out": 420,
    "latency_ms": 1100,
    "cost_usd": 0.0042,
    "temperature": 0.7
  }
}
```

### 4.4 `kind: "decision"`

Emitted when an agent makes a choice about what to do next. This turns agent reasoning into structured data, not conversation text.

| Field | Type | Description |
|-------|------|-------------|
| `decision_type` | string | `"retry"`, `"abort"`, `"fallback"`, `"patch"`, `"route_change"` |
| `rationale` | string | Why this decision was made (for humans and models) |
| `proposed_actions` | array | Concrete next steps (see action types below) |
| `agent_id` | string | Which agent made the decision |
| `stage` | string | Lifecycle stage: `plan`, `execute`, `validate`, `rollback` |

**Action types** in `proposed_actions`:

```typescript
type ProposedAction =
  | { type: "tool_call"; tool_name: string; parameters: Record<string, unknown> }
  | { type: "code_patch"; file: string; patch: string }
  | { type: "prompt_patch"; agent_id: string; patch_description: string }
  | { type: "alert"; channel: string; message: string }
```

```json
{
  "event": { "kind": "decision", "severity": "warn", "message": "Falling back to user lookup after duplicate key error" },
  "data": {
    "decision_type": "fallback",
    "rationale": "Cannot create duplicate user; fetch existing instead",
    "agent_id": "executor",
    "stage": "execute",
    "proposed_actions": [
      {
        "type": "tool_call",
        "tool_name": "postgres.query",
        "parameters": {
          "sql": "SELECT * FROM users WHERE email = $1",
          "params": ["user@example.com"]
        }
      }
    ]
  }
}
```

### 4.5 `kind: "span"`

Emitted for a unit of work with a start and end time. Maps to OTEL spans.

| Field | Type | Description |
|-------|------|-------------|
| `span_name` | string | Name of the operation (`database.query`, `http.request`) |
| `span_kind` | string | `"client"`, `"server"`, `"internal"`, `"producer"`, `"consumer"` |
| `start_ts` | string | Start timestamp (ISO 8601) |
| `end_ts` | string | End timestamp (ISO 8601) |
| `duration_ms` | number | Duration |
| `status` | string | `"ok"`, `"error"`, `"unset"` |
| `attributes` | object | Span attributes (key-value) |

Use `parent.trace_id` and `parent.span_id` on the base envelope to express the span hierarchy.

```json
{
  "event": { "kind": "span", "severity": "debug", "message": "Database query executed" },
  "data": {
    "span_name": "database.query",
    "span_kind": "client",
    "start_ts": "2026-02-11T14:26:10.500Z",
    "end_ts": "2026-02-11T14:26:10.833Z",
    "duration_ms": 333,
    "status": "ok",
    "attributes": {
      "db.system": "postgresql",
      "db.statement": "SELECT * FROM users WHERE id = $1",
      "db.rows_affected": 1
    }
  },
  "parent": {
    "trace_id": "01JGXYZABC000000000000",
    "span_id": "01JGXYZABC222222222222"
  }
}
```

### 4.6 `kind: "run"`

Emitted when a command, job, or process executes.

| Field | Type | Description |
|-------|------|-------------|
| `command` | string | The command that was run |
| `exit_code` | number | Process exit code |
| `duration_ms` | number | Execution time |
| `stdout_lines` | number | Lines of stdout |
| `stderr_lines` | number | Lines of stderr |

```json
{
  "event": { "kind": "run", "severity": "info", "message": "Ran test suite" },
  "data": {
    "command": "npm test",
    "exit_code": 0,
    "duration_ms": 3400,
    "stdout_lines": 45,
    "stderr_lines": 0
  }
}
```

### 4.7 `kind: "edit"`

Emitted when a file or resource is modified.

| Field | Type | Description |
|-------|------|-------------|
| `file_path` | string | Path to the modified file |
| `language` | string | Programming language |
| `lines_added` | number | Lines added |
| `lines_removed` | number | Lines removed |
| `git_branch` | string | Current git branch |

```json
{
  "event": { "kind": "edit", "severity": "info", "message": "Modified authentication service" },
  "data": {
    "file_path": "src/auth/service.ts",
    "language": "typescript",
    "lines_added": 15,
    "lines_removed": 3,
    "git_branch": "feature/user-auth"
  }
}
```

### 4.8 `kind: "note"`

Emitted for human or agent annotations, journal entries, manual markers.

| Field | Type | Description |
|-------|------|-------------|
| `note_type` | string | `"journal"`, `"retrospective"`, `"bookmark"`, `"annotation"` |
| `content` | string | The note body |
| `related_events` | string[] | Event IDs this note references |

```json
{
  "event": { "kind": "note", "severity": "info", "message": "End of day reflection" },
  "data": {
    "note_type": "retrospective",
    "content": "Made progress on auth. LLM scaffolded initial implementation. Had to refactor error handling manually. Tomorrow: tests + rate limiting.",
    "related_events": ["01JGXYZ123ABC456DEF789"]
  }
}
```

### 4.9 `kind: "session_summary"`

Emitted at session end, typically LLM-generated.

| Field | Type | Description |
|-------|------|-------------|
| `session_duration_ms` | number | Total session length |
| `event_count` | number | Events in session |
| `summary` | string | Natural language recap |
| `llm_calls` | number | Count of LLM calls |
| `errors` | number | Count of errors |

```json
{
  "event": { "kind": "session_summary", "severity": "info", "message": "Session summary generated" },
  "data": {
    "session_duration_ms": 25200000,
    "event_count": 147,
    "summary": "Implemented user auth with JWT. Added login/signup endpoints, bcrypt hashing, session management. Two DB connection errors resolved by adjusting timeouts.",
    "llm_calls": 12,
    "errors": 2
  }
}
```

### 4.10 `kind: "log"`

Emitted for general operational messages that don't fit a more specific kind. Use sparingly — prefer a more specific kind when one exists.

| Field | Type | Description |
|-------|------|-------------|
| `message` | string | The log message (if richer than `event.message`) |
| `logger` | string | Logger name or module |

---

## 5. Causal Context

Events can express parent-child relationships using the `parent` field on the base envelope and additional fields in `data`. This is optional but strongly recommended for systems with multi-step workflows.

### 5.1 Concepts

| Concept | Field | Description |
|---------|-------|-------------|
| **Trace** | `parent.trace_id` | Groups all events in a single end-to-end request or workflow |
| **Span** | `parent.span_id` | Points to the parent span, forming a tree |
| **Session** | `context.session` | Groups events in a logical work session |
| **Run** | `data.run_id` | Groups events in an orchestration run (agent executing a plan) |
| **Stage** | `data.stage` | Marks lifecycle position: `plan`, `execute`, `validate`, `rollback` |
| **Agent** | `data.agent_id` | Identifies which agent emitted the event: `planner`, `coder`, `executor` |

### 5.2 OTEL Compatibility

Omni's causal model maps directly to OpenTelemetry:

| Omni | OTEL |
|------|------|
| `parent.trace_id` | `traceId` |
| `parent.span_id` | `parentSpanId` |
| `event_id` (on span events) | `spanId` |
| `data.attributes` | Span attributes |
| `data.status` | Span status |

This means you can emit OTEL-compatible spans alongside omni events and plug into any OTEL backend (Honeycomb, Tempo, Jaeger) later without changing your schema.

### 5.3 Example: Agent Workflow

An agent run that plans, executes a tool, hits an error, and decides to fall back:

```
trace_id: "run_abc"

  span: "planner" (stage: plan)
    → decision: route to executor

  span: "executor" (stage: execute, parent: planner)
    → span: "postgres.query" (parent: executor)
        → error: duplicate key
        → decision: fallback to SELECT

  span: "executor" (stage: validate, parent: planner)
    → log: user fetched successfully
```

An agent debugging this run can pull all events for `trace_id: "run_abc"` and see the full causal chain in one query.

---

## 6. Storage Conventions

### 6.1 JSONL File Naming

**Pattern**: `{workspace}.{phase}.{session}.jsonl`

**Directory**: `~/.omni-logs/{machine}/{date}/`

```
~/.omni-logs/
  mbp-16/
    2026-02-11/
      project-x.build.dev-2026-02-11-01.jsonl
      personal.meta.journal-2026-02-11.jsonl
  prod-web-01/
    2026-02-11/
      my-saas.prod.worker-2026-02-11-01.jsonl
```

### 6.2 Storage Adapter Interface

Any storage backend MUST support:

```typescript
interface StorageAdapter {
  write(event: Event): Promise<void>;
  writeBatch(events: Event[]): Promise<void>;
  query(filters: {
    workspace?: string;
    session?: string;
    phase?: string;
    actor?: string;
    kind?: string;
    severity?: string;
    start_ts?: string;
    end_ts?: string;
    tags?: string[];
    limit?: number;
  }): AsyncIterator<Event>;
  listSessions(filters: {
    workspace?: string;
    phase?: string;
    start_date?: string;
    end_date?: string;
  }): Promise<SessionSummary[]>;
}
```

---

## 7. Configuration

### 7.1 Project Config

File: `.omni.json` in project root.

```json
{
  "schema_version": "2.0.0",
  "workspace": "project-x",
  "phase": "build",
  "storage": {
    "adapter": "jsonl",
    "config": { "base_dir": "~/.omni-logs" }
  },
  "defaults": {
    "actor": "builder",
    "tags": ["typescript", "web"]
  }
}
```

### 7.2 Global Config

File: `~/.omni/config.json`

```json
{
  "machine": {
    "id": "mbp-16",
    "hostname": "jcbbge-macbook.local",
    "os": "darwin",
    "arch": "arm64"
  },
  "storage": {
    "default_adapter": "jsonl",
    "adapters": {
      "jsonl": { "base_dir": "~/.omni-logs" },
      "sqlite": { "db_path": "~/.omni/omni.db" }
    }
  },
  "defaults": {
    "workspace": "personal",
    "phase": "meta",
    "actor": "builder"
  }
}
```

### 7.3 Environment Variables

Prefix: `OMNI_`. Precedence: env vars > project config > global config > defaults.

```bash
OMNI_WORKSPACE=project-x
OMNI_PHASE=build
OMNI_SESSION=dev-2026-02-11-01
OMNI_MACHINE_ID=mbp-16
OMNI_STORAGE_ADAPTER=jsonl
```

---

## 8. Schema Versioning

- **Format**: Semantic versioning (`MAJOR.MINOR.PATCH`)
- **MAJOR**: Breaking changes to required fields
- **MINOR**: New optional fields or standard event kinds
- **PATCH**: Documentation/clarification only
- **No backward compatibility required** — ephemeral logs age out
- **Mixed versions**: Parsers SHOULD handle multiple versions (ignore unknown fields)

---

## 9. Validation

### 9.1 Required Field Rules
- All 11 required fields MUST be present and non-empty
- `ts` MUST be valid ISO 8601
- `event_id` MUST be ULID (26 chars) or UUID (36 chars)
- `event.severity` MUST be one of: `debug`, `info`, `warn`, `error`, `critical`

### 9.2 Validation Levels
- **STRICT**: Reject non-conforming events (recommended for development)
- **PERMISSIVE**: Log warnings, accept events (recommended for production)
- **NONE**: No validation (not recommended)

### 9.3 Best Practices
- One event = one thing happened
- Put structured data in `data`, not in `event.message`
- Use `event.tags` for categorical filtering
- Batch writes when possible
- Async logging — don't block on I/O
- Hash/redact PII at the point of emission
- Never log secrets, API keys, or tokens
