/* =========================================================
   SIM Office (심 오피스) v4 — 피클 대장판 · 3D 사무실 · 실시간 단톡방 · 결과 취합
   · 왼쪽: 3D 아이소메트릭 사무실(office3d.js, three@0.170.0) — 7인 + 피클 대장 + 회의 탁자 + 소파 + Drive 자료실
   · 오른쪽: 실시간 단톡방 · 📊 취합 보드 · 📝 규칙 노트
   · 실데이터 전용(Real-Data-Only): 가짜 시드 업무·가짜 AI 응답·가짜 취합 요약 0건.
     Supabase(office_messages · office_presence)의 실제 row 만 표시한다.
   · Supabase Realtime(postgres_changes) 구독 + 실패 시 15초 폴링 자동 폴백 (🟢 실시간 / 🟡 폴링)
   · 입력창(textarea)은 절대 다시 만들지 않는다 — 메시지/취합 카드만 부분 갱신.
   ========================================================= */
(function () {
  'use strict';

  /* ============ 0. 상수 ============ */
  const VERSION = 'v4-2027-01-02';
  const CONFIG_KEY = 'ai-office-real-config';          // 기존 v7 과 같은 키 — 이미 입력한 Supabase 설정을 그대로 승계
  const LOCAL_MSG_KEY = 'simoffice-v4-local-messages';
  const NOTES_KEY = 'simoffice-v4-room-notes';
  const POLL_MS = 15000;
  const DRIVE_URL_FIXED = 'https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8'; // AI-Office 루트
  const DRIVE_SKILLS_URL = 'https://drive.google.com/drive/folders/1kIib4YwveGWNEIZi1f7YuLAYeSvXMvF4';

  const AGENTS = [
    { id: 'pickle', name: '피클 실장', short: '피클', nick: '@피클', role: '실장 · 대장', color: '#10b981', dark: '#047857', tint: '#ecfdf5' },
    { id: 'claude', name: '클로드 대리', short: '클로드', nick: '@클로드', role: '대리', color: '#f97316', dark: '#c2410c', tint: '#fff7ed' },
    { id: 'gemini', name: '재미나이 대리', short: '재미나이', nick: '@재미나이', role: '대리', color: '#8b5cf6', dark: '#6d28d9', tint: '#f5f3ff' },
    { id: 'gpt', name: 'GPT 사원', short: 'GPT', nick: '@GPT', role: '사원', color: '#22c55e', dark: '#15803d', tint: '#f0fdf4' },
    { id: 'muse', name: '뮤즈 과장', short: '뮤즈', nick: '@뮤즈', role: '과장', color: '#3b82f6', dark: '#1d4ed8', tint: '#eff6ff' },
    { id: 'bird', name: '버드 사원', short: '버드', nick: '@버드', role: '사원', color: '#f59e0b', dark: '#b45309', tint: '#fffbeb' },
    { id: 'all', name: '에이닷올 주임', short: '에이닷올', nick: '@에이닷올', role: '주임', color: '#ef4444', dark: '#b91c1c', tint: '#fef2f2' }
  ];
  const A = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
  const isAgentId = (id) => Object.prototype.hasOwnProperty.call(A, id);

  /* 멘션 별칭 → agent id */
  const MENTION_RULES = [
    { re: /@(?:모두|전체)/, all: true },
    { id: 'pickle', re: /@(?:피클)(?:\s*(?:실장|대장))?/ },
    { id: 'claude', re: /@(?:클로드)(?:\s*(?:대리))?/ },
    { id: 'gemini', re: /@(?:재미나이|제미나이)/ },
    { id: 'gpt', re: /@(?:gpt|챗gpt|챗GPT|지피티|챗지피티)/i },
    { id: 'muse', re: /@(?:뮤즈)(?:\s*(?:과장))?/ },
    { id: 'bird', re: /@(?:버드)(?:\s*(?:사원))?/ },
    { id: 'all', re: /@(?:에이닷올|에이닷|a\.?ll)/i }
  ];
  const QUICK_MENTIONS = ['@모두', '@피클', '@클로드', '@재미나이', '@GPT', '@뮤즈', '@버드', '@에이닷올'];

  const MSG_TYPE = { order: '지시', progress: '진행', report: '보고', handoff: '인수인계', file_arrived: '자료', alert: '알림', ack: '확인', chat: '대화', result: '결과', error: '오류' };
  const RESPONSE_TYPES = new Set(['progress', 'report', 'handoff', 'alert', 'file_arrived', 'ack', 'chat', 'result', 'error']);
  const DONE_TYPES = new Set(['report', 'handoff', 'file_arrived', 'result']);
  const STATUS_LABEL = { idle: '대기 중', working: '작업 중', meeting: '회의 중', resting: '휴식 중', sleeping: '졸고 있음', off_duty: '퇴근' };

  /* ============ 1. 유틸 ============ */
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad2 = (n) => String(n).padStart(2, '0');
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const truncate = (s, n) => { s = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const fmtTime = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const fmtDate = (ts) => { const d = new Date(ts); return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${['일', '월', '화', '수', '목', '금', '토'][d.getDay()]}요일`; };
  const sameDay = (a, b) => { const x = new Date(a), y = new Date(b); return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate(); };
  const ago = (ts) => {
    if (!ts) return '';
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return s + '초 전';
    if (s < 3600) return Math.floor(s / 60) + '분 전';
    if (s < 86400) return Math.floor(s / 3600) + '시간 전';
    return Math.floor(s / 86400) + '일 전';
  };
  const shortId = (id) => { const s = String(id || ''); return s.length > 8 ? s.slice(-8) : s; };
  /* 지시 라벨 — 고유 지시 ID(task_id: ord-0102-k7q2)가 있으면 그것을, 없으면 메시지 UUID 앞 8자 */
  const orderLabel = (m) => m && m.taskId ? '#' + String(m.taskId).replace(/^ord-/, '') : '#' + String((m && m.id) || '').slice(0, 8);

  /* ============ 2. 상태 ============ */
  const S = {
    cfg: null,
    connected: false, loading: false, error: '', syncedAt: 0,
    presence: {},       // agent_id → office_presence row
    messages: [],       // 정규화된 메시지 (원격 + 로컬), created_at asc
    localMessages: [],  // Supabase 미연결/실패 시 기기 임시 기록
    threads: [],        // 취합용 지시 스레드
    notes: [],          // 규칙 노트
    notesRemote: 'unknown', // 'unknown' | 'ok' | 'none'
    view: 'chat',
    expanded: new Set(), // 'threadId|agentId'
    rt: { state: 'off', since: 0, reason: '' },  // off | connecting | live | polling
    lastEventAt: 0,
    sending: false,
  };

  /* DOM */
  const els = {};
  function grabEls() {
    [
      'app', 'split', 'officePane', 'office3d', 'officeFallback', 'fallbackGrid', 'officeTitle', 'officeSub', 'officeToggle', 'officeZoom',
      'rtBadge', 'realBtn', 'wbLink', 'driveBtn', 'chatPane', 'memberStrip', 'tabChat', 'tabDigest', 'tabNotes', 'digestCount', 'notesCount',
      'deliveryHint', 'viewChat', 'chatLog', 'viewDigest', 'digestList', 'viewNotes', 'notesList', 'noteForm', 'noteInput', 'noteHint',
      'composer', 'mentionRow', 'composerForm', 'chatInput', 'sendBtn', 'targetPreview', 'composerFoot',
      'realModal', 'realClose', 'realForm', 'realUrl', 'realKey', 'realStatus', 'realDisconnect',
      'driveModal', 'driveClose', 'driveBody', 'toastWrap'
    ].forEach((id) => { els[id] = document.getElementById(id); });
  }

  /* ============ 3. 텍스트 렌더 ============ */
  function richText(text) {
    let s = esc(text);
    s = s.replace(/(https?:\/\/[^\s<]+)/g, (m) => `<a href="${m}" target="_blank" rel="noopener noreferrer">${m}</a>`);
    s = s.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|\s|>)(@(?:모두|전체|피클|클로드|재미나이|제미나이|GPT|gpt|챗GPT|뮤즈|버드|에이닷올|에이닷))/g, '$1<span class="ment">$2</span>');
    s = s.replace(/\n/g, '<br>');
    return s;
  }

  /* ============ 4. 멘션 파싱 ============ */
  function addressedIds(text) {
    const t = String(text || '');
    const out = [];
    for (const r of MENTION_RULES) {
      if (!r.re.test(t)) continue;
      if (r.all) return AGENTS.map((a) => a.id);
      if (!out.includes(r.id)) out.push(r.id);
    }
    return out;
  }
  function recipientsOf(text) {
    const ids = addressedIds(text);
    return ids;
  }

  /* ============ 5. 메시지 정규화 ============ */
  function normalizeRow(m) {
    if (!m || !m.id) return null;
    let meta = m.metadata;
    if (typeof meta === 'string') { try { meta = JSON.parse(meta); } catch (e) { meta = {}; } }
    return {
      id: String(m.id),
      sender: String(m.sender || 'system'),
      recipients: Array.isArray(m.recipients) ? m.recipients.slice() : [],
      msgType: String(m.msg_type || m.msgType || 'chat'),
      origin: String(m.origin || ''),
      title: m.title || '',
      body: String(m.body || ''),
      taskId: m.task_id || m.taskId || null,
      driveUrl: m.drive_url || null,
      driveFileId: m.drive_file_id || null,
      metadata: meta && typeof meta === 'object' ? meta : {},
      readBy: Array.isArray(m.read_by) ? m.read_by : [],
      createdAt: Date.parse(m.created_at || m.createdAt || 0) || Date.now(),
      remote: true,
      local: false,
    };
  }
  function localMessage(partial) {
    return Object.assign({
      id: uid('local'), sender: 'boss', recipients: [], msgType: 'order', origin: 'local', title: '', body: '',
      taskId: null, driveUrl: null, driveFileId: null, metadata: {}, readBy: [], createdAt: Date.now(), remote: false, local: true,
    }, partial);
  }
  function loadLocalMessages() {
    try {
      const raw = JSON.parse(localStorage.getItem(LOCAL_MSG_KEY) || '[]');
      if (Array.isArray(raw)) S.localMessages = raw.filter((m) => m && m.id && m.body).slice(-120);
    } catch (e) { S.localMessages = []; }
  }
  function saveLocalMessages() {
    try { localStorage.setItem(LOCAL_MSG_KEY, JSON.stringify(S.localMessages.slice(-120))); } catch (e) { /* ignore */ }
  }
  function rebuildMessages() {
    const map = new Map();
    for (const m of S.messages) if (m && m.remote) map.set(m.id, m);
    for (const m of S.localMessages) if (!map.has(m.id)) map.set(m.id, m);
    S.messages = Array.from(map.values()).sort((a, b) => (a.createdAt - b.createdAt) || String(a.id).localeCompare(String(b.id)));
  }
  function upsertRemote(row) {
    const m = normalizeRow(row);
    if (!m) return null;
    const i = S.messages.findIndex((x) => x.remote && x.id === m.id);
    if (i >= 0) S.messages[i] = m; else S.messages.push(m);
    S.messages.sort((a, b) => (a.createdAt - b.createdAt) || String(a.id).localeCompare(String(b.id)));
    S.syncedAt = Date.now();
    return m;
  }
  function removeRemote(id) {
    const before = S.messages.length;
    S.messages = S.messages.filter((x) => !(x.remote && x.id === id));
    return S.messages.length !== before;
  }

  /* ============ 6. 취합 스레드 계산 (실제 order 기준) ============ */
  function orderTargets(m) {
    const rec = (m.recipients || []).filter(isAgentId);
    const men = addressedIds(m.body || '');
    let t = Array.from(new Set([...rec, ...men]));
    if (!t.length) {
      if (m.sender === 'boss') t = AGENTS.map((a) => a.id);          // recipients {} = 채널 전체 (실제 규약)
      else if (isAgentId(m.sender)) t = AGENTS.filter((a) => a.id !== m.sender).map((a) => a.id);
    }
    return t;
  }
  function explicitThreadFor(m, threads) {
    const meta = m.metadata || {};
    const refs = [meta.reply_to, meta.thread_id, meta.parent_id, meta.order_id, meta.in_reply_to, meta.task_id, m.taskId].filter(Boolean).map(String);
    for (const r of refs) {
      const th = threads.find((t) => String(t.order.id) === r || (t.order.taskId && String(t.order.taskId) === r));
      if (th) return th;
    }
    for (let i = threads.length - 1; i >= 0; i--) {
      const t = threads[i];
      if (t.order.createdAt > m.createdAt) continue;
      const oid = String(t.order.id);
      if (t.order.taskId && String(m.body || '').includes(t.order.taskId)) return t;
      if (String(m.body || '').includes(oid)) return t;
      if (oid.length >= 8 && String(m.body || '').includes(oid.slice(0, 8))) return t;
    }
    return null;
  }
  function buildThreads(messages) {
    const orders = messages.filter((m) => m.msgType === 'order').sort((a, b) => a.createdAt - b.createdAt);
    const threads = orders.map((o) => ({ order: o, targets: orderTargets(o), replies: {} }));
    const responses = messages.filter((m) => m.msgType !== 'order' && isAgentId(m.sender)).sort((a, b) => a.createdAt - b.createdAt);
    for (const m of responses) {
      let th = explicitThreadFor(m, threads);
      let linked = 'explicit';
      if (!th) {
        if (!RESPONSE_TYPES.has(m.msgType)) continue;
        for (let i = threads.length - 1; i >= 0; i--) {
          const t = threads[i];
          if (t.order.createdAt > m.createdAt) continue;
          if (m.createdAt - t.order.createdAt > 24 * 3600 * 1000) break;
          if (t.targets.includes(m.sender)) { th = t; linked = 'recent'; break; }
        }
      }
      if (!th) continue;
      (th.replies[m.sender] = th.replies[m.sender] || []).push(Object.assign({}, m, { linked }));
    }
    /* 지시별 요약 */
    for (const t of threads) {
      const byAgent = {};
      let responded = 0, done = 0, writing = 0, waiting = 0, error = 0, ack = 0;
      for (const id of t.targets) {
        const st = digestStatus(id, t.replies[id] || []);
        byAgent[id] = st;
        if (st.replyCount > 0) responded++;
        if (st.key === 'done') done++;
        else if (st.key === 'writing') writing++;
        else if (st.key === 'error') error++;
        else if (st.key === 'ack') ack++;
        else waiting++;
      }
      Object.assign(t, { byAgent, stats: { responded, done, writing, waiting, error, ack, total: t.targets.length } });
    }
    return threads;
  }
  function presenceInfo(id) {
    if (!S.cfg || !S.connected) return { known: false, fresh: false, status: '', note: '', lastSeen: 0 };
    const p = S.presence[id];
    if (!p) return { known: false, fresh: false, status: '', note: '', lastSeen: 0 };
    const lastSeen = Date.parse(p.last_seen_at || p.updated_at || 0) || 0;
    const fresh = lastSeen > 0 && (Date.now() - lastSeen) < 15 * 60 * 1000;
    return { known: true, fresh, status: String(p.status || 'idle'), note: String(p.current_note || ''), lastSeen, row: p };
  }
  function digestStatus(agentId, replies) {
    const p = presenceInfo(agentId);
    const last = replies[replies.length - 1];
    let key, icon, label;
    if (last) {
      const ty = last.msgType;
      if (ty === 'alert' || ty === 'error') { key = 'error'; icon = '⚠️'; label = '오류'; }
      else if (DONE_TYPES.has(ty)) { key = 'done'; icon = '✅'; label = '완료'; }
      else if (ty === 'progress') { key = 'writing'; icon = '✍️'; label = '답 쓰는 중'; }
      else if (ty === 'ack') { key = 'ack'; icon = '👀'; label = '확인함'; }
      else if (ty === 'chat') { key = 'done'; icon = '✅'; label = '응답'; }
      else { key = 'done'; icon = '✅'; label = '완료'; }
    } else if (p.known && p.fresh && (p.status === 'working' || p.status === 'meeting')) {
      key = 'writing'; icon = '✍️'; label = p.status === 'meeting' ? '회의 중' : '답 쓰는 중';
    } else {
      key = 'waiting'; icon = '⏳'; label = '대기 중';
    }
    return { key, icon, label, last, replies, replyCount: replies.length, presence: p };
  }

  /* ============ 7. 실시간 상태 계산 (3D · 배지 · 멤버 스트립) ============ */
  function latestThread() { return S.threads.length ? S.threads[S.threads.length - 1] : null; }

  function computeLive() {
    const now = Date.now();
    const out = {};
    /* 에이전트별로 — 그 AI가 대상인 가장 최근 지시 스레드의 상태를 본다 */
    const targetStatusFor = (id) => {
      for (let i = S.threads.length - 1; i >= 0; i--) {
        const t = S.threads[i];
        if (t.targets.includes(id)) return t.byAgent[id];
      }
      return null;
    };
    for (const a of AGENTS) {
      const p = presenceInfo(a.id);
      let phase = 'idle', zone = 'desk', bubble = '', kind = '';
      const target = targetStatusFor(a.id);

      if (!S.cfg || !S.connected) {
        phase = 'idle'; bubble = ''; kind = '';
      } else if (target && target.key === 'done' && target.last && now - target.last.createdAt < 120000) {
        phase = 'replied'; zone = 'desk'; bubble = '답 냈어요'; kind = 'done';
      } else if (target && target.key === 'writing') {
        if (p.status === 'meeting') { phase = 'meet'; zone = 'meeting'; bubble = '회의 중'; kind = 'work'; }
        else { phase = 'work'; zone = 'desk'; bubble = '답 쓰는 중'; kind = 'work'; }
      } else if (target && (target.key === 'waiting' || target.key === 'ack')) {
        if (p.fresh && p.status === 'idle') { phase = 'check'; zone = 'desk'; bubble = '확인 중'; kind = 'wait'; }
        else if (p.known) { phase = 'check'; zone = 'desk'; bubble = '응답 대기'; kind = 'wait'; }
        else { phase = 'check'; zone = 'desk'; bubble = '응답 대기'; kind = 'wait'; }
      } else if (p.known) {
        if (p.status === 'working') { phase = 'work'; bubble = '답 쓰는 중'; kind = 'work'; }
        else if (p.status === 'meeting') { phase = 'meet'; zone = 'meeting'; bubble = '회의 중'; kind = 'work'; }
        else if (p.status === 'resting') { phase = 'rest'; zone = 'sofa'; bubble = '휴식 중'; kind = 'rest'; }
        else if (p.status === 'sleeping') { phase = 'sleep'; bubble = '💤 쉬는 중'; kind = 'rest'; }
        else if (p.status === 'off_duty') { phase = 'off'; bubble = '퇴근'; kind = 'rest'; }
        else { phase = 'idle'; bubble = ''; kind = ''; }
      } else {
        phase = 'idle'; bubble = ''; kind = '';
      }

      /* 연결 라벨 */
      let conn, connLabel, shortLabel;
      if (!S.cfg) { conn = 'off'; connLabel = '미연결'; }
      else if (!S.connected) { conn = 'off'; connLabel = '미연결'; }
      else if (!p.known) { conn = 'unknown'; connLabel = '미확인'; }
      else if (p.fresh) { conn = 'on'; connLabel = '연결됨'; }
      else { conn = 'idle'; connLabel = '대기'; }

      if (p.known) shortLabel = STATUS_LABEL[p.status] || p.status;
      else shortLabel = connLabel;

      out[a.id] = {
        id: a.id, phase, zone, bubble, kind, conn, connLabel, statusLabel: shortLabel,
        presence: p, targetStatus: target ? target.key : null, lastSeen: p.lastSeen,
        note: p.note, dim: phase === 'off',
      };
    }
    return out;
  }

  function updateOffice() {
    const live = computeLive();
    S.live = live;
    if (office3d) {
      office3d.update(AGENTS.map((a) => ({ id: a.id, zone: live[a.id].zone, mode: live[a.id].phase, bubble: live[a.id].bubble, bubbleKind: live[a.id].kind })));
    } else {
      renderFallback(live);
    }
    const fresh = AGENTS.filter((a) => live[a.id].conn === 'on').length;
    if (els.officeSub) els.officeSub.textContent = S.cfg && S.connected ? `실데이터 · 연결 ${fresh}/7명` : '실데이터 미연결';
    renderMemberStrip(live);
  }

  function renderMemberStrip(live) {
    if (!els.memberStrip) return;
    els.memberStrip.innerHTML = AGENTS.map((a) => {
      const l = live[a.id];
      const title = l.presence.known
        ? `${a.name} · ${STATUS_LABEL[l.presence.status] || l.presence.status}${l.note ? ' — ' + l.note : ''} · 마지막 접속 ${ago(l.lastSeen)}`
        : `${a.name} · office_presence 행 없음`;
      return `<button type="button" class="member is-${l.conn}${a.id === 'pickle' ? ' is-leader' : ''}" data-agent="${a.id}" title="${esc(title)}">
        <span class="m-avatar" style="background:${a.color}">${esc(a.short.slice(0, 1))}</span>
        <span class="m-txt"><b>${a.id === 'pickle' ? '👑 ' : ''}${esc(a.short)}</b><em>${l.conn === 'on' ? '<span class="m-conn">연결됨 · </span>' + esc(l.statusLabel) : esc(l.conn === 'idle' ? '대기 · ' + ago(l.lastSeen) : l.connLabel)}</em></span>
        <i class="m-dot"></i>
      </button>`;
    }).join('');
  }

  /* ============ 8. 헤더 상태 배지 ============ */
  function updateBadges() {
    const b = els.rtBadge;
    if (b) {
      let cls = 'is-off', txt = '⚪ 실데이터 미연결', tip = '🔌 버튼을 눌러 Supabase URL·anon key를 넣으면 실시간으로 연결됩니다';
      if (S.cfg && S.connected && S.rt.state === 'live') {
        cls = 'is-live'; txt = '🟢 실시간'; tip = 'Supabase Realtime 구독 중 (office_messages · office_presence)';
      } else if (S.cfg && S.connected) {
        cls = 'is-poll'; txt = '🟡 폴링'; tip = 'Realtime 연결 대기/실패 — 15초 폴링으로 동기화 중' + (S.rt.reason ? ' (' + S.rt.reason + ')' : '');
      } else if (S.cfg && S.loading) {
        cls = 'is-poll'; txt = '🔌 연결 중…'; tip = 'Supabase에서 불러오는 중';
      } else if (S.cfg && S.error) {
        cls = 'is-err'; txt = '🔴 연결 오류'; tip = 'Supabase 오류: ' + S.error;
      } else if (S.cfg && S.rt.state === 'connecting') {
        cls = 'is-poll'; txt = '🔌 연결 중…'; tip = 'Supabase 연결 중';
      }
      b.className = 'rt-badge ' + cls;
      b.textContent = txt;
      b.title = tip;
    }
    if (els.deliveryHint) {
      els.deliveryHint.textContent = S.cfg && S.connected
        ? (S.rt.state === 'live' ? '실시간 수신 중' : '15초 폴링 중')
        : (S.cfg ? '연결 오류 — ' + truncate(S.error || '응답 없음', 24) : '미연결 — 로컬 기록만');
      els.deliveryHint.className = 'head-hint' + (S.cfg && S.connected ? (S.rt.state === 'live' ? ' is-live' : '') : ' is-off');
    }
    if (els.realBtn) els.realBtn.classList.toggle('is-on', !!(S.cfg && S.connected));
  }

  /* ============ 9. Supabase REST ============ */
  function loadCfg() {
    try {
      const raw = localStorage.getItem(CONFIG_KEY);
      if (!raw) return null;
      const c = JSON.parse(raw);
      if (!c || !/^https?:\/\//i.test(String(c.url || '').trim()) || !String(c.key || '').trim()) return null;
      return { url: String(c.url).trim().replace(/\/+$/, ''), key: String(c.key).trim() };
    } catch (e) { return null; }
  }
  function saveCfg(c) {
    try {
      if (c) localStorage.setItem(CONFIG_KEY, JSON.stringify({ url: c.url.replace(/\/+$/, ''), key: c.key }));
      else localStorage.removeItem(CONFIG_KEY);
    } catch (e) { /* ignore */ }
  }
  function restHeaders(extra) {
    return Object.assign({ apikey: S.cfg.key, Authorization: 'Bearer ' + S.cfg.key }, extra || {});
  }

  async function fetchAll(silent) {
    if (!S.cfg) return false;
    if (S.loading) return false;
    S.loading = true;
    if (!silent) updateBadges();
    try {
      const [prRes, msRes] = await Promise.all([
        fetch(S.cfg.url + '/rest/v1/office_presence?select=*', { headers: restHeaders(), cache: 'no-store' }),
        fetch(S.cfg.url + '/rest/v1/office_messages?select=*&order=created_at.desc&limit=100', { headers: restHeaders(), cache: 'no-store' }),
      ]);
      if (!prRes.ok || !msRes.ok) throw new Error('HTTP ' + (prRes.ok ? msRes.status : prRes.status));
      const prows = await prRes.json();
      const mrows = await msRes.json();
      const wp = {}; (Array.isArray(prows) ? prows : []).forEach((r) => { if (r && r.agent_id) wp[r.agent_id] = r; });
      S.presence = wp;
      const rows = (Array.isArray(mrows) ? mrows : []);
      /* 최초 연결: 최근 100건으로 교체. 이후: 기존 원격 목록에 병합(로컬·최신 유지) */
      const map = new Map();
      rows.forEach((r) => { const n = normalizeRow(r); if (n) map.set(n.id, n); });
      /* 최근 100건 밖의 이전 원격 메시지는 유지 */
      for (const m of S.messages) if (m.remote && !map.has(m.id) && m.createdAt < Date.now() - 10 * 60 * 1000) map.set(m.id, m);
      S.messages = S.messages.filter((m) => !m.remote).concat(Array.from(map.values()));
      S.messages.sort((a, b) => (a.createdAt - b.createdAt) || String(a.id).localeCompare(String(b.id)));
      const first = !S.connected;
      S.connected = true; S.error = ''; S.syncedAt = Date.now();
      if (first) await loadRoomNotes();
      return true;
    } catch (err) {
      S.connected = false;
      S.error = String((err && err.message) || err || '연결 실패');
      return false;
    } finally {
      S.loading = false;
      onDataChanged({ skipOffice: true });
      updateBadges();
    }
  }

  async function sendOrderToSupabase(payload) {
    const res = await fetch(S.cfg.url + '/rest/v1/rpc/office_send_message', {
      method: 'POST',
      headers: restHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload),
    });
    let data = null; let text = '';
    try { text = await res.text(); data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
    if (!res.ok) {
      const msg = (data && (data.message || data.error_description || data.error || data.hint)) || ('HTTP ' + res.status);
      const err = new Error(String(msg)); err.status = res.status; err.code = data && data.code; err.payload = payload; throw err;
    }
    return Array.isArray(data) ? data[0] : data;
  }

  /* ============ 10. Supabase Realtime (postgres_changes) ============ */
  const RT = { ws: null, manual: false, hbTimer: null, retryTimer: null, retryMs: 4000, joined: { m: false, p: false }, ref: 1, pollOnly: false };

  function rtSet(state, reason) {
    const changed = S.rt.state !== state;
    S.rt.state = state; S.rt.reason = reason || '';
    if (changed) updateBadges();
  }
  function rtStop(manual) {
    RT.manual = !!manual;
    if (RT.hbTimer) { clearInterval(RT.hbTimer); RT.hbTimer = null; }
    if (RT.retryTimer) { clearTimeout(RT.retryTimer); RT.retryTimer = null; }
    if (RT.ws) { try { RT.ws.onclose = null; RT.ws.onerror = null; RT.ws.onmessage = null; RT.ws.close(); } catch (e) { /* ignore */ } RT.ws = null; }
    RT.joined = { m: false, p: false };
  }
  function rtConnect() {
    if (!S.cfg) return;
    rtStop(true);
    RT.manual = false;
    if (typeof WebSocket === 'undefined') { rtSet('polling', 'WebSocket 미지원'); return; }
    let host = '';
    try { host = new URL(S.cfg.url).host; } catch (e) { rtSet('polling', 'URL 오류'); return; }
    const wsUrl = `wss://${host}/realtime/v1/websocket?apikey=${encodeURIComponent(S.cfg.key)}&vsn=1.0.0`;
    let ws;
    try { ws = new WebSocket(wsUrl); } catch (e) { rtSet('polling', '연결 실패'); scheduleRtRetry(); return; }
    RT.ws = ws;
    if (S.rt.state !== 'live') rtSet('connecting');

    const send = (obj) => { try { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ } };

    ws.onopen = () => {
      RT.joined = { m: false, p: false };
      const makeCfg = (table) => ({ config: { postgres_changes: [{ event: '*', schema: 'public', table }] }, access_token: S.cfg.key });
      send({ topic: 'realtime:public:office_messages', event: 'phx_join', payload: makeCfg('office_messages'), ref: String(RT.ref++) });
      send({ topic: 'realtime:public:office_presence', event: 'phx_join', payload: makeCfg('office_presence'), ref: String(RT.ref++) });
      RT.hbTimer = setInterval(() => { send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(RT.ref++) }); }, 25000);
    };
    ws.onmessage = (ev) => {
      let m; try { m = JSON.parse(ev.data); } catch (e) { return; }
      if (!m || !m.event) return;
      if (m.event === 'phx_reply') {
        const topic = String(m.topic || '');
        const ok = m.payload && m.payload.status === 'ok';
        if (topic.includes('office_messages')) RT.joined.m = ok;
        if (topic.includes('office_presence')) RT.joined.p = ok;
        if (RT.joined.m && RT.joined.p) { rtSet('live'); RT.retryMs = 4000; }
        return;
      }
      if (m.event === 'postgres_changes') {
        handleRealtimeChange(m.payload || {});
        return;
      }
      if (m.event === 'phx_error' || m.event === 'phx_close') {
        rtSet('polling', '채널 오류');
      }
    };
    ws.onerror = () => { rtSet('polling', 'WebSocket 오류'); };
    ws.onclose = () => {
      if (RT.manual) return;
      if (RT.hbTimer) { clearInterval(RT.hbTimer); RT.hbTimer = null; }
      RT.ws = null;
      rtSet('polling', 'Realtime 끊김 → 폴링');
      scheduleRtRetry();
    };
  }
  function scheduleRtRetry() {
    if (RT.manual || !S.cfg) return;
    if (RT.retryTimer) clearTimeout(RT.retryTimer);
    const wait = RT.retryMs;
    RT.retryMs = Math.min(60000, RT.retryMs * 1.7);
    RT.retryTimer = setTimeout(() => { RT.retryTimer = null; if (S.cfg) rtConnect(); }, wait);
  }
  function handleRealtimeChange(payload) {
    const data = payload.data || payload;
    const table = String(data.table || payload.table || '');
    const type = String(data.type || data.eventType || data.event || '').toUpperCase();
    const rec = data.record || data.new || (data.record === null ? null : null) || null;
    const old = data.old_record || data.old || null;
    S.lastEventAt = Date.now();
    let touched = false;
    if (table === 'office_messages') {
      if (type === 'INSERT' && rec) { upsertRemote(rec); touched = true; }
      else if (type === 'UPDATE' && rec) { upsertRemote(rec); touched = true; }
      else if (type === 'DELETE' && old && old.id) { touched = removeRemote(String(old.id)); }
    } else if (table === 'office_presence') {
      if ((type === 'INSERT' || type === 'UPDATE') && rec && rec.agent_id) { S.presence[rec.agent_id] = rec; touched = true; }
      else if (type === 'DELETE' && old && old.agent_id) { delete S.presence[old.agent_id]; touched = true; }
    }
    if (touched) {
      onDataChanged();
      /* 실시간 이벤트 뒤 1.2초 디바운스로 REST 재동기화 (누락·순서 보정) */
      if (RT.reconcileTimer) clearTimeout(RT.reconcileTimer);
      RT.reconcileTimer = setTimeout(() => { RT.reconcileTimer = null; if (S.cfg && !document.hidden) fetchAll(true); }, 1200);
    }
  }

  function connectReal() {
    if (!S.cfg) return;
    rtSet('connecting');
    fetchAll(false).then(() => {
      if (S.cfg) rtConnect();
    });
  }
  function disconnectReal() {
    rtStop(true);
    S.cfg = null; S.connected = false; S.error = ''; S.presence = {}; S.messages = S.messages.filter((m) => !m.remote);
    saveCfg(null);
    rtSet('off');
    onDataChanged(); updateBadges(); renderRealStatus();
  }
  let pollTimer = null;
  function startPolling() {
    if (pollTimer) return;
    pollTimer = setInterval(() => { if (S.cfg && !document.hidden && !S.loading) fetchAll(true); }, POLL_MS);
  }

  /* ============ 11. 데이터 변경 → 전체 갱신 ============ */
  function onDataChanged(opts) {
    rebuildMessages();
    S.threads = buildThreads(S.messages);
    updateOffice();
    renderChat();
    if (S.view === 'digest') renderDigest(); else updateDigestBadge();
    if (S.view === 'notes') renderNotes(); else updateNotesBadge();
    if (S.view === 'chat') { /* Tab badge 는 유지 */ }
  }

  /* ============ 12. 단톡방 렌더 (부분 갱신 — 입력창은 건드리지 않음) ============ */
  const chatRows = new Map(); // key → { el, sig }
  const RECENT_MS = 3 * 60 * 1000;

  function senderInfo(id) {
    if (id === 'boss') return { name: '지사장님', color: '#1f2937', initial: '나', cls: 'boss' };
    if (isAgentId(id)) { const a = A[id]; return { name: a.name, color: a.color, initial: a.short.slice(0, 1), cls: 'agent', id }; }
    return { name: '시스템', color: '#94a3b8', initial: '·', cls: 'system' };
  }

  function replySummaryFor(m) {
    const th = S.threads.find((t) => t.order.id === m.id);
    if (!th) return '';
    const s = th.stats;
    return `📊 취합 보기 · 응답 ${s.responded}/${s.total}명` + (s.done ? ` · ✅ ${s.done}` : '') + (s.waiting ? ` · ⏳ ${s.waiting}` : '') + (s.error ? ` · ⚠️ ${s.error}` : '');
  }

  function messageRowHTML(m) {
    const si = senderInfo(m.sender);
    const tLabel = MSG_TYPE[m.msgType] || m.msgType;
    const time = fmtTime(m.createdAt);
    const typeChip = m.msgType && m.msgType !== 'chat' ? `<span class="type-chip t-${esc(m.msgType)}">${esc(tLabel)}</span>` : '';
    const orderId = (m.taskId || m.msgType === 'order') ? `<span class="order-id" title="지시 ID ${esc(m.taskId || m.id)}">${esc(orderLabel(m))}</span>` : '';
    const localChip = m.local ? `<span class="local-chip" title="이 기기 localStorage에만 저장됨">${m.failed ? '전송 실패 · 로컬' : '로컬 기록'}</span>` : '';
    const originChip = m.origin === 'direct_app' ? '<span class="origin-chip" title="외부 앱에서 직접 지시됨">외부앱</span>' : (m.origin === 'autonomous' ? '<span class="origin-chip">자율</span>' : '');
    const title = m.title ? `<div class="msg-title">${esc(m.title)}</div>` : '';
    const drive = m.driveUrl ? `<a class="drive-chip" href="${esc(m.driveUrl)}" target="_blank" rel="noopener noreferrer">📁 Drive 열기</a>` : '';
    const body = `<div class="bubble body-${esc(si.cls)}"><div class="b-text">${richText(m.body)}</div>${drive}</div>`;
    const meta = `<div class="m-meta"><span class="m-who">${esc(si.name)}</span>${typeChip}${orderId}${originChip}${localChip}<span class="m-time">${time}</span></div>`;

    if (si.cls === 'system') {
      return `<div class="msg msg-system" data-id="${esc(m.id)}"><div class="sys-note">${richText(m.body)}</div></div>`;
    }
    if (si.cls === 'boss') {
      const dig = m.msgType === 'order' ? `<button type="button" class="digest-link" data-digest="${esc(m.id)}">${esc(replySummaryFor(m))}</button>` : '';
      return `<div class="msg msg-boss" data-id="${esc(m.id)}" data-sender="boss" data-time="${m.createdAt}" data-type="${esc(m.msgType)}">
        <div class="msg-col">${meta.replace('<span class="m-who">지사장님</span>', '<span class="m-who">지사장님</span>')}${title}${body}${dig}</div>
      </div>`;
    }
    return `<div class="msg msg-agent" data-id="${esc(m.id)}" data-sender="${esc(m.sender)}" data-time="${m.createdAt}" data-type="${esc(m.msgType)}">
      <span class="m-avatar" style="background:${si.color}">${esc(si.initial)}</span>
      <div class="msg-col">${meta}${title}${body}</div>
    </div>`;
  }

  function visibleMessages() {
    return S.messages.slice(-200);
  }

  function chatEntries() {
    const msgs = visibleMessages();
    const entries = [];
    if (!msgs.length) {
      entries.push({ key: 'empty', sig: 'empty', html: `<div class="chat-empty"><div class="ce-ico">💬</div><b>아직 대화가 없어요</b><p>그냥 말하면 <b>피클 대장</b>이 맡을 사람을 정해요.<br><b>@클로드</b>처럼 부르면 그 AI에게 바로 지시되고, <b>@모두</b>를 부르면 7인이 각각 답해요.</p><p class="ce-sub">보낸 지시는 <b>office_messages</b>에 저장되고, 각 AI의 진행·보고 응답이 <b>📊 취합</b> 카드로 모입니다.</p></div>` });
      return entries;
    }
    let prev = null;
    msgs.forEach((m, i) => {
      const next = msgs[i + 1];
      const newDay = !prev || !sameDay(prev.createdAt, m.createdAt);
      if (newDay) entries.push({ key: 'day-' + new Date(m.createdAt).toDateString(), sig: fmtDate(m.createdAt), html: `<div class="day-divider"><span>${esc(fmtDate(m.createdAt))}</span></div>` });
      const groupStart = newDay || !prev || prev.sender !== m.sender || (m.createdAt - prev.createdAt) > RECENT_MS;
      const groupEnd = !next || next.sender !== m.sender || (next.createdAt - m.createdAt) > RECENT_MS || !sameDay(next.createdAt, m.createdAt);
      const cls = (groupStart ? ' g-start' : ' g-mid') + (groupEnd ? ' g-end' : '');
      const sig = m.id + '|' + m.createdAt + '|' + m.msgType + '|' + m.body.length + '|' + (m.taskId || '') + '|' + (m.driveUrl || '') + '|' + (m.local ? 'L' : 'R') + '|' + cls + '|' + (m.msgType === 'order' ? replySummaryFor(m) : '') + '|' + m.title;
      entries.push({ key: 'msg-' + m.id, sig, html: messageRowHTML(m).replace('<div class="msg ', `<div class="${cls.trim()} msg `) });
      prev = m;
    });
    /* 진행 중 표시 (실제 presence 기준으로만) */
    const lt = latestThread();
    if (lt && S.cfg && S.connected) {
      for (const id of lt.targets) {
        const st = lt.byAgent[id];
        if (st && st.key === 'writing' && !st.last) {
          const a = A[id];
          entries.push({ key: 'typing-' + lt.order.id + '-' + id, sig: 'typing-' + id + st.label, html: `<div class="typing-row" data-agent="${id}"><span class="m-avatar" style="background:${a.color}">${esc(a.short.slice(0, 1))}</span><span class="typing-name">${esc(a.name)}</span><span class="typing-bubble"><i></i><i></i><i></i></span><em>${esc(st.label)}</em></div>` });
        }
      }
    }
    return entries;
  }

  let chatStick = true;
  function renderChat() {
    const log = els.chatLog;
    if (!log) return;
    const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 90;
    const entries = chatEntries();
    const wanted = new Set(entries.map((e) => e.key));
    for (const [k, v] of chatRows) { if (!wanted.has(k)) { v.el.remove(); chatRows.delete(k); } }
    /* 1단계: 새 행 생성 · 내용이 바뀐 행만 교체 (노드 재사용) */
    const nodes = [];
    for (const e of entries) {
      let row = chatRows.get(e.key);
      if (!row) {
        const raw = document.createElement('div');
        raw.innerHTML = e.html;
        row = { el: raw.firstElementChild, sig: e.sig };
        chatRows.set(e.key, row);
      } else if (row.sig !== e.sig) {
        const raw = document.createElement('div');
        raw.innerHTML = e.html;
        const fresh = raw.firstElementChild;
        row.el.replaceWith(fresh);
        row.el = fresh; row.sig = e.sig;
      }
      nodes.push(row.el);
    }
    /* 2단계: 순서 맞추기 — 이미 제자리면 그대로 두고, 아니면 그 위치로 이동 */
    let ref = log.firstChild;
    for (const el of nodes) {
      if (el === ref) ref = ref.nextSibling;
      else log.insertBefore(el, ref);
    }
    while (ref) { const n = ref.nextSibling; ref.remove(); ref = n; }
    if (nearBottom || chatStick) log.scrollTop = log.scrollHeight;
  }

  /* ============ 13. 📊 취합 보드 ============ */
  function buildDigestText(t) {
    const o = t.order;
    const issuer = o.sender === 'boss' ? '지사장님' : (A[o.sender] ? A[o.sender].name : o.sender);
    const lines = [];
    lines.push(`[지시] ${fmtDate(o.createdAt)} ${fmtTime(o.createdAt)} · ${issuer} · ID ${orderLabel(o)}${o.taskId ? ' (' + o.taskId + ')' : ''}`);
    lines.push(`내용: ${o.body}`);
    lines.push(`대상: ${t.targets.map((id) => A[id].name).join(', ')}`);
    lines.push('─'.repeat(28));
    let n = 0;
    for (const id of t.targets) {
      const st = t.byAgent[id];
      const a = A[id];
      if (!st.replies.length) {
        lines.push(`▶ ${a.name} — ${st.label} (수신된 응답 없음)`);
        continue;
      }
      n++;
      const last = st.replies[st.replies.length - 1];
      lines.push(`▶ ${a.name} — ${st.label} · ${fmtTime(last.createdAt)} · ${MSG_TYPE[last.msgType] || last.msgType}`);
      lines.push(last.body);
      if (last.driveUrl) lines.push(`Drive: ${last.driveUrl}`);
      if (st.replies.length > 1) lines.push(`(이전 응답 ${st.replies.length - 1}건 더 있음)`);
      lines.push('');
    }
    lines.push(`※ 실제로 수신된 응답 ${n}건만 정리했습니다 (${fmtTime(Date.now())} 기준).`);
    return lines.join('\n').trim();
  }

  function replyCounts(th) { const s = th.stats; return `응답 ${s.responded}/${s.total}명`; }

  function digestCardHTML(t) {
    const o = t.order;
    const issuer = o.sender === 'boss' ? '지사장님' : (A[o.sender] ? A[o.sender].name : o.sender);
    const s = t.stats;
    const pending = s.total - s.responded;
    const agentRows = t.targets.map((id) => {
      const st = t.byAgent[id]; const a = A[id];
      const key = t.order.id + '|' + id;
      const open = S.expanded.has(key);
      const last = st.last;
      const oneLine = last ? truncate(last.body, 84) : (st.presence.known ? `아직 응답 없음 · ${st.presence.status === 'idle' ? '대기 중' : (STATUS_LABEL[st.presence.status] || st.presence.status)} · 마지막 접속 ${ago(st.presence.lastSeen)}` : '아직 응답 없음 · presence 미확인');
      const full = open ? `<div class="d-full">${st.replies.map((r) => `<div class="d-msg"><div class="d-msg-head"><span class="type-chip t-${esc(r.msgType)}">${esc(MSG_TYPE[r.msgType] || r.msgType)}</span><span class="d-time">${fmtTime(r.createdAt)}</span>${r.linked === 'recent' ? '<span class="d-link-kind" title="본문·metadata에 지시 ID가 없어 최근 지시에 묶었습니다">최근 지시 묶음</span>' : ''}${r.local ? '<span class="local-chip">로컬</span>' : ''}</div><div class="d-body">${richText(r.title ? '**' + r.title + '**\n' + r.body : r.body)}</div>${r.driveUrl ? `<a class="drive-chip" href="${esc(r.driveUrl)}" target="_blank" rel="noopener noreferrer">📁 Drive 열기</a>` : ''}</div>`).join('') || '<div class="d-empty">저장된 응답이 없습니다.</div>'}</div>` : '';
      return `<div class="d-agent st-${st.key}${open ? ' is-open' : ''}">
        <button type="button" class="d-agent-head" data-expand="${esc(key)}" aria-expanded="${open}">
          <span class="m-avatar" style="background:${a.color}">${esc(a.short.slice(0, 1))}</span>
          <span class="d-agent-main"><b>${esc(a.name)}</b><em class="d-status s-${st.key}">${st.icon} ${esc(st.label)}${last ? ' · ' + fmtTime(last.createdAt) : ''}${st.replies.length > 1 ? ' · ' + st.replies.length + '건' : ''}</em></span>
          <span class="d-one">${esc(oneLine)}</span>
          <span class="d-caret">${open ? '▴' : '▾'}</span>
        </button>${full}
      </div>`;
    }).join('');

    const nudgeIds = t.targets.filter((id) => { const k = t.byAgent[id].key; return k === 'waiting' || k === 'error'; });
    const canCopy = s.responded > 0;
    const expandAll = t.targets.some((id) => S.expanded.has(t.order.id + '|' + id));
    return `<article class="d-card${pending ? '' : ' is-complete'}" data-thread="${esc(t.order.id)}">
      <header class="d-head">
        <span class="d-id" title="지시 ID ${esc(o.taskId || o.id)}">${esc(orderLabel(o))}</span>
        <span class="d-issuer">${esc(issuer)} 지시</span>
        <span class="d-time">${fmtTime(o.createdAt)}</span>
        ${o.local ? '<span class="local-chip" title="이 기기 localStorage에만 저장 — Supabase 미연결">로컬 기록</span>' : ''}
        ${o.taskId ? `<code class="d-taskid" title="지시 추적 ID (task_id)">${esc(o.taskId)}</code>` : ''}
      </header>
      <p class="d-order-body">${richText(truncate(o.body, 220))}</p>
      <div class="d-stats">
        <span class="d-stat total">${replyCounts(t)}</span>
        ${s.done ? `<span class="d-stat s-done">✅ 완료 ${s.done}</span>` : ''}
        ${s.writing ? `<span class="d-stat s-writing">✍️ 답 쓰는 중 ${s.writing}</span>` : ''}
        ${s.ack ? `<span class="d-stat s-ack">👀 확인함 ${s.ack}</span>` : ''}
        ${s.waiting ? `<span class="d-stat s-waiting">⏳ 대기 중 ${s.waiting}</span>` : ''}
        ${s.error ? `<span class="d-stat s-error">⚠️ 오류 ${s.error}</span>` : ''}
      </div>
      <div class="d-agents">${agentRows}</div>
      <footer class="d-actions">
        <button type="button" class="d-btn copy" data-copy="${esc(t.order.id)}" ${canCopy ? '' : 'disabled title="아직 실제로 수신된 응답이 없어 취합본을 만들 수 없습니다"'}>📋 취합본 복사</button>
        <button type="button" class="d-btn nudge" data-nudge="${esc(t.order.id)}" ${nudgeIds.length ? '' : 'disabled title="미응답 AI가 없습니다"'}>📣 미응답 AI 재촉${nudgeIds.length ? ' (' + nudgeIds.length + ')' : ''}</button>
        <span class="d-foot-note">${pending ? `미응답 ${pending}명 — 실제 응답만 집계합니다` : '전원 응답 완료'}</span>
      </footer>
    </article>`;
  }

  function renderDigest() {
    const list = els.digestList;
    if (!list) return;
    if (!S.threads.length) {
      list.innerHTML = `<div class="empty-card"><div class="empty-ico">📊</div><b>아직 취합할 지시가 없어요</b><p>단톡방에서 <b>@이름</b> · <b>@모두</b>로 지시하거나 그냥 말하면(→ 피클 대장이 배정)<br>여기에 지시 카드가 만들어지고, 각 AI의 <b>progress · report · handoff · alert</b> 응답이 자동으로 묶입니다.</p><p class="empty-sub">가짜 요약은 만들지 않습니다 — 실제로 수신된 응답만 표시합니다.</p></div>`;
    } else {
      list.innerHTML = S.threads.slice().reverse().map(digestCardHTML).join('');
    }
    updateDigestBadge();
  }
  function updateDigestBadge() {
    if (!els.digestCount) return;
    const open = S.threads.filter((t) => t.stats.total > t.stats.responded).length;
    els.digestCount.textContent = String(S.threads.length);
    els.digestCount.classList.toggle('is-hot', open > 0);
    document.title = (open ? `(${open}) ` : '') + 'SIM Office (심 오피스) · 피클 대장판 — 3D 사무실 · 실시간 단톡방';
  }

  async function handleDigestClick(e) {
    const copyBtn = e.target.closest('[data-copy]');
    if (copyBtn) {
      const t = S.threads.find((x) => x.order.id === copyBtn.getAttribute('data-copy'));
      if (!t) return;
      const text = buildDigestText(t);
      const ok = await copyText(text);
      if (ok) { toast(`📋 취합본을 복사했습니다 — 실제 응답 ${t.stats.responded}건`); copyBtn.textContent = '✅ 복사됨'; setTimeout(() => { copyBtn.textContent = '📋 취합본 복사'; }, 1600); }
      else { toast('복사에 실패했습니다 — 브라우저 권한을 확인해 주세요'); }
      return;
    }
    const nudgeBtn = e.target.closest('[data-nudge]');
    if (nudgeBtn) {
      const t = S.threads.find((x) => x.order.id === nudgeBtn.getAttribute('data-nudge'));
      if (!t) return;
      const ids = t.targets.filter((id) => { const k = t.byAgent[id].key; return k === 'waiting' || k === 'error'; });
      if (!ids.length) { toast('미응답 AI가 없습니다'); return; }
      const mentions = ids.map((id) => A[id].nick).join(' ');
      const text = `${mentions} [재촉] 지시 ${orderLabel(t.order)} (${t.order.taskId || t.order.id}) "${truncate(t.order.body, 60)}" — 아직 응답이 없어요. 확인해서 결과 부탁해요.`;
      switchView('chat');
      fillComposer(text);
      toast(`📣 ${ids.map((id) => A[id].short).join(', ')} 재촉 멘션을 입력창에 채웠어요 — 보내기를 눌러 주세요`);
      return;
    }
    const ex = e.target.closest('[data-expand]');
    if (ex) {
      const key = ex.getAttribute('data-expand');
      if (S.expanded.has(key)) S.expanded.delete(key); else S.expanded.add(key);
      renderDigest();
    }
  }

  function copyText(text) {
    return new Promise((resolve) => {
      const done = (ok) => resolve(ok);
      try {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(() => done(true)).catch(() => done(fallbackCopy(text)));
          return;
        }
      } catch (e) { /* fallthrough */ }
      done(fallbackCopy(text));
    });
  }
  function fallbackCopy(text) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
      document.body.appendChild(ta);
      ta.select(); ta.setSelectionRange(0, text.length);
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch (e) { return false; }
  }

  /* ============ 14. 📝 규칙 노트 (room_notes) ============ */
  function loadLocalNotes() {
    try { const raw = JSON.parse(localStorage.getItem(NOTES_KEY) || '[]'); S.notes = Array.isArray(raw) ? raw.filter((n) => n && n.body) : []; }
    catch (e) { S.notes = []; }
  }
  function saveLocalNotes() { try { localStorage.setItem(NOTES_KEY, JSON.stringify(S.notes.filter((n) => !n.remote).slice(-60))); } catch (e) { /* ignore */ } }
  async function loadRoomNotes() {
    if (!S.cfg || !S.connected) return;
    try {
      const res = await fetch(S.cfg.url + '/rest/v1/room_notes?select=*&order=created_at.asc&limit=60', { headers: restHeaders(), cache: 'no-store' });
      if (!res.ok) { S.notesRemote = 'none'; return; }
      const rows = await res.json();
      if (!Array.isArray(rows)) { S.notesRemote = 'none'; return; }
      S.notesRemote = 'ok';
      const remote = rows.map((r) => ({ id: 'rn-' + r.id, rid: r.id, body: String(r.body || ''), createdAt: Date.parse(r.created_at) || Date.now(), remote: true }));
      const locals = S.notes.filter((n) => !n.remote);
      S.notes = remote.concat(locals).sort((a, b) => a.createdAt - b.createdAt);
    } catch (e) { S.notesRemote = 'none'; }
    updateNotesBadge();
    if (S.view === 'notes') renderNotes();
  }
  async function addNote(body, silent) {
    body = String(body || '').trim();
    if (!body) return;
    const note = { id: uid('note'), body, createdAt: Date.now(), remote: false };
    S.notes.push(note);
    saveLocalNotes();
    if (S.cfg && S.connected && S.notesRemote === 'ok') {
      try {
        const res = await fetch(S.cfg.url + '/rest/v1/room_notes', {
          method: 'POST',
          headers: restHeaders({ 'Content-Type': 'application/json', Prefer: 'return=representation' }),
          body: JSON.stringify({ body }),
        });
        if (res.ok) {
          const row = await res.json();
          const r = Array.isArray(row) ? row[0] : row;
          if (r && r.id != null) { note.remote = true; note.rid = r.id; note.id = 'rn-' + r.id; note.createdAt = Date.parse(r.created_at) || note.createdAt; }
        }
      } catch (e) { /* 로컬 기록 유지 */ }
    }
    updateNotesBadge();
    if (S.view === 'notes') renderNotes();
    if (!silent) toast('📝 규칙 노트에 적었습니다');
  }
  function renderNotes() {
    const list = els.notesList;
    if (!list) return;
    const hint = S.notesRemote === 'ok' ? 'Supabase room_notes 동기화 중 — 모든 기기에서 함께 봅니다'
      : (S.cfg && S.connected ? 'Supabase에 room_notes 테이블이 아직 없어 이 기기에만 저장됩니다 (messenger/supabase_room_notes.sql 적용 시 동기화)'
        : '미연결 — 이 기기 localStorage에만 저장됩니다');
    if (els.noteHint) els.noteHint.textContent = hint;
    if (!S.notes.length) {
      list.innerHTML = `<div class="empty-card"><div class="empty-ico">📝</div><b>아직 규칙 노트가 없어요</b><p>"앞으로 발표 대본은 3분으로 해줘"처럼 <b>@ 없이</b> 규칙을 말하면 자동으로 여기에 적히고,<br>직접 추가할 수도 있습니다. 적어 둔 규칙은 피클 대장이 업무를 나눌 때 참고합니다.</p></div>`;
    } else {
      list.innerHTML = S.notes.slice().reverse().map((n, i) => `<div class="note-row${n.remote ? ' is-remote' : ''}"><span class="note-ico">📝</span><div class="note-body">${richText(n.body)}</div><span class="note-time" title="${esc(new Date(n.createdAt).toLocaleString('ko-KR'))}">${fmtTime(n.createdAt)}${n.remote ? ' · 동기화' : ' · 로컬'}</span>${n.remote ? '' : `<button type="button" class="note-del" data-delnote="${esc(n.id)}" aria-label="노트 삭제">✕</button>`}</div>`).join('');
    }
    updateNotesBadge();
  }
  function updateNotesBadge() { if (els.notesCount) els.notesCount.textContent = String(S.notes.length); }

  /* ============ 15. 탭 전환 ============ */
  function switchView(v) {
    S.view = v;
    [['chat', els.tabChat, els.viewChat], ['digest', els.tabDigest, els.viewDigest], ['notes', els.tabNotes, els.viewNotes]].forEach(([k, tab, view]) => {
      const on = k === v;
      if (tab) { tab.classList.toggle('is-active', on); tab.setAttribute('aria-selected', on ? 'true' : 'false'); }
      if (view) view.hidden = !on;
    });
    if (els.composer) els.composer.style.display = v === 'chat' ? '' : 'none';
    if (v === 'digest') renderDigest();
    if (v === 'notes') renderNotes();
  }

  /* ============ 16. 입력창 · 멘션 · 전송 ============ */
  function autoGrow() {
    const ta = els.chatInput; if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = Math.min(ta.scrollHeight, 132) + 'px';
  }
  function updateTargetPreview() {
    if (!els.chatInput || !els.targetPreview) return;
    const text = els.chatInput.value;
    const ids = addressedIds(text);
    if (!text.trim()) { els.targetPreview.textContent = '→ 그냥 말하면 피클 대장이 맡을 사람을 정해요'; els.targetPreview.className = 'target-preview'; return; }
    if (!ids.length) {
      els.targetPreview.textContent = '→ 피클 대장에게 전달 (배정은 피클 대장이)';
      els.targetPreview.className = 'target-preview is-lead';
    } else if (ids.length === AGENTS.length) {
      els.targetPreview.textContent = '→ 7인 모두에게';
      els.targetPreview.className = 'target-preview is-multi';
    } else {
      els.targetPreview.textContent = '→ ' + ids.map((id) => A[id].name).join(', ') + '에게';
      els.targetPreview.className = 'target-preview is-direct';
    }
  }
  function fillComposer(text) {
    const ta = els.chatInput;
    if (!ta) return;
    ta.value = text;
    autoGrow();
    updateTargetPreview();
    ta.focus();
    try { ta.setSelectionRange(ta.value.length, ta.value.length); } catch (e) { /* ignore */ }
  }
  function insertMention(token) {
    const ta = els.chatInput;
    if (!ta) return;
    const start = typeof ta.selectionStart === 'number' ? ta.selectionStart : ta.value.length;
    const end = typeof ta.selectionEnd === 'number' ? ta.selectionEnd : ta.value.length;
    const before = ta.value.slice(0, start), after = ta.value.slice(end);
    const prefix = before && !/\s$/.test(before) ? ' ' : '';
    const inserted = prefix + token + ' ';
    ta.value = before + inserted + after;
    const pos = (before + inserted).length;
    autoGrow();
    updateTargetPreview();
    ta.focus();
    try { ta.setSelectionRange(pos, pos); } catch (e) { /* ignore */ }
    if (S.view !== 'chat') switchView('chat');
  }

  function makeOrderKey() {
    const d = new Date();
    const md = `${pad2(d.getMonth() + 1)}${pad2(d.getDate())}`;
    const rnd = Math.random().toString(36).slice(2, 6).padEnd(4, '0');
    return `ord-${md}-${rnd}`;
  }

  async function handleSend() {
    const ta = els.chatInput;
    if (!ta) return;
    const text = ta.value.replace(/\s+$/, '');
    if (!text.trim()) { ta.focus(); return; }
    if (S.sending) return;
    S.sending = true;
    const ids = addressedIds(text);
    const recipients = ids.length ? ids : ['pickle'];   // 그냥 말하면 → 피클 대장(recipients: ["pickle"])
    const orderKey = makeOrderKey();
    const isRule = !ids.length && /^\s*(앞으로|이제부터|항상|매번)/.test(text);

    /* 입력창 비우기 — 노드는 유지, 값만 비운다 */
    ta.value = '';
    autoGrow();
    updateTargetPreview();
    chatStick = true;

    if (S.cfg && S.connected) {
      const baseMeta = { thread_id: orderKey, issued_via: 'sim-office-v4', mentioned: ids, leader: 'pickle', ui: 'pickle-lead' };
      let payload = {
        p_channel: 'all', p_sender: 'boss', p_recipients: recipients, p_msg_type: 'order', p_title: null,
        p_body: text, p_task_id: orderKey, p_metadata: baseMeta, p_require_progress_report: true, p_origin: 'office_direct',
      };
      let row = null, err = null, routed = '';
      try {
        row = await sendOrderToSupabase(payload);
      } catch (e) {
        err = e;
        /* 'all'(에이닷올 주임)이 아직 수신 허용 목록에 없을 때 — 피클 대장 경유로 전달 */
        if (recipients.includes('all') && /unknown recipient/i.test(String(e.message))) {
          const sub = recipients.filter((x) => x !== 'all');
          const fallbackTo = sub.length ? sub : ['pickle'];
          try {
            payload = Object.assign({}, payload, { p_recipients: fallbackTo, p_metadata: Object.assign({}, baseMeta, { 'all_fallback': 'recipient_whitelist' }) });
            row = await sendOrderToSupabase(payload);
            routed = '에이닷올 주임이 아직 수신 허용 목록에 없어 ' + (sub.length ? '나머지 대상 + 피클 대장 경유' : '피클 대장 경유') + '로 전달했습니다.';
            err = null;
          } catch (e2) { err = e2; }
        }
      }
      if (row && row.id) {
        upsertRemote(row);
        if (routed) { pushLocalNotice('⚠️ ' + routed, 'system'); }
        const targetsNow = orderTargets(normalizeRow(row));
        pushLocalNotice(`📨 지시 전송 완료 — ID ${orderLabel(normalizeRow(row))} · ${targetsNow.map((id) => A[id].short).join(', ')} · 응답 대기 중`, 'system');
      } else {
        /* 실패 → 기기 임시 기록 + 안내 */
        const lm = localMessage({ body: text, recipients, msgType: 'order', taskId: orderKey, failed: true, metadata: { thread_id: orderKey, error: String(err && err.message || err || '전송 실패') } });
        S.localMessages.push(lm); saveLocalMessages();
        pushLocalNotice('⚠️ Supabase 전송 실패(' + truncate(String(err && err.message || err), 60) + ') — 이 기기에만 임시 저장했습니다.', 'system');
      }
    } else {
      const lm = localMessage({ body: text, recipients, msgType: 'order', taskId: orderKey, metadata: { thread_id: orderKey, issued_via: 'sim-office-v4' } });
      S.localMessages.push(lm); saveLocalMessages();
      pushLocalNotice('🔌 실데이터 미연결 — 이 기기에만 임시 저장했습니다. 상단 🔌 버튼으로 Supabase를 연결하면 실제 AI에게 전달됩니다.', 'system');
    }
    if (isRule) { addNote(text, true); toast('📝 규칙으로 느껴서 규칙 노트에 적어 뒀어요'); }
    S.sending = false;
    onDataChanged();
    /* 포커스 유지 */
    setTimeout(() => { try { if (document.activeElement !== ta) ta.focus(); } catch (e) { /* ignore */ } }, 0);
  }
  function pushLocalNotice(body, kind) {
    const lm = localMessage({ sender: 'system', recipients: [], msgType: 'chat', body, metadata: { notice: kind || 'system' } });
    S.localMessages.push(lm); saveLocalMessages();
  }

  /* ============ 17. 연결 설정 모달 ============ */
  function renderRealStatus() {
    if (!els.realStatus) return;
    if (!S.cfg) { els.realStatus.innerHTML = '<span class="rs-off">미연결 — Supabase URL과 anon public key를 넣으면 office_presence·office_messages를 실시간(Realtime)으로 받습니다. 입력값은 이 기기 localStorage에만 저장합니다.</span>'; return; }
    if (S.loading) { els.realStatus.innerHTML = '<span class="rs-load">불러오는 중…</span>'; return; }
    if (S.connected) {
      els.realStatus.innerHTML = `<span class="rs-on">연결됨 · presence ${Object.keys(S.presence).length}명 · 메시지 ${S.messages.filter((m) => m.remote).length}건 · ${S.rt.state === 'live' ? '🟢 실시간 구독 중' : '🟡 15초 폴링'} · ${S.syncedAt ? fmtTime(S.syncedAt) + ' 동기화' : ''}</span>`;
      return;
    }
    els.realStatus.innerHTML = '<span class="rs-err">연결 실패 — ' + esc(S.error || '응답 없음') + '</span>';
  }
  function openRealModal() {
    if (!els.realModal) return;
    if (els.realUrl) els.realUrl.value = S.cfg ? S.cfg.url : '';
    if (els.realKey) els.realKey.value = S.cfg ? S.cfg.key : '';
    renderRealStatus();
    els.realModal.classList.add('open');
  }
  function closeRealModal() { if (els.realModal) els.realModal.classList.remove('open'); }
  function openDriveModal() {
    if (!els.driveModal) return;
    els.driveBody.innerHTML = `<a class="drive-open" href="${DRIVE_URL_FIXED}" target="_blank" rel="noopener noreferrer">📂 Google Drive 'AI-Office' 폴더 열기</a>
      <div class="drive-note"><b>AI-Office 자료실</b> — 7인 AI가 자료를 찾고 결과물을 정리하는 공용 폴더입니다. 아래 명판(책장)이나 이 버튼으로 엽니다.</div>
      <div class="drive-list"><h4>📄 Drive에 올라가 있는 스킬 카드</h4>${AGENTS.map((a) => `<div class="drive-item"><span>📄</span><b>${esc(a.id)}.md</b><span class="where">skills · ${esc(a.name)}</span><a class="drive-item-link" href="${DRIVE_SKILLS_URL}" target="_blank" rel="noopener noreferrer">Drive</a></div>`).join('')}</div>`;
    els.driveModal.classList.add('open');
  }
  function closeDriveModal() { if (els.driveModal) els.driveModal.classList.remove('open'); }

  /* ============ 18. 토스트 ============ */
  let toastTimer = null;
  function toast(msg) {
    if (!els.toastWrap) return;
    els.toastWrap.textContent = msg;
    els.toastWrap.classList.add('is-on');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toastWrap.classList.remove('is-on'), 2600);
  }

  /* ============ 19. 3D 사무실 마운트 · 2D 폴백 ============ */
  let office3d = null, officeFailed = false;
  function renderFallback(live) {
    if (!els.officeFallback) return;
    els.officeFallback.hidden = false;
    els.office3d.style.display = 'none';
    if (!els.fallbackGrid) return;
    els.fallbackGrid.innerHTML = AGENTS.map((a) => {
      const l = live[a.id];
      return `<button type="button" class="fb-agent zone-${l.zone}" data-agent="${a.id}" style="--c:${a.color}"><span class="fb-ava" style="background:${a.color}">${esc(a.short.slice(0, 1))}</span><b>${a.id === 'pickle' ? '👑 ' : ''}${esc(a.short)}</b><em>${esc(l.bubble || l.connLabel)}</em></button>`;
    }).join('');
  }
  async function mount3D() {
    if (officeFailed) { updateOffice(); return; }
    let mod = null;
    try {
      mod = await import('./assets/office3d.js');
    } catch (e) {
      officeFailed = true; renderFallback(computeLive()); return;
    }
    if (!mod.webglSupported()) { officeFailed = true; renderFallback(computeLive()); return; }
    try {
      office3d = await mod.mountOffice(els.office3d, {
        onSelectAgent: (id) => { insertMention(A[id].nick); toast(`${A[id].name} 멘션을 입력창에 넣었습니다`); },
        onDrive: () => openDriveModal(),
      });
      if (els.officeFallback) els.officeFallback.hidden = true;
      if (els.office3d) els.office3d.style.display = '';
      updateOffice();
    } catch (e) {
      office3d = null; officeFailed = true;
      renderFallback(computeLive());
    }
  }

  /* ============ 20. 이벤트 바인딩 ============ */
  function bind() {
    /* 탭 */
    [els.tabChat, els.tabDigest, els.tabNotes].forEach((t) => t && t.addEventListener('click', () => switchView(t.getAttribute('data-view'))));

    /* 멘션 칩 — 정적 버튼 (한 번만 생성) */
    if (els.mentionRow) {
      els.mentionRow.innerHTML = QUICK_MENTIONS.map((tok) => `<button type="button" class="chip-mention" data-mention="${esc(tok)}">${esc(tok)}</button>`).join('');
      els.mentionRow.addEventListener('click', (e) => {
        const b = e.target.closest('[data-mention]');
        if (b) insertMention(b.getAttribute('data-mention'));
      });
    }
    /* 멤버 배지 · 2D 폴백 — 위임 클릭 → @멘션 */
    const pickMember = (e) => { const b = e.target.closest('[data-agent]'); if (b) { insertMention(A[b.getAttribute('data-agent')].nick); } };
    if (els.memberStrip) els.memberStrip.addEventListener('click', pickMember);
    if (els.fallbackGrid) els.fallbackGrid.addEventListener('click', pickMember);

    /* 입력창 — 절대 재생성하지 않음. 값 변경·전송만 처리 */
    const ta = els.chatInput;
    if (ta) {
      ta.addEventListener('input', () => { autoGrow(); updateTargetPreview(); });
      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
          e.preventDefault();
          handleSend();
        }
      });
      ta.addEventListener('focus', () => els.composer && els.composer.classList.add('is-focus'));
      ta.addEventListener('blur', () => els.composer && els.composer.classList.remove('is-focus'));
    }
    if (els.composerForm) els.composerForm.addEventListener('submit', (e) => { e.preventDefault(); handleSend(); });
    if (els.sendBtn) els.sendBtn.addEventListener('click', (e) => { e.preventDefault(); handleSend(); });

    /* 채팅 로그 클릭 위임 — 취합 보기 링크 */
    if (els.chatLog) {
      els.chatLog.addEventListener('click', (e) => {
        const b = e.target.closest('[data-digest]');
        if (!b) return;
        const id = b.getAttribute('data-digest');
        switchView('digest');
        const card = els.digestList && els.digestList.querySelector(`[data-thread="${id}"]`);
        if (card) card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
    if (els.digestList) els.digestList.addEventListener('click', handleDigestClick);

    /* 규칙 노트 */
    if (els.noteForm) {
      els.noteForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const v = els.noteInput ? els.noteInput.value.trim() : '';
        if (!v) return;
        els.noteInput.value = '';
        addNote(v);
      });
    }
    if (els.notesList) {
      els.notesList.addEventListener('click', (e) => {
        const b = e.target.closest('[data-delnote]');
        if (!b) return;
        const id = b.getAttribute('data-delnote');
        S.notes = S.notes.filter((n) => n.id !== id);
        saveLocalNotes(); renderNotes();
      });
    }

    /* 헤더 */
    if (els.realBtn) els.realBtn.addEventListener('click', openRealModal);
    if (els.realClose) els.realClose.addEventListener('click', closeRealModal);
    if (els.driveBtn) els.driveBtn.addEventListener('click', openDriveModal);
    if (els.driveClose) els.driveClose.addEventListener('click', closeDriveModal);
    [els.realModal, els.driveModal].forEach((m) => m && m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); }));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closeRealModal(); closeDriveModal(); } });

    if (els.realForm) {
      els.realForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = String(els.realUrl.value || '').trim().replace(/\/+$/, '');
        const key = String(els.realKey.value || '').trim();
        if (!/^https?:\/\//i.test(url) || !key) { els.realStatus.innerHTML = '<span class="rs-err">URL(https://…)과 anon public key를 모두 입력해 주세요.</span>'; return; }
        S.cfg = { url, key }; saveCfg(S.cfg);
        els.realStatus.innerHTML = '<span class="rs-load">연결하는 중…</span>';
        connectReal();
        setTimeout(() => { renderRealStatus(); if (S.connected) toast('🔌 실데이터 연결됨 — 실시간 구독을 시작합니다'); }, 1500);
      });
    }
    if (els.realDisconnect) els.realDisconnect.addEventListener('click', () => { disconnectReal(); renderRealStatus(); toast('연결을 해제했습니다'); });

    /* 3D 접기/펼치기 (모바일) */
    if (els.officeToggle) {
      els.officeToggle.addEventListener('click', () => {
        const collapsed = els.split.classList.toggle('office-collapsed');
        els.officeToggle.textContent = collapsed ? '▼ 3D 펼치기' : '▲ 접기';
        if (office3d) { const d = office3d.debug(); void d; }
      });
    }
    if (els.officeZoom) {
      els.officeZoom.addEventListener('click', () => {
        els.split.classList.toggle('office-zoom');
        els.officeZoom.textContent = els.split.classList.contains('office-zoom') ? '🔍 원래대로' : '🔍 크게';
      });
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden && S.cfg && !S.loading) fetchAll(true); });
  }

  /* ============ 21. 시작 ============ */
  async function init() {
    grabEls();
    loadCfg();
    S.cfg = loadCfg();
    loadLocalMessages();
    loadLocalNotes();
    S.messages = S.messages || [];
    rebuildMessages();
    S.threads = buildThreads(S.messages);
    bind();
    switchView('chat');
    updateTargetPreview();
    updateBadges();
    updateDigestBadge();
    updateNotesBadge();
    renderChat();
    /* 3D 마운트는 먼저(렌더가 무거워도 단톡방은 바로 사용 가능) */
    mount3D();
    if (S.cfg) { setTimeout(() => connectReal(), 250); startPolling(); }

    /* 디버그/테스트용 핸들 — 실데이터 외에는 아무것도 만들지 않는다 */
    window.SimOffice = {
      version: VERSION,
      state: S,
      agents: AGENTS,
      live: () => computeLive(),
      threads: () => S.threads,
      send: (t) => { fillComposer(t); return handleSend(); },
      openConnect: openRealModal,
      closeConnect: closeRealModal,
      openDrive: openDriveModal,
      addNote,
      switchView,
      refresh: () => fetchAll(true),
      office: () => office3d,
      officeFailed: () => officeFailed,
      chatRows: () => Array.from(chatRows.keys()),
    };
    window.dispatchEvent(new CustomEvent('simoffice:ready'));
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
