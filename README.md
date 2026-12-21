# 远山 · 燕云十六声百业同人站

> 青山在远，行者将至。

**在线地址：<https://he523.github.io/yuanshan-baiye/>** · **仓库：<https://github.com/he523/yuanshan-baiye>**

[![Deploy to GitHub Pages](https://github.com/he523/yuanshan-baiye/actions/workflows/deploy.yml/badge.svg)](https://github.com/he523/yuanshan-baiye/actions/workflows/deploy.yml)

![远山首屏](docs/preview.jpg)

「远山」是一个《燕云十六声》百业（公会）的同人展示站。整站以宣纸、墨色、朱砂与雪为视觉基调，用六卷叙事把百业玩法、同袍名册、战功、影集与入山方式串成一条从山脚走到山门的路径。

同袍录不是写死的名单：每位同袍可以自己登记、改页、除名，数据存在 Supabase 的免费 Postgres 里，全站仍是纯静态页。

参考站 `jianqiyingfengxue.top` 仅用于了解百业的常见信息结构；本站在信息编排、视觉语言和交互方式上全部重做。

---

## 一、快速开始

```bash
npm install       # 首次安装依赖
npm run dev       # 开发服务器 http://127.0.0.1:5177
npm run build     # 类型检查 + 生产构建，产物在 dist/
npm run preview   # 预览构建产物 http://127.0.0.1:4173
```

要求 Node.js ≥ 20。构建产物是纯静态文件，可直接部署到任意静态托管（Nginx、Vercel、Netlify、OSS/COS 等）。`vite.config.ts` 中 `base: "./"`，因此部署在子目录（如 `/yuanshan/`）也能正常加载资源。

> 背景音乐会等页面空闲后尝试自动播放；启动时只挂好音源（preload="none"，不拉整首）。自动播放被拦会先试静音起播，仍不行就在左下角提示，访客第一次点击任意位置或「启声」即可开声。右上角可随时开关与调音量。

> 调试特效：开发模式下访问 `http://127.0.0.1:5177/?fxdebug=1`，画布会保留绘制缓冲，可在控制台用 `__snow3d.stats()` / `__ink.stats()` 查看粒子数、平均亮度与帧数，也方便截图分析。生产构建不暴露这些接口。

> 同袍录默认有两种演示：本机 `localhost` 自动进入「本地演示」，密语统一为 `yuanshan`；任意地址加 `?demo=1` 也可。本仓库的 `public/config.json` 已指向远山正式 Supabase 项目，线上名册直接走官方 REST API；`localhost` 仍进入本地演示，避免测试写入云端。
>
> 如果 `https://<ref>.supabase.co/rest/v1/` 打不开，先逐字符核对 Project URL 里的 `ref` 与 anon key 的 JWT `ref` 是否一致（少一个字符就会 NXDOMAIN，这不是网络故障）。确认被网络阻断后，再按 [cloudflare/README.md](cloudflare/README.md) 部署 Worker 反代，把 `supabaseUrl` 换成 `https://api.你的域名`。

推送 `main` 分支后，`.github/workflows/deploy.yml` 会自动执行 `npm ci && npm run build` 并发布 `dist/` 到 GitHub Pages；也可以在仓库的 Actions 页手动触发。首次使用需要在 **Settings → Pages → Build and deployment → Source** 里选择 **GitHub Actions**（仓库创建时已通过 API 帮你打开）。

---

## 二、页面结构

站点是**六块整屏**，不是长文档：导航、URL hash 与屏号一一对应，屏内可自由滚动，屏与屏之间是宣纸过场（也可以不播）。

| 屏 | 锚点 | 内容 |
| --- | --- | --- |
| 一 · 首页 | `#index` | 竖排「远山」字标、月山雪景（WebGL 雪霰）、同袍合影玻璃卡与社众数、流云与雨幕、四屏入口 |
| 二 · 百业有战 | `#intel` | 三个页签：**战**（50v50、五路、三阶段时间轴、四个战位、胜负判定）、**周**（12 项可勾选清单 + 环形进度 + 本地保存）、**季**（发财树四阶段） |
| 三 · 同袍录 | `#roster` | 云端名册：竖排卡墙、按流派与玩法筛选、点开看造诣 / 双选流派 / 签名 / 形象照，成员自己登记、改页、除名 |
| 四 · 山不过来 | `#world` | 墨雾湖面（WebGL 流体，指针可搅动）、三条约定的折叠段、关键数字 |
| 五 · 山中有影 | `#media` | 影集：前三行是流动的同袍墙（只放名册里登记的成员，含外援；有形象照放照，没有就放名签），最后一行是 10 张种子图；原生 `dialog` 灯箱（← → / Esc / 触摸滑动） |
| 六 · 入山 | `#more` | 入山三步、集结时刻、四条群规、复制百业名、致谢与版权 |

---

## 三、技术要点

- **Vite 8 + TypeScript 5.9，无运行时框架**：`src/main.ts` 只做装配，交互分散在 `src/modules/` 下的小模块里，没有 React/Vue 运行时开销。
- **导航即路由**：`src/modules/deck.ts` 管理六个 `<section class="screen">`，hash 与屏号对齐，支持导航点击、Tab、方向键、滚轮（累计 44px）与触屏滑动；非当前屏加 `inert`，键盘与读屏不会跑进去。
- **开场影片**：首次进入先播 `public/media/intro.mp4`（3s、1280×720、约 513KB，雪夜落印），视频按 `contain` 完整呈现（落印不被裁切），上下留白由同一帧 `intro-poster.webp` 放大虚化垫底；等 `loadeddata` 之后才淡入并起播，落印从第一帧完整播完，竖屏再放大 1.42 倍。点右下「跳过开场」、点画面任意处或按 `Esc` 都可跳过；播完（起播超过 2.6s、播放超过 7.6s 的兜底同样生效）后 900ms 渐入正文。同一会话只播一次（`sessionStorage` 的 `ys-intro-seen`），带 hash 的深链、`prefers-reduced-motion` 与 `saveData`/2G 直接跳过；影片期间正文 `inert`，雪花与墨雾推迟到交接后再起。
- **懒装配**：每屏的模块只在第一次进入时 `import()`——`roster`、`gallery`、`tabs`、`weekly`、`accordion`、`snow3d`、`ink` 都是独立 chunk；屏内图片写成 `data-src` / `data-srcset`，进入该屏才由 `hydrateImages()` 换成真 `src`，首屏以前一张都不发。
- **图片自适应**：`<picture>` + `srcset`/`sizes`，每张图有 `*-560.webp` 与 `*-1120.webp` 两档；首屏只预载 1440 宽的月山与手机端 720 宽合影，其余 `loading="lazy" decoding="async"`。`public/media/` 全部 WebP，最大的单张 223KB。读请求把 `apikey` 放在查询串里，跨域 GET 不再触发 OPTIONS 预检；首页只在浏览器空闲时发一条只取 id 的人数查询，不拉整册。
- **样式**：`src/styles/` 下 17 个文件（base / chrome / fonts / fx / hero / index / intel / intro / light / media / members / more / motion / roster / transition / world），Vite 合成一个 `index-*.css`。
- **云端同袍录（Supabase，无自建后端）**：静态页直接用 `fetch` 调 PostgREST 与三个 `security definer` RPC。表只开放 `select` 且公开列不含密语哈希；登记 / 改页 / 除名分别校验字段、本人密语（bcrypt，错误时 `pg_sleep(0.4)`）与辞行句。形象照在浏览器压成 900px WebP data URL（单张 ≤300KB）再入库，并另生成 240×320 WebP 缩略图存 `portrait_thumb`；旧库没有该列时自动回退原图。没有配置时自动回落「本地演示 / 只读示例」，不会白屏或报错。
- **名册数据层**（`src/modules/members/store.ts`）：先按新表（含 `school` 列）查，遇到 42703 自动回退旧列，并把「有没有 `school`」的结论写进 `sessionStorage`，同一会话只探测一次；列表一次最多取 200 条（名册上限）；列表不取形象照，卡面按可见性懒加载，详情与影集共用同一份按 id 缓存，并按 `in.(…)` 合并批量拉。读请求 5 秒超时会自动重试一次（总预算 ≤10 秒；写请求不重试，免得重复入册），仍失败才进错误态。
- **展墙缩略图**：优先读 `portrait_thumb`（240×320 WebP，约 5–10KB/张），旧数据无 thumb 时回退原图；详情仍取 900px 原图，卡面与影集不再各自解码整张。
- **WebGL2 双特效（零依赖）**：首屏雪霰（16000 个点精灵，顶点着色器做下落、摆动与景深）与湖面墨雾（Stable Fluids：128² 速度场、512² 染料场、18 次 Jacobi 压力迭代）。共享 `src/modules/fx/gl.ts`，动态 import 独立 chunk；DPR 上限 1.75、离开视口暂停、`saveData`/2G 直接跳过；无 WebGL2 时移除画布回落到静态图与 2D 雪。
- **动效三态开关**：页头「✳ 动效」在「跟随系统 → 开启 → 关闭」间循环，写入 `localStorage` 的 `ys-fx`；关闭后雪、墨雾与过场一起停，翻屏改瞬时。
- **音乐**：`preload="none"`，启动时只写入 src 并预先监听首次手势（不会拉整首）；页面 `load` 后的空闲时段（最多等 700ms，兜底 1.8s）再试自动播放，被拦就静音起播，再不行提示。首次手势会立即起播/开声，不再错过用户激活。`saveData` 或 2G 网络不加载。
- **可访问性**：跳至主内容链接、`aria-expanded`/`aria-selected`/`aria-controls`、灯箱焦点回归、`prefers-reduced-motion` 下减弱动效、正文对比度按宣纸底校准。

![宣纸过卷：屏与屏之间，纸面遮住视口，印着目标屏的序号、屏名、短句与朱砂印章](docs/turn.jpg)

构建体积（未压缩，`npm run build` 实跑）：CSS 127.20KB，主 JS 38.32KB，名册 chunk 29.04KB，影集 chunk 11.00KB，名册数据层 16.63KB，计数 chunk 0.45KB，特效 chunk 19.59KB，字体与纹理约 404KB。

---

## 四、目录

```
yuanshan_web/
├─ index.html                # 六屏内容、图片声明、名册与灯箱骨架
├─ src/
│  ├─ main.ts                # 入口：装配 deck / header / audio / 逐屏懒加载
│  ├─ modules/
│  │  ├─ deck.ts             # 六屏切换、hash 路由、滚轮 / 触摸 / 键盘
│  │  ├─ transition.ts       # 宣纸过场：卷动、印章、屏名
│  │  ├─ intro.ts            # 开场影片：起播、跳过、交接渐入
│  │  ├─ roster.ts           # 同袍录界面（卡墙、筛选、详情、表单）
│  │  ├─ gallery.ts          # 影集：流动展墙、灯箱、缩略图缓存
│  │  ├─ audio.ts            # 背景音乐：起播策略、音量、开关
│  │  ├─ snow.ts             # 2D 雪（WebGL 不在时的回落）
│  │  ├─ tabs.ts / weekly.ts / accordion.ts   # 百业有战的三个交互
│  │  ├─ header.ts / reveal.ts / credits.ts / toast.ts / util.ts
│  │  ├─ fx/                 # gl 工具层、snow3d 雪霰、ink 墨雾、pref 偏好、index 懒加载入口
│  │  └─ members/            # model 字段规则、store 三态与数据层、image 客户端压缩
│  ├─ styles/                # 17 个 CSS，见上一节
│  └─ assets/                # 字体子集、纸纹、颗粒（12 个文件，约 393KB）
├─ public/
│  ├─ media/                 # 图片、印章、favicon、og.jpg、bgm.mp3、intro.mp4 / intro-poster.webp
│  └─ config.json            # Supabase URL 与 anon key、bgm 覆盖（留空 = 只读示例）
├─ supabase/schema.sql       # 表、RLS、三个 RPC、字段校验
├─ cloudflare/               # Supabase 反代：worker.js、wrangler.toml、接入说明
├─ docs/                     # DATABASE.md、AUDIT*.md、过场与验收截图
├─ scripts/
│  ├─ build-images.py        # 由 _raw 原图生成两档 WebP、印章、OG 图
│  ├─ build-fonts.py         # 扫描页面文字，请求子集并生成本地 fonts.css
│  ├─ deploy-worker.mjs      # 上传并绑定 Cloudflare Worker 的 api.<域名>
│  └─ keepalive.mjs          # 定时 ping Supabase，避免免费项目闲置暂停
├─ .github/workflows/        # deploy.yml 发布 Pages；keepalive.yml 保活
├─ _raw/  _qa/               # 原始素材与验收产物，已被 .gitignore 忽略
└─ NOTES.md                  # 调研笔记（百业玩法、参考站结构）
```

---

---

## 五、如何换成你们百业自己的内容

### 1. 同袍名册（云端，成员自己维护）

名册不再写在 HTML 里，而是 Supabase 里的一张表。完整步骤见 **[docs/DATABASE.md](docs/DATABASE.md)**，简述：

1. 建一个 Supabase Free 项目（新加坡 / 东京），在 SQL Editor 整段执行 `supabase/schema.sql`；旧库也直接重跑，脚本会自动补 `school` 列并按旧 `weapon` 列回填流派，不要求删表；
2. 到 Settings → API 复制 **Project URL** 与 **anon public** key；
3. 填入 `public/config.json`，推送 `main`，等 Pages 自动部署；
4. 如果 Project URL 打不开，先核对 ref；确认是网络阻断，再按 [cloudflare/README.md](cloudflare/README.md) 部署反代并把 URL 换成 `https://api.你的域名`；
5. 第一位同袍登记时把职位选为「社主」；
6. 可选：执行文档里的 SQL 设「百业暗号」，只让知道暗号的人登记。

字段包括角色名、职位（社主 / 副社主 / 执事 / 社众）、武学流派（十二流派，最多双选）、武学与探索造诣、常玩标签、常在线、入伙年月、江湖签名、形象照；本人密语为 6–32 位，入库只存 bcrypt。改页与除名都要验密语，除名还必须逐字输入「江湖路远，有缘再见」。

没有配置云端时：`localhost` 或 `?demo=1` 是本地演示（16 位示例、密语 `yuanshan`）；其他地址展示只读示例。清除本地演示数据：开发者工具里删除 `localStorage["ys-roster-v1"]`，刷新即恢复。

### 2. 战功与数字

- `#index` 首屏的四项入口数字（`data-count` 控制滚动计数）；
- `#index` 玻璃卡里的社众数 `[data-member-count]`——首屏空闲时单发一条轻量计数查询，名册进场后以名册广播为准；
- `#intel` 的「战」页签：时间轴、四个战位与胜负判定；
- `#world` 的 facts：三条约定的折叠段与关键数字。

### 3. 图片

把原图放进 `_raw/`，按 `scripts/build-images.py` 里的命名替换，然后：

```bash
python scripts/build-images.py
```

脚本依赖 Pillow（已在环境中）。它会重新生成 `public/media/` 下的 WebP、印章、favicon 与 `og.jpg`。

当前图片来源：
- `_raw/shot-01..09.jpg`：Steam 商店页公开截图；
- `_raw/user-portrait.jpg`、`_raw/user-duo.jpg`：你提供的两张图。

### 4. 背景音乐

默认曲目在 `public/media/bgm.mp3`。页面空闲后会自动尝试播放；启动时会先备好音源并监听首次手势。若浏览器拦截，会先尝试静音起播，仍不行则在左下角提示，访客第一次点击任意位置或「启声」即可开声。右上角「听风 / 息声」可随时开关，悬停或键盘聚焦可调音量；开关与音量存在 localStorage。

换曲时替换 `public/media/bgm.mp3`（直接放源文件即可；若需压缩，建议 44.1kHz / 192–320kbps MP3），或在 `public/config.json` 的 `bgm` 填一个完整 URL。同步更新 `src/modules/audio.ts` 顶部的 `TRACK` 与页脚署名。

当前曲目：**《不管正派反派，吃个年夜饭先！！》— 小鷹**。

### 5. 开场影片

换片只需替换 `public/media/intro.mp4`（建议 1280×720、H.264、≤4s，编码时加 `-movflags +faststart`），再用 `ffmpeg -y -i public/media/intro.mp4 -frames:v 1 -vf scale=1280:-2 -c:v libwebp -quality 76 public/media/intro-poster.webp` 重做首帧海报。代码里的 2.6s / 7.6s 只是兜底上限，片子长短不必改代码；想在同一标签页重看开场，控制台执行 `sessionStorage.removeItem('ys-intro-seen')` 后刷新即可。 换片时记得把 `src/modules/intro.ts` 的 `SRC` 与 `src/styles/intro.css` 里 `.intro__bed` 的 `?v=` 一起改成当天日期，否则回访者会继续用浏览器缓存的旧片。

### 5. 文案

除同袍录来自 Supabase 外，全站文案都在 `index.html`。群规、入山步骤、集结时刻表均为示意，请按实际群情替换。

### 6. 字体

改动中文文案后，建议重新生成字体子集，否则新字会回退到系统字体：

```bash
python scripts/build-fonts.py
npm run build
```

脚本会按 `index.html` 六个 `data-screen` 分桶统计字符，生成 9 个 Noto 块；`font-chunks.ts` 供运行时按屏加载，`fonts.css` 只列首页块。改动文案后重跑即可。

---

## 六、署名与版权

- 背景音乐：《不管正派反派，吃个年夜饭先！！》— 小鷹；音频文件由站主本地提供，仅作同人展示，版权归原作者所有
- 字体：Noto Serif SC、Cormorant Garamond，SIL Open Font License 1.1（全文见 `LICENSES/`）
- 游戏截图：来自《燕云十六声》Steam 商店页公开素材，版权归网易及原权利人所有
- 用户提供图片：版权归提供者所有

本站为玩家自制的同人展示页，与网易及《燕云十六声》官方无关。战绩、群规与入山信息为演示数据；同袍名册在接通云端前展示示例，接通后由同袍自己填写。名册字段与形象照对所有访问者公开可读，请勿上传真实姓名、联系方式等隐私。若要公开上线，建议把游戏截图替换为你们自己拍摄的截图，或取得相应授权。

---

## 七、已知说明

- 宽度 > 1080px 时导航直接展开，汉堡按钮隐藏，这是响应式设计而非失效。
- 灯箱使用原生 `<dialog>`，Esc 关闭由浏览器处理；合成键盘事件不会触发，真实按键正常。
- 复制按钮优先使用 `document.execCommand("copy")`（在点击手势内执行，不弹权限提示），失败时才回退到 Clipboard API。
- 站点按桌面与移动端两套构图优化；超宽屏（> 1920px）内容居中，不会拉伸图片。
- 翻屏由 `src/modules/deck.ts` 接管：滚轮要累计 44px 才切，触屏是 48px 滑动或 1.2 倍屏高；屏内仍是普通滚动，`Esc` 不翻屏。URL hash 与屏号一一对应，可以直接分享某一屏。
- 页头「动效」关闭后，雪、墨雾与过场一起停用，翻屏改为瞬时切换。系统关闭动画时默认播放静缓过卷；点一次「✳ 动效」即切换到完整版（粒子全量、完整宣纸卷动），再点关闭，第三次回到跟随系统；刷新后保持。
- 首屏雪霰与湖面墨雾是 WebGL2 增强：系统开启「减少动态效果」时改为静缓渲染（仍可见）；浏览器不支持 WebGL2、或开启省流量模式时才不加载，页面自动回落到静态背景与 2D 雪，功能与内容不受影响。
- Supabase 免费项目连续 7 天没有请求会被暂停，恢复要在控制台点一下；仓库自带 `.github/workflows/keepalive.yml`，每两天 ping 一次，也可手动触发。GitHub 定时任务在仓库 60 天无提交后会停用，收到邮件时重新启用。
- `public/config.json` 留空时，线上展示 16 位只读示例，登记按钮隐藏；填错 URL / key 会进入错误态并给出「重试」，不会白屏。
- 形象照以 data URL 存在数据库里，单张上限约 300KB 字符（客户端会先压到 900px WebP）；列表只取 id 判断谁有照片，卡面按可见性懒加载，详情与影集共用同一份按 id 缓存；不会一次下载全部照片。
- 特效在 DOM 就绪后即启动，不等待 `load`：即使图片、字体仍在传输，首屏也不会长时间空着。
- GitHub Pages 在中国大陆的访问速度不稳定（实测冷启动可能只有几十 KB/s）。若主要面向国内访客，建议把 `dist/` 同步到国内静态托管（OSS/COS + CDN）或自建服务器，仓库与自动部署流程可保持不变。
