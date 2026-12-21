-- 一次性修复：让 member_create / member_update 真正写入 portrait_thumb，
-- 并安装 guard 触发器，避免“详情新图、卡面旧缩略图”。
--
-- 只需在 Supabase SQL Editor 执行一次；之后换图会自动写新 thumb，
-- 不需要每次改图都手动回填数据库。
--
-- 可重复执行。执行后 PostgREST 会重载 schema 缓存。

begin;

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

revoke all on function public.member_check(jsonb, boolean) from public, anon, authenticated;
revoke all on function public.member_create(jsonb, text, text) from public, anon, authenticated;
revoke all on function public.member_update(uuid, jsonb, text) from public, anon, authenticated;
grant execute on function public.member_create(jsonb, text, text) to anon, authenticated;
grant execute on function public.member_update(uuid, jsonb, text) to anon, authenticated;

commit;

notify pgrst, 'reload schema';
