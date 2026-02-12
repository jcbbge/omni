import { existsSync, readFileSync } from "fs";
import { join, dirname, resolve } from "path";
import type { ProjectConfig, GlobalConfig } from "../types";

// =============================================================================
// Resolved config — the merged result of all config sources
// =============================================================================

export interface ResolvedConfig {
  /** Path to the .omni/ project directory (null if not found) */
  omniDir: string | null;
  /** Schema version */
  schemaVersion: string;
  /** Machine identity */
  machine: { id: string; hostname?: string; os?: string; arch?: string };
  /** Context defaults */
  context: {
    workspace: string;
    session: string;
    phase: string;
    actor: string;
    project?: string;
  };
  /** Default tags */
  tags: string[];
  /** Storage config */
  storage: {
    adapter: string;
    dbPath: string;
  };
}

// =============================================================================
// Config file discovery
// =============================================================================

/** Walk up from `startDir` looking for `.omni/` directory */
export function findOmniDir(startDir: string = process.cwd()): string | null {
  let dir = resolve(startDir);
  const root = dirname(dir) === dir ? dir : "/";
  while (true) {
    const candidate = join(dir, ".omni");
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}

/** Read and parse a JSON config file, returning null on failure */
function readJsonFile<T>(path: string): T | null {
  try {
    if (!existsSync(path)) return null;
    const raw = readFileSync(path, "utf-8");
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** Read project config from .omni/config.json */
function loadProjectConfig(omniDir: string | null): ProjectConfig | null {
  if (!omniDir) return null;
  return readJsonFile<ProjectConfig>(join(omniDir, "config.json"));
}

/** Read global config from ~/.omni/config.json */
function loadGlobalConfig(): GlobalConfig | null {
  const home = process.env.HOME || process.env.USERPROFILE || "";
  if (!home) return null;
  return readJsonFile<GlobalConfig>(join(home, ".omni", "config.json"));
}

/** Auto-detect project name from package.json */
function detectProjectName(omniDir: string | null): string | undefined {
  if (!omniDir) return undefined;
  const projectRoot = dirname(omniDir);
  const pkg = readJsonFile<{ name?: string }>(join(projectRoot, "package.json"));
  return pkg?.name ?? undefined;
}

/** Generate a session ID: {phase}-{YYYY-MM-DD}-{seq} */
function generateSessionId(phase: string): string {
  const date = new Date().toISOString().slice(0, 10);
  return `${phase}-${date}-01`;
}

/** Generate a short machine ID */
function generateMachineId(): string {
  const hostname = process.env.HOSTNAME || "unknown";
  return hostname.replace(/\.local$/, "").slice(0, 16);
}

/** Resolve DB path from project config or default */
function resolveDbPath(omniDir: string | null, projectConfig: ProjectConfig | null): string {
  // Check project config for explicit db_path
  const configDbPath = projectConfig?.storage?.config?.db_path;
  if (configDbPath && typeof configDbPath === "string" && omniDir) {
    const projectRoot = dirname(omniDir);
    return resolve(projectRoot, configDbPath);
  }
  // Default: .omni/db.sqlite
  return omniDir ? join(omniDir, "db.sqlite") : join(process.cwd(), ".omni", "db.sqlite");
}


// =============================================================================
// Config resolution — env vars > project config > global config > defaults
// =============================================================================

export interface CreateConfigOpts {
  cwd?: string;
  /** Override any config values */
  overrides?: Partial<ResolvedConfig>;
}

export function resolveConfig(opts: CreateConfigOpts = {}): ResolvedConfig {
  const omniDir = findOmniDir(opts.cwd);
  const projectConfig = loadProjectConfig(omniDir);
  const globalConfig = loadGlobalConfig();
  const projectName = detectProjectName(omniDir);

  // Env vars (highest precedence)
  const env = {
    workspace: process.env.OMNI_WORKSPACE,
    phase: process.env.OMNI_PHASE,
    session: process.env.OMNI_SESSION,
    machineId: process.env.OMNI_MACHINE_ID,
    storageAdapter: process.env.OMNI_STORAGE_ADAPTER,
    actor: process.env.OMNI_ACTOR,
  };

  const phase =
    env.phase ??
    projectConfig?.phase ??
    globalConfig?.defaults?.phase ??
    "build";

  const machineId =
    env.machineId ??
    globalConfig?.machine?.id ??
    generateMachineId();

  const workspace =
    env.workspace ??
    projectConfig?.workspace ??
    globalConfig?.defaults?.workspace ??
    projectName ??
    "default";

  const config: ResolvedConfig = {
    omniDir,
    schemaVersion: projectConfig?.schema_version ?? "2.0.0",
    machine: {
      id: machineId,
      hostname: globalConfig?.machine?.hostname,
      os: globalConfig?.machine?.os ?? process.platform,
      arch: globalConfig?.machine?.arch ?? process.arch,
    },
    context: {
      workspace,
      session: env.session ?? generateSessionId(phase),
      phase,
      actor:
        env.actor ??
        projectConfig?.defaults?.actor ??
        globalConfig?.defaults?.actor ??
        "builder",
      project: projectName,
    },
    tags: projectConfig?.defaults?.tags ?? [],
    storage: {
      adapter: env.storageAdapter ?? "sqlite",
      dbPath: resolveDbPath(omniDir, projectConfig),
    },
  };

  // Apply overrides
  if (opts.overrides) {
    return { ...config, ...opts.overrides };
  }

  return config;
}

