<p align="center">
  <img src="public/app-icon.png" width="96" alt="Shurikly logo" />
</p>

<h1 align="center">Shurikly</h1>

<p align="center">
  The open-source, local-first API client that reads your code.<br />
  REST, GraphQL, and WebSocket, with built-in AI, a mock server, and an MCP server. No accounts, no cloud.
</p>

<p align="center"><sub>Built by <a href="https://captainkrishna.vercel.app"><strong>Krishna Vishwakarma</strong></a></sub></p>

<p align="center">
  <a href="https://github.com/krishnanixon/Shurikly/releases/latest">Download</a> ·
  <a href="#build-from-source">Build from source</a> ·
  <a href="CONTRIBUTING.md">Contributing</a> ·
  <a href="https://github.com/krishnanixon/Shurikly/issues">Issues</a>
</p>

<p align="center">
  <a href="LICENSE"><img alt="MIT License" src="https://img.shields.io/badge/license-MIT-blue.svg" /></a>
  <a href="https://github.com/krishnanixon/Shurikly/actions/workflows/quality.yml"><img alt="CI" src="https://github.com/krishnanixon/Shurikly/actions/workflows/quality.yml/badge.svg" /></a>
  <a href="https://github.com/krishnanixon/Shurikly/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/krishnanixon/Shurikly" /></a>
</p>

## Screenshots

| | |
|---|---|
| ![Request editor](docs/screenshots/03-request-editor.png) **Request editor** | ![Tests](docs/screenshots/08-tests.png) **Tests** |
| ![GraphQL](docs/screenshots/13-graphql.png) **GraphQL** | ![Compare](docs/screenshots/14-compare.png) **Compare** |
| ![Environments](docs/screenshots/09-environments.png) **Environments** | ![Collection runner](docs/screenshots/15-collection-runner.png) **Collection runner** |
| ![Code Scanner](docs/screenshots/06-code-scanner.png) **Code Scanner** | ![AI Engineer](docs/screenshots/05-ai-engineer.png) **AI Engineer** |
| ![Mock Server](docs/screenshots/04-mock-servers.png) **Mock Server** | ![AI settings](docs/screenshots/20-ai-settings.png) **AI settings** |
| ![Appearance](docs/screenshots/07-appearance.png) **Appearance** | ![Light theme](docs/screenshots/21-light-theme.png) **Light theme** |

## Install

Download the installer for your platform from the [Shurikly website](https://shurikly.vercel.app/#download)
or the [latest release](https://github.com/krishnanixon/Shurikly/releases/latest):

| Platform | File |
|---|---|
| macOS, Apple silicon (M1 to M4) | `Shurikly-v1.0.0-arm64.dmg` |
| macOS, Intel | `Shurikly-v1.0.0-x64.dmg` |
| Windows 10 / 11 (x64) | `Shurikly-Setup-v1.0.0-x64.exe` |
| Linux | `.AppImage` |

macOS 13 or newer is required. Builds are not code-signed yet. On macOS, if the app is reported as damaged or from an
unidentified developer, move it to Applications and run
`xattr -cr /Applications/Shurikly.app` once. On Windows, choose **More info → Run anyway** in SmartScreen. On Linux,
`chmod +x Shurikly-*.AppImage` before running it.

## Features

- **Code Scanner**: scan a project folder, find the endpoints in your backend and frontend code, and turn them into a collection
- **Requests**: REST, GraphQL, and WebSocket, with params, headers, body (JSON, text, multipart form with files, URL-encoded), and auth (Bearer, Basic, API key, JWT, Digest, OAuth 1.0, OAuth 2.0, AWS Signature, Hawk)
- **GraphQL**: endpoint, query, variables, headers, and auth; schema introspection, schema-aware autocomplete and validation, operation selection, and a data/errors response view
- **Response inspection**: JSON tree with filter, JSONPath queries (`$..items[?(@.price < 10)]`), copy path/value, copy as JSON, find-in-body, save to file, large-response guards, and image/SVG/PDF/audio/video previews with a hex view for other binary bodies
- **Compare**: diff status, headers, JSON (path-level), text, response time, and size against the previous run, a pinned baseline, or another tab — including what changed in the request
- **Network**: system or custom HTTP/HTTPS proxy with auth and a bypass list, SSL verification on/off (globally or per request), custom CA files, the OS trust store, and client certificates (PEM or PFX) per host
- **Cookies**: a persistent cookie jar shared by requests, redirects, WebSockets, collection runs and MCP tools, with a cookie manager to view, edit and delete cookies by domain
- **WebSocket**: connections run in the main process, so custom headers, auth, cookies, the proxy and TLS settings apply
- **Collections**: folders, inherited auth and settings, request history, tabs
- **Git-friendly collection folders**: keep a collection as readable YAML files (one per request) in any folder, such as your repo. Edits are saved as you work, and changes from `git pull` or an editor are picked up live. Secret values never go into the files. See [Collection files](docs/COLLECTION_FILES.md)
- **Environments**: `{{variables}}` with per-environment values; mark a variable secret to keep its value on your machine
- **Scripts & tests**: pre-request scripts, assertions, and a collection runner with reports
- **Import / export**: import Postman, Insomnia (v4/v5), Bruno collection folders, HAR, OpenAPI and cURL, with format auto-detection and a summary of anything skipped; export Postman, OpenAPI, cURL, and Markdown/HTML API docs
- **Mock Server**: local HTTP mock APIs from collections (`127.0.0.1` by default), parameterized routes, multiple responses per route (status, headers, body, delay) chosen by active/sequential/random mode or per request via `X-Mock-Response`, examples saved from real responses, templates, CORS, and request logs
- **AI Engineer**: analyze a collection or OpenAPI file, generate baseline (+ optional AI) tests, run them through the request engine, and get failure analysis with evidence
- **AI**: generate requests from plain English, explain responses, write tests, fix failing requests, and document collections (OpenAI, Anthropic, Gemini, DeepSeek, OpenRouter, your Claude Code login, or local Ollama)
- **MCP**: a local server so Claude, Cursor, and other agents can list, edit, and send the requests in your live workspace
- **Bug reports**: built-in diagnostics page with recent logs

## Tech stack

Electron, React 19, TypeScript, Vite (electron-vite), TailwindCSS, Zustand, CodeMirror.

All HTTP traffic runs in the main process; the renderer talks to it over typed IPC
(`shared/ipc/api.ts`). Settings and AI usage are stored as JSON in the app's data folder;
API keys are encrypted with Electron `safeStorage`.

## Project layout

```
electron/
  main/
    api-studio/   HTTP client, auth, OAuth 2.0, scripts/tests, AI helpers
    ai/           AI providers, routing, metrics
    ai-engineer/  API analysis, test generation, failure analysis
    code-scanner/ project scanning and AI enrichment (extractors live in shared/lib/code-scanner)
    infra/        logger, API keys, onboarding, bug reports, JSON store, collection folders
    ipc/          IPC handlers
    mock-server/  local HTTP mock server runtime
    mcp/          local MCP server for Claude, Cursor, and other agents
    windows/      main window
  preload/        contextBridge API
src/
  modules/              api-studio (the API client UI), ai-engineer, code-scanner, mock-server
  features/             settings, AI settings, onboarding, diagnostics
  shared/               UI components, stores, utilities
shared/                 cross-process types and IPC contract
  lib/collection-files/ collection folder format: pure serialize/parse plus a Node fs adapter
tests/                  vitest
```

## Privacy

Everything stays on your machine. There is no account, sync service, analytics, or
telemetry. Requests go straight from your computer to the URLs you enter (or through the proxy you set). AI features
are off until you add your own provider key (or use Claude Code or a local Ollama model), and
data is sent to that provider only when you trigger an AI action.

## Build from source

Requires Node.js 22.12 or newer (see `.nvmrc`) and npm 10+. Git is needed for branch compare in the
Code Scanner.

```bash
git clone https://github.com/krishnanixon/Shurikly.git
cd Shurikly
npm install
npm run dev
```

No environment variables or accounts are needed. If the installed app is already open,
quit it first: only one copy of Shurikly runs at a time, so the dev build would exit at once.

```bash
npm run verify   # typecheck + tests + build
npm run lint
npm run dist:mac # or dist:win / dist:linux — installers land in release/
npm run build:mac # macOS for both Intel and Apple silicon
```

## Documentation

- [Architecture and source code guide](docs/ARCHITECTURE.md): start here before contributing
- [Code Scanner](docs/CODE_SCANNER.md)
- [Collection files](docs/COLLECTION_FILES.md)
- [AI Engineer](docs/AI_ENGINEER.md)
- [Mock Server](docs/MOCK_SERVER.md)
- [Design system](docs/DESIGN_SYSTEM_AND_PROMPT.md)
- [Developer guide](DEVELOPER_GUIDE.txt) — architecture, every feature's internals, storage, security, testing and releases
- [Changelog](CHANGELOG.md)

## Contributing

Bug reports, ideas, and pull requests are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md)
to get set up, and follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security
issues privately as described in [SECURITY.md](SECURITY.md).

## About the author

Shurikly is designed, built and maintained by **Krishna Vishwakarma**, a full-stack product
engineer from India with 5+ years of experience across web apps, React Native, Windows and
macOS desktop products, APIs, databases and cloud. He takes products from the first
requirements conversation through design, development, deployment and maintenance.

- Portfolio: [captainkrishna.vercel.app](https://captainkrishna.vercel.app)
- GitHub: [@krishnanixon](https://github.com/krishnanixon)
- LinkedIn: [captain-krishna](https://www.linkedin.com/in/captain-krishna/)

Other products by Krishna: [TAZRO](https://tazro.vercel.app/) (gym management),
Shellport (SSH and VPS management) and [Wansify](https://www.wansify.com/).

## License

Shurikly is built and maintained by **[Krishna Vishwakarma](https://captainkrishna.vercel.app)** and released under the
[MIT License](LICENSE). © 2026 Krishna Vishwakarma and Shurikly contributors.
