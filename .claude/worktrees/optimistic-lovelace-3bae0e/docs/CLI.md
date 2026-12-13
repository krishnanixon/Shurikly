# Command-line runner

`shurikly run` runs a collection saved as plain files (see [Collection files](COLLECTION_FILES.md)) without the app, so you can run your API tests in CI. It works like Newman or `bru run`: every request is sent in order, its pre-request and test scripts run in the same QuickJS sandbox the app uses, and the exit code tells CI whether everything passed.

It needs Node.js 20 or newer and no Electron. It never sends telemetry: the only network traffic is the requests in your collection.

## Install

The command line is part of this repository and is not published to npm yet. Build it from a checkout:

```bash
npm ci
npm run build:cli        # writes out/cli/shurikly.js (npm run build includes it)
node out/cli/shurikly.js run path/to/collection
```

`npm link` puts it on your `PATH` as `shurikly`.

## Usage

```bash
shurikly run <collection-dir> [options]
```

`<collection-dir>` is the folder that contains `shurikly.collection.yaml`. Requests run in the collection's display order: requests at the root first, then each folder's requests followed by its subfolders.

| Option                            | What it does                                                                                                                                                                                                                                |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `-e, --env <name\|file>`          | Environment from the collection's `environments/` folder, by name (`Staging`) or file name (`staging`). A path to a file also works: a Shurikly environment YAML, a Postman environment export, or a flat JSON/YAML object of `key: value`. |
| `--env-var KEY=VALUE`             | Set a variable; repeatable. Overrides the environment. Use it for secrets.                                                                                                                                                                  |
| `--env-var KEY`                   | Take `KEY`'s value from the process environment, so the secret never appears on the command line.                                                                                                                                           |
| `-d, --data <file>`               | CSV (first row is the header) or a JSON array of objects. One iteration per row; each column becomes a `{{variable}}`.                                                                                                                      |
| `-n, --iterations <n>`            | Number of iterations. Defaults to the number of data rows, or 1. With more iterations than rows, the last row repeats.                                                                                                                      |
| `--folder <path>`                 | Only run the requests in this folder and its subfolders: `users`, or `users/admin` for a nested folder. Repeatable. A single name also finds a nested folder when it is unique.                                                             |
| `--delay <ms>`                    | Wait between requests (and between iterations).                                                                                                                                                                                             |
| `--timeout <ms>`                  | Timeout for every request, overriding each request's own timeout.                                                                                                                                                                           |
| `--bail`                          | Stop at the first failed request or test.                                                                                                                                                                                                   |
| `--insecure`                      | Don't verify TLS certificates (also overrides a request's own setting).                                                                                                                                                                     |
| `--ca <file>`                     | Trust an extra CA certificate (PEM). Repeatable. Node's built-in roots and the OS trust store stay trusted.                                                                                                                                 |
| `--cert <file> --key <file>`      | Client certificate and key (PEM), sent to every host that asks for one.                                                                                                                                                                     |
| `--pfx <file>`                    | Client certificate as PKCS#12 (`.pfx` / `.p12`).                                                                                                                                                                                            |
| `--passphrase <text>`             | Passphrase for the key or PFX.                                                                                                                                                                                                              |
| `--proxy <url>`                   | HTTP(S) proxy for all requests, e.g. `http://user:pass@proxy:8080`. Defaults to `HTTPS_PROXY` / `HTTP_PROXY` (either case).                                                                                                                 |
| `--proxy-bypass <list>`           | Hosts that skip the proxy, NO_PROXY style (`localhost, .corp.example, 10.0.0.0/8`). Defaults to `NO_PROXY`.                                                                                                                                 |
| `-r, --reporter <list>`           | `cli`, `json`, `junit`, `html`, comma separated. Default `cli`.                                                                                                                                                                             |
| `--reporter-<name>-export <path>` | Where a file reporter writes. Naming a path turns that reporter on. Defaults: `shurikly-reports/report.json`, `report.xml`, `report.html`.                                                                                                  |
| `--no-color`                      | Plain console output. Colour is also off when `NO_COLOR` is set or the output is not a terminal.                                                                                                                                            |
| `-h, --help`                      | Help. `shurikly --version` prints the version.                                                                                                                                                                                              |

### Variables

The run starts from the environment, then applies `--env-var` values on top. In a data-driven run each row's columns are applied on top of that for the iteration. Scripts can change variables with `pm.environment.set(...)`; changes carry over to later requests and later iterations, as in the app's collection runner.

Row values can be read as `{{column}}` in requests or with `pm.environment.get("column")` / `pm.variables.get("column")` in scripts. Values are substituted as text, so a value with a double quote inside a JSON body template produces invalid JSON (the same as in the app and Postman).

### Secrets

Collection folders never contain secret values (see [Secrets](COLLECTION_FILES.md#secrets)). Pass them with `--env-var`. If an environment variable is marked secret and you don't pass it, the run prints a warning naming it.

Values of variables marked secret, or whose names look like credentials (`token`, `password`, `apiKey`, …), are replaced with `[REDACTED]` in every report, along with URL passwords and sensitive query parameters. Reports never include header values or bodies.

### Exit codes

| Code | Meaning                                                                                                                                                                                     |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `0`  | Every request got a response below 400 and every test passed.                                                                                                                               |
| `1`  | At least one request failed (no response, or HTTP 4xx/5xx) or a test failed.                                                                                                                |
| `2`  | Usage or configuration error: bad flags, missing collection folder, unknown environment or folder, unreadable data, certificate or environment file, or a report that could not be written. |

WebSocket requests in the collection are skipped with a warning.

## Reporters

- **cli**: each request as it finishes (method, URL, status, time, size, test results and script `console` output), then a summary table and a numbered list of failures.
- **json**: the whole run (`stats`, every iteration and request, test results, logs, warnings) for scripts and dashboards.
- **junit**: JUnit XML for CI test reports. One `<testsuite>` per request (and iteration); each assertion is a `<testcase>`, plus a `request:` case that fails on HTTP 4xx/5xx or errors when there was no response.
- **html**: one self-contained page (no scripts or external files) with the summary, each request and its tests. It follows the system's light or dark mode.

## GitHub Actions

```yaml
name: API tests

on: [push, pull_request]

jobs:
  api-tests:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - name: Check out Shurikly
        uses: actions/checkout@v4
        with:
          repository: shurikly/shurikly
          path: .shurikly

      - uses: actions/setup-node@v4
        with:
          node-version: 20

      - name: Build the Shurikly command line
        working-directory: .shurikly
        run: npm ci && npm run build:cli

      - name: Run the API collection
        env:
          API_TOKEN: ${{ secrets.API_TOKEN }}
        run: >
          node .shurikly/out/cli/shurikly.js run api/
          --env staging
          --env-var API_TOKEN
          --reporter cli,junit,html
          --reporter-junit-export reports/api.xml
          --reporter-html-export reports/api.html

      - name: Upload the report
        if: always()
        uses: actions/upload-artifact@v4
        with:
          name: api-report
          path: reports/
```

`--env-var API_TOKEN` reads the value from the step's environment, so it stays masked in the log. In the collection, reference it as `{{API_TOKEN}}`.

## For contributors

The run loop is shared with the app: `shared/lib/runner/run.ts` takes a `RunnerEngine` (send a request, run a pre-request script, run tests). The app passes one that talks to the main process over IPC; the command line passes one built from the same Node engine (`electron/main/api-studio/http-engine.ts`, `electron/main/network/agent-factory.ts`) and script sandbox, with an in-memory cookie jar for the run. The command line itself is in `cli/` and is bundled by `vite.cli.config.ts`. CI runs `scripts/cli-smoke.mjs` against `tests/fixtures/cli-collection`.
