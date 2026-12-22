/*
  0063 일본 출발 전 고치기 (2026-12-22 마루님 "5가지 모두 고치기")
  - 도장 도시 추가 : 비에이, 노보리베츠. 노보리베츠는 역과 온천 마을 사이를 가운데로 둔다 (반경 30km 안에 둘 다 들어감)
  - refill_coords : 좌표가 비었을 때뿐 아니라 20일이 지났을 때도 새 값으로 바꿀 수 있게
    (30일에 비워지기 전에 미리 다시 받아, 여행 중 지도에서 장소가 빠지지 않게. 받아 둔 지 20일이 안 된 좌표는 그대로 못 바꿈)
*/
insert into public.cities (country_code, name, lat, lng, radius_km) values
  ('JP', '비에이', 43.59, 142.47, 30),
  ('JP', '노보리베츠', 42.46, 141.17, 30)
on conflict (country_code, name) do nothing;

create or replace function public.refill_coords(p_kind text, p_id uuid, p_place text, p_lat double precision, p_lng double precision) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare v_trip uuid;
begin
  if p_lat is null or p_lng is null or p_lat not between -90 and 90 or p_lng not between -180 and 180 then return false; end if;
  if p_kind = 'item' then
    select trip_id into v_trip from public.itinerary_items where id = p_id and google_place_id = p_place and (lat is null or coords_at < now() - interval '20 days');
    if v_trip is null or not private.can_view_trip(v_trip) then return false; end if;
    update public.itinerary_items set lat = p_lat, lng = p_lng, coords_at = now() where id = p_id;
  elsif p_kind = 'city' then
    select trip_id into v_trip from public.trip_cities where id = p_id and google_place_id = p_place and (lat is null or coords_at < now() - interval '20 days');
    if v_trip is null or not private.can_view_trip(v_trip) then return false; end if;
    update public.trip_cities set lat = p_lat, lng = p_lng, coords_at = now() where id = p_id;
  else
    return false;
  end if;
  return true;
end $$;
revoke all on function public.refill_coords(text, uuid, text, double precision, double precision) from public, anon;
grant execute on function public.refill_coords(text, uuid, text, double precision, double precision) to authenticated;
