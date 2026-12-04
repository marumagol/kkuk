/*
  0062 여행 메모 (2026-12-04 마루님 "일정과 분리된 메모칸")
  - trip_notes : 날짜, 일정, 도장과 상관없는 단순 메모. 제목(맛집, 가보고 싶은 곳 같은 묶음) + 자유 글 (링크는 글 안에 그대로)
  - 보기 : 함께하는 사람 모두 / 쓰기 : 호스트, 편집 가능 (준비 탭 체크리스트와 같은 규칙)
  - 삭제는 removed_at. 여행이 완전히 지워지면 같이 지워진다
*/
create table if not exists public.trip_notes (
  id          uuid primary key default gen_random_uuid(),
  trip_id     uuid not null references public.trips(id) on delete cascade,
  title       text not null check (title = btrim(title) and char_length(title) between 1 and 40),
  body        text not null default '' check (char_length(body) <= 3000),
  sort_order  integer not null default 0,
  created_by  uuid default auth.uid() references auth.users(id) on delete set null,
  updated_by  uuid default auth.uid() references auth.users(id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  removed_at  timestamptz
);
create index if not exists trip_notes_trip on public.trip_notes (trip_id, sort_order) where removed_at is null;
create index if not exists trip_notes_created_by_idx on public.trip_notes (created_by);
create index if not exists trip_notes_updated_by_idx on public.trip_notes (updated_by);

create or replace function private.trip_notes_before_update() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.id := old.id; new.trip_id := old.trip_id; new.created_by := old.created_by; new.created_at := old.created_at;
  new.updated_at := now(); new.updated_by := (select auth.uid());
  return new;
end $$;
drop trigger if exists trip_notes_before_update on public.trip_notes;
create trigger trip_notes_before_update before update on public.trip_notes
  for each row execute function private.trip_notes_before_update();

alter table public.trip_notes enable row level security;
revoke all on public.trip_notes from anon, authenticated;
grant select, insert, update on public.trip_notes to authenticated;

create policy trip_notes_select on public.trip_notes for select to authenticated using (private.can_view_trip(trip_id));
create policy trip_notes_insert on public.trip_notes for insert to authenticated
  with check (private.can_edit_trip(trip_id) and created_by = (select auth.uid()));
create policy trip_notes_update on public.trip_notes for update to authenticated
  using (private.can_edit_trip(trip_id)) with check (private.can_edit_trip(trip_id));
