// omni emit — emit an event from the CLI
import { createOmni } from "../core/omni";
import type { Severity } from "../types/event";

interface EmitArgs {
  message: string;
  kind: string;
  severity: Severity;
  data?: Record<string, unknown>;
  tags?: string[];
  json: boolean;
}

function parseEmitArgs(argv: string[]): EmitArgs {
  // argv after "emit" has been consumed
  const args: EmitArgs = {
    message: "",
    kind: "log",
    severity: "info",
    json: false,
  };

  const positional: string[] = [];
  let i = 0;

  while (i < argv.length) {
    const arg = argv[i];

    if (arg === "--kind" || arg === "-k") {
      i++;
      if (i >= argv.length) {
        console.error("Error: --kind requires a value");
        process.exit(1);
      }
      args.kind = argv[i];
    } else if (arg === "--severity" || arg === "-s") {
      i++;
      if (i >= argv.length) {
        console.error("Error: --severity requires a value");
        process.exit(1);
      }
      const sev = argv[i];
      if (!["debug", "info", "warn", "error", "critical"].includes(sev)) {
        console.error(
          `Error: invalid severity "${sev}". Must be one of: debug, info, warn, error, critical`
        );
        process.exit(1);
      }
      args.severity = sev as Severity;
    } else if (arg === "--data" || arg === "-d") {
      i++;
      if (i >= argv.length) {
        console.error("Error: --data requires a JSON string value");
        process.exit(1);
      }
      try {
        const parsed = JSON.parse(argv[i]);
        if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
          console.error("Error: --data must be a JSON object (e.g. '{\"key\": \"value\"}')");
          process.exit(1);
        }
        args.data = parsed as Record<string, unknown>;
      } catch {
        console.error(`Error: --data value is not valid JSON: ${argv[i]}`);
        process.exit(1);
      }
    } else if (arg === "--tags" || arg === "-t") {
      i++;
      if (i >= argv.length) {
        console.error("Error: --tags requires a comma-separated value");
        process.exit(1);
      }
      args.tags = argv[i]
        .split(",")
        .map((t) => t.trim())
        .filter((t) => t.length > 0);
    } else if (arg === "--json") {
      args.json = true;
    } else if (arg === "--help" || arg === "-h") {
      printHelp();
      process.exit(0);
    } else if (arg.startsWith("-")) {
      console.error(`Error: unknown flag "${arg}"`);
      printHelp();
      process.exit(1);
    } else {
      positional.push(arg);
    }

    i++;
  }

  if (positional.length === 0) {
    console.error("Error: message is required");
    console.error('Usage: omni emit "your message here" [flags]');
    process.exit(1);
  }

  args.message = positional.join(" ");
  return args;
}

function printHelp(): void {
  console.log(`Usage: omni emit <message> [flags]

Emit an observability event.

Arguments:
  message                  Event message (required)

Flags:
  --kind, -k <kind>        Event kind (default: "log")
  --severity, -s <level>   Severity: debug|info|warn|error|critical (default: "info")
  --data, -d <json>        Structured data as JSON string
  --tags, -t <tags>        Comma-separated tags
  --json                   Print full event as JSON instead of just the event ID
  -h, --help               Show this help

Examples:
  omni emit "build started"
  omni emit "deploy failed" --kind error --severity error
  omni emit "test" --data '{"retryable": true}' --tags "ci,deploy"
  omni emit "test" --json`);
}

export async function runEmit(argv: string[]): Promise<void> {
  const args = parseEmitArgs(argv);

  const omni = await createOmni();

  try {
    const event = await omni.emit({
      message: args.message,
      kind: args.kind,
      severity: args.severity,
      tags: args.tags,
      data: args.data,
    });

    if (args.json) {
      console.log(JSON.stringify(event, null, 2));
    } else {
      console.log(event.event_id);
    }
  } finally {
    await omni.close();
  }
}

