import { describe, test, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { SQLiteAdapter } from "../sqlite";
import type { OmniEvent } from "../../types/event";

function makeEvent(overrides: Partial<OmniEvent> = {}): OmniEvent {
  return {
    schema_version: "2.0.0",
    ts: new Date().toISOString(),
    event_id: `evt-${Math.random().toString(36).slice(2, 10)}`,
    machine: { id: "test-machine" },
    context: {
      workspace: "test-workspace",
      session: "test-session-01",
      phase: "build",
      actor: "builder",
    },
    event: {
      kind: "log",
      severity: "info",
      message: "Test event",
    },
    ...overrides,
  };
}

let tmpDir: string;
let adapter: SQLiteAdapter;

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "omni-test-"));
  adapter = new SQLiteAdapter({ dbPath: join(tmpDir, "test.sqlite") });
});

afterEach(async () => {
  await adapter.close();
  await rm(tmpDir, { recursive: true, force: true });
});

describe("SQLiteAdapter", () => {
  test("write and query single event", async () => {
    const event = makeEvent({ event: { kind: "log", severity: "info", message: "hello" } });
    await adapter.write(event);

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({})) {
      results.push(e);
    }

    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe(event.event_id);
    expect(results[0].event.message).toBe("hello");
    expect(results[0].schema_version).toBe("2.0.0");
  });

  test("write rejects invalid event", async () => {
    const bad = { event_id: "x" } as unknown as OmniEvent;
    expect(adapter.write(bad)).rejects.toThrow();
  });

  test("writeBatch inserts multiple events in a transaction", async () => {
    const events = Array.from({ length: 10 }, (_, i) =>
      makeEvent({
        event_id: `batch-${i}`,
        ts: new Date(Date.now() + i * 1000).toISOString(),
        event: { kind: "metric", severity: "info", message: `metric ${i}` },
      })
    );
    await adapter.writeBatch(events);

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({})) {
      results.push(e);
    }
    expect(results).toHaveLength(10);
  });

  test("writeBatch rolls back on validation error", async () => {
    const good = makeEvent({ event_id: "good-1" });
    const bad = { event_id: "bad" } as unknown as OmniEvent;

    expect(adapter.writeBatch([good, bad])).rejects.toThrow();

    // Nothing should have been inserted
    const results: OmniEvent[] = [];
    for await (const e of adapter.query({})) {
      results.push(e);
    }
    expect(results).toHaveLength(0);
  });

  test("query by kind", async () => {
    await adapter.write(makeEvent({ event_id: "e1", event: { kind: "error", severity: "error", message: "fail" } }));
    await adapter.write(makeEvent({ event_id: "e2", event: { kind: "log", severity: "info", message: "ok" } }));

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ kind: "error" })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event.kind).toBe("error");
  });

  test("query by severity", async () => {
    await adapter.write(makeEvent({ event_id: "s1", event: { kind: "log", severity: "warn", message: "warning" } }));
    await adapter.write(makeEvent({ event_id: "s2", event: { kind: "log", severity: "info", message: "info" } }));

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ severity: "warn" })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event.severity).toBe("warn");
  });

  test("query by time range", async () => {
    const base = new Date("2026-01-15T00:00:00.000Z");
    await adapter.write(makeEvent({ event_id: "t1", ts: new Date(base.getTime()).toISOString() }));
    await adapter.write(makeEvent({ event_id: "t2", ts: new Date(base.getTime() + 3600000).toISOString() }));
    await adapter.write(makeEvent({ event_id: "t3", ts: new Date(base.getTime() + 7200000).toISOString() }));

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({
      start_ts: new Date(base.getTime() + 1800000).toISOString(),
      end_ts: new Date(base.getTime() + 5400000).toISOString(),
    })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe("t2");
  });

  test("query by session", async () => {
    await adapter.write(makeEvent({ event_id: "ss1", context: { workspace: "w", session: "sess-a", phase: "build", actor: "builder" } }));
    await adapter.write(makeEvent({ event_id: "ss2", context: { workspace: "w", session: "sess-b", phase: "build", actor: "builder" } }));

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ session: "sess-a" })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].context.session).toBe("sess-a");
  });

  test("query with limit", async () => {
    for (let i = 0; i < 5; i++) {
      await adapter.write(makeEvent({ event_id: `lim-${i}`, ts: new Date(Date.now() + i * 1000).toISOString() }));
    }
    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ limit: 2 })) {
      results.push(e);
    }
    expect(results).toHaveLength(2);
  });

  test("query by tags", async () => {
    await adapter.write(
      makeEvent({
        event_id: "tag1",
        event: { kind: "log", severity: "info", message: "tagged", tags: ["deploy", "prod"] },
      })
    );
    await adapter.write(
      makeEvent({
        event_id: "tag2",
        event: { kind: "log", severity: "info", message: "untagged" },
      })
    );

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ tags: ["deploy"] })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe("tag1");
  });

  test("tag query uses exact match — 'prod' does NOT match 'production'", async () => {
    await adapter.write(
      makeEvent({
        event_id: "tag-production",
        event: { kind: "log", severity: "info", message: "tagged production", tags: ["production"] },
      })
    );
    await adapter.write(
      makeEvent({
        event_id: "tag-prod",
        event: { kind: "log", severity: "info", message: "tagged prod", tags: ["prod", "deploy"] },
      })
    );

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ tags: ["prod"] })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe("tag-prod");
  });

  test("tag query matches exact tag among multiple tags", async () => {
    await adapter.write(
      makeEvent({
        event_id: "multi-tag",
        event: { kind: "log", severity: "info", message: "multi", tags: ["deploy", "staging", "v2"] },
      })
    );

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ tags: ["staging"] })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe("multi-tag");
  });

  test("tag query with multiple tags requires ALL tags present", async () => {
    await adapter.write(
      makeEvent({
        event_id: "has-both",
        event: { kind: "log", severity: "info", message: "both", tags: ["deploy", "prod"] },
      })
    );
    await adapter.write(
      makeEvent({
        event_id: "has-one",
        event: { kind: "log", severity: "info", message: "one", tags: ["deploy"] },
      })
    );

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({ tags: ["deploy", "prod"] })) {
      results.push(e);
    }
    expect(results).toHaveLength(1);
    expect(results[0].event_id).toBe("has-both");
  });

  test("listSessions returns distinct sessions with counts", async () => {
    await adapter.write(makeEvent({ event_id: "ls1", context: { workspace: "w1", session: "sess-1", phase: "build", actor: "builder" } }));
    await adapter.write(makeEvent({ event_id: "ls2", context: { workspace: "w1", session: "sess-1", phase: "build", actor: "builder" }, ts: new Date(Date.now() + 1000).toISOString() }));
    await adapter.write(makeEvent({ event_id: "ls3", context: { workspace: "w1", session: "sess-2", phase: "build", actor: "builder" } }));

    const sessions = await adapter.listSessions({});
    expect(sessions).toHaveLength(2);

    const sess1 = sessions.find((s) => s.session === "sess-1");
    expect(sess1).toBeDefined();
    expect(sess1!.event_count).toBe(2);
    expect(sess1!.workspace).toBe("w1");
  });

  test("listSessions filters by workspace", async () => {
    await adapter.write(makeEvent({ event_id: "lsw1", context: { workspace: "w1", session: "s1", phase: "build", actor: "builder" } }));
    await adapter.write(makeEvent({ event_id: "lsw2", context: { workspace: "w2", session: "s2", phase: "build", actor: "builder" } }));

    const sessions = await adapter.listSessions({ workspace: "w1" });
    expect(sessions).toHaveLength(1);
    expect(sessions[0].workspace).toBe("w1");
  });

  test("round-trip preserves full event data", async () => {
    const event = makeEvent({
      event_id: "rt-1",
      source: { type: "application", name: "test-app", version: "1.0.0" },
      data: { custom_field: "hello", nested: { a: 1 } },
      parent: { trace_id: "trace-123", span_id: "span-456" },
    });
    await adapter.write(event);

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({})) {
      results.push(e);
    }

    expect(results).toHaveLength(1);
    const result = results[0];
    expect(result.event_id).toBe("rt-1");
    expect(result.source?.name).toBe("test-app");
    expect(result.data).toEqual({ custom_field: "hello", nested: { a: 1 } });
    expect(result.parent?.trace_id).toBe("trace-123");
  });

  test("query returns events ordered by ts ascending", async () => {
    const base = Date.now();
    await adapter.write(makeEvent({ event_id: "ord-3", ts: new Date(base + 3000).toISOString() }));
    await adapter.write(makeEvent({ event_id: "ord-1", ts: new Date(base + 1000).toISOString() }));
    await adapter.write(makeEvent({ event_id: "ord-2", ts: new Date(base + 2000).toISOString() }));

    const results: OmniEvent[] = [];
    for await (const e of adapter.query({})) {
      results.push(e);
    }
    expect(results.map((e) => e.event_id)).toEqual(["ord-1", "ord-2", "ord-3"]);
  });
});
