/**
 * The app's agents: proxy from the network settings (none / system / manual), with the
 * system answer coming from Electron's PAC resolution. Agents are dropped whenever network
 * settings change. The agent building itself is Electron-free (agent-factory.ts).
 */
import { session } from 'electron'
import { selectProxy, type ProxySelection } from '@shared/lib/network/proxy'
import { logger } from '../infra/logger.service'
import { networkSettingsService } from './network-settings.service'
import { createAgentFactory } from './agent-factory'
import { CookieJarService } from './cookie-jar.service'
import { dataFilePath } from '../infra/json-store'

export type { HopAgents } from './agent-factory'

const warnedUnsupported = new Set<string>()

async function resolveSystemProxy(url: string): Promise<string> {
  try {
    // Chromium wants http(s) for PAC lookups; ws(s) resolves like its http(s) twin.
    return await session.defaultSession.resolveProxy(url.replace(/^ws(s?):/i, 'http$1:'))
  } catch (error) {
    logger.warn(
      `System proxy lookup failed: ${error instanceof Error ? error.message : error}`,
      'Network'
    )
    return 'DIRECT'
  }
}

/** Proxy for one URL according to the global settings. */
export async function resolveProxyFor(url: string): Promise<ProxySelection> {
  const settings = networkSettingsService.get()
  const selection = selectProxy(url, settings.proxy, {
    password:
      settings.proxy.mode === 'manual' && settings.proxy.authEnabled
        ? networkSettingsService.getProxyPassword()
        : null,
    systemResult: settings.proxy.mode === 'system' ? await resolveSystemProxy(url) : undefined
  })
  if (selection.unsupported && !warnedUnsupported.has(selection.unsupported)) {
    warnedUnsupported.add(selection.unsupported)
    logger.warn(
      `System proxy type ${selection.unsupported} is not supported; connecting directly`,
      'Network'
    )
  }
  return selection
}

const agents = createAgentFactory({
  getSettings: () => networkSettingsService.get(),
  resolveProxy: resolveProxyFor,
  getPassphrase: (id) => networkSettingsService.getCertificatePassphrase(id)
})

networkSettingsService.onChange(() => agents.clear())

export const agentsFor = agents.agentsFor

/** The shared workspace jar (single workspace today: `default`). */
export const cookieJar = new CookieJarService(() => dataFilePath('cookies/default.json'))
