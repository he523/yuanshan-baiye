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

> 背景音乐会在页面加载后尝试自动播放；若浏览器拦截，会先尝试静音起播，仍不行则在左下角提示，访客第一次点击任意位置或「启声」即可开声。右上角可随时开关与调音量。

> 调试特效：开发模式下访问 `http://127.0.0.1:5177/?fxdebug=1`，画布会保留绘制缓冲，可在控制台用 `__snow3d.stats()` / `__ink.stats()` 查看粒子数、平均亮度与帧数，也方便截图分析。生产构建不暴露这些接口。

> 同袍录默认有两种演示：本机 `localhost` 自动进入「本地演示」，密语统一为 `yuanshan`；任意地址加 `?demo=1` 也可。本仓库的 `public/config.json` 已指向远山正式 Supabase 项目，线上名册直接走官方 REST API；`localhost` 仍进入本地演示，避免测试写入云端。
>
> 如果 `https://<ref>.supabase.co/rest/v1/` 打不开，先逐字符核对 Project URL 里的 `ref` 与 anon key 的 JWT `ref` 是否一致（少一个字符就会 NXDOMAIN，这不是网络故障）。确认被网络阻断后，再按 [cloudflare/README.md](cloudflare/README.md) 部署 Worker 反代，把 `supabaseUrl` 换成 `https://api.你的域名`。

推送 `main` 分支后，`.github/workflows/deploy.yml` 会自动执行 `npm ci && npm run build` 并发布 `dist/` 到 GitHub Pages；也可以在仓库的 Actions 页手动触发。首次使用需要在 **Settings → Pages → Build and deployment → Source** 里选择 **GitHub Actions**（仓库创建时已通过 API 帮你打开）。

---

## 二、页面结构

| 卷 | 章节 | 内容 |
| --- | --- | --- |
| 序 | `#hero` | 巨型「远山」标题、月山背景、竖卷合影、四项百业数据 |
| 卷一 | `#mountgate` 山门 | 「山不过来」——百业是什么、三条约定的短句、关键数字 |
| 卷二 | `#craft` 百业志 | 三个页签：百业战（50v50、时间轴、胜负判定、四个战位）、周课（12 项可勾选清单 + 环形进度 + 本地保存）、赛季（发财树养成四阶段） |
| 间奏 | `#lake` 湖上引 | 雾湖双人对望的整幅引文，指针可搅动墨雾 |
| 卷三 | `#roster` 同袍录 | 云端同袍名册：成员自己登记、改页、除名，竖排名册按玩法筛选，点开看造诣、武学流派、签名与形象照 |
| 卷四 | `#records` 战功簿 | 四项总览数字 + 四条战报 |
| 卷五 | `#gallery` 山中有影 | 10 张瀑布流影集，点击进入原生 `dialog` 灯箱（键盘 ← → / Esc） |
| 卷六 | `#join` 山门常开 | 入山三步、集结时刻表、四条群规、复制百业名 |
| 尾声 | `.closing` | 双人像大图与「风雪同途，山门常开」 |

---

## 三、技术要点

- **Vite 8 + TypeScript 5.9，无运行时框架**：核心交互由约 22KB 的原生 TS 模块完成，特效再按需加载独立 chunk，没有 React/Vue 运行时开销。
- **现代 CSS**：CSS 变量与 `@property`、`color-mix()`、`clamp()`、`grid`/`subgrid` 思路、`clip-path`、容器查询、`scroll-behavior`、`writing-mode` 竖排、`text-wrap: pretty`。
- **字体自托管 + 服务端子集**：Noto Serif SC 只打包页面真正用到的汉字，按 unicode-range 切成 5 个 woff2（合计约 250KB），浏览器只下载命中的分片；Cormorant Garamond 提供拉丁数字与斜体。全部本地加载，不请求 Google Fonts。
- **图片自适应**：`<picture>` + `srcset`/`sizes`，移动端加载竖构图与更小尺寸；WebP 输出，整站图片约 2.5MB（音乐另计约 4.3MB）。
- **滚动编排**：IntersectionObserver 驱动 `data-reveal` 入场与章节指数；标题按字拆分入场；`requestAnimationFrame` 做轻量视差。
- **滚轮过卷（宣纸过场）**：站是长文档而不是整屏分页，章节内部保持自由滚动，只在章节边界接管。当下一节距视口顶不足 0.26 屏、且滚轮继续向下累计 44px 时，一张带铜轴的宣纸从下方卷起，30% 处完全遮住视口，同时用 `requestAnimationFrame` 把页面平移到下一节；68% 后纸张揭起，露出已经就位的新章。纸面印有目标章的序号、章名、短句、英文与朱砂印章，背后是一枚巨大的描边「鬼字」，让换页本身成为一次翻卷。滚轮只向前翻，避免整章跳过上一章尾部；导航点击则可双向过场。动效开关关闭时不接管滚轮；系统「减少动态效果」时改为 0.76 秒的淡入淡出，保留仪式感而不做长距离位移。
- **WebGL2 双特效（零依赖）**：
  - 首屏「雪霰」：16000 个 GPU 点精灵，顶点着色器内完成下落、横向摆动与景深呼吸；指针形成局部风场，滚动带来视差；DPR 上限 1.75、离开视口即暂停；系统开启「减少动态效果」时自动进入静缓模式（粒子约七成、下落与闪烁减半），仍然看得见雪意。
  - 湖上引「墨雾」：Stable Fluids 求解器（128² 速度场、512² 染料场、18 次 Jacobi 压力迭代），叠加双涡旋流场、全局缓漂与 fbm 域扭曲，让墨色边缘自然破碎；指针划过会搅出涡流，点击则荡开一团墨。懒加载（临近视口才初始化）、离屏暂停。
  - 两处特效共享 `src/modules/fx/gl.ts` 的极简 WebGL 工具层，动态 import 独立 chunk；无 WebGL2 时自动移除画布，回落到静态图与 2D 雪。
- **云端同袍录（Supabase，无自建后端）**：静态页直接用 `fetch` 调 PostgREST 与三个 `security definer` RPC。表只开放 `select` 且公开列不含密语哈希；登记 / 改页 / 除名分别校验字段、本人密语（bcrypt，错误时 `pg_sleep(0.4)`）与辞行句。形象照在浏览器压成 900px WebP data URL（单张≤300KB）再入库；列表不取照片，打开详情才按需拉取。没有配置时自动回落「本地演示 / 只读示例」，不会白屏或报错。
- **动效开关**：页头「✳ 动效」与移动端菜单「动效 · 粒子与湖雾」在「跟随系统 → 开启 → 关闭」之间循环，状态写入 `localStorage` 的 `ys-fx`。默认「自动」跟随系统：系统开启「减少动态效果」时进入静缓；开启则按完整强度运行（粒子全量、湖雾常速、完整宣纸过卷），关闭后隐藏并暂停渲染循环。因此系统关闭动画时页面不会整片丢失效果，访客点一次即可切到完整版，选择会记住。
- **性能取舍**：纸纹颗粒层改为静态 `fixed` 图层并 `contain: strict`；过卷层 `contain: layout paint` 且仅在播放时可见；特效画布限制 DPR 并随视口暂停，`saveData`/2G 网络直接跳过；背景音乐 `preload="none"`，页面 `load` 后（最多等 3.6s 兜底）才发起请求（320kbps，约 4.3MB）；浏览器允许则自动播放，否则先尝试静音起播，仍被拦截则提示，首次交互开声。
- **可访问性**：跳至主内容链接、`aria-expanded`/`aria-selected`、灯箱焦点回归、`prefers-reduced-motion` 下默认减弱并转为静缓特效（也可显式开启完整动效或一键关闭）、正文对比度按宣纸底校准。

![宣纸过卷：章节边界处，纸面遮住视口，印着目标章的序号、章名、短句与朱砂印章](docs/turn.jpg)

构建体积（未压缩）：CSS ≈ 82KB，主 JS ≈ 48.5KB（含云端名册数据层），特效 chunk ≈ 19.5KB（动态加载），字体 ≈ 305KB，图片按需加载。

---

## 四、目录

```
yuanshan_web/
├─ index.html                # 全部内容与语义结构
├─ src/
│  ├─ main.ts                # 入口：装配各交互模块
│  ├─ modules/               # audio / snow / reveal / header / tabs / weekly / roster / gallery / transit / toast / util
│  │  ├─ fx/                 # WebGL2：gl 工具层、snow3d 雪霰、ink 墨雾、懒加载入口
│  │  └─ members/            # 云端名册：model 字段规则、store 三态、image 客户端压缩
│  ├─ styles/                # base, chrome, hero, paper, craft, roster, records, gallery, join, fx, motion, transit, fonts
│  └─ assets/                # 字体子集、纸纹、颗粒
├─ public/
│  ├─ media/                 # 所有图片、印章、favicon、og.jpg、bgm.mp3
│  └─ config.json            # Supabase URL 与 anon key（留空=只读示例）
├─ supabase/schema.sql       # 表、RLS、三个 RPC、字段校验
├─ cloudflare/               # Supabase 反代：worker.js、wrangler.toml、接入说明
├─ docs/DATABASE.md          # 十分钟接通云端名册
├─ scripts/
│  ├─ build-images.py        # 由 _raw 原图生成多尺寸 WebP、印章、OG 图
│  ├─ build-fonts.py         # 扫描页面文字，向 Google Fonts 请求子集并生成本地 fonts.css
│  ├─ deploy-worker.mjs      # 上传并绑定 Cloudflare Worker 的 api.<域名>
│  └─ keepalive.mjs          # 定时 ping Supabase，避免免费项目闲置暂停
├─ .github/workflows/        # deploy.yml 发布 Pages；keepalive.yml 保活
├─ _raw/                     # 原始素材（截图、音乐、用户图），不参与构建
├─ _qa/                      # 验收截图与脚本，不参与构建
└─ NOTES.md                  # 调研笔记（百业玩法、参考站结构）
```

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

字段包括角色名、职位（社主 / 副社主 / 执事 / 社众）、武学流派（十二流派）、武学与探索造诣、常玩标签、常在线、入伙年月、江湖签名、形象照；本人密语为 6–32 位，入库只存 bcrypt。改页与除名都要验密语，除名还必须逐字输入「江湖路远，有缘再见」。

没有配置云端时：`localhost` 或 `?demo=1` 是本地演示（16 位示例、密语 `yuanshan`）；其他地址展示只读示例。清除本地演示数据：开发者工具里删除 `localStorage["ys-roster-v1"]`，刷新即恢复。

### 2. 战功与数字

- `#records` 的 `.tally` 四项数字（`data-count` 控制滚动计数）；
- `.ledger__item` 四条战报；
- `#hero` 底部四项 meta；
- `#mountgate` 的 facts。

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

默认曲目在 `public/media/bgm.mp3`。页面加载后会自动尝试播放；若浏览器拦截，会先尝试静音起播，仍不行则在左下角提示，访客第一次点击任意位置或「启声」即可开声。右上角「听风 / 息声」可随时开关，悬停或键盘聚焦可调音量；开关与音量存在 localStorage。

换曲时替换 `public/media/bgm.mp3`（直接放源文件即可；若需压缩，建议 44.1kHz / 192–320kbps MP3），或在 `public/config.json` 的 `bgm` 填一个完整 URL。同步更新 `src/modules/audio.ts` 顶部的 `TRACK` 与页脚署名。

当前曲目：**《不管正派反派，吃个年夜饭先！！》— 小鷹**。

### 5. 文案

除同袍录来自 Supabase 外，全站文案都在 `index.html`。群规、入山步骤、集结时刻表均为示意，请按实际群情替换。

### 6. 字体

改动中文文案后，建议重新生成字体子集，否则新字会回退到系统字体：

```bash
python scripts/build-fonts.py
npm run build
```

脚本会扫描 `index.html`、`src/**/*.ts`、`src/**/*.css` 里的全部字符，只保留 CJK 区段，再向 Google Fonts 逐块请求 woff2。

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
- 过卷只在章节边界触发：章节内部仍是普通滚动，向上滚轮也不会翻页（避免直接跳过上一章尾部）；点击导航可以双向过场。触屏设备没有滚轮，因此只保留导航点击时的过场。
- 页头「动效」关闭后，滚轮过卷与雪、墨雾一起停用，恢复原生滚动。系统关闭动画时默认播放静缓过卷；点一次「✳ 动效」即切换到完整版（粒子全量、完整宣纸卷动），再点关闭，第三次回到跟随系统；刷新后保持。
- 首屏雪霰与湖面墨雾是 WebGL2 增强：系统开启「减少动态效果」时改为静缓渲染（仍可见）；浏览器不支持 WebGL2、或开启省流量模式时才不加载，页面自动回落到静态背景与 2D 雪，功能与内容不受影响。
- Supabase 免费项目连续 7 天没有请求会被暂停，恢复要在控制台点一下；仓库自带 `.github/workflows/keepalive.yml`，每两天 ping 一次，也可手动触发。GitHub 定时任务在仓库 60 天无提交后会停用，收到邮件时重新启用。
- `public/config.json` 留空时，线上展示 16 位只读示例，登记按钮隐藏；填错 URL / key 会进入错误态并给出「重试」，不会白屏。
- 形象照以 data URL 存在数据库里，单张上限约 300KB 字符（客户端会先压到 900px WebP）；打开详情才拉取，列表不会一次下载全部照片。
- 特效在 DOM 就绪后即启动，不等待 `load`：即使图片、字体仍在传输，首屏也不会长时间空着。
- GitHub Pages 在中国大陆的访问速度不稳定（实测冷启动可能只有几十 KB/s）。若主要面向国内访客，建议把 `dist/` 同步到国内静态托管（OSS/COS + CDN）或自建服务器，仓库与自动部署流程可保持不变。
