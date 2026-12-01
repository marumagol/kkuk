-- 트립추얼 일정 시간 알림, 도장 받기 알림 검사 (0061). 전부 되돌림 (마지막에 예외)
do $t$
declare a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); tid uuid; r text := ''; n int; x record; today date := (now() at time zone 'Asia/Seoul')::date;
begin
  insert into auth.users (id, instance_id, aud, role, email) values
    (a, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-a@example.com'),
    (b, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'rm-b@example.com');
  insert into public.profiles (user_id, display_name) values (a, '가'), (b, '나');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  set local role authenticated;
  tid := public.create_trip('알림', today, today + 1, 'Asia/Seoul', '[{"name":"서울","country_code":"KR"}]');
  perform public.save_push_subscription('https://push.example/rm-a', 'p', 'x');
  insert into public.itinerary_items (trip_id, day_index, title, category, start_time) values
    (tid, 0, '온천', 'stay', ((now() at time zone 'Asia/Seoul') + interval '25 minutes')::time),
    (tid, 0, '시간없음', 'sight', null),
    (tid, 0, '메모', 'memo', ((now() at time zone 'Asia/Seoul') + interval '25 minutes')::time),
    (tid, 0, '경복궁', 'sight', ((now() at time zone 'Asia/Seoul') - interval '15 minutes')::time);
  -- 1. 화면에서 보내기 함수, 발송 목록 함수는 못 부름
  begin perform private.send_trip_reminders(); r := r || '1 FAIL send callable | ';
  exception when others then r := r || '1 send blocked | '; end;
  begin perform public.push_take_pending(); r := r || '1b FAIL take callable | ';
  exception when others then r := r || '1b take blocked | '; end;
  -- 2. 끌 수 있는 종류에 remind, nudge. 이상한 값은 막힘
  insert into public.push_prefs (off_kinds) values (array['nudge']);
  update public.push_prefs set off_kinds = '{}';
  begin update public.push_prefs set off_kinds = array['bad']; r := r || '2 FAIL bad kind | ';
  exception when others then r := r || '2 bad kind blocked | '; end;
  -- 3. 다른 사람 여행의 도장 대상은 못 봄
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.trip_stamp_targets(tid); r := r || '3 FAIL other trip | ';
  exception when others then r := r || '3 other trip blocked | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.trip_stamp_targets(tid) t where not t.got; r := r || '3b my targets not got=' || n || ' | ';
  reset role;
  -- 4. 보내기 : remind 1(온천, 메모와 시간없음 제외) + nudge 1(경복궁). 다시 불러도 0
  n := private.send_trip_reminders(); r := r || '4 made=' || n || ' | ';
  n := private.send_trip_reminders(); r := r || '4b again=' || n || ' | ';
  set local role service_role;
  for x in select p.body, p.url from public.push_take_pending() p where p.endpoint = 'https://push.example/rm-a' loop
    r := r || '5 ' || x.body || ' -> ' || x.url || ' | ';
  end loop;
  reset role;
  -- 6. 끄면 안 만듦
  delete from public.notifications where trip_id = tid;
  update public.push_prefs set off_kinds = array['remind', 'nudge'] where user_id = a;
  n := private.send_trip_reminders(); r := r || '6 off made=' || n || ' | ';
  r := r || '7 cron=' || (select count(*) from cron.job where jobname = 'kkuk-trip-reminders');
  raise exception 'RESULTS(rolled back): %', r;
end $t$;
