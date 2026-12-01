-- 0060 운영자 확인 (2026-12-01 마루님 "업데이트 내역은 나만 볼 수 있게"). 운영자 = private.quota_admins (0048)
create or replace function public.am_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (select 1 from private.quota_admins a where a.user_id = auth.uid())
$$;
revoke all on function public.am_admin() from public, anon;
grant execute on function public.am_admin() to authenticated;
