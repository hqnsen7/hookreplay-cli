import { readFile } from "node:fs/promises";
import { signBody, verifySignature, SIGNATURE_HEADER } from "./signing.ts";

export interface WebhookEvent {
  id: string;
  payload: unknown;
  signature?: string;
}

export interface ReplayOptions {
  endpoint: string;
  secret: string;
  dryRun: boolean;
  timeoutMs: number;
}

export interface ReplayResult {
  sent: number;
  skipped: number;
  failed: number;
}

export type Sender = (
  url: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
) => Promise<{ ok: boolean; status: number }>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseEventLine(line: string, lineNumber: number): WebhookEvent {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    throw new Error(`line ${lineNumber}: invalid JSON`);
  }
  if (!isRecord(parsed)) {
    throw new Error(`line ${lineNumber}: expected an object`);
  }
  if (typeof parsed.id !== "string" || parsed.id.trim() === "") {
    throw new Error(`line ${lineNumber}: id must be a non-empty string`);
  }
  if (!Object.prototype.hasOwnProperty.call(parsed, "payload")) {
    throw new Error(`line ${lineNumber}: payload is required`);
  }
  if (parsed.signature !== undefined && typeof parsed.signature !== "string") {
    throw new Error(`line ${lineNumber}: signature must be a string`);
  }
  return { id: parsed.id, payload: parsed.payload, signature: parsed.signature };
}

export async function loadEvents(filePath: string): Promise<WebhookEvent[]> {
  const raw = await readFile(filePath, "utf8");
  const events: WebhookEvent[] = [];
  const lines = raw.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (line === "") {
      continue;
    }
    events.push(parseEventLine(line, index + 1));
  }
  if (events.length === 0) {
    throw new Error("event file contains no events");
  }
  return events;
}

export async function defaultSender(
  url: string,
  body: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<{ ok: boolean; status: number }> {
  const response = await fetch(url, {
    method: "POST",
    headers,
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  return { ok: response.ok, status: response.status };
}

export async function replayEvents(
  events: WebhookEvent[],
  options: ReplayOptions,
  sender: Sender = defaultSender,
): Promise<ReplayResult> {
  const result: ReplayResult = { sent: 0, skipped: 0, failed: 0 };
  for (const event of events) {
    const body = JSON.stringify(event.payload);
    const signature = signBody(body, options.secret);
    if (event.signature !== undefined && !verifySignature(body, options.secret, event.signature)) {
      result.failed += 1;
      continue;
    }
    if (options.dryRun) {
      result.skipped += 1;
      continue;
    }
    const headers: Record<string, string> = {
      "content-type": "application/json",
      "x-hook-id": event.id,
      [SIGNATURE_HEADER]: signature,
    };
    try {
      const response = await sender(options.endpoint, body, headers, options.timeoutMs);
      if (response.ok) {
        result.sent += 1;
      } else {
        result.failed += 1;
      }
    } catch {
      result.failed += 1;
    }
  }
  return result;
}
