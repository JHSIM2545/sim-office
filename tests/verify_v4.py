#!/usr/bin/env python3
"""SIM Office v4 (피클 대장판 3D · 실시간 단톡방 · 결과 취합) 검증 + 캡처.

모의 Supabase(REST route + Fake WebSocket Realtime)로 실제 화면 흐름을 검증한다.
  · 실데이터(office_messages · office_presence) 표시 · 가짜 시드 0건
  · Realtime 즉시 반영 · 15초 폴링 폴백 배지
  · 지시 전송(office_send_message) → 지시 ID 발급 → 취합 카드 자동 묶음
  · 취합본 복사(실제 응답만) · 미응답 AI 재촉 멘션 채우기
  · 입력 포커스 6초+ 유지 (Realtime 이벤트 중에도 textarea DOM 유지)
  · WebGL 불가 폴백
  · 캡처: preview_v4_desktop.png / preview_v4_fold.png / preview_v4_mobile.png (+ preview_v4_digest.png)
"""
import json, os, subprocess, sys, time, uuid, datetime
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8792
BASE = f"http://127.0.0.1:{PORT}"
MOCK_URL = "https://mock-supabase.test"
MOCK_KEY = "anon-test-key-v4"

RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append({"name": name, "ok": bool(ok), "detail": str(detail)[:600]})
    print(("PASS  " if ok else "FAIL  ") + name + ((" — " + str(detail)[:300]) if detail else ""))


def iso(dt):
    return dt.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + f"{dt.microsecond // 1000:03d}Z"


class MockSupabase:
    def __init__(self):
        self.messages = []
        self.presence = []
        self.calls = []
        self.reject_all = True   # office_send_message 허용 목록에 all 이 아직 없는 실제 상태 재현
        self.notes_supported = True

    def add_message(self, **kw):
        row = {
            "id": str(uuid.uuid4()), "channel": "all", "sender": "boss", "recipients": [], "msg_type": "order",
            "origin": "office_direct", "title": None, "body": "", "task_id": None, "drive_file_id": None,
            "drive_url": None, "metadata": {}, "require_progress_report": False, "read_by": [], "created_at": iso(datetime.datetime.now().astimezone()),
        }
        row.update(kw)
        self.messages.append(row)
        return row

    def presence_row(self, agent, status, minutes_ago, note="", role=""):
        t = datetime.datetime.now().astimezone() - datetime.timedelta(minutes=minutes_ago)
        row = {
            "agent_id": agent, "display_name": agent, "role_summary": role, "status": status,
            "current_task_id": None, "current_note": note, "last_origin": "office_direct",
            "last_seen_at": iso(t), "updated_at": iso(t),
        }
        self.presence = [p for p in self.presence if p["agent_id"] != agent] + [row]
        return row

    def handler(self, route, request):
        url = request.url
        cors = {
            "access-control-allow-origin": "*", "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET,POST,OPTIONS,PATCH,DELETE", "access-control-max-age": "600",
        }
        self.calls.append((request.method, url.split("?")[0].replace(MOCK_URL, "")))
        if request.method == "OPTIONS":
            return route.fulfill(status=204, headers=cors, body="")
        def js(obj, status=200):
            return route.fulfill(status=status, headers={**cors, "content-type": "application/json"}, body=json.dumps(obj))
        try:
            if "/rest/v1/office_presence" in url:
                return js(self.presence)
            if "/rest/v1/office_messages" in url and request.method == "GET":
                msgs = sorted(self.messages, key=lambda m: m["created_at"], reverse=True)[:100]
                return js(msgs)
            if "/rest/v1/rpc/office_send_message" in url:
                p = json.loads(request.post_data or "{}")
                rec = p.get("p_recipients") or []
                if self.reject_all and "all" in rec:
                    return js({"code": "22023", "message": "office_send_message: unknown recipient all"}, 400)
                row = {
                    "id": str(uuid.uuid4()), "channel": p.get("p_channel", "all"), "sender": p.get("p_sender"),
                    "recipients": rec, "msg_type": p.get("p_msg_type"), "origin": p.get("p_origin", "office_direct"),
                    "title": p.get("p_title"), "body": p.get("p_body"), "task_id": p.get("p_task_id"),
                    "drive_file_id": p.get("p_drive_file_id"), "drive_url": p.get("p_drive_url"),
                    "metadata": p.get("p_metadata") or {}, "require_progress_report": bool(p.get("p_require_progress_report")),
                    "read_by": [], "created_at": iso(datetime.datetime.now().astimezone()),
                }
                self.messages.append(row)
                self.last_send_payload = p
                return js(row)
            if "/rest/v1/room_notes" in url:
                if not self.notes_supported:
                    return js({"code": "42P01", "message": 'relation "public.room_notes" does not exist'}, 404)
                if request.method == "POST":
                    body = json.loads(request.post_data or "{}")
                    return js({"id": len(self.calls), "body": body.get("body"), "created_at": iso(datetime.datetime.now().astimezone())}, 201)
                return js([])
            return js({"message": "not found"}, 404)
        except Exception as e:  # noqa
            return js({"message": str(e)}, 500)


def make_scenario():
    m = MockSupabase()
    now = datetime.datetime.now().astimezone()
    def t(minutes):
        return iso(now - datetime.timedelta(minutes=minutes))
    # presence (실제 상태)
    m.presence_row("pickle", "working", 0.3, "지시 배정 · 오후 일정 정리 중", "총괄")
    m.presence_row("claude", "working", 0.4, "주간 영업 보고서 초안 작성 중", "코딩·툴")
    m.presence_row("gemini", "working", 0.6, "보고서 자료 확인 중", "문서·정보")
    m.presence_row("gpt", "idle", 24, "", "그림·알바")
    m.presence_row("muse", "idle", 52, "", "영업관리")
    m.presence_row("bird", "idle", 5, "", "메일·요약")
    m.presence_row("all", "resting", 2, "잠시 휴식", "전화대행")
    # 지시 A (완료) — 40분 전
    oa_key = "ord-20270102-a1b2"
    oa = m.add_message(sender="boss", recipients=["claude", "bird"], msg_type="order", task_id=oa_key,
                       body="@클로드 @버드 노원구 입찰공고 2건 정리해서 올려줘", metadata={"thread_id": oa_key, "issued_via": "sim-office-v4"},
                       require_progress_report=True, created_at=t(40))
    m.add_message(sender="claude", recipients=["boss"], msg_type="report", task_id=oa_key, created_at=t(35),
                  body="노원구 입찰공고 2건 정리 완료 — 공고번호·마감일·예산을 표로 정리했습니다. 마감 임박 순으로 정렬했어요.",
                  drive_url="https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8",
                  metadata={"reply_to": oa["id"]})
    m.add_message(sender="bird", recipients=["boss"], msg_type="report", task_id=oa_key, created_at=t(33),
                  body="노원구 공고 2건 원문 확인 — 마감 1/7(월), 1/12(토), 각각 예산 4.2억·3.8억입니다.", metadata={"reply_to": oa["id"]})
    # 지시 B (진행 중) — 14분 전
    ob_key = "ord-20270102-c3d4"
    ob = m.add_message(sender="boss", recipients=["claude", "gemini", "muse"], msg_type="order", task_id=ob_key,
                       body="@클로드 @재미나이 @뮤즈 주간 영업 보고서 초안 정리해줘", metadata={"thread_id": ob_key, "issued_via": "sim-office-v4"},
                       require_progress_report=True, created_at=t(14))
    m.add_message(sender="claude", recipients=["boss"], msg_type="progress", task_id=ob_key, created_at=t(11),
                  body="보고서 초안 1/3 작성 중 — 이번 주 수주·해약 요약 부분 먼저 쓰고 있습니다.", metadata={"reply_to": ob["id"]})
    # 지시 C (방금 — @ 없이 → 피클 대장 배정)
    oc_key = "ord-20270102-e5f6"
    m.add_message(sender="boss", recipients=["pickle"], msg_type="order", task_id=oc_key,
                  body="오늘 오후 일정 정리해서 알려줘", metadata={"thread_id": oc_key, "issued_via": "sim-office-v4"},
                  require_progress_report=True, created_at=t(2))
    # 잡담 (지시 아님)
    m.add_message(sender="boss", recipients=[], msg_type="chat", body="다들 고생 많아요 ☕", created_at=t(1))
    return m, {"oa": oa, "ob": ob, "oa_key": oa_key, "ob_key": ob_key, "oc_key": oc_key}


FAKE_WS = r"""
(function () {
  if (window.__fakeWS) return;
  const store = { instances: [], last: null, failAll: false };
  window.__fakeWS = store;
  class FakeWS {
    constructor(url) {
      this.url = url; this.readyState = 0; this.sent = [];
      store.instances.push(this); store.last = this;
      setTimeout(() => {
        if (store.failAll || window.__fakeWS_FAIL_ALL) {
          this.readyState = 3;
          try { this.onerror && this.onerror(new Event('error')); this.onclose && this.onclose({ code: 1006 }); } catch (e) {}
          return;
        }
        this.readyState = 1;
        try { this.onopen && this.onopen({}); } catch (e) {}
      }, 40);
    }
    send(data) {
      let m; try { m = JSON.parse(data); } catch (e) { return; }
      this.sent.push(m);
      if (m.event === 'phx_join') {
        const topic = m.topic, ref = m.ref;
        setTimeout(() => { this._emit({ topic, event: 'phx_reply', ref, payload: { status: 'ok', response: { postgres_changes: [{ id: 1, event: '*', schema: 'public', table: topic.split('.')[1] || 'office_messages' }] } } }); }, 25);
      } else if (m.event === 'heartbeat') {
        const ref = m.ref;
        setTimeout(() => this._emit({ topic: 'phoenix', event: 'phx_reply', ref, payload: { status: 'ok', response: {} } }), 5);
      }
    }
    _emit(obj) { if (this.readyState !== 1) return; try { this.onmessage && this.onmessage({ data: JSON.stringify(obj) }); } catch (e) { console.error('fakews handler', e); } }
    close() { this.readyState = 3; }
  }
  window.WebSocket = FakeWS;
  store.pushChange = function (table, type, record, old) {
    const ws = store.last; if (!ws) return false;
    ws._emit({ topic: 'realtime:public:' + table, event: 'postgres_changes', ref: null, payload: { data: { schema: 'public', table, type, record: record || null, old_record: old || null, commit_timestamp: new Date().toISOString() } } });
    return true;
  };
})();
"""


def browser_env():
    env = dict(os.environ)
    libpath = "/workspace/work/homebot/libs/libpath.txt"
    if os.path.exists(libpath):
        env["LD_LIBRARY_PATH"] = open(libpath).read().strip() + ":" + env.get("LD_LIBRARY_PATH", "")
    return env


def launch(p, extra_args=None):
    chrome = "/workspace/pwbrowsers/chromium-1259/chrome-linux64/chrome"
    args = ["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
    if extra_args:
        args += extra_args
    kwargs = {"args": args}
    if os.path.exists(chrome):
        kwargs["executable_path"] = chrome
        kwargs["env"] = browser_env()
    return p.chromium.launch(**kwargs)


class Ctx:
    def __init__(self, browser, viewport, mobile=False, mock=None, config=True, fake_ws=True, init_script=None, dsf=1, allow_clipboard=True):
        self.ctx = browser.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile,
                                       locale="ko-KR", timezone_id="Asia/Seoul")
        self.page = self.ctx.new_page()
        self.errors, self.cerrors = [], []
        self.page.on("pageerror", lambda e: self.errors.append(str(e)))
        self.page.on("console", lambda m: self.cerrors.append(m.text) if m.type == "error" else None)
        if fake_ws:
            self.ctx.add_init_script(FAKE_WS)
        if init_script:
            self.ctx.add_init_script(init_script)
        if config:
            self.ctx.add_init_script("try{localStorage.setItem('ai-office-real-config', JSON.stringify({url:'%s',key:'%s'}));}catch(e){}" % (MOCK_URL, MOCK_KEY))
        if mock:
            self.ctx.route(MOCK_URL + "/**", mock.handler)
        if allow_clipboard:
            try:
                self.ctx.grant_permissions(["clipboard-read", "clipboard-write"])
            except Exception:
                pass

    def goto(self, path="/index.html"):
        self.page.goto(BASE + path, wait_until="load")
        self.page.wait_for_function("window.SimOffice && window.SimOffice.state", timeout=20000)

    def close(self):
        self.ctx.close()


def wait_for(page, fn, timeout=12000, arg=None):
    page.wait_for_function(fn, timeout=timeout, arg=arg)


def shot(page, name):
    p = os.path.join(ROOT, name)
    page.screenshot(path=p)
    print("SHOT", p, os.path.getsize(p))
    return p


def main():
    srv = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--bind", "127.0.0.1"], cwd=ROOT,
                           stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    time.sleep(1.0)
    try:
        with sync_playwright() as p:
            b = launch(p)

            # ================= 1. 빈 실데이터(미연결) 상태 =================
            c = Ctx(b, {"width": 1440, "height": 900}, mock=None, config=False)
            c.goto()
            c.page.wait_for_timeout(1800)
            empty = c.page.evaluate("""() => ({
              msgs: SimOffice.state.messages.length, threads: SimOffice.threads().length,
              chatEmpty: !!document.querySelector('.chat-empty'),
              digestCount: document.getElementById('digestCount').textContent,
              badge: document.getElementById('rtBadge').textContent,
              bodyHasFake: /주간 마감 성과분석|모닝 브리핑 종합 보고|t-sec|art-seed/.test(document.body.innerText),
              canvas: !!document.querySelector('#office3d canvas'),
              officeFailed: SimOffice.officeFailed(),
            })""")
            check("미연결: 메시지 0 · 스레드 0 (가짜 시드 없음)", empty["msgs"] == 0 and empty["threads"] == 0 and "주간 마감" not in str(empty), empty)
            check("미연결: 단톡방 빈 상태 안내 표시", empty["chatEmpty"] is True)
            check("미연결: 배지 ⚪ 실데이터 미연결", "실데이터 미연결" in empty["badge"], empty["badge"])
            check("미연결: 3D 캔버스 마운트", empty["canvas"] and not empty["officeFailed"], empty)
            # 로컬 전송 → 로컬 기록 + 연결 안내, 실제 AI 응답 날조 없음
            c.page.fill("#chatInput", "@클로드 안녕 테스트")
            c.page.press("#chatInput", "Enter")
            c.page.wait_for_timeout(500)
            loc = c.page.evaluate("""() => ({
              msgs: SimOffice.state.messages.length, threads: SimOffice.threads().length,
              localRows: document.querySelectorAll('.msg-boss .local-chip').length,
              notice: Array.from(document.querySelectorAll('.sys-note')).map(e=>e.innerText).join(' | '),
              agentMsgs: SimOffice.state.messages.filter(m=>m.sender!=='boss' && m.sender!=='system').length,
              digestCard: document.querySelectorAll('.d-card').length,
            })""")
            check("미연결 전송: 기기 로컬 임시 기록 + 연결 안내", loc["msgs"] == 2 and loc["localRows"] >= 1 and "미연결" in loc["notice"], loc)
            check("미연결 전송: 가짜 AI 응답 0건", loc["agentMsgs"] == 0)
            check("미연결 테스트: pageerror/console.error 0", len(c.errors) + len(c.cerrors) == 0, c.errors[:3] + c.cerrors[:3])
            c.close()

            # ================= 2. 데스크톱 실데이터 + Realtime + 취합 =================
            mock, ids = make_scenario()
            c = Ctx(b, {"width": 1440, "height": 900}, mock=mock)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'live'", timeout=15000)
            c.page.wait_for_timeout(800)
            pg = c.page

            st = pg.evaluate("""() => ({
              badge: document.getElementById('rtBadge').textContent,
              badgeCls: document.getElementById('rtBadge').className,
              members: document.querySelectorAll('#memberStrip .member').length,
              leader: !!document.querySelector('#memberStrip .member.is-leader[data-agent="pickle"]'),
              memberOn: document.querySelectorAll('#memberStrip .member.is-on').length,
              msgs: SimOffice.state.messages.length,
              threads: SimOffice.threads().map(t=>({id:t.order.id, total:t.stats.total, resp:t.stats.responded, done:t.stats.done, writing:t.stats.writing, waiting:t.stats.waiting, targets:t.targets})),
              chatRows: document.querySelectorAll('#chatLog .msg').length,
              orderChips: document.querySelectorAll('#chatLog .msg-boss .type-chip.t-order').length,
              bubbles: Array.from(document.querySelectorAll('.o3-bub')).map(e=>e.textContent),
              tags: document.querySelectorAll('.o3-tag').length,
              officeSub: document.getElementById('officeSub').textContent,
              canvasSize: (()=>{const c=document.querySelector('#office3d canvas'); return c?[c.clientWidth,c.clientHeight]:null})(),
              paneSize: (()=>{const e=document.getElementById('officePane'); return [e.clientWidth,e.clientHeight]})(),
              fps: SimOffice.office() ? SimOffice.office().debug().fps : -1,
              livePhases: Object.fromEntries(Object.entries(SimOffice.live()).map(([k,v])=>[k,{phase:v.phase,zone:v.zone,bubble:v.bubble,conn:v.connLabel}])),
            })""")
            check("연결: 배지 🟢 실시간", "🟢 실시간" in st["badge"] and "is-live" in st["badgeCls"], st["badge"])
            check("멤버 7인 배지 + 피클 대장 표시", st["members"] == 7 and st["leader"], {"n": st["members"], "leader": st["leader"], "on": st["memberOn"]})
            check("실제 메시지 7건 · 지시 3건 · 지시 chip 표시", st["msgs"] == 7 and len(st["threads"]) == 3 and st["orderChips"] == 3, {"msgs": st["msgs"], "threads": len(st["threads"]), "chips": st["orderChips"]})
            thA = [t for t in st["threads"] if t["total"] == 2]
            thB = [t for t in st["threads"] if t["total"] == 3]
            check("취합 A: 응답 2/2 완료", bool(thA) and thA[0]["resp"] == 2 and thA[0]["done"] == 2, thA)
            check("취합 B: 응답 1/3 · 답 쓰는 중 2 · 대기 1", bool(thB) and thB[0]["resp"] == 1 and thB[0]["writing"] == 2 and thB[0]["waiting"] == 1, thB)
            check("3D: 캔버스 크기 = 사무실 패널 크기", st["canvasSize"] == st["paneSize"], {"canvas": st["canvasSize"], "pane": st["paneSize"], "fps": round(st["fps"], 1)})
            check("3D: 이름표 7개", st["tags"] == 7)
            lp = st["livePhases"]
            check("3D 상태: 피클/클로드/재미나이 답 쓰는 중 · 뮤즈 응답 대기 · 에이닷올 휴식(소파)",
                  lp["pickle"]["bubble"] == "답 쓰는 중" and lp["claude"]["bubble"] == "답 쓰는 중" and lp["gemini"]["bubble"] == "답 쓰는 중"
                  and lp["muse"]["bubble"] == "응답 대기" and lp["all"]["zone"] == "sofa" and lp["all"]["bubble"] == "휴식 중", lp)
            check("상단 officeSub 실데이터 표시", "실데이터" in st["officeSub"], st["officeSub"])
            print("FPS(소프트웨어 렌더):", round(st["fps"], 2))

            # --- 3D 말풍선 DOM ---
            bub = pg.evaluate("() => Array.from(document.querySelectorAll('.o3-bub.is-on')).map(e=>e.textContent)")
            check("3D 말풍선 DOM 표시", "답 쓰는 중" in bub and "휴식 중" in bub, bub)

            # --- 취합 탭 ---
            pg.click("#tabDigest")
            pg.wait_for_timeout(300)
            dig = pg.evaluate("""() => ({
              cards: document.querySelectorAll('#digestList .d-card').length,
              firstId: (document.querySelector('#digestList .d-card')||{}).dataset ? document.querySelector('#digestList .d-card').dataset.thread : null,
              stats: Array.from(document.querySelectorAll('#digestList .d-card')).map(c=>({id:c.dataset.thread, stats:c.querySelector('.d-stats').innerText.replace(/\\s+/g,' '), body:c.querySelector('.d-order-body').innerText.slice(0,40)})),
              copyDisabled: Array.from(document.querySelectorAll('.d-btn.copy')).map(b=>b.disabled),
              nudgeTexts: Array.from(document.querySelectorAll('.d-btn.nudge')).map(b=>b.textContent.trim()),
            })""")
            check("취합 탭: 지시 카드 3장", dig["cards"] == 3, dig["stats"])
            cardB = [s for s in dig["stats"] if "응답 1/3명" in s["stats"]]
            check("취합 카드 B: 응답 1/3명 · ✍️2 · ⏳1", bool(cardB) and "✍️ 답 쓰는 중 2" in cardB[0]["stats"] and "⏳ 대기 중 1" in cardB[0]["stats"], cardB)
            # 펼치기 → 전문·Drive 링크
            pg.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); const btns = Array.from(card.querySelectorAll('.d-agent-head')); const b = btns.find(x=>x.innerText.includes('클로드')); b.click(); }""", ids["ob"]["id"])
            pg.wait_for_timeout(200)
            exp = pg.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); const a = Array.from(card.querySelectorAll('.d-agent')).find(x=>x.innerText.includes('클로드')); return {open:a.classList.contains('is-open'), full:a.querySelector('.d-full') ? a.querySelector('.d-full').innerText : ''}; }""", ids["ob"]["id"])
            check("취합: AI별 펼치기 → 전문 표시", exp["open"] and "보고서 초안 1/3 작성 중" in exp["full"], exp)
            # 취합본 복사 (A 카드 — 실제 응답 2건)
            pg.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); card.querySelector('.d-btn.copy').click(); }""", ids["oa"]["id"])
            pg.wait_for_timeout(500)
            clip = pg.evaluate("() => navigator.clipboard.readText()")
            check("취합본 복사: 실제 수신 응답만 담김(AI 2명 전문 + 링크)",
                  "노원구 입찰공고 2건 정리 완료" in clip and "노원구 공고 2건 원문 확인" in clip and "마감 1/7" in clip and "Drive:" in clip and "응답 2건만" in clip, clip[:260])
            # 미응답 AI 재촉 (B 카드: 뮤즈 1명)
            pg.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); card.querySelector('.d-btn.nudge').click(); }""", ids["ob"]["id"])
            pg.wait_for_timeout(400)
            nudge = pg.evaluate("""() => ({view: SimOffice.state.view, val: document.getElementById('chatInput').value, focus: document.activeElement === document.getElementById('chatInput'), tabActive: document.getElementById('tabChat').classList.contains('is-active')})""")
            check("미응답 AI 재촉: 단톡방 전환 + 미응답(@뮤즈) 멘션 입력창 채움 + 포커스",
                  nudge["view"] == "chat" and nudge["val"].startswith("@뮤즈 [재촉]") and "지시 #" in nudge["val"] and nudge["focus"] and nudge["tabActive"], nudge)
            pg.evaluate("() => { document.getElementById('chatInput').value=''; }")

            # --- Realtime 즉시 반영 ---
            gp_before = mock.calls.count(("GET", "/rest/v1/office_messages")) if ("GET", "/rest/v1/office_messages") in mock.calls else sum(1 for x in mock.calls if x[0] == "GET" and "office_messages" in x[1])
            # 1) presence UPDATE: 뮤즈 → working
            mrow = dict([x for x in mock.presence if x["agent_id"] == "muse"][0])
            mrow["status"] = "working"; mrow["current_note"] = "보고서 수치 정리 중"; mrow["last_seen_at"] = iso(datetime.datetime.now().astimezone())
            pg.evaluate("""(rec) => window.__fakeWS.pushChange('office_presence', 'UPDATE', rec, null)""", mrow)
            pg.wait_for_timeout(350)
            after_rt1 = pg.evaluate("""(id) => ({threads: SimOffice.threads().filter(t=>t.order.id===id).map(t=>t.stats), bubbleMuse: SimOffice.live().muse.bubble})""", ids["ob"]["id"])
            check("Realtime presence: 뮤즈 '작업 중' → 답 쓰는 중 · 대기 0 (즉시)", after_rt1["threads"] and after_rt1["threads"][0]["writing"] == 3 and after_rt1["threads"][0]["waiting"] == 0 and after_rt1["bubbleMuse"] == "답 쓰는 중", after_rt1)
            # 2) message INSERT: 재미나이 보고 (지시 B)
            new_msg = {
                "id": str(uuid.uuid4()), "channel": "all", "sender": "gemini", "recipients": ["boss"], "msg_type": "report",
                "origin": "office_direct", "title": None, "body": "주간 영업 보고서 자료 정리 완료 — 이번 주 수주 12건, 해약 3건, TA 5건 확인했습니다.",
                "task_id": ids["ob_key"], "drive_file_id": None, "drive_url": "https://drive.google.com/drive/folders/16Rd9qXZXbesvD-Zwa5Gpb6-G0QOfHOKP",
                "metadata": {"reply_to": ids["ob"]["id"]}, "require_progress_report": False, "read_by": [], "created_at": iso(datetime.datetime.now().astimezone()),
            }
            mock.messages.append(new_msg)
            t0 = time.time()
            pg.evaluate("""(rec) => window.__fakeWS.pushChange('office_messages', 'INSERT', rec, null)""", new_msg)
            wait_for(pg, "(id) => !!document.querySelector(`#chatLog .msg[data-id=\"${id}\"]`)", timeout=3000, arg=new_msg["id"])
            dt_rt = time.time() - t0
            rt2 = pg.evaluate("""(id)=>({thread: SimOffice.threads().filter(t=>t.order.id===id).map(t=>t.stats), bubbleGem: SimOffice.live().gemini.bubble, view: SimOffice.state.view})""", ids["ob"]["id"])
            gp_after = sum(1 for x in mock.calls if x[0] == "GET" and "office_messages" in x[1])
            check("Realtime 메시지 INSERT: 단톡방 즉시 추가 (<1초)", dt_rt < 1.0, f"{dt_rt:.2f}s")
            check("Realtime INSERT → 취합 자동 갱신: 응답 2/3 · 완료 1", rt2["thread"] and rt2["thread"][0]["responded"] == 2 and rt2["thread"][0]["done"] == 1, rt2)
            check("Realtime INSERT → 3D 말풍선 '답 냈어요'", rt2["bubbleGem"] == "답 냈어요", rt2["bubbleGem"])
            print("  realtime 시점 REST GET 증가:", gp_after - gp_before, "(디바운스 재동기화 전이면 0)")

            # --- 지시 전송 (RPC) ---
            pg.evaluate("() => SimOffice.switchView('chat')")
            pg.click("#chatInput")
            pg.fill("#chatInput", "@클로드 내일 오전 일정 확인해줘")
            prev_preview = pg.inner_text("#targetPreview")
            pg.press("#chatInput", "Enter")
            pg.wait_for_timeout(700)
            send1 = pg.evaluate("""() => ({last: SimOffice.state.messages.filter(m=>m.remote).slice(-1)[0], threads: SimOffice.threads().length,
               rows: Array.from(document.querySelectorAll('#chatLog .msg-boss')).slice(-1).map(e=>e.innerText.slice(0,120)), focus: document.activeElement === document.getElementById('chatInput')})""")
            pay = getattr(mock, "last_send_payload", {})
            check("지시 전송: office_send_message RPC — sender boss · msg_type order · recipients ['claude']",
                  pay.get("p_sender") == "boss" and pay.get("p_msg_type") == "order" and pay.get("p_recipients") == ["claude"], pay)
            check("지시 ID 발급: task_id(고유 지시 ID) + metadata.thread_id",
                  str(pay.get("p_task_id", "")).startswith("ord-") and pay.get("p_metadata", {}).get("thread_id") == pay.get("p_task_id"), pay.get("p_task_id"))
            check("전송 후 단톡방에 지시 버블 표시 · 포커스 유지", send1["last"]["msgType"] == "order" and send1["last"]["taskId"] == pay.get("p_task_id") and send1["focus"], send1["rows"])
            check("멘션 미리보기 '@클로드' → 클로드 대리", "클로드" in prev_preview, prev_preview)
            # @ 없이 → recipients ['pickle']
            pg.fill("#chatInput", "오늘 오후 일정 정리해줘")
            pg.press("#chatInput", "Enter")
            pg.wait_for_timeout(700)
            pay2 = getattr(mock, "last_send_payload", {})
            check("멘션 없음 → 피클 대장 배정 (recipients ['pickle'])", pay2.get("p_recipients") == ["pickle"] and pay2.get("p_body") == "오늘 오후 일정 정리해줘", pay2)
            # @에이닷올 → 허용 목록에 all 이 포함된 경우 정상 전송 (recipients ['all'])
            mock.reject_all = False
            pg.fill("#chatInput", "@에이닷올 거래처에 확인 전화 걸어줘")
            pg.press("#chatInput", "Enter")
            pg.wait_for_timeout(900)
            pay3 = getattr(mock, "last_send_payload", {})
            check("@에이닷올 멘션 → recipients ['all'] 정상 전송", pay3.get("p_recipients") == ["all"] and pay3.get("p_msg_type") == "order", pay3.get("p_recipients"))

            # --- 규칙 노트 자동 기록 + 탭 ---
            pg.fill("#chatInput", "앞으로 발표 대본은 3분으로 해줘")
            pg.press("#chatInput", "Enter")
            pg.wait_for_timeout(800)
            pg.click("#tabNotes")
            pg.wait_for_timeout(300)
            notes = pg.evaluate("""() => ({n: SimOffice.state.notes.length, body: SimOffice.state.notes.map(x=>x.body), rows: document.querySelectorAll('#notesList .note-row').length, hint: document.getElementById('noteHint').textContent, local: !!localStorage.getItem('simoffice-v4-room-notes')})""")
            check("규칙 노트: '@ 없는 앞으로…' 자동 기록 + 로컬 저장 + room_notes 동기화", notes["n"] >= 1 and any("발표 대본" in b for b in notes["body"]) and notes["rows"] >= 1 and "동기화" in notes["hint"] and notes["local"], notes)
            pg.fill("#noteInput", "보고서는 항상 표로 정리해줘")
            pg.press("#noteInput", "Enter")
            pg.wait_for_timeout(300)
            notes2 = pg.evaluate("() => ({n: SimOffice.state.notes.length, rows: document.querySelectorAll('#notesList .note-row').length})")
            check("규칙 노트 직접 추가", notes2["n"] == notes["n"] + 1 and notes2["rows"] == notes["n"] + 1, notes2)
            pg.click("#tabChat")

            # --- 6초+ 연속 타이핑 포커스 테스트 (Realtime 이벤트·폴링 중) ---
            pg.evaluate("""() => { window.__ta = document.getElementById('chatInput'); window.__ta.value=''; window.__ta.focus(); }""")
            pg.wait_for_timeout(200)
            typed = ""
            chunks = ["뮤즈 과장 오늘 ", "영업일보 통계 ", "정리해서 ", "보고해줘. ", "추가로 ", "내일 일정도 ", "확인 부탁해."]
            start = time.time()
            i = 0
            while time.time() - start < 6.6:
                ch = chunks[i % len(chunks)]
                pg.keyboard.insert_text(ch)
                typed += ch
                i += 1
                # 타이핑 도중 Realtime 이벤트 2종 주입
                if i == 2:
                    pg.evaluate("""() => window.__fakeWS.pushChange('office_presence', 'UPDATE', {agent_id:'bird', display_name:'버드 사원', role_summary:'메일', status:'working', current_note:'메일 요약 중', last_seen_at:new Date().toISOString(), updated_at:new Date().toISOString()}, null)""")
                if i == 4:
                    pg.evaluate("""(rec) => window.__fakeWS.pushChange('office_messages', 'INSERT', rec, null)""", {
                        "id": str(uuid.uuid4()), "channel": "all", "sender": "bird", "recipients": ["boss"], "msg_type": "progress",
                        "origin": "office_direct", "title": None, "body": "중요 메일 3건 요약 중입니다.", "task_id": ids["ob_key"], "drive_url": None,
                        "metadata": {"reply_to": ids["ob"]["id"]}, "read_by": [], "created_at": iso(datetime.datetime.now().astimezone()),
                    })
                pg.wait_for_timeout(420)
            foc = pg.evaluate("""() => ({same: document.activeElement === window.__ta, connected: window.__ta.isConnected, val: window.__ta.value, len: window.__ta.value.length})""")
            check("6초+ 연속 타이핑: textarea DOM 동일 · 포커스 유지 · 입력값 보존",
                  foc["same"] and foc["connected"] and foc["val"] == typed and len(typed) > 60, {"len": len(typed), "got": foc["len"], "same": foc["same"]})
            pg.evaluate("() => { window.__ta.value=''; window.__ta.dispatchEvent(new Event('input')); }")

            check("데스크톱 테스트: pageerror/console.error 0", len(c.errors) + len(c.cerrors) == 0, c.errors[:3] + c.cerrors[:3])
            overflow = pg.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
               comp: (()=>{const r=document.getElementById('composer').getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]})(),
               inp: (()=>{const r=document.getElementById('chatInput').getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]})()})""")
            check("데스크톱 1440×900: 가로/세로 넘침 없음 · 입력창 화면 안", overflow["sw"] <= overflow["iw"] and overflow["sh"] <= overflow["ih"] and overflow["comp"][1] <= 900 and overflow["inp"][3] <= 900, overflow)
            c.close()

            # ================= 3. 캡처 (깨끗한 시나리오) =================
            # 3-1. 데스크톱 단톡방
            mock2, ids2 = make_scenario()
            c = Ctx(b, {"width": 1440, "height": 900}, mock=mock2)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'live'", timeout=15000)
            c.page.wait_for_timeout(2600)
            shot(c.page, "preview_v4_desktop.png")
            # 3-2. 데스크톱 취합 탭 (추가 캡처)
            c.page.click("#tabDigest")
            c.page.wait_for_timeout(500)
            # B 카드의 클로드 펼치기
            c.page.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); if(card){ const b = Array.from(card.querySelectorAll('.d-agent-head')).find(x=>x.innerText.includes('클로드')); b && b.click(); } }""", ids2["ob"]["id"])
            c.page.wait_for_timeout(400)
            shot(c.page, "preview_v4_digest.png")
            errs_cap = len(c.errors) + len(c.cerrors)
            c.close()

            # 3-3. 폴더블 1200×1080 — 취합 탭 + 잘림 없음
            mock3, ids3 = make_scenario()
            c = Ctx(b, {"width": 1200, "height": 1080}, mock=mock3)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'live'", timeout=15000)
            c.page.wait_for_timeout(1500)
            c.page.click("#tabDigest")
            c.page.wait_for_timeout(300)
            c.page.evaluate("""(id) => { const card = document.querySelector(`.d-card[data-thread="${id}"]`); if(card){ const b = Array.from(card.querySelectorAll('.d-agent-head')).find(x=>x.innerText.includes('클로드')); b && b.click(); } }""", ids3["ob"]["id"])
            c.page.wait_for_timeout(2400)
            fold = c.page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
               office: (()=>{const r=document.getElementById('officePane').getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]})(),
               chat: (()=>{const r=document.getElementById('chatPane').getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]})(),
               canvas: (()=>{const c=document.querySelector('#office3d canvas'); const r=c.getBoundingClientRect(); return [Math.round(r.width),Math.round(r.height)]})(),
               digestScroll: (()=>{const e=document.getElementById('digestList'); return [e.scrollHeight, e.clientHeight]})(),
               cards: document.querySelectorAll('.d-card').length })""")
            check("폴더블 1200×1080: 넘침 없음 · 3D·단톡방 패널 화면 안 · 취합 카드 3장",
                  fold["sw"] <= 1200 and fold["sh"] <= 1080 and fold["office"][3] <= 1080 and fold["chat"][2] <= 1200 and fold["cards"] == 3 and fold["canvas"][0] > 300, fold)
            shot(c.page, "preview_v4_fold.png")
            check("폴더블: pageerror/console.error 0", len(c.errors) + len(c.cerrors) == 0, c.errors[:3] + c.cerrors[:3])
            c.close()

            # 3-4. 모바일 390×844 — 위 3D + 아래 단톡방 + 입력창
            mock4, ids4 = make_scenario()
            c = Ctx(b, {"width": 390, "height": 844}, mobile=True, mock=mock4, dsf=2)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'live'", timeout=15000)
            c.page.wait_for_timeout(2600)
            mob = c.page.evaluate("""() => ({sw: document.documentElement.scrollWidth, iw: innerWidth, sh: document.documentElement.scrollHeight, ih: innerHeight,
               office: (()=>{const r=document.getElementById('officePane').getBoundingClientRect(); return [Math.round(r.top),Math.round(r.bottom),Math.round(r.height)]})(),
               chat: (()=>{const r=document.getElementById('chatPane').getBoundingClientRect(); return [Math.round(r.top),Math.round(r.bottom),Math.round(r.height)]})(),
               comp: (()=>{const r=document.getElementById('composer').getBoundingClientRect(); return [Math.round(r.top),Math.round(r.bottom)]})(),
               inp: (()=>{const r=document.getElementById('chatInput').getBoundingClientRect(); return [Math.round(r.left),Math.round(r.top),Math.round(r.right),Math.round(r.bottom)]})(),
               log: (()=>{const e=document.getElementById('chatLog'); return [e.scrollHeight, e.clientHeight]})(),
               canvas: !!document.querySelector('#office3d canvas'), tags: document.querySelectorAll('.o3-tag').length})""")
            check("모바일 390×844: 위 3D(190px+) · 아래 단톡방 · 입력창 화면 안 · 가로 넘침 없음",
                  mob["sw"] <= 390 and mob["sh"] <= 844 and 180 <= mob["office"][2] < 420 and mob["chat"][1] >= mob["office"][1] and mob["comp"][1] <= 844 and mob["inp"][3] <= 844 and mob["canvas"], mob)
            shot(c.page, "preview_v4_mobile.png")
            # 모바일 취합 탭 캡처(추가)
            c.page.click("#tabDigest")
            c.page.wait_for_timeout(500)
            shot(c.page, "preview_v4_mobile_digest.png")
            c.page.click("#tabChat")
            # 모바일 접기
            c.page.click("#officeToggle")
            c.page.wait_for_timeout(300)
            col = c.page.evaluate("""() => ({h: Math.round(document.getElementById('officePane').getBoundingClientRect().height), chatH: Math.round(document.getElementById('chatPane').getBoundingClientRect().height), label: document.getElementById('officeToggle').textContent})""")
            check("모바일 3D 접기 → 단톡방 확장", col["h"] <= 60 and col["chatH"] > 700, col)
            check("모바일: pageerror/console.error 0", len(c.errors) + len(c.cerrors) == 0, c.errors[:3] + c.cerrors[:3])
            c.close()

            # ================= 4. Realtime 실패 → 🟡 폴링 폴백 =================
            mock5, _ = make_scenario()
            c = Ctx(b, {"width": 1280, "height": 800}, mock=mock5, init_script="window.__fakeWS_FAIL_ALL = true;")
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'polling'", timeout=15000)
            c.page.wait_for_timeout(400)
            pol = c.page.evaluate("""() => ({badge: document.getElementById('rtBadge').textContent, cls: document.getElementById('rtBadge').className, msgs: SimOffice.state.messages.length, threads: SimOffice.threads().length})""")
            check("Realtime 실패: 배지 🟡 폴링 자동 폴백 · REST 데이터 표시 유지", "🟡 폴링" in pol["badge"] and "is-poll" in pol["cls"] and pol["msgs"] == 7 and pol["threads"] == 3, pol)
            c.close()

            # ================= 4b. 'all' 수신 허용 목록 밖일 때 → 피클 경유 폴백 =================
            mock8, _ = make_scenario()   # reject_all=True (기본)
            c = Ctx(b, {"width": 1280, "height": 800}, mock=mock8)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected && SimOffice.state.rt.state === 'live'", timeout=15000)
            c.page.wait_for_timeout(400)
            c.page.click("#chatInput")
            c.page.fill("#chatInput", "@에이닷올 거래처에 확인 전화 걸어줘")
            c.page.press("#chatInput", "Enter")
            c.page.wait_for_timeout(900)
            pay8 = getattr(mock8, "last_send_payload", {})
            fb = c.page.evaluate("() => ({notices: Array.from(document.querySelectorAll('.sys-note')).map(e=>e.innerText).filter(t=>t.includes('에이닷올')), last: SimOffice.state.messages.filter(m=>m.remote).slice(-1)[0].recipients})")
            check("@에이닷올(수신 허용 목록 밖 400) → 피클 대장 경유 자동 재전송 + 안내", pay8.get("p_recipients") == ["pickle"] and any("에이닷올" in n for n in fb["notices"]), {"pay": pay8.get("p_recipients"), "fb": fb})
            # 이 컨텍스트의 console 400 은 모의 서버가 의도적으로 거절한 것 — JS 오류(pageerror)는 0 이어야 한다
            check("폴백 테스트: pageerror 0 (의도한 400 외 JS 오류 없음)", len(c.errors) == 0 and all("Failed to load resource" in x for x in c.cerrors), {"pageerror": c.errors[:2], "console": c.cerrors[:2]})
            c.close()

            # ================= 5. WebGL 불가 폴백 =================
            mock6, _ = make_scenario()
            no_gl = """
              (function(){ const orig = HTMLCanvasElement.prototype.getContext;
                HTMLCanvasElement.prototype.getContext = function(type){ if(/webgl/i.test(String(type))) return null; return orig.apply(this, arguments); }; })();
            """
            c = Ctx(b, {"width": 1280, "height": 800}, mock=mock6, init_script=no_gl)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected", timeout=15000)
            c.page.wait_for_timeout(1200)
            fbk = c.page.evaluate("""() => ({failed: SimOffice.officeFailed(), fallbackHidden: document.getElementById('officeFallback').hidden, agents: document.querySelectorAll('#fallbackGrid .fb-agent').length, note: document.querySelector('.fb-note') ? document.querySelector('.fb-note').textContent : '', cells: document.querySelectorAll('#chatLog .msg').length})""")
            check("WebGL 불가: 2D 폴백 안내 + 7인 상태 카드 · 단톡방 정상", fbk["failed"] and fbk["fallbackHidden"] is False and fbk["agents"] == 7 and fbk["cells"] > 0, fbk)
            shot(c.page, "tests/_v4_webgl_fallback.png")
            c.close()

            # ================= 6. room_notes 테이블 없음 → 로컬 전용 폴백 =================
            mock7, _ = make_scenario()
            mock7.notes_supported = False
            c = Ctx(b, {"width": 1280, "height": 800}, mock=mock7)
            c.goto()
            wait_for(c.page, "() => SimOffice.state.connected", timeout=15000)
            c.page.wait_for_timeout(700)
            c.page.click("#tabNotes")
            c.page.wait_for_timeout(300)
            nh = c.page.evaluate("() => ({hint: document.getElementById('noteHint').textContent, remote: SimOffice.state.notesRemote})")
            check("room_notes 테이블 없음: 이 기기 저장 안내 + 앱 정상", "room_notes" in nh["hint"] and nh["remote"] == "none", nh)
            c.close()

            b.close()
    finally:
        srv.terminate()

    fails = [r for r in RESULTS if not r["ok"]]
    print(f"\n==== V4 VERIFY: {len(RESULTS) - len(fails)}/{len(RESULTS)} PASS, {len(fails)} FAIL ====")
    for f in fails:
        print("FAILED:", f["name"], "—", f["detail"][:300])
    with open(os.path.join(ROOT, "tests", "_v4_report.json"), "w") as fp:
        json.dump({"results": RESULTS, "pass": len(RESULTS) - len(fails), "total": len(RESULTS)}, fp, ensure_ascii=False, indent=1)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
