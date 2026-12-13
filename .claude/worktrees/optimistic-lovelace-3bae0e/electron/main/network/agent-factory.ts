/**
 * Builds the Node agents one request hop uses: proxy plus TLS options (verification, extra CAs,
 * client certificate for the host). Agents are cached by their effective configuration.
 * No Electron imports: where settings and the proxy answer come from is injected, so the app
 * (settings file + system proxy) and the command line (flags + env vars) share this.
 */
import http from 'node:http'
import https from 'node:https'
import { readFile } from 'node:fs/promises'
import { HttpProxyAgent } from 'http-proxy-agent'
import { HttpsProxyAgent } from 'https-proxy-agent'
import type { ConnectionOptions } from 'node:tls'
import type { NetworkSettings, RequestNetworkOptions } from '@shared/types/network'
import type { ProxySelection } from '@shared/lib/network/proxy'
import { buildTlsOptions, type BuiltTlsOptions } from './tls-options'

export interface HopAgents {
  agent: http.Agent
  proxy: ProxySelection
  tls: BuiltTlsOptions
}

export interface AgentFactoryDeps {
  getSettings: () => NetworkSettings
  /** Proxy for one target URL. */
  resolveProxy: (url: string) => Promise<ProxySelection>
  /** Passphrase for a client certificate id. */
  getPassphrase: (certificateId: string) => string | null
  readFile?: (path: string) => Promise<Buffer>
}

export interface AgentFactory {
  /**
   * Agent for one hop. `tunnel` forces a CONNECT tunnel even for plain `ws://`/`http://`
   * targets (needed for WebSocket upgrades through an HTTP proxy).
   */
  agentsFor: (
    target: string,
    overrides?: RequestNetworkOptions,
    options?: { tunnel?: boolean }
  ) => Promise<HopAgents>
  /** Destroys cached agents (call when settings change). */
  clear: () => void
}

/**
 * https-proxy-agent drops the agent's own options when it upgrades the tunnel to TLS, so
 * the target's TLS options (verification, CAs, client certificate) are injected here.
 */
class TunnelAgent extends HttpsProxyAgent<string> {
  constructor(
    proxy: string,
    private readonly targetTls: ConnectionOptions
  ) {
    // The proxy itself (if https://) is checked with the same trust settings, but never
    // gets the client certificate.
    super(proxy, {
      keepAlive: true,
      ca: targetTls.ca,
      rejectUnauthorized: targetTls.rejectUnauthorized
    })
  }

  override connect(
    req: http.ClientRequest,
    opts: Parameters<HttpsProxyAgent<string>['connect']>[1]
  ) {
    const defined = Object.fromEntries(
      Object.entries(this.targetTls).filter(([, value]) => value !== undefined)
    )
    return super.connect(req, { ...opts, ...defined } as typeof opts)
  }
}

const MAX_CACHED_AGENTS = 32

export function createAgentFactory(deps: AgentFactoryDeps): AgentFactory {
  const agentCache = new Map<string, http.Agent>()

  function remember(key: string, agent: http.Agent): http.Agent {
    if (agentCache.size >= MAX_CACHED_AGENTS) {
      const oldest = agentCache.keys().next().value
      if (oldest !== undefined) {
        agentCache.get(oldest)?.destroy()
        agentCache.delete(oldest)
      }
    }
    agentCache.set(key, agent)
    return agent
  }

  async function agentsFor(
    target: string,
    overrides?: RequestNetworkOptions,
    options: { tunnel?: boolean } = {}
  ): Promise<HopAgents> {
    const url = new URL(target)
    const settings = deps.getSettings()
    const secure = url.protocol === 'https:' || url.protocol === 'wss:'
    const [proxy, tls] = await Promise.all([
      deps.resolveProxy(target),
      buildTlsOptions(url, settings.tls, overrides, {
        readFile: deps.readFile ?? ((path) => readFile(path)),
        getPassphrase: deps.getPassphrase
      })
    ])

    const tunnel = Boolean(proxy.proxyUrl) && (secure || options.tunnel)
    const key = JSON.stringify([
      proxy.proxyUrl,
      secure,
      tunnel,
      tls.rejectUnauthorized,
      settings.tls.useSystemCa,
      settings.tls.caCertPaths,
      tls.clientCertificateId ?? null
    ])
    const cached = agentCache.get(key)
    if (cached) return { agent: cached, proxy, tls }

    const tlsOptions: ConnectionOptions = {
      rejectUnauthorized: tls.rejectUnauthorized,
      ca: tls.ca,
      cert: tls.cert,
      key: tls.key,
      pfx: tls.pfx,
      passphrase: tls.passphrase
    }

    let agent: http.Agent
    if (proxy.proxyUrl && tunnel) {
      agent = new TunnelAgent(proxy.proxyUrl, tlsOptions)
    } else if (proxy.proxyUrl) {
      agent = new HttpProxyAgent(proxy.proxyUrl, { keepAlive: true })
    } else if (secure) {
      agent = new https.Agent({ keepAlive: true, ...tlsOptions })
    } else {
      agent = new http.Agent({ keepAlive: true })
    }
    return { agent: remember(key, agent), proxy, tls }
  }

  return {
    agentsFor,
    clear() {
      for (const agent of agentCache.values()) agent.destroy()
      agentCache.clear()
    }
  }
}
