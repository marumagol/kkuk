-- 0059 일차별 주제 (2026-12-01 마루님 "3일차에는 온천 즐기는 날! 처럼")
-- trips.day_titles[n] = n일차 주제 (1부터). 비어 있으면 null. 한 칸 최대 20자, 앞뒤 공백 없음
create or replace function private.day_titles_ok(a text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(array_length(a, 1), 0) <= 366
     and coalesce((select bool_and(char_length(x) between 1 and 20 and x = btrim(x)) from unnest(a) x), true)
$$;

alter table public.trips add column if not exists day_titles text[] not null default '{}'
  constraint trips_day_titles_ok check (private.day_titles_ok(day_titles));
comment on column public.trips.day_titles is '일차별 주제. [1] = 1일차. 빈 칸은 null';

-- 한 일차만 바꾸기 (다른 사람이 동시에 다른 날을 고쳐도 덮어쓰지 않게). 권한은 trips_update RLS (주인, 편집 가능)
create or replace function public.set_day_title(p_trip uuid, p_day integer, p_title text) returns boolean
language plpgsql security invoker set search_path = '' as $$
declare v_title text := nullif(btrim(coalesce(p_title, '')), ''); v_n integer;
begin
  if p_day is null or p_day < 0 or p_day > 365 then raise exception 'bad_day' using errcode = '22023'; end if;
  -- 빈 배열에 [n] 을 바로 넣으면 시작 번호가 n 이 되므로, 1번부터 채워 새로 만든다
  update public.trips t set day_titles = coalesce((
      select array_agg(case when i = p_day + 1 then v_title else t.day_titles[i] end order by i)
        from generate_series(1, greatest(coalesce(array_upper(t.day_titles, 1), 0), p_day + 1)) i), '{}')
   where t.id = p_trip and t.removed_at is null and p_day <= t.end_date - t.start_date;
  get diagnostics v_n = row_count;
  return v_n > 0;
end $$;
revoke all on function public.set_day_title(uuid, integer, text) from public, anon;
grant execute on function public.set_day_title(uuid, integer, text) to authenticated;
