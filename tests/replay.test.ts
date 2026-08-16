import test from "node:test";
import assert from "node:assert/strict";
import { signBody, verifySignature, SIGNATURE_HEADER } from "../src/signing.ts";
import { parseEventLine, replayEvents } from "../src/replay.ts";

test("signature is deterministic", () => {
  const body = '{"amount":4200}';
  const signature = signBody(body, "secret");
  assert.match(signature, /^sha256=[0-9a-f]{64}$/);
  assert.equal(verifySignature(body, "secret", signature), true);
  assert.equal(verifySignature(body, "other", signature), false);
});

test("parses a webhook event", () => {
  const event = parseEventLine('{"id":"evt_1","payload":{"type":"invoice.paid"}}', 1);
  assert.equal(event.id, "evt_1");
  assert.deepEqual(event.payload, { type: "invoice.paid" });
});

test("rejects a missing id", () => {
  assert.throws(() => parseEventLine('{"payload":{}}', 2), /id/);
});

test("dry run skips the sender", async () => {
  let calls = 0;
  const sender = async () => {
    calls += 1;
    return { ok: true, status: 200 };
  };
  const events = [parseEventLine('{"id":"evt_1","payload":{"x":1}}', 1)];
  const result = await replayEvents(
    events,
    { endpoint: "http://127.0.0.1:9/hooks", secret: "secret", dryRun: true, timeoutMs: 100 },
    sender,
  );
  assert.deepEqual(result, { sent: 0, skipped: 1, failed: 0 });
  assert.equal(calls, 0);
});

test("sends the hmac header", async () => {
  let seenBody = "";
  let seenHeaders: Record<string, string> = {};
  const sender = async (_url: string, body: string, headers: Record<string, string>) => {
    seenBody = body;
    seenHeaders = headers;
    return { ok: true, status: 204 };
  };
  const events = [parseEventLine('{"id":"evt_1","payload":{"x":1}}', 1)];
  const result = await replayEvents(
    events,
    { endpoint: "http://127.0.0.1:9/hooks", secret: "secret", dryRun: false, timeoutMs: 100 },
    sender,
  );
  assert.deepEqual(result, { sent: 1, skipped: 0, failed: 0 });
  assert.equal(seenBody, '{"x":1}');
  assert.equal(seenHeaders[SIGNATURE_HEADER], signBody(seenBody, "secret"));
});

test("rejects a bad event signature", async () => {
  let calls = 0;
  const sender = async () => {
    calls += 1;
    return { ok: true, status: 200 };
  };
  const events = [parseEventLine('{"id":"evt_1","payload":{"x":1},"signature":"sha256=bad"}', 1)];
  const result = await replayEvents(
    events,
    { endpoint: "http://127.0.0.1:9/hooks", secret: "secret", dryRun: false, timeoutMs: 100 },
    sender,
  );
  assert.deepEqual(result, { sent: 0, skipped: 0, failed: 1 });
  assert.equal(calls, 0);
});
