import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { join, basename } from "node:path";
import { homedir, hostname, platform, arch } from "node:os";
import { Database } from "bun:sqlite";
import type { ProjectConfig, GlobalConfig } from "../types/config";

export async function initCommand(): Promise<void> {
  const cwd = process.cwd();
  const projectName = detectProjectName(cwd);

  const results: string[] = [];

  // 1. Create .omni/ directory
  const omniDir = join(cwd, ".omni");
  if (!existsSync(omniDir)) {
    mkdirSync(omniDir, { recursive: true });
    results.push("✓ Created .omni/ directory");
  } else {
    results.push("· .omni/ directory already exists");
  }

  // 2. Create .omni/config.json (project config per §7.1)
  const configPath = join(omniDir, "config.json");
  if (!existsSync(configPath)) {
    const config: ProjectConfig = {
      schema_version: "2.0.0",
      workspace: projectName,
      phase: "build",
      storage: {
        adapter: "sqlite",
        config: { db_path: ".omni/db.sqlite" },
      },
      defaults: {
        actor: "builder",
        tags: [],
      },
    };
    writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n");
    results.push("✓ Created .omni/config.json");
  } else {
    results.push("· .omni/config.json already exists");
  }

  // 3. Create .omni/db.sqlite (WAL mode)
  const dbPath = join(omniDir, "db.sqlite");
  if (!existsSync(dbPath)) {
    const db = new Database(dbPath);
    db.exec("PRAGMA journal_mode=WAL");
    db.close();
    results.push("✓ Created .omni/db.sqlite");
  } else {
    results.push("· .omni/db.sqlite already exists");
  }

  // 4. Create or append to .gitignore
  const gitignorePath = join(cwd, ".gitignore");
  if (!existsSync(gitignorePath)) {
    writeFileSync(gitignorePath, ".omni/\n");
    results.push("✓ Created .gitignore with .omni/ entry");
  } else {
    const content = readFileSync(gitignorePath, "utf-8");
    if (!content.includes(".omni/")) {
      const separator = content.endsWith("\n") ? "" : "\n";
      appendFileSync(gitignorePath, `${separator}\n# omni observability\n.omni/\n`);
      results.push("✓ Added .omni/ to .gitignore");
    } else {
      results.push("· .gitignore already includes .omni/");
    }
  }

  // 5. Create ~/.omni/config.json (global config per §7.2 — first run only)
  const globalOmniDir = join(homedir(), ".omni");
  const globalConfigPath = join(globalOmniDir, "config.json");
  if (!existsSync(globalConfigPath)) {
    if (!existsSync(globalOmniDir)) {
      mkdirSync(globalOmniDir, { recursive: true });
    }
    const machineId = generateMachineId();
    const globalConfig: GlobalConfig = {
      machine: {
        id: machineId,
        hostname: hostname(),
        os: platform(),
        arch: arch(),
      },
      storage: {
        default_adapter: "sqlite",
        adapters: {
          sqlite: { db_path: "~/.omni/omni.db" },
          jsonl: { base_dir: "~/.omni-logs" },
        },
      },
      defaults: {
        workspace: "personal",
        phase: "meta",
        actor: "builder",
      },
    };
    writeFileSync(globalConfigPath, JSON.stringify(globalConfig, null, 2) + "\n");
    results.push("✓ Created ~/.omni/config.json");
  } else {
    results.push("· ~/.omni/config.json already exists");
  }

  // Print summary
  console.log();
  console.log(`  omni init — ${projectName}`);
  console.log();
  for (const line of results) {
    console.log(`  ${line}`);
  }
  console.log();
  console.log(`  Try: omni emit "hello world" --kind note`);
  console.log();
}

function detectProjectName(cwd: string): string {
  const pkgPath = join(cwd, "package.json");
  if (existsSync(pkgPath)) {
    try {
      const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
      if (pkg.name && typeof pkg.name === "string") {
        return pkg.name;
      }
    } catch {
      // Fall through to dirname
    }
  }
  return basename(cwd);
}

function generateMachineId(): string {
  const host = hostname();
  // Take first segment of hostname, lowercase, sanitize to alphanumeric + dashes
  const short = host.split(".")[0].toLowerCase().replace(/[^a-z0-9-]/g, "-");
  return short || `machine-${crypto.randomUUID().slice(0, 8)}`;
}

