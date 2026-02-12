import { createOmni, type Omni } from "../core/omni";
import type { OmniEvent } from "../types";
import {
  hasFlag,
  parseFilterFlags,
  formatEventCompact,
  formatEventJson,
} from "./utils";

const DEFAULT_LIMIT = 50;

/**
 * `omni query` — query past events.
 *
 * Usage:
 *   omni query                     — last 50 events
 *   omni query --kind error        — filter by kind
 *   omni query --since 1h          — time range
 *   omni query --session <name>    — filter by session
 *   omni query --limit 100         — control result count
 *   omni query --json              — newline-delimited JSON
 *   omni query --sessions          — list all sessions
 */
export async function queryCommand(args: string[]): Promise<void> {
  const jsonMode = hasFlag(args, "json");
  const sessionsMode = hasFlag(args, "sessions");

  const omni = await createOmni();

  try {
    if (sessionsMode) {
      await listSessions(omni, jsonMode);
    } else {
      await queryEvents(omni, args, jsonMode);
    }
  } finally {
    await omni.close();
  }
}

/** List all sessions with counts and time ranges */
async function listSessions(omni: Omni, jsonMode: boolean): Promise<void> {
  const sessions = await omni.listSessions({});

  if (jsonMode) {
    for (const session of sessions) {
      console.log(JSON.stringify(session));
    }
    return;
  }

  if (sessions.length === 0) {
    console.log("No sessions found.");
    return;
  }

  // Human-readable table
  const header = `${"SESSION".padEnd(30)} ${"EVENTS".padStart(6)} ${"FIRST EVENT".padEnd(20)} ${"LAST EVENT".padEnd(20)}`;
  console.log(header);
  console.log("-".repeat(header.length));

  for (const s of sessions) {
    const first = new Date(s.first_ts).toLocaleString();
    const last = new Date(s.last_ts).toLocaleString();
    console.log(
      `${s.session.padEnd(30)} ${String(s.event_count).padStart(6)} ${first.padEnd(20)} ${last.padEnd(20)}`
    );
  }
}

/** Query events with filters */
async function queryEvents(
  omni: Omni,
  args: string[],
  jsonMode: boolean
): Promise<void> {
  const filters = parseFilterFlags(args);

  // Default limit if not specified
  if (!filters.limit) {
    filters.limit = DEFAULT_LIMIT;
  }

  const events: OmniEvent[] = await omni.query(filters);

  if (jsonMode) {
    for (const event of events) {
      console.log(formatEventJson(event));
    }
    return;
  }

  if (events.length === 0) {
    console.log("No events found.");
    return;
  }

  // Human-readable table
  const header = `${"TIMESTAMP".padEnd(12)} ${"SEVERITY".padEnd(10)} ${"KIND".padEnd(15)} MESSAGE`;
  console.log(header);
  console.log("-".repeat(80));

  for (const event of events) {
    console.log(formatEventCompact(event));
  }

  console.log(`\n${events.length} event(s) returned.`);
}

