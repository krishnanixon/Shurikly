# Code Scanner

The Code Scanner reads a project folder on your machine, finds the API endpoints in it, and
turns them into a collection you can send right away. Code is read locally and never
uploaded. AI enrichment is optional and asks first.

## Using it

1. Open **Code Scanner** and choose a project folder.
2. Review what was found: endpoints grouped by resource, with method, path, parameters,
   example bodies, auth, and the file and line each one came from.
3. Import the endpoints as a new collection, or merge them into an existing one.
4. Optional: **Enrich with AI** to improve names, descriptions and example bodies. A dialog
   shows what will be sent and asks before every run.

Re-scanning the same folder merges changes into the collection instead of duplicating it.
Edits you made to imported requests are kept. Watch mode re-scans when files change, and
branch compare shows which endpoints were added, removed or changed between a git ref and the
current scan.
From the results you can also create a mock server or an AI Engineer analysis, or export
OpenAPI.

## What it understands

| Kind                  | Supported                                                                                                                                                         |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Node backends         | Express, Fastify, NestJS, Next.js (App Router and Pages Router)                                                                                                   |
| Python backends       | FastAPI, Flask, Django and Django REST Framework                                                                                                                  |
| API description files | OpenAPI 3 and Swagger 2 (JSON or YAML) in the repo                                                                                                                |
| Frontend calls        | `fetch`, axios, ky, ofetch, superagent, SWR, RTK Query, Angular `HttpClient`, generated SDK clients, GraphQL operations, including wrapper functions across files |
| Request bodies        | zod, joi, yup, TypeBox, Fastify JSON Schema, express-validator, Pydantic, DRF serializers                                                                         |
| Auth                  | Bearer/JWT, API key, Basic and `Token` prefixes, from middleware and decorators                                                                                   |
| Base URLs             | `.env` files, dev-server proxies, framework default ports                                                                                                         |

When frontend and backend code are in the same folder, the scanner cross-checks them and
flags calls with no matching route.

**Detected but not scanned yet:** Koa, hapi, Hono, tRPC, Go (Gin, Echo, chi, Fiber),
Spring, Laravel and Rails. The scanner reports these frameworks so you know why nothing was
found. C# / ASP.NET projects are not detected at all yet.

### Known gaps

- Paths built in a loop (for example `` `/:${idParam}/attachments` `` inside a `for`) are
  not followed.
- Fastify `@fastify/autoload` folder prefixes (only `autoPrefix` exports are read), NestJS
  `RouterModule` paths and auth set with `MiddlewareConsumer.forRoutes`.
- Django regex routes with character classes outside named groups.
- A frontend wrapper fills in one URL parameter. A caller passing `${slug}/comments` into a
  single segment loses `/comments`.
- GraphQL server schemas are not read; GraphQL operations in frontend code are.

Pull requests for any of these are welcome. See below.

## How it works

The pipeline lives in `shared/lib/code-scanner/` so it can be tested without Electron. The
main process (`electron/main/code-scanner/`) only walks the folder and handles IPC and AI.

| Step                                                                                                | File                                                                                        |
| --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Detect frameworks from `package.json`, `requirements.txt`, `pyproject.toml`, `go.mod`, `pom.xml`, … | `detect.ts`                                                                                 |
| Parse sources and run extractors                                                                    | `analyzer.ts` (TypeScript compiler API for JS/TS; a dependency-free reader for Python)      |
| Framework extractors                                                                                | `extractors/node-server.ts`, `nestjs.ts`, `nextjs.ts`, `openapi.ts`, `python/`, `frontend/` |
| Request inputs and example bodies                                                                   | `extractors/request-inputs.ts`, `validator-example.ts`                                      |
| Group endpoints into folders by resource                                                            | `group.ts`                                                                                  |
| Build the collection                                                                                | `spec-to-collection.ts`                                                                     |
| Re-scan merge and fingerprints                                                                      | `merge-collection.ts`, `fingerprint.ts`                                                     |
| Risk findings and validation tests                                                                  | `risks.ts`, `validation-tests.ts`                                                           |
| Branch compare                                                                                      | `scan-diff.ts`                                                                              |
| OpenAPI export                                                                                      | `to-openapi.ts`                                                                             |
| AI enrichment (scrubbed snippets, grounded answers)                                                 | `enrich.ts`                                                                                 |

### Adding a framework

1. Add or flip its entry in `detect.ts` (`supported: true`).
2. Write an extractor that returns `DetectedEndpoint[]` (see `shared/types/code-scanner.ts`).
   Copy the closest existing extractor: `node-server.ts` for call-style routers,
   `nestjs.ts` for decorators, `python/routers.ts` for Python.
3. Call it from `analyzer.ts`.
4. Add a test in `tests/` that scans small in-memory sample sources (see the existing
   `code-scanner-*.test.ts` files) and asserts the exact endpoints, including prefixes,
   path parameters and auth.
