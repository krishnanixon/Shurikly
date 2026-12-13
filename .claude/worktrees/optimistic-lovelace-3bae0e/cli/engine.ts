/**
 * The command line's runner engine: the app's HTTP engine and script sandbox, with network
 * settings from flags and HTTP_PROXY / HTTPS_PROXY / NO_PROXY instead of the settings file,
 * and an in-memory cookie jar that lasts for one run.
 */
import type { RunnerEngine } from '@shared/lib/runner/run'
import { proxySettingsFromEnv, selectProxy } from '@shared/lib/network/proxy'
import { DEFAULT_NETWORK_SETTINGS, type NetworkSettings } from '@shared/types/network'
import { HttpEngine } from '../electron/main/api-studio/http-engine'
import { ScriptRunnerService } from '../electron/main/api-studio/script-runner.service'
import { stopSandbox } from '../electron/main/api-studio/script-sandbox'
import { createAgentFactory } from '../electron/main/network/agent-factory'
import { CookieJarService } from '../electron/main/network/cookie-jar.service'

export interface NodeEngineOptions {
  insecure: boolean
  ca: string[]
  cert?: string
  key?: string
  pfx?: string
  passphrase?: string
  proxy?: string
  proxyBypass?: string
  env: Record<string, string | undefined>
}

export const CLI_CERTIFICATE_ID = 'cli'

export function networkSettingsFromOptions(options: NodeEngineOptions): NetworkSettings {
  const clientCertificates: NetworkSettings['tls']['clientCertificates'] = []
  if (options.pfx) {
    clientCertificates.push({
      id: CLI_CERTIFICATE_ID,
      host: '*',
      kind: 'pfx',
      pfxPath: options.pfx,
      enabled: true
    })
  } else if (options.cert && options.key) {
    clientCertificates.push({
      id: CLI_CERTIFICATE_ID,
      host: '*',
      kind: 'pem',
      certPath: options.cert,
      keyPath: options.key,
      enabled: true
    })
  }
  return {
    proxy: proxySettingsFromEnv(options.env, {
      httpProxy: options.proxy,
      bypass: options.proxyBypass
    }),
    tls: {
      ...DEFAULT_NETWORK_SETTINGS.tls,
      verifySsl: !options.insecure,
      caCertPaths: options.ca,
      clientCertificates
    },
    cookies: { enabled: true }
  }
}

export function createNodeEngine(
  options: NodeEngineOptions
): RunnerEngine & { close: () => Promise<void> } {
  const settings = networkSettingsFromOptions(options)
  const agents = createAgentFactory({
    getSettings: () => settings,
    resolveProxy: async (url) => selectProxy(url, settings.proxy),
    getPassphrase: (id) => (id === CLI_CERTIFICATE_ID ? (options.passphrase ?? null) : null)
  })
  const http = new HttpEngine({
    // --insecure wins over a request's own "verify SSL" setting.
    agentsFor: (url, overrides) =>
      agents.agentsFor(url, options.insecure ? { ...overrides, verifySsl: false } : overrides),
    cookieJar: new CookieJarService(null),
    cookiesEnabled: () => true
  })
  const scripts = new ScriptRunnerService()

  return {
    execute: (resolved) => http.execute(resolved),
    runPreRequest: (input) => scripts.runPreRequest(input),
    runTests: (input) => scripts.runTests(input),
    close: async () => {
      agents.clear()
      await stopSandbox()
    }
  }
}
