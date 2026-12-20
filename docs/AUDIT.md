# 站点体检报告 · 远山（yuanshan_web）

日期：2026-12-20 ｜ 范围：`src/`、`index.html`、`public/`、`scripts/`、构建产物
结论：无阻断级缺陷；修掉 3 个「白下流量/白做运算」的性能问题、4 类冗余代码。首访 1451 KB / 32 请求 → 535 KB / 15 请求（−63.1%）；旧代码首访还会另拉 1.75 MB 背景乐（合计约 3.2 MB → 535 KB，−83.3%）。
说明：本项目是纯前端静态站（Vite 8 + TS 5.9，无运行时依赖），单页六屏共用同一视口，由 JS 驱动切屏，因此「性能」问题多与「六屏同屏」这一架构前提有关。

---

## 一、项目结构与模块职责

入口链路：`index.html`（单文件六屏 + 预加载声明）→ `src/main.ts`（引导、主题/音效开关、延迟面板调度）→ `src/modules/*`。

| 层 | 文件 | 职责 |
| --- | --- | --- |
| 切屏 | `src/modules/deck.ts` | 转场调度器：滚轮/键盘/触摸/导航点击/哈希 六路输入，节流与方向判定，回调 onChange / onTurnStart / onReveal |
| 切屏 | `src/modules/transition.ts` | 每页一套转场编排（幕布、山脊、刀痕、印章、编号），时长常量 C=300 D=160 R=400 |
| 表现 | `src/modules/reveal.ts` | 标题拆字与逐字入场（`data-split`） |
| 表现 | `src/modules/header.ts` | 导航高亮、阅读进度、滚动收缩 |
| 表现 | `src/modules/snow.ts`、`src/modules/fx/*` | 雪粒子（2D canvas）与 WebGL 光效、墨晕、特效偏好（`fx/pref.ts` 持久化 `ys-fx`） |
| 内容 | `src/modules/roster.ts` + `src/modules/members/{model,store,image}.ts` | 名册增删改查；store 三态 cloud / demo / unconfigured，Supabase REST 或 localStorage demo |
| 内容 | `src/modules/weekly.ts`、`tabs.ts`、`accordion.ts`、`gallery.ts`、`credits.ts` | 周课表、页内标签、问答手风琴、灯箱、页脚致谢 |
| 基础 | `src/modules/util.ts`、`toast.ts`、`audio.ts` | DOM 小工具、提示条、背景音乐与 MediaSession |
| 样式 | `src/styles/index.css` + 13 个分片 | 令牌、版式、六屏各自样式、转场、动效降级、主题 |
| 资源 | `public/media/*`、`public/config.json`、`public/supabase/schema.sql` | 图片、站点配置（bgm 地址、Supabase 凭据）、数据库脚本 |
| 脚本 | `scripts/build-fonts.py`、`scripts/…bgm…` | 字体子集化、音频入库 |

逻辑一致性要点（已核对，无异常）：主题与音效偏好都落 `localStorage` 并在 `<head>` 内联脚本里先应用，避免闪烁；`data-fx` 与 `prefers-reduced-motion` 的优先级为「显式设置 > 系统偏好」；转场与降级路径共用同一套 `onScreenCommit/onScreenReveal` 回调。

---

## 二、问题清单（按严重度排序）

### P0 · 严重（影响所有访客的首屏开销，已修复）

**1. 首屏无条件下载 1.79 MB 背景音乐**
- 位置：`src/modules/audio.ts:31`（`this.el.preload = "auto"`）、`src/modules/audio.ts:60`（`init()` 末尾直接 `autostart()`）。
- 原因：模块一加载就 `new Audio()` 并把 `preload` 设为 `auto`，浏览器立即拉完整 1.75 MB mp3；而多数浏览器的自动播放策略会直接拦截 `play()`，也就是说这 1.75 MB 大多数情况下白下。
- 修复：`preload = "none"`；`init()` 改为先读 `navigator.getAutoplayPolicy("mediaelement")` —— `disallowed`/`allowed-muted` 只挂手势监听（`armGesture()`），`allowed` 才自动播放，`unknown` 时延后 900 ms 再试；`resume()` 开头补 `await this.ensureSrc()`，否则新路径下从未取过 src，手势后 `play()` 会被 AbortError 静默吞掉。
- 效果：音频传输 1752 KB → 0.3 KB（仅元数据），点「听风」后按需流式加载。

**2. 全部页面模块在首屏同步执行**
- 位置：`src/main.ts` 原顶部 5 条 `import` + 5 行 `initXxx()` 调用（roster 27 KB、gallery、weekly、tabs、accordion 全在首屏）。
- 原因：单页架构下所有屏都在同一文档里，按「页面」写初始化却全部在首屏跑，其中名册要建 DOM、绑定表单、发 Supabase 请求，是首屏长任务的主要来源。
- 修复：`src/main.ts` 引入延迟面板表 `panels: DeferredPanel[]`（selector + `() => import()` + done 标记），`runDeferred(id)` 在 `onScreenCommit` / `onScreenReveal` / 引导末尾三处触发：切到哪屏只加载那屏的模块，加载失败自动复位 `done` 下次重试。
- 效果：主 chunk 54.5 KB → 23.8 KB（−57%），名册 27.4 KB 改为进入名册时加载；TBT 峰值 817 ms → 294 ms。

**3. `loading="lazy"` 在六屏同视口下永久失效**
- 位置：`index.html` 17 处 `<img loading="lazy">`；根因是 `src/styles/deck.css` 里 `.screen { position: absolute; inset: 0 }` 六屏叠放。
- 原因：浏览器判定「是否接近视口」看的是几何位置，六屏全叠在视口内，于是 12 张本不该首屏出现的图（影集 9 张缩略图、湖面、雨夜、双人）全在首屏下载，占 919 KB。
- 修复：首屏之外的 17 张图改为 `data-src` / `data-srcset`，`hydrateImages()` 在该屏首次 commit 时写入真实属性并移除 `loading`；同时把 HTML 里已失效的 17 个 `loading="lazy"` 声明删掉，避免误导后人。
- 效果：首屏图片请求 15 张 / 919 KB → 1 张 / 116 KB；进入影集仍 10/10 完整显示。

### P1 · 中等（冗余与死代码，已修复）

**4. 一整套无引用的死模块与死样式**
- `src/modules/transit.ts`（210 行切页器）无人 import；`src/styles/{transit,craft,join,paper,records,gallery}.css` 六份共约 1000 行，`index.css` 从未导入，类名已被新分片覆盖（逐条比对：`.clock`/`.growth` 在 `intel.css`，`.light__*` 在 `light.css`，`.pact` 在 `world.css`，`.rules/.steps/.timetable` 在 `more.css`）。
- 原因：多轮改版后旧文件留在树里，构建不报错、体积不增加，但误导阅读、拖慢 grep 与新人上手。
- 修复：全部删除（删除前逐个 grep 确认 0 引用）。

**5. 六个无人使用的导出**
- `src/modules/fx/gl.ts:130 clearTarget`、`src/modules/members/image.ts:48 portraitBytes`、`src/modules/members/model.ts:7 WEAPONS`、`:9 ONLINE`、`:79 roleOf`、`src/modules/transition.ts:249 TURN_MS`。
- 原因：重构后调用点消失，导出未清理（`WEAPONS`/`ONLINE` 的选项已写死在 `index.html` 的 `select` 里）。
- 修复：删除；`tsc --noEmit` 通过。

**6. HTML 遗留无样式类名**
- `index.html:311` `class="world__media band__media"` 中的 `band__media` 只在已删的 `craft.css` 里有定义。
- 修复：删掉该类名。

**7. 部署目录里的重复位图**
- `public/media/grain.webp`、`public/media/paper.webp` 与 `src/assets/` 同名文件 md5 完全一致；CSS 只引用后者（`base.css:145`、`members.css:74/131`），前者纯占仓库与 Pages 体积。
- 修复：删除两份 public 副本。

### P2 · 轻微（记录，未改动）

**8. 首屏仍需 5 个中文字体子集（271 KB）** — `src/styles/fonts.css` 的 `unicode-range` 覆盖首屏全部汉字，属设计取舍；若要更省，可只 preload 01/02 子集，其余按需。
**9. 控制台打印 demo 口令** — `src/modules/members/store.ts:200 DEMO_CODE = "yuanshan"`，`src/modules/credits.ts` 会把它打进 console。建议只在 `status === "demo"` 时打印。
**10. 两套切屏节流语义重叠** — `src/modules/deck.ts` 同时存在 `lockedUntil` 时间窗与 `turn.busy()` 状态判断，当前无 bug，但一处改另一处容易忘。
**11. 名册空态** — 云端未录入时显示「0 人 · 云端同步」+ `renderEmpty()` 空态卡（`src/modules/roster.ts:215`），行为正确，属数据问题而非代码缺陷。

---

## 三、已清理代码

| 类型 | 文件 | 规模 |
| --- | --- | --- |
| 死模块 | `src/modules/transit.ts` | 210 行 |
| 死样式 | `src/styles/transit.css`、`craft.css`、`join.css`、`paper.css`、`records.css`、`gallery.css` | 约 1000 行 |
| 重复资源 | `public/media/grain.webp`、`public/media/paper.webp` | 40 KB |
| 死导出 | `clearTarget`、`portraitBytes`、`WEAPONS`、`ONLINE`、`roleOf`、`TURN_MS` | 6 处 |
| 死标记 | `index.html` 的 `band__media`、17 个失效 `loading="lazy"` | 18 处 |

---

## 四、性能对比（1440×900，冷缓存，Chrome headless，同机同条件各 3 次取区间）

| 指标 | 优化前 | 优化后 | 变化 |
| --- | --- | --- | --- |
| 首屏传输（同口径、不含音频） | 1451 KB | 535 KB | **−63.1%** |
| 首屏传输（旧代码会拉起 1.75 MB 背景乐） | ≈3.2 MB | 535 KB | **−83.3%** |
| 首屏请求数 | 32 | 15 | −53% |
| FCP | 400–544 ms | 340–392 ms | −12%~−25% |
| LCP | 544 ms | 392 ms | −28% |
| DOMContentLoaded | 365–476 ms | 263–349 ms | 约 −25% |
| TBT（总阻塞时间） | 170–817 ms | 125–294 ms | 峰值 −64% |
| 首屏 JS（主 chunk） | 54.5 KB | 23.8 KB | −57% |
| 首屏图片 | 15 张 / 919 KB | 1 张 / 116 KB | −87% |
| 首屏音频 | 1752 KB | 0.3 KB | −99.98% |
| 进入名册额外加载 | 0（已在首屏） | 27.4 KB（按需） | 首屏更快，名册仍即时 |

构建：`tsc --noEmit` 0 error，`npm run build` 237–309 ms，产物 `index.js 23.8 KB + fx 19.1 KB + 五个按需 chunk`。

---

## 五、验证方式

1. 静态：`npx tsc --noEmit`；死代码扫描脚本（导出符号全仓引用计数）→ 6 处命中，逐一人工确认。
2. 运行时：CDP 采集 navigation / paint / LCP / longtask / 资源明细，优化前后同条件各测 3 次。
3. 功能冒烟（正常模式 + `prefers-reduced-motion: reduce` 各跑一遍）：逐屏 `location.hash` 切换后校验图片载入率、名册、灯箱开合与翻页、手风琴、页内标签，全程 console 无错误。
4. 视觉：首页、影集、更多三屏截图比对，版式与优化前一致。