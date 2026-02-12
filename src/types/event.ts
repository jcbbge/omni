import { z } from "zod";

// --- Severity ---

export const SeveritySchema = z.enum([
  "debug",
  "info",
  "warn",
  "error",
  "critical",
]);
export type Severity = z.infer<typeof SeveritySchema>;

// --- Standard Event Kinds ---

export const StandardEventKindSchema = z.enum([
  "log",
  "error",
  "metric",
  "llm_call",
  "decision",
  "span",
  "run",
  "edit",
  "note",
  "session_summary",
]);
export type StandardEventKind = z.infer<typeof StandardEventKindSchema>;

// --- Machine ---

export const MachineSchema = z.object({
  id: z.string().min(1).max(64),
  hostname: z.string().optional(),
  os: z.string().optional(),
  arch: z.string().optional(),
});
export type Machine = z.infer<typeof MachineSchema>;

// --- Context ---

export const ContextSchema = z.object({
  workspace: z.string().min(1).max(64),
  session: z.string().min(1).max(128),
  phase: z.string(),
  actor: z.string().min(1).max(64),
  project: z.string().optional(),
});
export type Context = z.infer<typeof ContextSchema>;

// --- Event Info ---

export const EventInfoSchema = z.object({
  kind: z.string().min(1).max(128),
  severity: SeveritySchema,
  message: z.string().min(1).max(1024),
  tags: z.array(z.string()).optional(),
});
export type EventInfo = z.infer<typeof EventInfoSchema>;

// --- Source ---

export const SourceSchema = z.object({
  type: z.string().optional(),
  name: z.string().optional(),
  version: z.string().optional(),
  pid: z.number().int().optional(),
  cwd: z.string().optional(),
});
export type Source = z.infer<typeof SourceSchema>;

// --- Parent ---

export const ParentSchema = z.object({
  trace_id: z.string().optional(),
  span_id: z.string().optional(),
  session_id: z.string().optional(),
});
export type Parent = z.infer<typeof ParentSchema>;

// --- Base Event Envelope ---

export const OmniEventSchema = z.object({
  // Required fields (11 total: schema_version, ts, event_id, machine.id,
  // context.workspace, context.session, context.phase, context.actor,
  // event.kind, event.severity, event.message)
  schema_version: z.string().regex(/^\d+\.\d+\.\d+$/),
  ts: z.string().datetime({ offset: true }),
  event_id: z.string(),
  machine: MachineSchema,
  context: ContextSchema,
  event: EventInfoSchema,

  // Optional fields
  source: SourceSchema.optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  parent: ParentSchema.optional(),
});
export type OmniEvent = z.infer<typeof OmniEventSchema>;

