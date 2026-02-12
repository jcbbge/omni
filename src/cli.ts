#!/usr/bin/env bun
// omni-cli — CLI entrypoint

import { initCommand } from "./cli/init";
import { runEmit } from "./cli/emit";
import { tailCommand } from "./cli/tail";
import { queryCommand } from "./cli/query";

const args = process.argv.slice(2);
const command = args[0];

switch (command) {
  case "init":
    await initCommand();
    break;

  case "emit":
    await runEmit(args.slice(1));
    break;

  case "tail":
    await tailCommand(args.slice(1));
    break;

  case "query":
    await queryCommand(args.slice(1));
    break;

  case "--help":
  case "-h":
  case undefined:
    console.log(`omni — agent-first observability

Usage: omni <command> [flags]

Commands:
  init     Initialize omni in the current project
  emit     Emit an observability event
  query    Query stored events
  tail     Stream events in real time

Run "omni <command> --help" for command-specific help.`);
    break;

  default:
    console.error(`Unknown command: ${command}`);
    console.error('Run "omni --help" for usage.');
    process.exit(1);
}
