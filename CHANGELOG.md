# Changelog

All notable product changes and behavior changes are recorded here.

## Unreleased

- Fixed: the Code Scanner no longer says it cannot read Axios, React, Vue and Angular projects,
  whose API calls it does scan.
- Changed: building from source needs Node.js 22.12 or newer.
- Changed: updated to Electron 45, which needs macOS 13 or newer, and refreshed all other
  dependencies to clear known vulnerabilities.
- Fixed: the import button in the sidebar opens the full import window, so cURL, YAML, HAR, Insomnia
  and Bruno work from there too.
- Added: stop a running AI Engineer test suite, and import OpenAPI files in YAML there.
- Added: refresh an OAuth 2.0 access token with one click when the server issued a refresh token.
- Fixed: the description of a scanned collection no longer contains the full path of your folder.
- Fixed: dates and numbers in hand-edited collection files (`2024-01-01`, `1.10`) are kept exactly
  as written.
- Fixed: files changed during a scan or an AI run are scanned afterwards, re-scans keep values the
  AI filled in, and comparing a very large project says that the result may be incomplete.
- Fixed: the Code Scanner fills path parameters like `{user-id}` and `/{name}.{ext}`, builds form-
  data for upload endpoints, finds `export const { GET } = handlers` and re-exported Next.js
  handlers, and no longer skips route folders named like build output.
- Removed: the **Prompt cache** setting, which had no effect.
- Fixed: credit protection also turns off the OpenAI client's own retries, and the daily budget
  counts cloud tokens only, per local day.
- Fixed: AI Engineer keeps its baseline tests when the AI call fails and says why AI tests are
  missing. Every failed test shows its own explanation, based on the response body.
- Fixed: long questions fit the local model's context, and the reply says when reference material
  was shortened.
- Fixed: **Stop** in the assistant cancels the AI call instead of only hiding the answer, and no
  backup provider is started.
- Fixed: **Hybrid** mode really uses the local model for light work: short questions, explanations,
  notes and reviews.
- Removed: the **Navigation** and **Temperature** settings, which had no effect. Diagnostics links
  to the full change log instead of a fixed 1.0.0 list.
- Fixed: **Max tokens** can be typed normally; limits apply when you leave the field.
- Fixed: the delete, copy and edit buttons that appear on hover can be reached with the keyboard.
- Fixed: the Cookies view no longer reads a cookie out of an expiry date.
- Fixed: a running mock server can be renamed, leaving a field unchanged no longer saves, and failed
  actions say why (a busy port, for example). **Copy cURL** works while the server is stopped.
- Changed: code snippets say when auth, form data or a file is not included, and keep
  `{{variables}}` readable.
- Fixed: saving an open tab after deleting its folder no longer hides the request.
- Fixed: requests opened from history keep their collection, so inherited auth and headers apply.
- Fixed: the URL-encoded body table keeps switched-off rows, and **Add row** and typing work.
  Imports and Postman exports keep switched-off rows too.
- Fixed: folder saving starts again once a missing or broken collection file is back, and opening a
  folder asks before replacing a different copy in your workspace.
- Fixed: AI **Fix**, **Complete** and **Extract variables** replaced real tokens and passwords with
  placeholders such as `YOUR_TOKEN`, removed disabled rows and path values, and could empty a form body.
  Values the AI is not shown are now kept, and an empty AI reply shows an error instead of replacing the
  request.
- Fixed: AI Engineer's "reachable" test failed a healthy endpoint when its documentation listed a 4xx
  response. Tests made from a collection now use that request's own auth and path values, the "missing
  auth" test no longer sends credential headers, and query parameters in AI tests are sent.
- Fixed: collections saved in a folder could lose work. Restarting replaced edits that had not reached
  the folder yet, a save could delete files that `git pull` had just added, and on macOS and Windows a
  request file named with capitals (`Login.request.yaml`) could be deleted. Shurikly now checks the
  folder before every save and after a restart, and asks when both sides changed.
- Fixed: comparing a code scan with a branch or tag could fail on Windows with "outside repository".
- Fixed: when the workspace could not be saved, the app only logged it and the work was lost on quit.
  It now shows an error with **Retry** until a save succeeds. History no longer keeps a copy of the
  GraphQL schema per run, which could push a workspace over the size limit.
- Fixed: if the system keychain was locked, the app opened an empty workspace and renamed the real
  files as corrupt. It now leaves them untouched and shows an error with **Retry**.
- Fixed: AI Engineer showed the test suite, run results and stats of a different collection than
  the one selected, so **Run safe tests** could run another API's tests. Everything on the page now
  follows the selected collection, and an unanalyzed collection shows a guided **Analyze API** step.
- Fixed: a grey accent color made primary buttons a mid-grey that looked disabled. Neutral accents
  now use the theme's high-contrast button color.
- Mock Servers: the first server opens automatically, the name, host and port fields are labelled,
  the header shows a Running/Stopped badge, the base URL can be copied while the server is stopped,
  and deleting a server asks for confirmation.
- Installers are named with the version, e.g. `Shurikly-v1.0.0-arm64.dmg` and
  `Shurikly-Setup-v1.0.0-x64.exe`.
- Fixed: AI Engineer tests for requests whose URL starts with a variable such as `{{baseUrl}}` were
  sent to a percent-encoded path and returned 404. Run **Analyze API** again to refresh an
  existing analysis.
- Fixed: creating a second mock server from a collection or a code scan failed because it reused
  port 4010. Each new server now gets its own free port.
- Auto-update: the app checks GitHub releases on launch and every 6 hours. On Windows and
  Linux (AppImage) it downloads updates in the background and offers **Restart and update**.
  On macOS it shows a notice with a download link. **Settings → About** shows the installed
  version (it was hard-coded as v1.0.0), a **Check for updates** button, and a toggle for
  automatic checks. With the toggle off, the app makes no update requests unless you click
  the button.
- macOS builds are ad-hoc signed, so Apple silicon Macs no longer report the app as
  "damaged". Developer ID signing and notarization turn on through CI secrets
  (see CONTRIBUTING.md → Releases). Mac releases now include a `.zip` as well as the `.dmg`.
- Network settings (Settings → Network): no proxy, the system proxy (OS / PAC, resolved
  through Chromium), or a custom HTTP/HTTPS proxy with optional authentication and a
  NO_PROXY-style bypass list (`localhost`, `.corp.example`, `*.internal`, `10.0.0.0/8`,
  `host:port`, `<local>`, `*`). The proxy password is stored with the OS keychain
  (safeStorage), never in the settings file. SOCKS proxies from a PAC file are not
  supported yet (requests go direct and a warning is logged).
- SSL/TLS: a global "Verify SSL certificates" switch (on by default) with a per-request
  override in the request's Settings tab, trust for the operating system's root
  certificates, extra CA certificate files, and client certificates (PEM cert + key, or
  PFX/P12 with an encrypted passphrase) matched by host (`*.example.com`, optional port).
- TLS, proxy, DNS, connection and timeout failures are explained in the response view
  (e.g. "The server uses a self-signed certificate"), with a one-click "Don't verify SSL
  for this request" for certificate errors.
- Cookie jar: cookies from `Set-Cookie` responses — including each hop of a redirect — are
  saved per workspace (`data/cookies/default.json`) and sent with matching requests. The
  request editor, collection runs, AI Engineer runs, MCP tools and WebSockets share the
  jar. A cookie manager (cookie button in the request toolbar) views, edits and deletes
  cookies by domain; a request can opt out with "Don't send cookies".
- Redirects are now followed by the request engine itself (up to 10), so every hop uses
  the right proxy, TLS options and cookies. `Authorization` and a manual `Cookie` header
  are dropped when a redirect leaves the original origin; 303 (and POST on 301/302) switch
  to GET as in browsers.
- WebSockets now run in the main process (`ws`), so they send the request's headers, auth,
  query params and cookies and use the proxy and TLS settings. WebSocket requests gained
  Params, Headers, Auth and Settings sections next to the message log. Close codes and
  connection errors are shown in the log.
- Import from Insomnia, Bruno and HAR. Insomnia v4 exports (JSON or YAML) and v5 YAML
  collections bring workspaces, request groups as folders, requests, auth and environments
  (each sub-environment merged over the base one). A Bruno collection folder (`bruno.json`,
  nested `.bru` files, `folder.bru`/`collection.bru` settings, `environments/*.bru`) can be
  picked or dropped; `bru.*`/`res.*` script basics and `assert` blocks become `pm` scripts,
  and calls with no equivalent are kept under a comment. HAR 1.2 files become one request per
  entry, grouped by host, with an option to skip images, CSS, JS and fonts.
- The Import dialog detects the format of a dropped or pasted file (Postman, Insomnia, HAR,
  OpenAPI, cURL, Shurikly backup) and shows what was imported and what was skipped, such as
  unsupported auth types or WebSocket/gRPC requests. OpenAPI documents can now be imported
  from the dialog too.
- Collections can live as files in a folder you choose, for example inside your git repo.
  **Save to folder…** converts an existing collection; **Open folder as collection** opens
  one. Each request is a `<name>.request.yaml` file, folders are subfolders, settings are in
  `shurikly.collection.yaml`, and the collection's environments are in `environments/`.
  Output is stable (fixed key order, 2-space indent, block text for bodies and scripts, no
  timestamps), so diffs stay small. Format described in `docs/COLLECTION_FILES.md`.
- Linked collections are saved to their folder as you edit (debounced, atomic writes) and
  reloaded when the files change on disk. Open tabs with unsaved edits keep them; if the
  collection itself has changes not yet saved, you choose which version to keep. A file that
  fails to parse is reported and skipped, and is never overwritten.
- Secret values are never written to collection folders: variables marked secret (new lock
  toggle in the environment editor), credential-looking variables, headers and form fields
  (`Authorization`, `X-Api-Key`, `password`, `…token`), and auth tokens and passwords.
  Their keys are written; values stay in the encrypted local workspace. `{{variable}}`
  references are written as is.
- Collections not linked to a folder are stored exactly as before. Tabs, history, and UI
  state stay in the local workspace.
- Deleting a folder-linked collection removes it from Shurikly and leaves its files on disk.

- Security: pre-request and test scripts now run in a QuickJS (WebAssembly) sandbox on a
  worker thread instead of `node:vm`. A script from an imported collection could previously
  reach the main process through `pm.test.constructor('return process')()` and run arbitrary
  code. Scripts still time out after 2 seconds (a stuck worker is killed) and are now capped
  at 32 MB of memory. Scripts no longer block the main process while they run.
- Scripts support more of the Postman `pm` API: `pm.response.to.have.status/header/body`,
  `pm.response.to.be.ok` and other status checks, `pm.response.headers.get/has`,
  chai-style `pm.expect` chains (`to.eql`, `to.include`, `to.have.property`, `to.be.a`,
  `to.be.above/below`, `not`, `deep`, and more), `pm.collectionVariables`, `pm.globals`,
  `pm.variables.get` resolving across scopes, and the legacy `tests[...]` object.
  `pm.response.status` stays numeric for existing scripts; `pm.sendRequest` is not available.
- Script `console.log/info/warn/error` output is captured and returned with the results
  (`logs`) instead of being discarded.
- Open-source project setup: MIT `LICENSE`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`, issue and pull request templates, Dependabot, and CI on macOS,
  Windows, and Linux. Tagged releases build installers for all three platforms.
- Help menu links to the source repository and the issue tracker.
- Rebranded the app to Shurikly and switched the desktop/UI logo to `public/shurikly.png`.
- New data folder: `shurikly` (collections from previous app names are not migrated).
- Split into a standalone API client. All other modules (chat, documents, knowledge,
  flows, architecture, presentations, code editor, terminal, database/vector/RAG studios,
  VPS, vault, notepad, clipboard, voice) were removed.
- Replaced the Prisma/SQLite database with JSON files for settings and AI usage.
- Single main window with a slim title bar (Requests, Bug Reports, Settings).

## 1.0.0 - 2026-08-24

### Added

- Diagnostics center with searchable application logs.
- Local bug reports with severity, category, reproduction steps, and optional diagnostics.
- Global renderer error and unhandled-promise logging.
- Credential redaction for diagnostic attachments.

### Behavior notes

- Reports remain on the device and are not submitted to an external service automatically.
