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

-- 运行后自查：如果 member_update 仍是旧版，明确提示还要跑 schema.sql。
do $$
begin
  if strpos(pg_get_functiondef('public.member_update(uuid,jsonb,text)'::regprocedure), 'portrait_thumb') = 0 then
    raise warning 'member_update 仍不写 portrait_thumb；请再执行整段 supabase/schema.sql。';
  end if;
end $$;
