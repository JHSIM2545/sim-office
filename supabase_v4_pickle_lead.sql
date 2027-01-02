-- =============================================================================
-- SIM Office v4 「피클 대장판」 — Supabase 패치 (2027-01-02)
--   실행 : Supabase 대시보드(SIM-Phone-Assistant, rgamgjdnhunzzwzsbnbs) → SQL Editor → 전체 붙여넣기 → Run
--   몇 번을 실행해도 안전(idempotent)하다.
--
--   ① office_messages.msg_type 제약에 'result' · 'error' 추가 (취합 보드가 결과/오류 응답도 묶는다)
--   ② office_send_message : sender·recipients 허용 목록에 7번째 직원 'all'(에이닷올 주임) 추가,
--                           msg_type 에 'result' · 'error' 추가
--   ③ office_register_direct_task : agent 허용 목록에 'all' 추가
--   ④ room_notes (규칙 노트) 테이블 + RLS(읽기 공개 · 쓰기는 body 만 insert) + Realtime 등록
--
--   ※ 이 파일을 적용하지 않아도 SIM Office v4 화면은 뜨고, office_messages/office_presence
--     실시간 구독·지시 전송(boss → 6인)·취합 보드는 그대로 동작한다.
--     다만 '에이닷올 주임(@에이닷올)'은 수신 허용 목록에 들어가기 전까지 피클 대장 경유로 전달되고,
--     room_notes 는 기기 localStorage 에만 저장된다.
-- =============================================================================

-- ① msg_type 제약 확장 ---------------------------------------------------------
alter table public.office_messages drop constraint if exists office_messages_msg_type_check;
alter table public.office_messages add constraint office_messages_msg_type_check
  check (msg_type in ('order','progress','file_arrived','report','chat','handoff','alert','ack','result','error'));

-- ② office_send_message (허용 목록 확장) ------------------------------------------
-- 2-1. 메시지 전송 → 삽입된 row(public.office_messages) 반환
create or replace function public.office_send_message(
  p_channel                 text,
  p_sender                  text,
  p_recipients              text[],
  p_msg_type                text,
  p_body                    text,
  p_title                   text    default null,
  p_task_id                 text    default null,
  p_drive_file_id           text    default null,
  p_drive_url               text    default null,
  p_metadata                jsonb   default '{}'::jsonb,
  p_require_progress_report boolean default false,
  p_origin                  text    default 'office_direct'
) returns public.office_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_allowed_sender text[] := array['boss','pickle','claude','gemini','gpt','muse','bird','all','system'];
  v_allowed_types  text[] := array['order','progress','file_arrived','report','chat','handoff','alert','ack','result','error'];
  v_allowed_people text[] := array['boss','pickle','claude','gemini','gpt','muse','bird','all','system'];
  v_allowed_origin text[] := array['office_direct','office_indirect','direct_app','shared_store','autonomous'];
  v_channel        text   := coalesce(nullif(btrim(coalesce(p_channel, '')), ''), 'all');
  v_msg_type       text   := btrim(coalesce(p_msg_type, ''));
  v_body           text   := btrim(coalesce(p_body, ''));
  v_origin         text   := coalesce(nullif(btrim(coalesce(p_origin, '')), ''), 'office_direct');
  v_item           text;
  v_recipients     text[] := '{}'::text[];
  v_row            public.office_messages;
begin
  if p_sender is null or not (p_sender = any(v_allowed_sender)) then
    raise exception 'office_send_message: unknown sender %', coalesce(p_sender, '(null)')
      using errcode = '22023';
  end if;
  if not (v_msg_type = any(v_allowed_types)) then
    raise exception 'office_send_message: invalid msg_type % (allowed: %)',
      coalesce(p_msg_type, '(null)'), array_to_string(v_allowed_types, ', ')
      using errcode = '22023';
  end if;
  if not (v_origin = any(v_allowed_origin)) then
    raise exception 'office_send_message: invalid origin % (allowed: %)',
      coalesce(p_origin, '(null)'), array_to_string(v_allowed_origin, ', ')
      using errcode = '22023';
  end if;
  if v_body = '' then
    raise exception 'office_send_message: p_body is required' using errcode = '22023';
  end if;

  -- recipients 정규화: 공백·빈 값 제거 + 중복 제거 + 알 수 없는 이름 거부
  foreach v_item in array coalesce(p_recipients, '{}'::text[]) loop
    v_item := btrim(coalesce(v_item, ''));
    if v_item = '' or (v_item = any(v_recipients)) then
      continue;
    end if;
    if not (v_item = any(v_allowed_people)) then
      raise exception 'office_send_message: unknown recipient %', v_item using errcode = '22023';
    end if;
    v_recipients := array_append(v_recipients, v_item);
  end loop;

  if v_channel like 'dm:%' and coalesce(array_length(v_recipients, 1), 0) = 0 then
    raise exception 'office_send_message: dm 채널은 p_recipients 가 필요합니다' using errcode = '22023';
  end if;

  insert into public.office_messages
    (channel, sender, recipients, msg_type, origin, title, body,
     task_id, drive_file_id, drive_url, metadata, require_progress_report)
  values
    (v_channel, p_sender, v_recipients, v_msg_type, v_origin,
     nullif(btrim(coalesce(p_title, '')), ''), v_body,
     nullif(btrim(coalesce(p_task_id, '')), ''),
     nullif(btrim(coalesce(p_drive_file_id, '')), ''),
     nullif(btrim(coalesce(p_drive_url, '')), ''),
     coalesce(p_metadata, '{}'::jsonb),
     coalesce(p_require_progress_report, false))
  returning * into v_row;

  return v_row;
end $$;

comment on function public.office_send_message(text, text, text[], text, text, text, text, text, text, jsonb, boolean, text) is
  'AI 오피스 메시지 전송. 삽입된 office_messages row 반환. recipients ''{}'' 이면 채널 전체. p_origin 으로 명령 출처 기록.';

-- ③ office_register_direct_task (허용 목록에 all 추가) -----------------------------
-- 2-5. 외부 앱 직접 명령 체크인 → office_messages row 반환
--   지사장님이 AI 오피스를 거치지 않고 클로드·제미나이·뮤즈·버드 등 외부 AI 앱에
--   직접 명령을 내렸을 때, 그 AI가 이 함수를 한 번 호출해 오피스에 등록한다.
--     · office_messages : channel 'all' · sender 'boss' · recipients {p_agent_id}
--                         msg_type 'order' · origin 'direct_app' · require_progress_report true
--     · office_presence : 해당 AI 를 status 'working' · last_origin 'direct_app' ·
--                         current_note = 제목 · current_task_id = p_task_id(없으면 유지)
--   → 'all' 채널에 올라가므로 피클 실장과 모든 AI 가 미읽음으로 받아 파악한다.
create or replace function public.office_register_direct_task(
  p_agent_id text,
  p_title    text,
  p_body     text,
  p_task_id  text  default null,
  p_metadata jsonb default '{}'::jsonb
) returns public.office_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  v_agent text := btrim(coalesce(p_agent_id, ''));
  v_agents text[] := array['pickle','claude','gemini','gpt','muse','bird','all'];
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := btrim(coalesce(p_body, ''));
  v_meta  jsonb;
  v_row   public.office_messages;
begin
  if v_agent = '' or not (v_agent = any(v_agents)) then
    raise exception 'office_register_direct_task: unknown agent_id % (allowed: %)',
      coalesce(p_agent_id, '(null)'), array_to_string(v_agents, ', ')
      using errcode = '22023';
  end if;
  if v_title = '' then
    raise exception 'office_register_direct_task: p_title is required' using errcode = '22023';
  end if;
  if v_body = '' then
    v_body := v_title;
  end if;

  v_meta := coalesce(p_metadata, '{}'::jsonb)
            || jsonb_build_object('checkin_agent', v_agent, 'checkin_via', 'office_register_direct_task');

  -- 1) 전체 브로드캐스트 명령 등록 (피클 실장 포함 전원이 미읽음으로 받는다)
  v_row := public.office_send_message(
    p_channel                 => 'all',
    p_sender                  => 'boss',
    p_recipients              => array[v_agent],
    p_msg_type                => 'order',
    p_body                    => v_body,
    p_title                   => v_title,
    p_task_id                 => p_task_id,
    p_metadata                => v_meta,
    p_require_progress_report => true,
    p_origin                  => 'direct_app'
  );

  -- 2) 내 접속 상태를 'working' 으로 (하트비트 재사용)
  perform public.office_heartbeat(v_agent, 'working', p_task_id, left(v_title, 200));
  update public.office_presence
     set last_origin = 'direct_app', updated_at = now()
   where agent_id = v_agent;

  return v_row;
end $$;

comment on function public.office_register_direct_task(text, text, text, text, jsonb) is
  '외부 AI 앱에서 지사장님이 직접 내린 명령 체크인 — all 채널 order(direct_app) 등록 + 해당 AI presence working/last_origin direct_app.';

-- ④ room_notes — 규칙 노트 (로컬 저장 + Supabase 동기화) ---------------------------
create table if not exists public.room_notes (
  id         bigint generated always as identity primary key,
  body       text not null,
  author     text not null default 'boss',
  created_at timestamptz not null default now()
);

alter table public.room_notes enable row level security;

drop policy if exists room_notes_read on public.room_notes;
create policy room_notes_read on public.room_notes
  for select to anon, authenticated using (true);

-- anon 은 '규칙 노트 한 줄 추가'만 할 수 있다 (수정·삭제 정책 없음)
drop policy if exists room_notes_insert on public.room_notes;
create policy room_notes_insert on public.room_notes
  for insert to anon, authenticated with check (char_length(btrim(body)) between 1 and 2000);

grant select, insert on public.room_notes to anon, authenticated;
grant usage, select on all sequences in schema public to anon, authenticated;

alter table public.room_notes replica identity full;
do $$
begin
  begin
    execute 'alter publication supabase_realtime add table public.room_notes';
  exception when duplicate_object then null;
  end;
end $$;

comment on table public.room_notes is
  'SIM Office 규칙 노트 — 지사장님이 "@ 없이" 말한 상시 규칙("앞으로 …")을 피클 대장이 참고하도록 적어 두는 노트.';

-- 확인용
-- select msg_type, count(*) from public.office_messages group by 1 order by 1;
-- select * from public.room_notes order by created_at desc limit 5;
