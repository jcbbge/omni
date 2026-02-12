import { z } from "zod";

// =============================================================================
// §4.1 kind: "error"
// =============================================================================

export const ErrorDataSchema = z.object({
  error_type: z.string().optional(),
  code: z.string().optional(),
  message: z.string().optional(),
  stack: z.string().optional(),
  file: z.string().optional(),
  line: z.number().optional(),
  raw_output: z.unknown().optional(),
  retryable: z.boolean().optional(),
  transient: z.boolean().optional(),
  invariants_violated: z.array(z.string()).optional(),
  request_context: z.record(z.string(), z.unknown()).optional(),
});
export type ErrorData = z.infer<typeof ErrorDataSchema>;

// =============================================================================
// §4.2 kind: "metric"
// =============================================================================

export const MetricDataSchema = z.object({
  metric_name: z.string().optional(),
  value: z.number().optional(),
  unit: z.string().optional(),
  aggregation: z.string().optional(),
  dimensions: z.record(z.string(), z.unknown()).optional(),
});
export type MetricData = z.infer<typeof MetricDataSchema>;

// =============================================================================
// §4.3 kind: "llm_call"
// =============================================================================

export const LlmCallDataSchema = z.object({
  provider: z.string().optional(),
  model: z.string().optional(),
  tokens_in: z.number().optional(),
  tokens_out: z.number().optional(),
  latency_ms: z.number().optional(),
  cost_usd: z.number().optional(),
  temperature: z.number().optional(),
});
export type LlmCallData = z.infer<typeof LlmCallDataSchema>;

// =============================================================================
// §4.4 kind: "decision" — ProposedAction discriminated union
// =============================================================================

export const ToolCallActionSchema = z.object({
  type: z.literal("tool_call"),
  tool_name: z.string(),
  parameters: z.record(z.string(), z.unknown()),
});
export type ToolCallAction = z.infer<typeof ToolCallActionSchema>;

export const CodePatchActionSchema = z.object({
  type: z.literal("code_patch"),
  file: z.string(),
  patch: z.string(),
});
export type CodePatchAction = z.infer<typeof CodePatchActionSchema>;

export const PromptPatchActionSchema = z.object({
  type: z.literal("prompt_patch"),
  agent_id: z.string(),
  patch_description: z.string(),
});
export type PromptPatchAction = z.infer<typeof PromptPatchActionSchema>;

export const AlertActionSchema = z.object({
  type: z.literal("alert"),
  channel: z.string(),
  message: z.string(),
});
export type AlertAction = z.infer<typeof AlertActionSchema>;

export const ProposedActionSchema = z.discriminatedUnion("type", [
  ToolCallActionSchema,
  CodePatchActionSchema,
  PromptPatchActionSchema,
  AlertActionSchema,
]);
export type ProposedAction = z.infer<typeof ProposedActionSchema>;

export const DecisionDataSchema = z.object({
  decision_type: z.string().optional(),
  rationale: z.string().optional(),
  proposed_actions: z.array(ProposedActionSchema).optional(),
  agent_id: z.string().optional(),
  stage: z.string().optional(),
});
export type DecisionData = z.infer<typeof DecisionDataSchema>;

// =============================================================================
// §4.5 kind: "span"
// =============================================================================

export const SpanStatusSchema = z.enum(["ok", "error", "unset"]);
export type SpanStatus = z.infer<typeof SpanStatusSchema>;

export const SpanKindSchema = z.enum([
  "client",
  "server",
  "internal",
  "producer",
  "consumer",
]);
export type SpanKind = z.infer<typeof SpanKindSchema>;

export const SpanDataSchema = z.object({
  span_name: z.string().optional(),
  span_kind: z.string().optional(),
  start_ts: z.string().optional(),
  end_ts: z.string().optional(),
  duration_ms: z.number().optional(),
  status: z.string().optional(),
  attributes: z.record(z.string(), z.unknown()).optional(),
});
export type SpanData = z.infer<typeof SpanDataSchema>;

// =============================================================================
// §4.6 kind: "run"
// =============================================================================

export const RunDataSchema = z.object({
  command: z.string().optional(),
  exit_code: z.number().optional(),
  duration_ms: z.number().optional(),
  stdout_lines: z.number().optional(),
  stderr_lines: z.number().optional(),
});
export type RunData = z.infer<typeof RunDataSchema>;

// =============================================================================
// §4.7 kind: "edit"
// =============================================================================

export const EditDataSchema = z.object({
  file_path: z.string().optional(),
  language: z.string().optional(),
  lines_added: z.number().optional(),
  lines_removed: z.number().optional(),
  git_branch: z.string().optional(),
});
export type EditData = z.infer<typeof EditDataSchema>;

// =============================================================================
// §4.8 kind: "note"
// =============================================================================

export const NoteDataSchema = z.object({
  note_type: z.string().optional(),
  content: z.string().optional(),
  related_events: z.array(z.string()).optional(),
});
export type NoteData = z.infer<typeof NoteDataSchema>;

// =============================================================================
// §4.9 kind: "session_summary"
// =============================================================================

export const SessionSummaryDataSchema = z.object({
  session_duration_ms: z.number().optional(),
  event_count: z.number().optional(),
  summary: z.string().optional(),
  llm_calls: z.number().optional(),
  errors: z.number().optional(),
});
export type SessionSummaryData = z.infer<typeof SessionSummaryDataSchema>;

// =============================================================================
// §4.10 kind: "log"
// =============================================================================

export const LogDataSchema = z.object({
  message: z.string().optional(),
  logger: z.string().optional(),
});
export type LogData = z.infer<typeof LogDataSchema>;

// =============================================================================
// Data shape union — maps event.kind to its data type
// =============================================================================

export type EventDataMap = {
  error: ErrorData;
  metric: MetricData;
  llm_call: LlmCallData;
  decision: DecisionData;
  span: SpanData;
  run: RunData;
  edit: EditData;
  note: NoteData;
  session_summary: SessionSummaryData;
  log: LogData;
};

/** All standard event data schema lookup */
export const EventDataSchemas = {
  error: ErrorDataSchema,
  metric: MetricDataSchema,
  llm_call: LlmCallDataSchema,
  decision: DecisionDataSchema,
  span: SpanDataSchema,
  run: RunDataSchema,
  edit: EditDataSchema,
  note: NoteDataSchema,
  session_summary: SessionSummaryDataSchema,
  log: LogDataSchema,
} as const;
