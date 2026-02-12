import { z } from "zod";

// =============================================================================
// §7.1 Project Config — .omni.json
// =============================================================================

export const StorageConfigSchema = z.object({
  adapter: z.string(),
  config: z.record(z.string(), z.unknown()).optional(),
});
export type StorageConfig = z.infer<typeof StorageConfigSchema>;

export const ProjectConfigSchema = z.object({
  schema_version: z.string(),
  workspace: z.string(),
  phase: z.string().optional(),
  storage: StorageConfigSchema.optional(),
  defaults: z
    .object({
      actor: z.string().optional(),
      tags: z.array(z.string()).optional(),
    })
    .optional(),
});
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

// =============================================================================
// §7.2 Global Config — ~/.omni/config.json
// =============================================================================

export const GlobalMachineConfigSchema = z.object({
  id: z.string(),
  hostname: z.string().optional(),
  os: z.string().optional(),
  arch: z.string().optional(),
});
export type GlobalMachineConfig = z.infer<typeof GlobalMachineConfigSchema>;

export const GlobalStorageConfigSchema = z.object({
  default_adapter: z.string().optional(),
  adapters: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .optional(),
});
export type GlobalStorageConfig = z.infer<typeof GlobalStorageConfigSchema>;

export const GlobalConfigSchema = z.object({
  machine: GlobalMachineConfigSchema.optional(),
  storage: GlobalStorageConfigSchema.optional(),
  defaults: z
    .object({
      workspace: z.string().optional(),
      phase: z.string().optional(),
      actor: z.string().optional(),
    })
    .optional(),
});
export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;

