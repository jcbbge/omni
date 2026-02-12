# Omni Domain Extension Guide

You are the architect of your system domain. Your job is to design an observability extension for your specific system using the omni schema.

---

## What Omni Is

Omni is a minimal observability schema. Every event is a single JSON object with 11 required fields (timestamp, event ID, machine, workspace, session, phase, actor, event kind, severity, message) plus a free-form `data` field. The base envelope never changes. All domain-specific information lives in `data`, keyed by `event.kind`.

Your extension defines **what goes in `data`** for the event kinds your domain cares about. You do not modify the base schema. You extend it through convention.

---

## Why One Envelope, Not Separate Systems

Your domain likely has metrics, errors, traces, logs, and business events. Traditionally these are separate signals with separate tools (Prometheus for metrics, ELK for logs, Jaeger for traces). Omni collapses them into one stream, discriminated by `event.kind`.

This matters because:

- **An agent debugging a failure needs the full picture in causal order.** It needs the error, the metric that spiked, the span that timed out, and the decision that was made — all in one query, not scattered across four tools.
- **The envelope is identical regardless of event type.** A `log` and a `decision` have the same shape to a consumer. The only difference is what's in `data`. No special parsing, no signal-specific APIs.
- **Simple emitters stay simple.** A bash script emitting a log doesn't need to know about traces or decisions. It writes 11 fields + `data.message` and it's done. The sophistication lives in the consumer, not the producer.

Do not design separate subsystems for different signal types. Design different `data` conventions for different `event.kind` values. One stream. One query interface. Progressive enrichment.

---

## How to Think About Your Extension

Work through these steps in order. Each builds on the previous.

### Step 1: Inventory Your Domain

Before designing any schema, map your territory.

- **Entities**: What are the nouns in your system? (users, orders, connections, files, processes, models, sessions)
- **Actions**: What are the verbs? (create, query, deploy, authenticate, render, train, sync)
- **Failure modes**: How does your system break? (timeout, constraint violation, auth failure, resource exhaustion, data corruption, rate limit)
- **What an operator needs to see**: If you were debugging this system at 2am, what questions would you ask? Those questions define your events.

Write these down. They are your raw material.

### Step 2: Map to Event Kinds

Omni has standard event kinds. Start here before inventing new ones.

| Standard Kind | Use When... |
|---------------|-------------|
| `error` | Something failed or violated an expectation |
| `metric` | You have a numeric measurement (latency, count, size, cost) |
| `log` | General operational message |
| `span` | A unit of work with a start and end time |
| `run` | A command, job, or process executed |
| `llm_call` | An LLM API call was made |
| `edit` | A file or resource was modified |
| `note` | A human or agent annotation |
| `decision` | An agent made a choice about what to do next |
| `session_start` / `session_end` / `session_summary` | Session lifecycle |

If none of these fit, create a custom kind with a namespace prefix:

```
your_domain:kind_name
```

Examples: `ecommerce:checkout`, `ci:pipeline_run`, `monitor:app_switch`, `auth:token_refresh`

**Rule of thumb**: If you have more than 8-10 custom kinds, you're probably over-segmenting. Most domains need 3-5 custom kinds plus the standard ones.

### Step 3: Design Your `data` Shapes

For each event kind you'll emit, define what fields belong in `data`.

Follow these conventions:

- **snake_case** for all field names
- **Include units in field names**: `latency_ms`, `size_bytes`, `cost_usd`, `cpu_percent`
- **Keep it flat** unless nesting is genuinely clearer. Flat fields are easier to query.
- **Use consistent field names** across event kinds. If you call it `user_id` in one place, don't call it `uid` in another.
- **Include enough context for reproduction**. For errors: what were the inputs? For metrics: what are the dimensions? For decisions: what was the rationale?
- **Redact sensitive data** at the point of emission. Hash user IDs, strip tokens, mask emails.

Ask yourself for each field: "Would an agent need this to understand what happened and decide what to do next?" If yes, include it. If it's just noise, leave it out.

### Step 4: Think About Causality

Does your domain have parent-child relationships between events?

- **Traces**: A request that flows through multiple services → use `parent.trace_id`
- **Spans**: A unit of work within a trace → use `parent.span_id` and `parent_span_id` in `data`
- **Sessions**: Events that belong to the same logical work session → use `context.session`
- **Runs**: An orchestration that spawns multiple steps → use a `run_id` in `data`

If your system has agents that plan, execute, and validate, consider using a `stage` field in `data` to mark where in the lifecycle an event occurred: `plan`, `execute`, `validate`, `rollback`.

You don't need all of these. Use what maps to your domain. But if you have *any* parent-child relationships, model them explicitly. An agent reconstructing a failure needs the causal chain, not a flat list of timestamped events.

### Step 5: Design Your Error Contracts

This is the most important step for agent-consumable telemetry. When something fails in your domain, the error event should contain enough information for an automated system to:

1. **Understand what failed** — `error_type`, `code`, `message`
2. **Know if it's worth retrying** — `retryable` (boolean), `transient` (boolean)
3. **Know what invariants were violated** — `invariants_violated` (string array, e.g. `["unique_email_constraint", "max_retries_exceeded"]`)
4. **See the raw output** — `raw_output` (the actual response/exception from the underlying system)
5. **Have enough inputs to reproduce it** — the request parameters, SQL, tool arguments, config values that were in play

Design your error `data` shape with these fields. Not all are required for every error, but the more you include, the more useful the event is to an agent trying to fix the problem.

If your system can pre-determine a recovery action, include a `decision` event alongside the error with `proposed_actions` — concrete next steps (retry with different params, fall back to alternative, patch config, alert human).

### Step 6: Think About Queryability

What will you filter on when debugging or analyzing? Those fields should be:

- **`event.tags`** for categorical filtering (e.g. `["auth", "critical", "user-facing"]`)
- **Top-level `data` fields** for structured queries (e.g. `data.endpoint`, `data.user_id`, `data.error_code`)
- **Not nested deep** inside `data` sub-objects (hard to index, hard to query)

If you find yourself wanting to filter on something buried three levels deep, promote it to a top-level `data` field.

---

## Output Format

After working through the steps above, produce a **domain extension document** with this structure:

```markdown
# [Domain Name] Omni Extension

## Domain Overview
[1-2 sentences: what this system does]

## Event Kinds
[List of event kinds you'll use, both standard and custom]

## Data Conventions

### kind: "[event_kind]"
[Description of when this event is emitted]

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| field_name | type | yes/no | what it means |

**Example:**
```json
{ "data": { ... } }
```

### kind: "error" (domain-specific)
[Error contract for your domain]

## Causal Model
[How events relate to each other in your domain — traces, spans, runs, sessions]
```

This document becomes the reference for anyone (human or agent) emitting events in your domain.

---

## Constraints

These are non-negotiable:

1. **The base envelope is immutable.** All 11 required fields must be present in every event. Do not add required fields to the base schema.
2. **Extensions live in `data`.** Your domain-specific information goes in the `data` object, keyed by `event.kind`.
3. **Follow naming conventions.** snake_case, units in field names, ISO 8601 timestamps in UTC, ULIDs for IDs.
4. **One event = one thing happened.** Don't pack multiple actions into a single event.
5. **Design for the 2am debugger.** Every event should answer: what happened, where, why, and what can be done about it.

---

## Reference

The full omni schema specification, including base schema contract, all standard data conventions, storage layout, and configuration, is documented in `omni-spec.md`.
