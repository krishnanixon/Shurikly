import { PRODUCT_NAME } from '@shared/constants/product'
import type { ApiCollection, ApiRequest, HttpMethod } from '../types/api.types'
import { applyParentInheritance } from './inheritance'
import { parseUrlEncoded } from './requestBuilder'

type OpenApiMethod = 'get' | 'post' | 'put' | 'patch' | 'delete' | 'head' | 'options'

function toOpenApiMethod(method: HttpMethod): OpenApiMethod {
  return method.toLowerCase() as OpenApiMethod
}

const DEFAULT_SERVER = 'https://api.example.com'

/**
 * Splits a request URL into server, path template and query keys. Done as text, because URL
 * parsing would percent-encode `{{baseUrl}}` and `{id}`.
 */
function parseRequestUrl(raw: string): { server: string | null; path: string; queryKeys: string[] } {
  const [beforeHash] = raw.trim().split('#')
  const queryIndex = beforeHash.indexOf('?')
  const address = queryIndex === -1 ? beforeHash : beforeHash.slice(0, queryIndex)
  const query = queryIndex === -1 ? '' : beforeHash.slice(queryIndex + 1)
  // An origin, a leading variable such as `{{baseUrl}}`, or a host typed without `https://`.
  const server = address.match(/^(?:[a-z][a-z0-9+.-]*:\/\/[^/]*|\{\{[^{}]+\}\}[^/]*|localhost(?=[:/]|$)[^/]*|[\w-]+(?:\.[\w-]+)+(?::\d+)?(?=\/|$))/i)?.[0] ?? null
  const rest = address.slice(server?.length ?? 0)
  const path = rest
    .replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (_, name: string) => `{${name.replace(/[^\w.-]/g, '_')}}`)
    .replace(/(?<=\/):([A-Za-z_]\w*)/g, '{$1}')
  return {
    server: server && !server.startsWith('{{') && !server.includes('://') ? `https://${server}` : server,
    path: path.startsWith('/') ? path : `/${path}`,
    queryKeys: query
      .split('&')
      .map((part) => part.split('=')[0])
      .filter(Boolean)
  }
}

/** An OpenAPI server object; `{{baseUrl}}` becomes a server variable. */
function serverObject(server: string) {
  const names = [...server.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((m) => m[1])
  if (names.length === 0) return { url: server }
  return {
    url: server.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, '{$1}'),
    variables: Object.fromEntries(names.map((name) => [name, { default: server.startsWith('{{') ? DEFAULT_SERVER : name }]))
  }
}

/** Form fields as schema properties, with the values entered in the request as examples. */
function formSchema(fields: { key: string; value: string; file?: boolean }[]) {
  return {
    type: 'object',
    properties: Object.fromEntries(
      fields
        .filter((f) => f.key.trim())
        .map((f) => [f.key, f.file ? { type: 'string', format: 'binary' } : { type: 'string', ...(f.value ? { example: f.value } : {}) }])
    )
  }
}

function operationFromRequest(request: ApiRequest, collection: ApiCollection, rootServer: string, folderName?: string) {
  const effective = applyParentInheritance(request, collection)
  const { server, path, queryKeys } = parseRequestUrl(request.url)
  const pathValues = new Map((request.pathParams ?? []).map((p) => [p.key, p.value]))
  const parameters = [
    ...[...new Set([...path.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]))].map((name) => ({
      name,
      in: 'path' as const,
      required: true,
      schema: { type: 'string' as const },
      example: pathValues.get(name) || undefined
    })),
    ...request.queryParams
      .filter((p) => p.enabled && p.key.trim())
      .map((p) => ({
        name: p.key,
        in: 'query' as const,
        required: false,
        schema: { type: 'string' as const },
        example: p.value || undefined
      })),
    // Include URL-inferred query keys not already listed
    ...queryKeys
      .filter((k) => !request.queryParams.some((p) => p.key === k))
      .map((k) => ({
        name: k,
        in: 'query' as const,
        required: false,
        schema: { type: 'string' as const }
      })),
    ...effective.headers
      .filter((h) => h.enabled && h.key.trim() && !/^content-type$/i.test(h.key))
      .map((h) => ({
        name: h.key,
        in: 'header' as const,
        required: false,
        schema: { type: 'string' as const },
        example: h.value || undefined
      }))
    // A parameter may be declared once per operation; a repeated key keeps its first value.
  ].filter((p, i, all) => all.findIndex((q) => q.in === p.in && q.name === p.name) === i)

  let requestBody: Record<string, unknown> | undefined
  if (request.requestType === 'graphql') {
    let variables: unknown = {}
    try {
      variables = JSON.parse(request.graphql?.variables?.trim() || '{}')
    } catch {
      variables = request.graphql?.variables ?? ''
    }
    requestBody = {
      required: true,
      description: 'GraphQL request',
      content: {
        'application/json': {
          schema: {
            type: 'object',
            properties: {
              query: { type: 'string' },
              variables: { type: 'object' },
              operationName: { type: 'string' }
            },
            required: ['query']
          },
          example: {
            query: request.graphql?.query ?? '',
            variables,
            ...(request.graphql?.operationName ? { operationName: request.graphql.operationName } : {})
          }
        }
      }
    }
  } else if (request.body.type !== 'none' && request.method !== 'GET' && request.method !== 'HEAD') {
    if (request.body.type === 'json') {
      let example: unknown = request.body.content
      try {
        example = JSON.parse(request.body.content || '{}')
      } catch {
        /* keep string */
      }
      requestBody = {
        required: true,
        content: {
          'application/json': {
            schema: { type: 'object' },
            example
          }
        }
      }
    } else if (request.body.type === 'x-www-form-urlencoded') {
      requestBody = {
        required: true,
        content: {
          'application/x-www-form-urlencoded': {
            schema: formSchema(parseUrlEncoded(request.body.content))
          }
        }
      }
    } else if (request.body.type === 'form-data') {
      requestBody = {
        required: true,
        content: {
          'multipart/form-data': {
            schema: formSchema(
              (request.body.formData ?? []).filter((f) => f.enabled).map((f) => ({ key: f.key, value: f.value, file: f.type === 'file' }))
            )
          }
        }
      }
    } else if (request.body.type === 'binary') {
      requestBody = {
        required: true,
        content: {
          [request.body.binary?.fileContentType || 'application/octet-stream']: { schema: { type: 'string', format: 'binary' } }
        }
      }
    } else {
      requestBody = {
        required: true,
        content: {
          [request.body.type === 'xml' ? 'application/xml' : 'text/plain']: {
            schema: { type: 'string' },
            example: request.body.content
          }
        }
      }
    }
  }

  const security =
    effective.auth.type === 'bearer' || effective.auth.type === 'jwt' || effective.auth.type === 'oauth2'
      ? [{ bearerAuth: [] }]
      : effective.auth.type === 'apiKey'
        ? [{ apiKeyAuth: [] }]
        : effective.auth.type === 'basic'
          ? [{ basicAuth: [] }]
          : undefined

  return {
    path,
    method: request.requestType === 'graphql' ? 'post' : toOpenApiMethod(request.method),
    operation: {
      operationId: request.id.replace(/[^a-zA-Z0-9_-]/g, '_'),
      summary: request.name,
      description:
        request.requestType === 'graphql'
          ? [folderName ? `Folder: ${folderName}` : '', 'GraphQL operation'].filter(Boolean).join(' · ')
          : folderName
            ? `Folder: ${folderName}`
            : undefined,
      tags: folderName ? [folderName] : ['Root'],
      parameters: parameters.length ? parameters : undefined,
      requestBody,
      servers: server && server !== rootServer ? [serverObject(server)] : undefined,
      security,
      responses: {
        '200': { description: 'Successful response' },
        default: { description: 'Error response' }
      }
    }
  }
}

/** Export collection as OpenAPI 3.1 JSON. `warnings` lists requests the format has no room for. */
export function buildOpenApi(collection: ApiCollection): { text: string; warnings: string[] } {
  const paths: Record<string, Record<string, { summary: string }>> = {}
  const warnings: string[] = []
  const rootServer = collection.requests.map((r) => parseRequestUrl(r.url).server).find(Boolean) ?? DEFAULT_SERVER
  const tags = new Set<string>()

  for (const request of collection.requests) {
    if (request.requestType === 'websocket') continue
    const folderName = collection.folders.find((f) => f.id === request.folderId)?.name
    if (folderName) tags.add(folderName)
    else tags.add('Root')

    const { path, method, operation } = operationFromRequest(request, collection, rootServer, folderName)
    if (!paths[path]) paths[path] = {}
    const taken = paths[path][method]
    if (taken) warnings.push(`"${request.name}" was left out: OpenAPI allows one ${method.toUpperCase()} ${path}, used by "${taken.summary}"`)
    else paths[path][method] = operation
  }

  const resolvedAuth = collection.requests.map((r) => applyParentInheritance(r, collection).auth)
  const hasBearer = resolvedAuth.some(
    (a) => a.type === 'bearer' || a.type === 'jwt' || a.type === 'oauth2'
  )
  const hasApiKey = resolvedAuth.some((a) => a.type === 'apiKey')
  const hasBasic = resolvedAuth.some((a) => a.type === 'basic')

  const securitySchemes: Record<string, unknown> = {}
  if (hasBearer) {
    securitySchemes.bearerAuth = { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
  }
  if (hasBasic) {
    securitySchemes.basicAuth = { type: 'http', scheme: 'basic' }
  }
  if (hasApiKey) {
    const sample = resolvedAuth.find((a) => a.type === 'apiKey')
    securitySchemes.apiKeyAuth = {
      type: 'apiKey',
      in: sample?.apiKeyLocation === 'query' ? 'query' : 'header',
      name: sample?.apiKeyName || 'X-API-Key'
    }
  }

  const doc = {
    openapi: '3.1.0',
    info: {
      title: collection.name,
      description: collection.description || `Exported from ${PRODUCT_NAME} on ${new Date().toISOString()}`,
      version: '1.0.0'
    },
    servers: [serverObject(rootServer)],
    tags: [...tags].map((name) => ({ name })),
    paths,
    components: Object.keys(securitySchemes).length ? { securitySchemes } : undefined
  }

  return { text: JSON.stringify(doc, null, 2), warnings }
}

export function exportToOpenApi(collection: ApiCollection): string {
  return buildOpenApi(collection).text
}
