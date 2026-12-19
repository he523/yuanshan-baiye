# Supabase 反向代理（Cloudflare Worker）

只在确认 `https://<ref>.supabase.co` 在当前网络不可达时，才需要这个 Worker。不要把「域名拼错」误判成网络问题：`<ref>` 必须与 anon key 的 JWT `ref` 完全一致。  
它只做一件事：把 `https://api.你的域名/rest/v1/*` 原样转发到 Supabase 的 `/rest/v1/*`，并补上 CORS 头。

## 文件

- `worker.js`：Worker 本体，零依赖，只放行 `/rest/v1`。
- `wrangler.toml`：仅用于 `wrangler deploy --temporary` 的本地预览；正式部署走下面的脚本。
- `../scripts/deploy-worker.mjs`：用 Cloudflare API 上传 Worker、绑定自定义域名、探测连通性。

## 一次性创建 API Token

Cloudflare Dashboard → 右上角头像 → **My Profile** → **API Tokens** → **Create Token** → **Create Custom Token**。

权限：

| 类型 | 权限 | 级别 |
| --- | --- | --- |
| Account | Workers Scripts | Edit |
| Zone | Workers Routes | Edit |
| Zone | Zone | Read |
| Zone | DNS | Edit（自定义域名失败时的回退需要） |

Account Resources 选你的账号；Zone Resources 选站点所在的域名。创建后只显示一次，复制到：

`_tmp/cf-token.txt`

`_tmp/` 已在 `.gitignore`，不会被提交。不要把 token 写进 README、config 或聊天。

## 部署

```powershell
cd C:\Users\VOS_User\Documents\COMMON\yuanshan_web
node scripts/deploy-worker.mjs --site https://你的站点域名
```

脚本会：

1. 读取 token 与 zone；
2. 上传 `yuanshan-api`；
3. 绑定 `api.<站点根域>`（自动创建 DNS 与证书）；
4. 用 `public/config.json` 或 `_tmp/supabase-anon.txt` 里的 anon key 探测 REST；
5. 打印 `proxy https://api.<站点根域>`。

如果只想先看选中的 zone 与主机名：

```powershell
node scripts/deploy-worker.mjs --site https://你的站点域名 --dry-run
```

## 接入站点

把 `public/config.json` 改成：

```json
{
  "supabaseUrl": "https://api.你的域名",
  "supabaseAnonKey": "你的 anon public key",
  "note": "Supabase via Cloudflare Worker"
}
```

然后 `npm run build`、提交、推送。前端仍然拼接 `/rest/v1/...`，Worker 不需要改路径。

## CORS

部署脚本会把以下 origin 注入 Worker 的 `ALLOWED_ORIGINS`：

- 站点自身的 origin；
- zone 根域与 `www`；
- `https://he523.github.io`；
- `http://localhost:5173 / 5177 / 4173 / 4175` 与 `127.0.0.1` 同名端口。

需要加别的来源时，在 `scripts/deploy-worker.mjs` 的 `allowed` 数组里加一项再重跑。

## 备注

- `wrangler deploy --temporary` 只适合验证代码；临时账号 60 分钟内不 claim 会失效，而且当前网络对 `*.workers.dev` 的 DNS 被污染、TLS 被重置，不能作为正式地址。
- Worker 免费额度每天 10 万次请求；百业站的名册流量远低于此。
- 正式地址必须是 Cloudflare 上的自定义域名，而不是 `workers.dev`。 
