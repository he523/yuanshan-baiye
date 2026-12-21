-- 20261221: 影集缩略图 portrait_thumb
-- 运行方式：Supabase SQL Editor 整段执行；可重复执行。
-- 存量数据回填见 scripts/backfill_portrait_thumbs.py（需 service_role，勿放前端）。
-- 重要：本文件只加列/约束，不会替换 member_update RPC。
-- 跑完后必须再执行整段 supabase/schema.sql，否则换图后 portrait 更新、portrait_thumb 仍是旧值。
-- 防护触发器见 20261222_portrait_thumb_guard.sql（schema.sql 已包含）。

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

-- 新列必须补进列级 grant，否则 anon 读不到缩略图。
grant select (portrait_thumb) on public.members to anon, authenticated;
-- 回填脚本用 service_role 走 REST：这台项目的 service_role 没有继承表权限，显式补上。
grant select, update on public.members to service_role;

-- kind / school 只有个位数取值，200 行内顺序扫描更快；旧库若已建过则清掉。
drop index if exists public.members_kind_idx;
drop index if exists public.members_school_idx;

-- 回填进度自查：
-- select count(*) filter (where portrait is not null) as with_portrait,
--        count(*) filter (where portrait_thumb is not null) as with_thumb
-- from public.members;
