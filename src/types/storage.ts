import { z } from "zod";
import type { OmniEvent } from "./event";

// =============================================================================
// §6.2 Storage Adapter Interface
// =============================================================================

/** Filters for querying events */
export const QueryFiltersSchema = z.object({
  workspace: z.string().optional(),
  session: z.string().optional(),
  phase: z.string().optional(),
  actor: z.string().optional(),
  kind: z.string().optional(),
  severity: z.string().optional(),
  start_ts: z.string().optional(),
  end_ts: z.string().optional(),
  /** Sugar: relative time like "5m", "1h", "2d" or ISO timestamp. Resolved to start_ts. */
  since: z.string().optional(),
  tags: z.array(z.string()).optional(),
  limit: z.number().int().positive().optional(),
});
export type QueryFilters = z.infer<typeof QueryFiltersSchema>;

/** Filters for listing sessions */
export const SessionListFiltersSchema = z.object({
  workspace: z.string().optional(),
  phase: z.string().optional(),
  start_date: z.string().optional(),
  end_date: z.string().optional(),
});
export type SessionListFilters = z.infer<typeof SessionListFiltersSchema>;

/** Summary of a session returned by listSessions */
export const SessionSummarySchema = z.object({
  session: z.string(),
  workspace: z.string(),
  phase: z.string().optional(),
  event_count: z.number(),
  first_ts: z.string(),
  last_ts: z.string(),
});
export type SessionSummary = z.infer<typeof SessionSummarySchema>;

/** Storage adapter interface — any backend must implement this */
export interface StorageAdapter {
  write(event: OmniEvent): Promise<void>;
  writeBatch(events: OmniEvent[]): Promise<void>;
  query(filters: QueryFilters): AsyncIterableIterator<OmniEvent>;
  listSessions(filters: SessionListFilters): Promise<SessionSummary[]>;
  close(): Promise<void>;
}

