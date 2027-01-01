#!/usr/bin/env python3
"""SIM Office (심 오피스) 7인 확정 버전 — Playwright 검증 + 최종 캡처.

산출 캡처:
  preview_sim_office_desktop.png   7인 PC 첫 화면 (에이닷올 주임이 중앙 오른쪽 책상에 착석)
  preview_sim_office_chat.png      💬 단톡방 — @에이닷올 호출·오더·진도 보고·전달 배지
  preview_sim_office_mobile.png    모바일 390×844 — Work Board 7행 높이 보정
  preview_sim_office_meeting.png   전 직원 7인 회의 (6좌석)
  preview_sim_office_workboard.png 공용 워크보드 (7인 필터)
"""
import json, os, subprocess, sys, time
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PORT = 8783
BASE = f"http://127.0.0.1:{PORT}"

report = []
problems = 0


def check(name, ok, detail=None):
    global problems
    report.append((name, bool(ok), detail))
    if not ok:
        problems += 1
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(detail)[:230]) if detail is not None else ""))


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


def new_page(browser, viewport, dsf=1, mobile=False):
    ctx = browser.new_context(viewport=viewport, device_scale_factor=dsf, is_mobile=mobile, has_touch=mobile,
                              locale="ko-KR", timezone_id="Asia/Seoul")
    page = ctx.new_page()
    logs = {"errors": [], "console": []}
    page.on("pageerror", lambda e: logs["errors"].append(str(e)))
    page.on("console", lambda m: logs["console"].append(m.text) if m.type == "error" else None)
    return ctx, page, logs


def rects(page):
    return page.evaluate("""() => {
      const A = window.AIOffice;
      const st = document.querySelector('#stage').getBoundingClientRect();
      return { stage: [Math.round(st.left), Math.round(st.top), Math.round(st.width), Math.round(st.height)], agents: A.AGENTS.map(a => {
        const el = document.querySelector('.agent[data-agent="' + a.id + '"]');
        const tag = el.querySelector('.tag').getBoundingClientRect();
        const bub = el.querySelector('.bubble').getBoundingClientRect();
        const ch = el.querySelector('.char').getBoundingClientRect();
        const lap = el.querySelector('.prop-laptop');
        const lapR = lap ? lap.getBoundingClientRect() : null;
        return { id: a.id, st: A.agentStatus(a), pos: [+A.RT[a.id].pos.x.toFixed(1), +A.RT[a.id].pos.y.toFixed(1)],
          dest: A.RT[a.id].destKey, atDest: A.RT[a.id].atDest, inside: A.RT[a.id].inside,
          tag: [tag.left, tag.top, tag.right, tag.bottom], bub: [bub.left, bub.top, bub.right, bub.bottom], char: [ch.left, ch.top, ch.right, ch.bottom],
          laptop: lapR && lapR.width > 0 ? { w: Math.round(lapR.width), h: Math.round(lapR.height), disp: getComputedStyle(lap).display } : null };
      })};
    }""")


def overlap(a, b):
    return not (a[2] <= b[0] + 0.5 or b[2] <= a[0] + 0.5 or a[3] <= b[1] + 0.5 or b[3] <= a[1] + 0.5)


def bubble_overlaps(page):
    r = rects(page)
    ags = r["agents"]
    out = {"bb": [], "bt": [], "tt": []}
    for i in range(len(ags)):
        for j in range(i + 1, len(ags)):
            A, B = ags[i], ags[j]
            if overlap(A["bub"], B["bub"]):
                out["bb"].append((A["id"], B["id"]))
            if overlap(A["bub"], B["tag"]):
                out["bt"].append((A["id"], B["id"]))
            if overlap(B["bub"], A["tag"]):
                out["bt"].append((B["id"], A["id"]))
            if overlap(A["tag"], B["tag"]):
                out["tt"].append((A["id"], B["id"]))
    return out, r


def main():
    srv = start_server()
    try:
        with sync_playwright() as p:
            browser = launch(p)

            # ================= A. PC 7인 첫 화면 =================
            ctx, page, logs = new_page(browser, {"width": 1280, "height": 800})
            page.goto(f"{BASE}/index.html", wait_until="load")
            page.wait_for_timeout(1100)
            page.screenshot(path=os.path.join(ROOT, "preview_sim_office_desktop.png"))
            bad, r0 = bubble_overlaps(page)
            ids = [a["id"] for a in r0["agents"]]
            check("7인 조직도 렌더 (pickle·claude·gemini·gpt·muse·bird·all)", ids == ["pickle", "claude", "gemini", "gpt", "muse", "bird", "all"], ids)

            brand = page.evaluate("() => ({ title: document.title, h1: document.querySelector('.brand-txt h1').textContent.trim(), p: document.querySelector('.brand-txt p').textContent.trim() })")
            check("브랜딩: 타이틀·헤더 'SIM Office (심 오피스)' + 7명 표기",
                  "SIM Office (심 오피스)" in brand["title"] and brand["h1"] == "SIM Office (심 오피스)" and "7명" in brand["p"], brand)

            amap = {a["id"]: a for a in r0["agents"]}
            a_all = amap["all"]
            check("에이닷올 주임 중앙 오른쪽 책상 착석 (65.6, 53.6 · home_all)",
                  abs(a_all["pos"][0] - 65.6) <= 0.3 and abs(a_all["pos"][1] - 53.6) <= 0.3 and a_all["dest"] == "home_all" and a_all["atDest"], a_all)
            check("에이닷올 주임 첫 화면 작업 중 + 미니 노트북 표시",
                  a_all["st"] == "working" and a_all["laptop"] and a_all["laptop"]["w"] >= 30 and a_all["laptop"]["disp"] != "none", {"st": a_all["st"], "laptop": a_all["laptop"]})
            check("뮤즈 과장 창가 바 테이블 자리로 이동 (65.6,53.6 책상과 겹침 없음)",
                  abs(amap["muse"]["pos"][0] - 87.0) <= 0.3 or amap["muse"]["dest"] in ("sofaA",), {"muse": amap["muse"]["pos"], "dest": amap["muse"]["dest"]})
            # 에이닷올 ↔ 다른 캐릭터 외형 겹침(같은 책상 중복 배치) 없음
            dup = [x["id"] for x in r0["agents"] if x["id"] != "all" and abs(x["pos"][0] - 65.6) < 4 and abs(x["pos"][1] - 53.6) < 5]
            check("같은 책상 중복 배치 없음 (에이닷올 책상에 다른 직원 없음)", len(dup) == 0, dup)
            check("PC 첫 화면 말풍선·이름표 겹침 0 (말풍선↔말풍선 · 말풍선↔이름표 · 이름표↔이름표)",
                  len(bad["bb"]) == 0 and len(bad["bt"]) == 0 and len(bad["tt"]) == 0, bad)

            # Work Board 카드 7개 · 각 카드 행 높이 정상
            wb = page.evaluate("""() => Array.from(document.querySelectorAll('.wb-card')).map(c => { const r = c.getBoundingClientRect();
                const t = c.querySelector('.wb-top').getBoundingClientRect(), k = c.querySelector('.wb-task').getBoundingClientRect(), f = c.querySelector('.wb-foot').getBoundingClientRect();
                return { name: c.querySelector('.wb-name').textContent, title: c.getAttribute('aria-label'), h: Math.round(r.height), nameW: Math.round(c.querySelector('.wb-name').getBoundingClientRect().width), nameScroll: c.querySelector('.wb-name').scrollWidth,
                  rows: [Math.round(t.bottom - k.top), Math.round(k.bottom - f.top)] }; })""")
            check("Work Board 카드 7개 (PC)", len(wb) == 7 and any("에이닷올" in c["name"] for c in wb), [c["name"] for c in wb])
            check("PC Work Board 카드 내부 행 겹침 없음(이름줄↔업무줄↔진행줄)", all(c["rows"][0] <= 1 and c["rows"][1] <= 1 for c in wb), [(c["name"], c["rows"]) for c in wb])
            check("PC Work Board 이름 잘림 없음 (7열 카드)", all(c["nameScroll"] <= c["nameW"] + 2 for c in wb), [(c["name"], c["nameW"], c["nameScroll"]) for c in wb])

            # 스킬 요약 · 스킬 카드 — 지시 패킷에 자동 포함
            pkt = page.evaluate("""() => { const A = window.AIOffice; const t = A.state.tasks.find(x => x.id === 't-call');
                const p = A.buildDispatchPacket(t, '에이닷올 주임');
                const t2 = A.state.tasks.find(x => x.id === 't-game');
                const p2 = A.buildDispatchPacket(t2, '클로드 대리');
                return { ver: p.packet_version, card: p.skill_card, sum: p.skill_summary, instr: p.instructions_ko.slice(0, 260),
                         p2card: p2.skill_card, p2sum: p2.skill_summary, origin: p.origin_default }; }""")
            check("buildDispatchPacket: skill_summary 한 줄 + skill_card 자동 포함 (에이닷올)",
                  pkt["card"] == "skills/all.md" and "에이닷올" in pkt["sum"] and "강점 스킬" in pkt["instr"] and pkt["p2card"] == "skills/claude.md" and pkt["origin"] == "office_direct", {k: pkt[k] for k in ("ver", "card", "p2card", "sum")})
            check("A. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            # ================= B. 명령 라우팅 (에이닷올 키워드) =================
            ctx, page, logs = new_page(browser, {"width": 1280, "height": 800})
            page.goto(f"{BASE}/index.html", wait_until="load")
            page.wait_for_timeout(900)
            routed = page.evaluate("""() => { const A = window.AIOffice;
                const r1 = A.commandAssign('거래처 담당자한테 전화 대신 걸어서 일정 확인해줘', null, {});
                const r2 = A.commandAssign('주민등록등본 증명서 발급 방법과 정부 혜택 정리해줘', null, {});
                const r3 = A.commandAssign('내일 서울에서 부산 KTX 예매 알아봐', null, {});
                return { r1: r1.chain, r2: r2.chain, r3: r3.chain }; }""")
            check("명령 라우팅 → '전화 대신 걸기' = 에이닷올 주임", routed["r1"][0] == "all", routed["r1"])
            check("명령 라우팅 → '증명서·정부 혜택' = 에이닷올 주임", routed["r2"][0] == "all", routed["r2"])
            check("명령 라우팅 → 'KTX 예매' = 에이닷올 주임", routed["r3"][0] == "all", routed["r3"])
            check("B. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            # ================= C. 💬 단톡방 — @에이닷올 호출·오더·진도 보고 =================
            ctx, page, logs = new_page(browser, {"width": 1280, "height": 800})
            page.goto(f"{BASE}/index.html", wait_until="load")
            page.wait_for_timeout(900)
            page.click("#chatBtn")
            page.wait_for_timeout(300)
            chips = page.evaluate("() => Array.from(document.querySelectorAll('.chat-chip')).map(c => c.textContent)")
            check("단톡방 수신자 칩 8개 (@전체 ~ @에이닷올)", chips == ["@전체", "@피클", "@클로드", "@재미나이", "@GPT", "@뮤즈", "@버드", "@에이닷올"], chips)
            page.click('.chat-chip[data-chat-target="all"]')
            page.wait_for_timeout(150)
            pres = page.evaluate("() => ({ chk: document.querySelector('#chatPickle').checked, dis: document.querySelector('#chatPickle').disabled })")
            check("@에이닷올 선택 시 ☑ 피클 실장 동석 활성", pres["chk"] and not pres["dis"], pres)
            page.fill("#chatInput", "@에이닷올 거래처에 전화 대신 걸어서 일정 확인해줘")
            page.click("#chatOrderBtn")
            page.wait_for_timeout(800)
            page.fill("#chatInput", "@에이닷올 일 어디까지 됐어?")
            page.click("#chatReportBtn")
            page.wait_for_timeout(800)
            page.screenshot(path=os.path.join(ROOT, "preview_sim_office_chat.png"))
            chat = page.evaluate("""() => { const A = window.AIOffice; const s = A.state;
              const t = s.tasks.find(x => x.assignee === 'all' && x.title.indexOf('전화 대신 걸어서') >= 0);
              return { msgs: s.chat.map(m => ({ from: m.from, to: m.to, kind: m.kind, text: m.text, taskId: m.taskId })),
                task: t ? { id: t.id, assignee: t.assignee, status: t.status, title: t.title, skill: t.dispatch_packet && t.dispatch_packet.skill_summary } : null,
                badges: Array.from(document.querySelectorAll('.chat-badge')).map(b => b.textContent),
                copyBtn: document.querySelectorAll('.chat-deliver .chat-copy').length,
                seqs: Object.values(A.SEQS).map(x => x.kind),
                av: Array.from(document.querySelectorAll('.chat-av')).length }; }""")
            msgs = chat["msgs"]
            order_ok = any(m["from"] == "user" and m["kind"] == "order" and m["to"] == "all" and "@에이닷올" in m["text"] for m in msgs)
            present_ok = any(m["from"] == "pickle" and m["kind"] == "present" and "사전 브리핑" in m["text"] and "에이닷올" in m["text"] for m in msgs)
            reply_ok = any(m["from"] == "all" and m["kind"] == "reply" for m in msgs)
            report_ok = any(m["from"] == "all" and m["kind"] == "report" and ("진행 중" in m["text"] or "검수 대기" in m["text"] or "기다리는 중" in m["text"] or "대기" in m["text"]) for m in msgs)
            check("단톡방: @에이닷올 오더 → 피클 실장 동석 코멘트 → 에이닷올 주임 답장",
                  order_ok and present_ok and reply_ok, {"order": order_ok, "present": present_ok, "reply": reply_ok})
            check("단톡방: @에이닷올 진도 보고 수신", report_ok, [m["text"][:70] for m in msgs if m["kind"] == "report"][1:2])
            check("단톡방 오더 → 에이닷올 주임 업무 배정 + 지시 패킷에 강점 스킬 포함",
                  bool(chat["task"] and chat["task"]["assignee"] == "all" and chat["task"]["skill"] and "에이닷올" in chat["task"]["skill"]), chat["task"] and {k: chat["task"][k] for k in ("assignee", "status", "title")})
            check("단톡방 전달 배지 + [지시서 복사] 버튼", any("간접(피클 실장 브리지)" in b for b in chat["badges"]) and chat["copyBtn"] >= 1, chat["badges"][:2])
            check("C. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            # ================= D. 모바일 390×844 — Work Board 7행 높이 보정 =================
            ctx, page, logs = new_page(browser, {"width": 390, "height": 844}, mobile=True)
            page.goto(f"{BASE}/index.html", wait_until="load")
            page.wait_for_timeout(1100)
            page.screenshot(path=os.path.join(ROOT, "preview_sim_office_mobile.png"))
            badm, rm = bubble_overlaps(page)
            check("모바일 이름표 겹침 0 + 말풍선↔말풍선 겹침 0 (378px 미니 스테이지)", len(badm["tt"]) == 0 and len(badm["bb"]) == 0, {"tt": badm["tt"], "bb": badm["bb"], "bt_info": badm["bt"]})
            print("  (info) 모바일 말풍선↔이름표 미세 겹침:", badm["bt"])
            mrows = page.evaluate("""() => { const list = document.querySelector('#wbList'); const lr = list.getBoundingClientRect();
              const rows = Array.from(document.querySelectorAll('.wb-card')).map(c => { const r = c.getBoundingClientRect();
                const t = c.querySelector('.wb-top').getBoundingClientRect(), k = c.querySelector('.wb-task').getBoundingClientRect(), f = c.querySelector('.wb-foot').getBoundingClientRect();
                const nm = c.querySelector('.wb-name').getBoundingClientRect();
                return { name: c.querySelector('.wb-name').textContent, h: Math.round(r.height), top: [Math.round(t.top), Math.round(t.bottom)], task: [Math.round(k.top), Math.round(k.bottom)], foot: [Math.round(f.top), Math.round(f.bottom)],
                  nameH: Math.round(nm.height), overflow: getComputedStyle(c).overflow }; });
              return { rows, list: { top: Math.round(lr.top), bottom: Math.round(lr.bottom), h: Math.round(lr.height), scrollH: list.scrollHeight, clientH: list.clientHeight } }; }""")
            rows = mrows["rows"]
            check("모바일 Work Board 7행 모두 표시 (스크롤 없이 7인 전원 보임)",
                  len(rows) == 7 and mrows["list"]["scrollH"] <= mrows["list"]["clientH"] + 2 and rows[-1]["foot"][1] <= mrows["list"]["bottom"] + 1,
                  {"n": len(rows), "list": mrows["list"], "lastFoot": rows[-1]["foot"]})
            line_ok = all(c["top"][1] <= c["task"][0] + 1 and c["task"][1] <= c["foot"][0] + 1 and c["h"] >= 46 for c in rows)
            check("모바일 Work Board 행 높이 정상 (이름줄↔업무줄↔진행줄 겹침 0 · 카드 ≥ 46px)", line_ok, [(c["name"], c["h"], c["top"], c["task"], c["foot"]) for c in rows if not (c["top"][1] <= c["task"][0] + 1 and c["task"][1] <= c["foot"][0] + 1 and c["h"] >= 46)] or rows[0])
            check("모바일 이름줄 잘림 없음 (line-height 정상)", all(c["nameH"] >= 14 for c in rows), [(c["name"], c["nameH"]) for c in rows])
            page.tap("#chatBtn")
            page.wait_for_timeout(400)
            mob_chat = page.evaluate("() => ({ open: document.body.classList.contains('chat-open'), chips: document.querySelectorAll('.chat-chip').length })")
            check("모바일 단톡방 바텀시트 + 수신자 칩 8개", mob_chat["open"] and mob_chat["chips"] == 8, mob_chat)
            page.screenshot(path=os.path.join(ROOT, "tests", "_sim_office_mobile_chat.png"))
            check("D. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            # ================= E. 전 직원 7인 회의 (6좌석) =================
            ctx, page, logs = new_page(browser, {"width": 1280, "height": 800})
            page.goto(f"{BASE}/index.html", wait_until="load")
            page.wait_for_timeout(900)
            page.click("#meetBtn")
            page.wait_for_timeout(5200)
            page.screenshot(path=os.path.join(ROOT, "preview_sim_office_meeting.png"))
            bad3, r3 = bubble_overlaps(page)
            a3 = {a["id"]: a for a in r3["agents"]}
            seated = all(a3[i]["st"] == "meeting" and 10 < a3[i]["pos"][0] < 37 and 4 < a3[i]["pos"][1] < 40 for i in a3)
            check("전 직원 7인 회의실 입장 (발표자 1 + 좌석 6, 에이닷올 포함)", seated and abs(a3["all"]["pos"][0] - 20.5) < 1.2, {i: a3[i]["pos"] for i in a3})
            check("전 직원 회의 말풍선 겹침 0 (말풍선↔말풍선 · 말풍선↔이름표)", len(bad3["bb"]) == 0 and len(bad3["bt"]) == 0, bad3)
            check("E. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            # ================= F. 공용 워크보드 (workboard.html) 7인 =================
            ctx, page, logs = new_page(browser, {"width": 1280, "height": 800})
            page.goto(f"{BASE}/workboard.html", wait_until="load")
            page.wait_for_timeout(900)
            wb = page.evaluate("""() => ({ title: document.title, h1: document.querySelector('.brand h1').textContent.trim(),
                chips: Array.from(document.querySelectorAll('#filterChips .fchip')).map(c => c.textContent.replace(/\\s+/g, ' ').trim()),
                kpi: Array.from(document.querySelectorAll('.kpi')).map(k => k.querySelector('.k-label').textContent + ':' + k.querySelector('.k-val').textContent) })""")
            check("workboard.html: SIM Office 브랜딩 + AI 필터 8개(전체+7인) + 활성 AI / 7",
                  "SIM Office" in wb["title"] and len(wb["chips"]) == 8 and any("에이닷올 주임" in c for c in wb["chips"]) and any("/ 7" in k for k in wb["kpi"]), {"chips": wb["chips"], "kpi": wb["kpi"]})
            page.screenshot(path=os.path.join(ROOT, "preview_sim_office_workboard.png"))
            check("F. pageerror 0 / console.error 0", not logs["errors"] and not logs["console"], {"err": logs["errors"][:3], "console": logs["console"][:3]})
            ctx.close()

            browser.close()
    finally:
        srv.terminate()

    print("=" * 60)
    print("TOTAL FAILS:", problems)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
