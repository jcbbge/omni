import type { OmniEvent, QueryFilters } from "../types";
import { parseSince } from "../core/time";
// Re-export parseSince from shared location for backward compatibility
export { parseSince } from "../core/time";

// =============================================================================
// Arg parsing helpers
// =============================================================================

/** Extract a flag value from argv: --flag value or --flag=value */
export function getFlag(args: string[], flag: string): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === `--${flag}` && i + 1 < args.length) {
      return args[i + 1];
    }
    if (args[i].startsWith(`--${flag}=`)) {
      return args[i].slice(`--${flag}=`.length);
    }
  }
  return undefined;
}

/** Check if a boolean flag is present */
export function hasFlag(args: string[], flag: string): boolean {
  return args.includes(`--${flag}`);
}

/** Build QueryFilters from common CLI flags */
export function parseFilterFlags(args: string[]): QueryFilters {
  const filters: QueryFilters = {};

  const kind = getFlag(args, "kind");
  if (kind) filters.kind = kind;

  const severity = getFlag(args, "severity");
  if (severity) filters.severity = severity;

  const session = getFlag(args, "session");
  if (session) filters.session = session;

  const since = getFlag(args, "since");
  if (since) filters.start_ts = parseSince(since);

  const limit = getFlag(args, "limit");
  if (limit) {
    const n = parseInt(limit, 10);
    if (isNaN(n) || n <= 0) {
      throw new Error(`Invalid limit: "${limit}". Must be a positive integer.`);
    }
    filters.limit = n;
  }

  return filters;
}

// =============================================================================
// Output formatting
// =============================================================================

/** Format a timestamp for compact display */
function formatTs(ts: string): string {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

/** Severity color codes (ANSI) */
const SEVERITY_COLORS: Record<string, string> = {
  debug: "\x1b[90m",    // gray
  info: "\x1b[36m",     // cyan
  warn: "\x1b[33m",     // yellow
  error: "\x1b[31m",    // red
  critical: "\x1b[35m", // magenta
};
const RESET = "\x1b[0m";

/** Format a single event as compact human-readable line */
export function formatEventCompact(event: OmniEvent): string {
  const ts = formatTs(event.ts);
  const sev = event.event.severity;
  const kind = event.event.kind;
  const msg = event.event.message;
  const color = SEVERITY_COLORS[sev] ?? "";
  return `${color}[${ts}] [${sev.toUpperCase().padEnd(8)}] [${kind}]${RESET} ${msg}`;
}

/** Format an event as a single JSON line (for --json mode) */
export function formatEventJson(event: OmniEvent): string {
  return JSON.stringify(event);
}

