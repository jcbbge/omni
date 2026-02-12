import { createOmni } from "../core/omni";
import type { QueryFilters } from "../types";
import {
  hasFlag,
  parseFilterFlags,
  formatEventCompact,
  formatEventJson,
} from "./utils";

const POLL_INTERVAL_MS = 500;

/**
 * `omni tail` — stream events in real-time by polling SQLite.
 *
 * Usage:
 *   omni tail                          — all events
 *   omni tail --kind error             — filter by kind
 *   omni tail --severity error,critical — filter by severity
 *   omni tail --json                   — one JSON object per line
 *   Ctrl+C to stop
 */
export async function tailCommand(args: string[]): Promise<void> {
  const jsonMode = hasFlag(args, "json");
  const filters = parseFilterFlags(args);

  const omni = await createOmni();
  let lastEventId: string | null = null;
  let running = true;

  // Graceful shutdown on Ctrl+C
  const cleanup = () => {
    running = false;
  };
  process.on("SIGINT", cleanup);
  process.on("SIGTERM", cleanup);

  if (!jsonMode) {
    console.error("Tailing events... (Ctrl+C to stop)");
  }

  // Seed: get the latest event ID so we only show new events
  try {
    const seedEvents = await omni.query({ ...filters, limit: 1 });
    if (seedEvents.length > 0) {
      lastEventId = seedEvents[0].event_id;
    }
  } catch {
    // No events yet, that's fine
  }

  // Poll loop
  while (running) {
    try {
      const pollFilters: QueryFilters = { ...filters };

      const events = await omni.query(pollFilters);

      for (const event of events) {
        // Skip events we've already seen (ULIDs are sortable)
        if (lastEventId && event.event_id <= lastEventId) {
          continue;
        }

        if (jsonMode) {
          console.log(formatEventJson(event));
        } else {
          console.log(formatEventCompact(event));
        }

        lastEventId = event.event_id;
      }
    } catch (err) {
      if (running) {
        console.error(`Error polling events: ${err}`);
      }
    }

    if (running) {
      await Bun.sleep(POLL_INTERVAL_MS);
    }
  }

  await omni.close();

  if (!jsonMode) {
    console.error("\nStopped.");
  }
}

