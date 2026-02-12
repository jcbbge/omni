import { Database, type SQLQueryBindings } from "bun:sqlite";
import { OmniEventSchema, type OmniEvent } from "../types/event";
import type {
  StorageAdapter,
  QueryFilters,
  SessionListFilters,
  SessionSummary,
} from "../types/storage";

const CREATE_TABLE = `
CREATE TABLE IF NOT EXISTS events (
  event_id   TEXT PRIMARY KEY,
  ts         TEXT NOT NULL,
  schema_version TEXT NOT NULL,
  machine_id TEXT NOT NULL,
  workspace  TEXT NOT NULL,
  session    TEXT NOT NULL,
  phase      TEXT NOT NULL,
  actor      TEXT NOT NULL,
  kind       TEXT NOT NULL,
  severity   TEXT NOT NULL,
  message    TEXT NOT NULL,
  tags       TEXT,
  data       TEXT NOT NULL
)`;

const CREATE_INDEXES = [
  "CREATE INDEX IF NOT EXISTS idx_events_ts ON events (ts)",
  "CREATE INDEX IF NOT EXISTS idx_events_kind ON events (kind)",
  "CREATE INDEX IF NOT EXISTS idx_events_severity ON events (severity)",
  "CREATE INDEX IF NOT EXISTS idx_events_session ON events (session)",
  "CREATE INDEX IF NOT EXISTS idx_events_workspace ON events (workspace)",
];

const INSERT_SQL = `
INSERT OR REPLACE INTO events
  (event_id, ts, schema_version, machine_id, workspace, session, phase, actor, kind, severity, message, tags, data)
VALUES
  (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`;

export interface SQLiteAdapterOptions {
  dbPath?: string;
}

export class SQLiteAdapter implements StorageAdapter {
  private db: Database;

  constructor(options: SQLiteAdapterOptions = {}) {
    const dbPath = options.dbPath ?? ".omni/db.sqlite";
    this.db = new Database(dbPath, { create: true });
    this.db.exec("PRAGMA journal_mode = WAL");
    this.db.exec("PRAGMA foreign_keys = ON");
    this.db.exec(CREATE_TABLE);
    for (const idx of CREATE_INDEXES) {
      this.db.exec(idx);
    }
  }

  async write(event: OmniEvent): Promise<void> {
    const validated = OmniEventSchema.parse(event);
    this.insertOne(validated);
  }

  async writeBatch(events: OmniEvent[]): Promise<void> {
    const validated = events.map((e) => OmniEventSchema.parse(e));
    const insertStmt = this.db.prepare(INSERT_SQL);
    const tx = this.db.transaction((rows: OmniEvent[]) => {
      for (const ev of rows) {
        insertStmt.run(...this.toRow(ev));
      }
    });
    tx(validated);
  }

  async *query(filters: QueryFilters): AsyncIterableIterator<OmniEvent> {
    const { sql, params } = this.buildQuery(filters);
    const rows = this.db.prepare(sql).all(...(params as SQLQueryBindings[])) as Array<{ data: string }>;
    for (const row of rows) {
      yield JSON.parse(row.data) as OmniEvent;
    }
  }

  async listSessions(filters: SessionListFilters): Promise<SessionSummary[]> {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.workspace) {
      conditions.push("workspace = ?");
      params.push(filters.workspace);
    }
    if (filters.phase) {
      conditions.push("phase = ?");
      params.push(filters.phase);
    }
    if (filters.start_date) {
      conditions.push("ts >= ?");
      params.push(filters.start_date);
    }
    if (filters.end_date) {
      conditions.push("ts <= ?");
      params.push(filters.end_date);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const sql = `
      SELECT
        session,
        workspace,
        phase,
        COUNT(*) as event_count,
        MIN(ts) as first_ts,
        MAX(ts) as last_ts
      FROM events
      ${where}
      GROUP BY session, workspace
      ORDER BY first_ts DESC
    `;

    return this.db.prepare(sql).all(...(params as SQLQueryBindings[])) as SessionSummary[];
  }

  async close(): Promise<void> {
    this.db.close();
  }

  // --- Private helpers ---

  private insertOne(event: OmniEvent): void {
    this.db.prepare(INSERT_SQL).run(...this.toRow(event));
  }

  private toRow(event: OmniEvent): SQLQueryBindings[] {
    return [
      event.event_id,
      event.ts,
      event.schema_version,
      event.machine.id,
      event.context.workspace,
      event.context.session,
      event.context.phase,
      event.context.actor,
      event.event.kind,
      event.event.severity,
      event.event.message,
      event.event.tags ? JSON.stringify(event.event.tags) : null,
      JSON.stringify(event),
    ];
  }

  private buildQuery(filters: QueryFilters): { sql: string; params: unknown[] } {
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (filters.workspace) {
      conditions.push("workspace = ?");
      params.push(filters.workspace);
    }
    if (filters.session) {
      conditions.push("session = ?");
      params.push(filters.session);
    }
    if (filters.phase) {
      conditions.push("phase = ?");
      params.push(filters.phase);
    }
    if (filters.actor) {
      conditions.push("actor = ?");
      params.push(filters.actor);
    }
    if (filters.kind) {
      conditions.push("kind = ?");
      params.push(filters.kind);
    }
    if (filters.severity) {
      conditions.push("severity = ?");
      params.push(filters.severity);
    }
    if (filters.start_ts) {
      conditions.push("ts >= ?");
      params.push(filters.start_ts);
    }
    if (filters.end_ts) {
      conditions.push("ts <= ?");
      params.push(filters.end_ts);
    }


    if (filters.tags && filters.tags.length > 0) {
      // Match events that contain ALL specified tags (exact match via json_each)
      for (const tag of filters.tags) {
        conditions.push(
          "EXISTS (SELECT 1 FROM json_each(tags) WHERE json_each.value = ?)"
        );
        params.push(tag);
      }
    }

    const where =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const limit = filters.limit ? `LIMIT ${Number(filters.limit)}` : "";
    const sql = `SELECT data FROM events ${where} ORDER BY ts ASC ${limit}`;
    return { sql, params };
  }
}