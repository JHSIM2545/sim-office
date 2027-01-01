#!/usr/bin/env python3
"""SIM Office — 실데이터 전용(Real-Data-Only) 전환 검증.

검증 항목
  1) 깨끗한 브라우저: 가짜 데모 업무·산출물·활동 로그 0건 (초기 tasks=[] artifacts=[] events=[])
  2) 10초 대기 후: 자율 생활 모션(위치 이동)은 살아 있고, 가짜 업무·가짜 진도·가짜 산출물은 0건 유지
  3) 옛 데모 캐시(ai-office-v2-state)·새 키에 남은 데모 ID(t-…, art-seed-…) 자동 폐기
  4) Work Board: 7인 캐릭터 '대기 중' · 업무 칸 '등록된 실제 업무 없음'
  5) Drive 자료실 모달: 실제 파일(README.md + skills 7종)만 · 시뮬레이션 산출물 없음 · shared 비어 있음 표시
  6) 🔌 실데이터 연결 모달: URL+anon key를 localStorage에만 저장(키는 password 입력) → office_presence·office_messages
     fetch(모의 서버 응답으로 검증) → HUD 상태 배지 · Work Board · 단톡방 메시지 반영 · 연결 해제 시 삭제
  7) workboard.html: KPI 0/0/0/0 · 칸반 '실제 등록된 업무가 없습니다'
  8) 사용자가 직접 새 업무 1건 등록 → workboard.html·오피스 양쪽 표시 · 새로고침 후 유지 · 초기화해도 가짜 시드 없음
  9) PC(1440×900) · 폴더블(820×820) · 모바일(390×844) 캡처 + pageerror 0 · console.error 0

산출 캡처:
  preview_real_desktop.png     PC 1440×900 (실데이터 모드 빈 상태)
  preview_real_fold.png        폴더블 820×820
  preview_real_mobile.png      모바일 390×844
  preview_real_workboard.png   workboard.html (사용자가 직접 등록한 실제 업무 1건)
  tests/_real_*.png            세부 검증 캡처
"""
import json
import os
import subprocess
import sys
import time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8836
BASE = f"http://127.0.0.1:{PORT}"
problems = 0

DEMO_STRINGS = [
    "구독·보안 알림", "야구게임 기능 버그", "모닝 브리핑 종합 보고", "노원구 입찰공고 문서 정리",
    "거래처 확인 전화 대신 걸기", "업체 확인 전화 대행", "슬로건 일러스트 시안", "주간 통화 녹음 요약",
    "주간 마감 성과분석 요약", "미읽음 중요 메일 분류", "일일 영업일보 통계 집계", "현수막용 배경 그림",
    "드라이브 정리 완료", "자율 연출",
]


def check(name, ok, detail=None):
    global problems
    if not ok:
        problems += 1
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(detail)[:360]) if detail is not None else ""))
    return ok


def start_server():
    p = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"],
                         cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.0)
    return p


def browser_env():
    env = dict(os.environ)
    lp = "/workspace/work/homebot/libs/libpath.txt"
    if os.path.exists(lp):
        env["LD_LIBRARY_PATH"] = open(lp).read().strip() + ":" + env.get("LD_LIBRARY_PATH", "")
    return env


def launch(p):
    chrome = "/workspace/pwbrowsers/chromium-1259/chrome-linux64/chrome"
    kw = {"args": ["--no-sandbox"]}
    if os.path.exists(chrome):
        kw["executable_path"] = chrome
        kw["env"] = browser_env()
    return p.chromium.launch(**kw)


def new_page(browser, viewport, mobile=False):
    ctx = browser.new_context(viewport=viewport, is_mobile=mobile, has_touch=mobile,
                              locale="ko-KR", timezone_id="Asia/Seoul")
    page = ctx.new_page()
    logs = {"errors": [], "console": []}
    page.on("pageerror", lambda e: logs["errors"].append("pageerror: " + str(e)))
    page.on("console", lambda m: logs["console"].append(m.text) if m.type == "error" else None)
    return ctx, page, logs


PRESENCE_ROWS = [
    {"agent_id": "pickle", "display_name": "피클 실장", "role_summary": "총괄", "status": "working", "current_note": "실제 실데이터 점검 중", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "claude", "display_name": "클로드 대리", "role_summary": "개발", "status": "working", "current_note": "실제 배포 확인 중", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "gemini", "display_name": "재미나이 대리", "role_summary": "문서", "status": "review", "current_note": "실제 문서 검수 대기", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "gpt", "display_name": "GPT 사원", "role_summary": "알바", "status": "idle", "current_note": "", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "muse", "display_name": "뮤즈 과장", "role_summary": "영업관리", "status": "resting", "current_note": "실제 휴식 중", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "bird", "display_name": "버드 사원", "role_summary": "메일", "status": "idle", "current_note": "", "last_seen_at": "2027-01-01T07:00:00Z"},
    {"agent_id": "all", "display_name": "에이닷올 주임", "role_summary": "전화", "status": "off_duty", "current_note": "실제 퇴근", "last_seen_at": "2027-01-01T07:00:00Z"},
]
MESSAGE_ROWS = [
    {"id": "m1", "channel": "all", "sender": "boss", "recipients": [], "msg_type": "order", "origin": "direct_app",
     "title": "실제 지시", "body": "실제 office_messages 에서 온 지시입니다", "created_at": "2027-01-01T06:30:00Z"},
    {"id": "m2", "channel": "all", "sender": "bird", "recipients": [], "msg_type": "report", "origin": "office_direct",
     "title": "실제 보고", "body": "버드의 실제 보고 메시지입니다", "created_at": "2027-01-01T06:40:00Z"},
]


def mock_supabase_route(route, request):
    url = request.url
    cors = {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "*",
    }
    if request.method == "OPTIONS":
        route.fulfill(status=204, headers=cors)
        return
    if "office_presence" in url:
        route.fulfill(status=200, headers={**cors, "Content-Type": "application/json"}, body=json.dumps(PRESENCE_ROWS))
    elif "office_messages" in url:
        route.fulfill(status=200, headers={**cors, "Content-Type": "application/json"}, body=json.dumps(MESSAGE_ROWS))
    else:
        route.fulfill(status=404, headers=cors, body="{}")


def body_text(page):
    return page.evaluate("() => document.body.innerText")


def run_desktop(browser):
    ctx, page, logs = new_page(browser, {"width": 1440, "height": 900})
    page.goto(BASE + "/index.html")
    page.wait_for_timeout(1200)

    st = page.evaluate("""() => { const A = window.AIOffice, S = A.state;
      return { tasks: S.tasks.length, artifacts: S.artifacts.length, events: S.events.length, chat: (S.chat || []).length,
               keys: Object.keys(localStorage), auto: S.auto,
               wb: Array.from(document.querySelectorAll('.wb-task')).map(e => e.textContent),
               wbSt: Array.from(document.querySelectorAll('.wb-st')).map(e => e.textContent),
               agents: document.querySelectorAll('.agent').length,
               realBtn: document.querySelector('#realBtn') ? document.querySelector('#realBtn').textContent.trim() : null }; }""")
    check("PC: 초기 tasks 0건 (가짜 시드 업무 전부 제거)", st["tasks"] == 0, st["tasks"])
    check("PC: 초기 artifacts 0건 (가짜 산출물 전부 제거)", st["artifacts"] == 0, st["artifacts"])
    check("PC: 초기 events 0건 (가짜 활동 로그 전부 제거)", st["events"] == 0, st["events"])
    check("PC: 7인 캐릭터 표시", st["agents"] == 7, st["agents"])
    check("PC: Work Board 7칸 모두 '등록된 실제 업무 없음'", len(st["wb"]) == 7 and all("등록된 실제 업무 없음" in x for x in st["wb"]), st["wb"])
    check("PC: 7인 상태 배지 '대기 중'", all(x == "대기 중" for x in st["wbSt"]), st["wbSt"])
    check("PC: HUD 실데이터 배지 '실데이터 미연결'", "실데이터 미연결" in (st["realBtn"] or ""), st["realBtn"])
    txt = body_text(page)
    hit = [s for s in DEMO_STRINGS if s in txt]
    check("PC: 화면에 가짜 데모 문구 0건", not hit, hit)
    old_key = page.evaluate("() => localStorage.getItem('ai-office-v2-state')")
    check("PC: 옛 데모 캐시 키(ai-office-v2-state) 미사용", old_key is None)
    page.screenshot(path=os.path.join(ROOT, "preview_real_desktop.png"))
    page.screenshot(path=os.path.join(ROOT, "tests", "_real_desktop_t0.png"))

    # ---- 10초 대기: 시각 생활 모션은 움직이고, 가짜 업무·진도·산출물은 0건 유지 ----
    pos0 = page.evaluate("() => Object.fromEntries(window.AIOffice.AGENTS.map(a => [a.id, [window.AIOffice.RT[a.id].pos.x, window.AIOffice.RT[a.id].pos.y]]))")
    page.wait_for_timeout(10000)
    after = page.evaluate("""() => { const A = window.AIOffice, S = A.state;
      return { tasks: S.tasks.length, artifacts: S.artifacts.length, events: S.events.length,
               pos: Object.fromEntries(A.AGENTS.map(a => [a.id, [A.RT[a.id].pos.x, A.RT[a.id].pos.y]])),
               statuses: A.AGENTS.map(a => A.agentStatus(a)) }; }""")
    moved = [k for k in pos0 if abs(pos0[k][0] - after["pos"][k][0]) + abs(pos0[k][1] - after["pos"][k][1]) > 0.5]
    check("PC: 10초 후에도 tasks 0건", after["tasks"] == 0, after["tasks"])
    check("PC: 10초 후에도 artifacts 0건", after["artifacts"] == 0, after["artifacts"])
    check("PC: 10초 후에도 가짜 events 0건", after["events"] == 0, after["events"])
    check("PC: 10초 동안 자율 생활 모션으로 캐릭터 이동 발생 (모션 유지)", len(moved) >= 1, {"moved": moved, "statuses": after["statuses"]})
    txt = body_text(page)
    hit = [s for s in DEMO_STRINGS if s in txt]
    check("PC: 10초 후에도 가짜 문구 0건 · Work Board 빈 상태 유지", not hit and all("등록된 실제 업무 없음" in x for x in page.evaluate("() => Array.from(document.querySelectorAll('.wb-task')).map(e => e.textContent)")), hit)
    page.screenshot(path=os.path.join(ROOT, "tests", "_real_desktop_t10.png"))

    # ---- 패널(업무지시 윈도우) 빈 상태 ----
    page.evaluate("() => window.AIOffice.openPanel('claude')")
    page.wait_for_timeout(300)
    panel_txt = page.evaluate("() => document.querySelector('#panel').innerText")
    check("PC: 업무지시 윈도우 — 배정된 업무 없음 빈 상태 + 명령 입력칸 존재",
          ("지금 맡은 업무가 없습니다" in panel_txt or "배정된 업무 없음" in panel_txt) and page.locator("#agentCmdInput").count() == 1, panel_txt[:160])
    page.evaluate("() => window.AIOffice.closePanel()")

    # ---- Drive 자료실 모달: 실제 파일만 ----
    page.evaluate("() => window.AIOffice.openDriveModal()")
    page.wait_for_timeout(300)
    drive = page.evaluate("() => document.querySelector('#driveBody').innerText")
    want_files = ["README.md", "all.md", "bird.md", "claude.md", "gemini.md", "gpt.md", "muse.md", "pickle.md"]
    check("PC: Drive 모달 — 실제 파일 README.md + skills 7종 표시", all(f in drive for f in want_files), [f for f in want_files if f not in drive])
    check("PC: Drive 모달 — 시뮬레이션 산출물·'시뮬레이션' 배지 0건", ("시뮬레이션 산출물·" in drive) and ("시뮬레이션</span>" not in page.evaluate("() => document.querySelector('#driveBody').innerHTML")) and "등록된 실제 산출물이 없습니다" in drive)
    check("PC: Drive 모달 — AI-Office/shared 비어 있음 표시", "비어 있음" in drive)
    page.screenshot(path=os.path.join(ROOT, "tests", "_real_drive_modal.png"))
    page.evaluate("() => window.AIOffice.closeDriveModal()")

    # ---- 🔌 실데이터 연결 모달 (모의 Supabase 응답) ----
    def route_handler(route, request):
        mock_supabase_route(route, request)
    page.route("https://testproj.supabase.co/**", route_handler)
    page.evaluate("() => window.AIOffice.openRealModal()")
    page.wait_for_timeout(250)
    key_type = page.get_attribute("#realKey", "type")
    check("PC: 실데이터 연결 모달 — anon key 입력칸 type=password 마스킹", key_type == "password", key_type)
    page.fill("#realUrl", "https://testproj.supabase.co")
    page.fill("#realKey", "anon-test-key-for-verify")
    page.click("#realConnect")
    page.wait_for_timeout(1200)
    rs = page.evaluate("""() => { const A = window.AIOffice;
      return { connected: A.REAL.connected, err: A.REAL.error, presence: Object.keys(A.REAL.presence).length, msgs: A.REAL.messages.length,
               cfg: JSON.parse(localStorage.getItem('ai-office-real-config') || 'null'),
               btn: document.querySelector('#realBtn').textContent.trim(),
               wb: Array.from(document.querySelectorAll('.wb-task')).map(e => e.textContent),
               wbSt: Array.from(document.querySelectorAll('.wb-st')).map(e => e.textContent),
               status: document.querySelector('#realStatus').innerText }; }""")
    check("PC: 실데이터 연결 — office_presence 7명 · office_messages 2건 fetch", rs["connected"] and rs["presence"] == 7 and rs["msgs"] == 2, rs)
    check("PC: 연결 설정은 기기 localStorage에만 저장 (url·key)", rs["cfg"] and rs["cfg"]["url"] == "https://testproj.supabase.co" and rs["cfg"]["key"] == "anon-test-key-for-verify", rs["cfg"])
    check("PC: HUD 실데이터 배지 '실데이터 연결됨 · 7명'", "실데이터 연결됨 · 7명" in rs["btn"], rs["btn"])
    check("PC: Work Board — presence 실제 상태·메모 반영", any("실제 실데이터 점검 중" in x for x in rs["wb"]) and any("실제 문서 검수 대기" in x for x in rs["wb"]) and "작업 중" in rs["wbSt"] and "검수 대기" in rs["wbSt"], {"wb": rs["wb"], "st": rs["wbSt"]})
    page.screenshot(path=os.path.join(ROOT, "tests", "_real_connected.png"))

    page.evaluate("() => { window.AIOffice.closeRealModal(); window.AIOffice.openChat(); }")
    page.wait_for_timeout(400)
    chat_txt = page.evaluate("() => document.querySelector('#chatLog').innerText")
    check("PC: 단톡방 — office_messages 실제 메시지 2건 표시", "실제 office_messages 에서 온 지시입니다" in chat_txt and "버드의 실제 보고 메시지입니다" in chat_txt, chat_txt[:200])
    page.screenshot(path=os.path.join(ROOT, "tests", "_real_connected_chat.png"))
    page.evaluate("() => window.AIOffice.closeChat()")

    # 연결 해제 → 저장된 URL·key 삭제
    page.evaluate("() => window.AIOffice.openRealModal()")
    page.wait_for_timeout(200)
    page.click("#realDisconnect")
    page.wait_for_timeout(400)
    disc = page.evaluate("() => ({ cfg: localStorage.getItem('ai-office-real-config'), connected: window.AIOffice.REAL.connected, btn: document.querySelector('#realBtn').textContent.trim(), tasks: window.AIOffice.state.tasks.length })")
    check("PC: 연결 해제 — localStorage 설정 삭제 · 미연결 복귀", disc["cfg"] is None and disc["connected"] is False and "미연결" in disc["btn"] and disc["tasks"] == 0, disc)
    page.evaluate("() => window.AIOffice.closeRealModal()")

    check("PC: pageerror 0 · console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
    ctx.close()


def run_legacy_filter(browser):
    """옛 데모 캐시·새 키에 남은 데모 ID 자동 폐기."""
    ctx, page, logs = new_page(browser, {"width": 1440, "height": 900})
    page.add_init_script("""(() => {
      if (location.pathname.endsWith('/index.html')) {
        if (!localStorage.getItem('__seeded')) {
          localStorage.setItem('__seeded', '1');
          localStorage.setItem('ai-office-v2-state', JSON.stringify({ v: 2, tasks: [{ id: 't-game', title: '야구게임 기능 버그 수정·빌드', status: 'working', progress: 38, source: 'secretary' }], artifacts: [{ id: 'art-seed-brief', title: '모닝 브리핑 종합 보고.md' }], events: [{ id: 'ev', text: '구독·보안 알림 메일 정리 완료' }] }));
          localStorage.setItem('ai-office-real-v1', JSON.stringify({ v: 3, tasks: [
            { id: 't-sec', title: '주간 마감 성과분석 요약', status: 'working', progress: 52, assignee: 'pickle', source: 'secretary' },
            { id: 't-real-1', title: '사용자가 직접 등록한 실제 업무', status: 'working', progress: 10, assignee: 'claude', source: 'user', createdAt: Date.now(), logs: [], artifactIds: [], progress_reports: [] }
          ], artifacts: [{ id: 'art-seed-game', title: '업무 자동화 웹툴.html' }, { id: 'art-real-1', title: '실제 산출물.pdf', taskId: 't-real-1', agentId: 'claude', type: 'doc', createdAt: Date.now() }], events: [{ id: 'e1', t: Date.now(), kind: 'system', agentId: 'pickle', text: '자율 연출(시뮬레이션) — 가짜' }, { id: 'e2', t: Date.now(), kind: 'assign', agentId: 'pickle', text: '실제 등록 기록' }] }));
        }
      }
    })()""")
    page.goto(BASE + "/index.html")
    page.wait_for_timeout(1200)
    r = page.evaluate("""() => { const S = window.AIOffice.state; return { taskIds: S.tasks.map(t => t.id), titles: S.tasks.map(t => t.title), arts: S.artifacts.map(a => a.id), ev: S.events.map(e => e.text) }; }""")
    check("마이그레이션: 옛 데모 캐시(ai-office-v2-state) 무시", "t-game" not in r["taskIds"], r["taskIds"])
    check("마이그레이션: 새 키에 남은 데모 ID(t-sec)·art-seed 자동 폐기", "t-sec" not in r["taskIds"] and not any(x.startswith("art-seed") for x in r["arts"]), r)
    check("마이그레이션: 실제 사용자 업무·실제 산출물은 유지", "t-real-1" in r["taskIds"] and "art-real-1" in r["arts"], r)
    check("마이그레이션: 가짜 자율 연출 이벤트 폐기 · 실제 이벤트 유지", not any("시뮬레이션" in x for x in r["ev"]) and "실제 등록 기록" in r["ev"], r["ev"])
    txt = body_text(page)
    check("마이그레이션: 가짜 데모 문구 화면에 없음", "구독·보안 알림" not in txt and "모닝 브리핑 종합 보고.md" not in txt)
    check("마이그레이션: pageerror 0 · console.error 0", not logs["errors"] and not logs["console"], logs)
    ctx.close()


def run_workboard(browser):
    """workboard.html 빈 상태 → 사용자가 직접 새 업무 1건 등록 → 오피스·워크보드 양쪽 표시·새로고침 유지."""
    ctx, wb, wlogs = new_page(browser, {"width": 1440, "height": 900})
    wb.goto(BASE + "/workboard.html")
    wb.wait_for_timeout(1000)
    r = wb.evaluate("""() => ({ tasks: window.Workboard.state.tasks.length,
      kpis: Array.from(document.querySelectorAll('.kpi .k-val')).map(e => e.textContent),
      board: document.querySelector('#board').innerText,
      feed: document.querySelector('#feed').innerText,
      presence: document.querySelector('#presenceList').innerText })""")
    check("workboard: 초기 업무 0건", r["tasks"] == 0, r["tasks"])
    check("workboard: KPI 0 / 0 / 0 / 0 / 0 / 0/7", r["kpis"][:5] == ["0", "0", "0", "0", "0"], r["kpis"])
    check("workboard: 칸반 '실제 등록된 업무가 없습니다'", "실제 등록된 업무가 없습니다" in r["board"], r["board"][:120])
    check("workboard: 활동 피드 '실제 활동 기록이 없습니다'", "실제 활동 기록이 없습니다" in r["feed"], r["feed"][:120])
    check("workboard: presence 패널 '실데이터 미연결'", "실데이터 미연결" in r["presence"], r["presence"][:120])
    wb.screenshot(path=os.path.join(ROOT, "tests", "_real_workboard_empty.png"))

    # 사용자가 직접 새 업무 1건 등록
    wb.click("#addBtn")
    wb.wait_for_timeout(250)
    wb.select_option("#fAssignee", "claude")
    wb.select_option("#fStatus", "working")
    wb.fill("#fProgress", "20")
    wb.fill("#fTitle", "실제 테스트 업무 — 주간 보고서 초안 정리")
    wb.fill("#fDesc", "사용자가 workboard에서 직접 등록한 실제 업무")
    wb.click("#modalSubmit")
    wb.wait_for_timeout(600)
    r2 = wb.evaluate("""() => { const S = window.Workboard.state; return { tasks: S.tasks.map(t => ({ id: t.id, title: t.title, status: t.status, progress: t.progress, assignee: t.assignee, source: t.source })), stored: JSON.parse(localStorage.getItem('ai-office-real-v1') || 'null'), card: document.querySelector('#board').innerText, kpis: Array.from(document.querySelectorAll('.kpi .k-val')).map(e => e.textContent) }; }""")
    check("workboard: 업무 등록 → 카드·저장소 반영", len(r2["tasks"]) == 1 and "실제 테스트 업무" in r2["card"] and r2["tasks"][0]["progress"] == 20 and r2["tasks"][0]["assignee"] == "claude", r2["tasks"])
    check("workboard: KPI 전체 1 · 진행 중 1", r2["kpis"][0] == "1" and r2["kpis"][1] == "1", r2["kpis"])
    check("workboard: 등록한 업무 source=external (가짜 auto 아님)", r2["tasks"][0]["source"] == "external", r2["tasks"][0]["source"])

    # 같은 브라우저 컨텍스트에서 오피스 열기 → 실시간 동기화 확인
    office = ctx.new_page()
    ologs = {"errors": [], "console": []}
    office.on("pageerror", lambda e: ologs["errors"].append(str(e)))
    office.on("console", lambda m: ologs["console"].append(m.text) if m.type == "error" else None)
    office.goto(BASE + "/index.html")
    office.wait_for_timeout(1500)
    o = office.evaluate("""() => { const A = window.AIOffice, S = A.state;
      return { tasks: S.tasks.length, title: S.tasks[0] ? S.tasks[0].title : null,
               wb: Array.from(document.querySelectorAll('.wb-task')).map(e => e.textContent),
               st: document.querySelector('.agent[data-agent="claude"]') ? A.agentStatus(A.AGENT_MAP.claude) : null }; }""")
    check("오피스: workboard에서 등록한 실제 업무 표시", o["tasks"] == 1 and o["title"] == "실제 테스트 업무 — 주간 보고서 초안 정리" and any("실제 테스트 업무" in x for x in o["wb"]), o)
    check("오피스: 담당 클로드 상태 'working'", o["st"] == "working", o["st"])

    # 진도 자동 상승 없음 — 6초 지나도 20% 그대로
    office.wait_for_timeout(6000)
    o2 = office.evaluate("() => ({ p: window.AIOffice.state.tasks[0].progress, s: window.AIOffice.state.tasks[0].status, arts: window.AIOffice.state.artifacts.length })")
    check("오피스: 6초 후에도 가짜 진행률 상승 없음 (20% 그대로 · 상태 working)", o2["p"] == 20 and o2["s"] == "working" and o2["arts"] == 0, o2)

    # 새로고침 후 유지 (오피스 · 워크보드 각각)
    office.reload()
    office.wait_for_timeout(1200)
    o3 = office.evaluate("() => ({ n: window.AIOffice.state.tasks.length, t: window.AIOffice.state.tasks[0] && window.AIOffice.state.tasks[0].title })")
    check("오피스: 새로고침 후에도 등록 업무 유지", o3["n"] == 1 and "실제 테스트 업무" in (o3["t"] or ""), o3)
    wb.reload()
    wb.wait_for_timeout(1000)
    w3 = wb.evaluate("() => ({ n: window.Workboard.state.tasks.length, card: document.querySelector('#board').innerText })")
    check("workboard: 새로고침 후에도 등록 업무 유지", w3["n"] == 1 and "실제 테스트 업무" in w3["card"], w3)
    wb.screenshot(path=os.path.join(ROOT, "preview_real_workboard.png"))

    # 초기화 버튼 → 가짜 데모 시드 없이 진짜 빈 상태
    office.click("#resetBtn")
    office.wait_for_timeout(900)
    o4 = office.evaluate("() => ({ tasks: window.AIOffice.state.tasks.length, arts: window.AIOffice.state.artifacts.length, ev: window.AIOffice.state.events.length, wb: Array.from(document.querySelectorAll('.wb-task')).map(e => e.textContent) })")
    check("오피스: 초기화 → 진짜 빈 실데이터 상태 (데모 시드 부활 없음)", o4["tasks"] == 0 and o4["arts"] == 0 and o4["ev"] == 0 and all("등록된 실제 업무 없음" in x for x in o4["wb"]), o4)

    check("workboard: pageerror 0 · console.error 0", not wlogs["errors"] and not wlogs["console"], wlogs)
    check("오피스(연동): pageerror 0 · console.error 0", not ologs["errors"] and not ologs["console"], ologs)
    ctx.close()


def run_viewport(browser, label, vp, mobile, shot_name, full=False):
    ctx, page, logs = new_page(browser, vp, mobile)
    page.goto(BASE + "/index.html")
    page.wait_for_timeout(1500)
    m = page.evaluate("""() => ({ docW: document.documentElement.scrollWidth, vw: window.innerWidth,
      tasks: window.AIOffice.state.tasks.length, arts: window.AIOffice.state.artifacts.length,
      cards: document.querySelectorAll('.wb-card').length,
      empty: Array.from(document.querySelectorAll('.wb-task')).every(e => e.textContent.includes('등록된 실제 업무 없음')),
      realBtn: !!document.querySelector('#realBtn') })""")
    check(f"{label}: 가로 넘침 없음", m["docW"] <= m["vw"] + 1, {"docW": m["docW"], "vw": m["vw"]})
    check(f"{label}: 가짜 업무 0건 · Work Board 7칸 빈 상태", m["tasks"] == 0 and m["arts"] == 0 and m["cards"] == 7 and m["empty"], m)
    check(f"{label}: 실데이터 연결 버튼 존재", m["realBtn"])
    page.screenshot(path=os.path.join(ROOT, shot_name), full_page=full)
    check(f"{label}: pageerror 0 · console.error 0", not logs["errors"] and not logs["console"], logs)
    ctx.close()


def main():
    srv = start_server()
    try:
        with sync_playwright() as p:
            b = launch(p)
            run_desktop(b)
            run_legacy_filter(b)
            run_workboard(b)
            run_viewport(b, "폴더블 820×820", {"width": 820, "height": 820}, False, "preview_real_fold.png", full=True)
            run_viewport(b, "모바일 390×844", {"width": 390, "height": 844}, True, "preview_real_mobile.png")
            b.close()
    finally:
        srv.terminate()
    print("=" * 60)
    print("TOTAL PROBLEMS:", problems)
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
