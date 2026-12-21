# 同袍录 · 云端名册（Supabase）

同袍录现在是一个真正的多人名册：同袍在自己手机或电脑上登记、改页、除名，数据存在 Supabase 的 Postgres 里，不再只躺在某台设备的 localStorage。整站仍是纯静态页（GitHub Pages），不需要自己养服务器。

- 免费额度：500MB 数据库、5GB 出站流量、5 万月活；名册 200 人上限是本项目自己加的，远远用不完。
- 写入不走公开表权限，只经过三个 `security definer` 函数；本人密语用 bcrypt 哈希保存，前端永远读不到。
- 前端只带 `anon public` key。这个 key 本来就是公开的，真正拦住越权的是 RLS 与函数权限；**不要把 `service_role` key 写进前端**。

---

## 一、现在的默认状态

| 场景 | 行为 |
| --- | --- |
| 没填 `public/config.json`（线上） | 展示 16 位只读示例，提示「云端名册还没接通」；不能登记 |
| 本机 `localhost` / `127.0.0.1` | 自动进入本地演示，数据存 localStorage，密语统一为 `yuanshan` |
| 任意地址加 `?demo=1` | 强制本地演示，方便在手机上试交互 |
| 填好 URL + anon key | 进入云端模式：真实数据、可增删改查 |

接通过后，示例名册会消失，显示真实的云端名册（一开始是空的）。第一位「社主」请自己登记。

---

## 二、十分钟接通

### 1. 建一个 Supabase 项目

1. 打开 <https://supabase.com/dashboard>，用 GitHub 或邮箱注册 / 登录。
2. **New project**：
   - Name：`yuanshan`
   - Database Password：设一个强密码并保存好（平时用不到，重置数据库时要）。
   - Region：选 **Southeast Asia (Singapore)** 或 **Northeast Asia (Tokyo)**，国内访问相对近；已经建在 Frankfurt 也能用，只是延迟略高。
   - Plan：**Free**。
3. 等 1–2 分钟，项目状态变成 **Active**。

### 2. 建表、装函数

1. 左侧 **SQL Editor → New query**。
2. 把仓库里的 [`supabase/schema.sql`](../supabase/schema.sql) **整段**粘进去，点 **Run**。
3. 看到 `Success. No rows returned` 即成功。左侧 **Table Editor** 里应出现 `members` 与 `app_config` 两张表。

> 这个脚本可以重复执行：表、索引、函数都是 `if not exists` / `create or replace`，策略先 drop 再建。升级站点时重跑一次即可。
>
> **双选兼容**：旧库若仍按单流派校验，双选写入会先收到 `BAD_SCHOOL`，前端自动退回只写 `weapon`（`school` 置空）；读取端会从 `weapon` 里的 `" + "` 串还原双选。重跑本脚本后则直接写 `school`。
>
> **外援**：`kind` 列区分 `member` / `ally`，写入走同一个 `member_create` / `member_update`（两者都已接受 `kind`）。旧界面不传 `kind` 时默认 `member`，互不影响。

> **从旧版升级**（表里已有 `weapon`「主修兵器」）：直接重跑整段脚本。它会 `add column if not exists school`，按旧兵器映射回填十二流派，保留 `weapon` 列给旧客户端；新写入会同时写 `school` 与 `weapon`，新界面优先读 `school`，旧库自动回退 `weapon`。

### 3. 取两个公开参数

左侧 **Project Settings（齿轮）→ API**：

- **Project URL**：形如 `https://abcdefghijkl.supabase.co`
- **Project API keys → anon / public**：一长串 `eyJ...`

> 同一页的 `service_role` 绝对不要用。它绕过 RLS，只适合放在自己的服务器或脚本里。

### 3.5 如果 API 域名打不开

先别急着做反代。`https://<ref>.supabase.co` 的 `<ref>` 是项目 ref，通常 20 位；它必须与 anon key 的 JWT payload 里的 `ref` 完全一致。少一个字符、大小写不同，都会得到 NXDOMAIN，看起来像「网络阻断」，实际是 URL 写错。

1. 在 Project Settings → API 复制 Project URL，不要手抄；
2. 解开 anon key 的 JWT payload（base64url 第二段），核对 `ref` 与 URL 子域一致；
3. 直接访问 `https://<ref>.supabase.co/rest/v1/`；返回 200 或 401 都说明域名可达，401 只是没带 apikey；
4. 只有确认存在网络可达性故障时，才按 [`cloudflare/README.md`](../cloudflare/README.md) 部署 Worker 反代，并把 `supabaseUrl` 换成 `https://api.你的域名`，anon key 不变。

Worker 只转发 `/rest/v1`，只允许站点自己的 origin，不会把 key 写进代码。

### 4. 填进站点

编辑仓库根目录的 `public/config.json`：

```json
{
  "supabaseUrl": "https://abcdefghijkl.supabase.co",
  "supabaseAnonKey": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9....",
  "note": "远山同袍录"
}
```

提交并推送 `main`：

```bash
git add public/config.json
git commit -m "chore: connect the roster to Supabase"
git push origin main
```

GitHub Actions 会自动构建并发布。等 Actions 变绿后打开站点，同袍录顶部应显示「N 人 · 云端同步」，按钮「登记入册」可用。

> 自定义域名不用改站点代码。直连 Supabase 时它的 REST API 默认允许任意来源；走 Worker 反代时，Worker 只允许 `cloudflare/README.md` 里列出的站点与本地调试 origin。

### 5. 登记第一位社主

1. 点「登记入册」。
2. 角色名、职位选「社主」、武学流派、造诣、常玩标签、入伙年月、签名，按需填。
3. 设置 6–32 位**本人密语**（不是登录密码，是以后改页/除名的凭据），记牢。
4. 提交。云端表里会多一行；`code_hash` 是 bcrypt，不是明文。

### 6. 可选：设一个百业暗号

默认任何人打开站点都能登记。如果只想让本百业的人填，设一个暗号（例如「远山」）：

在 **SQL Editor** 执行：

```sql
insert into public.app_config (key, value)
values ('guild_code_hash', extensions.crypt('远山', extensions.gen_salt('bf', 10)))
on conflict (key) do update set value = excluded.value;
```

- 登记表单会多出「百业暗号」一栏；填错会等待 0.4 秒再报错，防暴力试。
- 已经登记的同袍不受影响，改页/除名只用本人密语。
- 换暗号：把 SQL 里的「远山」换掉，重跑一次。
- 撤掉暗号：`delete from public.app_config where key = 'guild_code_hash';`

### 7. 防闲置暂停（可选，推荐）

Supabase 免费项目连续 7 天没有请求会被暂停，恢复要在控制台点一下。仓库已带 `.github/workflows/keepalive.yml`，每两天用 anon key 请求一次 `members`，保持活跃。

- 推送后到 **Actions → Supabase keep-alive → Run workflow** 手动跑一次，确认 `Supabase keep-alive: 200`。
- 如果 `config.json` 还是空的，脚本会打印 `config empty; skip` 并成功退出。
- GitHub 的定时任务在仓库 60 天无提交后会被自动停用，收到邮件时点一下启用即可。

### 8. 验收清单

- [ ] 名册顶部显示「云端同步」。
- [ ] 登记一个测试角色，刷新后仍在；换一台设备/浏览器也能看到。
- [ ] 点开自己的卡，能看到「改这一页 / 除名」。
- [ ] 改签名，输入本人密语，保存后详情立即更新。
- [ ] 除名：辞行句没抄全时按钮不可点；抄对「江湖路远，有缘再见」并输入密语后才删除。
- [ ] 用别人的密语改不了、删不了。
- [ ] 上传一张竖版形象照，详情里正常显示（客户端会压到 900px WebP，单张上限约 300KB 字符）。

---

## 三、数据与安全

### 表结构

`public.members`

| 字段 | 说明 |
| --- | --- |
| `id` | uuid，主键 |
| `name` | 角色名，1–16 字，忽略首尾空格后唯一 |
| `role` | 社主 / 副社主 / 执事 / 社众；外援固定为「外援」（仅 `kind='ally'` 时允许，成员写「外援」会被 `BAD_ROLE` 拒绝） |
| `school` | 武学流派，最多两个，用 `" + "` 连接（如 `鸣金·虹 + 裂石·钧`）；每个都必须在十二流派白名单内；可留空，写错会被 `BAD_SCHOOL` 拒绝 |
| `weapon` | 旧版主修兵器兼容列，最多 12 字；新界面同时写入 `school` 与 `weapon`，双选时也写 `" + "` 连接值 |
| `kind` | `member`（百业成员，默认）/ `ally`（外援）。外援与成员共用本表与全部字段，只有 `kind` 不同；名册按它分成「在册的人」与「客位 · 外援」两块展示，外援不计入成员总数。缺这一列时前端会隐藏外援区并提示重跑 schema |
| `power` / `explore` | 武学造诣 / 探索造诣，0–99999 |
| `playstyle` | 常玩标签数组，最多 14 个：PVE 六项（百业战 / 首领挑战 / 探索收集 / 闲趣生活 / 货运经营 / 拍照游历）+ PVP 八项（论剑 / 争锋 / 群策 / 演武 / 天下争鸣 / 觉障林 / 渡尘墟 / 砺兵台） |
| `online` | 常在线时段，最多 12 字 |
| `joined` | 入伙年月，`YYYY-MM`，可空 |
| `motto` | 江湖签名，最多 40 字 |
| `portrait` | 形象照原图，WebP/JPEG/PNG data URL，≤300000 字符；空为未上传 |
| `portrait_thumb` | 240×320 WebP 缩略图 data URL，≤30000 字符；卡面/影集优先读它，空时回退 `portrait`。旧库没有该列时前端自动回退，不影响读取 |
| `code_hash` | 本人密语 bcrypt；**不在公开读取列里** |
| `created_at` / `updated_at` | 时间戳 |

> 新增流派时，同步修改 `src/modules/members/model.ts` 的 `SCHOOLS` 与 `supabase/schema.sql` 的 `school_selection_valid()` 白名单；旧库重跑整段 schema 即可。
>
> 双选上限为 2，读取时由 `parseSchoolSelection()` 校验并去重；旧 `weapon` 列里的双选串也会被识别。

`public.app_config` 只存 `guild_code_hash`，不对前台开放。

### 权限模型

- `members` 开启 RLS，只允许 `select`；公开列里没有 `code_hash`。
- 表本身不给 `anon` 任何 `insert/update/delete`。
- 三个 RPC：`member_create`、`member_update`、`member_delete`，都是 `security definer`，内部再校验字段、密语、辞行句与人数上限。
- 密语错误 / 暗号错误会 `pg_sleep(0.4)`，降低脚本爆破速度。
- 删除必须同时满足：辞行句 `江湖路远，有缘再见`（trim 后完全一致）+ 本人密语。

### 隐私

- 名册字段与形象照**对任何拿到站点地址的人公开可读**；不要让同袍上传真实姓名、联系方式或含隐私的截图。
- 不收集邮箱、手机号、IP；没有第三方统计脚本。
- 形象照以 data URL 存在数据库里，会随公开查询返回；列表只取 id 判断谁有照片，卡面与影集按可见性和缓存批量取，详情才取原图。单张上限就是为此设的。
- 建议开启百业暗号，减少无关人员写入；它挡的是「不知道暗号的人」，不是专业攻击者。

### 备份与清理

- Supabase 控制台 **Database → Backups** 可看每日备份（Free 计划保留有限天数）。
- 导出：**Table Editor → members → Export CSV**。
- 清空测试数据：`delete from public.members;`（不可恢复，先导出）。
- 删除某个成员（管理员应急）：`delete from public.members where name = '角色名';`

---

## 四、常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| 「云端还没装好名册函数」（PGRST202） | `schema.sql` 没跑全，或只建了表没建函数。重新整段执行。 |
| 「云端权限没有配好」/ 401 / 403 | 用了错误的 key，或没执行脚本末尾的 `grant execute`。重跑 schema。 |
| 「网络不通，没能连上云端」 | 先核对 Project URL 的 ref 与 anon key 是否逐字一致（这是最常见的原因）；再看项目是否被暂停或本地网络问题。控制台恢复项目后重试。 |
| 页面仍显示「示例名册」 | `config.json` 没填、填的是空串、key 少于 20 字符，或 Pages 还没部署完。 |
| 登记报「这个名字已经有人用了」 | 角色名忽略首尾空格后唯一；换一个，或请社主先删旧行。 |
| 上传照片报「太大或格式不对」 | 只收图片；客户端会压缩。超过 12MB 原图或压缩后仍超 300KB 字符会被拒。 |
| 忘记密语 | 数据库里只有 bcrypt 哈希，找不回。只能请社主删掉这一行，重新登记。 |
| 免费项目被暂停 | 控制台点 **Restore project**；之后靠 keepalive 保持。 |
| 换图后卡面仍显示旧图 | 数据库里 `portrait_thumb` 是非空旧值；默认回填只补 null，不会覆盖。执行 `python scripts/backfill_portrait_thumbs.py --force`，并确认已跑整段 `schema.sql` 更新 RPC。 |
| 页面报 `42703` / `column members.school does not exist` | 线上还是旧库：到 SQL Editor 重跑整段 `schema.sql`，会自动补列并回填。 |
| 名册页外援区不显示、提示「这一库还没有外援位」 | 线上库缺 `kind` 列：到 SQL Editor 重跑整段 `schema.sql`（`add column if not exists kind`，自动回填为 `member`）。控制台里那条 `400` 也是同一次探测。 |
| 想换 Supabase 项目 | 新项目跑一遍 schema，改 `config.json` 的 URL/key，重新部署。旧数据先导出 CSV。 |

---

## 五、不用 Supabase 行不行

可以，但都得多一层服务端：

- **Neon / 其他 Postgres**：需要自己写一层 API 或 Edge Function，不能像 Supabase 这样直接从静态页安全读写。
- **Firebase**：NoSQL，规则与匿名 Auth 也能做，但字段校验、bcrypt、RPC 事务要自己补。
- **Cloudflare D1**：要写 Worker 代理，免费额度够，代码量比现在大。
- **GitHub Issues / 表格 API**：不适合公开写入，容易被人刷。

Supabase 的优势是「Postgres + 自动 REST + RLS + RPC」开箱即用，静态站只加一个 `config.json`，是本项目成本最低的方案。

---

## 六、本地开发

```bash
npm run dev
# 打开 http://127.0.0.1:5177/  → 自动本地演示，密语 yuanshan
# 想强制演示：任意地址加 ?demo=1
```

本地演示数据在 `localStorage["ys-roster-v1"]`，只影响当前浏览器。要清空：开发者工具 → Application → Local Storage → 删除该键，刷新后回到 16 人示例。

生产预览（`npm run preview`）在 127.0.0.1 上也会进本地演示；用局域网 IP 打开才能看到「未接通」的只读示例。

## 运维：旧库升级（补 school 列）

线上库若是旧结构（只有 weapon、没有 school），按下面走一遍即可。整段脚本可重复执行，不删表、不丢数据。

1. 打开 supabase.com/dashboard → 选中本站项目（ref zmjgwrbijksrfgibbzgc）→ 左侧 SQL Editor → New query。
2. 把 supabase/schema.sql 全文粘进去（PowerShell 里先执行 Get-Content supabase/schema.sql -Raw | Set-Clipboard 可直接放进剪贴板）。
3. 点 Run（或 Ctrl/Cmd + Enter）。成功只显示 Success. No rows returned.。脚本里没有 drop table，只有 if not exists / if exists，重复执行是安全的。
4. 在同一个 SQL Editor 里验收：

~~~sql
-- ① 列已建立，旧 weapon 里的流派名已迁过来
select id, name, school, weapon from public.members order by created_at;

-- ② 双选合法、三选被拒（第二列应为 false）；$$ 是 SQL 的美元引号，等价于单引号
select public.school_selection_valid($$鸣金·虹 + 牵丝·玉$$) as two_ok,
       public.school_selection_valid($$鸣金·虹 + 牵丝·玉 + 破竹·风$$) as three_bad;
~~~

5. 刷新同袍页即可。前端把「没有该列」的结论存在 sessionStorage 且只保留 6 小时，补列后最多 6 小时自动切回新列，不用清缓存。

常见失败：create unique index members_name_key on public.members (lower(btrim(name))) 遇到重名会报 could not create unique index。先查再改：

~~~sql
select lower(btrim(name)) as key, count(*) from public.members group by 1 having count(*) > 1;
~~~

回滚：基本不需要。school 列带默认值，旧客户端仍读 weapon；真要撤掉，alter table public.members drop column school; 即可（流派数据会丢）。

**若重跑后 `school` 仍是空串**：早期版本的 `school_from_weapon` 只认兵器名（枪/剑/刀…），而前端一直把流派名写进 `weapon`，于是映射成了空串。当前脚本已在 CASE 首位加了 `when p_weapon like '%·%'` 的保留分支，再跑一次整段即可；只想补数据，单跑这一句：

~~~sql
update public.members
   set school = btrim(weapon)
 where coalesce(school, '') = '' and weapon like '%·%';
~~~

## 运维：补缩略图列（portrait_thumb）

线上库若还没有 `portrait_thumb`，影集与卡面会继续用 900px 原图，功能不受影响，只是流量偏大。补列与回填步骤：

1. SQL Editor 执行 `supabase/migrations/20261221_portrait_thumb.sql`（可重复执行；同时会删掉两个无查询使用的旧索引）。
2. **同一页再执行整段 `supabase/schema.sql`，或至少执行 `supabase/migrations/20261222_portrait_thumb_rpc.sql`**（重要）：20261221 只加列/约束，不会替换 `member_create` / `member_update`。如果只跑迁移，旧 RPC 仍只写 `portrait`，会出现「详情是新图、卡面还是旧缩略图」。`schema.sql` / 20261222 的 RPC 会同时写 `portrait_thumb`，并安装 guard 触发器。
3. 执行 `supabase/migrations/20261222_portrait_thumb_guard.sql`（`schema.sql` 已包含同一触发器）：当 `portrait` 变了而 `portrait_thumb` 没变时自动把 thumb 置空，卡面回退到新原图；这样即使 RPC 还没更新，也不会继续显示旧图。
4. 在本机用 service_role 跑回填（**不要**把 service_role 放进前端）：

~~~powershell
$env:SUPABASE_URL="https://zmjgwrbijksrfgibbzgc.supabase.co"
$env:SUPABASE_SERVICE_ROLE_KEY="<service_role key>"
python -m pip install pillow
python scripts/backfill_portrait_thumbs.py --dry-run
python scripts/backfill_portrait_thumbs.py
# 之前回填过、但换图后 thumb 没更新：必须加 --force 覆盖旧 thumb
python scripts/backfill_portrait_thumbs.py --force
~~~

也可以把 `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY` 写入项目根目录的 `.env.backfill`（`.gitignore` 的 `.env.*` 已忽略），脚本会自动读取；不要把该文件提交或打包。

5. 验收：

~~~sql
-- RPC 是否已包含 thumb 写入（应为 true）
select pg_get_functiondef('public.member_update(uuid,jsonb,text)'::regprocedure) like '%portrait_thumb%' as rpc_ok;

-- 防护触发器是否存在（应为 1 行）
select tgname from pg_trigger where tgname = 'members_portrait_thumb_guard';

select count(*) as total,
       count(*) filter (where portrait_thumb is not null) as with_thumb,
       pg_size_pretty(avg(pg_column_size(portrait_thumb))::bigint) as avg_thumb
  from public.members;
~~~

6. 刷新影集，Network 过滤 `portrait_thumb`：20 张合计应约 130–150KB；详情灯箱仍请求 `portrait` 原图。