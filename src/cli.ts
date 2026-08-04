import { parseArgs } from "node:util";
import { pathToFileURL } from "node:url";
import { loadEvents, replayEvents } from "./replay.ts";

const DEFAULT_ENDPOINT = "http://127.0.0.1:8787/hooks";
const DEFAULT_TIMEOUT_MS = 5000;

export interface CliOptions {
  file: string;
  secretEnv: string;
  endpoint: string;
  dryRun: boolean;
  timeoutMs: number;
}

function printUsage(): void {
  console.log("Usage: hookreplay events.jsonl --secret-env HOOK_SECRET [--endpoint URL] [--dry-run] [--timeout-ms MS]");
}

export function parseCli(argv: string[]): CliOptions {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      "secret-env": { type: "string", default: "HOOK_SECRET" },
      endpoint: { type: "string", default: DEFAULT_ENDPOINT },
      "dry-run": { type: "boolean", default: false },
      "timeout-ms": { type: "string", default: String(DEFAULT_TIMEOUT_MS) },
      help: { type: "boolean", short: "h", default: false },
    },
  });
  if (positionals.length !== 1) {
    throw new Error("expected exactly one events.jsonl path");
  }
  const timeoutMs = Number(values["timeout-ms"]);
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0) {
    throw new Error("--timeout-ms must be a positive integer");
  }
  const endpoint = values.endpoint ?? DEFAULT_ENDPOINT;
  if (!endpoint.startsWith("http://") && !endpoint.startsWith("https://")) {
    throw new Error("--endpoint must be an http(s) URL");
  }
  return {
    file: positionals[0],
    secretEnv: values["secret-env"] ?? "HOOK_SECRET",
    endpoint,
    dryRun: values["dry-run"] ?? false,
    timeoutMs,
  };
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  if (argv.includes("--help") || argv.includes("-h")) {
    printUsage();
    return 0;
  }
  let options: CliOptions;
  try {
    options = parseCli(argv);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    printUsage();
    return 2;
  }
  const secret = process.env[options.secretEnv];
  if (!secret) {
    console.error(`missing secret in ${options.secretEnv}`);
    return 2;
  }
  try {
    const events = await loadEvents(options.file);
    const result = await replayEvents(events, {
      endpoint: options.endpoint,
      secret,
      dryRun: options.dryRun,
      timeoutMs: options.timeoutMs,
    });
    console.log(`sent=${result.sent} skipped=${result.skipped} failed=${result.failed}`);
    return result.failed === 0 ? 0 : 1;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

const entry = process.argv[1];
if (entry && import.meta.url === pathToFileURL(entry).href) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(error instanceof Error ? error.message : String(error));
      process.exitCode = 1;
    });
}
