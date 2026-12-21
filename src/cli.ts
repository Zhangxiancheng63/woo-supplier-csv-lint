#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { formatHuman, formatJson } from "./formatter.js";
import { lintCsv } from "./linter.js";
import { RULE_DOCS } from "./rules.js";

const VERSION = "1.0.0";

function printHelp(): void {
  const ruleLines = RULE_DOCS.map(
    (r) => `  ${r.id.padEnd(14)} [${r.severity.padEnd(15)}] ${r.summary}`
  ).join("\n");

  console.log(`woo-supplier-csv-lint v${VERSION}

Catch silent WooCommerce supplier CSV bugs before importing.

Usage:
  woo-supplier-csv-lint <supplier.csv> [options]
  woo-supplier-csv-lint --supplier <supplier.csv> [--baseline <woo-export.csv>] [options]

Options:
  --supplier <file>   Supplier CSV file path (optional if passed positionally)
  --baseline <file>   WooCommerce product export CSV for price-jump & SKU checks
  --json              Output machine-readable JSON
  --strict            Treat warnings as errors (exit code 1)
  -h, --help          Show this help message
  -v, --version       Show version

Rules:
${ruleLines}

Exit codes:
  0  Clean (or warnings only without --strict)
  1  Errors found (or warnings found with --strict)
  2  Invalid arguments or unreadable file`);
}

interface CliArgs {
  supplierPath?: string;
  baselinePath?: string;
  json: boolean;
  strict: boolean;
  help: boolean;
  version: boolean;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    json: false,
    strict: false,
    help: false,
    version: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i]!;
    if (token === "-h" || token === "--help") {
      args.help = true;
    } else if (token === "-v" || token === "--version") {
      args.version = true;
    } else if (token === "--json") {
      args.json = true;
    } else if (token === "--strict") {
      args.strict = true;
    } else if (token === "--baseline" || token === "-b") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        throw new Error(`Missing file path after ${token}`);
      }
      args.baselinePath = next;
    } else if (token === "--supplier" || token === "-s") {
      const next = argv[++i];
      if (!next || next.startsWith("-")) {
        throw new Error(`Missing file path after ${token}`);
      }
      args.supplierPath = next;
    } else if (token.startsWith("-")) {
      throw new Error(`Unknown option: ${token}`);
    } else if (!args.supplierPath) {
      args.supplierPath = token;
    } else {
      throw new Error(`Unexpected positional argument: ${token}`);
    }
  }

  return args;
}

export function runCli(argv: string[]): number {
  let parsedArgs: CliArgs;
  try {
    parsedArgs = parseCliArgs(argv);
  } catch (err) {
    console.error(`Error: ${(err as Error).message}`);
    console.error(`Run "woo-supplier-csv-lint --help" for usage.`);
    return 2;
  }

  if (parsedArgs.help) {
    printHelp();
    return 0;
  }

  if (parsedArgs.version) {
    console.log(VERSION);
    return 0;
  }

  if (!parsedArgs.supplierPath) {
    printHelp();
    return 2;
  }

  let supplierCsv: string;
  try {
    supplierCsv = readFileSync(resolve(parsedArgs.supplierPath), "utf8");
  } catch (err) {
    console.error(
      `Error reading supplier CSV "${parsedArgs.supplierPath}": ${(err as Error).message}`
    );
    return 2;
  }

  let baselineCsv: string | undefined;
  if (parsedArgs.baselinePath) {
    try {
      baselineCsv = readFileSync(resolve(parsedArgs.baselinePath), "utf8");
    } catch (err) {
      console.error(
        `Error reading baseline CSV "${parsedArgs.baselinePath}": ${(err as Error).message}`
      );
      return 2;
    }
  }

  const result = lintCsv({
    supplierCsv,
    supplierPath: parsedArgs.supplierPath,
    baselineCsv,
    baselinePath: parsedArgs.baselinePath,
    strict: parsedArgs.strict,
  });

  if (parsedArgs.json) {
    console.log(formatJson(result));
  } else {
    console.log(formatHuman(result));
  }

  return result.summary.passed ? 0 : 1;
}

function checkDirectRun(): boolean {
  if (
    typeof process === "undefined" ||
    !Array.isArray(process.argv) ||
    !process.argv[1]
  ) {
    return false;
  }
  try {
    return realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return (
      process.argv[1].endsWith("cli.js") ||
      process.argv[1].endsWith("cli.ts") ||
      process.argv[1].includes("woo-supplier-csv-lint")
    );
  }
}

if (checkDirectRun()) {
  process.exitCode = runCli(process.argv.slice(2));
}
