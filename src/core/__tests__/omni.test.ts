import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "fs";
import { join } from "path";
import { tmpdir } from "os";
import { Omni } from "../omni";
import { resolveConfig, findOmniDir } from "../config";
import { createOmni } from "../omni";
import { parseSince } from "../time";
import type { OmniEvent, StorageAdapter, QueryFilters, SessionListFilters, SessionSummary } from "../../types";

// =============================================================================
// In-memory storage adapter for testing
// =============================================================================

class MemoryAdapter implements StorageAdapter {
  events: OmniEvent[] = [];

  async write(event: OmniEvent): Promise<void> {
    this.events.push(event);
  }

  async writeBatch(events: OmniEvent[]): Promise<void> {
    this.events.push(...events);
  }

  lastQueryFilters: QueryFilters = {};

  async *query(filters: QueryFilters): AsyncIterableIterator<OmniEvent> {
    this.lastQueryFilters = filters;
    for (const event of this.events) {
      if (filters.kind && event.event.kind !== filters.kind) continue;
      if (filters.severity && event.event.severity !== filters.severity) continue;
      if (filters.workspace && event.context.workspace !== filters.workspace) continue;
      if (filters.session && event.context.session !== filters.session) continue;
      if (filters.start_ts && event.ts < filters.start_ts) continue;
      if (filters.limit && (yield event, false)) break;
      yield event;
    }
  }

  async listSessions(_filters: SessionListFilters): Promise<SessionSummary[]> {
    return [];
  }

  async close(): Promise<void> {}
}

// =============================================================================
// Tests
// =============================================================================

describe("resolveConfig", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "omni-test-"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
    // Clean env vars
    delete process.env.OMNI_WORKSPACE;
    delete process.env.OMNI_PHASE;
    delete process.env.OMNI_SESSION;
    delete process.env.OMNI_MACHINE_ID;
    delete process.env.OMNI_ACTOR;
  });

  it("returns defaults when no project config exists", () => {
    const config = resolveConfig({ cwd: tempDir });
    expect(config.schemaVersion).toBe("2.0.0");
    // phase and actor may come from global config (~/.omni/config.json)
    // so just verify they're non-empty strings
    expect(config.context.phase).toBeTruthy();
    expect(config.context.actor).toBeTruthy();
    expect(config.omniDir).toBeNull();
  });

  it("discovers .omni/ directory", () => {
    const omniDir = join(tempDir, ".omni");
    mkdirSync(omniDir);
    const config = resolveConfig({ cwd: tempDir });
    expect(config.omniDir).toBe(omniDir);
  });

  it("reads project config from .omni/config.json", () => {
    mkdirSync(join(tempDir, ".omni"));
    writeFileSync(
      join(tempDir, ".omni", "config.json"),
      JSON.stringify({
        schema_version: "2.0.0",
        workspace: "test-project",
        phase: "prod",
        defaults: { actor: "worker", tags: ["test"] },
      })
    );
    const config = resolveConfig({ cwd: tempDir });
    expect(config.context.workspace).toBe("test-project");
    expect(config.context.phase).toBe("prod");
    expect(config.context.actor).toBe("worker");
    expect(config.tags).toEqual(["test"]);
  });

  it("env vars override project config", () => {
    mkdirSync(join(tempDir, ".omni"));
    writeFileSync(
      join(tempDir, ".omni", "config.json"),
      JSON.stringify({ schema_version: "2.0.0", workspace: "from-file" })
    );
    process.env.OMNI_WORKSPACE = "from-env";
    process.env.OMNI_PHASE = "meta";
    process.env.OMNI_MACHINE_ID = "test-machine";

    const config = resolveConfig({ cwd: tempDir });
    expect(config.context.workspace).toBe("from-env");
    expect(config.context.phase).toBe("meta");
    expect(config.machine.id).toBe("test-machine");
  });

  it("detects project name from package.json", () => {
    mkdirSync(join(tempDir, ".omni"));
    writeFileSync(
      join(tempDir, "package.json"),
      JSON.stringify({ name: "my-cool-project" })
    );
    const config = resolveConfig({ cwd: tempDir });
    expect(config.context.project).toBe("my-cool-project");
  });
});

describe("findOmniDir", () => {
  it("returns null when no .omni/ exists", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "omni-find-"));
    expect(findOmniDir(tempDir)).toBeNull();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("walks up directories to find .omni/", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "omni-walk-"));
    const omniDir = join(tempDir, ".omni");
    mkdirSync(omniDir);
    const deepDir = join(tempDir, "a", "b", "c");
    mkdirSync(deepDir, { recursive: true });

    expect(findOmniDir(deepDir)).toBe(omniDir);
    rmSync(tempDir, { recursive: true, force: true });
  });
});

describe("Omni.emit", () => {
  let adapter: MemoryAdapter;
  let omni: Omni;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "omni-emit-"));
    mkdirSync(join(tempDir, ".omni"));
    adapter = new MemoryAdapter();
    const config = resolveConfig({ cwd: tempDir });
    omni = new Omni(config, adapter);
  });

  afterEach(async () => {
    await omni.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("produces a complete valid event from minimal input", async () => {
    const event = await omni.emit({ message: "hello" });

    // All 11 required fields present
    expect(event.schema_version).toBe("2.0.0");
    expect(event.ts).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(event.ts).toMatch(/Z$/);
    expect(event.event_id).toHaveLength(26); // ULID is 26 chars
    expect(event.machine.id).toBeTruthy();
    expect(event.context.workspace).toBeTruthy();
    expect(event.context.session).toBeTruthy();
    expect(event.context.phase).toBeTruthy();
    expect(event.context.actor).toBeTruthy();
    expect(event.event.kind).toBe("log");
    expect(event.event.severity).toBe("info");
    expect(event.event.message).toBe("hello");

    // Stored
    expect(adapter.events).toHaveLength(1);
    expect(adapter.events[0]).toBe(event);
  });

  it("generates unique ULIDs", async () => {
    const e1 = await omni.emit({ message: "first" });
    const e2 = await omni.emit({ message: "second" });
    expect(e1.event_id).not.toBe(e2.event_id);
  });

  it("uses kind and severity from input", async () => {
    const event = await omni.emit({
      message: "something broke",
      kind: "error",
      severity: "error",
    });
    expect(event.event.kind).toBe("error");
    expect(event.event.severity).toBe("error");
  });

  it("includes data field when provided", async () => {
    const event = await omni.emit({
      message: "Database connection failed",
      kind: "error",
      severity: "error",
      data: {
        error_type: "ConnectionError",
        code: "ECONNREFUSED",
        retryable: true,
        transient: true,
        invariants_violated: [],
      },
    });

    expect(event.data).toBeDefined();
    expect(event.data!.error_type).toBe("ConnectionError");
    expect(event.data!.retryable).toBe(true);
  });

  it("merges config tags with emit tags", async () => {
    // Config has no tags by default (tempDir has no .omni.json with tags)
    const event = await omni.emit({
      message: "tagged",
      tags: ["custom-tag"],
    });
    expect(event.event.tags).toContain("custom-tag");
  });

  it("includes source when provided", async () => {
    const event = await omni.emit({
      message: "from app",
      source: { type: "application", name: "test-app", version: "1.0.0" },
    });
    expect(event.source).toBeDefined();
    expect(event.source!.name).toBe("test-app");
  });

  it("includes parent when provided", async () => {
    const event = await omni.emit({
      message: "child span",
      parent: { trace_id: "trace-123", span_id: "span-456" },
    });
    expect(event.parent).toBeDefined();
    expect(event.parent!.trace_id).toBe("trace-123");
  });

  it("allows context overrides per-emit", async () => {
    const event = await omni.emit({
      message: "override test",
      context: { actor: "worker", phase: "prod" },
    });
    expect(event.context.actor).toBe("worker");
    expect(event.context.phase).toBe("prod");
  });
});

describe("Omni.query", () => {
  let adapter: MemoryAdapter;
  let omni: Omni;
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "omni-query-"));
    mkdirSync(join(tempDir, ".omni"));
    adapter = new MemoryAdapter();
    const config = resolveConfig({ cwd: tempDir });
    omni = new Omni(config, adapter);
  });

  afterEach(async () => {
    await omni.close();
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("returns all events with empty filters", async () => {
    await omni.emit({ message: "one" });
    await omni.emit({ message: "two" });

    const results = await omni.query();
    expect(results).toHaveLength(2);
  });

  it("filters by kind", async () => {
    await omni.emit({ message: "log msg" });
    await omni.emit({ message: "error msg", kind: "error", severity: "error" });

    const errors = await omni.query({ kind: "error" });
    expect(errors).toHaveLength(1);
    expect(errors[0].event.kind).toBe("error");
  });

  it("resolves since sugar to start_ts", async () => {
    await omni.emit({ message: "test event" });

    // Query with since — should resolve to start_ts before hitting storage
    await omni.query({ since: "5m" });

    // Verify the adapter received start_ts (not since)
    expect(adapter.lastQueryFilters.start_ts).toBeDefined();
    expect(adapter.lastQueryFilters.since).toBeUndefined();

    // The resolved timestamp should be roughly 5 minutes ago
    const resolved = new Date(adapter.lastQueryFilters.start_ts!).getTime();
    const fiveMinAgo = Date.now() - 5 * 60 * 1000;
    expect(Math.abs(resolved - fiveMinAgo)).toBeLessThan(2000); // within 2s tolerance
  });

  it("since takes precedence over start_ts", async () => {
    await omni.emit({ message: "test event" });

    const oldTs = "2020-01-01T00:00:00.000Z";
    await omni.query({ since: "1h", start_ts: oldTs });

    // since should override start_ts
    const resolved = new Date(adapter.lastQueryFilters.start_ts!).getTime();
    const oneHourAgo = Date.now() - 60 * 60 * 1000;
    expect(Math.abs(resolved - oneHourAgo)).toBeLessThan(2000);
  });
});

describe("parseSince", () => {
  it("parses minutes", () => {
    const result = parseSince("5m");
    const expected = Date.now() - 5 * 60 * 1000;
    expect(Math.abs(new Date(result).getTime() - expected)).toBeLessThan(1000);
  });

  it("parses hours", () => {
    const result = parseSince("2h");
    const expected = Date.now() - 2 * 60 * 60 * 1000;
    expect(Math.abs(new Date(result).getTime() - expected)).toBeLessThan(1000);
  });

  it("parses days", () => {
    const result = parseSince("1d");
    const expected = Date.now() - 24 * 60 * 60 * 1000;
    expect(Math.abs(new Date(result).getTime() - expected)).toBeLessThan(1000);
  });

  it("parses ISO timestamps", () => {
    const iso = "2024-01-15T10:30:00.000Z";
    expect(parseSince(iso)).toBe(iso);
  });

  it("throws on invalid input", () => {
    expect(() => parseSince("invalid")).toThrow("Invalid time range");
  });
});

describe("createOmni", () => {
  let tempDir: string;

  beforeEach(() => {
    tempDir = mkdtempSync(join(tmpdir(), "omni-factory-"));
    mkdirSync(join(tempDir, ".omni"));
  });

  afterEach(() => {
    rmSync(tempDir, { recursive: true, force: true });
  });

  it("works with a custom storage adapter", async () => {
    const adapter = new MemoryAdapter();
    const omni = await createOmni({ cwd: tempDir, storage: adapter });

    const event = await omni.emit({ message: "factory test" });
    expect(event.event.message).toBe("factory test");
    expect(adapter.events).toHaveLength(1);

    await omni.close();
  });

  it("full round-trip: emit then query", async () => {
    const adapter = new MemoryAdapter();
    const omni = await createOmni({ cwd: tempDir, storage: adapter });

    await omni.emit({ message: "started testing" });
    await omni.emit({
      message: "something broke",
      kind: "error",
      severity: "error",
      data: { retryable: true },
    });
    await omni.emit({
      message: "decided to retry",
      kind: "decision",
      severity: "info",
    });

    const all = await omni.query();
    expect(all).toHaveLength(3);

    const errors = await omni.query({ kind: "error" });
    expect(errors).toHaveLength(1);
    expect(errors[0].data!.retryable).toBe(true);

    await omni.close();
  });
});

