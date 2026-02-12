# Omni

One envelope for every signal your software produces. Logs, errors, metrics, traces, LLM calls, decisions -- all the same shape, same storage, same queries.

```typescript
import { createOmni } from 'omni-cli'

const omni = await createOmni()
await omni.emit({ message: 'build started' })
```

That's a complete event. Omni fills in the timestamp, machine ID, session context, and event ID. You provide the message. Everything else has sensible defaults.

The interesting part is what happens when things go wrong.

## Errors as work orders

Most observability tools treat errors as things for humans to read. A stack trace, a log line, maybe a Slack alert. Omni treats errors as structured instructions for the next agent.

```typescript
await omni.emit({
  kind: 'error',
  severity: 'error',
  message: 'Connection refused on port 5432',
  data: {
    retryable: true,
    invariants_violated: ['database_available'],
    proposed_actions: [
      { type: 'tool_call', tool_name: 'restart_postgres', parameters: {} }
    ]
  }
})
```

The `data` field carries a contract: `retryable` tells the consumer whether to bother. `invariants_violated` says what assumption broke. `proposed_actions` is a typed discriminated union -- `tool_call`, `code_patch`, `prompt_patch`, or `alert` -- that tells the next agent exactly what to do.

A `tool_call` action uses `tool_name` and `parameters`. Not `tool` and `args`. The types enforce this.

When an agent queries for recent errors, it gets back machine-readable recovery instructions, not prose.

```typescript
const errors = await omni.query({ kind: 'error', since: '5m' })
```

## The envelope

Every event in Omni is one object with the same shape:

```typescript
{
  schema_version: "2.0.0",
  ts: "2026-02-11T10:30:45.123Z",    // ISO 8601, UTC
  event_id: "01JGXYZ123ABC...",       // ULID, sortable
  machine:  { id: "mbp-16" },
  context:  { workspace, session, phase, actor },
  event:    { kind, severity, message }
}
```

Eleven required fields across six top-level keys. An optional `data` field carries domain-specific payload keyed by `event.kind`. The envelope stays fixed. The richness lives in `data`.

Ten event kinds ship with the schema: `log`, `error`, `metric`, `llm_call`, `decision`, `span`, `run`, `edit`, `note`, `session_summary`. The `kind` field is a string, not an enum -- you can extend it for your domain without touching core types.

This matters because a bash script emitting a log and a multi-step agent emitting a decision with recovery actions use the same 11 fields. Same query interface. Same storage. The simplicity is in the producer. The intelligence is in the consumer.

## Getting started

```bash
bunx omni init
```

This creates a `.omni/` directory in your project with a config file and a SQLite database. No accounts, no services, no environment variables.

### From code

```typescript
import { createOmni } from 'omni-cli'

const omni = await createOmni()

// Defaults: kind="log", severity="info"
await omni.emit({ message: 'build started' })

// Override what you need
await omni.emit({
  kind: 'decision',
  severity: 'info',
  message: 'retrying after transient failure',
  data: {
    rationale: 'error was marked retryable',
    proposed_actions: [
      { type: 'tool_call', tool_name: 'run_build', parameters: { clean: true } }
    ]
  }
})

// Query with time sugar
const recent = await omni.query({ kind: 'error', since: '5m' })
```

`createOmni()` auto-discovers the `.omni/` directory, resolves config, and opens a SQLite connection. The `emit` method only requires `message` -- kind defaults to `"log"`, severity to `"info"`. Everything else is filled from config.

### From the terminal

```bash
# Emit an event
omni emit "deploy started" --kind log --severity info

# Stream events as they arrive
omni tail

# Query errors, get JSON back (pipe to another tool)
omni query --kind error --json

# Filter by time
omni query --since 1h --kind error
```

The CLI is for humans watching what agents are doing. The library is for agents doing the work. Same events, different interfaces.

## Architecture

```
CLI        omni init / emit / tail / query     humans
Library    createOmni() / .emit() / .query()   agent code
Protocol   TypeScript types / Zod / .omni/     agents discover the contract
           ───────────────────────────────
Storage    Bun SQLite, WAL mode, local disk
```

**Protocol** is the foundation. TypeScript types with Zod validation define the event shape. The `.omni/` directory convention means any agent can discover the schema by looking at the filesystem. No documentation required -- the types are the documentation.

**Library** is `createOmni()`, which returns an instance with `.emit()` and `.query()`. It handles config resolution, default filling, validation, and storage. Bun SQLite under the hood.

**CLI** is four commands: `omni init`, `omni emit`, `omni tail`, `omni query`. Init sets up the project. Emit writes events from shell scripts. Tail streams in real time. Query filters and returns results as human-readable tables or newline-delimited JSON.

Each layer works on its own. You can use the types without the library. You can use the library without the CLI. Most projects use all three.

## Scaling: wheelbarrow to pickup truck

Omni is designed to start small and grow only when you need it.

**Wheelbarrow** -- Local SQLite, `emit`/`query`, `omni tail` for watching what's happening. This is where every project starts, and where most indie projects stay.

**Wagon** -- Session management, structured error contracts with `proposed_actions`, filtered queries that agents consume programmatically.

**Bakfiets** -- Multi-machine sync, domain extensions via the metaprompt, pattern detection across sessions.

**Pickup truck** -- Optional heavy backends (ClickHouse, Grafana), cross-project analytics. You'll know when you need this, and nothing before it becomes wasted work.

Each stage delivers value on its own. You don't build toward the pickup truck -- you use the wheelbarrow until it's not enough.

## Source documents

| File | Purpose |
|------|---------|
| [omni-spec.md](./omni-spec.md) | Full schema specification (v2.0.0), the source of truth |
| [omni-schema.json](./omni-schema.json) | JSON Schema for validation |
| [omni-metaprompt.md](./omni-metaprompt.md) | Teaches any LLM how to extend Omni for a new domain |

## License

MIT
