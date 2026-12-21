-- ============================================================
-- 远山 · 同袍录 / Supabase schema
-- 在 Supabase 控制台 → SQL Editor 里整段执行一次即可。
-- 公开读取只开放展示字段；写入只经过三个 security definer 函数。
-- ============================================================

create extension if not exists pgcrypto with schema extensions;

-- 名册
create table if not exists public.members (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  role        text not null default '社众',
  weapon      text not null default '', -- 旧列：兼容已部署的旧函数/旧客户端
  school      text not null default '', -- 武学流派；可双选，用 " + " 连接；新界面只认这一列
  power       integer not null default 0,
  explore     integer not null default 0,
  playstyle   text[] not null default '{}',
  online      text not null default '',
  joined      text not null default '',
  motto       text not null default '',
  portrait    text,
  portrait_thumb text, -- 240x320 WebP data URL；列表/影集只取这一列
  code_hash   text not null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- 旧库补列：整段脚本可重复执行，不要求删表重建。
alter table public.members add column if not exists school text not null default '';

-- 外援位：kind = member（百业成员）/ ally（外援）。默认 member，旧数据自动归位。
alter table public.members add column if not exists kind text not null default 'member';

-- 缩略图：存 240x320 WebP，影集首屏只取这一列，不再下载 900px 原图。
alter table public.members add column if not exists portrait_thumb text;
do $$
begin
  alter table public.members add constraint members_portrait_thumb_check
    check (
      portrait_thumb is null
      or (
        char_length(portrait_thumb) <= 30000
        and portrait_thumb ~ '^data:image/(webp|jpeg|png);base64,'
      )
    );
exception when duplicate_object then null;
end $$;
do $$
begin
  alter table public.members add constraint members_kind_check check (kind in ('member', 'ally'));
exception when duplicate_object then null;
end $$;
-- kind / school 只有个位数取值，200 行内全表扫描更快；旧库若已建过则一并清掉。
drop index if exists public.members_kind_idx;

create unique index if not exists members_name_key on public.members (lower(btrim(name)));
create index if not exists members_created_idx on public.members (created_at);
drop index if exists public.members_school_idx;

-- 旧「主修兵器」→「武学流派」；只用于旧数据迁移与旧客户端兜底。
create or replace function public.school_from_weapon(p_weapon text)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select case
    -- 已经写成流派名的（前端一直把流派名同步进 weapon 列）原样保留，
    -- 否则下面的兵器名匹配会把它认成空串，迁移等于没做。
    when p_weapon like '%·%' then btrim(p_weapon)
    when p_weapon like '%唐横刀%' then '裂石·钧'
    when p_weapon like '%陌刀%'   then '裂石·威'
    when p_weapon like '%双刀%'   then '破竹·风'
    when p_weapon like '%绳镖%' or p_weapon like '%鞭%' then '破竹·尘'
    when p_weapon like '%手甲%' or p_weapon like '%重拳%' or p_weapon like '%拳%' then '破竹·鸢'
    when p_weapon like '%舞绫鼓%' then '牵丝·翊'
    when p_weapon like '%扇%' then '牵丝·玉'
    when p_weapon like '%伞%' then '牵丝·霖'
    when p_weapon like '%枪%' then '鸣金·霆'
    when p_weapon like '%剑%' then '鸣金·虹'
    when p_weapon like '%刀%' then '裂石·威'
    else ''
  end
$$;

-- 双选流派：空、单个或 "A + B"（最多两个，名称不重复）都合法。
-- 空值/空串由调用方 member_check 先挡掉，这里只校验非空取值。
create or replace function public.school_selection_valid(p_school text)
returns boolean
language sql
immutable
set search_path = public, pg_temp
as $$
  with parts as (
    select btrim(part) as name
      from unnest(string_to_array(coalesce(p_school, ''), '+')) as part
  )
  select count(*) between 1 and 2
     and count(*) = count(distinct name)
     and bool_and(name in (
       '鸣金·虹', '鸣金·影', '鸣金·霆',
       '裂石·威', '裂石·钧',
       '牵丝·玉', '牵丝·霖', '牵丝·翊',
       '破竹·风', '破竹·尘', '破竹·樽', '破竹·鸢'
     ))
    from parts;
$$;

update public.members
   set school = public.school_from_weapon(weapon)
 where coalesce(school, '') = '' and coalesce(weapon, '') <> '' and public.school_from_weapon(weapon) <> '';

-- 百业暗号（只存哈希；没有这一行时，登记不需要暗号）
create table if not exists public.app_config (
  key   text primary key,
  value text not null
);

alter table public.members enable row level security;
alter table public.app_config enable row level security;

drop policy if exists members_read on public.members;
create policy members_read on public.members
  for select to anon, authenticated using (true);

-- 先把默认权限全部收回，再只给展示列；code_hash 永远不会出现在 API 响应里。
revoke all on table public.members from anon, authenticated;
grant select (id, kind, name, role, school, weapon, power, explore, playstyle, online, joined, motto, portrait, portrait_thumb, created_at, updated_at)
  on public.members to anon, authenticated;

revoke all on table public.app_config from anon, authenticated;

-- 20261222: 防止 portrait 与 portrait_thumb 错位
-- 背景：只跑 20261221 的加列迁移，不会替换 member_update RPC；
-- 旧 RPC 只写 portrait、不写 portrait_thumb，卡面缩略图会停在旧图。
-- 这个触发器让“换了原图却没换缩略图”的行自动清空 thumb，
-- 卡面会回退到新原图，先保证不显示旧照片；再跑 schema.sql 恢复缩略图写入。
-- 可重复执行。

create or replace function public.members_portrait_thumb_guard()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.portrait is distinct from old.portrait
     and new.portrait_thumb is not distinct from old.portrait_thumb then
    new.portrait_thumb := null;
  end if;
  return new;
end $$;

revoke all on function public.members_portrait_thumb_guard() from public, anon, authenticated;
-- 回填脚本用 service_role 直接 PATCH，触发器函数需要这个角色的 EXECUTE。
grant execute on function public.members_portrait_thumb_guard() to service_role;

drop trigger if exists members_portrait_thumb_guard on public.members;
create trigger members_portrait_thumb_guard
  before update of portrait, portrait_thumb on public.members
  for each row execute function public.members_portrait_thumb_guard();

-- 自查：换图后 thumb 不应再是旧值。
-- select id, updated_at, portrait is not null as has_full,
--        portrait_thumb is not null as has_thumb from public.members order by updated_at desc limit 5;

-- ------------------------------------------------------------
-- 校验：创建时检查全部字段，更新时只检查出现的字段
-- ------------------------------------------------------------
create or replace function public.member_check(p jsonb, p_partial boolean)
returns void
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_text text;
  v_num  numeric;
begin
  if p ? 'kind' then
    if coalesce(p->>'kind', 'member') not in ('member', 'ally') then
      raise exception 'BAD_KIND';
    end if;
    if p->>'kind' = 'ally' and coalesce(p->>'role', '') <> '外援' then
      raise exception 'ALLY_ROLE';
    end if;
  end if;

  if (not p_partial) or p ? 'name' then
    v_text := btrim(coalesce(p->>'name', ''));
    if char_length(v_text) < 1 or char_length(v_text) > 16 then
      raise exception 'BAD_NAME';
    end if;
  end if;

  if (not p_partial) or p ? 'role' then
    v_text := coalesce(p->>'role', '社众');
    /* 「外援」不是百业职位：只在 kind=ally 时放行，成员一律走四档职位。
       kind 缺省（老客户端编辑）时不追责，避免把已有外援卡住。 */
    if v_text = '外援' then
      if p ? 'kind' and p->>'kind' <> 'ally' then
        raise exception 'BAD_ROLE';
      end if;
    elsif v_text not in ('社主', '副社主', '执事', '社众') then
      raise exception 'BAD_ROLE';
    end if;
  end if;

  if p ? 'weapon' and char_length(coalesce(p->>'weapon', '')) > 12 then
    raise exception 'BAD_WEAPON';
  end if;

  if p ? 'school' then
    v_text := btrim(coalesce(p->>'school', ''));
    if v_text <> '' and not public.school_selection_valid(v_text) then
      raise exception 'BAD_SCHOOL';
    end if;
  end if;

  if p ? 'power' then
    if jsonb_typeof(p->'power') <> 'number' then raise exception 'BAD_NUMBER'; end if;
    v_num := (p->>'power')::numeric;
    if v_num < 0 or v_num > 99999 then raise exception 'BAD_NUMBER'; end if;
  end if;
  if p ? 'explore' then
    if jsonb_typeof(p->'explore') <> 'number' then raise exception 'BAD_NUMBER'; end if;
    v_num := (p->>'explore')::numeric;
    if v_num < 0 or v_num > 99999 then raise exception 'BAD_NUMBER'; end if;
  end if;

  if p ? 'playstyle' then
    if jsonb_typeof(p->'playstyle') <> 'array' then raise exception 'BAD_PLAYSTYLE'; end if;
    if exists (
      select 1 from jsonb_array_elements_text(p->'playstyle') as t(v)
      -- PVE 六项 + PVP 四项；新增标签必须同步 src/modules/members/model.ts 的 PLAYS。
      where v not in ('百业战', '首领挑战', '探索收集', '闲趣生活', '货运经营', '拍照游历',
                      '论剑', '争锋', '群策', '演武', '天下争鸣', '觉障林', '渡尘墟', '砺兵台')
    ) then raise exception 'BAD_PLAYSTYLE'; end if;
    if jsonb_array_length(p->'playstyle') > 14 then raise exception 'BAD_PLAYSTYLE'; end if;
  end if;

  if p ? 'online' and char_length(coalesce(p->>'online', '')) > 12 then
    raise exception 'BAD_ONLINE';
  end if;

  if p ? 'joined' then
    v_text := btrim(coalesce(p->>'joined', ''));
    if v_text <> '' and v_text !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
      raise exception 'BAD_JOINED';
    end if;
  end if;

  if p ? 'motto' and char_length(coalesce(p->>'motto', '')) > 40 then
    raise exception 'BAD_MOTTO';
  end if;

  if p ? 'portrait' then
    v_text := nullif(p->>'portrait', '');
    if v_text is not null then
      if char_length(v_text) > 300000 then raise exception 'BAD_PORTRAIT'; end if;
      if v_text !~ '^data:image/(webp|jpeg|png);base64,' then raise exception 'BAD_PORTRAIT'; end if;
    end if;
  end if;

  if p ? 'portrait_thumb' then
    v_text := nullif(p->>'portrait_thumb', '');
    if v_text is not null then
      if char_length(v_text) > 30000 then raise exception 'BAD_PORTRAIT_THUMB'; end if;
      if v_text !~ '^data:image/(webp|jpeg|png);base64,' then raise exception 'BAD_PORTRAIT_THUMB'; end if;
    end if;
  end if;
end $$;

-- ------------------------------------------------------------
-- 登记：可选百业暗号 + 本人密语（bcrypt）
-- ------------------------------------------------------------
create or replace function public.member_create(
  p_payload jsonb,
  p_code text,
  p_guild_code text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_id uuid;
  v_gate text;
  v_count integer;
  v_portrait text;
  v_portrait_thumb text;
  v_play text[];
begin
  if p_code is null or char_length(p_code) < 6 or char_length(p_code) > 32 then
    raise exception 'BAD_CODE_FORMAT';
  end if;

  select value into v_gate from public.app_config where key = 'guild_code_hash';
  if v_gate is not null and v_gate <> '' then
    if p_guild_code is null or btrim(p_guild_code) = '' or extensions.crypt(btrim(p_guild_code), v_gate) <> v_gate then
      perform pg_sleep(0.4);
      raise exception 'BAD_GUILD_CODE';
    end if;
  end if;

  perform public.member_check(p_payload, false);

  select count(*) into v_count from public.members;
  if v_count >= 200 then raise exception 'ROSTER_FULL'; end if;

  select coalesce(array_agg(v), '{}') into v_play
    from jsonb_array_elements_text(coalesce(p_payload->'playstyle', '[]'::jsonb)) as t(v);
  v_portrait := nullif(p_payload->>'portrait', '');
  v_portrait_thumb := nullif(p_payload->>'portrait_thumb', '');

  begin
    insert into public.members (name, kind, role, school, weapon, power, explore, playstyle, online, joined, motto, portrait, portrait_thumb, code_hash)
    values (
      btrim(p_payload->>'name'),
      case when p_payload->>'kind' = 'ally' then 'ally' else 'member' end,
      case when p_payload->>'kind' = 'ally' then '外援' else coalesce(p_payload->>'role', '社众') end,
      coalesce(nullif(btrim(p_payload->>'school'), ''), public.school_from_weapon(p_payload->>'weapon')),
      coalesce(p_payload->>'weapon', ''),
      coalesce((p_payload->>'power')::integer, 0),
      coalesce((p_payload->>'explore')::integer, 0),
      v_play,
      coalesce(p_payload->>'online', ''),
      btrim(coalesce(p_payload->>'joined', '')),
      coalesce(p_payload->>'motto', ''),
      v_portrait,
      v_portrait_thumb,
      extensions.crypt(p_code, extensions.gen_salt('bf', 10))
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'NAME_TAKEN';
  end;

  return v_id;
end $$;

-- ------------------------------------------------------------
-- 改页：只认本人密语；只改出现的字段；portrait 传空串表示撤下
-- ------------------------------------------------------------
create or replace function public.member_update(
  p_id uuid,
  p_payload jsonb,
  p_code text
)
returns boolean
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hash text;
begin
  select code_hash into v_hash from public.members where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_code is null or extensions.crypt(p_code, v_hash) <> v_hash then
    perform pg_sleep(0.4);
    raise exception 'BAD_CODE';
  end if;

  perform public.member_check(p_payload, true);

  begin
    update public.members set
      name      = case when p_payload ? 'name'      then btrim(p_payload->>'name') else name end,
      kind      = case when p_payload ? 'kind' then (case when p_payload->>'kind' = 'ally' then 'ally' else 'member' end) else kind end,
      role      = case when p_payload ? 'kind' and p_payload->>'kind' = 'ally' then '外援' when p_payload ? 'role'      then p_payload->>'role' else role end,
      school    = case when p_payload ? 'school'    then coalesce(p_payload->>'school', '')
                       when p_payload ? 'weapon'    then public.school_from_weapon(p_payload->>'weapon')
                       else school end,
      weapon    = case when p_payload ? 'weapon'    then coalesce(p_payload->>'weapon', '') else weapon end,
      power     = case when p_payload ? 'power'     then (p_payload->>'power')::integer else power end,
      explore   = case when p_payload ? 'explore'   then (p_payload->>'explore')::integer else explore end,
      playstyle = case when p_payload ? 'playstyle' then (
                    select coalesce(array_agg(v), '{}')
                    from jsonb_array_elements_text(p_payload->'playstyle') as t(v)) else playstyle end,
      online    = case when p_payload ? 'online'    then coalesce(p_payload->>'online', '') else online end,
      joined    = case when p_payload ? 'joined'    then btrim(coalesce(p_payload->>'joined', '')) else joined end,
      motto     = case when p_payload ? 'motto'     then coalesce(p_payload->>'motto', '') else motto end,
      portrait  = case when p_payload ? 'portrait'  then nullif(p_payload->>'portrait', '') else portrait end,
      portrait_thumb = case when p_payload ? 'portrait_thumb' then nullif(p_payload->>'portrait_thumb', '') else portrait_thumb end,
      updated_at = now()
    where id = p_id;
  exception when unique_violation then
    raise exception 'NAME_TAKEN';
  end;

  return true;
end $$;

-- ------------------------------------------------------------
-- 除名：本人密语 + 校验句必须完全一致
-- ------------------------------------------------------------
create or replace function public.member_delete(
  p_id uuid,
  p_code text,
  p_phrase text
)
returns void
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_hash text;
begin
  if btrim(coalesce(p_phrase, '')) <> '江湖路远，有缘再见' then
    raise exception 'BAD_PHRASE';
  end if;

  select code_hash into v_hash from public.members where id = p_id;
  if not found then raise exception 'NOT_FOUND'; end if;
  if p_code is null or extensions.crypt(p_code, v_hash) <> v_hash then
    perform pg_sleep(0.4);
    raise exception 'BAD_CODE';
  end if;

  delete from public.members where id = p_id;
end $$;

-- 只允许前台调用这三个入口；内部校验函数不对外。
revoke all on function public.member_check(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.member_create(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.member_update(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.member_delete(uuid, text, text) from public, anon, authenticated;
grant execute on function public.member_create(jsonb, text, text) to anon, authenticated;
grant execute on function public.member_update(uuid, jsonb, text) to anon, authenticated;
grant execute on function public.member_delete(uuid, text, text) to anon, authenticated;

-- ------------------------------------------------------------
-- 可选：设置百业暗号。把「远山」换成你们的暗号后执行。
-- ------------------------------------------------------------
-- insert into public.app_config (key, value)
-- values ('guild_code_hash', extensions.crypt('远山', extensions.gen_salt('bf', 10)))
-- on conflict (key) do update set value = excluded.value;

-- 可选：撤掉暗号
-- delete from public.app_config where key = 'guild_code_hash';

comment on table public.members is '远山百业 · 同袍录；写入只经 member_create / member_update / member_delete';
comment on column public.members.kind is 'member=百业成员，ally=外援；外援与成员共用同一套字段与校验';
comment on column public.members.school is '武学流派，最多两个，用 + 号连接（十二流派白名单）；旧 weapon 列仅作兼容';
comment on column public.members.code_hash is '本人密语 bcrypt 哈希，永不下发给前端';