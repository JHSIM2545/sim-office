-- =============================================================================
-- AI 가상 오피스 · Supabase 스키마 (v2)
--   · 직원(office_agents) / 업무(office_tasks) / 공용 산출물(office_artifacts) / 활동 로그(office_events)
--   · 6인 조직도 시드: 피클 실장 · 클로드 대리 · 재미나이 대리 · GPT 사원 · 뮤즈 과장 · 버드 사원
--   · 모든 업무에 '공용 워크보드 실시간 진도 등록 필수(require_progress_report)' + 전달 상태(dispatch_status)
--   · 대체 배정(Fallback): backup_agents · off_duty(무료 한도 소진/퇴근) · fallback_reason(urgent|busy|quota_off)
--   · 기존 SIM-Phone-Assistant 테이블과 겹치지 않도록 모든 객체에 office_ 접두사 사용
--   · 실행: Supabase 대시보드 → SQL Editor 에 통째로 붙여넣기 (여러 번 실행해도 안전)
--   · 호출 주체
--       - 피클/쏘쿨 비서앱(anon 키) : 읽기 + 아래 RPC 함수 실행만 허용 (RLS로 직접 쓰기 차단)
--       - 클로드 대리 / 재미나이 대리 / GPT 사원 / 뮤즈 과장 / 버드 사원 : service_role 키 또는 같은 RPC
--       - 관리자(지사장님) : authenticated 로 읽기 (+ 아래 주석의 write 정책을 켜면 대시보드에서 직접 수정)
-- =============================================================================

create extension if not exists pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. 테이블
-- -----------------------------------------------------------------------------
create table if not exists public.office_agents (
  id              text primary key,                 -- 'pickle','claude','gemini','gpt','muse','bird','all' (에이닷올 주임)
  name            text not null,                    -- '피클 실장','클로드 대리','재미나이 대리','GPT 사원','뮤즈 과장','버드 사원'
  role            text not null,                    -- '실장','대리','대리','사원·알바','과장','사원'
  dept            text,
  color           text,
  integration     text,                             -- 'Claude / GitHub 연동', 'Gemini API / 웹훅', 'Mail / 웹훅' ...
  description     text,
  backup_agents   text[] not null default '{}',     -- 대체 배정(Fallback) 가능 AI id 배열
  off_duty        boolean not null default false,   -- true = 퇴근/무료 한도 소진 → 배정 시 backup_agents로 대체
  sort_order      int  not null default 0,
  status          text not null default 'idle'
                  check (status in ('idle','working','review','done')),
  current_task_id uuid,
  updated_at      timestamptz not null default now()
);

create table if not exists public.office_tasks (
  id                      uuid primary key default gen_random_uuid(),
  title                   text not null,
  description             text,
  assignee                text not null references public.office_agents(id) on delete restrict,
  parent_task_id          uuid references public.office_tasks(id) on delete set null,   -- 선행 업무(협업 체인)
  handoff_to              text references public.office_agents(id),                    -- 완료 시 결과를 넘길 후행 직원
  status                  text not null default 'queued'
                          check (status in ('queued','working','review','done','failed')),
  progress                int  not null default 0 check (progress between 0 and 100),
  priority                text not null default 'normal'
                          check (priority in ('low','normal','high','urgent')),
  needs_review            boolean not null default true,   -- true면 100%에서 'review'(보고·검수)로 멈춤
  -- ── 공용 워크보드 실시간 진도 등록 필수 요건 ──────────────────────────────
  require_progress_report boolean not null default true,   -- 해제 불가: 착수 · 25/50/75% · 완료 보고 필수
  last_report_at          timestamptz,                     -- 마지막 진도 보고 시각 (workboard '보고 대기' 판정)
  progress_reports        jsonb not null default '[]'::jsonb, -- [{at, pct, note}, ...]
  -- ── 지시 전달 브리지 상태 ────────────────────────────────────────────────
  dispatch_status         text not null default 'bridge_pending'
                          check (dispatch_status in ('dispatched','bridge_pending','failed')),
  dispatch_packet         jsonb,                           -- 표준 지시 패킷(JSON + 한국어 프롬프트)
  -- ── 대체 배정(Fallback) 기록 ─────────────────────────────────────────────
  fallback_from           text references public.office_agents(id),   -- 원 담당
  fallback_to             text references public.office_agents(id),   -- 대체 투입된 AI
  fallback_reason         text check (fallback_reason in ('urgent','busy','quota_off')),
  result_summary          text,                            -- 검수·완료 요약
  source                  text not null default 'secretary'
                          check (source in ('secretary','user','agent','external')),
  created_by              text not null default 'pickle',
  created_at              timestamptz not null default now(),
  started_at              timestamptz,
  review_since            timestamptz,                     -- 보고·검수 대기 시작 시각
  completed_at            timestamptz,
  updated_at              timestamptz not null default now()
);
create index if not exists office_tasks_assignee_status_idx on public.office_tasks (assignee, status);
create index if not exists office_tasks_parent_idx on public.office_tasks (parent_task_id);
create index if not exists office_tasks_created_idx on public.office_tasks (created_at desc);

-- v1 → v2 업그레이드(이미 office_tasks 가 있는 프로젝트에서도 안전하게 컬럼 추가)
alter table public.office_agents add column if not exists backup_agents text[] not null default '{}';
alter table public.office_agents add column if not exists off_duty boolean not null default false;
alter table public.office_tasks  add column if not exists require_progress_report boolean not null default true;
alter table public.office_tasks  add column if not exists last_report_at timestamptz;
alter table public.office_tasks  add column if not exists progress_reports jsonb not null default '[]'::jsonb;
alter table public.office_tasks  add column if not exists dispatch_status text not null default 'bridge_pending';
alter table public.office_tasks  add column if not exists dispatch_packet jsonb;
alter table public.office_tasks  add column if not exists fallback_from text;
alter table public.office_tasks  add column if not exists fallback_to text;
alter table public.office_tasks  add column if not exists fallback_reason text;

create table if not exists public.office_artifacts (
  id          uuid primary key default gen_random_uuid(),
  task_id     uuid references public.office_tasks(id) on delete cascade,
  agent_id    text references public.office_agents(id),
  title       text not null,
  kind        text not null default 'doc'
              check (kind in ('doc','image','data','audio','video','link','code')),
  url         text,                                -- Drive/Storage/배포 링크
  thumb_url   text,
  summary     text,
  payload     jsonb not null default '{}'::jsonb,  -- 차트 수치, 캡션, 파일 메타 등 자유 형식
  created_at  timestamptz not null default now()
);
create index if not exists office_artifacts_task_idx on public.office_artifacts (task_id);
create index if not exists office_artifacts_created_idx on public.office_artifacts (created_at desc);

create table if not exists public.office_events (
  id          bigint generated always as identity primary key,
  task_id     uuid references public.office_tasks(id) on delete set null,
  agent_id    text references public.office_agents(id),
  kind        text not null
              check (kind in ('assign','reassign','handoff','progress','review','approve','reject','done','artifact','comment','system')),
  message     text not null,
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index if not exists office_events_created_idx on public.office_events (created_at desc);

-- 보기 편한 뷰 (담당 직원 이름·선행 업무 제목·진도 보고 상태 포함)
create or replace view public.office_task_board as
select
  t.*,
  a.role as assignee_role,
  a.name as assignee_name,
  p.title as parent_title,
  p.assignee as parent_assignee,
  (t.require_progress_report and t.status in ('working','review')
     and coalesce(t.last_report_at, t.created_at) < now() - interval '30 seconds') as report_overdue
from public.office_tasks t
left join public.office_agents a on a.id = t.assignee
left join public.office_tasks  p on p.id = t.parent_task_id;

-- -----------------------------------------------------------------------------
-- 2. updated_at · 직원 상태 동기화 · 자동 이벤트 로그 트리거
-- -----------------------------------------------------------------------------
create or replace function public.office_touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

drop trigger if exists office_agents_touch on public.office_agents;
create trigger office_agents_touch before update on public.office_agents
  for each row execute function public.office_touch_updated_at();
drop trigger if exists office_tasks_touch on public.office_tasks;
create trigger office_tasks_touch before update on public.office_tasks
  for each row execute function public.office_touch_updated_at();

-- 직원의 화면 상태(idle/working/review/done)와 current_task_id 를 업무에서 다시 계산
create or replace function public.office_sync_agent(p_agent text)
returns void language sql security definer set search_path = public as $$
  update public.office_agents a
     set status = coalesce(
           (select case t.status when 'review' then 'review' else 'working' end
              from public.office_tasks t
             where t.assignee = a.id and t.status in ('working','review')
             order by t.updated_at desc limit 1),
           (select case when exists (select 1 from public.office_tasks t
                                      where t.assignee = a.id and t.status = 'done')
                        then 'done' else 'idle' end)),
         current_task_id = (select t.id from public.office_tasks t
                             where t.assignee = a.id and t.status in ('working','review')
                             order by t.updated_at desc limit 1)
   where a.id = p_agent;
$$;

-- 업무 변화 → 타임라인 이벤트 자동 기록 + 선행 완료 시 후행 자동 착수 + 직원 상태 동기화
create or replace function public.office_tasks_event_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into public.office_events (task_id, agent_id, kind, message)
    values (new.id, coalesce(new.created_by, 'pickle'), 'assign',
            format('새 업무 배정 — "%s" → %s · 워크보드 등록(진도 보고 필수)', left(new.title, 60),
                   coalesce((select name from public.office_agents where id = new.assignee), new.assignee)));
    if new.fallback_reason is not null then
      insert into public.office_events (task_id, agent_id, kind, message)
      values (new.id, 'pickle', 'reassign',
              format('⚠ 원 담당 %s 대신 %s 투입 (%s)',
                     coalesce((select name from public.office_agents where id = new.fallback_from), new.fallback_from),
                     coalesce((select name from public.office_agents where id = new.fallback_to), new.assignee),
                     new.fallback_reason));
    end if;
    if new.parent_task_id is not null then
      insert into public.office_events (task_id, agent_id, kind, message)
      values (new.id, 'pickle', 'handoff',
              format('협업 후속 업무 예약 — 선행: %s',
                     coalesce((select a.name
                                 from public.office_tasks pt
                                 join public.office_agents a on a.id = pt.assignee
                                where pt.id = new.parent_task_id), '선행 업무')));
    end if;
    perform public.office_sync_agent(new.assignee);
    return new;
  end if;

  -- UPDATE ---------------------------------------------------------------
  if new.assignee is distinct from old.assignee then
    insert into public.office_events (task_id, agent_id, kind, message)
    values (new.id, 'pickle', 'reassign',
            case when new.fallback_reason is not null
                 then format('⚠ 원 담당 %s 대신 %s 투입 (%s)',
                             coalesce((select name from public.office_agents where id = old.assignee), old.assignee),
                             coalesce((select name from public.office_agents where id = new.assignee), new.assignee),
                             new.fallback_reason)
                 else format('"%s" 담당을 %s → %s(으)로 즉시 재배당', left(new.title, 40),
                             coalesce((select name from public.office_agents where id = old.assignee), old.assignee),
                             coalesce((select name from public.office_agents where id = new.assignee), new.assignee))
            end);
    perform public.office_sync_agent(old.assignee);
  end if;

  if new.status is distinct from old.status then
    if new.status = 'working' then
      if old.status = 'queued' then
        insert into public.office_events (task_id, agent_id, kind, message)
        values (new.id, new.assignee, 'handoff',
                format('선행 결과 전달받아 "%s" 착수', left(new.title, 40)));
      end if;
    elsif new.status = 'review' then
      insert into public.office_events (task_id, agent_id, kind, message)
      values (new.id, new.assignee, 'review', format('"%s" 100%% 완료 — 보고·검수 요청', left(new.title, 40)));
    elsif new.status = 'done' then
      insert into public.office_events (task_id, agent_id, kind, message)
      values (new.id, new.assignee, 'done', format('"%s" 완료 — 산출물 공유', left(new.title, 40)));
      -- 선행 업무가 끝나면 대기 중인 후행 업무(협업 체인)가 자동으로 착수한다
      update public.office_tasks c
         set status = 'working',
             started_at = coalesce(c.started_at, now()),
             progress = case when c.progress > 0 and c.progress < 100 then c.progress else 0 end
       where c.parent_task_id = new.id and c.status = 'queued';
    elsif new.status = 'failed' then
      insert into public.office_events (task_id, agent_id, kind, message)
      values (new.id, new.assignee, 'reject', format('"%s" 반려 — 보완 재작업', left(new.title, 40)));
    end if;
  end if;

  perform public.office_sync_agent(new.assignee);
  if old.assignee is distinct from new.assignee then
    perform public.office_sync_agent(old.assignee);
  end if;
  return new;
end $$;

drop trigger if exists office_tasks_events on public.office_tasks;
create trigger office_tasks_events after insert or update on public.office_tasks
  for each row execute function public.office_tasks_event_log();

drop trigger if exists office_artifacts_event on public.office_artifacts;
create or replace function public.office_artifacts_event_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.office_events (task_id, agent_id, kind, message)
  values (new.task_id, coalesce(new.agent_id, 'pickle'), 'artifact',
          format('산출물 "%s" 공유', left(new.title, 50)));
  return new;
end $$;
create trigger office_artifacts_event after insert on public.office_artifacts
  for each row execute function public.office_artifacts_event_log();

-- -----------------------------------------------------------------------------
-- 3. 비서 라우팅 + 지시/재배당/진도/검수/산출물 RPC (anon 키로 호출 허용)
-- -----------------------------------------------------------------------------

-- 3-1. 한국어 명령 → 담당(직원) 체인 자동 추천 (문장에 먼저 나온 키워드 순, 최대 3개)
--     확정 조직도 기준:
--       뮤즈 과장     = 영업관리(일보·통계) · 영업전략 · 폰 앱 컨트롤(VD Remote)
--       재미나이 대리 = 문서작성 · 정보관리
--       GPT 사원      = 그림 그리기 등 알바업무(무료 한도)
--       클로드 대리   = 코딩 · 툴/앱 제작
--       버드 사원     = 메일관리 등
--       피클 실장     = 명령수행 · 업무분장 · 성과분석 · 대외 전화걸기 대행
--     예: '일일 영업일보 통계 분석해서 문서·이미지까지' → {muse, gemini, gpt}
--     예: '코딩 툴 만들어서 성과분석 보고'                → {claude, pickle}
create or replace function public.office_route(p_text text)
returns text[]
language plpgsql immutable as $$
declare
  t        text := lower(coalesce(p_text, ''));
  ids      text[] := array['all','muse','gemini','gpt','claude','bird','pickle'];
  pats     text[] := array[
    '에이닷|에이닷올|전화 ?대신|대신 ?걸|전화 ?걸|통화 ?녹음|녹음|회의록|증명서|정부 ?혜택|민원|ktx|기차표|열차표|예매',
    '일보|영업일보|통계|집계|영업전략|전략|실적|마감|추이|매출|영업관리|수주|해약|ta|쿠팡|후기|앱 ?컨트롤|vd ?remote|원격|폰|휴대폰|주문|결제|예약|알림',
    '문서|보고서|정보|db|데이터베이스|거래처|정보관리|입찰공고|공고|조사|리서치|업데이트|정리',
    '그림|이미지|일러스트|배경|현수막|슬로건|시안|알바|썸네일|포스터|로고|짤',
    '코딩|코드|게임|야구|빌드|버그|툴|웹툴|앱 제작|개발|기능 추가|자동화|스프라이트|모션',
    '메일|이메일|mail|받은편지|수신함|구독',
    '전화|통화|대행|성과분석|분장|모닝|브리핑|종합'
  ];
  i       int;
  kw      text;
  kpos    int;
  best_id text;
  best_at int;
  out_arr text[] := array[]::text[];
begin
  loop
    best_id := null;
    best_at := null;
    for i in 1..array_length(ids, 1) loop
      if ids[i] = any(out_arr) then continue; end if;
      for kw in select string_to_table(pats[i], '|') loop
        kpos := position(kw in t);
        if kpos > 0 and (best_at is null or kpos < best_at) then
          best_at := kpos;
          best_id := ids[i];
        end if;
      end loop;
    end loop;
    exit when best_id is null or coalesce(array_length(out_arr, 1), 0) >= 3;
    out_arr := array_append(out_arr, best_id);
  end loop;
  if coalesce(array_length(out_arr, 1), 0) = 0 then
    out_arr := array['pickle'];          -- 어디에도 안 걸리면 피클 실장이 접수
  end if;
  return out_arr;
end $$;

-- 3-2. 피클 실장 지시: 명령 문장 하나로 업무 1건(또는 협업 체인 N단계)을 만든다
--      · p_assignee 를 주면 자동 추천 대신 그 직원에게만 배정
--      · 원 담당이 퇴근(off_duty)이거나 p_urgent=true 인데 다른 진행 업무로 바쁘면 backup_agents로 자동 대체
create or replace function public.office_delegate(
  p_command     text,
  p_assignee    text default null,
  p_needs_review boolean default true,
  p_created_by  text default 'pickle',
  p_urgent      boolean default false
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  raw_chain text[];
  chain     text[];
  fb_from   text[];
  fb_to     text[];
  fb_reason text[];
  n         int;
  i         int;
  j         int;
  ag        public.office_agents;
  bk        text;
  cand      text;
  target    text;
  rsn       text;
  ffrom     text;
  fto       text;
  frsn      text;
  prev      uuid := null;
  tid       uuid;
  head_id   uuid;
  act       text;
  ids       jsonb := '[]'::jsonb;
  cmd       text := trim(coalesce(p_command, ''));
begin
  if cmd = '' then
    raise exception 'p_command is required';
  end if;

  if p_assignee is not null then
    raw_chain := array[p_assignee];
  else
    raw_chain := public.office_route(cmd);
  end if;
  raw_chain := raw_chain[1:3];
  chain := array[]::text[];
  fb_from := array[]::text[];
  fb_to := array[]::text[];
  fb_reason := array[]::text[];

  -- 대체 배정(Fallback): 퇴근(quota_off) · 급한 과부하(urgent) → backup_agents
  for i in 1..coalesce(array_length(raw_chain, 1), 0) loop
    cand := raw_chain[i]; target := cand; rsn := null;
    select * into ag from public.office_agents where id = cand;
    if found and ag.off_duty then
      select b into bk from unnest(ag.backup_agents) b
        join public.office_agents ba on ba.id = b and not ba.off_duty
       order by (select count(*) from public.office_tasks t where t.assignee = b and t.status in ('working','review')), b
       limit 1;
      if bk is not null then target := bk; rsn := 'quota_off'; end if;
    elsif found and coalesce(p_urgent, false)
          and exists (select 1 from public.office_tasks t where t.assignee = cand and t.status in ('working','review')) then
      select b into bk from unnest(ag.backup_agents) b
        join public.office_agents ba on ba.id = b and not ba.off_duty
       order by (select count(*) from public.office_tasks t where t.assignee = b and t.status in ('working','review')), b
       limit 1;
      if bk is not null then target := bk; rsn := 'urgent'; end if;
    end if;
    if rsn is not null then
      fb_from := fb_from || cand; fb_to := fb_to || target; fb_reason := fb_reason || rsn;
    end if;
    if not (target = any(chain)) then chain := chain || target; end if;
  end loop;
  n := coalesce(array_length(chain, 1), 0);

  for i in 1..n loop
    select * into ag from public.office_agents where id = chain[i];
    if not found then
      raise exception 'unknown agent: %', chain[i];
    end if;
    act := case chain[i]
             when 'pickle' then '명령 수행·성과분석·전화 대행'
             when 'claude' then '구현·툴 제작'
             when 'gemini' then '문서 작성·정보 정리'
             when 'gpt'    then '그림·알바 작업'
             when 'muse'   then '영업일보·통계 정리'
             when 'bird'   then '메일 분류·요약'
             when 'all'    then '전화 대신 걸기·통화 요약·회의록'
             else '요약·검수'
           end;

    ffrom := null; fto := null; frsn := null;
    for j in 1..coalesce(array_length(fb_to, 1), 0) loop
      if fb_to[j] = chain[i] then ffrom := fb_from[j]; fto := fb_to[j]; frsn := fb_reason[j]; exit; end if;
    end loop;

    insert into public.office_tasks
      (title, description, assignee, parent_task_id, handoff_to, status,
       progress, needs_review, source, created_by, started_at,
       require_progress_report, dispatch_status, last_report_at, progress_reports,
       fallback_from, fallback_to, fallback_reason)
    values
      (case when i = 1 then left(cmd, 80) else act || ' · ' || left(cmd, 40) end,
       case when i = 1 then '피클 실장 자동 배정 — ' || array_to_string(chain, ' → ')
            else '선행 결과를 이어받아 ' || ag.name || ' 산출물 제작' end,
       chain[i],
       prev,
       case when i < n then chain[i + 1] else null end,
       case when prev is null then 'working' else 'queued' end,
       0,
       coalesce(p_needs_review, true),
       'secretary',
       coalesce(p_created_by, 'pickle'),
       case when prev is null then now() else null end,
       true,
       'bridge_pending',
       now(),
       jsonb_build_array(jsonb_build_object('at', now(), 'pct', 0, 'note', '지시 접수 · 워크보드 등록')),
       ffrom, fto, frsn)
    returning id into tid;

    if i = 1 then head_id := tid; end if;
    ids := ids || to_jsonb(tid::text);
    prev := tid;
  end loop;

  return jsonb_build_object(
    'ok', true, 'command', cmd, 'chain', to_jsonb(chain), 'task_ids', ids, 'head_task_id', head_id,
    'fallback', jsonb_build_object('from', to_jsonb(fb_from), 'to', to_jsonb(fb_to), 'reason', to_jsonb(fb_reason))
  );
end $$;

-- 3-3. 재배당 (+대체 투입) — 진행/대기/검수 중인 업무의 담당을 즉시 변경
--      p_fallback_reason: 'urgent' | 'busy' | 'quota_off' (원 담당이 퇴근·과부하라 backup으로 대체한 경우)
create or replace function public.office_reassign_task(
  p_task_id uuid,
  p_to      text,
  p_by      text default 'pickle',
  p_fallback_reason text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.office_tasks;
  old_assignee text;
begin
  select * into t from public.office_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found: %', p_task_id; end if;
  if t.status = 'done' then raise exception '완료된 업무는 재배당할 수 없습니다'; end if;
  if not exists (select 1 from public.office_agents where id = p_to) then raise exception 'unknown agent: %', p_to; end if;
  if p_fallback_reason is not null and p_fallback_reason not in ('urgent','busy','quota_off') then
    raise exception 'invalid fallback reason: %', p_fallback_reason;
  end if;
  old_assignee := t.assignee;

  update public.office_tasks t
     set assignee = p_to,
         fallback_from   = case when p_fallback_reason is not null then old_assignee else fallback_from end,
         fallback_to     = case when p_fallback_reason is not null then p_to else fallback_to end,
         fallback_reason = coalesce(p_fallback_reason, fallback_reason),
         status = case when t.status = 'queued'
                        and (t.parent_task_id is null
                             or exists (select 1 from public.office_tasks p where p.id = t.parent_task_id and p.status = 'done'))
                       then 'working' else t.status end,
         started_at = case when t.status = 'queued'
                            and (t.parent_task_id is null
                                 or exists (select 1 from public.office_tasks p where p.id = t.parent_task_id and p.status = 'done'))
                           then coalesce(t.started_at, now()) else t.started_at end
   where t.id = p_task_id;

  return (select to_jsonb(x) from public.office_tasks x where x.id = p_task_id);
end $$;

-- 3-4. 진도 보고 (외부 AI/에이전트가 주기적으로 호출) — 필수 요건!
--      p_status: 'working' | 'review' (완료는 office_approve_task 권장)
--      호출 시 last_report_at · progress_reports 가 자동 갱신된다.
create or replace function public.office_update_progress(
  p_task_id  uuid,
  p_progress int,
  p_status   text default 'working',
  p_note     text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t public.office_tasks;
begin
  select * into t from public.office_tasks where id = p_task_id for update;
  if not found then raise exception 'task not found: %', p_task_id; end if;

  update public.office_tasks
     set progress = greatest(0, least(100, coalesce(p_progress, progress))),
         status = case when p_status in ('working','review') then p_status else status end,
         started_at = coalesce(started_at, now()),
         review_since = case when p_status = 'review' then now() else review_since end,
         last_report_at = now(),
         progress_reports = progress_reports || jsonb_build_array(
             jsonb_build_object('at', now(), 'pct', greatest(0, least(100, coalesce(p_progress, progress))),
                                'note', coalesce(nullif(trim(p_note), ''), '진도 보고')))
   where id = p_task_id;

  if p_note is not null and length(trim(p_note)) > 0 then
    insert into public.office_events (task_id, agent_id, kind, message)
    values (p_task_id, t.assignee, 'progress', left(p_note, 200));
  end if;

  return (select to_jsonb(x) from public.office_tasks x where x.id = p_task_id);
end $$;

-- 3-5. 검수 승인 → 완료 (트리거가 후행 업무 자동 착수까지 처리)
create or replace function public.office_approve_task(
  p_task_id uuid,
  p_summary text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.office_tasks
     set status = 'done',
         progress = 100,
         completed_at = now(),
         last_report_at = now(),
         progress_reports = progress_reports || jsonb_build_array(jsonb_build_object('at', now(), 'pct', 100, 'note', '완료 승인 · 워크보드 등록')),
         result_summary = coalesce(p_summary, result_summary)
   where id = p_task_id and status in ('review','working');
  if not found then raise exception '검수 대기 중인 업무가 아닙니다: %', p_task_id; end if;

  insert into public.office_events (task_id, agent_id, kind, message)
  values (p_task_id, 'pickle', 'approve', '피클 실장 검수 승인 — 완료');

  return (select to_jsonb(x) from public.office_tasks x where x.id = p_task_id);
end $$;

-- 3-6. 검수 반려 → 보완 재작업 (기본 60%부터)
create or replace function public.office_reject_task(
  p_task_id  uuid,
  p_progress int default 60,
  p_note     text default null
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.office_tasks
     set status = 'working',
         progress = greatest(0, least(99, coalesce(p_progress, 60))),
         review_since = null,
         last_report_at = now(),
         result_summary = coalesce(p_note, result_summary)
   where id = p_task_id and status = 'review';
  if not found then raise exception '검수 대기 중인 업무가 아닙니다: %', p_task_id; end if;
  return (select to_jsonb(x) from public.office_tasks x where x.id = p_task_id);
end $$;

-- 3-7. 공용 작업공간/워크보드에 산출물 공유
create or replace function public.office_share_artifact(
  p_task_id  uuid,
  p_agent_id text,
  p_title    text,
  p_kind     text,
  p_url      text  default null,
  p_summary  text  default null,
  p_payload  jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a public.office_artifacts;
begin
  insert into public.office_artifacts (task_id, agent_id, title, kind, url, summary, payload)
  values (p_task_id, p_agent_id, p_title, p_kind, p_url, p_summary, coalesce(p_payload, '{}'::jsonb))
  returning * into a;
  return to_jsonb(a);
end $$;

-- 3-8. 퇴근/무료 한도 소진 토글 (예: GPT 사원 무료 한도 소진 → 퇴근)
create or replace function public.office_set_off_duty(
  p_agent_id text,
  p_off      boolean
) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.office_agents where id = p_agent_id) then
    raise exception 'unknown agent: %', p_agent_id;
  end if;
  update public.office_agents set off_duty = coalesce(p_off, true) where id = p_agent_id;
  insert into public.office_events (agent_id, kind, message)
  values (p_agent_id, 'comment',
          (select name from public.office_agents where id = p_agent_id) ||
          case when coalesce(p_off, true) then ' 퇴근(무료 한도 소진) — 업무는 backup_agents로 대체 배정' else ' 출근 — 업무 복귀' end);
  return jsonb_build_object('ok', true, 'id', p_agent_id, 'off_duty', coalesce(p_off, true));
end $$;

-- 함수 실행 권한 (anon 키로 피클/비서앱이 바로 호출)
grant execute on function public.office_route(text) to anon, authenticated, service_role;
grant execute on function public.office_delegate(text, text, boolean, text, boolean) to anon, authenticated, service_role;
grant execute on function public.office_reassign_task(uuid, text, text, text) to anon, authenticated, service_role;
grant execute on function public.office_update_progress(uuid, int, text, text) to anon, authenticated, service_role;
grant execute on function public.office_approve_task(uuid, text) to anon, authenticated, service_role;
grant execute on function public.office_reject_task(uuid, int, text) to anon, authenticated, service_role;
grant execute on function public.office_share_artifact(uuid, text, text, text, text, text, jsonb) to anon, authenticated, service_role;
grant execute on function public.office_set_off_duty(text, boolean) to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 4. RLS (행 수준 보안)
--    · 읽기: anon / authenticated 허용
--    · 직접 쓰기: service_role(외부 AI 백엔드)만. anon/authenticated 는 위 RPC 로만 쓴다.
-- -----------------------------------------------------------------------------
alter table public.office_agents    enable row level security;
alter table public.office_tasks     enable row level security;
alter table public.office_artifacts enable row level security;
alter table public.office_events    enable row level security;

drop policy if exists office_agents_read    on public.office_agents;
drop policy if exists office_tasks_read     on public.office_tasks;
drop policy if exists office_artifacts_read on public.office_artifacts;
drop policy if exists office_events_read    on public.office_events;

create policy office_agents_read    on public.office_agents    for select to anon, authenticated using (true);
create policy office_tasks_read     on public.office_tasks     for select to anon, authenticated using (true);
create policy office_artifacts_read on public.office_artifacts for select to anon, authenticated using (true);
create policy office_events_read    on public.office_events    for select to anon, authenticated using (true);

-- (선택) 로그인한 지사장님 계정만 대시보드에서 직접 수정 허용
-- drop policy if exists office_tasks_write on public.office_tasks;
-- create policy office_tasks_write on public.office_tasks for all to authenticated
--   using ((auth.jwt() ->> 'email') = '<owner-email>')
--   with check ((auth.jwt() ->> 'email') = '<owner-email>');

-- 뷰 권한
grant select on public.office_task_board to anon, authenticated, service_role;

-- -----------------------------------------------------------------------------
-- 5. Realtime (실시간 구독: workboard.html · office-live 채널)
-- -----------------------------------------------------------------------------
alter table public.office_tasks     replica identity full;
alter table public.office_agents    replica identity full;
alter table public.office_artifacts replica identity full;
alter table public.office_events    replica identity full;

do $$
begin
  alter publication supabase_realtime add table
    public.office_agents, public.office_tasks, public.office_artifacts, public.office_events;
exception
  when duplicate_object then null;   -- 이미 등록됨
  when others then raise notice 'realtime 등록 확인 필요: %', sqlerrm;
end $$;

-- -----------------------------------------------------------------------------
-- 6. 확정 조직도 6인 시드 (backup_agents · off_duty 포함)
-- -----------------------------------------------------------------------------
insert into public.office_agents (id, name, role, dept, color, integration, description, backup_agents, off_duty, sort_order, status)
values
  ('pickle', '피클 실장',     '실장',     '비서실',     '#0ea472', '피클/쏘쿨 비서앱',            '명령수행 · 업무분장 · 성과분석 · 대외 전화걸기 대행',            array['gemini','claude'], false, 0, 'idle'),
  ('claude', '클로드 대리',   '대리',     '개발팀',     '#e05a12', 'Claude / GitHub 연동',        '코딩 · 툴/앱 제작',                                              array['gemini','gpt'],    false, 1, 'idle'),
  ('gemini', '재미나이 대리', '대리',     '문서·정보팀', '#6366f1', 'Gemini API / 웹훅',           '문서작성 · 정보관리',                                            array['bird','gpt'],      false, 2, 'idle'),
  ('gpt',    'GPT 사원',      '사원·알바', '알바팀',     '#0d9488', 'ChatGPT / 웹훅 (무료 한도)',   '그림 그리기 등 알바업무 · ChatGPT 무료 한도만 사용',              array['muse','gemini'],   false, 3, 'idle'),
  ('muse',   '뮤즈 과장',     '과장',     '영업관리팀', '#c026d3', 'Muse / VD Remote 채널',        '영업관리(일보·통계) · 영업전략 · 폰 앱 컨트롤(VD Remote)',        array['gemini','bird'],   false, 4, 'idle'),
  ('bird',   '버드 사원',     '사원',     '메일·운영팀', '#0284c7', 'Mail / 웹훅',                 '메일관리 등',                                                    array['gemini','pickle'], false, 5, 'idle'),
  ('all',    '에이닷올 주임', '주임',     '통화·민원팀', '#4338ca', 'SKT 에이닷올 (A.ll) · 전화/문자', '지사장님 본인 번호 전화 대신 걸기 · 통화 녹음/AI 요약 & 회의록 · 공공 증명서 79종/정부 혜택 · KTX 예매', array['pickle','gemini'], false, 6, 'idle')
on conflict (id) do update
  set name = excluded.name, role = excluded.role, dept = excluded.dept, color = excluded.color,
      integration = excluded.integration, description = excluded.description,
      backup_agents = excluded.backup_agents, sort_order = excluded.sort_order;

-- -----------------------------------------------------------------------------
-- 7. 확인용 샘플 + 외부 AI 필수 진도 등록 지침 프롬프트 템플릿
-- -----------------------------------------------------------------------------
-- select public.office_route('일일 영업일보 통계 분석해서 문서·이미지까지');  -- {muse,gemini,gpt}
-- select public.office_route('코딩 툴 만들어서 성과분석 보고');              -- {claude,pickle}
-- select public.office_delegate('일일 영업일보 통계 분석해서 문서·이미지까지'); -- 체인 3건 + fallback 정보
-- select id, title, assignee, status, progress, require_progress_report, dispatch_status, last_report_at, fallback_reason
--   from public.office_task_board order by created_at desc;
-- select kind, agent_id, message, created_at from public.office_events order by created_at desc limit 20;
--
-- ▣ 외부 AI(클로드·재미나이·GPT·뮤즈·버드)에게 지시할 때 함께 넘기는 필수 프롬프트 템플릿
-- -----------------------------------------------------------------------------
-- [업무 지시] {제목}
-- · 담당: {AI 이름} · 지시자: 피클 실장
-- · task_id: {uuid}
--
-- ■ 필수 요건 — 공용 워크보드 실시간 진도 등록 (해제 불가)
-- 1) 착수 즉시: POST /rest/v1/rpc/office_update_progress
--      {"p_task_id":"{uuid}","p_progress":0,"p_status":"working","p_note":"착수"}
-- 2) 25% · 50% · 75% 도달 시마다 같은 RPC로 진도 보고 (last_report_at 자동 갱신)
-- 3) 100% 완료: {"p_task_id":"{uuid}","p_progress":100,"p_status":"review","p_note":"완료 — 검수 요청"}
-- 4) 산출물: POST /rest/v1/rpc/office_share_artifact {p_task_id, p_agent_id, p_title, p_kind, p_url, p_summary}
-- 5) 워크보드: workboard.html · localStorage 'ai-office-real-v1' · BroadcastChannel 'ai-office-sync-real'
--    (보고 30초 이상 없으면 office_task_board.report_overdue = true → '보고 대기' 표시)
--
-- ▣ 대체 배정(Fallback) 기록 예시 — fallback_reason ∈ {urgent, busy, quota_off}
--   · quota_off : GPT 사원이 ChatGPT 무료 한도 소진으로 퇴근(off_duty) → 뮤즈 과장에게 그림 업무 대체 투입
--   · busy      : 원 담당이 이미 진행·검수 업무로 과부하 → backup_agents 중 한 명에게 대체 투입
--   · urgent    : 급한 업무라 대체 AI에 즉시 투입 (p_urgent = true 또는 office_reassign_task(..., 'urgent'))
