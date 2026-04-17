# VibeScore 生产部署手册

## 架构概览（当前使用：HTTP 版）

```
浏览器
  │
  └─ http://laoke.vincentzyu233.cn:60331   (主入口，HTTP)
           │
           ▼
        Nginx :60331 (HTTP)
           │
           ├─ 静态文件  /data/react/vibescore_dist/
           ├─ proxy /api/      → FastAPI  :60327
           ├─ proxy /uploads/  → FastAPI  :60327
           └─ proxy /status    → Webhook  :60401
                    │
                    ▼
               SQLite  /data/vibe-score/py_backend/data/
```

> **端口规划（HTTP 版）**
> | 端口 | 用途 |
> |------|------|
> | 80   | HTTP → 跳转到 :60331 |
> | 60327 | FastAPI 后端（仅内网） |
> | 60331 | Nginx HTTP，对外暴露 |
> | 60401 | Webhook server（仅内网，nginx 内部转发） |
>
> 阿里云安全组只需放行：**80、60331**

---

## 一、安装依赖（服务器端，首次）

```bash
apt update && apt install -y nginx p7zip-full
systemctl enable nginx
systemctl start nginx
```

---

## 二、Nginx HTTP 配置

```bash
nano /etc/nginx/sites-available/vibescore
```

粘贴以下内容：

```nginx
# ── Block 1：HTTP 80 → :60331 ─────────────────────────────────────────
server {
    listen 80;
    server_name laoke.vincentzyu233.cn;
    return 301 http://$host:60331$request_uri;
}

# ── Block 2：主入口 HTTP :60331 ────────────────────────────────────────
server {
    listen 60331;
    server_name laoke.vincentzyu233.cn;

    root  /data/react/vibescore_dist;
    index index.html;

    # SPA 路由
    location / {
        try_files $uri $uri/ /index.html;
    }

    # app-config.js 禁止缓存（部署后服务器上直接编辑即可生效）
    location = /app-config.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        add_header Pragma "no-cache";
        expires 0;
    }

    # 代理 API 请求到 FastAPI
    location /api/ {
        proxy_pass         http://127.0.0.1:60327;
        proxy_set_header   Host $http_host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_read_timeout 300s;
        client_max_body_size 1100m;
    }

    # 代理上传文件
    location /uploads/ {
        proxy_pass         http://127.0.0.1:60327;
        proxy_set_header   Host $http_host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_read_timeout 120s;
    }

    # 代理 webhook status（浏览器轮询登录状态，内部转发到 60401）
    location = /status {
        proxy_pass         http://127.0.0.1:60401/status;
        proxy_set_header   Host $http_host;
        proxy_set_header   X-Real-IP $remote_addr;
    }

    # 静态资源长期缓存（content-addressed 文件名，immutable 安全）
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

启用并重载：

```bash
ln -sf /etc/nginx/sites-available/vibescore /etc/nginx/sites-enabled/vibescore
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx
systemctl status nginx
```

---

## 三、前端运行时配置（`app-config.js`）

前端 build 时 config 会打包进 JS bundle，但 `public/app-config.js` 会被原样复制到 dist，
**部署后可直接在服务器上编辑，无需重新 build，刷新浏览器即可生效**。

```bash
nano /data/react/vibescore_dist/app-config.js
```

HTTP 版内容（webhook port 与 server port 一致，走 nginx 内部转发）：

```js
// VibeScore 运行时配置
// 此文件在部署后可直接在服务器上编辑，无需重新 build。
// 编辑后刷新浏览器即可生效。
window.APP_CONFIG = {
  server: {
    host: "laoke.vincentzyu233.cn",
    port: 60331
  },
  apikey: "your-real-apikey-here",
  webhook: {
    host: "laoke.vincentzyu233.cn",
    port: 60331          // 与 server 一致，nginx 内部转发到 :60401
  },
  log: {
    level: "info"
  }
}
```

**优先级逻辑**：浏览器先加载 `app-config.js` 设置 `window.APP_CONFIG`，
`config.ts` 优先读它；若不存在则降级用 build 时打包进去的 `config/config.json`。
本地开发用 `config.json`，生产用 `app-config.js`，互不干扰。

---

## 四、Webhook Server（登录验证）

登录流程需要 webhook server 在后台运行（端口 60401，仅内网，nginx 负责对外转发）。

```bash
# 进入 screen 会话
screen -S vibe-score-node-webhook

# 启动 webhook server
cd /data/vibe-score/react_frontend
npm run dev:webhook
# 看到：[Webhook] Server running at http://127.0.0.1:60401

# Ctrl+A, D 脱离 screen（保持后台运行）
```

查看运行状态：

```bash
screen -ls                              # 列出所有 screen
screen -r vibe-score-node-webhook       # 重新进入查看日志
```

重启 webhook server：

```bash
screen -r vibe-score-node-webhook
# Ctrl+C 停止，再重新执行 npm run dev:webhook
```

---

## 五、每次更新前端（本地执行）

```bash
# 在项目根目录执行
python prod/deploy_frontend.py \
  --ip laoke.vincentzyu233.cn \
  --port 22 \
  --user root \
  --path /data/react/vibescore_dist
```

脚本流程：`npm run build` → `7z` 压缩 → `scp` 上传 → `ssh` 解压 → 删除临时归档。

上传完成后 Nginx 无需重启，刷新浏览器即可看到新版本。

> **注意**：每次 deploy 会清空 `/data/react/vibescore_dist/` 再解压，
> 若在服务器上改过 `app-config.js`，deploy 后需要重新编辑一次。
> 建议把生产 `app-config.js` 的内容备份到本地。

---

## 六、服务器端需要的软件

| 软件 | 安装命令 |
|------|---------|
| nginx | `apt install -y nginx` |
| p7zip | `apt install -y p7zip-full` |
| Node.js 22.9+ | 解压到 /data/nodejs，加入 PATH |
| uv（Python 包管理） | 见 [uv 官网](https://docs.astral.sh/uv/getting-started/installation/) |

---

## 七、常用运维命令

```bash
# Nginx 状态 / 重载 / 日志
systemctl status nginx
systemctl reload nginx
tail -f /var/log/nginx/error.log
tail -f /var/log/nginx/access.log
nginx -t

# 查看 screen 会话
screen -ls
screen -r vibe-score-py-backend
screen -r vibe-score-node-webhook
```

---

## 附：旧 HTTPS 配置（备用，备份在 /etc/nginx/sites-available/vibescore.https.bak.20260414）

<details>
<summary>展开查看 HTTPS nginx 配置</summary>

> **注意**：port 60331 只配 SSL（`listen 60331 ssl`），不要在同一端口再加一个无 SSL 的 server block，
> 否则 nginx 会报 `no ssl_certificate defined`。

```nginx
# ── Block 1：HTTP 80 → 强制跳转 HTTPS :60331 ─────────────────────────
server {
    listen 80;
    server_name laoke.vincentzyu233.cn;
    return 301 https://$host:60331$request_uri;
}

# ── Block 2：HTTPS 443 → /vibescore 跳转到 :60331 ────────────────────
server {
    listen 443 ssl;
    server_name laoke.vincentzyu233.cn;

    ssl_certificate     /etc/letsencrypt/live/laoke.vincentzyu233.cn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/laoke.vincentzyu233.cn/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;

    location /vibescore {
        return 301 https://laoke.vincentzyu233.cn:60331/;
    }

    location / {
        return 404;
    }
}

# ── Block 3：主入口 HTTPS :60331 ──────────────────────────────────────
server {
    listen 60331 ssl;
    server_name laoke.vincentzyu233.cn;

    ssl_certificate     /etc/letsencrypt/live/laoke.vincentzyu233.cn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/laoke.vincentzyu233.cn/privkey.pem;
    ssl_protocols       TLSv1.2 TLSv1.3;
    ssl_ciphers         HIGH:!aNULL:!MD5;

    root  /data/react/vibescore_dist;
    index index.html;

    location / {
        try_files $uri $uri/ /index.html;
    }

    location = /app-config.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        add_header Pragma "no-cache";
        expires 0;
    }

    location /api/ {
        proxy_pass         http://127.0.0.1:60327;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_read_timeout 300s;
        client_max_body_size 1100m;
    }

    location /uploads/ {
        proxy_pass         http://127.0.0.1:60327;
        proxy_set_header   Host $host;
        proxy_set_header   X-Real-IP $remote_addr;
        proxy_read_timeout 120s;
    }

    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }
}
```

</details>
