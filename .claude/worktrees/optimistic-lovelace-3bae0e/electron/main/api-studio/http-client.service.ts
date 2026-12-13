/** The app's HTTP engine: settings-driven agents, the workspace cookie jar, and the app log. */
import { logger } from '../infra/logger.service'
import { agentsFor, cookieJar } from '../network/network-agents'
import { networkSettingsService } from '../network/network-settings.service'
import { HttpEngine } from './http-engine'

export const httpClientService = new HttpEngine({
  agentsFor: (url, overrides) => agentsFor(url, overrides),
  cookieJar,
  cookiesEnabled: () => networkSettingsService.get().cookies.enabled,
  onError: (message) => logger.error(message, 'ApiStudioHttpClient')
})
