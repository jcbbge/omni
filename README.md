# Omni

**Agent-first observability for TypeScript projects.**

The primary consumer of your events isn't a human staring at a dashboard — it's an LLM agent debugging a failure at 3am. Omni gives agents a structured protocol for emitting, querying, and acting on events. Humans get a CLI to observe what agents are doing.

One envelope. Every signal — logs, errors, metrics, traces, decisions — same shape, same storage, same queries.

## Quick Start

```bash
bunx omni init
```

That's it. Zero prompts, zero config. Your project now has a `.omni/` directory and you're ready to emit.

### Programmatic (agent-written code)

```typescript
import { createOmni } from 'omni-cli'

const omni = createOmni()

// Simple log — 1 line, all required fields auto-filled
omni.emit({ message: 'build started' })

// Error with recovery instructions for the next agent
omni.emit({
  kind: 'error',
  severity: 'error',
  message: 'Connection refused on port 5432',
  data: {
    retryable: true,
    max_retries: 3,
    invariants_violated: ['database_available'],
    proposed_actions: [
      { type: 'tool_call', tool: 'restart_postgres', args: {} }
    ]
  }
})

// Query recent errors — structured, typed, ready for LLM consumption
const errors = omni.query({ kind: 'error', since: '5m' })
```

### CLI (human observation)

```bash
# Emit from the terminal
omni emit "deploy started" --kind lifecycle --severity info

# Stream events in real time
omni tail

# Query errors as JSON (pipe to an agent)
omni query --kind error --json
```

## Why Agent-First?

Traditional observability assumes a human will read the logs. Omni assumes an agent will.

**Error events are work orders.** They carry `retryable`, `invariants_violated`, and `proposed_actions` — structured instructions that another agent reads and acts on, not stack traces for a human to squint at.

**Decision events are inter-agent messages.** When one agent decides to retry, patch code, or escalate, it emits a decision event with typed `proposed_actions` (`tool_call | code_patch | prompt_patch | alert`). The next agent picks it up.

**The schema is the contract between three users:**

| User | Role |
|------|------|
| **Developer** | Observes the system through the CLI |
| **Coding agent** | Emits events as it works |
| **Debugging agent** | Queries events, reads recovery instructions, acts |

## Architecture

Three layers, each useful on its own:

```
┌─────────────────────────────────────────────┐
│  CLI                                        │
│  omni init · omni emit · omni tail · query  │
│  Consumer: humans                           │
├─────────────────────────────────────────────┤
│  Library                                    │
│  createOmni() · .emit() · .query()          │
│  Consumer: agent-written code               │
├─────────────────────────────────────────────┤
│  Protocol                                   │
│  TypeScript types · Zod validation · .omni/ │
│  Consumer: agents (discover the contract)   │
└─────────────────────────────────────────────┘
        │
        ▼
   Bun SQLite (WAL mode)
```

**Protocol** — Types, schema validation, and the `.omni/` directory convention. This is what agents read to understand the contract.

**Library** — `createOmni()` returns an instance with `.emit()` and `.query()`. Zero-config. Bun SQLite under the hood.

**CLI** — `omni init`, `omni emit`, `omni tail`, `omni query`. Human-facing tools for observation and debugging.

## The Schema

Every event is one JSON object with 11 required fields:

```typescript
{
  schema_version: "2.0.0",
  ts: "2026-02-11T10:30:45.123Z",    // ISO 8601, UTC
  event_id: "01JGXYZ123ABC...",       // ULID (sortable)
  machine:  { id: "mbp-16" },
  context:  { workspace, session, phase, actor },
  event:    { kind, severity, message }
}
```

Plus an optional `data` field — free-form, keyed by `event.kind`. This is where error contracts, decision payloads, metric values, and span metadata live. The base envelope never changes. Domain-specific richness lives in `data`.

**One envelope everywhere.** A bash script emitting a log and a sophisticated agent emitting a decision with recovery actions use the same 11-field shape. The simplicity lives in the producer. The intelligence lives in the consumer.

## Philosophy

### Indie-first

Runs on a single laptop. No external services. No mandatory databases. Bun SQLite on disk is the default and may be all you ever need.

### Local-first

Events live on disk. Cloud is an optional sync layer, never a dependency.

### Agent-native

The metaprompt (`omni-metaprompt.md`) teaches any LLM how to extend omni for a new domain. Agents don't need documentation — they need a protocol they can discover and use programmatically. That's what `.omni/` provides.

### Wheelbarrow to pickup truck

Start simple. Evolve only as needed. Each stage delivers real value.

| Stage | What You Get |
|-------|-------------|
| **Wheelbarrow** | Local SQLite, basic emit/query, `omni tail` for inspection |
| **Wagon** | Session management, structured error contracts, agent-consumable queries |
| **Bakfiets** | Multi-machine sync, domain extensions via metaprompt, incident detection |
| **Pickup truck** | Optional heavy backends (ClickHouse, Grafana), advanced analytics |

You can stop at any point. Most indie projects never leave the wheelbarrow.

## Source Documents

| File | What It Is |
|------|-----------|
| [omni-spec.md](./omni-spec.md) | Full schema specification (v2.0.0) — the source of truth |
| [omni-schema.json](./omni-schema.json) | JSON Schema for validation |
| [omni-metaprompt.md](./omni-metaprompt.md) | Agent guide for domain extensions |

## License

MIT
