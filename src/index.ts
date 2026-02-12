// omni-cli — agent-first observability

// Core API
export { createOmni, Omni, resolveConfig, findOmniDir } from "./core";
export type { CreateOmniOpts, EmitInput, ResolvedConfig, CreateConfigOpts } from "./core";

// Types
export {
  OmniEventSchema,
  SeveritySchema,
  StandardEventKindSchema,
  MachineSchema,
  ContextSchema,
  EventInfoSchema,
  SourceSchema,
  ParentSchema,
  QueryFiltersSchema,
  SessionListFiltersSchema,
  SessionSummarySchema,
  ErrorDataSchema,
  MetricDataSchema,
  LlmCallDataSchema,
  DecisionDataSchema,
  SpanDataSchema,
  RunDataSchema,
  EditDataSchema,
  NoteDataSchema,
  SessionSummaryDataSchema,
  LogDataSchema,
  EventDataSchemas,
  ProjectConfigSchema,
  GlobalConfigSchema,
} from "./types";

export type {
  OmniEvent,
  Severity,
  StandardEventKind,
  Machine,
  Context,
  EventInfo,
  Source,
  Parent,
  QueryFilters,
  SessionListFilters,
  SessionSummary,
  StorageAdapter,
  ErrorData,
  MetricData,
  LlmCallData,
  DecisionData,
  SpanData,
  RunData,
  EditData,
  NoteData,
  SessionSummaryData,
  LogData,
  EventDataMap,
  ProjectConfig,
  GlobalConfig,
} from "./types";

