# CLI fixture

Used by `tests/cli-e2e.test.ts` and `scripts/cli-smoke.mjs`. The tests start a small local server
(see `tests/fixtures/cli-server.mjs`) and pass `--env-var baseUrl=...` and `--env-var token=...`.
