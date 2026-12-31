# Architecture and source code guide

This document explains how the Shurikly source code is organized and how the pieces talk to
each other. Read it before your first pull request. For setup steps see
[CONTRIBUTING.md](../CONTRIBUTING.md); for feature-level internals see
[DEVELOPER_GUIDE.txt](../DEVELOPER_GUIDE.txt).

## The big picture

Shurikly is an Electron app with three kinds of code:

| Layer          | Folder              | Runs in             | Can use                                                                  |
| -------------- | ------------------- | ------------------- | ------------------------------------------------------------------------ |
| Main process   | `electron/main/`    | Node.js             | network, file system, OS keychain (`safeStorage`), child servers         |
| Preload bridge | `electron/preload/` | isolated context    | `contextBridge` only                                                     |
| Renderer (UI)  | `src/`              | Chromium, sandboxed | React, DOM; **no** Node APIs                                             |
| Shared         | `shared/`           | both                | pure TypeScript: types, the IPC contract, logic with no Electron imports |

```
Renderer (src/)
  React pages (modules/, features/) -> Zustand stores -> window.electronAPI
        |
        |  typed IPC: shared/ipc/api.ts + shared/ipc/channels.ts
        v
Preload (electron/preload/)
  contextBridge.exposeInMainWorld('electronAPI', api)
        |
        v
Main process (electron/main/)
  ipc/*.handlers.ts -> services (api-studio, ai, ai-engineer, mock-server, mcp, code-scanner)
                    -> repositories/ and infra/ (JSON files in the userData folder)
  Outbound HTTP and WebSocket, AI providers, local mock servers, MCP server
```

**Rule of thumb:** anything that touches the network, the disk or a secret belongs in the
main process. The renderer asks for it over IPC. Logic that doesn't need either goes in
`shared/lib/` so it can be unit-tested without Electron.

## Startup

`electron/main/index.ts`:

1. `bootstrap/paths.ts` points `userData` at a single `shurikly/` folder (same for dev and
   installed builds).
2. Takes the single-instance lock. A second launch focuses the existing window instead.
   This is also why `npm run dev` quits at once while the installed app is open.
3. Registers every IPC handler (`ipc/handlers.ts`), starts the MCP server if enabled,
   warms up the AI provider, creates the window, builds the menu and starts the updater.

The renderer starts at `src/main.tsx` → `src/app/App.tsx`, which sets up routing, theme and the
app shell (`src/shared/components/layout/AppShell.tsx`).

## How a request is sent (end to end)

1. The user presses **Send** in the request editor (`src/modules/api-studio/`).
2. The api-studio store builds an execution payload, resolving `{{variables}}` from the
   active environment and inherited auth from parent folders.
3. It calls `window.electronAPI.apiStudio.sendRequest(...)` (declared in `shared/ipc/api.ts`).
4. The preload forwards it on a channel from `shared/ipc/channels.ts`.
5. `electron/main/ipc/api-studio.handlers.ts` validates the input
   (`ipc/runtime-schema.ts`) and calls `api-studio/http-client.service.ts`.
6. The HTTP client applies auth (`request-auth.ts`, `oauth2.service.ts`), the proxy, TLS and
   cookie jar (`network/`), runs pre-request scripts in a QuickJS sandbox
   (`script-sandbox.ts`), sends the request and runs tests (`script-runner.service.ts`).
7. The result comes back over the same IPC call and is rendered by
   `src/modules/api-studio/components/response/`.

Adding a feature that needs the main process usually means touching the same four places:
`shared/ipc/channels.ts`, `shared/ipc/api.ts`, a handler in `electron/main/ipc/`, and the
preload bridge.

## Source map

### `electron/main/` — main process

| Folder                   | What it does                                                                                                                                          |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `api-studio/`            | HTTP and WebSocket client, auth schemes, OAuth 2.0, script sandbox, test runner, Bruno import, request AI helpers                                     |
| `ai/`                    | AI provider adapters (`providers/`), routing and fallback (`router/`), budgets (`credit-guard.ts`), usage metrics, the in-app assistant |
| `ai-engineer/`           | Collection/OpenAPI analysis, test generation, failure analysis                                                                                        |
| `code-scanner/`          | Folder walking, IPC glue and AI enrichment for the Code Scanner (the extractors themselves are in `shared/lib/code-scanner/`)                         |
| `mock-server/`           | Runs local mock servers (Node `http`) and picks free ports                                                                                            |
| `mcp/`                   | Local MCP server (HTTP + stdio bridge) so Claude, Cursor and other agents can use the workspace                                                       |
| `network/`               | Proxy and TLS agents, persistent cookie jar                                                                                                           |
| `infra/`                 | Logger, JSON store, workspace store, API key storage (`safeStorage`), updater, bug reports, collection-folder sync                                    |
| `repositories/`          | Small JSON-file repositories: settings, profile, activity, usage, mock servers                                                                        |
| `ipc/`                   | One `*.handlers.ts` per feature plus runtime input validation                                                                                         |
| `bootstrap/`, `windows/` | userData path, app menu, window creation                                                                                                              |

### `src/` — renderer

| Folder                                           | What it does                                                                                                         |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------- |
| `modules/api-studio/`                            | The API client: sidebar, tabs, request editor, response viewer, environments, runner, import/export (largest module) |
| `modules/ai-engineer/`                           | AI Engineer page and store                                                                                           |
| `modules/code-scanner/`                          | Scan, review, merge and import UI                                                                                    |
| `modules/mock-server/`                           | Mock server editor                                                                                                   |
| `features/`                                      | Cross-cutting screens: settings, AI settings, assistant panel, onboarding, diagnostics, legal, update notices        |
| `shared/components/`                             | Design-system components (`ui/`, shadcn/Radix based) and layout (`layout/`)                                          |
| `shared/lib/`, `shared/hooks/`, `shared/stores/` | Renderer utilities, the theme engine, global stores                                                                  |
| `app/`, `core/`                                  | The root `App` component and product-level wiring                                                                    |
| `styles/`                                        | Tailwind base and CSS variables (see [DESIGN_SYSTEM_AND_PROMPT.md](DESIGN_SYSTEM_AND_PROMPT.md))                     |

### `shared/` — used by both processes

| Folder                      | What it does                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------ |
| `ipc/`                      | The IPC contract: channel names and the typed `electronAPI` surface                  |
| `types/`                    | Domain types (requests, collections, AI Engineer, mock server, settings, …)          |
| `constants/product.ts`      | Product name, app ID, URLs. Import these; never hard-code them                       |
| `settings/`                 | Settings schemas and defaults                                                        |
| `mcp/`                      | MCP tool definitions shared by the server and the UI                                 |
| `lib/code-scanner/`         | Route extractors and the scan pipeline (see [CODE_SCANNER.md](CODE_SCANNER.md))      |
| `lib/importers/`            | Insomnia, Bruno, HAR and OpenAPI importers (Postman and cURL are in `src/modules/api-studio/services/`) |
| `lib/collection-files/`     | Git-friendly YAML collection format (see [COLLECTION_FILES.md](COLLECTION_FILES.md)) |
| `lib/mock-server/`          | Route matching, response selection, validation                                       |
| `lib/ai-engineer/`          | Baseline test generation and spec building                                           |
| `lib/network/`, other files | Secret redaction, schema examples, JSONPath, diffing and other pure helpers          |

### Other top-level folders

| Path            | Contents                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| `tests/`        | Vitest tests; `tests/fixtures/` holds importer samples and **test-only** TLS keys (never real secrets) |
| `docs/`         | Feature docs and screenshots                                                                           |
| `build/`        | Icons, installer license, macOS entitlements and signing hook                                          |
| `public/`       | Static images loaded by the renderer                                                                   |
| `logo-concept/` | Source files and scripts used to make the logo                                                         |
| `.github/`      | CI (`quality.yml`), release workflow, issue and PR templates                                          |

## Where data lives

Nothing is stored in the repo or sent to a server. On the user's machine everything is in
the OS app-data folder under `shurikly/` (`~/Library/Application Support/shurikly` on
macOS, `%APPDATA%\shurikly` on Windows, `~/.config/shurikly` on Linux):

- the workspace (collections, environments, history, tabs), written by `infra/workspace-store.ts`;
- `settings.json`, `profile.json`, `activity.json`, `usage.json`, `mock-servers.json`;
- AI Engineer analyses, suites and runs;
- logs and saved bug reports.

API keys and secret environment values are encrypted with Electron `safeStorage` (the OS
keychain) and never written to collection files. Delete the folder to reset the app.

## Security model

- The renderer is sandboxed with context isolation and no Node integration. It can only call
  what the preload exposes.
- IPC inputs are validated in the main process before use.
- User scripts run in a QuickJS WebAssembly sandbox with time and memory limits, not in Node.
- Mock servers and the MCP server bind to `127.0.0.1` by default.
- Logs and bug reports pass through `shared/lib/redact-secrets.ts` before they are saved.
- Code sent to an AI provider by the Code Scanner is scrubbed first and only sent after the
  user agrees in a dialog for that run.

Report vulnerabilities privately as described in [SECURITY.md](../SECURITY.md).

## Testing

`npm test` runs Vitest over `tests/`. Most tests target `shared/lib/` and the main-process
services directly, without launching Electron. When you fix a bug, add a test that fails
without your fix. `npm run verify` (typecheck + tests + build) is what CI runs on macOS,
Windows and Linux.

## Building and releasing

- `npm run dist:mac`, `dist:win`, `dist:linux` build installers into `release/`, named
  like `Shurikly-v1.0.0-arm64.dmg` and `Shurikly-Setup-v1.0.0-x64.exe`.
- `npm run build:mac` builds Intel and Apple silicon at once.
- Releases are cut from a `vX.Y.Z` tag by `.github/workflows/release.yml`. See
  [CONTRIBUTING.md](../CONTRIBUTING.md#releases) for signing and auto-update.
