// VibeScore 运行时配置
// 此文件在部署后可直接在服务器上编辑，无需重新 build。
// 编辑后刷新浏览器即可生效。
// 优先级逻辑：运行时读 window.APP_CONFIG（来自 app-config.js）→ 找不到就降级用 build 时打包的 config/config.json。本地开发用 config.json，生产用 app-config.js，互不干扰。
window.APP_CONFIG = {
  server: {
    host: "laoke.vincentzyu233.cn",
    port: 60331
  },
  apikey: "test",
  webhook: {
    host: "laoke.vincentzyu233.cn",
    port: 60401
  },
  log: {
    level: "info"
  }
}
