import configJson from '../../config/config.json?raw'

export interface Config {
  server: {
    host: string
    port: number
  }
  apikey: string
  webhook: {
    host: string
    port: number
  }
  log: {
    level: string
  }
}

declare global {
  interface Window {
    APP_CONFIG?: Partial<Config> & {
      server?: Partial<Config['server']>
      webhook?: Partial<Config['webhook']>
      log?: Partial<Config['log']>
    }
  }
}

const DEFAULTS: Config = {
  server:  { host: 'localhost', port: 60327 },
  apikey:  'test',
  webhook: { host: '127.0.0.1', port: 60401 },
  log:     { level: 'info' },
}

const loadConfig = (): Config => {
  // 优先使用运行时配置（public/app-config.js，部署后可直接在服务器上编辑）
  if (typeof window !== 'undefined' && window.APP_CONFIG) {
    const r = window.APP_CONFIG
    return {
      server:  { ...DEFAULTS.server,  ...r.server  },
      apikey:  r.apikey  ?? DEFAULTS.apikey,
      webhook: { ...DEFAULTS.webhook, ...r.webhook },
      log:     { ...DEFAULTS.log,     ...r.log     },
    }
  }

  // 回退：build 时打包进来的 config/config.json
  try {
    const data = JSON.parse(configJson)
    return {
      server:  { host: data.server?.host  || DEFAULTS.server.host,
                 port: data.server?.port  || DEFAULTS.server.port },
      apikey:  data.apikey  || DEFAULTS.apikey,
      webhook: { host: data.webhook?.host || DEFAULTS.webhook.host,
                 port: data.webhook?.port || DEFAULTS.webhook.port },
      log:     { level: data.log?.level   || DEFAULTS.log.level },
    }
  } catch {
    return DEFAULTS
  }
}

export const config = loadConfig()

/** 返回当前页面协议（https 或 http），避免 Mixed Content 问题 */
const pageProtocol = (): string =>
  typeof window !== 'undefined'
    ? window.location.protocol.replace(':', '')
    : 'http'

export const getApiBaseUrl = () => {
  const { server, apikey } = config
  return {
    baseUrl: `${pageProtocol()}://${server.host}:${server.port}`,
    apikey,
  }
}

export const getWebhookUrl = () => {
  const { webhook } = config
  return `http://${webhook.host}:${webhook.port}`
}

export const getUploadsBaseUrl = () => {
  const { server } = config
  return `${pageProtocol()}://${server.host}:${server.port}/uploads`
}
