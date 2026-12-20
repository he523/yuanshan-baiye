# 远山 · 燕云十六声百业站 — 工作笔记

## 需求
- 以「远山」百业为主题做新网站，参考 http://jianqiyingfengxue.top/hub#montage（仅参考，交互不好）。
- 最新网页技术、性能与交互体验优先。
- 背景音乐自选合适曲目。
- 图片目录 C:\Users\VOS_User\Documents\yuanshan_P（仅 2 张）；缺图可自行找相关图片。

## 已收集素材
- 用户图：e0b18a92e1f52d972dfdc19fa412fbc0.jpg（横 2275x1280，双人像）、e536842672e4868bd34050cc1fd02498.jpg（竖 1280x2275，雪中持刀背影）。
- 官方 Steam 截图：_raw/shot-01..09.jpg（1920x1080），头图 header.jpg。
  - 06 月下浮山（适合 hero 背景）、08 雾湖对望（极佳）、03 云海山寺、01 城墙落日、09 雨夜对决、07 兽战、02 金身 boss、05 青山、04 人像特写。

## 游戏资料（已核实）
- 百业=公会/社团；有等级、繁荣度、社众；社主/副社主/管理。
- 百业战：50v50，33 分钟（含 5 分钟准备），每周二/四/六 20:00-22:00，百业 3 级+繁荣度达标；运回敌方「发财树」直接胜，否则按运送距离、人墙突破/剩余血量判定。
- 战中专设：指挥官（人墙部署）、诡圣（陷阱）、产业司（陷阱生产）、陷阱小队（布陷阱）。
- 周常：驻地停留20分钟、止戈10次、消耗200心力、货运3阶段、短陌钱2000、同游闲趣10次；多人联机探索60分钟、双人动作20次、百业侠境1次；集体一决高下2次、破军杀将2次；每日派对30分钟。
- 新赛季繁荣度→「发财树」养成，参与活动得生长值。
- 百业三类玩法：金戈帮/长乐坊/天涯阁（战斗/生活/探索向）。

## 技术方案（拟定）
- Vite 7 + TypeScript（原生 DOM，无框架），CSS 现代特性：scroll-driven animations、@property、:has、color-mix、clip-path、容器查询；View Transitions、Web Audio、IntersectionObserver 降级。
- 字体子集化（思源宋体/霞鹜文楷）保证首屏性能。
- 图片转为 WebP + 响应式 srcset，关键图 preload。

## 2026-12-20 改版：ak.hypergryph.com 式固定 6 屏 deck
- 参考 https://ak.hypergryph.com/#index 的首页信息组织：全屏 overflow:hidden + 6 屏纵向切换（#index 首页 / #intel 情报·百业志 / #roster 同袍录 / #world 山门·山不过来 / #media 影集 / #more 入山），顶栏 6 项导航（EN 大字 + 中文小字）+ 听风/动效开关，右侧计数轨（0N // 06 LABEL），底部巨型 ghost 词。
- 视觉：暗底 #05080b + 青色 #2bb8e8 强调，Oswald（英文大写）+ Noto Serif SC（中文大标）+ 等宽小标签；素材沿用 public/media/ 下燕云十六声占位图，用户后续替换。
- 源码：src/modules/deck.ts（滚轮/触摸/键盘/锚点切屏 + hash 同步）、accordion.ts（#more 手风琴）、credits.ts（素材与致谢 dialog）、reveal.ts（revealScope 按屏触发）、header.ts（仅菜单/hero ready/glow）、fx/index.ts（setScreen 按屏启停雪 3D 与湖雾）；样式 src/styles/{base,chrome,hero,intel,roster,world,media,more,light,motion}.css，index.css 为导入表；members.css/fx.css/fonts.css 沿用。
- 字体：scripts/build-fonts.py 增加 Oswald 500/600/700，改 index.html 文案后需重跑。
- 测试脚本：_qa/ak/v2-shot.mjs（6 屏截图）、_qa/ak/v2-interact.mjs、_qa/ak/v2-final.cjs（交互终验）、_qa/ak/v2-fails.cjs（网络/报错巡检）、_qa/ak/v2-swipe-fx.mjs（移动滑动与动效）。

## 2026-12-20 首页人像：液化玻璃卡片
- 结构：`.hero__glass > .hero__glass-bob > .hero__glass-card > (.hero__glass-bezel + .hero__glass-shot + .hero__glass-melt)`。
- **三层各管一种 transform**，不能合并：外层淡入 + 位移、bob 层只写 `translate`/`rotate`、card 层只写 `perspective + rotateY + scale`。合并会让浮动动画覆盖 3D 倾斜。
- 数值全部走变量：`--glass-r` 圆角、`--glass-bev` 边框厚、`--glass-tilt: 10deg`、`--glass-zoom: .8`、`--glass-bob` 浮动幅度。
- 边缘「液化」结论：**不要用 feDisplacementMap 做环形边** —— `mask` 在 `filter` 之后生效，位移出的波纹会被 mask 削回笔直环线，等于白算（实测 2px / 12px 环均无可见位移）。改用 `conic-gradient` 环带 + `mask-composite: exclude` 模拟折射侧壁，5px 左右最像玻璃。
- `<=900px` 直接隐藏卡片：该断点背景已经用同一张竖图，再来一张压在标题后只会糊字。
- 与全站动效开关一致：`prefers-reduced-motion` 停 bob/sheen，`html[data-fx='on']` 可显式覆盖。
## 2026-12-20 转场重复失效的根因
- 症状：动效关闭 / 系统 reduce 时，第一次切页有淡入淡出，之后每次都是硬切。
- 根因：`.tx__panel` 的「关闭动效」规则是 `animation: … !important`（transition.css:509、:523），而 `restart()` 里写的是不带 flag 的内联 `animation: none` —— 内联声明没有 important 就输给带 important 的样式表规则，等于没清，动画一直停在上一次的 `forwards` 末帧（opacity 0），于是第二次起壳子根本不可见。
- 修法：`restart()` 先对 `getAnimations()` 逐个 `cancel()`（直接丢弃 CSS 动画，下一帧按样式表重建），再把内联清理改成 `style.setProperty('animation','none','important')` → `void offsetWidth` → `removeProperty`。
- 探针教训：`deck.goTo()` 对「点当前页」是 no-op，用连点同一页去测重复转场会得到假阴性（动画对象都不变、startTime 不更新）。测重复必须换页。
## 2026-12-20 整体配色转暖
- 令牌层（`src/styles/base.css`）：底色由冷黑 `#05080b` 改为暖黑 `#14100b`，三级舞台 `--bg-2: #1c1610` / `--bg-3: #251d15` / `--panel: #1b130c`；强调色由青 `#2bb8e8` 改为老铜 `--cyan: #c4915d`，亮端 `--cyan-2: #f6d6a8`（烛火），深端 `--cyan-deep: #8a5c31`；正文 `--white: #f6efe2`（宣纸白）。
- 变量名沿用 `--cyan*` 没有重命名：全站 200+ 处引用，改名收益低、风险高；已在该变量块上方加注释说明「名字是历史包袱，色相已是暖铜」。
- 墨/纸体系同步转暖：`--ink-950..600` 由冷灰改为 `#0a0806 → #383026` 的暖褐阶；`--mist` `#c9c3b6`、`--cinnabar` `#a64433`、`--gold` `#cfae7c`、`--jade` `#9aa683`。
- 硬编码字面量做了一次映射迁移（`rgba(5,8,11,·)`→`rgba(20,16,11,·)`、`rgba(43,184,232,·)`→`rgba(192,138,88,·)` 等），冷色（b > r+6）用 HSL 规则再统一拉到暖区间：绿色系压到 `h≈92°` 保持「在线」语义，其余压到 `h≈26–40°`，饱和度按亮度分档限幅，避免荧光感。
- 照片统一加暖调分级：大背景板 `sepia(0.5) saturate(×1.22)`（`hero.css:19`、`intel.css:20`、`roster.css:23`、`world.css:18`），内容图 `sepia(0.46–0.6) saturate(×1.1)`（`media.css`/`more.css`/`gallery.css`/`craft.css`/`join.css`/`members.css`/`paper.css`）。用 canvas 采样验证：`#media` 首图平均色由 `(46,78,108)`（冷蓝）变为 `(81,80,69)`（暖褐）。
- `index.html` 的 `theme-color` 同步改 `#14100b`。
- 校验：1440/1280/390 三档逐页截图过一遍（index/intel/roster/world/media/more + 登记弹窗 + 转场遮罩），文字对比度与版式未受影响。

## 2026-12-20 背景音乐与转场节奏
- 曲目元信息改为《不管正反派吃个年夜饭先》— 小鷹（`src/modules/audio.ts` 顶部 `TRACK`），提示条 / aria-label / MediaSession 全部读它。
- 默认自动播放：进站即 `play()`；被浏览器拦下（`NotAllowedError`）就**静音起步**并把音量留给第一次交互——任意 pointerdown / keydown / touchend 解除静音并 2.4s 淡入到 0.42，所以「首屏静音 → 一碰就响」，不会因为拦截而空转。
- 记忆改为三态：`localStorage.ys-sound` 只有用户主动关过才写 `off`；默认（无记录）视为开。之前是「只有记录 on 才响」。
- 音频地址可运行时覆盖：`public/config.json` 的 `bgm` 字段留空则播 `media/bgm.mp3`，填完整 URL 可指向任意托管音频，改地址不用重新构建。
- 换歌脚本：`npm run bgm -- "_raw/music/xxx.mp3"`（`scripts/set-bgm.mjs`）→ ffmpeg 转 44.1kHz / 立体声 / 128kbps / 响度 -16 LUFS，输出 `public/media/bgm.mp3`。
- 转场整体放慢到 1.5 倍：`src/modules/transition.ts` 的 `C=300→450`、`D=160→240`、`R=400→600`、`LAG=20→30`；`src/styles/transition.css` 里 40 处毫秒值（含 `--tx-c/d/r` 令牌与全部 keyframes）统一 ×1.5；`src/modules/deck.ts` 的翻页锁 `950→1425ms`（静默模式仍是 480）。
- 实测（CDP，emulate `prefers-reduced-motion: no-preference`）：`is-txing` 存活 1350ms（原 900ms），连续四次切换与回访同一页均正常；`--tx-c/d/r` 读到 `450ms / 240ms / 600ms`。静默模式总时长仍约 460ms。

## 2026-12-20 背景音乐换源 · 入册校验高亮修正

### 背景音乐真的换了
- 曲目《不管正派反派，吃个年夜饭先！！》/ 小鷹（网易云 song id 2669575695）。取 B 站官方 mv（BV187UGBgESG）的音轨 30280（AAC 200kbps，时长 1:52.04），落地 `_raw/music/xiaoying.m4a`（该目录被 .gitignore 忽略）。
- 转码走项目自己的管线：`npm run bgm -- _raw/music/xiaoying.m4a` → `public/media/bgm.mp3`（1.71 MB / 44.1kHz / 立体声 / 128kbps / loudnorm -16 LUFS / 去掉元数据）。
- 机器上的坑：WinGet 的 `...\WinGet\Links\ffmpeg.exe` 符号链接失效（cmd 报 "The system cannot execute the specified program"），要用包内真实路径 `...\Gyan.FFmpeg_Microsoft.Winget.Source_8wekyb3d8bbwe\ffmpeg-9.1-full_build\bin\ffmpeg.exe`，或把它加到 PATH 前面。
- 下载工具：`python -m pip install --user yt-dlp`（本机原来没有 yt-dlp / youtube-dl）。
- 验证（CDP）：浏览器只请求 `bgm.mp3` 1751 KB（旧文件 4.42 MB，一眼能分辨）；`navigator.mediaSession.playbackState === "playing"`；菜单按钮文案 "息声"（表示正在响）。

### 入册表单：红标总落在"角色名"上
- 症状：点"写入名册"后，无论哪一栏不合格，"角色名"都会报红。
- 根因：`src/modules/roster.ts` 里 `setFormError(problem, nameInput)` —— `draftProblem()` 返回的每一句校验文案都被挂到 `nameInput` 上；而 `members.css` 只有 `[aria-invalid="true"]` 一种红态，所以看着就是角色名的错。
- 修法：
  - `src/modules/members/model.ts`：新增 `export type DraftField = "name" | "role" | "weapon" | "playstyle" | "motto" | "joined" | "portrait"` 与 `export interface DraftIssue { message: string; field: DraftField }`，`draftProblem()` 改返回 `DraftIssue | null`。
  - `src/modules/roster.ts`：加 `draftFieldEl(field)` 把 field 映射到 `nameInput / roleSelect / weaponInput / mottoInput / joinedInput / picksEl(.picks) / uploadEl(.upload)`；`setFormError(message, field?)` 现在也接受容器，并自动聚焦它内部第一个可聚焦控件；`form` 上挂 `input` / `change` 委托 `clearErrorOnEdit`，一动手就撤掉红字。
  - `src/styles/members.css`：补 `.picks[aria-invalid="true"] .pick span` 与 `.upload[aria-invalid="true"] .upload__preview` 的红边。
- 验证（CDP，无头 Chrome + 5177）：
  - 只缺"常玩的玩法"时 → `bad=["div.picks"]`，`input[name=name]` 下边线仍是纸色 `rgba(30,27,22,0.24)`，提示"至少选一项常玩。"。
  - 点一个玩法 → 提示与红边同时消失（`bad=[]`）。
  - 清空角色名再提交 → 这时才 `bad=["input[name=name]"]`，边线变朱砂 `rgb(166,68,51)`。

## 2026-12-20 全站体检：性能与冗余清理

- 报告：`docs/AUDIT.md`（问题清单按严重度排序 + 清理清单 + 前后对比）。
- P0-1 首屏白下音乐：`src/modules/audio.ts:31` `preload="auto"` + `init()` 直接 `autostart()` → 每次进站先拉 1.75 MB mp3，多数浏览器还拦自动播放。改为 `preload="none"` + `navigator.getAutoplayPolicy()` 门控（`disallowed`/`allowed-muted` 只挂手势），`resume()` 补 `ensureSrc()`，否则新路径下 `play()` 会被 AbortError 静默吞掉。
- P0-2 模块全在首屏跑：`src/main.ts` 的 5 条静态 import 改延迟面板 `panels[]` + `runDeferred(id)`，挂在 `onScreenCommit`/`onScreenReveal`/引导末尾。主 chunk 54.5 KB → 23.8 KB，名册 27.4 KB 按需。
- P0-3 `loading="lazy"` 在六屏同视口下永远失效（`.screen{position:absolute;inset:0}` 全叠在视口内）：17 张图改 `data-src`/`data-srcset`，`hydrateImages()` 在该屏首次 commit 时补真属性并移除 `loading`；HTML 里的 17 个 lazy 声明一并删掉。
- P1 死代码：删 `src/modules/transit.ts`、`src/styles/{transit,craft,join,paper,records,gallery}.css`（约 1000 行，`index.css` 从未导入，类名已被新分片覆盖）、`public/media/{grain,paper}.webp`（与 `src/assets` 同 md5）、6 个无人引用的导出（`gl.clearTarget`、`image.portraitBytes`、`model.WEAPONS/ONLINE/roleOf`、`transition.TURN_MS`）、`index.html:311` 的 `band__media`。
- 结果（1440×900、全新浏览器配置冷缓存，同一套静态服务 A/B）：1451 KB / 32 请求 → 535 KB / 15 请求（−63.1% / −53%）；旧代码首访还会另拉 1751 KB 背景乐，同口径约 3.2 MB → 535 KB（−83%）。FCP 376 → 348 ms，TBT 峰值 817 → 294 ms。二次访问（字体已缓存）535 KB → 1 KB。
- 冒烟：正常 + `prefers-reduced-motion: reduce` 各跑一遍，六屏图片 100% 补载、灯箱/手风琴/页内标签正常、console 无错误；三屏截图版式未变。
- 经验：PowerShell 里通过 `Invoke-Expression` 传 here-string 给 node 会偶发被截断/静默失败，改补丁脚本要回读文件确认，别信 `-replace` 的返回值。
## 2026-12-20 背景音乐：加载即播、拦截兜底与音量面板

### 改动
- `src/modules/audio.ts` 重写为 `Playback = idle|starting|playing|muted|blocked|error` 状态机：`load` 后 280ms 试播、3.6s 兜底；先试有声，失败后 `muted=true` 再试；再失败才显示拦截提示。
- 修掉一个隐蔽冲突：原来把状态写到 `html[data-sound]`，导致 `document.querySelectorAll("[data-sound]")` 把 `<html>` 当成按钮，`syncUI()` 给根元素加 `is-on` / `aria-pressed`，`armGesture` 的 `closest("[data-sound]")` 又让任意手势都被排除。改为 `html[data-sound-state]`，选择器收紧到 `button[data-sound]`。
- 手势解锁：pointerdown/keydown/touchend 一次即开声；muted 直接取消静音，blocked/error 重新 play。cue 的「启声」和右上角按钮同一入口。
- 循环 `loop=true` + `ended` 兜底；visibilitychange 暂停/恢复保留进度；pagehide/pageshow 处理 bfcache；MediaSession metadata 用 seal 128 + og 1200×630；音量 0-100 存 `ys-volume`，开关存 `ys-sound`；`public/config.json` 的 `bgm` 仍可覆盖。
- 音量面板：hover / focus-within 展开；移动端点按钮后 `:focus-within` 保留面板，可拖 range。提示条 `.soundcue` 上移到 desktop bottom 64 / mobile 84，避开 hero 页脚。
- 去掉了播放成功的 toast（会压住页脚，且按钮文案已变「息声」）。
- 关闭淡出期间调音量不再取消暂停计时：`pauseTimer` 独立于 `fadeToken`；`applyVolume()` 在 `enabled=false` 时只记录下次播放音量，不打断 700ms 淡出。

### 验证
- `npm run build` 通过（tsc + vite）。
- Playwright（Chrome headless，`--autoplay-policy` 三组）：
  - 强制 `document-user-activation-required`：初始 `blocked` / paused / cue 可见；点击页面后 `playing` / volume 0.42。
  - 合成首次 `play()` NotAllowedError：回退 `muted` 正在播 + cue「浏览器只允许静音播放」；点 cue 后 `playing` / 0.42。
  - 允许自动播放：`playing` / 0.419；音量改 27 存 `ys-volume=27`；切 hidden 暂停、visible 恢复；刷新保留 27；关声音存 `ys-sound=off`，刷新后 `off`、不请求音频。
- 移动端 390×844：cue 不与页脚重叠；点按钮后播放并展开面板；键盘 Tab 可到 range，方向键改音量并落盘。
- 截图：`_qa/audio/layout-desktop.png`、`_qa/audio/layout-mobile.png`、`_qa/audio/mobile-tap.png`。
