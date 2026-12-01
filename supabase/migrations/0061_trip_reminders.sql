/*
  0061 일정 시간 알림과 도장 받기 알림 (2026-12-01, 알림 고도화 1단계)
  - remind : 시간이 정해진 장소는 시작 30분 전에 휴대폰 알림 ("14:00 온천, 30분 뒤에 시작해요")
             메모(memo)와 시간 없는 장소, 날짜 미정 장소는 보내지 않는다
  - nudge  : 여행 중 하루 한 번, 그날 07:50~20:50 사이 첫 관광/식당/쇼핑 장소 시간 10분 뒤에 "지금 ○○에 계신가요? 도장을 꾹 받아 보세요"
             이 여행에서 아직 안 받은 도시가 있을 때만
  - 둘 다 휴대폰 알림을 켠 사람(push_subscriptions 있음)에게만 만든다. 켜지 않은 사람의 알림 목록에 쌓이지 않게
  - 사람마다 현지 하루 remind+nudge 합쳐 10개까지 (remind 먼저)
  - 종류별 끄기는 기존 push_prefs.off_kinds 에 'remind', 'nudge' 를 더해 쓴다 (없으면 켬)
  - 5분마다 cron 이 private.send_trip_reminders() 를 부른다. 같은 알림은 ref_id 로 한 번만
    (시간을 바꾸면 ref_id 가 달라져 새 시간에 다시 알림)
  - 새 public 함수나 표는 없다. 보내는 함수는 private 이라 화면(authenticated, anon)에서 부를 수 없다
  - trip_stamp_targets 에 got(내가 이 여행에서 이미 받은 도시) 칸을 더한다 : 앱을 열어 둔 상태의 "도장 받을 수 있어요" 안내용
*/

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind = any (array['joined', 'items', 'stamp', 'quota', 'remind', 'nudge']));

alter table public.push_prefs drop constraint push_prefs_off_kinds_check;
alter table public.push_prefs add constraint push_prefs_off_kinds_check
  check (off_kinds <@ array['joined', 'items', 'journal', 'comment', 'reply', 'stamp', 'remind', 'nudge']);

-- 같은 알림을 두 번 만들지 않기 위한 찾기
create index if not exists notifications_reminder_ref on public.notifications (user_id, kind, ref_id) where kind in ('remind', 'nudge');

create or replace function private.send_trip_reminders() returns integer
language plpgsql security definer set search_path = ''
as $$
declare r record; v_n integer := 0; v_cap constant integer := 10;
begin
  for r in
    with live as (
      select t.id, t.title, t.start_date, t.end_date, t.time_zone
      from public.trips t
      where t.removed_at is null
        and (now() at time zone t.time_zone)::date between t.start_date - 1 and t.end_date
    ),
    people as (
      select l.*, m.user_id
      from live l
      join public.trip_members m on m.trip_id = l.id and m.removed_at is null and m.user_id is not null
      where exists (select 1 from public.push_subscriptions s where s.user_id = m.user_id)
    ),
    timed as (
      select p.id as trip_id, p.time_zone, p.user_id, i.id as item_id, i.title, i.category, i.day_index, i.start_time,
             (((p.start_date + i.day_index) + i.start_time) at time zone p.time_zone) as starts_at
      from people p
      join public.itinerary_items i on i.trip_id = p.id and i.removed_at is null
      where i.start_time is not null and i.day_index is not null and i.category <> 'memo'
        and i.day_index <= p.end_date - p.start_date
    ),
    reminds as (
      select 1 as ord, 'remind'::text as kind, x.trip_id, x.time_zone, x.user_id, x.day_index, x.starts_at as starts,
             'remind:' || x.item_id || ':' || extract(epoch from x.starts_at)::bigint as ref,
             left(to_char(x.start_time, 'HH24:MI') || ' ' || x.title, 80) as detail
      from timed x
      where x.starts_at - interval '30 minutes' between now() - interval '10 minutes' and now()
    ),
    firsts as (
      select distinct on (x.trip_id, x.user_id, x.day_index) x.*
      from timed x
      where x.category in ('sight', 'food', 'shopping', 'etc') and x.start_time between time '07:50' and time '20:50'
      order by x.trip_id, x.user_id, x.day_index, x.start_time
    ),
    nudges as (
      select 2, 'nudge'::text, f.trip_id, f.time_zone, f.user_id, f.day_index, f.starts_at,
             'nudge:' || f.trip_id || ':' || f.day_index,
             left(f.title, 80)
      from firsts f
      where f.starts_at + interval '10 minutes' between now() - interval '10 minutes' and now()
        and (select count(distinct (s.country_code, s.name)) from private.stamp_targets(f.trip_id) s)
          > (select count(*) from public.stamp_grants g where g.user_id = f.user_id and g.trip_id = f.trip_id)
    )
    select * from reminds union all select * from nudges
    order by 1, 7
  loop
    if exists (select 1 from public.push_prefs pp where pp.user_id = r.user_id and r.kind = any (pp.off_kinds)) then continue; end if;
    if exists (select 1 from public.notifications n where n.user_id = r.user_id and n.kind = r.kind and n.ref_id = r.ref) then continue; end if;
    if (select count(*) from public.notifications n
         where n.user_id = r.user_id and n.kind in ('remind', 'nudge')
           and n.created_at >= ((now() at time zone r.time_zone)::date::timestamp at time zone r.time_zone)) >= v_cap then continue; end if;
    insert into public.notifications (user_id, trip_id, kind, actor_id, actor_name, ref_id, detail, count)
    values (r.user_id, r.trip_id, r.kind, null, '트립추얼', r.ref, r.detail, r.day_index + 1);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function private.send_trip_reminders() from public, anon, authenticated;

/* 휴대폰 알림 문구와 누르면 갈 곳. remind 는 그날 일정으로(count = 일차), nudge 는 도장 받기가 보이는 여행 화면으로 */
create or replace function public.push_take_pending()
returns table(endpoint text, p256dh text, auth text, title text, body text, url text)
language sql security definer set search_path to ''
as $function$
  with taken as (
    update public.notifications n set pushed_at = now()
    where n.pushed_at is null and n.created_at > now() - interval '1 hour'
    returning n.*
  )
  select s.endpoint, s.p256dh, s.auth, coalesce(t.title, '트립추얼'),
    case n.kind
      when 'joined' then n.actor_name || '님이 여행에 함께하기 시작했어요'
      when 'items' then n.actor_name || '님이 장소를 수정했어요' || coalesce(' (' || n.detail || ')', '')
      when 'quota' then coalesce(n.detail, '구글 지도 하루 상한 알림')
      when 'remind' then coalesce(n.detail, '다음 장소') || ', 30분 뒤에 시작해요'
      when 'nudge' then '지금 ' || coalesce(n.detail, '여행지') || '에 계신가요? 도장을 꾹 받아 보세요'
      else n.actor_name || '님 덕분에 ' || coalesce(n.detail, '도시') || ' 카드를 받았어요'
    end,
    case n.kind
      when 'remind' then '/trips/' || n.trip_id || '?day=' || n.count
      when 'nudge' then '/trips/' || n.trip_id
      else '/notifications'
    end
  from taken n
  join public.push_subscriptions s on s.user_id = n.user_id
  left join public.trips t on t.id = n.trip_id
  where not exists (select 1 from public.push_prefs p where p.user_id = n.user_id and n.kind = any (p.off_kinds))
$function$;
revoke all on function public.push_take_pending() from public, anon, authenticated;
grant execute on function public.push_take_pending() to service_role;

/* 도장 대상에 got 칸 : 내가 이 여행에서 이미 받은 도시. 권한 검사는 그대로 (함께하는 사람만) */
drop function public.trip_stamp_targets(uuid);
create function public.trip_stamp_targets(p_trip uuid)
returns table (name text, country_code text, lat double precision, lng double precision, radius_km double precision, max_accuracy_m double precision, got boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_max double precision; v_me uuid := auth.uid();
begin
  if v_me is null or not private.can_view_trip(p_trip) then raise exception 'not_member' using errcode = '42501'; end if;
  select coalesce((r.params ->> 'max_accuracy_m')::double precision, 5000) into v_max from public.collectible_rules r where r.key = 'stamp_location';
  return query select distinct on (t.country_code, t.name) t.name, t.country_code, t.lat, t.lng, t.radius_km, coalesce(v_max, 5000),
      exists (select 1 from public.stamp_grants g join public.cities c on c.id = g.city_id
               where g.user_id = v_me and g.trip_id = p_trip and c.country_code = t.country_code and c.name = t.name)
    from private.stamp_targets(p_trip) t order by t.country_code, t.name;
end $$;
revoke all on function public.trip_stamp_targets(uuid) from public, anon;
grant execute on function public.trip_stamp_targets(uuid) to authenticated;

select cron.schedule('kkuk-trip-reminders', '*/5 * * * *', $c$ select private.send_trip_reminders() $c$);
