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

const loadConfig = (): Config => {
  try {
    const data = JSON.parse(configJson)
    return {
      server: {
        host: data.server?.host || 'localhost',
        port: data.server?.port || 60327,
      },
      apikey: data.apikey || 'test',
      webhook: {
        host: data.webhook?.host || '127.0.0.1',
        port: data.webhook?.port || 60401,
      },
      log: {
        level: data.log?.level || 'info'
      }
    }
  } catch (error) {
    console.error('Error loading config:', error)
    return {
      server: { host: 'localhost', port: 60327 },
      apikey: 'test',
      webhook: { host: '127.0.0.1', port: 60401 },
      log: { level: 'info' }
    }
  }
}

export const config = loadConfig()

export const getApiBaseUrl = () => {
  const { server, apikey } = config
  return {
    baseUrl: `http://${server.host}:${server.port}`,
    apikey,
  }
}

export const getWebhookUrl = () => {
  const { webhook } = config
  return `http://${webhook.host}:${webhook.port}`
}

export const getUploadsBaseUrl = () => {
  const { server } = config
  return `http://${server.host}:${server.port}/uploads`
}
