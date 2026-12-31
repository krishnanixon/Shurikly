import type { ApiSpec } from '../../types/ai-engineer'

/** Strip secrets before optional AI enrichment. */
export function sanitizeSpecForAi(spec: ApiSpec): ApiSpec {
  return {
    ...spec,
    endpoints: spec.endpoints.map((e) => ({
      ...e,
      description: e.description,
      requestBody: e.requestBody
        ? {
            ...e.requestBody,
            example: e.requestBody.example
          }
        : undefined
    }))
  }
}
