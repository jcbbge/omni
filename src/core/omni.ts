import { ulid } from "ulid";
import { resolveConfig, type ResolvedConfig, type CreateConfigOpts } from "./config";
import { OmniEventSchema, type OmniEvent, type QueryFilters, type SessionListFilters, type SessionSummary, type StorageAdapter } from "../types";
import { parseSince } from "./time";

// =============================================================================
// Partial event — what the user provides to emit()
// =============================================================================

/** Minimal input for emit(). Only `message` is truly required. */
export interface EmitInput {
  /** Event message (required) */
  message: string;
  /** Event kind — defaults to "log" */
  kind?: string;
  /** Severity — defaults to "info" */
  severity?: "debug" | "info" | "warn" | "error" | "critical";
  /** Tags */
  tags?: string[];
  /** Free-form structured data */
  data?: Record<string, unknown>;
  /** Source info */
  source?: {
    type?: string;
    name?: string;
    version?: string;
    pid?: number;
    cwd?: string;
  };
  /** Parent context for causal tracing */
  parent?: {
    trace_id?: string;
    span_id?: string;
    session_id?: string;
  };
  /** Override context fields */
  context?: Partial<{
    workspace: string;
    session: string;
    phase: string;
    actor: string;
    project: string;
  }>;
}

// =============================================================================
// Omni instance — the main API surface
// =============================================================================

export class Omni {
  readonly config: ResolvedConfig;
  private storage: StorageAdapter;

  constructor(config: ResolvedConfig, storage: StorageAdapter) {
    this.config = config;
    this.storage = storage;
  }

  /**
   * Emit an event. Fills in ALL defaults from config.
   * Minimum viable: omni.emit({ message: 'hello' })
   */
  async emit(input: EmitInput): Promise<OmniEvent> {
    const now = new Date().toISOString();

    const event: OmniEvent = {
      schema_version: this.config.schemaVersion,
      ts: now,
      event_id: ulid(),
      machine: {
        id: this.config.machine.id,
        ...(this.config.machine.hostname && { hostname: this.config.machine.hostname }),
        ...(this.config.machine.os && { os: this.config.machine.os }),
        ...(this.config.machine.arch && { arch: this.config.machine.arch }),
      },
      context: {
        workspace: input.context?.workspace ?? this.config.context.workspace,
        session: input.context?.session ?? this.config.context.session,
        phase: input.context?.phase ?? this.config.context.phase,
        actor: input.context?.actor ?? this.config.context.actor,
        ...(input.context?.project || this.config.context.project
          ? { project: input.context?.project ?? this.config.context.project }
          : {}),
      },
      event: {
        kind: input.kind ?? "log",
        severity: input.severity ?? "info",
        message: input.message,
        ...(input.tags || this.config.tags.length > 0
          ? { tags: [...(this.config.tags ?? []), ...(input.tags ?? [])] }
          : {}),
      },
      ...(input.source ? { source: input.source } : {}),
      ...(input.data ? { data: input.data } : {}),
      ...(input.parent ? { parent: input.parent } : {}),
    };

    // Validate
    OmniEventSchema.parse(event);

    // Write to storage
    await this.storage.write(event);

    return event;
  }

  /**
   * Query events from storage. Returns an array of events.
   * Supports `since` sugar: "5m", "1h", "2d", or ISO timestamp → resolved to `start_ts`.
   */
  async query(filters: QueryFilters = {}): Promise<OmniEvent[]> {
    // Resolve `since` → `start_ts` (since takes precedence)
    const resolved = { ...filters };
    if (resolved.since) {
      resolved.start_ts = parseSince(resolved.since);
      delete resolved.since;
    }

    const results: OmniEvent[] = [];
    for await (const event of this.storage.query(resolved)) {
      results.push(event);
    }
    return results;
  }

  /**
   * List sessions from storage.
   */
  async listSessions(filters: SessionListFilters = {}): Promise<SessionSummary[]> {
    return this.storage.listSessions(filters);
  }

  /**
   * Clean up resources (close storage adapter).
   */
  async close(): Promise<void> {
    await this.storage.close();
  }
}

// =============================================================================
// Factory — createOmni(opts?)
// =============================================================================

export interface CreateOmniOpts extends CreateConfigOpts {
  /** Provide a custom storage adapter (skips auto-creation) */
  storage?: StorageAdapter;
}

/**
 * Create an Omni instance.
 * Auto-discovers .omni/ directory and creates SQLite storage by default.
 */
export async function createOmni(opts: CreateOmniOpts = {}): Promise<Omni> {
  const config = resolveConfig(opts);

  let storage: StorageAdapter;

  if (opts.storage) {
    storage = opts.storage;
  } else {
    // Dynamically import the SQLite adapter
    try {
      const { SQLiteAdapter } = await import("../storage/sqlite");
      storage = new SQLiteAdapter({ dbPath: config.storage.dbPath });
    } catch {
      throw new Error(
        "SQLite storage adapter not available. " +
        "Provide a custom storage adapter via opts.storage, " +
        "or ensure src/storage/sqlite.ts is built."
      );
    }
  }

  return new Omni(config, storage);
}

