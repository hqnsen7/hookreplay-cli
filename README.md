# hookreplay-cli

Replay signed webhook payloads from a JSONL file to a local endpoint. The CLI signs each payload with an HMAC-SHA256 header so a receiver can verify the request body before processing it.

## Quick start

```sh
git clone https://github.com/hqnsen7/hookreplay-cli
cd hookreplay-cli
export HOOK_SECRET="local-development-secret"
node --experimental-strip-types src/cli.ts events.jsonl --secret-env HOOK_SECRET
```

Example `events.jsonl`:

```json
{"id":"evt_1001","payload":{"type":"invoice.paid","amount":4200}}
{"id":"evt_1002","payload":{"type":"invoice.failed","amount":1200}}
```

Example output:

```text
sent=2 skipped=0 failed=0
```

## How it works

The replayer reads one JSON object per line. Every non-empty line must have a non-empty `id` and a `payload` field. It serializes the payload with `JSON.stringify`, signs the exact body with HMAC-SHA256, and sends a POST request.

Headers added to each request:

- `content-type: application/json`
- `x-hook-id`: the event id from the JSONL line
- `x-hook-signature`: `sha256=<hex digest>`

If a line already contains a `signature`, the replayer verifies it against the same secret before sending. A mismatch counts as a failure and the event is not sent.

## Options

| Flag | Default | Purpose |
| --- | --- | --- |
| `--secret-env` | `HOOK_SECRET` | Environment variable holding the HMAC secret |
| `--endpoint` | `http://127.0.0.1:8787/hooks` | Local URL that receives the replay |
| `--dry-run` | `false` | Parse and sign without sending requests |
| `--timeout-ms` | `5000` | Per-request timeout in milliseconds |
| `-h`, `--help` | | Print usage text |

Exit codes:

- `0`: all events sent or skipped without failure
- `1`: at least one send failed, or the event file could not be processed
- `2`: invalid arguments or missing secret

## Development

Run the test suite with Node's built-in test runner:

```sh
npm test
```

Check syntax without emitting files:

```sh
npm run check
```

The project uses only Node built-ins and erasable TypeScript syntax. There are no npm dependencies.

## Limitations

The tool sends events in file order and does not retry failed requests. It is intended for local receiver testing, not as a production delivery queue. Use a test secret and a local endpoint you control.
