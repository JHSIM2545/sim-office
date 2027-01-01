/* =========================================================
   SIM Office (심 오피스) v7 — 3D 디오라마 · 자율 Living Office (바닐라 JS, 의존성 없음)
   · office-bg.jpg 3D 디오라마 위 7명 AI 캐릭터(피클·클로드·재미나이·GPT·뮤즈·버드·에이닷올)가 실제 좌표로 살아 움직임
   · AI 컨셉 색상 + 머리 위 AI 아이콘 배지 + 전용 업무지시 윈도우(명령창 팝업)
   · 하단 Work Board 상시 표시 · workboard.html(공용 워크보드)와 실시간 동기화
   · v3 자율 모드(기본 ON): 유휴 직원 3~7초 자율 산책(커피·소파·복사기·체스·동료 대화) ·
     작업 중 미세 타이핑/말풍선 로테이션/복사기·순회점검 · 자율 업무 순환(보고→승인→핸드오프→새 소일거리) ·
     25~40초 자율 이벤트(GPT 무료 한도 연출·자료 확인·스탠드업) · 사용자 입력 중에는 양보(방해 금지)
   · working 캐릭터는 미니 노트북(열린 화면 글로우)으로 양손 타이핑
   · 모든 업무에 '공용 워크보드 실시간 진도 등록 필수' 요건 + 실제 전달 브리지
   ========================================================= */
(function () {
  'use strict';

  /* ============ 0. 유틸 ============ */
  const STORAGE_KEY = 'ai-office-v2-state';
  const SYNC_CHANNEL = 'ai-office-sync';
  const REVIEW_MS = 25000;        // 검수 대기 → 자동 승인까지
  const REPORT_MS = 3200;         // 보고 도착 → 자동 승인
  const KICKOFF_MS = 5800;        // 분장 회의 진행 시간
  const MEETING_MS = 48000;       // 회의 자동 종료
  const REST_MS = 30000;          // 수동 휴식/졸기 지속
  const REPORT_EVERY_MS = 14000;  // 진행 중 실시간 진도 등록 간격
  const MAX_EVENTS = 80;
  const MAX_ARTIFACTS = 40;
  const PXW = 16.72, PXH = 9.41;  // 가상 px per 1% (1672×941 기준)
  const SPEED = 330;              // 가상 px/s

  const $ = (sel, el) => (el || document).querySelector(sel);
  const $$ = (sel, el) => Array.from((el || document).querySelectorAll(sel));
  const now = () => Date.now();
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p) => p + '-' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const truncate = (s, n) => { s = String(s || '').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
  const pad2 = (n) => String(n).padStart(2, '0');
  const hhmm = (ts) => { const d = new Date(ts); return pad2(d.getHours()) + ':' + pad2(d.getMinutes()); };
  const timeAgo = (ts) => {
    const s = Math.max(0, Math.floor((Date.now() - ts) / 1000));
    if (s < 60) return s + '초 전';
    if (s < 3600) return Math.floor(s / 60) + '분 전';
    if (s < 86400) return Math.floor(s / 3600) + '시간 전';
    return Math.floor(s / 86400) + '일 전';
  };
  const hashNum = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return Math.abs(h); };
  const pseudo = (str) => (hashNum(str) % 1000) / 1000;

  /* ============ 1. AI 직원 7명 정의 (AI 컨셉 색상) ============ */
  // 확정 조직도(7인) — 이름 · 직급 · 역할 · 강점 스킬 카드(skills/{id}.md)
  const AGENT_DEFS = [
    {
      id: 'pickle', name: '피클 실장', role: '실장', dept: '비서실', aiLabel: '피클',
      g: ['#a7f3d0', '#34d399', '#059669'], c: '#0ea472', c1: '#6ee7b7',
      integration: '피클/쏘쿨 비서앱', desc: '명령수행 · 업무분장 · 성과분석 · 대외 전화걸기 대행',
      rate: 0.34, home: 'home_pickle', backup: ['gemini', 'claude'],
      lines: ['명령 수행 중', '업무분장 정리 중', '성과분석 집계 중', '대외 전화 대행 준비 중']
    },
    {
      id: 'claude', name: '클로드 대리', role: '대리', dept: '개발팀', aiLabel: '클로드',
      g: ['#fdba74', '#fb923c', '#c2410c'], c: '#e05a12', c1: '#fb923c',
      integration: 'Claude / GitHub 연동', desc: '코딩 · 툴/앱 제작',
      rate: 0.46, home: 'home_claude', backup: ['gemini', 'gpt'],
      lines: ['코드 작성 중', '버그 수정 중', '웹툴 빌드 중', '깃허브 푸시 확인 중']
    },
    {
      id: 'gemini', name: '재미나이 대리', role: '대리', dept: '문서·정보팀', aiLabel: '재미나이',
      g: ['#93c5fd', '#6366f1', '#a855f7'], c: '#6366f1', c1: '#818cf8',
      integration: 'Gemini API / 웹훅', desc: '문서작성 · 정보관리',
      rate: 0.36, home: 'home_gemini', backup: ['bird', 'gpt'],
      lines: ['문서 작성 중', '입찰공고 정리 중', '거래처 DB 업데이트 중', '출처 확인 중']
    },
    {
      id: 'gpt', name: 'GPT 사원', role: '사원·알바', dept: '알바팀', aiLabel: 'GPT',
      g: ['#5eead4', '#2dd4bf', '#0f766e'], c: '#0d9488', c1: '#5eead4',
      integration: 'ChatGPT / 웹훅 (무료 한도)', desc: '그림 그리기 등 알바업무 · ChatGPT 무료 한도만 사용',
      badge: '알바 · 무료 한도',
      rate: 0.46, home: 'home_gpt', backup: ['muse', 'gemini'],
      lines: ['그림 그리는 중 (무료 한도)', '일러스트 시안 중', '현수막 배경 생성 중', '무료 한도 아끼는 중']
    },
    {
      id: 'muse', name: '뮤즈 과장', role: '과장', dept: '영업관리팀', aiLabel: '뮤즈',
      g: ['#f9a8d4', '#f472b6', '#9333ea'], c: '#c026d3', c1: '#f472b6',
      integration: 'Muse / VD Remote 채널', desc: '영업관리(일보·통계) · 영업전략 · 폰 앱 컨트롤(VD Remote)',
      rate: 0.44, home: 'home_muse', backup: ['gemini', 'bird'],
      lines: ['일일 영업일보 집계 중', '통계표 만드는 중', '영업전략 정리 중', '폰 앱 원격 조작 중']
    },
    {
      id: 'bird', name: '버드 사원', role: '사원', dept: '메일·운영팀', aiLabel: '버드',
      g: ['#7dd3fc', '#38bdf8', '#0369a1'], c: '#0284c7', c1: '#38bdf8',
      integration: 'Mail / 웹훅', desc: '메일관리 등',
      rate: 0.48, home: 'home_bird', backup: ['gemini', 'pickle'],
      lines: ['메일 분류 중', '중요 메일 요약 중', '구독 메일 정리 중', '보안 알림 확인 중']
    },
    {
      id: 'all', name: '에이닷올 주임', role: '주임', dept: '통화·민원팀', aiLabel: 'SKT A.ll',
      g: ['#a5f3fc', '#4f46e5', '#1e1b4b'], c: '#4338ca', c1: '#22d3ee',
      integration: 'SKT 에이닷올 (A.ll) · 전화/문자', desc: '지사장님 본인 번호 전화 대신 걸기 · 통화 녹음/AI 요약 & 회의록 · 공공 증명서 79종/정부 혜택 · KTX 예매',
      badge: '전화 대신 걸기',
      rate: 0.42, home: 'home_all', backup: ['pickle', 'gemini'],
      lines: ['전화 대신 거는 중', '통화 녹음 요약 중', '회의록 정리 중', '증명서·혜택 확인 중']
    }
  ];
  // 지시 패킷에 자동 포함되는 AI별 강점 요약 한 줄 (skills/{id}.md 스킬 카드 머리말과 같은 내용)
  const SKILL_SUMMARY = {
    pickle: '총괄·오케스트레이션 — 명령 접수, 업무분장, 사전 브리핑, Fallback 대체 배정, 검수·승인, 종합 보고, 지사장님 대신 전화',
    claude: '긴 코드·설계·디버깅·리팩터링 — 야구게임·VD Remote·SIM Assistant·웹툴 제작 및 GitHub 배포',
    gemini: 'Google 생태계 직결(Drive·Docs·Sheets) — AI-Office 자료실 전담, 문서·보고서·정보관리, 날씨·키워드 뉴스',
    gpt: '이미지 생성·아이디어·가벼운 초안 — 현수막·배경 그림·시안 (ChatGPT 무료 한도만 사용, 소진 시 퇴근→대체)',
    muse: 'Gmail 수집·영업 데이터 집계·영업전략 — 일일 영업일보·통계·TA 정리, 폰 앱(VD Remote) 제어, 창가 바 테이블 자리',
    bird: '네이버 메일 직결 — 대량 메일 검색·분류, 중요 알림 요약, 첨부 추출 후 Drive 전달',
    all: 'SKT 에이닷올(A.ll) — 지사장님 본인 번호 전화 대신 걸기, 통화 녹음/AI 요약·회의록, 공공 증명서 79종·정부 혜택, KTX 예매'
  };
  AGENT_DEFS.forEach((a, i) => { a.idx = i; a.focusTaskId = null; });
  const AGENTS = AGENT_DEFS;
  const AGENT_MAP = Object.fromEntries(AGENTS.map((a) => [a.id, a]));
  const getAgent = (id) => AGENT_MAP[id] || null;

  const STATUS_LABEL = {
    working: '작업 중', review: '검수 대기', meeting: '회의 중', handoff: '전달 중',
    reporting: '보고 중', assign: '지시 중', resting: '휴식 중', sleeping: '졸고 있음', offduty: '퇴근·한도소진', done: '완료', idle: '대기 중'
  };
  const STATUS_SHORT = { working: '작업 중', review: '검수 대기', meeting: '회의 중', handoff: '전달 중', reporting: '보고 중', assign: '지시 중', resting: '휴식 중', sleeping: '졸고 있음', offduty: '퇴근', done: '완료', idle: '대기 중' };
  const TASK_STATUS_LABEL = { queued: '선행 대기', working: '작업 중', review: '검수 대기', done: '완료' };
  const ACTION_LABEL = { pickle: '요약·검수', claude: '구현·빌드', gemini: '조사·분석', gpt: '문서·제안서', muse: '디자인·영상', bird: '원격 실행·확인', all: '통화·회의록' };
  const TYPE_ICON = { doc: '📄', image: '🖼', data: '📊', audio: '🎵', code: '💻', link: '🔗', video: '🎬' };
  const TYPE_LABEL = { doc: '문서', image: '이미지', data: '데이터', audio: '음원', code: '코드', link: '링크', video: '영상' };
  const EV_ICON = { assign: '📨', reassign: '🔁', handoff: '📄', review: '🔍', approve: '✔️', done: '✅', artifact: '📎', comment: '💬', system: '🤖', reject: '↺', progress: '📈' };

  // AI별 실제 전달 채널 (업무지시 윈도우에 표시)
  const CHANNELS = {
    pickle: { name: '피클/쏘쿨 비서앱', detail: 'Supabase RPC · webhook', ph: 'https://<project>.supabase.co/functions/v1/pickle-bridge' },
    claude: { name: 'Claude / GitHub 연동', detail: 'webhook · 지시서 복사', ph: 'https://<브리지 주소>/claude' },
    gemini: { name: 'Gemini API / 웹훅', detail: 'webhook · 지시서 복사', ph: 'https://<브리지 주소>/gemini' },
    gpt: { name: 'ChatGPT / 웹훅 (무료 한도)', detail: '무료 한도 전용 · 지시서 복사', ph: 'https://<브리지 주소>/gpt' },
    muse: { name: 'Muse / VD Remote 채널', detail: 'VD Remote · webhook', ph: 'https://<브리지 주소>/muse' },
    bird: { name: 'Mail / 웹훅', detail: 'mail webhook · 지시서 복사', ph: 'https://<브리지 주소>/bird' },
    all: { name: 'SKT 에이닷올 (A.ll)', detail: '전화 대신 걸기 · 통화 요약 · 증명서/KTX', ph: 'https://<브리지 주소>/all' }
  };
  const KICK_ROLE = { pickle: '명령수행·성과분석', claude: '코딩·툴', gemini: '문서·정보', gpt: '그림·알바', muse: '일보·통계', bird: '메일·요약', all: '전화대행·회의록' };

  const ROLE_ARTIFACT = {
    pickle: { type: 'doc', suffix: '요약 보고', ext: 'md', summary: '성과분석 요약 · 지사장님 보고용 3줄 · 결정 필요 사항' },
    claude: { type: 'code', suffix: '툴 빌드', ext: 'html', summary: 'korean_series_2026.html 반영 · 모바일 빌드 확인 완료' },
    gemini: { type: 'doc', suffix: '문서 정리', ext: 'docx', summary: '출처·확인일 포함 · 문서 초안' },
    gpt: { type: 'image', suffix: '그림 시안', ext: 'png', summary: '1024×1024 · ChatGPT 무료 한도 사용', caption: '에스원 북서울지사' },
    muse: { type: 'data', suffix: '통계표', ext: 'xlsx', summary: '일일 영업일보 집계 · 추이 차트 포함' },
    bird: { type: 'doc', suffix: '정리 노트', ext: 'md', summary: '메일 분류·요약 결과 · 중요 메일 3줄 요약' },
    all: { type: 'doc', suffix: '통화 요약', ext: 'md', summary: '통화 녹음 AI 요약 · 회의록 정리 · 후속 일정 제안' }
  };

  // 명령 라우팅 키워드 — 확정 조직도 기준 (문장에 먼저 나온 순서대로 최대 3단계 협업 체인)
  const ROUTES = [
    { id: 'all', src: '에이닷|에이닷올|전화 ?대신|대신 ?걸|전화 ?걸|통화 ?녹음|녹음|회의록|증명서|정부 ?혜택|민원|ktx|기차표|열차표|예매' },
    { id: 'muse', src: '일보|영업일보|통계|집계|영업전략|전략|실적|마감|추이|매출|영업관리|수주|해약|TA|쿠팡|후기|앱 ?컨트롤|vd ?remote|원격|폰|휴대폰|주문|결제|예약|알림' },
    { id: 'gemini', src: '문서|보고서|정보|DB|데이터베이스|거래처|정보관리|입찰공고|공고|조사|리서치|업데이트|정리' },
    { id: 'gpt', src: '그림|이미지|일러스트|배경|현수막|슬로건|시안|알바|썸네일|포스터|로고|짤' },
    { id: 'claude', src: '코딩|코드|게임|야구|빌드|버그|툴|웹툴|앱 제작|개발|기능 추가|자동화|스프라이트|모션' },
    { id: 'bird', src: '메일|이메일|mail|받은편지|수신함|구독' },
    { id: 'pickle', src: '전화|통화|대행|성과분석|분장|모닝|브리핑|종합' }
  ];
  const CHIP_COMMANDS = [
    '일일 영업일보 통계 분석해서 문서·이미지까지',
    '코딩 툴 만들어서 성과분석 보고',
    '노원구 입찰공고 문서 정리해서 현수막 그림까지',
    '거래처 전화 대신 걸어 통화 요약·회의록까지'
  ];
  const DEMO_ACTIONS = [
    { id: 'visit', label: '🏃 실장이 가서 지시' },
    { id: 'summon', label: '📞 불러서 지시' },
    { id: 'kickoff', label: '🏢 회의실 분장' },
    { id: 'briefing', label: '🌅 모닝 브리핑' }
  ];
  const AGENT_CHIPS = {
    pickle: ['북서울 마감 성과분석 요약', '업체 확인 전화 대행', '오늘 결정 필요 사항 정리'],
    claude: ['야구게임 기능 버그 수정·빌드', '업무 자동화 웹툴 제작', '타자 스윙 모션 다시 반영'],
    gemini: ['노원구 입찰공고 문서 정리', '거래처 정보 DB 업데이트', '주간 보고서 문서 초안'],
    gpt: ['현수막용 배경 그림 생성', '슬로건 일러스트 시안 1장', '카드뉴스용 짤 이미지 3장'],
    muse: ['일일 영업일보 통계 집계', '쿠팡 앱 후기 원격 작성', '이번 주 영업전략 정리'],
    bird: ['미읽음 중요 메일 분류·요약', '구독·보안 알림 메일 정리', '받은편지함 정리'],
    all: ['거래처에 전화 대신 걸어 연결해줘', '오늘 통화 녹음 요약해서 회의록 정리해', '정부 혜택·증명서 발급 방법 알려줘', '내일 서울→부산 KTX 예매해줘']
  };

  /* ---------- Google Drive 자료실 (AI-Office 공용 폴더) ---------- */
  // 명판(📁 Google Drive 자료실) 클릭 시 열리는 실제 폴더 URL. 전체 폴더 구조: drive-store/folders.json
  const DRIVE_ARCHIVE_URL = 'https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8';
  const DRIVE_FOLDERS = {
    shared: 'https://drive.google.com/drive/folders/16Rd9qXZXbesvD-Zwa5Gpb6-G0QOfHOKP',
    workboard: 'https://drive.google.com/drive/folders/1qL3TqvAyLsAJ7TtQsK-DXPygkkeAAWPc',
    inbox: 'https://drive.google.com/drive/folders/1DlxOYUenSLsrirNZVTsbHcSr3L9M0nup',
    outbox: 'https://drive.google.com/drive/folders/18BmaKAG8j7auxyYFjtc5OrwX6KKoT0JF'
  };

  /* ============ 2. 무대 좌표 — office-bg.jpg(1672×941) 실측 % ============ */
  const SPOTS = {
    home_pickle: { x: 14.1, y: 71.0, via: '__portal__', label: '실장실' },
    home_claude: { x: 42.0, y: 45.5, via: 'A2', label: '중앙 책상 2' },
    home_gemini: { x: 59.2, y: 36.1, via: 'C1', label: '중앙 책상 1' },
    home_gpt: { x: 41.6, y: 66.1, via: 'C4', label: '중앙 책상 4' },
    home_all: { x: 65.6, y: 53.6, via: 'B2', label: '중앙 책상 3(오른쪽)' },
    home_muse: { x: 87.0, y: 48.6, via: 'G0', label: '창가 바 테이블' },
    home_bird: { x: 55.3, y: 79.7, via: 'C4', label: '안내 데스크' },

    presenter: { x: 34.4, y: 16.0, via: 'M1' },
    seat0: { x: 30.4, y: 22.4, via: 'MIa' },   // 오른쪽 위 의자
    seat1: { x: 29.4, y: 30.8, via: 'MIa' },   // 오른쪽 아래 의자
    seat2: { x: 17.5, y: 22.4, via: 'MIl' },   // 왼쪽 위 의자
    seat3: { x: 16.3, y: 30.4, via: 'MIbl' },  // 왼쪽 아래 의자
    seat4: { x: 25.7, y: 32.4, via: 'MIbc' },  // 테이블 앞쪽 끝자리
    seat5: { x: 20.5, y: 35.6, via: 'MIbc' },  // 앞쪽 왼쪽 의자 앞 (7인 전원 회의용 6번째 좌석)

    coffee: { x: 54.6, y: 20.6, via: 'P1' },
    coffeeB: { x: 59.8, y: 20.6, via: 'P1' },   // 커피 바 오른쪽 — 커피 구역은 한 번에 1명만
    sofaA: { x: 73.2, y: 26.0, via: 'R1' },
    sofaB: { x: 79.9, y: 26.0, via: 'B1' },
    chessA: { x: 80.6, y: 66.6, via: 'G1' },
    chessB: { x: 88.6, y: 65.8, via: 'G0' },
    foosball: { x: 79.2, y: 75.6, via: 'G1' },
    copier: { x: 13.8, y: 48.4, via: 'A3' },
    drive: { x: 18.6, y: 51.2, via: 'A3' },   // Google Drive 자료실 — 왼쪽 책장·복사기 구역 앞 (명판에 가리지 않게 살짝 오른쪽)

    portal: { x: 26.6, y: 61.8 },                       // 실장실 문 밖
    bossDoor: { x: 27.8, y: 62.0, via: 'P0' },          // 불러서 지시 — 실장실 문 앞
    reportSpot: { x: 30.2, y: 66.4, via: 'P0' }         // 완료 보고 — 실장실 앞 보고 자리
  };
  const HOME_SIDE = { // 찾아가기 지시·핸드오프 시 상대 곁에 서는 자리
    pickle: { x: 27.8, y: 62.0, via: 'P0' },
    claude: { x: 36.6, y: 49.0, via: 'A2' },
    gemini: { x: 63.6, y: 39.6, via: 'C1' },
    gpt: { x: 41.6, y: 71.9, via: 'C4' },
    muse: { x: 85.0, y: 51.6, via: 'G0' },
    bird: { x: 55.3, y: 74.6, via: 'C4' },
    all: { x: 68.8, y: 57.8, via: 'B2' }
  };
  const REST_POOL = ['coffee', 'coffeeB', 'sofaA', 'sofaB', 'chessA', 'chessB', 'foosball', 'copier'];
  const REST_LINE = {
    coffee: '커피 한 잔 ☕', coffeeB: '커피 한 잔 ☕', sofaA: '소파에서 잠깐 휴식', sofaB: '소파에서 잠깐 휴식',
    chessA: '체스 한 판 ♟', chessB: '체스 한 판 ♟', foosball: '풋볼 한 판 ⚽', copier: '복사기 앞에서 정리 중'
  };
  const REST_COFFEE_SPOTS = { coffee: 1, coffeeB: 1, sofaA: 1, sofaB: 1 };
  /* 자율 방문 스팟 점유 — 같은 구역(그룹)에는 한 번에 한 명만 서서 이름표·말풍선이 겹치지 않게.
     sofaA/B · coffee/coffeeB · chessA/B 는 옆 자리 슬롯, copier/drive 는 왼쪽 자료실 코너 한 구역. */
  const SPOT_GROUP = {
    coffee: 'coffee', coffeeB: 'coffee', sofaA: 'sofa', sofaB: 'sofa',
    chessA: 'chess', chessB: 'chess', foosball: 'foosball', copier: 'corner', drive: 'corner'
  };

  /* ============ v3 자율 Living Office 설정 ============ */
  const AUTO_DWELL_MIN_MS = 2500, AUTO_DWELL_MAX_MS = 4300;   // 한 자리 체류 → 3~7초 간격으로 이동
  const AUTO_EVENT_MIN_MS = 25000, AUTO_EVENT_MAX_MS = 40000; // 자율 이벤트 간격
  const AUTO_QUOTA_SHOW_MS = 9000;                             // GPT 무료 한도 소진 연출 지속
  const VISIT_LINES = ['잘 돼 가요?', '커피 한 잔 하실래요?', '이 자료 좀 봐 주세요!', '진도는 좀 나오나요?', '같이 메뉴 정해요?'];
  const VISIT_REPLY = {
    working: ['네, 거의 다 됐어요!', '잘 돼 가요~ 조금만요!', '지금 집중 중이에요!'],
    review: ['검수만 기다리는 중이에요!', '거의 끝났어요!'],
    idle: ['네, 한가해요~', '커피 좋아요!'],
    sleeping: ['쿨쿨… 자는 중이에요'],
    resting: ['쉬는 중이에요~']
  };
  const AUTO_WORK_LINES = {
    pickle: ['노트북으로 성과분석 정리 중…', '업무분장 점검 중!', '지사장님 보고 준비 중'],
    claude: ['노트북으로 코딩 중…', '코드 타이핑 중!', '빌드 로그 확인 중…'],
    gemini: ['노트북으로 문서 정리 중…', '자료 대조 중…', '출처 확인 중!'],
    gpt: ['노트북으로 그림 시안 작업 중…', '무료 한도 아끼며 작업 중!'],
    muse: ['노트북으로 일보 집계 중…', '통계표 숫자 맞추는 중…', '영업전략 메모 중!'],
    bird: ['노트북으로 메일 분류 중…', '중요 메일 요약 중…', '받은편지함 정리 중!'],
    all: ['노트북으로 통화 요약 정리 중…', '회의록 작성 중!', '대신 걸 전화번호 확인 중…']
  };
  const AUTO_CHORES = {
    claude: ['야구게임 타격 모션 미세 조정·빌드', '업무 자동화 웹툴 버그 점검', '홈봇 위젯 동작 확인·빌드'],
    gemini: ['노원구 입찰공고 신규 건 정리', '거래처 정보 DB 최신화', '주간 회의록 문서 초안'],
    gpt: ['현수막 배경 시안 추가 생성 (무료 한도)', '카드뉴스용 짤 이미지 2장', '슬로건 일러스트 변형 시안'],
    muse: ['일일 영업일보 주간 추이 집계', '이번 주 영업전략 메모 정리', '해약·수주 현황 통계표 갱신'],
    bird: ['미읽음 메일 분류·요약', '구독·보안 알림 메일 정리', '받은편지함 라벨 정리'],
    all: ['거래처 확인 전화 대신 걸기·통화 요약', '주간 통화 녹음 회의록 정리', '정부 혜택·증명서 안내 조사', 'KTX 예매 일정 확인']
  };
  const NODES = {
    T1: [40.0, 21.5], T2: [46.0, 23.0], T3: [45.0, 31.0], T5: [68.0, 22.5], P1: [54.6, 22.5],
    C0: [49.0, 41.0], C1: [55.5, 42.5], C2: [55.5, 52.5], C3: [54.0, 63.0], C4: [54.0, 72.5],
    A1: [33.5, 42.5], A2: [33.5, 52.5], A3: [30.0, 49.0],
    H1: [77.5, 42.5], H2: [80.5, 37.0], R1: [68.5, 31.5], R2: [85.0, 34.5], B1: [83.8, 27.2],
    G0: [88.6, 58.4], G1: [79.0, 54.0], B2: [68.3, 58.5], P0: [26.6, 61.8],
    M0: [38.6, 17.8], M1: [34.6, 17.8], MIa: [32.0, 24.0], MIt: [24.0, 15.2], MIl: [14.3, 22.0],
    MIbl: [14.6, 31.0], MIbc: [21.0, 35.6], MIbr: [28.6, 35.2]
  };
  const EDGES = [
    ['T1', 'T2'], ['T1', 'M0'], ['M0', 'M1'], ['M1', 'MIa'], ['M1', 'MIt'], ['MIt', 'MIl'], ['MIl', 'MIbl'],
    ['MIbl', 'MIbc'], ['MIbc', 'MIbr'], ['MIbr', 'MIa'],
    ['T2', 'T3'], ['T2', 'P1'], ['P1', 'T5'], ['T5', 'R1'],
    ['T3', 'C0'], ['C0', 'C1'], ['C1', 'C2'], ['C2', 'C3'], ['C3', 'C4'], ['C2', 'A2'], ['A2', 'A1'], ['A1', 'A3'],
    ['C1', 'H1'], ['H1', 'H2'], ['H1', 'G1'], ['H2', 'R2'], ['R2', 'B1'], ['R1', 'H2'], ['G1', 'G0'],
    ['C3', 'B2'], ['B2', 'G1'], ['A2', 'P0']
  ];
  const ADJ = {};
  Object.keys(NODES).forEach((k) => { ADJ[k] = []; });
  EDGES.forEach(([a, b]) => { if (ADJ[a] && ADJ[b]) { ADJ[a].push(b); ADJ[b].push(a); } });

  const GLOWS = {
    pickle: { l: 16.5, t: 60.0, w: 4.0, h: 5.4 },
    claude: { l: 40.8, t: 34.2, w: 5.4, h: 6.3 },
    gemini: { l: 55.8, t: 24.3, w: 5.6, h: 6.7 },
    gpt: { l: 40.7, t: 56.2, w: 5.4, h: 6.4 },
    all: { l: 62.1, t: 41.4, w: 6.2, h: 6.7 }
  };

  /* ============ 3. AI 아이콘 + 3D풍 캐릭터 SVG ============ */
  const AI_ICONS = {
    pickle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.4 7.4h11.2v9.4M6.4 12h11.2" fill="none" stroke="#059669" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="19.4" cy="17.6" r="1.5" fill="#34d399"/></svg>',
    claude: '<svg viewBox="0 0 24 24" aria-hidden="true"><g stroke="#c2410c" stroke-width="2" stroke-linecap="round"><path d="M12 2.6v5.2M12 16.2v5.2M2.6 12h5.2M16.2 12h5.2M5.4 5.4l3.6 3.6M15 15l3.6 3.6M18.6 5.4L15 9M9 15l-3.6 3.6"/></g><circle cx="12" cy="12" r="2.3" fill="#fb923c"/></svg>',
    gemini: '<svg viewBox="0 0 24 24" aria-hidden="true"><defs><linearGradient id="gemi-ic" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#60a5fa"/><stop offset=".55" stop-color="#6366f1"/><stop offset="1" stop-color="#a855f7"/></linearGradient></defs><path d="M12 2.2c.6 4.4 3 6.9 7.6 7.6-4.6.7-7 3.1-7.6 7.5-.6-4.4-3-6.8-7.6-7.5 4.6-.7 7-3.2 7.6-7.6z" fill="url(#gemi-ic)"/><path d="M18.9 15.4c.3 2 1.3 3 3.2 3.4-1.9.3-2.9 1.3-3.2 3.2-.3-1.9-1.3-2.9-3.2-3.2 1.9-.4 2.9-1.4 3.2-3.4z" fill="#a855f7" opacity=".85"/></svg>',
    gpt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.8l8 4.6v9.2l-8 4.6-8-4.6V7.4z" fill="none" stroke="#0f766e" stroke-width="2.1" stroke-linejoin="round"/><path d="M12 2.8v18.4M4 7.4l16 9.2M20 7.4L4 16.6" stroke="#2dd4bf" stroke-width="1.25" opacity=".9"/></svg>',
    muse: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.8 17V5.8l8.6-2v10.4" fill="none" stroke="#9333ea" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/><ellipse cx="7.3" cy="17.3" rx="3.2" ry="2.6" fill="#db2777"/><ellipse cx="15.6" cy="14.4" rx="3.2" ry="2.6" fill="#9333ea"/></svg>',
    bird: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 5.8c-.9.5-1.8.7-2.8.6-.9-.8-2.1-.9-3.1-.2-1 .7-1.4 1.9-1.1 3.1-2.7-.1-5-1.2-6.9-3.3-.6 1.1-.7 2.3-.3 3.5.3.7.8 1.3 1.5 1.9-1.7.5-3.5.3-5.6-.6.1 2.6 1.8 4.6 4.6 5.6 2.2.8 4.6.7 7.1-.3 2.9-1.2 4.7-3.5 5.5-6.9.9-.2 1.8-.7 2.5-1.4-1 .3-1.9.3-2.8 0 .5-.6.9-1.4 1.4-2z" fill="#0284c7"/></svg>',
    all: '<svg viewBox="0 0 24 24" aria-hidden="true"><text x="11.8" y="17.4" text-anchor="middle" font-size="16" font-weight="900" font-family="Arial, Helvetica, sans-serif" fill="#4338ca">A.</text></svg>'
  };
  const aiIcon = (id) => AI_ICONS[id] || '';

  function accessorySVG(a) {
    const g = 'cg-acc-' + a.id;
    if (a.id === 'pickle') {
      return '' +
        '<path d="M52.5 89 L60 95 L67.5 89 L65.5 95.5 L54.5 95.5 Z" fill="#eafaf3"/>' +
        '<path d="M54.8 95.5 L65.2 95.5 L62.4 104 L60 114.5 L57.6 104 Z" fill="#1f2d55"/>' +
        '<path d="M57.8 102 L62.2 102 L61.2 108.5 L58.8 108.5 Z" fill="#34d399"/>' +
        '<path d="M22 62 Q26 15 60 15 Q94 15 98 62" fill="none" stroke="#1f2d55" stroke-width="5.6" stroke-linecap="round"/>' +
        '<rect x="13.5" y="52" width="15.5" height="27" rx="7.7" fill="#1f2d55"/>' +
        '<rect x="91" y="52" width="15.5" height="27" rx="7.7" fill="#1f2d55"/>' +
        '<circle cx="21.2" cy="65.5" r="4.2" fill="#34d399"/>' +
        '<path d="M98 76 Q95 92 82 93" fill="none" stroke="#1f2d55" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="80" cy="93" r="4.6" fill="#1f2d55"/>' +
        '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#0ea472" stroke-width="2"/>' +
        '<path d="M36 101.5h8M36 105h5" stroke="#0ea472" stroke-width="2" stroke-linecap="round"/>';
    }
    if (a.id === 'claude') {
      return '' +
        '<path d="M20 86 Q60 110 100 86 L100 96.5 Q60 121 20 96.5 Z" fill="url(#' + g + ')"/>' +
        '<path d="M21 92.5 Q60 116 99 92.5" fill="none" stroke="#ffe0cc" stroke-width="2.6" opacity=".85"/>' +
        '<path d="M86 99 L100 93.5 L103.5 115 Q97 121.5 91 115.5 Z" fill="url(#' + g + ')"/>' +
        '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#c2410c" stroke-width="2"/>' +
        '<path d="M36 101.5h8M36 105h8M36 108.5h5" stroke="#fb923c" stroke-width="1.8" stroke-linecap="round"/>';
    }
    if (a.id === 'gemini') {
      return '' +
        '<g fill="rgba(255,255,255,.16)" stroke="#5b5cf0" stroke-width="4"><circle cx="45" cy="68" r="15"/><circle cx="75" cy="68" r="15"/></g>' +
        '<path d="M60 66 Q60 63.5 60 66" fill="none" stroke="#5b5cf0" stroke-width="4"/>' +
        '<path d="M30 64.5 L17 59.5" stroke="#7c3aed" stroke-width="4" stroke-linecap="round"/>' +
        '<path d="M90 64.5 L103 59.5" stroke="#7c3aed" stroke-width="4" stroke-linecap="round"/>' +
        '<circle cx="45" cy="68" r="15" fill="none" stroke="#818cf8" stroke-width="1.4" opacity=".8"/>' +
        '<circle cx="75" cy="68" r="15" fill="none" stroke="#a855f7" stroke-width="1.4" opacity=".8"/>' +
        '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#6366f1" stroke-width="2"/>' +
        '<rect x="35.4" y="103" width="2.4" height="4" fill="#6366f1"/><rect x="38.8" y="101.5" width="2.4" height="5.5" fill="#a855f7"/><rect x="42.2" y="99.5" width="2.4" height="7.5" fill="#60a5fa"/>';
    }
    if (a.id === 'gpt') {
      return '' +
        '<path d="M52.5 89 L60 95 L67.5 89 L65.5 95.5 L54.5 95.5 Z" fill="#eafffb"/>' +
        '<path d="M54.8 95.5 L65.2 95.5 L62.4 104 L60 114.5 L57.6 104 Z" fill="url(#' + g + ')"/>' +
        '<path d="M57.8 102 L62.2 102 L61.2 108.5 L58.8 108.5 Z" fill="#ccfbf1" opacity=".9"/>' +
        '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#0d9488" stroke-width="2"/>' +
        '<path d="M36 101.5h8M36 105h8M36 108.5h5" stroke="#2dd4bf" stroke-width="1.8" stroke-linecap="round"/>';
    }
    if (a.id === 'muse') {
      return '' +
        '<path d="M20 62 Q22 14 60 14 Q98 14 100 62" fill="none" stroke="#7c3aed" stroke-width="6" stroke-linecap="round"/>' +
        '<rect x="8" y="50" width="16.5" height="29" rx="8.2" fill="#8b5cf6"/>' +
        '<rect x="95.5" y="50" width="16.5" height="29" rx="8.2" fill="#8b5cf6"/>' +
        '<rect x="12.4" y="55" width="7.6" height="19" rx="3.8" fill="#f472b6"/>' +
        '<rect x="100" y="55" width="7.6" height="19" rx="3.8" fill="#f472b6"/>' +
        '<ellipse cx="57" cy="27" rx="36" ry="14.5" transform="rotate(-9 57 27)" fill="url(#' + g + ')"/>' +
        '<ellipse cx="50" cy="21" rx="17" ry="5" transform="rotate(-9 50 21)" fill="#ffffff" opacity=".3"/>' +
        '<path d="M58 13.5 q2 -6 7 -6.5" fill="none" stroke="#8b5cf6" stroke-width="4" stroke-linecap="round"/>' +
        '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#c026d3" stroke-width="2"/>' +
        '<path d="M36 104.5 l3 -3 3 2 4 -4" fill="none" stroke="#c026d3" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    if (a.id === 'all') {
      // 에이닷올 주임 — 통화 헤드셋(인디고·시안) + 가슴 A. 배지
      return '' +
        '<path d="M25 62 Q28 16 60 16 Q92 16 95 62" fill="none" stroke="#312e81" stroke-width="4.6" stroke-linecap="round"/>' +
        '<rect x="18" y="52" width="13" height="24" rx="6.5" fill="#4338ca"/>' +
        '<rect x="89" y="52" width="13" height="24" rx="6.5" fill="#4338ca"/>' +
        '<circle cx="24.5" cy="64" r="3.4" fill="#22d3ee"/>' +
        '<circle cx="95.5" cy="64" r="3.4" fill="#22d3ee"/>' +
        '<path d="M24.5 76 Q26 92 40 94" fill="none" stroke="#312e81" stroke-width="3.6" stroke-linecap="round"/>' +
        '<circle cx="42" cy="94" r="4.2" fill="#22d3ee"/>' +
        '<rect x="31" y="96" width="22" height="14" rx="4" fill="#ffffff" stroke="#4338ca" stroke-width="2"/>' +
        '<text x="42" y="107" text-anchor="middle" font-size="11" font-weight="900" fill="#4338ca" font-family="Arial, Helvetica, sans-serif">A.</text>';
    }
    return '' +
      '<path d="M20 86 Q60 110 100 86 L100 96.5 Q60 121 20 96.5 Z" fill="url(#' + g + ')"/>' +
      '<path d="M21 92.5 Q60 116 99 92.5" fill="none" stroke="#e0f2fe" stroke-width="2.6" opacity=".9"/>' +
      '<g transform="rotate(8 102 88)">' +
        '<rect x="90" y="70" width="22" height="36" rx="6" fill="#1e2a44"/>' +
        '<rect x="93" y="74" width="16" height="27" rx="3" fill="#7dd3fc"/>' +
        '<circle cx="101" cy="103" r="1.8" fill="#94a3b8"/>' +
      '</g>' +
      '<rect x="32" y="96" width="16" height="13" rx="4" fill="#ffffff" stroke="#0284c7" stroke-width="2"/>' +
      '<path d="M36 101.5h8M36 105h8M36 108.5h5" stroke="#38bdf8" stroke-width="1.8" stroke-linecap="round"/>';
  }

  function charSVG(a) {
    const id = a.id;
    return `<svg class="char" viewBox="0 14 120 112" aria-hidden="true" focusable="false">
  <defs>
    <radialGradient id="cg-body-${id}" cx="34%" cy="22%" r="86%">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".12" stop-color="${a.g[0]}"/><stop offset=".52" stop-color="${a.g[1]}"/><stop offset="1" stop-color="${a.g[2]}"/>
    </radialGradient>
    <radialGradient id="cg-limb-${id}" cx="38%" cy="22%" r="85%">
      <stop offset="0" stop-color="#ffffff"/><stop offset=".3" stop-color="${a.g[0]}"/><stop offset="1" stop-color="${a.g[1]}"/>
    </radialGradient>
    <linearGradient id="cg-acc-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="${a.g[0]}"/><stop offset="1" stop-color="${a.g[2]}"/>
    </linearGradient>
  </defs>
  <ellipse cx="44" cy="117" rx="13" ry="7.5" fill="url(#cg-limb-${id})"/>
  <ellipse cx="76" cy="117" rx="13" ry="7.5" fill="url(#cg-limb-${id})"/>
  <g class="arm-l"><ellipse cx="18" cy="80" rx="10.5" ry="15" transform="rotate(16 18 80)" fill="url(#cg-limb-${id})"/></g>
  <g class="arm-r"><ellipse cx="102" cy="80" rx="10.5" ry="15" transform="rotate(-16 102 80)" fill="url(#cg-limb-${id})"/></g>
  <ellipse cx="60" cy="68" rx="46" ry="48" fill="url(#cg-body-${id})"/>
  <ellipse cx="60" cy="107" rx="31" ry="11" fill="#0b1c4a" opacity=".14"/>
  <ellipse cx="38" cy="34" rx="17" ry="10" transform="rotate(-24 38 34)" fill="#ffffff" opacity=".66"/>
  <ellipse cx="45" cy="29.5" rx="6" ry="3.4" transform="rotate(-24 45 29.5)" fill="#ffffff" opacity=".92"/>
  <g class="eyes-open">
    <ellipse cx="45" cy="68" rx="5.4" ry="7" fill="#18213a"/>
    <ellipse cx="75" cy="68" rx="5.4" ry="7" fill="#18213a"/>
    <circle cx="43.2" cy="65.4" r="2" fill="#ffffff"/>
    <circle cx="73.2" cy="65.4" r="2" fill="#ffffff"/>
  </g>
  <g class="eyes-sleep">
    <path d="M38 68 Q45 73 52 68" fill="none" stroke="#18213a" stroke-width="3.2" stroke-linecap="round"/>
    <path d="M68 68 Q75 73 82 68" fill="none" stroke="#18213a" stroke-width="3.2" stroke-linecap="round"/>
  </g>
  <ellipse cx="31" cy="80" rx="8" ry="4.6" fill="#ff7d9c" opacity=".42"/>
  <ellipse cx="89" cy="80" rx="8" ry="4.6" fill="#ff7d9c" opacity=".42"/>
  <path class="mouth-smile" d="M53 82 Q60 88.5 67 82" fill="none" stroke="#18213a" stroke-width="3.2" stroke-linecap="round"/>
  <path class="mouth-sleep" d="M56 84 Q60 88 64 84" fill="none" stroke="#18213a" stroke-width="2.8" stroke-linecap="round"/>
  <g class="sparkle" opacity=".9"><path d="M100 22 l2.2 5 5 2.2 -5 2.2 -2.2 5 -2.2 -5 -5 -2.2 5 -2.2z" fill="#ffffff"/></g>
  ${accessorySVG(a)}
</svg>`;
  }

  const PROP_SVG = {
    doc: '<svg viewBox="0 0 30 36"><rect x="3" y="2" width="24" height="32" rx="3.5" fill="#fff" stroke="#b9c6e2" stroke-width="1.6"/><path d="M8 9.5h14M8 15h14M8 20.5h10" stroke="#7c8dbb" stroke-width="2" stroke-linecap="round"/><path d="M8 26.5h7" stroke="#4f46e5" stroke-width="2" stroke-linecap="round"/></svg>',
    coffee: '<svg viewBox="0 0 26 32"><path d="M8.5 8.5c0-2 1.4-2 1.4-4.2M14 8.5c0-2 1.4-2 1.4-4.2" stroke="#dbe4f7" stroke-width="1.7" fill="none" stroke-linecap="round"/><path d="M4 11h16l-2.2 16a3 3 0 0 1-3 2.6H9.2a3 3 0 0 1-3-2.6z" fill="#fff" stroke="#b9c6e2" stroke-width="1.6"/><path d="M17.6 15h3a2.6 2.6 0 0 1 0 5.2h-3.5" fill="none" stroke="#b9c6e2" stroke-width="1.8"/><rect x="4.6" y="14.5" width="14.8" height="5.4" fill="#c98a5b"/></svg>',
    phone: '<svg viewBox="0 0 22 34"><rect x="1.5" y="1.5" width="19" height="31" rx="5" fill="#1e2a44"/><rect x="4.5" y="5" width="13" height="21" rx="2.5" fill="#7dd3fc"/><circle cx="11" cy="29" r="1.6" fill="#9fb0d0"/></svg>',
    pointer: '<svg viewBox="0 0 60 20"><path d="M56 15 L11 6.5" stroke="#e8b27a" stroke-width="3.4" stroke-linecap="round"/><circle cx="10" cy="6.2" r="4.2" fill="#f59e0b"/></svg>'
  };

  // v3 미니 노트북 — working 캐릭터 앞에 열린 글로우 화면 + 양손 톡톡 타이핑
  function laptopSVG(a) {
    const id = a.id;
    return '<svg viewBox="0 0 86 60" aria-hidden="true" focusable="false">' +
      '<defs>' +
        '<linearGradient id="lap-scr-' + id + '" x1="0" y1="0" x2="0.35" y2="1">' +
          '<stop offset="0" stop-color="#ffffff"/><stop offset=".3" style="stop-color:var(--c1)"/><stop offset="1" style="stop-color:var(--c2)"/>' +
        '</linearGradient>' +
        '<linearGradient id="lap-key-' + id + '" x1="0" y1="0" x2="0" y2="1">' +
          '<stop offset="0" stop-color="#f6f9ff"/><stop offset="1" stop-color="#cbd8f2"/>' +
        '</linearGradient>' +
      '</defs>' +
      '<ellipse cx="43" cy="56" rx="33" ry="3.2" fill="#0b1c4a" opacity=".18"/>' +
      '<rect x="13" y="2" width="60" height="38" rx="5.5" fill="#1e2a44" stroke="#0f1730" stroke-width="1.5"/>' +
      '<rect class="lap-screen" x="16.5" y="5.5" width="53" height="31" rx="3.2" fill="url(#lap-scr-' + id + ')"/>' +
      '<path d="M17.5 7.4 Q43 6.2 68.5 9.4 L68.5 13 Q43 10 17.5 11.6 Z" fill="#ffffff" opacity=".3"/>' +
      '<g fill="#ffffff" opacity=".88">' +
        '<rect x="20" y="10" width="19" height="2.5" rx="1.2"/><rect x="20" y="15" width="31" height="2.5" rx="1.2"/>' +
        '<rect x="24.5" y="20" width="22" height="2.5" rx="1.2"/><rect x="24.5" y="25" width="15" height="2.5" rx="1.2"/>' +
        '<rect x="20" y="30" width="9" height="2.5" rx="1.2"/>' +
      '</g>' +
      '<rect class="lap-caret" x="31" y="29.6" width="2.4" height="3.4" rx=".6" fill="#ffffff"/>' +
      '<rect x="8" y="40" width="70" height="16" rx="4.5" fill="url(#lap-key-' + id + ')" stroke="#93a8d4" stroke-width="1.5"/>' +
      '<g fill="#4f6698" opacity=".55">' +
        '<rect x="17" y="44" width="7" height="3.2" rx="1"/><rect x="26" y="44" width="7" height="3.2" rx="1"/><rect x="35" y="44" width="7" height="3.2" rx="1"/>' +
        '<rect x="44" y="44" width="7" height="3.2" rx="1"/><rect x="53" y="44" width="7" height="3.2" rx="1"/><rect x="62" y="44" width="7" height="3.2" rx="1"/>' +
        '<rect x="22" y="49.4" width="12" height="3.2" rx="1"/><rect x="36" y="49.4" width="22" height="3.2" rx="1"/><rect x="61" y="49.4" width="6" height="3.2" rx="1"/>' +
      '</g>' +
      '<ellipse class="lap-hand l" cx="15" cy="47.5" rx="6.6" ry="5" fill="url(#cg-limb-' + id + ')"/>' +
      '<ellipse class="lap-hand r" cx="71" cy="47.5" rx="6.6" ry="5" fill="url(#cg-limb-' + id + ')"/>' +
    '</svg>';
  }

  /* ============ 4. 상태 · 런타임 ============ */
  let S = {
    tasks: [], artifacts: [], events: [], selectedId: 'claude', tab: 'office', tick: 0,
    meeting: { presenter: null, since: 0, topic: '' },
    assignMode: 'auto', webhooks: {}, offDuty: {}, auto: true, autoGptOff: false
  };
  let flash = {};
  const RT = {};
  const SEQS = {};               // 진행 중인 연출 시퀀스
  let lastTickWall = Date.now();
  let lastPanelKey = '';
  let lastWsKey = '';
  let panelDraft = {};
  let pendingRebuild = false;
  let slideOn = false;
  let remoteApplying = false;
  let autoNextEventAt = 0;
  let autoGptRestoreAt = 0;
  let lastUserActionAt = 0;

  const els = {};
  const getTask = (id) => S.tasks.find((t) => t.id === id) || null;

  AGENTS.forEach((a) => {
    RT[a.id] = {
      pos: { x: SPOTS[a.home].x, y: SPOTS[a.home].y }, path: [], pathIdx: 0, moving: false, atDest: true,
      destKey: a.home, destPt: SPOTS[a.home], facing: 1, inside: a.id === 'pickle',
      override: null, overrideUntil: 0, idleMode: null, restSpot: null, until: 0,
      handoffTo: null, reporting: null, carry: null, doneUntil: 0, boostUntil: 0,
      fadeUntil: 0, pendingTeleport: null, portalEnd: false, seat: null, seqId: null,
      nextRoamAt: 0, visitTo: null, visitLine: '', afterVisit: false, errand: null,
      fidgetUntil: 0, nextFidgetAt: 0, nextBubbleAt: 0, nextErrandAt: 0, autoAssignAt: 0, choreIdx: 0
    };
  });

  /* ============ 5. 초기 데이터(데모 시드) ============ */
  function makeSeedTask(cfg, t0) {
    const rate = AGENT_MAP[cfg.assignee].rate;
    const t = {
      id: cfg.id, title: cfg.title, desc: cfg.desc || '', assignee: cfg.assignee,
      status: cfg.status, progress: cfg.progress || 0,
      parentId: cfg.parentId || null, needsReview: true, autoReview: true,
      createdAt: 0, startedAt: null, reviewSince: null, doneAt: null,
      milestones: [], logs: [], artifactIds: cfg.artifactIds || [], source: 'secretary',
      artifactTitle: cfg.artifactTitle || null, caption: cfg.caption || null,
      require_progress_report: true, dispatch_status: 'dispatched', dispatch_packet: null,
      last_report_at: null, progress_reports: []
    };
    if (cfg.status === 'done') {
      t.doneAt = cfg.doneAt; t.progress = 100;
      t.startedAt = cfg.doneAt - Math.round(100 / rate) * 1000;
      t.createdAt = t.startedAt - 30000; t.milestones = [25, 50, 75];
      t.last_report_at = cfg.doneAt; t.dispatch_status = 'dispatched';
    } else if (cfg.status === 'queued') {
      t.createdAt = cfg.createdAt || (t0 - 9 * 60e3);
    } else if (cfg.status === 'review') {
      t.progress = 100; t.reviewSince = t0;
      t.startedAt = t0 - Math.round(100 / rate) * 1000;
      t.createdAt = t.startedAt - 25000; t.milestones = [25, 50, 75];
      t.last_report_at = t0; t.dispatch_status = 'dispatched';
    } else {
      t.startedAt = Math.round(t0 - (cfg.progress / rate) * 1000);
      t.createdAt = t.startedAt - 25000;
      t.milestones = cfg.progress >= 75 ? [25, 50, 75] : cfg.progress >= 50 ? [25, 50] : cfg.progress >= 25 ? [25] : [];
      t.last_report_at = t0 - Math.round(4000 + pseudo(cfg.id) * 6000);
      t.dispatch_status = 'dispatched';
    }
    if (t.startedAt) {
      t.logs.push({ t: t.createdAt, who: 'pickle', text: cfg.chainNote || ('업무 배정 — ' + cfg.title) });
      t.logs.push({ t: t.startedAt, who: cfg.assignee, text: '작업 시작 · 워크보드 등록' });
      const lines = cfg.lines || [];
      const spanEnd = t.doneAt || t.reviewSince || t0;
      lines.forEach((ln, i) => {
        const frac = (i + 1) / (lines.length + 1);
        const tt = Math.round(t.startedAt + (spanEnd - t.startedAt) * frac * 0.94);
        t.logs.push({ t: tt, who: cfg.assignee, text: ln });
      });
      if (t.status === 'review') t.logs.push({ t: t.reviewSince - 2500, who: cfg.assignee, text: '100% 완료 — 보고·검수 요청' });
      if (t.status === 'done') {
        t.logs.push({ t: t.doneAt - 18000, who: cfg.assignee, text: '100% 완료 — 보고·검수 요청' });
        t.logs.push({ t: t.doneAt, who: 'pickle', text: '검수 승인 — 완료' });
      }
      t.logs.sort((a, b) => a.t - b.t);
    } else {
      t.logs.push({ t: t.createdAt, who: 'pickle', text: cfg.chainNote || '협업 후속 업무 예약' });
    }
    return t;
  }

  function seed() {
    const t0 = Date.now();
    flash = {};
    Object.keys(SEQS).forEach((k) => delete SEQS[k]);
    AGENTS.forEach((a) => { a.focusTaskId = null; });
    const mins = (m) => t0 - Math.round(m * 60e3);
    const tasks = [];
    const T = (cfg) => { const t = makeSeedTask(cfg, t0); tasks.push(t); return t; };

    T({
      id: 't-sec', assignee: 'pickle', status: 'working', progress: 52,
      title: '주간 마감 성과분석 요약',
      desc: '북서울지사 주간 마감 실적을 성과분석해 지사장님 보고용 3줄 요약과 결정 필요 사항으로 정리',
      lines: ['성과 지표 취합 시작', '주간 마감 수치 대조 중', '보고 요약 작성 중']
    });

    T({
      id: 't-doc', assignee: 'gemini', status: 'working', progress: 64,
      title: '노원구 입찰공고 문서 정리',
      desc: '노원구청·나라장터 입찰공고를 문서로 정리하고 만기 도래 단지 정보를 DB에 업데이트',
      lines: ['입찰공고 12건 수집', '공고문 핵심 항목 정리 중', '거래처 정보 DB 대조 중']
    });
    T({
      id: 't-alba', assignee: 'gpt', status: 'queued', parentId: 't-doc', createdAt: mins(9) + 1000,
      title: '현수막용 배경 그림 생성 · 알바',
      desc: '정리된 공고 요약을 바탕으로 현수막에 넣을 배경 그림을 ChatGPT 무료 한도 안에서 생성',
      chainNote: '협업 후속 업무 예약 — 재미나이 대리 문서 완료 후 착수'
    });
    T({
      id: 't-stat', assignee: 'muse', status: 'queued', parentId: 't-alba', createdAt: mins(9) + 2000,
      title: '일일 영업일보 통계 집계',
      desc: '일일 영업일보를 집계해 주간 통계표와 영업전략 메모로 정리',
      chainNote: '협업 후속 업무 예약 — GPT 사원 그림 완료 후 착수'
    });

    T({
      id: 't-game', assignee: 'claude', status: 'working', progress: 38,
      title: '야구게임 기능 버그 수정·빌드',
      desc: 'Korean Series 야구게임의 타자 스윙 버그를 수정하고 korean_series_2026.html 모바일 빌드까지 확인',
      lines: ['버그 재현 확인 중', '스윙 로직 수정 중', '빌드·배포 확인 중']
    });

    T({
      id: 't-call', assignee: 'all', status: 'working', progress: 46,
      title: '거래처 확인 전화 대신 걸기 · 통화 요약',
      desc: '지사장님 본인 번호로 거래처 담당자에게 전화를 대신 걸어 일정을 확인하고, 통화 녹음을 AI로 요약해 회의록으로 정리',
      lines: ['전화 대신 걸기 요청 정리', '거래처 담당자 통화 중', '통화 녹음 AI 요약 중']
    });

    T({
      id: 't-mail', assignee: 'bird', status: 'review',
      title: '미읽음 중요 메일 분류·요약',
      desc: '받은편지함의 미읽음 중요 메일을 분류하고 핵심 내용만 3줄로 요약',
      lines: ['미읽음 메일 목록 수집', '중요도 분류 중', '요약 초안 작성']
    });

    T({ id: 't-callprev', assignee: 'pickle', status: 'done', doneAt: mins(18), title: '업체 확인 전화 대행', desc: '경비용역 업체 담당자에게 확인 전화를 걸어 견적·일정을 정리', lines: ['업체 담당자 연결', '견적·일정 확인', '통화 기록 정리'], artifactIds: ['art-seed-call'] });
    T({ id: 't-alba0', assignee: 'gpt', status: 'done', doneAt: mins(24), title: '슬로건 일러스트 시안 1장 (무료 한도)', desc: '신년 슬로건용 일러스트 시안 1장 — ChatGPT 무료 한도 안에서 생성', lines: ['프롬프트 정리', '무료 한도로 그림 생성'], artifactIds: ['art-seed-alba'] });
    T({ id: 't-statprev', assignee: 'muse', status: 'done', doneAt: mins(33), title: '일일 영업일보 통계 집계', desc: '일일 영업일보 주차별 수주·해약·마감 추이를 통계표로 집계', lines: ['영업일보 데이터 수집', '주차별 통계표 작성'], artifactIds: ['art-seed-data'] });
    T({ id: 't-mail0', assignee: 'bird', status: 'done', doneAt: mins(47), title: '구독·보안 알림 메일 정리', desc: '구독·자동결제·보안 알림 메일을 분류해 정리 노트로 요약', lines: ['구독 메일 분류', '보안 알림 확인', '정리 노트 작성'], artifactIds: ['art-seed-mail'] });
    T({ id: 't-dprev', assignee: 'gemini', status: 'done', doneAt: mins(70), title: '노원구 입찰공고 문서 정리', desc: '노원구 입찰공고를 정리한 문서 초안과 거래처 DB 업데이트', lines: ['공고문 수집', '문서 초안 작성'], artifactIds: ['art-seed-doc'] });
    T({ id: 't-brief0', assignee: 'pickle', status: 'done', doneAt: mins(6), title: '모닝 브리핑 종합 보고', desc: '뮤즈(영업현황·당일 TA) + 재미나이(날씨·주요 키워드 뉴스) + 버드(중요 메일 요약)를 취합해 지사장님께 최종 종합 보고', lines: ['뮤즈 영업현황·TA 보고 접수', '재미나이 날씨·뉴스 보고 접수', '버드 중요 메일 요약 접수', '종합 보고 작성'], artifactIds: ['art-seed-brief'] });
    T({ id: 't-gprev', assignee: 'claude', status: 'done', doneAt: mins(120), title: '업무 자동화 웹툴 제작', desc: '반복 업무를 줄이는 자동화 웹툴 제작 및 GitHub Pages 배포', lines: ['화면 구성', '기능 구현·배포'], artifactIds: ['art-seed-game'] });
    T({ id: 't-recprev', assignee: 'all', status: 'done', doneAt: mins(12), title: '주간 통화 녹음 요약 회의록 정리', desc: '이번 주 통화 녹음을 AI로 요약해 회의록과 후속 일정으로 정리', lines: ['통화 녹음 수집', 'AI 요약', '회의록 정리'], artifactIds: ['art-seed-rec'] });

    S.tasks = tasks;
    S.artifacts = [
      { id: 'art-seed-brief', taskId: 't-brief0', agentId: 'pickle', type: 'doc', title: '모닝 브리핑 종합 보고.md', summary: '영업현황·당일 TA + 날씨·주요 키워드 뉴스 + 중요 메일 요약 3줄 종합', createdAt: mins(6) },
      { id: 'art-seed-call', taskId: 't-callprev', agentId: 'pickle', type: 'doc', title: '업체 확인 전화 대행 기록.md', summary: '업체 2곳 견적·일정 확인 · 후속 연락 필요', createdAt: mins(18) },
      { id: 'art-seed-alba', taskId: 't-alba0', agentId: 'gpt', type: 'image', title: '슬로건 일러스트 시안.png', summary: '1024×1024 · ChatGPT 무료 한도 사용', caption: '2027 모든 날을\n북서울의 날로', createdAt: mins(24) },
      { id: 'art-seed-data', taskId: 't-statprev', agentId: 'muse', type: 'data', title: '일일 영업일보 통계표.xlsx', summary: '주차별 수주·해약 추이 · 증감률 -8.4% → +12.1% 회복', createdAt: mins(33) },
      { id: 'art-seed-mail', taskId: 't-mail0', agentId: 'bird', type: 'doc', title: '구독·보안 알림 메일 정리.md', summary: '구독 6건 · 보안 경고 2건 · 조치 필요 1건', createdAt: mins(47) },
      { id: 'art-seed-doc', taskId: 't-dprev', agentId: 'gemini', type: 'doc', title: '노원구 입찰공고 정리.docx', summary: '공고 12건 · 만기 도래 단지 9곳 · 출처 링크 포함', createdAt: mins(70) },
      { id: 'art-seed-game', taskId: 't-gprev', agentId: 'claude', type: 'code', title: '업무 자동화 웹툴.html', summary: 'GitHub Pages 배포 · 모바일 동작 확인', createdAt: mins(120) },
      { id: 'art-seed-rec', taskId: 't-recprev', agentId: 'all', type: 'doc', title: '주간 통화 요약 회의록.md', summary: '통화 5건 AI 요약 · 결정 사항 3건 · 후속 전화 2건', createdAt: mins(12) }
    ];

    const ev = (kind, agentId, taskId, minAgo, text) => ({ id: uid('ev'), t: t0 - Math.round(minAgo * 60e3), kind, agentId, taskId, text });
    S.events = [
      ev('review', 'bird', 't-mail', 1, '“미읽음 중요 메일 분류·요약” 초안 완성 — 검수 요청 (검수 대기)'),
      ev('assign', 'all', 't-call', 8, '새 업무 배정 — “거래처 확인 전화 대신 걸기 · 통화 요약” → 에이닷올 주임 (SKT A.ll)'),
      ev('done', 'all', 't-recprev', 12, '“주간 통화 녹음 요약 회의록 정리” 완료 · 회의록 공유'),
      ev('done', 'pickle', 't-brief0', 6, '모닝 브리핑 종합 보고 완료 — 뮤즈(영업현황·TA) + 재미나이(날씨·뉴스) + 버드(메일) 취합'),
      ev('handoff', 'pickle', 't-alba', 9, '협업 체인 예약 — 재미나이 대리 → GPT 사원 → 뮤즈 과장 (3단계)'),
      ev('assign', 'pickle', 't-doc', 9.5, '새 업무 배정 — “노원구 입찰공고 문서 정리” → 재미나이 대리'),
      ev('done', 'pickle', 't-callprev', 18, '“업체 확인 전화 대행” 완료 · 통화 기록 공유'),
      ev('done', 'gpt', 't-alba0', 24, '“슬로건 일러스트 시안 1장 (무료 한도)” 완료 · 그림 시안 공유'),
      ev('done', 'muse', 't-statprev', 33, '“일일 영업일보 통계 집계” 완료 · 통계표 공유'),
      ev('done', 'bird', 't-mail0', 47, '“구독·보안 알림 메일 정리” 완료 · 정리 노트 공유'),
      ev('assign', 'pickle', 't-sec', 15, '주간 마감 성과분석 요약 지시 — 피클 실장이 직접 처리'),
      ev('assign', 'pickle', 't-mail', 20, '새 업무 배정 — “미읽음 중요 메일 분류·요약” → 버드 사원 (Mail)'),
      ev('assign', 'pickle', 't-game', 22, '새 업무 배정 — “야구게임 기능 버그 수정·빌드” → 클로드 대리 (코딩·툴 제작)'),
      ev('done', 'gemini', 't-dprev', 70, '“노원구 입찰공고 문서 정리” 완료 · 문서 초안 공유'),
      ev('done', 'claude', 't-gprev', 120, '“업무 자동화 웹툴 제작” 완료 · 웹툴 공유')
    ].sort((a, b) => b.t - a.t);

    S.selectedId = 'claude';
    S.tick = 0;
    S.meeting = { presenter: null, since: 0, topic: '' };
    S.assignMode = S.assignMode || 'auto';
    S.offDuty = {};
    S.auto = true; S.autoGptOff = false;
    S.chat = [];
    AGENTS.forEach((a) => { a.focusTaskId = null; });
    setFocus('pickle', 't-sec');
    setFocus('gemini', 't-doc');
    setFocus('claude', 't-game');
    setFocus('bird', 't-mail');
    setFocus('all', 't-call');
    seedRuntime(true);
  }

  function seedRuntime(initial) {
    const t0 = now();
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      const home = SPOTS[a.home];
      R.pos = { x: home.x, y: home.y };
      R.path = []; R.pathIdx = 0; R.moving = false; R.atDest = true; R.destKey = a.home; R.destPt = home;
      R.facing = 1; R.inside = a.id === 'pickle'; R.override = null; R.overrideUntil = 0;
      R.idleMode = null; R.restSpot = null; R.until = 0; R.handoffTo = null; R.carry = null;
      R.reporting = null; R.doneUntil = 0; R.boostUntil = 0; R.fadeUntil = 0; R.pendingTeleport = null;
      R.portalEnd = false; R.seat = null; R.seqId = null;
      R.nextRoamAt = 0; R.visitTo = null; R.visitLine = ''; R.afterVisit = false; R.errand = null;
      R.fidgetUntil = 0; R.nextFidgetAt = t0 + 3000 + a.idx * 900; R.nextBubbleAt = t0 + 5000 + a.idx * 700;
      R.nextErrandAt = t0 + 20000 + a.idx * 4200; R.autoAssignAt = 0;
      if (els.agentEls && els.agentEls[a.id]) els.agentEls[a.id].root.classList.remove('is-fading');
    });
    if (initial) {
      // 첫 화면(v3): 졸고 있음 1명(GPT 사원 — 책상) + 휴식 중 1명(뮤즈 과장 — 소파 + 커피) → 잠시 뒤 자율 산책 시작
      const g = RT.gpt; g.idleMode = 'sleep'; g.until = t0 + 4200; g.nextRoamAt = g.until;
      const m = RT.muse; m.idleMode = 'rest'; m.restSpot = 'sofaA'; m.until = t0 + 5000; m.nextRoamAt = m.until;
      m.pos = { x: SPOTS.sofaA.x, y: SPOTS.sofaA.y }; m.destKey = 'sofaA'; m.destPt = SPOTS.sofaA; m.carry = 'coffee'; m.atDest = true;
    } else {
      let i = 0;
      AGENTS.forEach((a) => {
        const bs = baseStatus(a);
        if (bs !== 'working' && bs !== 'review') {
          const R = RT[a.id];
          R.idleMode = 'sleep'; R.until = t0 + 2500 + 800 + (i++) * 900; R.nextRoamAt = R.until;
        }
      });
    }
  }

  function setFocus(agentId, taskId) {
    const a = getAgent(agentId);
    if (a) a.focusTaskId = taskId;
  }

  /* ============ 6. 저장 / 불러오기 / 실시간 동기화 ============ */
  function serializeState() {
    return {
      v: 2,
      agents: AGENTS.map((a) => ({ id: a.id, focusTaskId: a.focusTaskId || null })),
      tasks: S.tasks, artifacts: S.artifacts, events: S.events,
      selectedId: S.selectedId, tab: S.tab, tick: S.tick,
      assignMode: S.assignMode, webhooks: S.webhooks || {}, offDuty: S.offDuty || {},
      auto: S.auto !== false, autoGptOff: !!S.autoGptOff,
      chat: Array.isArray(S.chat) ? S.chat.slice(-80) : [],
      savedAt: now()
    };
  }
  let syncCh = null;
  try { if (typeof BroadcastChannel !== 'undefined') syncCh = new BroadcastChannel(SYNC_CHANNEL); } catch (e) { syncCh = null; }

  function save() {
    const data = serializeState();
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(data)); } catch (e) { /* ignore */ }
    if (syncCh && !remoteApplying) {
      try { syncCh.postMessage({ type: 'state', from: 'office', at: now(), state: data }); } catch (e) { /* ignore */ }
    }
  }
  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const d = JSON.parse(raw);
      if (!d || d.v !== 2 || !Array.isArray(d.tasks) || !Array.isArray(d.artifacts) || !d.tasks.length) return null;
      if (Array.isArray(d.agents)) d.agents.forEach((x) => { const a = getAgent(x.id); if (a) a.focusTaskId = x.focusTaskId || null; });
      return d;
    } catch (e) { return null; }
  }

  // 워크보드(workboard.html)나 다른 탭에서 온 상태를 적용
  function applyRemoteState(d) {
    if (!d || d.v !== 2 || !Array.isArray(d.tasks)) return;
    if (remoteApplying) return;
    remoteApplying = true;
    try {
      const prevFocus = {};
      AGENTS.forEach((a) => { prevFocus[a.id] = a.focusTaskId; });
      const prevActive = {};
      AGENTS.forEach((a) => { prevActive[a.id] = baseStatus(a); });
      S.tasks = d.tasks;
      S.artifacts = d.artifacts || [];
      S.events = d.events || [];
      if (d.webhooks) S.webhooks = d.webhooks;
      if (d.offDuty) S.offDuty = d.offDuty;
      if (d.assignMode) S.assignMode = d.assignMode;
      if (typeof d.auto === 'boolean') S.auto = d.auto;
      if (typeof d.autoGptOff === 'boolean') S.autoGptOff = d.autoGptOff;
      if (Array.isArray(d.chat)) S.chat = d.chat;
      S.tick = Math.max(S.tick, d.tick || 0);
      if (Array.isArray(d.agents)) d.agents.forEach((x) => { const a = getAgent(x.id); if (a) a.focusTaskId = x.focusTaskId || null; });
      // 새로 생긴 working/review 업무를 받은 직원은 잠/휴식에서 깨워 자리로
      AGENTS.forEach((a) => {
        const R = RT[a.id];
        const bs = baseStatus(a);
        const busyNow = bs === 'working' || bs === 'review';
        const busyBefore = prevActive[a.id] === 'working' || prevActive[a.id] === 'review';
        if (busyNow && !busyBefore && !R.handoffTo && !R.seqId) {
          R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0;
          R.boostUntil = now() + 2500;
          flashBubble(a.id, bs === 'working' ? '앗! 새 업무 들어왔어요!' : '검수 요청 확인!', 3600);
          wakeFx(a.id);
        }
        if (!busyNow && busyBefore && R.reporting && !getTask(R.reporting)) R.reporting = null;
      });
      // 보고 중이던 업무가 이미 완료됐으면 보고 취소
      AGENTS.forEach((a) => {
        const R = RT[a.id];
        if (R.reporting) { const t = getTask(R.reporting); if (!t || t.status !== 'review') R.reporting = null; }
      });
      syncAll();
      render(true);
    } finally {
      remoteApplying = false;
    }
  }

  if (syncCh) {
    syncCh.onmessage = (ev) => {
      const m = ev.data;
      if (m && m.type === 'state' && m.from !== 'office') applyRemoteState(m.state);
    };
  }
  window.addEventListener('storage', (e) => {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try { const d = JSON.parse(e.newValue); if (d && d.v === 2) applyRemoteState(d); } catch (err) { /* ignore */ }
  });

  /* ============ 7. 업무 상태 로직 ============ */
  function activeTask(a) {
    const mine = S.tasks.filter((t) => t.assignee === a.id);
    let f = mine.find((t) => t.id === a.focusTaskId && (t.status === 'working' || t.status === 'review'));
    if (!f) f = mine.filter((t) => t.status === 'working' || t.status === 'review').sort((x, y) => (y.startedAt || 0) - (x.startedAt || 0))[0];
    if (!f) f = mine.filter((t) => t.status === 'queued').sort((x, y) => x.createdAt - y.createdAt)[0];
    return f || null;
  }
  function baseStatus(a) {
    const t = activeTask(a);
    if (!t) return 'none';
    return t.status === 'review' ? 'review' : t.status === 'working' ? 'working' : 'queued';
  }
  // 대체 배정(Fallback) — 퇴근(한도 소진)·과부하 시 backup_agents로 대체
  function isOffDuty(id) { return !!(S.offDuty && S.offDuty[id]); }
  function activeCount(id, exceptTaskId) {
    return S.tasks.filter((t) => t.assignee === id && (t.status === 'working' || t.status === 'review') && t.id !== exceptTaskId).length;
  }
  function isBusy(id, exceptTaskId) { return activeCount(id, exceptTaskId) >= 1; }
  function pickBackup(id, exceptTaskId, excludeIds) {
    const a = getAgent(id);
    const ex = excludeIds || [];
    const ok = (b) => b && b !== id && getAgent(b) && !isOffDuty(b) && !ex.includes(b);
    const cands = ((a && a.backup) || []).filter(ok);
    const free = cands.find((b) => !isBusy(b, exceptTaskId));
    if (free) return free;
    if (cands.length) return cands[0];
    const fb = AGENTS.find((x) => ok(x.id) && !isBusy(x.id, exceptTaskId)) || AGENTS.find((x) => ok(x.id));
    return fb ? fb.id : null;
  }
  function agentStatus(a) {
    const R = RT[a.id];
    if (R.override === 'meeting') return 'meeting';
    if (R.seqId && SEQS[R.seqId] && SEQS[R.seqId].kind === 'kickoff') return 'meeting';
    if (isOffDuty(a.id)) return 'offduty';
    if (R.handoffTo) return 'handoff';
    if (R.reporting) return 'reporting';
    if (R.override === 'rest') return 'resting';
    if (R.override === 'sleep') return 'sleeping';
    if (R.seqId && SEQS[R.seqId]) return 'assign';
    const bs = baseStatus(a);
    if (bs === 'working' || bs === 'review') return bs;
    if (R.doneUntil > now()) return 'done';
    if (R.idleMode === 'rest' || R.idleMode === 'visit') return 'resting';
    if (R.idleMode === 'sleep') return 'sleeping';
    return 'idle';
  }

  function addLog(task, who, text) {
    if (!task.logs) task.logs = [];
    task.logs.push({ t: now(), who, text });
  }
  function pushEvent(kind, agentId, taskId, text) {
    S.events.unshift({ id: uid('ev'), t: now(), kind, agentId, taskId: taskId || null, text });
    if (S.events.length > MAX_EVENTS) S.events.length = MAX_EVENTS;
  }
  function flashBubble(agentId, text, ms) {
    flash[agentId] = { text, until: now() + (ms || 4000) };
    const el = els.agentEls && els.agentEls[agentId];
    if (el) { el.bubble.textContent = text; el._txt = text; }
  }
  function wakeFx(agentId) {
    const el = els.agentEls && els.agentEls[agentId];
    if (!el) return;
    el.root.classList.remove('is-waking');
    void el.root.offsetWidth;
    el.root.classList.add('is-waking');
    setTimeout(() => el.root.classList.remove('is-waking'), 640);
  }
  function elapsedText(t) {
    if (!t.startedAt) return '대기 중';
    const end = t.doneAt || now();
    const s = Math.max(0, Math.floor((end - t.startedAt) / 1000));
    const m = Math.floor(s / 60);
    if (m >= 60) return Math.floor(m / 60) + '시간 ' + pad2(m % 60) + '분';
    return pad2(m) + ':' + pad2(s % 60);
  }

  /* ============ 8. 길찾기 + 이동 엔진 ============ */
  function pxDist(x1, y1, x2, y2) { return Math.hypot((x2 - x1) * PXW, (y2 - y1) * PXH); }
  function nearestNode(pos) {
    let best = null, bd = Infinity;
    Object.keys(NODES).forEach((k) => {
      const n = NODES[k];
      const d = pxDist(pos.x, pos.y, n[0], n[1]);
      if (d < bd) { bd = d; best = k; }
    });
    return best;
  }
  function bfsPath(a, b) {
    if (a === b) return [a];
    const prev = {}; const q = [a]; prev[a] = null;
    while (q.length) {
      const cur = q.shift();
      const nbrs = ADJ[cur] || [];
      for (const n of nbrs) {
        if (n in prev) continue;
        prev[n] = cur;
        if (n === b) { const out = []; let x = b; while (x) { out.unshift(x); x = prev[x]; } return out; }
        q.push(n);
      }
    }
    return null;
  }
  function graphRoute(fromPos, viaNode, toPt) {
    const pts = [];
    const start = nearestNode(fromPos);
    const seq = bfsPath(start, viaNode) || [viaNode];
    seq.forEach((n) => { const p = NODES[n]; pts.push({ x: p[0], y: p[1] }); });
    const v = NODES[viaNode];
    if (pxDist(v[0], v[1], toPt.x, toPt.y) > 4) pts.push({ x: toPt.x, y: toPt.y });
    else if (seq.length && seq[seq.length - 1] === viaNode) pts[pts.length - 1] = { x: toPt.x, y: toPt.y };
    return pts.filter((p, i) => i > 0 ? pxDist(p.x, p.y, pts[i - 1].x, pts[i - 1].y) > 3 : pxDist(p.x, p.y, fromPos.x, fromPos.y) > 5);
  }
  function goTo(id, keyOrPt) {
    const R = RT[id];
    const pt = typeof keyOrPt === 'string' ? SPOTS[keyOrPt] : keyOrPt;
    const key = typeof keyOrPt === 'string' ? keyOrPt : ('@' + pt.x.toFixed(1) + ',' + pt.y.toFixed(1));
    if (R.destKey === key && (R.moving || R.atDest || R.pendingTeleport)) return;
    R.destKey = key; R.destPt = pt; R.atDest = false; R.portalEnd = false;
    if (R.carry && key !== R.restSpot) R.carry = null;
    if (id === 'pickle') {
      if (key === 'home_pickle') {
        if (R.inside) { R.moving = false; R.path = []; R.atDest = true; return; }
        R.path = graphRoute(R.pos, 'P0', SPOTS.portal);
        R.pathIdx = 0; R.moving = R.path.length > 0; R.portalEnd = true;
        if (!R.moving) { R.fadeUntil = performance.now() + 240; R.pendingTeleport = 'home_pickle'; els.agentEls.pickle.root.classList.add('is-fading'); }
        return;
      }
      if (R.inside) {
        R.path = graphRoute({ x: SPOTS.portal.x, y: SPOTS.portal.y }, pt.via, pt);
        R.pathIdx = 0; R.moving = true;
        R.fadeUntil = performance.now() + 240; R.pendingTeleport = 'P0';
        els.agentEls.pickle.root.classList.add('is-fading');
        return;
      }
      R.path = graphRoute(R.pos, pt.via, pt);
      R.pathIdx = 0; R.moving = R.path.length > 0;
      if (!R.moving) { R.atDest = true; onArrive(id); }
      return;
    }
    R.path = graphRoute(R.pos, pt.via, pt);
    R.pathIdx = 0; R.moving = R.path.length > 0;
    if (!R.moving) { R.atDest = true; onArrive(id); }
  }

  function onArrive(id) {
    const R = RT[id], a = getAgent(id);
    const st = agentStatus(a);
    // 1) 완료 보고 도착
    if (R.reporting) {
      const t = getTask(R.reporting);
      flashBubble(id, '보고드립니다! ' + (t ? truncate(t.title, 12) : ''), 3200);
      flashBubble('pickle', '수고했어요! 승인!', 3200);
      const tid = R.reporting;
      setTimeout(() => {
        const tt = getTask(tid);
        if (tt && tt.status === 'review' && tt.autoReview !== false) {
          approveTask(tt, true); syncAll(); save(); render(true);
        }
      }, REPORT_MS);
      return;
    }
    // 2) 연출 시퀀스
    const sx = R.seqId ? SEQS[R.seqId] : null;
    if (sx) {
      if (sx.kind === 'kickoff') {
        if (id === 'pickle') flashBubble(id, '역할 나눌게요!', 4600);
        else flashBubble(id, sx.lines[id] || (a.name + ' 맡을게요!'), 4600);
        return;
      }
      if (sx.kind === 'visit_assign') {
        if (id === 'pickle' && sx.step === 'go') {
          sx.step = 'talk';
          flashBubble('pickle', '이 업무 부탁해요!', 2800);
          flashBubble(sx.worker, '네! 바로 할게요!', 3000);
          wakeFx(sx.worker);
          setTimeout(() => finishVisit(sx.id), 1700);
        }
        return;
      }
      if (sx.kind === 'summon_assign') {
        if (id === sx.worker && sx.step === 'go') {
          sx.step = 'talk';
          flashBubble('pickle', '이 건 맡아 주세요', 2800);
          flashBubble(sx.worker, '부르셨어요? 네!', 2400);
          setTimeout(() => {
            if (!SEQS[sx.id]) return;
            sx.step = 'back';
            RT[sx.worker].carry = 'doc';
            flashBubble(sx.worker, '받았습니다! 바로 시작할게요!', 3000);
            syncAgent(getAgent(sx.worker));
          }, 1700);
        } else if (id === sx.worker && sx.step === 'back') {
          finishSummon(sx.id);
        }
        return;
      }
      if (sx.kind === 'huddle') {
        if (id === 'pickle') flashBubble(id, '동석 브리핑부터 짧게 할게요!', 3200);
        else if (id === sx.worker) {
          flashBubble(id, '부르셨어요? 실장님 동석 확인!', 3000);
          if (!sx.timer) sx.timer = setTimeout(() => finishHuddle(sx.id), 2800);
        }
        return;
      }
    }
    // 3) 일반 상태
    if (R.handoffTo) {
      const to = getAgent(R.handoffTo);
      if (to) {
        flashBubble(id, '결과물 전달! 📄', 2800);
        flashBubble(to.id, '선행 결과 받았어요! 바로 착수!', 3400);
        wakeFx(to.id);
      }
      const target = R.handoffTo;
      setTimeout(() => {
        if (RT[id].handoffTo === target) { RT[id].handoffTo = null; syncAgent(getAgent(id)); }
      }, 1700);
      return;
    }
    // v3) 자율 심부름 도착 연출
    if (R.errand && R.errand.phase === 'go') {
      const E = R.errand;
      E.phase = 'stay'; E.until = now() + 2600;
      if (E.kind === 'copier') {
        R.carry = 'doc';
        flashBubble(id, '복사기 출력물 확인 중… 📄', 3000);
      } else if (E.kind === 'drive') {
        R.carry = null;
        flashBubble(id, '드라이브에서 자료 참고 중 📁', 3400);
      } else if (E.kind === 'archive') {
        R.carry = 'doc';
        flashBubble(id, '결과물 Drive에 정리 완료! 📁', 3400);
        pushEvent('system', id, (R.errand && R.errand.task) || null, '자율 연출(시뮬레이션) — ' + a.name + ' 결과물을 Google Drive 자료실에 정리 완료');
      } else if (E.kind === 'check') {
        const to = getAgent(E.to);
        flashBubble(id, (to ? to.name + '님, ' : '') + '이 자료 좀 확인해 주세요!', 3200);
        if (to) flashBubble(to.id, '네, 여기 있어요!', 2600);
      } else if (E.kind === 'rounds') {
        const to = getAgent(E.to);
        const tt = to ? activeTask(to) : null;
        flashBubble(id, '진도 체크! ' + (to ? to.name : '') + (tt && tt.status === 'working' ? ' ' + Math.round(tt.progress) + '%' : ''), 3400);
        if (to) flashBubble(to.id, '네! 순조롭습니다!', 2400);
      }
      return;
    }
    if (R.errand && R.errand.phase === 'back') {
      const kind = R.errand.kind;
      R.errand = null; R.carry = null;
      flashBubble(id, kind === 'copier' ? '출력물 챙겨왔어요! 바로 이어서 작업!' : kind === 'drive' ? '참고 자료 찾았어요! 복귀!' : kind === 'archive' ? 'Drive 정리 완료 — 복귀!' : '다시 작업할게요!', 2400);
      return;
    }
    if (st === 'resting') {
      if (R.override !== 'rest' && R.idleMode === 'visit' && R.visitTo) {
        // 동료 책상 옆에 들러 짧은 대화
        R.carry = null;
        flashBubble(id, R.visitLine || VISIT_LINES[0], 3200);
        const col = getAgent(R.visitTo);
        const cst = col ? agentStatus(col) : null;
        if (col && (cst === 'working' || cst === 'review' || cst === 'idle' || cst === 'sleeping' || cst === 'resting')) {
          const pool = VISIT_REPLY[cst === 'idle' && RT[col.id].idleMode === 'sleep' ? 'sleeping' : cst] || VISIT_REPLY.idle;
          flashBubble(col.id, pool[Math.floor(Math.random() * pool.length)], 2600);
        }
        R.afterVisit = true;
        R.until = now() + autoDwell();
      } else {
        R.carry = REST_COFFEE_SPOTS[R.restSpot] ? 'coffee' : null;
        flashBubble(id, REST_LINE[R.restSpot] || '잠깐 휴식 중', 3200);
        R.until = now() + autoDwell();
      }
    } else if (st === 'meeting') {
      if (S.meeting.presenter === id) flashBubble(id, '회의 시작합니다! 📢', 4000);
    } else if (st === 'working') {
      if (!flash[id] || flash[id].until < now()) flashBubble(id, '바로 작업 시작!', 2000);
    } else if (st === 'sleeping') {
      if (S.auto) { R.until = now() + autoDwell(); R.nextRoamAt = R.until; }
    }
    renderAgents();
  }

  function stepMovement(dt) {
    const nowMs = performance.now();
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      if (R.fadeUntil) {
        if (nowMs < R.fadeUntil) return;
        R.fadeUntil = 0;
        if (R.pendingTeleport) {
          const tp = R.pendingTeleport; R.pendingTeleport = null;
          if (tp === 'home_pickle') {
            R.pos = { x: SPOTS.home_pickle.x, y: SPOTS.home_pickle.y };
            R.inside = true; R.moving = false; R.path = []; R.pathIdx = 0; R.atDest = true;
          } else if (tp === 'P0') {
            R.pos = { x: NODES.P0[0], y: NODES.P0[1] };
            R.inside = false; R.atDest = false;
            if (R.path.length && pxDist(R.path[0].x, R.path[0].y, R.pos.x, R.pos.y) < 4) R.pathIdx = 1;
          }
          els.agentEls[a.id].root.classList.remove('is-fading');
        }
        return;
      }
      if (!R.moving) return;
      let remain = SPEED * (R.boostUntil > now() ? 1.6 : 1) * dt;
      while (remain > 0 && R.pathIdx < R.path.length) {
        const t = R.path[R.pathIdx];
        const dx = (t.x - R.pos.x) * PXW, dy = (t.y - R.pos.y) * PXH;
        const d = Math.hypot(dx, dy);
        if (d < 0.01) { R.pathIdx++; continue; }
        if (Math.abs(dx) > 0.6) R.facing = dx >= 0 ? 1 : -1;
        const step = Math.min(d, remain);
        R.pos.x += (dx / d) * step / PXW;
        R.pos.y += (dy / d) * step / PXH;
        remain -= step;
        if (step >= d - 0.01) R.pathIdx++;
      }
      if (R.pathIdx >= R.path.length) {
        R.moving = false; R.path = [];
        if (R.portalEnd) {
          R.portalEnd = false;
          R.fadeUntil = performance.now() + 240; R.pendingTeleport = 'home_pickle';
          els.agentEls[a.id].root.classList.add('is-fading');
        } else {
          R.atDest = true;
          onArrive(a.id);
        }
      }
    });
  }

  function frame() {
    const nowMs = performance.now();
    const dt = clamp((nowMs - frame.last) / 1000, 0, 0.08);
    frame.last = nowMs;
    stepMovement(dt);
    applyPositions();
    updateLive();
    requestAnimationFrame(frame);
  }
  frame.last = performance.now();

  /* ============ 9. 목적지 동기화 · 유휴 순환 ============ */
  function meetingSpotKey(id) {
    const R = RT[id];
    if (S.meeting.presenter === id) return 'presenter';
    const idx = R.seat == null ? 0 : clamp(R.seat, 0, 5);
    return 'seat' + idx;
  }
  function assignSeats() {
    let i = 0;
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      if (R.override === 'meeting') R.seat = (S.meeting.presenter === a.id) ? -1 : i++;
      else R.seat = null;
    });
  }
  function handoffSpot(toId) { return HOME_SIDE[toId] || SPOTS.portal; }

  function destFor(a) {
    const R = RT[a.id];
    if (R.override === 'meeting') return meetingSpotKey(a.id);
    const sx = R.seqId ? SEQS[R.seqId] : null;
    if (sx) {
      if (sx.kind === 'kickoff') {
        if (a.id === 'pickle') return 'presenter';
        return sx.seats[a.id] || 'seat0';
      }
      if (sx.kind === 'visit_assign') {
        if (a.id === 'pickle') return HOME_SIDE[sx.worker] || SPOTS.portal;
        if (a.id === sx.worker) return a.home;
      }
      if (sx.kind === 'summon_assign') {
        if (a.id === sx.worker) return sx.step === 'back' ? a.home : SPOTS.bossDoor;
      }
      if (sx.kind === 'huddle') {
        if (a.id === 'pickle') return 'bossDoor';
        if (a.id === sx.worker) return 'reportSpot';
      }
    }
    if (isOffDuty(a.id)) return a.home;
    if (R.handoffTo) return handoffSpot(R.handoffTo);
    if (R.reporting) return SPOTS.reportSpot;
    if (R.override === 'rest') return R.restSpot || a.home;
    if (R.override === 'sleep') return a.home;
    // v3 자율 심부름(복사기·자료 확인·실장 순회) — go/stay 동안 목적지, back이면 기본(책상)으로
    if (R.errand && (R.errand.phase === 'go' || R.errand.phase === 'stay')) {
      if (R.errand.kind === 'copier') return 'copier';
      if (R.errand.kind === 'drive' || R.errand.kind === 'archive') return 'drive';
      if (R.errand.kind === 'check' || R.errand.kind === 'rounds') return HOME_SIDE[R.errand.to] || a.home;
    }
    const bs = baseStatus(a);
    if (bs === 'working' || bs === 'review') return a.home;
    if (R.doneUntil > now()) return a.home;
    if (R.idleMode === 'rest' && R.restSpot) return R.restSpot;
    if (R.idleMode === 'visit' && R.visitTo) return HOME_SIDE[R.visitTo] || a.home;
    return a.home;
  }
  function syncAgent(a) { goTo(a.id, destFor(a)); }
  function syncAll() { AGENTS.forEach(syncAgent); }

  function spotGroupOf(key) { return SPOT_GROUP[key] || key; }
  function restSpotWeight(s) {
    if (s === 'coffee' || s === 'coffeeB' || s === 'sofaA' || s === 'sofaB') return 1.1;
    return 1.3;
  }
  function weightedPick(opts) {
    let total = 0; opts.forEach((o) => { total += o.w; });
    let r = Math.random() * total;
    for (const o of opts) { r -= o.w; if (r <= 0) return o; }
    return opts[opts.length - 1] || null;
  }
  // 이 직원이 지금 머무는(또는 향하는) 자율 스팟 키 — 휴식·심부름만
  function spotKeyOfAgent(Rx) {
    if (Rx.restSpot) return Rx.restSpot;
    const E = Rx.errand;
    if (E && (E.phase === 'go' || E.phase === 'stay')) {
      if (E.kind === 'copier') return 'copier';
      if (E.kind === 'drive' || E.kind === 'archive') return 'drive';
    }
    if (Rx.destKey && SPOT_GROUP[Rx.destKey] && !Rx.moving) return Rx.destKey;
    return null;
  }
  // 이미 같은 구역에 다른 직원이 있거나 그 자리로 가고 있으면 true (selfId 본인은 제외)
  function spotOccupied(spotKey, selfId) {
    const grp = spotGroupOf(spotKey);
    const pt = SPOTS[spotKey];
    for (const x of AGENTS) {
      if (x.id === selfId) continue;
      const Rx = RT[x.id];
      const k = spotKeyOfAgent(Rx);
      if (k && spotGroupOf(k) === grp) return true;
      if (pt && Rx.atDest && !Rx.moving && pxDist(Rx.pos.x, Rx.pos.y, pt.x, pt.y) < 95) return true;
    }
    return false;
  }
  function pickRestSpot(id) {
    const cur = RT[id].restSpot;
    const opts = REST_POOL.filter((s) => s !== cur && !spotOccupied(s, id)).map((s) => ({ s, w: restSpotWeight(s) }));
    if (!opts.length) return null;
    return weightedPick(opts).s;
  }

  function clearOverride(id, silent) {
    const R = RT[id];
    if (!R.override) return;
    const was = R.override;
    R.override = null; R.overrideUntil = 0;
    if (was === 'meeting') {
      if (S.meeting.presenter === id) {
        const rest = AGENTS.filter((x) => x.id !== id && RT[x.id].override === 'meeting');
        if (rest.length) { S.meeting.presenter = rest[0].id; S.meeting.since = now(); S.meeting.topic = ((activeTask(rest[0]) || {}).title || '긴급 협의'); }
        else { S.meeting.presenter = null; S.meeting.topic = ''; }
      }
      assignSeats();
      if (!S.meeting.presenter) pushEvent('comment', 'pickle', null, '회의 종료');
    }
    if (was === 'rest') R.restSpot = null;
    renderSlide();
  }

  function detachSeq(aid) {
    const R = RT[aid]; const sid = R.seqId;
    if (!sid) return;
    R.seqId = null;
    const sx = SEQS[sid];
    if (!sx) return;
    if (sx.kind === 'kickoff') {
      if (aid === 'pickle') { finishKickoff(sid, true); return; }
      sx.workers = sx.workers.filter((x) => x !== aid);
      delete sx.lines[aid]; delete sx.seats[aid];
      if (!sx.workers.length) delete SEQS[sid];
    } else if (sx.worker === aid) {
      delete SEQS[sid];
    }
  }
  function prepForSeq(aid, seqId) {
    detachSeq(aid);
    const R = RT[aid];
    R.seqId = seqId; R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null;
    R.until = 0; R.handoffTo = null; R.reporting = null; R.doneUntil = 0; R.carry = null;
    R.errand = null; R.visitTo = null; R.afterVisit = false; R.autoAssignAt = 0;
  }

  /* ============ 9b. v3 자율 Living Office 엔진 ============ */
  const autoDwell = () => AUTO_DWELL_MIN_MS + Math.floor(Math.random() * (AUTO_DWELL_MAX_MS - AUTO_DWELL_MIN_MS));
  const randPick = (arr) => arr[Math.floor(Math.random() * arr.length)];
  function markUserAction() { lastUserActionAt = now(); }

  // 유휴 자율 산책 — 한 자리에 머물지 않고 3~7초 간격으로 다음 행동 선택
  function idleRoamTick(a, R, tnow) {
    if (R.moving) return false;
    if (!R.idleMode) { applyIdleChoice(a, R, { kind: 'sleep' }, tnow); return true; }
    if (tnow < (R.until || 0)) return false;
    applyIdleChoice(a, R, chooseIdleRoam(a, R), tnow);
    return true;
  }
  function chooseIdleRoam(a, R) {
    if (R.afterVisit) return { kind: 'sleep' };   // 동료와 대화 후 자기 자리 복귀
    const visited = {}; AGENTS.forEach((x) => { if (x.id !== a.id && RT[x.id].idleMode === 'visit' && RT[x.id].visitTo) visited[RT[x.id].visitTo] = true; });
    const opts = [];
    if (R.idleMode !== 'sleep' || R.restSpot) opts.push({ w: 2.2, kind: 'sleep' });
    REST_POOL.forEach((s) => {
      if (spotOccupied(s, a.id)) return;   // 같은 구역에 이미 다른 직원이 있으면 옆 슬롯도 거르고 다른 스팟 선택
      if (R.idleMode === 'rest' && R.restSpot === s) return;
      opts.push({ w: restSpotWeight(s), kind: 'rest', spot: s });
    });
    AGENTS.forEach((x) => {
      if (x.id === a.id || x.id === 'pickle' || isOffDuty(x.id)) return;
      if (RT[x.id].override === 'meeting') return;
      if (visited[x.id] || R.visitTo === x.id) return;
      opts.push({ w: 1.5, kind: 'visit', to: x.id });
    });
    if (!opts.length) return { kind: 'sleep' };
    return weightedPick(opts);
  }
  function applyIdleChoice(a, R, ch, tnow) {
    R.afterVisit = false;
    R.until = tnow + autoDwell();
    if (ch.kind === 'rest') { R.idleMode = 'rest'; R.restSpot = ch.spot; R.visitTo = null; R.visitLine = ''; }
    else if (ch.kind === 'visit') { R.idleMode = 'visit'; R.restSpot = null; R.visitTo = ch.to; R.visitLine = randPick(VISIT_LINES); }
    else { R.idleMode = 'sleep'; R.restSpot = null; R.visitTo = null; R.visitLine = ''; }
    R.nextRoamAt = R.until;
  }

  // 작업 중 미세 타이핑 흔들림 + 짧은 상태 말풍선 로테이션
  function activeMicroTick(a, R, tnow) {
    if (R.fidgetUntil && tnow > R.fidgetUntil) R.fidgetUntil = 0;
    if (!R.fidgetUntil && tnow >= (R.nextFidgetAt || 0)) {
      R.fidgetUntil = tnow + 1100;
      R.nextFidgetAt = tnow + 5000 + Math.floor(Math.random() * 4500);
    }
    if (tnow >= (R.nextBubbleAt || 0)) {
      R.nextBubbleAt = tnow + 7000 + Math.floor(Math.random() * 6000);
      if (!flash[a.id] || flash[a.id].until < tnow) {
        const pool = AUTO_WORK_LINES[a.id];
        if (pool && pool.length) flashBubble(a.id, randPick(pool), 3400);
      }
    }
  }

  // 작업 중 직원의 잠깐 외출(복사기 출력 확인 · Google Drive 자료실 자료 참고) — 30~60초에 한 번, 45% 확률
  function maybeStartErrand(a, R, tnow) {
    if (R.errand || R.override || R.seqId || R.handoffTo || R.reporting) return false;
    if (baseStatus(a) !== 'working') return false;
    if (R.moving || !R.atDest || R.destKey !== a.home) return false;
    if (tnow < (R.nextErrandAt || 0)) return false;
    R.nextErrandAt = tnow + 30000 + Math.floor(Math.random() * 28000);
    if (Math.random() > 0.45) return false;
    // 자료실·복사기 코너는 한 번에 1명 — 이미 다른 직원이 있으면 이번 심부름은 거른다
    const free = ['drive', 'copier'].filter((k) => !spotOccupied(k, a.id));
    if (!free.length) return false;
    const drive = free.length === 1 ? free[0] === 'drive' : Math.random() < 0.5;
    R.errand = { kind: drive ? 'drive' : 'copier', phase: 'go', until: 0 };
    flashBubble(a.id, drive ? '드라이브 자료실에서 자료 좀 찾아볼게요! 📁' : '출력물 가지러 잠깐! 📄', 2800);
    return true;
  }
  function errandTick(a, R, tnow) {
    const E = R.errand;
    if (!E) return false;
    if (E.phase === 'stay' && tnow >= E.until) { E.phase = 'back'; return true; }
    if (E.phase === 'back' && a.id === 'pickle' && R.inside) {
      R.errand = null; R.carry = null;
      flashBubble('pickle', '순회 점검 완료!', 2200);
      return true;
    }
    return false;
  }

  // 방해 금지 — 사용자가 명령창에 입력 중이거나 방금 수동 조작했으면 자율 이벤트는 양보
  function autoBlocked() {
    if (!S.auto) return true;
    const tnow = now();
    if (tnow - lastUserActionAt < 6500) return true;
    const ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT')) {
      if ((els.cmdForm && els.cmdForm.contains(ae)) || (els.panel && els.panel.contains(ae))) return true;
    }
    if (els.cmdInput && els.cmdInput.value && els.cmdInput.value.trim()) return true;
    if (els.chatInput && els.chatInput.value && els.chatInput.value.trim()) return true;
    if (els.chatPanel && document.body.classList.contains('chat-open')) {
      const ae2 = document.activeElement;
      if (ae2 && els.chatPanel.contains(ae2) && (ae2.tagName === 'INPUT' || ae2.tagName === 'TEXTAREA')) return true;
    }
    if (Object.keys(SEQS).length) return true;
    if (S.meeting.presenter) return true;
    for (const a of AGENTS) {
      const R = RT[a.id];
      if (R.reporting || R.handoffTo) return true;
    }
    return false;
  }

  // 자율 이벤트 (25~40초 간격) — GPT 무료 한도 연출 · 자료 확인 · 복사기 · 실장 순회 · 스탠드업
  function runAutoEvent(force) {
    if (!S.auto) return 'auto-off';
    if (!force && autoBlocked()) return 'blocked';
    const atDesk = (a) => {
      const R = RT[a.id];
      return baseStatus(a) === 'working' && !R.errand && !R.override && !R.seqId && !R.handoffTo && !R.reporting && R.atDest && R.destKey === a.home && !isOffDuty(a.id);
    };
    const workers = AGENTS.filter((a) => a.id !== 'pickle' && atDesk(a));
    const anyAtDesk = AGENTS.filter(atDesk);
    const idleAgs = AGENTS.filter((a) => {
      const R = RT[a.id]; const bs = baseStatus(a);
      return a.id !== 'pickle' && (bs === 'none' || bs === 'queued') && !R.override && !R.seqId && !R.handoffTo && !R.reporting && !isOffDuty(a.id);
    });
    const cands = [];
    if (isOffDuty('gpt') && S.autoGptOff) cands.push({ k: 'gptRestore', w: 3 });
    else if (!isOffDuty('gpt') && !S.autoGptOff && RT.gpt.atDest && !RT.gpt.override && !RT.gpt.seqId && !RT.gpt.handoffTo && !RT.gpt.reporting && !RT.gpt.errand) cands.push({ k: 'gptQuota', w: 1.5 });
    if (workers.length >= 2) cands.push({ k: 'check', w: 2.4 });
    if (workers.length >= 1 && !spotOccupied('drive', null)) cands.push({ k: 'drive', w: 2.2 });
    if (workers.length >= 1 && !spotOccupied('copier', null)) cands.push({ k: 'copier', w: 1.4 });
    if (workers.length >= 1 && atDesk(AGENTS[0])) cands.push({ k: 'rounds', w: 2.2 });
    if (idleAgs.length >= 2 && anyAtDesk.length >= 1) cands.push({ k: 'standup', w: 1.1 });
    if (!cands.length) return 'idle';
    let total = 0; cands.forEach((c) => { total += c.w; });
    let r = Math.random() * total, pick = cands[cands.length - 1];
    for (const c of cands) { r -= c.w; if (r <= 0) { pick = c; break; } }
    return execAutoEvent(pick.k, workers, idleAgs, now());
  }
  function execAutoEvent(kind, workers, idleAgs, tnow) {
    if (kind === 'gptRestore') {
      S.autoGptOff = false; autoGptRestoreAt = 0;
      if (isOffDuty('gpt')) setOffDuty('gpt', false, { auto: true });
      return 'gptRestore';
    }
    if (kind === 'gptQuota') {
      S.autoGptOff = true; autoGptRestoreAt = tnow + AUTO_QUOTA_SHOW_MS;
      setOffDuty('gpt', true, { auto: true });
      return 'gptQuota';
    }
    if (kind === 'check') {
      const A = randPick(workers);
      const targets = workers.filter((x) => x.id !== A.id).concat(AGENTS.filter((x) => x.id !== A.id && x.id !== 'pickle' && RT[x.id].atDest && !RT[x.id].override && !RT[x.id].seqId && !RT[x.id].handoffTo && !RT[x.id].reporting && !isOffDuty(x.id)));
      if (!targets.length) return 'idle';
      const B = randPick(targets);
      RT[A.id].errand = { kind: 'check', to: B.id, phase: 'go', until: 0 };
      flashBubble(A.id, B.name + '님께 자료 확인하러 갈게요!', 2600);
      pushEvent('system', A.id, null, '자율 — ' + A.name + '이(가) ' + B.name + '에게 자료 확인 걸어감');
      return 'check';
    }
    if (kind === 'drive') {
      const avail = workers.filter((w) => !spotOccupied('drive', w.id));
      if (!avail.length) return 'idle';
      const A = randPick(avail);
      RT[A.id].errand = { kind: 'drive', phase: 'go', until: 0 };
      flashBubble(A.id, '드라이브 자료실에서 자료 참고하러 갑니다! 📁', 2800);
      pushEvent('system', A.id, null, '자율 — ' + A.name + ' Google Drive 자료실에서 자료 참고');
      return 'drive';
    }
    if (kind === 'copier') {
      const avail = workers.filter((w) => !spotOccupied('copier', w.id));
      if (!avail.length) return 'idle';
      const A = randPick(avail);
      RT[A.id].errand = { kind: 'copier', phase: 'go', until: 0 };
      flashBubble(A.id, '출력물 가지러 잠깐! 📄', 2600);
      pushEvent('system', A.id, null, '자율 — ' + A.name + ' 복사기 출력 확인');
      return 'copier';
    }
    if (kind === 'rounds') {
      const W = randPick(workers);
      const Rp = RT.pickle;
      if (Rp.errand || Rp.override || Rp.seqId || Rp.handoffTo || Rp.reporting) return 'idle';
      Rp.errand = { kind: 'rounds', to: W.id, phase: 'go', until: 0 };
      flashBubble('pickle', '직원 책상 순회 점검 갑니다!', 2600);
      pushEvent('system', 'pickle', null, '자율 — 피클 실장 책상 순회 점검 · ' + W.name);
      return 'rounds';
    }
    if (kind === 'standup') {
      const picks = idleAgs.slice().sort(() => Math.random() - 0.5).slice(0, 2);
      if (picks.length < 2) return 'idle';
      S.meeting.presenter = picks[0].id; S.meeting.since = tnow; S.meeting.topic = '스탠드업 · 진도 공유';
      picks.forEach((a, i) => {
        const R = RT[a.id];
        R.override = 'meeting'; R.overrideUntil = tnow + 12000; R.restSpot = null; R.idleMode = null; R.visitTo = null; R.until = 0; R.handoffTo = null; R.reporting = null; R.carry = null;
        flashBubble(a.id, i === 0 ? '잠깐 스탠드업 할게요!' : '네, 회의실로 갈게요!', 2800);
      });
      assignSeats(); renderSlide();
      pushEvent('comment', picks[0].id, null, '자율 — 짧은 스탠드업 소집 · ' + picks.map((x) => x.name).join(' · '));
      return 'standup';
    }
    return 'idle';
  }

  // 자율 업무 순환 — 완료 후 후행 업무가 없으면 실장이 새 소일거리 배정
  function pruneAutoTasks() {
    if (S.tasks.length <= 46) return;
    const doneAuto = S.tasks.filter((t) => t.status === 'done' && t.source === 'auto').sort((a, b) => (a.doneAt || 0) - (b.doneAt || 0));
    while (S.tasks.length > 46 && doneAuto.length) {
      const t = doneAuto.shift();
      const i = S.tasks.indexOf(t);
      if (i >= 0) S.tasks.splice(i, 1);
    }
  }
  function autoAssignChore(agentId) {
    const a = getAgent(agentId);
    if (!a || agentId === 'pickle' || isOffDuty(agentId)) return false;
    const R = RT[agentId];
    if (R.override || R.seqId || R.handoffTo || R.reporting || R.errand) return false;
    if (S.tasks.some((t) => t.assignee === agentId && (t.status === 'working' || t.status === 'review' || t.status === 'queued'))) return false;
    const activeN = S.tasks.filter((t) => t.status === 'working' || t.status === 'review').length;
    if (activeN >= 4) return false;
    const pool = AUTO_CHORES[agentId] || [];
    if (!pool.length) return false;
    const open = pool.filter((tx) => !S.tasks.some((t) => t.title === tx && t.status !== 'done'));
    let title;
    if (open.length) title = randPick(open);
    else { R.choreIdx = (R.choreIdx || 0) + 1; title = pool[R.choreIdx % pool.length]; }
    pruneAutoTasks();
    commandAssign(title, agentId, { auto: true, assignMode: 'visit' });
    return true;
  }

  function renderAutoBtn() {
    if (!els.autoBtn) return;
    const on = S.auto !== false;
    els.autoBtn.classList.toggle('is-on', on);
    els.autoBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    els.autoBtn.textContent = on ? '🤖 자율 ON' : '🤖 자율 OFF';
  }
  function setAuto(on, silent) {
    const tnow = now();
    const want = !!on;
    if (S.auto === want) { renderAutoBtn(); return; }
    S.auto = want;
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      if (!want) { R.errand = null; R.autoAssignAt = 0; R.fidgetUntil = 0; }
      else { R.nextRoamAt = tnow + 400; if (R.until) R.until = Math.min(R.until, tnow + 3000); }
    });
    if (!want && S.autoGptOff) {
      S.autoGptOff = false; autoGptRestoreAt = 0;
      if (isOffDuty('gpt')) setOffDuty('gpt', false, { auto: true });
    }
    if (want) autoNextEventAt = tnow + AUTO_EVENT_MIN_MS + Math.floor(Math.random() * (AUTO_EVENT_MAX_MS - AUTO_EVENT_MIN_MS));
    renderAutoBtn();
    if (!silent) toast(want ? '🤖 자율 모드 ON — 아무것도 누르지 않아도 사무실이 스스로 움직입니다' : '⏸ 자율 모드 OFF — 수동 조작만 반영합니다');
    syncAll(); save(); render(true);
  }

  function tick() {
    const tnow = now();
    const dt = clamp((tnow - lastTickWall) / 1000, 0, 5);
    lastTickWall = tnow;
    S.tick = (S.tick || 0) + 1;
    let structural = false;

    // 1) 진행률 시뮬레이션 + 실시간 진도 등록
    for (const t of S.tasks) {
      if (isOffDuty(t.assignee)) continue; // 담당 퇴근(한도 소진) → 업무 동결 · 대체 배정 대기
      if (t.status === 'working') {
        const ag = getAgent(t.assignee);
        const rate = (ag ? ag.rate : 0.4) * (0.8 + 0.4 * pseudo(t.id + ':' + S.tick));
        t.progress = Math.min(100, t.progress + rate * dt);
        if (t.progress >= 100) {
          t.progress = 100;
          if (t.needsReview !== false) {
            t.status = 'review';
            t.reviewSince = tnow;
            t.last_report_at = tnow;
            if (!t.progress_reports) t.progress_reports = [];
            t.progress_reports.push({ at: tnow, pct: 100, note: '완료 — 보고·검수 요청' });
            addLog(t, t.assignee, '100% 완료 — 워크보드 등록 · 보고·검수 요청');
            pushEvent('review', t.assignee, t.id, '“' + truncate(t.title, 30) + '” 100% 완료 — 보고·검수 요청');
            startReporting(t);
          } else {
            approveTask(t, true);
          }
          structural = true;
        } else {
          if (!t.milestones) t.milestones = [];
          [25, 50, 75].forEach((m) => {
            if (t.progress >= m && !t.milestones.includes(m)) {
              t.milestones.push(m);
              t.last_report_at = tnow;
              if (!t.progress_reports) t.progress_reports = [];
              t.progress_reports.push({ at: tnow, pct: m, note: '체크포인트 진도 등록' });
              addLog(t, t.assignee, '진도 보고 ' + m + '% — 워크보드 실시간 등록');
              pushEvent('progress', t.assignee, t.id, '진도 등록 ' + m + '% · ' + truncate(t.title, 24));
              structural = true;
            }
          });
          if (t.require_progress_report !== false && tnow - (t.last_report_at || 0) > REPORT_EVERY_MS) {
            t.last_report_at = tnow;
            const pc = Math.round(t.progress);
            if (!t.progress_reports) t.progress_reports = [];
            t.progress_reports.push({ at: tnow, pct: pc, note: '정기 진도 보고' });
            addLog(t, t.assignee, '진도 보고 ' + pc + '% — 워크보드 실시간 등록');
            pushEvent('progress', t.assignee, t.id, '진도 등록 ' + pc + '% · ' + truncate(t.title, 24));
            structural = true;
          }
        }
      } else if (t.status === 'review' && t.autoReview !== false) {
        if (tnow - (t.reviewSince || tnow) > REVIEW_MS) { approveTask(t, true); structural = true; }
      }
    }

    // 2) 오버라이드 만료 · 유휴 자율 생활(산책·대화·휴식·졸음) · 작업 중 마이크로 연출
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      if (R.override && R.overrideUntil && tnow > R.overrideUntil) { clearOverride(a.id); structural = true; }
      const bs = baseStatus(a);
      const busy = bs === 'working' || bs === 'review';
      if (!R.override && !R.handoffTo && !R.seqId && !R.reporting && !isOffDuty(a.id)) {
        if (S.auto && errandTick(a, R, tnow)) structural = true;
        if (busy) {
          if (R.idleMode) { R.idleMode = null; R.restSpot = null; R.visitTo = null; R.until = 0; }
          if (S.auto) {
            // v3: 작업 중 — 심부름(복사기·자료실·자료확인·순회) 진행 + 미세 타이핑 흔들림 + 상태 말풍선 로테이션
            activeMicroTick(a, R, tnow);
            if (maybeStartErrand(a, R, tnow)) structural = true;
          }
        } else if (R.errand) {
          // 완료 후 산출물 Drive 정리 등 심부름 진행 중 — 끝나고 복귀하면 산책·새 업무 재개
        } else if (R.doneUntil <= tnow) {
          if (S.auto) {
            // v3 자율 산책 — 3~7초 간격으로 커피·소파·복사기·체스·드라이브 자료실·동료 대화·책상 졸음 순환
            if (idleRoamTick(a, R, tnow)) structural = true;
            // 완료 후 한가하면 실장이 새 소일거리 자동 배정
            if (R.autoAssignAt && tnow >= R.autoAssignAt) {
              if (!autoBlocked()) { R.autoAssignAt = 0; if (autoAssignChore(a.id)) structural = true; }
              else R.autoAssignAt = tnow + 4000;
            }
          } else if (!R.idleMode) {
            R.idleMode = 'sleep'; R.restSpot = null; R.until = tnow + 9000 + Math.floor(Math.random() * 4000);
          } else if (tnow >= R.until) {
            if (R.idleMode === 'sleep') {
              const sp = pickRestSpot(a.id);
              if (sp) { R.idleMode = 'rest'; R.restSpot = sp; R.until = tnow + 16000 + Math.floor(Math.random() * 8000); }
              else { R.until = tnow + 4000; }
            } else {
              R.idleMode = 'sleep'; R.restSpot = null; R.until = tnow + 10000 + Math.floor(Math.random() * 6000);
            }
            structural = true;
          }
        }
      }
    });

    // 2b) v3 자율 이벤트 스케줄러 (25~40초 간격 · 사용자 입력/수동 조작 중에는 양보)
    if (S.autoGptOff && autoGptRestoreAt && tnow >= autoGptRestoreAt) {
      S.autoGptOff = false; autoGptRestoreAt = 0;
      if (isOffDuty('gpt')) { setOffDuty('gpt', false, { auto: true }); structural = true; }
    }
    if (S.auto) {
      if (!autoNextEventAt) autoNextEventAt = tnow + AUTO_EVENT_MIN_MS;
      if (tnow >= autoNextEventAt) {
        const res = runAutoEvent();
        if (res === 'blocked') autoNextEventAt = tnow + 5000;
        else {
          autoNextEventAt = tnow + AUTO_EVENT_MIN_MS + Math.floor(Math.random() * (AUTO_EVENT_MAX_MS - AUTO_EVENT_MIN_MS));
          if (res !== 'idle' && res !== 'auto-off') structural = true;
        }
      }
    }

    // 3) 회의 자동 종료
    if (S.meeting.presenter && tnow - S.meeting.since > MEETING_MS) { endMeeting(true); structural = true; }

    syncAll();
    if (structural) save();
    render(structural);
    if (S.tick % 5 === 0) save();
  }

  /* ============ 10. 지시 패킷 · 전달 브리지 ============ */
  function buildDispatchPacket(t, chainLabel) {
    const ag = getAgent(t.assignee);
    const ch = CHANNELS[ag.id];
    const skillSummary = SKILL_SUMMARY[ag.id] || '';
    const skillCard = 'skills/' + ag.id + '.md';
    const instructions = [
      '[업무 지시] ' + t.title,
      '· 담당: ' + ag.name + ' (' + ag.role + ' / ' + ag.dept + ' · ' + ag.integration + ')',
      '· 강점 스킬: ' + skillSummary,
      '· 스킬 카드: ' + skillCard + ' (Google Drive AI-Office/skills/ 폴더 동일 사본)',
      '· 지시자: 피클 실장 (비서실장)',
      t.desc ? '· 설명: ' + t.desc : '',
      '',
      '■ 필수 요건 — 공용 워크보드 실시간 진도 등록 필수 (해제 불가)',
      '1) 착수 즉시(0%) 상태를 working으로 등록',
      '2) 진행률 25% · 50% · 75% 도달 시마다 office_update_progress RPC로 보고',
      '3) 100% 완료 시 review로 올리고, 완료·산출물은 office_share_artifact로 등록',
      '4) 보고 예시: POST /rest/v1/rpc/office_update_progress {"p_task_id":"' + t.id + '","p_progress":50,"p_status":"working","p_note":"진행 중"}',
      '5) 워크보드: workboard.html · localStorage key ' + STORAGE_KEY + ' · BroadcastChannel ' + SYNC_CHANNEL
    ].filter(Boolean).join('\n');
    return {
      packet_version: 'sim-office-v1',
      office: 'SIM Office (심 오피스)',
      task_id: t.id, title: t.title, description: t.desc || '',
      assignee: { id: ag.id, name: ag.name, role: ag.role, dept: ag.dept, ai: ag.aiLabel },
      requester: { id: 'pickle', name: '피클 실장', role: '비서실장' },
      chain: chainLabel || ag.name,
      created_at: new Date(t.createdAt || now()).toISOString(),
      require_progress_report: true,
      progress_checkpoints: [25, 50, 75, 100],
      skill_card: skillCard,
      skill_summary: skillSummary,
      origin_default: 'office_direct',
      channel: { type: ch.name, detail: ch.detail },
      workboard: { page: 'workboard.html', storage_key: STORAGE_KEY, broadcast_channel: SYNC_CHANNEL, supabase_table: 'office_tasks', supabase_rpc: 'office_update_progress' },
      instructions_ko: instructions
    };
  }

  async function dispatchTask(t, chainLabel) {
    const packet = buildDispatchPacket(t, chainLabel);
    t.dispatch_packet = packet;
    t.require_progress_report = true;
    t.last_report_at = t.last_report_at || now();
    if (!t.progress_reports) t.progress_reports = [];
    t.progress_reports.push({ at: now(), pct: Math.round(t.progress || 0), note: '지시 접수 · 워크보드 등록' });
    t.dispatch_status = 'bridge_pending';
    save();
    const url = (S.webhooks && S.webhooks[t.assignee]) ? String(S.webhooks[t.assignee]).trim() : '';
    if (!url || !/^https?:\/\//i.test(url)) { render(true); return; }
    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(packet), signal: ctrl.signal });
      clearTimeout(to);
      if (res.ok) {
        t.dispatch_status = 'dispatched';
        pushEvent('assign', 'pickle', t.id, '지시 패킷 웹훅 전달 완료 → ' + getAgent(t.assignee).name + ' (HTTP ' + res.status + ')');
      } else {
        t.dispatch_status = 'failed';
        pushEvent('assign', 'pickle', t.id, '웹훅 전달 실패(HTTP ' + res.status + ') — 지시서 수동 복사 필요');
      }
    } catch (err) {
      t.dispatch_status = 'failed';
      pushEvent('assign', 'pickle', t.id, '웹훅 전달 실패 — 지시서 수동 복사 필요');
    }
    save(); render(true);
  }

  function copyPacket(taskId) {
    const t = getTask(taskId);
    if (!t) return;
    const packet = t.dispatch_packet || buildDispatchPacket(t, getAgent(t.assignee).name);
    const text = (packet.instructions_ko || '') + '\n\n--- packet JSON ---\n' + JSON.stringify(packet, null, 2);
    const done = () => toast('📋 지시서를 복사했습니다 — 외부 AI에 붙여넣어 전달하세요');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(done, () => fallbackCopy(text, done));
      } else fallbackCopy(text, done);
    } catch (e) { fallbackCopy(text, done); }
  }
  function fallbackCopy(text, cb) {
    try {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.left = '-9999px';
      document.body.appendChild(ta); ta.select(); document.execCommand('copy'); ta.remove(); cb();
    } catch (e) { toast('복사가 지원되지 않는 환경입니다'); }
  }

  /* ============ 11. 명령 배정 · 검수 · 재배당 · 연출 시퀀스 ============ */
  function routeCommand(text) {
    const hits = [];
    ROUTES.forEach((r) => {
      const re = new RegExp(r.src, 'gi');
      let m;
      while ((m = re.exec(text)) !== null) { hits.push({ id: r.id, at: m.index }); if (m.index === re.lastIndex) re.lastIndex++; }
    });
    hits.sort((a, b) => a.at - b.at);
    const out = [];
    hits.forEach((h) => { if (!out.includes(h.id)) out.push(h.id); });
    // 전화 대신 걸기·통화·회의록·증명서·KTX 같은 에이닷올 전문 키워드가 문장에 있으면 에이닷올 주임을 맨 앞에 (연결 업무의 후속 문서·요약은 뒤에 체인)
    if (out.includes('all') && out.length > 1 && /(에이닷|전화\s*(대신|걸|연결|돌리)|대신\s*걸|통화|녹음|회의록|증명서|정부\s*혜택|민원|ktx|기차|열차|예매)/i.test(text)) {
      const rest = out.filter((x) => x !== 'all');
      return ['all'].concat(rest).slice(0, 3);
    }
    return out;
  }

  function wakeIfResting(a) {
    const R = RT[a.id];
    const was = R.override === 'rest' || R.override === 'sleep' || R.idleMode === 'rest' || R.idleMode === 'sleep' || R.idleMode === 'visit';
    if (was) {
      R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null; R.until = 0; R.visitTo = null; R.afterVisit = false;
      R.carry = null; R.boostUntil = now() + 4200;
      flashBubble(a.id, '앗! 네, 바로 할게요!', 4200);
      wakeFx(a.id);
    }
    return was;
  }

  function activateTask(t) {
    if (!t || t.status === 'working' || t.status === 'done') return;
    t.status = 'working';
    if (!(t.progress > 0 && t.progress < 100)) t.progress = 0;
    if (!t.startedAt) t.startedAt = now();
    addLog(t, t.assignee, '작업 시작 · 워크보드 등록');
    setFocus(t.assignee, t.id);
    const R = RT[t.assignee];
    if (!R.seqId) { R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0; R.visitTo = null; R.afterVisit = false; }
    R.errand = null; R.autoAssignAt = 0;
    t.last_report_at = now();
    if (!t.progress_reports) t.progress_reports = [];
    t.progress_reports.push({ at: now(), pct: 0, note: '착수 · 워크보드 등록' });
  }

  function commandAssign(text, forcedAgentId, opts) {
    text = String(text || '').trim();
    if (!text) return;
    opts = opts || {};
    if (!opts.auto) markUserAction();
    const tnow = now();
    let chain;
    if (opts.chain) chain = opts.chain.slice();
    else if (!forcedAgentId && /모닝\s*브리핑|아침\s*브리핑|morning\s*brief/i.test(text)) chain = ['muse', 'gemini', 'pickle'];
    else chain = forcedAgentId ? [forcedAgentId] : routeCommand(text);
    if (!chain.length) chain = ['pickle'];
    chain = chain.slice(0, 3);
    const mode = opts.assignMode || 'auto';

    // ── 대체 배정(Fallback): 퇴근(한도 소진)·급한 과부하 시 backup_agents로 대체 ──
    const fallbacks = [];
    if (!opts.noFallback) {
      const mapped = [];
      chain.forEach((id) => {
        let to = id;
        if (isOffDuty(id)) {
          const bk = pickBackup(id);
          if (bk) { fallbacks.push({ from: id, to: bk, reason: 'quota_off' }); to = bk; }
        } else if (mode === 'urgent' && isBusy(id)) {
          const bk = pickBackup(id);
          if (bk) { fallbacks.push({ from: id, to: bk, reason: 'urgent' }); to = bk; }
        }
        if (!mapped.includes(to)) mapped.push(to);
      });
      chain = mapped;
    }

    let parentId = null, prevRole = null, headId = null;
    const created = [];
    const chainLabel = chain.map((x) => getAgent(x).name).join(' → ');

    chain.forEach((agentId, i) => {
      const ag = getAgent(agentId);
      if (!ag) return;
      const isHead = i === 0;
      const title = isHead ? truncate(text, 60) : (ACTION_LABEL[agentId] + ' · ' + truncate(text, 30));
      const task = {
        id: uid('t'), title,
        desc: isHead
          ? (chain.length > 1 ? '피클 실장 자동 배정 — “' + truncate(text, 70) + '” (' + chainLabel + ')' : '피클 실장 배정 — “' + truncate(text, 70) + '”')
          : prevRole + ' 결과를 이어받아 ' + ag.name + ' 산출물을 제작합니다',
        assignee: agentId, status: 'queued', progress: 0,
        parentId, needsReview: true, autoReview: true,
        createdAt: tnow + i, startedAt: null, reviewSince: null, doneAt: null,
        milestones: [], logs: [], artifactIds: [], source: opts.auto ? 'auto' : (forcedAgentId ? 'user' : 'secretary'), artifactTitle: null, caption: null,
        require_progress_report: true, dispatch_status: 'bridge_pending', dispatch_packet: null, last_report_at: tnow, progress_reports: [],
        fallback: null, fallback_offer: null
      };
      if (isHead) {
        task.logs.push({ t: tnow, who: 'pickle', text: (forcedAgentId ? ag.name + '에게 직접 지시 — ' : '업무 배정 — ') + '“' + title + '” · 워크보드 등록' });
      } else {
        task.logs.push({ t: tnow, who: 'pickle', text: '협업 후속 업무 예약 — 선행: ' + prevRole + ' · 워크보드 등록' });
      }
      S.tasks.push(task);
      if (isHead) headId = task.id;
      prevRole = ag.name;
      parentId = task.id;
      created.push(task);
    });

    // 대체 투입 기록 / 과부하 대체 제안
    created.forEach((t, i) => {
      const fb = fallbacks.find((f) => f.to === t.assignee);
      if (fb) {
        t.fallback = fb;
        t.logs.push({ t: tnow, who: 'pickle', text: '⚠ 원 담당 ' + getAgent(fb.from).name + ' 대신 ' + getAgent(fb.to).name + ' 투입 (' + fb.reason + ')' });
      } else if (i === 0 && !opts.noFallback && isBusy(t.assignee, t.id)) {
        const bk = pickBackup(t.assignee, t.id);
        if (bk) t.fallback_offer = { from: t.assignee, to: bk, reason: 'busy' };
      }
    });

    pushEvent('assign', 'pickle', headId, (opts.auto ? '🤖 자율 배정 — ' : '새 업무 배정 — ') + '“' + truncate(text, 44) + '” → ' + chainLabel + ' · 워크보드 등록(진도 보고 필수)');
    if (chain.length > 1) pushEvent('handoff', 'pickle', created[1].id, '협업 체인 예약 — ' + chainLabel + ' (' + chain.length + '단계)');
    fallbacks.forEach((f) => {
      pushEvent('reassign', 'pickle', headId, '⚠ 원 담당 ' + getAgent(f.from).name + ' 대신 ' + getAgent(f.to).name + ' 투입 (' + f.reason + ')');
    });

    // 표준 지시 패킷 생성 + 전달(웹훅 설정 시 실제 POST, 미설정 시 브리지 대기)
    if (!opts.skipDispatch) created.forEach((t) => { dispatchTask(t, chainLabel); });
    else created.forEach((t) => {
      t.dispatch_packet = buildDispatchPacket(t, chainLabel);
      t.dispatch_status = 'bridge_pending';
      if (!t.progress_reports) t.progress_reports = [];
      t.progress_reports.push({ at: now(), pct: Math.round(t.progress || 0), note: '지시 접수 · 워크보드 등록' });
    });

    const headTask = created[0];
    const workerId = headTask.assignee;

    // 연출 선택: 2명 이상 협업 → 분장 회의 / 동석 호출 → 실장실 앞 / 1명 → 찾아가기·불러서 / 피클 본인 → 즉시
    let seqKind = 'direct';
    if (created.length >= 2) seqKind = 'kickoff';
    else if (workerId === 'pickle') seqKind = 'direct';
    else if (opts.huddle) seqKind = 'huddle';
    else if (mode === 'summon') seqKind = 'summon_assign';
    else seqKind = 'visit_assign'; // auto(단일) · visit 모두 실장이 찾아감

    if (seqKind === 'kickoff') {
      runKickoff(created, text);
      if (!opts.auto) toast('🏢 협업 분장 회의 소집 — ' + chainLabel + ' · 워크보드 등록 완료');
    } else if (seqKind === 'huddle') {
      runHuddle(headTask, workerId);
      if (!opts.auto) toast('🤝 피클 실장 동석 — ' + getAgent(workerId).name + ' 호출 · 실장실 앞에서 오더 전달');
    } else if (seqKind === 'visit_assign') {
      runVisitAssign(headTask, workerId);
      if (!opts.auto) toast('🏃 피클 실장이 ' + getAgent(workerId).name + '에게 직접 지시 — 워크보드 등록 완료');
    } else if (seqKind === 'summon_assign') {
      runSummonAssign(headTask, workerId);
      if (!opts.auto) toast('📞 ' + getAgent(workerId).name + '을(를) 실장실로 호출 — 워크보드 등록 완료');
    } else {
      const a = getAgent(workerId);
      wakeIfResting(a);
      activateTask(headTask);
      flashBubble(workerId, '지시 받았습니다! 바로 시작!', 3600);
      if (!opts.auto) toast('🤖 피클 실장 배정 · ' + chainLabel + ' · 워크보드 등록 완료');
    }
    if (fallbacks.length && !opts.auto) {
      toast(fallbacks.map((f) => '⚠ 원 담당 ' + getAgent(f.from).name + ' 대신 ' + getAgent(f.to).name + ' 투입 (' + f.reason + ')').join(' / '));
    }
    syncAll(); save(); render(true);
    return { headId, headTask, created, chain, chainLabel, workerId, seqKind };
  }

  /* ---------- ① 찾아가기 지시 (실장이 직접 방문) ---------- */
  function runVisitAssign(t, workerId) {
    const id = uid('sq');
    const w = getAgent(workerId);
    const wasResting = agentStatus(w) === 'resting' || agentStatus(w) === 'sleeping';
    const sx = { id, kind: 'visit_assign', task: t.id, worker: workerId, step: 'go' };
    SEQS[id] = sx;
    prepForSeq('pickle', id);
    prepForSeq(workerId, id);
    if (wasResting) { wakeFx(workerId); RT[workerId].boostUntil = now() + 2600; flashBubble(workerId, '앗! 네!', 1800); }
    flashBubble('pickle', '제가 직접 다녀올게요!', 2600);
    pushEvent('assign', 'pickle', t.id, '피클 실장이 ' + w.name + ' 자리로 직접 지시하러 감');
    syncAll(); save(); render(true);
  }
  function finishVisit(id) {
    const sx = SEQS[id]; if (!sx) return;
    delete SEQS[id];
    if (RT.pickle.seqId === id) RT.pickle.seqId = null;
    if (RT[sx.worker].seqId === id) RT[sx.worker].seqId = null;
    const t = getTask(sx.task);
    if (t && t.status === 'queued') { activateTask(t); pushEvent('assign', 'pickle', t.id, '피클 실장이 ' + getAgent(sx.worker).name + '에게 직접 지시 완료 — 착수'); }
    syncAll(); save(); render(true);
  }

  /* ---------- ② 불러서 지시 (직원이 실장실로) ---------- */
  function runSummonAssign(t, workerId) {
    const id = uid('sq');
    const w = getAgent(workerId);
    const sx = { id, kind: 'summon_assign', task: t.id, worker: workerId, step: 'go' };
    SEQS[id] = sx;
    prepForSeq('pickle', id);
    prepForSeq(workerId, id);
    flashBubble('pickle', w.name + ', 잠깐 불러 주세요!', 2600);
    pushEvent('assign', 'pickle', t.id, w.name + '을(를) 실장실로 불러 지시');
    syncAll(); save(); render(true);
  }
  function finishSummon(id) {
    const sx = SEQS[id]; if (!sx) return;
    delete SEQS[id];
    if (RT.pickle.seqId === id) RT.pickle.seqId = null;
    if (RT[sx.worker].seqId === id) RT[sx.worker].seqId = null;
    RT[sx.worker].carry = null;
    const t = getTask(sx.task);
    if (t && t.status === 'queued') { activateTask(t); pushEvent('assign', 'pickle', t.id, getAgent(sx.worker).name + ' 실장실에서 지시 받고 복귀 — 착수'); }
    syncAll(); save(); render(true);
  }

  /* ---------- ③ 협업 업무 분장 회의 (회의실 소집 → 분장 → 각자 착수) ---------- */
  function runKickoff(tasks, text) {
    const id = uid('sq');
    const allWorkers = tasks.map((t) => t.assignee);
    const seated = allWorkers.filter((w) => w !== 'pickle'); // 피클 실장은 발표자 → 작업자에 포함돼도 자리에 앉지 않음
    const seats = {}; const lines = {};
    const nums = ['①', '②', '③', '④', '⑤'];
    const seatOrder = ['seat2', 'seat4', 'seat3', 'seat0', 'seat1']; // 왼쪽 위 → 끝자리 → 왼쪽 아래 → 오른쪽 위 → 오른쪽 아래 (발표자·서로 겹치지 않게)
    seated.forEach((w, i) => { seats[w] = seatOrder[i] || ('seat' + i); lines[w] = nums[i] + ' ' + (KICK_ROLE[w] || '업무') + ' 맡을게요!'; });
    const sx = { id, kind: 'kickoff', tasks: tasks.map((t) => t.id), workers: seated, allWorkers, seats, lines, step: 'go' };
    SEQS[id] = sx;
    S.meeting.presenter = 'pickle'; S.meeting.since = now(); S.meeting.topic = truncate(text, 14);
    prepForSeq('pickle', id);
    seated.forEach((w) => prepForSeq(w, id));
    renderSlide();
    pushEvent('comment', 'pickle', tasks[0].id, '협업 분장 회의 소집 — ' + allWorkers.map((w) => getAgent(w).name).join(' → ') + ' · 회의실');
    syncAll(); save(); render(true);
    setTimeout(() => finishKickoff(id), KICKOFF_MS);
  }
  function finishKickoff(id, cancelled) {
    const sx = SEQS[id]; if (!sx) return;
    delete SEQS[id];
    ['pickle', ...sx.workers, ...(sx.allWorkers || [])].forEach((aid) => { if (RT[aid] && RT[aid].seqId === id) RT[aid].seqId = null; });
    S.meeting.presenter = null; S.meeting.topic = ''; S.meeting.since = 0;
    renderSlide();
    sx.tasks.forEach((tid) => {
      const t = getTask(tid); if (!t) return;
      if (t.status === 'queued') {
        activateTask(t);
        RT[t.assignee].carry = 'doc';
      }
    });
    if (!cancelled) {
      pushEvent('handoff', 'pickle', sx.tasks[0], '업무 분장 완료 — ' + (sx.allWorkers || sx.workers).map((w) => getAgent(w).name).join(' → ') + ' 서류 들고 각자 책상으로');
      toast('✅ 업무 분장 완료 — 각자 자리에서 착수!');
    }
    syncAll(); save(); render(true);
  }

  /* ---------- ④ 완료 보고 (100% → 실장실 앞 보고 → 승인) ---------- */
  function startReporting(t) {
    const a = getAgent(t.assignee), R = RT[t.assignee];
    if (!a) return;
    if (R.override === 'meeting' || (R.seqId && SEQS[R.seqId])) { flashBubble(a.id, '검수 확인 부탁드려요!', 5000); return; }
    R.reporting = t.id; R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0; R.carry = 'doc';
    R.errand = null; R.visitTo = null; R.afterVisit = false; R.autoAssignAt = 0;
    flashBubble(a.id, '보고드립니다! ' + truncate(t.title, 12), 4200);
    pushEvent('review', a.id, t.id, '“' + truncate(t.title, 26) + '” 완료 보고 — 피클 실장실 앞으로');
    syncAgent(a);
  }

  /* ---------- 검수 승인 / 반려 / 재배당 ---------- */
  function startTask(t, notify) {
    const wasStarted = t.startedAt && t.status !== 'queued';
    t.status = 'working';
    if (!(t.progress > 0 && t.progress < 100)) t.progress = 0;
    if (!wasStarted) t.startedAt = now();
    addLog(t, t.assignee, '작업 시작');
    setFocus(t.assignee, t.id);
    const R = RT[t.assignee];
    R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0; R.reporting = null;
    R.errand = null; R.visitTo = null; R.afterVisit = false;
    t.last_report_at = now();
    if (notify !== false) pushEvent('handoff', t.assignee, t.id, '선행 결과 전달받아 “' + truncate(t.title, 30) + '” 착수');
  }

  function startHandoff(fromId, toId) {
    const from = getAgent(fromId), to = getAgent(toId);
    if (!from || !to || fromId === toId) return;
    const R = RT[fromId];
    if (R.override === 'meeting' || R.seqId) return;
    R.idleMode = null; R.restSpot = null; R.until = 0; R.reporting = null;
    R.handoffTo = toId; R.doneUntil = 0; R.carry = 'doc';
    R.errand = null; R.visitTo = null; R.afterVisit = false;
    flashBubble(fromId, '결과물 전달하러 가요! 📄', 4200);
    syncAgent(from);
  }

  function createArtifact(t) {
    const ag = getAgent(t.assignee);
    const r = ROLE_ARTIFACT[ag.id] || ROLE_ARTIFACT.gpt;
    const base = truncate(t.title.replace(/^["“']|["”']$/g, ''), 26).trim();
    let suffix = r.suffix;
    if (base.endsWith(suffix)) suffix = '';
    else if (suffix.indexOf('조사') === 0 && base.endsWith('조사')) suffix = '결과';
    else if (suffix.indexOf('분석표') === 0 && base.endsWith('분석')) suffix = '표';
    else if (suffix.indexOf('반영') === 0 && base.endsWith('반영')) suffix = '빌드';
    else if (suffix.indexOf('문서') === 0 && base.indexOf('문서') >= 0) suffix = '초안';
    const name = base + (suffix ? ' ' + suffix : '');
    const title = t.artifactTitle || (name + (r.ext ? '.' + r.ext : ''));
    const art = { id: uid('art'), taskId: t.id, agentId: ag.id, type: r.type, title, summary: t.artifactSummary || r.summary, createdAt: now() };
    if (ag.id === 'muse') art.caption = t.caption || base + '\n에스원 북서울지사';
    if (ag.id === 'bird') art.url = 'VD Remote 세션 기록 (데모)';
    return art;
  }

  function approveTask(t, auto) {
    if (!t || t.status !== 'review') return;
    t.status = 'done';
    t.progress = 100;
    t.doneAt = now();
    t.last_report_at = now();
    if (!t.progress_reports) t.progress_reports = [];
    t.progress_reports.push({ at: now(), pct: 100, note: '완료 승인 · 워크보드 등록' });
    const ag = getAgent(t.assignee);
    const R = RT[t.assignee];
    if (R.reporting === t.id) { R.reporting = null; R.carry = null; }
    addLog(t, 'pickle', auto ? '비서실장 자동 검수 승인 — 완료' : '검수 승인 — 완료');
    const art = createArtifact(t);
    t.artifactIds = t.artifactIds || [];
    t.artifactIds.unshift(art.id);
    S.artifacts.unshift(art);
    if (S.artifacts.length > MAX_ARTIFACTS) S.artifacts.length = MAX_ARTIFACTS;
    pushEvent('done', t.assignee, t.id, '“' + truncate(t.title, 30) + '” 완료 · 산출물 “' + truncate(art.title, 30) + '” 공유');
    if (ag.focusTaskId === t.id) ag.focusTaskId = null;

    // 후행 업무(협업 체인) 자동 착수 + 선행 직원이 서류 들고 전달하러 걷기
    const children = S.tasks.filter((c) => c.parentId === t.id && (c.status === 'queued' || c.status === 'working')).sort((a, b) => a.createdAt - b.createdAt);
    children.forEach((c) => {
      if (c.status === 'queued') startTask(c);
      startHandoff(t.assignee, c.assignee);
    });
    const stillBusy = (() => { const nt = activeTask(ag); return nt && (nt.status === 'working' || nt.status === 'review'); })();
    if (!stillBusy) {
      R.doneUntil = now() + 6500;
      if (!children.length) flashBubble(t.assignee, '완료! 결과물 공유했어요', 4200);
      // v3 자율 업무 순환 — 후행 업무가 없으면 일정 텀 뒤 실장이 새 소일거리 배정
      if (S.auto && !children.length && t.assignee !== 'pickle') {
        R.autoAssignAt = now() + 9000 + Math.floor(Math.random() * 5000);
        // 산출물을 Google Drive 자료실에 정리하러 잠깐 들렀다 복귀 (시뮬레이션 연출) — 자료실 코너가 이미 붐비면 건너뜀
        if (!spotOccupied('drive', t.assignee)) {
          R.errand = { kind: 'archive', phase: 'go', until: 0, task: t.id };
          flashBubble(t.assignee, '결과물 Drive 자료실에 정리하러 갑니다! 📁', 3200);
          pushEvent('system', t.assignee, t.id, '자율 연출(시뮬레이션) — “' + truncate(t.title, 24) + '” 산출물 Google Drive 자료실 정리');
        }
      }
    }
    if (!auto) markUserAction();
    toast((auto ? '✅ 자동 검수 승인 · ' : '✅ 검수 승인 · ') + ag.name + ' “' + truncate(t.title, 22) + '” 완료');
  }

  function rejectTask(t) {
    if (!t || t.status !== 'review') return;
    markUserAction();
    t.status = 'working';
    t.progress = 60;
    t.reviewSince = null;
    t.milestones = [50];
    t.last_report_at = now();
    const R = RT[t.assignee];
    if (R.reporting === t.id) { R.reporting = null; R.carry = null; }
    addLog(t, 'pickle', '검수 반려 — 보완 재작업 지시');
    pushEvent('reject', 'pickle', t.id, '“' + truncate(t.title, 28) + '” 반려 — ' + getAgent(t.assignee).name + ' 보완 재작업');
    flashBubble(t.assignee, '반려됐어요! 보완해서 다시 올릴게요', 4500);
    toast('↺ 반려 — ' + getAgent(t.assignee).name + ' 60%부터 보완 재작업');
    syncAll();
    save();
    render(true);
  }

  // 재배당(+대체 투입) — 원 담당이 바쁘거나(과부하)·퇴근(한도 소진)이면 backup_agents로 즉시 대체
  function doReassign(taskId, toId, opts) {
    opts = opts || {};
    if (!opts.silent) markUserAction();
    const t = getTask(taskId);
    if (!t || t.status === 'done') return;
    const from = getAgent(t.assignee);
    if (!from || from.id === toId) return;
    let to = getAgent(toId);
    if (!to) return;
    let fb = opts.fb || null;
    if (!fb && !opts.direct) {
      if (isOffDuty(toId)) {
        const bk = pickBackup(toId, t.id, [from.id]);
        if (bk && bk !== from.id) { fb = { from: toId, to: bk, reason: 'quota_off' }; to = getAgent(bk); }
      } else if (isBusy(toId, t.id)) {
        const bk = pickBackup(toId, t.id, [from.id]);
        if (bk && bk !== from.id && bk !== toId) { fb = { from: toId, to: bk, reason: 'busy' }; to = getAgent(bk); }
      }
    }
    if (!to || to.id === from.id) return;
    const oldSt = agentStatus(to);
    const toId2 = to.id;
    t.assignee = toId2;
    t.fallback = fb || null;
    t.fallback_offer = null;
    if (from.focusTaskId === t.id) from.focusTaskId = null;
    if (RT[from.id].reporting === t.id) { RT[from.id].reporting = null; RT[from.id].carry = null; }
    setFocus(toId2, t.id);
    if (t.status === 'queued') {
      const p = t.parentId ? getTask(t.parentId) : null;
      if (!p || p.status === 'done') startTask(t, false);
    }
    RT[toId2].seqId = null;
    RT[toId2].override = null; RT[toId2].overrideUntil = 0; RT[toId2].idleMode = null; RT[toId2].restSpot = null; RT[toId2].until = 0; RT[toId2].errand = null; RT[toId2].visitTo = null; RT[toId2].afterVisit = false;
    wakeIfResting(to);
    if (fb) {
      const msg = '⚠ 원 담당 ' + getAgent(fb.from).name + ' 대신 ' + to.name + ' 투입 (' + fb.reason + ')';
      addLog(t, 'pickle', msg + ' — “' + truncate(t.title, 24) + '”');
      pushEvent('reassign', 'pickle', t.id, msg + ' — “' + truncate(t.title, 24) + '”');
      flashBubble(toId2, '대신 투입됐어요! 바로 할게요!', 4500);
      toast(msg);
    } else {
      addLog(t, 'pickle', '담당 재배당 — ' + from.name + ' → ' + to.name);
      pushEvent('reassign', 'pickle', t.id, '“' + truncate(t.title, 28) + '” 담당을 ' + from.name + ' → ' + to.name + '(으)로 즉시 재배당');
      flashBubble(toId2, oldSt === 'resting' || oldSt === 'sleeping' ? '앗! 네, 이어받아 바로 할게요!' : from.name + ' 업무 이어받았어요!', 4500);
      toast('🔁 ' + from.name + ' → ' + to.name + ' 즉시 재배당 완료');
    }
    flashCard(toId2); flashCard(from.id);
    S.selectedId = toId2;
    syncAll();
    save();
    render(true);
  }
  function applyFallback(taskId) {
    const t = getTask(taskId);
    if (!t || !t.fallback_offer || t.status === 'done') return;
    const offer = t.fallback_offer;
    const to = getAgent(offer.to);
    if (!to) return;
    doReassign(taskId, offer.to, { direct: true, fb: { from: t.assignee, to: offer.to, reason: offer.reason || 'busy' } });
  }
  // 퇴근 / 무료 한도 소진 토글 — 퇴근하면 배정 시 backup_agents로 자동 대체
  function setOffDuty(id, on, opts) {
    const a = getAgent(id); if (!a) return;
    const autoShow = !!(opts && opts.auto);
    if (!autoShow) markUserAction();
    S.offDuty = S.offDuty || {};
    S.offDuty[id] = !!on;
    const R = RT[id];
    if (on) {
      detachSeq(id);
      R.override = null; R.overrideUntil = 0; R.idleMode = null; R.restSpot = null; R.until = 0;
      R.handoffTo = null; R.reporting = null; R.doneUntil = 0; R.carry = null;
      R.errand = null; R.visitTo = null; R.afterVisit = false; R.autoAssignAt = 0;
      if (autoShow) {
        flashBubble(id, '무료 한도 잠시 소진… 금방 복구돼요!', 3200);
        pushEvent('system', id, null, '자율 연출 — ' + a.name + ' 무료 한도 잠시 소진 · 잠시 뒤 자동 복구');
      } else {
        S.autoGptOff = false;
        flashBubble(id, id === 'gpt' ? '무료 한도 소진… 퇴근합니다!' : '퇴근합니다! 급하면 대체 AI로!', 3600);
        pushEvent('comment', id, null, a.name + (id === 'gpt' ? ' 무료 한도 소진 · 퇴근' : ' 퇴근') + ' — 업무는 대체 AI로 배정');
        toast('🏠 ' + a.name + ' 퇴근 — 다음 배정은 대체 AI로 투입됩니다');
      }
    } else {
      if (autoShow) {
        flashBubble(id, '무료 한도 복구! 다시 일할게요!', 3200);
        pushEvent('system', id, null, '자율 연출 — ' + a.name + ' 무료 한도 복구 · 복귀');
      } else {
        S.autoGptOff = false;
        flashBubble(id, '출근! 다시 일할게요!', 3000);
        pushEvent('comment', id, null, a.name + ' 출근 — 업무 복귀');
        toast('🟢 ' + a.name + ' 출근');
      }
    }
    syncAll(); save(); render(true);
  }

  /* ---------- 회의 / 휴식 / 졸기 ---------- */
  function summonAgent(id, silent) {
    const a = getAgent(id), R = RT[id];
    if (!a) return;
    if (R.override === 'meeting') return;
    if (!silent) markUserAction();
    detachSeq(id);
    if (!S.meeting.presenter || RT[S.meeting.presenter].override !== 'meeting') {
      S.meeting.presenter = id; S.meeting.since = now();
      const t = activeTask(a);
      S.meeting.topic = t ? truncate(t.title, 14) : '긴급 협의';
    }
    R.override = 'meeting'; R.overrideUntil = now() + MEETING_MS; R.restSpot = null; R.idleMode = null; R.until = 0; R.handoffTo = null; R.reporting = null; R.carry = null; R.errand = null; R.visitTo = null; R.afterVisit = false;
    assignSeats();
    renderSlide();
    pushEvent('comment', 'pickle', null, a.name + ' 회의실 소집 — ' + (S.meeting.presenter === id ? '발표자' : '참석'));
    if (!silent) toast('🏢 ' + a.name + ' 회의실로 소집');
    syncAll(); save(); render(true);
  }
  function summonAll() {
    if (S.meeting.presenter) { endMeeting(false); return; }
    markUserAction();
    AGENTS.forEach((a) => detachSeq(a.id));
    S.meeting.presenter = 'pickle'; S.meeting.since = now(); S.meeting.topic = '주간 현황 공유 · 협업 조율';
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      R.override = 'meeting'; R.overrideUntil = now() + MEETING_MS; R.restSpot = null; R.idleMode = null; R.until = 0; R.handoffTo = null; R.reporting = null; R.carry = null; R.errand = null; R.visitTo = null; R.afterVisit = false;
    });
    assignSeats();
    renderSlide();
    pushEvent('comment', 'pickle', null, '전 직원 회의 소집 — 피클 실장 발표');
    toast('📢 전 직원 회의 소집 — 피클 실장 발표');
    syncAll(); save(); render(true);
  }
  function dismissAgent(id) {
    if (RT[id].override !== 'meeting') return;
    markUserAction();
    clearOverride(id);
    toast('↩ ' + getAgent(id).name + ' 회의실에서 복귀');
    syncAll(); save(); render(true);
  }
  function endMeeting(auto) {
    // 진행 중인 분장 회의 시퀀스도 정리
    if (!auto) markUserAction();
    Object.keys(SEQS).forEach((sid) => { if (SEQS[sid] && SEQS[sid].kind === 'kickoff') finishKickoff(sid, auto); });
    let any = false;
    AGENTS.forEach((a) => {
      const R = RT[a.id];
      if (R.override === 'meeting') { R.override = null; R.overrideUntil = 0; R.seat = null; any = true; }
    });
    const hadPresenter = !!S.meeting.presenter;
    S.meeting.presenter = null; S.meeting.topic = ''; S.meeting.since = 0;
    renderSlide();
    if (any || hadPresenter) { pushEvent('comment', 'pickle', null, '회의 종료 — 각자 자리로 복귀'); if (!auto) toast('회의 종료'); }
    syncAll(); save(); render(true);
  }
  function sendRest(id) {
    const R = RT[id];
    markUserAction();
    if (R.override === 'rest') { R.override = null; R.overrideUntil = 0; R.restSpot = null; toast('↩ ' + getAgent(id).name + ' 복귀'); syncAll(); save(); render(true); return; }
    detachSeq(id);
    if (R.override === 'meeting') clearOverride(id, true);
    R.handoffTo = null; R.reporting = null; R.errand = null;
    const sp = pickRestSpot(id);
    if (!sp) { toast('☕ 지금은 빈 휴식 자리가 없어요 — 자리에서 잠깐 쉽니다'); sendSleep(id); return; }
    R.override = 'rest'; R.overrideUntil = now() + REST_MS; R.restSpot = sp; R.idleMode = null; R.until = 0; R.doneUntil = 0;
    flashBubble(id, '잠깐 쉬고 올게요~', 3000);
    toast('☕ ' + getAgent(id).name + ' 휴식 보내기 — ' + (REST_LINE[sp] || '휴식'));
    syncAll(); save(); render(true);
  }
  function sendSleep(id) {
    const R = RT[id];
    markUserAction();
    if (R.override === 'sleep') { R.override = null; R.overrideUntil = 0; toast('↩ ' + getAgent(id).name + ' 깨우기'); syncAll(); save(); render(true); return; }
    detachSeq(id);
    if (R.override === 'meeting') clearOverride(id, true);
    R.handoffTo = null; R.reporting = null; R.errand = null;
    R.override = 'sleep'; R.overrideUntil = now() + REST_MS; R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0; R.carry = null;
    flashBubble(id, '조금만… 꾸벅', 3000);
    toast('😴 ' + getAgent(id).name + ' 책상에서 꾸벅');
    syncAll(); save(); render(true);
  }

  function flashCard(id) {
    wakeFx(id);
  }

  /* ---------- 시연용 빠른 버튼 ---------- */
  function runDemo(kind) {
    if (kind === 'visit') {
      S.assignMode = 'visit';
      commandAssign('현수막용 배경 그림 생성', 'gpt', { assignMode: 'visit' });
    } else if (kind === 'summon') {
      S.assignMode = 'summon';
      commandAssign('일일 영업일보 통계 집계', 'muse', { assignMode: 'summon' });
    } else if (kind === 'kickoff') {
      S.assignMode = 'auto';
      commandAssign('일일 영업일보 통계 분석해서 문서·이미지까지', null, { assignMode: 'auto' });
    } else if (kind === 'briefing') {
      S.assignMode = 'auto';
      commandAssign('모닝 브리핑 — 영업현황·당일 TA 정리 보고, 날씨·주요 키워드 뉴스 조사, 중요 메일 요약 → 지사장님 종합 보고', null, { assignMode: 'auto', chain: ['muse', 'gemini', 'pickle'] });
    }
    if (els.cmdMode) els.cmdMode.value = S.assignMode;
    save();
    renderPanel(true);
  }

  /* ============ 12. 렌더링 ============ */
  function bubbleText(a, st, t) {
    const f = flash[a.id];
    if (f && f.until > Date.now()) return f.text;
    if (st === 'working') return a.lines[(Math.floor(S.tick / 4) + a.idx) % a.lines.length];
    if (st === 'review') return '검수 확인 부탁드려요!';
    if (st === 'reporting') return '보고드립니다!';
    if (st === 'offduty') return a.id === 'gpt' ? '무료 한도 소진… 퇴근!' : '퇴근 중 · 급하면 대체 AI로!';
    if (st === 'assign') return '지시 받는 중…';
    if (st === 'done') return '완료! 결과물 공유했어요';
    if (st === 'meeting') return S.meeting.presenter === a.id ? '역할 나눌게요!' : '회의 중 · 잘 듣는 중';
    if (st === 'handoff') return '결과물 전달 중 📄';
    if (st === 'resting') return (RT[a.id].idleMode === 'visit' && RT[a.id].visitLine) ? RT[a.id].visitLine : (REST_LINE[RT[a.id].restSpot] || '잠깐 휴식 중');
    if (st === 'sleeping') {
      const q = S.tasks.find((x) => x.assignee === a.id && (x.status === 'queued' || x.status === 'working'));
      return q && q.status === 'queued' ? '선행 결과 기다리며 꾸벅…' : '졸고 있어요…';
    }
    return '다음 업무 대기 중';
  }
  function tagText(a, st, t) {
    if (st === 'working') return RT[a.id].errand ? (RT[a.id].errand.kind === 'drive' || RT[a.id].errand.kind === 'archive' ? '자료실' : '심부름') : (t ? Math.round(t.progress) + '%' : '');
    if (st === 'review') return '검수!';
    if (st === 'reporting') return '보고';
    if (st === 'offduty') return '퇴근';
    if (st === 'assign') return '지시';
    if (st === 'meeting') return '회의';
    if (st === 'handoff') return '전달';
    if (st === 'resting') return '휴식';
    if (st === 'sleeping') return 'Zz';
    if (st === 'done') return '완료';
    return '';
  }

  function buildStage() {
    els.glowLayer.innerHTML = '';
    els.glowEls = {};
    Object.keys(GLOWS).forEach((id) => {
      const g = GLOWS[id];
      const d = document.createElement('div');
      d.className = 'glow';
      d.style.left = g.l + '%'; d.style.top = g.t + '%'; d.style.width = g.w + '%'; d.style.height = g.h + '%';
      els.glowLayer.appendChild(d);
      els.glowEls[id] = d;
    });
    els.agentsLayer.innerHTML = '';
    els.agentEls = {};
    AGENTS.forEach((a) => {
      const root = document.createElement('button');
      root.type = 'button';
      root.className = 'agent st-idle';
      root.dataset.agent = a.id;
      root.style.setProperty('--c', a.c);
      root.style.setProperty('--c1', a.c1);
      root.style.setProperty('--c2', a.g[2]);
      root.innerHTML =
        '<span class="bubble"></span>' +
        '<span class="ai-badge" aria-hidden="true">' + aiIcon(a.id) + '</span>' +
        '<span class="char-wrap">' +
          '<span class="char-bob">' + charSVG(a) +
            '<span class="prop prop-doc">' + PROP_SVG.doc + '</span>' +
            '<span class="prop prop-coffee">' + PROP_SVG.coffee + '</span>' +
            '<span class="prop prop-phone">' + PROP_SVG.phone + '</span>' +
            '<span class="prop prop-pointer">' + PROP_SVG.pointer + '</span>' +
            '<span class="prop prop-laptop" aria-hidden="true">' + laptopSVG(a) + '</span>' +
          '</span>' +
          '<span class="badge badge-review">!</span>' +
          '<span class="badge badge-done">✓</span>' +
          '<span class="badge badge-zzz">z</span>' +
          '<span class="zzz"><span>z</span><span>z</span><span>Z</span></span>' +
        '</span>' +
        '<span class="shadow"></span>' +
        '<span class="tag"><i class="dot"></i><b>' + esc(a.name) + '</b><em class="pct"></em></span>' +
        '<span class="mini-prog"><i></i></span>';
      els.agentsLayer.appendChild(root);
      els.agentEls[a.id] = {
        root, bubble: $('.bubble', root), pct: $('.tag .pct', root), prog: $('.mini-prog i', root), char: $('.char', root),
        _cls: '', _txt: '', _tt: '', _pct: -1, _l: '', _t: '', _flip: '', _walk: null
      };
    });
  }

  function applyPositions() {
    AGENTS.forEach((a) => {
      const R = RT[a.id], c = els.agentEls[a.id];
      if (!c) return;
      const left = R.pos.x.toFixed(2) + '%', top = R.pos.y.toFixed(2) + '%';
      if (c._l !== left) { c.root.style.left = left; c._l = left; }
      if (c._t !== top) { c.root.style.top = top; c.root.style.zIndex = String(Math.round(R.pos.y * 10) + 10); c._t = top; }
      const flip = R.moving && R.facing < 0 ? 'scaleX(-1)' : '';
      if (c._flip !== flip) { c.char.style.transform = flip; c._flip = flip; }
      const walk = R.moving;
      if (c._walk !== walk) { c.root.classList.toggle('is-walking', walk); c._walk = walk; }
    });
  }

  function bubblePlaceClass(a, R) {
    // 회의 좌석별 말풍선 방향·오프셋 — 좌석끼리 겹침 0
    let seat = null;
    if (R.override === 'meeting') seat = (S.meeting.presenter === a.id) ? -1 : R.seat;
    else if (R.seqId && SEQS[R.seqId] && SEQS[R.seqId].kind === 'kickoff') {
      const sx = SEQS[R.seqId];
      if (a.id === 'pickle') seat = -1;
      else if (sx.seats && sx.seats[a.id]) seat = parseInt(String(sx.seats[a.id]).replace('seat', ''), 10);
    }
    if (seat == null || seat < 0) return '';
    if (seat === 1) return ' bub-right';
    if (seat === 3) return ' bub-left';
    if (seat === 4) return ' bub-up-l';
    if (seat === 5) return ' bub-left';
    return '';
  }

  function renderAgents() {
    AGENTS.forEach((a) => {
      const c = els.agentEls[a.id];
      if (!c) return;
      const R = RT[a.id];
      const st = agentStatus(a);
      const t = activeTask(a);
      const cls = 'agent st-' + st + (R.moving ? ' is-walking' : '') + (document.body.classList.contains('panel-open') && S.selectedId === a.id ? ' is-selected' : '') + (R.carry ? ' carry-' + R.carry : '') + (R.fidgetUntil > now() ? ' is-fidget' : '') + bubblePlaceClass(a, R);
      if (c._cls !== cls) { c._cls = cls; c.root.className = cls; }
      const bt = bubbleText(a, st, t);
      if (c._txt !== bt) { c._txt = bt; c.bubble.textContent = bt; }
      const tt = tagText(a, st, t);
      if (c._tt !== tt) { c._tt = tt; c.pct.textContent = tt; }
      const pct = st === 'working' && t ? Math.round(t.progress) : st === 'review' ? 100 : 0;
      if (c._pct !== pct) { c._pct = pct; c.prog.style.width = pct + '%'; }
      c.root.setAttribute('aria-label', a.name + ' · ' + STATUS_LABEL[st] + (t ? ' · ' + t.title : ''));
      const gle = els.glowEls && els.glowEls[a.id];
      if (gle) {
        const atHome = R.destKey === a.home && R.atDest && !R.moving;
        const on = (st === 'working') && atHome;
        if (gle._on !== on) { gle._on = on; gle.classList.toggle('on', on); }
      }
    });
  }

  function renderSlide() {
    const on = !!S.meeting.presenter;
    if (on === slideOn && els.slideLayer.innerHTML) return;
    slideOn = on;
    els.slideLayer.classList.toggle('on', on);
    if (!on) return;
    const title = esc(truncate(S.meeting.topic || '주간 현황 공유', 16));
    const bars = [26, 38, 22, 46, 40, 54, 48, 62];
    const bx = bars.map((h, i) => `<rect x="${12 + i * 15.5}" y="${92 - h}" width="10.5" height="${h}" rx="2.5" fill="url(#sl-bar)" opacity="${0.7 + (i % 3) * 0.1}"/>`).join('');
    const pts = bars.map((h, i) => `${17.2 + i * 15.5},${92 - h - 8}`).join(' ');
    els.slideLayer.innerHTML =
      '<svg viewBox="0 0 300 104" preserveAspectRatio="none" aria-hidden="true">' +
        '<defs>' +
          '<linearGradient id="sl-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#e7f0ff"/></linearGradient>' +
          '<linearGradient id="sl-bar" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#2563eb"/><stop offset="1" stop-color="#7dd3fc"/></linearGradient>' +
        '</defs>' +
        '<rect width="300" height="104" fill="url(#sl-bg)"/>' +
        '<rect width="300" height="18" fill="#1e3a8a"/>' +
        '<text x="8" y="12.5" font-size="9.5" font-weight="800" fill="#ffffff" font-family="Noto Sans CJK KR, NanumGothic, sans-serif">' + title + '</text>' +
        '<circle cx="286" cy="9" r="3.2" fill="#34d399"/>' +
        '<g stroke="#dbe6fb" stroke-width=".7">' +
          '<line x1="8" y1="92" x2="138" y2="92"/><line x1="8" y1="76" x2="138" y2="76"/><line x1="8" y1="60" x2="138" y2="60"/><line x1="8" y1="44" x2="138" y2="44"/>' +
        '</g>' + bx +
        '<polyline points="' + pts + '" fill="none" stroke="#fb923c" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<circle cx="125.7" cy="22" r="3" fill="#fb923c"/>' +
        '<circle cx="236" cy="62" r="23" fill="#bfdbfe"/>' +
        '<path d="M236 62 L236 39 A23 23 0 0 1 253.6 76.8 Z" fill="#3b82f6"/>' +
        '<path d="M236 62 L253.6 76.8 A23 23 0 0 1 214.4 69.9 Z" fill="#6366f1"/>' +
        '<path d="M236 62 L214.4 69.9 A23 23 0 0 1 236 39 Z" fill="#a855f7"/>' +
        '<circle cx="236" cy="62" r="9.5" fill="#ffffff"/>' +
        '<rect x="196" y="90" width="16" height="5" rx="2.5" fill="#3b82f6"/><rect x="216" y="90" width="16" height="5" rx="2.5" fill="#6366f1"/><rect x="236" y="90" width="16" height="5" rx="2.5" fill="#a855f7"/>' +
        '<rect x="162" y="22" width="44" height="6" rx="3" fill="#1e3a8a" opacity=".85"/>' +
        '<rect x="162" y="32" width="32" height="4.5" rx="2.2" fill="#93c5fd"/>' +
      '</svg>';
  }

  let lastStatsKey = '';
  function updateStats() {
    const c = { working: 0, meet: 0, review: 0, rest: 0, done: 0 };
    AGENTS.forEach((a) => {
      const st = agentStatus(a);
      if (st === 'working' || st === 'handoff') c.working++;
      else if (st === 'meeting' || st === 'assign') c.meet++;
      else if (st === 'review' || st === 'reporting') c.review++;
      else if (st === 'resting' || st === 'sleeping' || st === 'offduty' || st === 'idle') c.rest++;
      else if (st === 'done') c.done++;
    });
    const statsKey = [c.working, c.meet, c.review, c.rest, c.done].join(',');
    if (statsKey !== lastStatsKey) {
      lastStatsKey = statsKey;
      els.topStats.innerHTML =
        '<span class="stat" style="--dot:#3b82f6"><i></i>작업 중 <b>' + c.working + '</b></span>' +
        '<span class="stat" style="--dot:#8b5cf6"><i></i>회의·지시 <b>' + c.meet + '</b></span>' +
        '<span class="stat" style="--dot:#f59e0b"><i></i>보고·검수 <b>' + c.review + '</b></span>' +
        '<span class="stat" style="--dot:#14b8a6"><i></i>휴식·퇴근 <b>' + c.rest + '</b></span>' +
        '<span class="stat" style="--dot:#22a565"><i></i>완료 <b>' + c.done + '</b></span>';
    }
    els.tabArtifactCount.textContent = S.artifacts.length;
    if (els.wbSummary) els.wbSummary.textContent = '작업 ' + c.working + ' · 회의/지시 ' + c.meet + ' · 보고/검수 ' + c.review + ' · 휴식/퇴근 ' + c.rest + ' · 완료 ' + c.done;
    const meetTxt = S.meeting.presenter ? '🔚 회의 종료' : '📢 회의 소집';
    if (els.meetBtn.textContent !== meetTxt) els.meetBtn.textContent = meetTxt;
    els.meetBtn.classList.toggle('is-on', !!S.meeting.presenter);
  }

  /* ---------- Work Board ---------- */
  function buildWorkBoard() {
    els.wbList.innerHTML = '';
    els.wbEls = {};
    AGENTS.forEach((a) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'wb-card';
      btn.dataset.agent = a.id;
      btn.style.setProperty('--c', a.c);
      btn.style.setProperty('--c1', a.c1);
      btn.innerHTML =
        '<span class="wb-ic" aria-hidden="true">' + aiIcon(a.id) + '</span>' +
        '<span class="wb-main">' +
          '<span class="wb-top"><b class="wb-name">' + esc(a.name) + '</b><i class="wb-st"></i></span>' +
          '<span class="wb-task"></span>' +
          '<span class="wb-foot"><span class="wb-prog"><i></i></span><span class="wb-pct"></span><i class="wb-req" hidden></i></span>' +
        '</span>';
      els.wbList.appendChild(btn);
      els.wbEls[a.id] = { root: btn, st: $('.wb-st', btn), req: $('.wb-req', btn), task: $('.wb-task', btn), prog: $('.wb-prog i', btn), pct: $('.wb-pct', btn) };
    });
  }
  function wbTaskText(a, st, t) {
    const R = RT[a.id];
    const pre = (t && t.fallback ? '⚠ ' : '') + (a.id === 'gpt' ? '🪙 ' : '');
    if (st === 'working' || st === 'review') {
      const E = R.errand;
      if (E && st === 'working') {
        if (E.kind === 'copier') return E.phase === 'back' ? '복사기 출력물 챙겨 복귀 중' : '복사기 출력 확인 중…';
        if (E.kind === 'drive') return E.phase === 'back' ? 'Drive 자료실에서 참고 자료 챙겨 복귀 중' : 'Google Drive 자료실에서 자료 참고 중…';
        if (E.kind === 'archive') return E.phase === 'back' ? 'Drive 자료실 정리 후 복귀 중' : '결과물 Google Drive 자료실에 정리 중…';
        if (E.kind === 'check') return getAgent(E.to).name + '에게 자료 확인 걸어가는 중';
        if (E.kind === 'rounds') return '직원 책상 순회 점검 → ' + getAgent(E.to).name;
      }
      return t ? pre + t.title : '—';
    }
    if (st === 'reporting') return pre + '완료 보고 중 → 피클 실장실 앞' + (t ? ' · ' + truncate(t.title, 18) : '');
    if (st === 'assign') {
      const sx = R.seqId ? SEQS[R.seqId] : null;
      if (sx && sx.kind === 'visit_assign' && a.id === 'pickle') return '직접 지시하러 이동 → ' + getAgent(sx.worker).name;
      if (sx && sx.kind === 'summon_assign' && a.id === sx.worker) return '실장실로 호출됨 · 지시 받는 중';
      return '업무 지시 받는 중';
    }
    if (st === 'done') return pre + (t ? t.title : '업무 완료') + ' · 결과물 공유!';
    if (st === 'meeting') return (S.meeting.presenter === a.id ? '📢 업무 분장 발표 중' : '회의 참석 중') + (t ? ' · ' + truncate(t.title, 20) : '');
    if (st === 'handoff') return '결과물 전달 중 → ' + (R.handoffTo ? getAgent(R.handoffTo).name : '');
    if (st === 'offduty') return (a.id === 'gpt' ? '무료 한도 소진 · 퇴근' : '퇴근') + (t ? ' · 대체 배정 대기: ' + truncate(t.title, 14) : ' · 대체 AI 투입 가능');
    if (st === 'resting') {
      if (R.idleMode === 'visit' && R.visitTo) return (R.visitLine || '동료와 짧은 대화') + ' → ' + getAgent(R.visitTo).name;
      return (REST_LINE[R.restSpot] || '휴식 중') + (t && t.status === 'queued' ? ' · 대기: ' + truncate(t.title, 16) : '');
    }
    if (st === 'sleeping') return '대기 중 · 졸고 있음' + (t ? ' · 대기: ' + truncate(t.title, 16) : '');
    return '다음 업무 대기 중';
  }
  function updateWorkBoard() {
    AGENTS.forEach((a) => {
      const w = els.wbEls && els.wbEls[a.id];
      if (!w) return;
      const st = agentStatus(a);
      const t = activeTask(a);
      w.root.className = 'wb-card' + (document.body.classList.contains('panel-open') && S.selectedId === a.id ? ' is-selected' : '');
      w.st.className = 'wb-st s-' + st;
      if (w._st !== st) { w._st = st; w.st.textContent = STATUS_LABEL[st]; }
      const tx = wbTaskText(a, st, t);
      if (w._tx !== tx) { w._tx = tx; w.task.textContent = tx; }
      const pct = st === 'working' && t ? Math.round(t.progress) : st === 'review' ? 100 : st === 'done' ? 100 : null;
      const ic = st === 'review' ? '!' : st === 'reporting' ? '📤' : st === 'assign' ? '📨' : st === 'meeting' ? '💬' : st === 'handoff' ? '📄' : st === 'resting' ? '☕' : st === 'sleeping' ? '💤' : st === 'offduty' ? '🏠' : st === 'done' ? '✓' : '·';
      const pctTxt = pct != null ? pct + '%' : ic;
      if (w._pct !== pctTxt) { w._pct = pctTxt; w.pct.textContent = pctTxt; w.pct.classList.toggle('ic', pct == null); }
      const wv = pct != null ? pct : 0;
      if (w._w !== wv) { w._w = wv; w.prog.style.width = wv + '%'; }
      // 진도 보고 필수 배지
      const req = !!(t && t.require_progress_report !== false && (st === 'working' || st === 'review' || st === 'reporting' || st === 'assign'));
      if (w._req !== req) { w._req = req; w.req.hidden = !req; if (req) w.req.textContent = '진도✓'; }
      if (req) {
        const age = now() - (t.last_report_at || t.createdAt || now());
        const wait = age > 20000;
        const label = wait ? '보고대기' : '진도✓';
        if (w._reqL !== label) { w._reqL = label; w.req.textContent = label; w.req.classList.toggle('wait', wait); }
        const tip = '공용 워크보드 실시간 진도 등록 필수 · 마지막 보고 ' + Math.max(0, Math.round(age / 1000)) + '초 전';
        if (w._reqTip !== tip) { w._reqTip = tip; w.req.title = tip; }
      }
      w.root.setAttribute('aria-label', a.name + ' · ' + STATUS_LABEL[st] + ' · ' + tx);
    });
  }

  /* ---------- 산출물 미리보기 ---------- */
  function previewHTML(art) {
    switch (art.type) {
      case 'doc': return '<div class="pv-doc"><i></i><i></i><i></i><i></i></div>';
      case 'data': {
        const h = hashNum(art.id);
        const bars = Array.from({ length: 6 }, (_, i) => '<i style="height:' + (26 + ((h >> (i * 3)) % 70)) + '%"></i>').join('');
        return '<div class="pv-bars">' + bars + '</div>';
      }
      case 'image': return '<div class="pv-banner">' + esc(art.caption || art.title).replace(/\n/g, '<br>') + '<small>에스원 북서울지사</small></div>';
      case 'audio': {
        const h = hashNum(art.id);
        const bars = Array.from({ length: 26 }, (_, i) => '<i style="height:' + (20 + ((h >> (i % 22)) % 78)) + '%"></i>').join('');
        return '<div class="pv-wave">' + bars + '</div>';
      }
      case 'code': return '<span>💻</span>';
      case 'link': return '<span>🔗</span>';
      default: return '';
    }
  }
  function artifactCardHTML(art, opts) {
    const ag = getAgent(art.agentId) || AGENTS[0];
    return '<article class="artifact kind-' + art.type + '" style="--c:' + ag.c + '">' +
      '<div class="art-prev">' + previewHTML(art) + '</div>' +
      '<div class="art-info">' +
        '<div class="art-meta"><span class="art-badge">' + TYPE_ICON[art.type] + ' ' + TYPE_LABEL[art.type] + '</span><time>' + timeAgo(art.createdAt) + '</time></div>' +
        '<h4>' + esc(art.title) + '</h4>' +
        '<p>' + esc(art.summary || '') + '</p>' +
        '<div class="art-owner"><span>' + esc(ag.name) + '</span>' +
          (opts && opts.gotoBtn ? '<button class="art-link" type="button" data-goto-agent="' + ag.id + '">직원 보기</button>' : '') +
        '</div>' +
      '</div>' +
    '</article>';
  }

  /* ---------- AI별 업무지시 윈도우 ---------- */
  function panelKey(a) {
    const R = RT[a.id];
    const t = activeTask(a);
    const assigned = S.tasks.filter((x) => x.assignee === a.id);
    const arts = t ? S.artifacts.filter((x) => x.taskId === t.id).map((x) => x.id).join(',') : '';
    return [a.id, agentStatus(a), R.override || '-', t ? t.id + t.status + t.logs.length + (t.dispatch_status || '') + (t.fallback ? 'F' + t.fallback.reason : '') + (t.fallback_offer ? 'O' : '') : '-', arts, assigned.map((x) => x.id + x.status).join(','), S.artifacts.length, S.meeting.presenter || '-', S.assignMode, isOffDuty(a.id) ? 'off' : 'on'].join('|');
  }
  const DS_LABEL = {
    bridge_pending: '워크보드 등록 완료 · 외부 브리지 미연결(지시서 복사 또는 webhook 연결 시 실제 전달)',
    dispatched: '웹훅 전달 완료 · 워크보드 실시간 진도 등록 필수',
    failed: '전달 실패 · 수동 복사 가능(지시서 복사)'
  };
  function panelBodyHTML(a) {
    const R = RT[a.id];
    const st = agentStatus(a);
    const t = activeTask(a);
    const assigned = S.tasks.filter((x) => x.assignee === a.id);
    const queued = assigned.filter((x) => x.status === 'queued' && (!t || x.id !== t.id)).sort((x, y) => x.createdAt - y.createdAt);
    const doneList = assigned.filter((x) => x.status === 'done').sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0));
    const arts = t ? S.artifacts.filter((x) => x.taskId === t.id) : [];
    const ch = CHANNELS[a.id];
    const styleVars = '--c:' + a.c + ';--c1:' + a.c1;
    let html = '';

    html += '<div class="panel-head">' +
      '<div class="panel-avatar" style="' + styleVars + '">' + charSVG(a) + '<span class="pa-ai">' + aiIcon(a.id) + '</span></div>' +
      '<div class="panel-id">' +
        '<div class="panel-role">' + esc(a.role) + ' · ' + esc(a.dept) + ' · AI ' + esc(a.aiLabel) + '</div>' +
        '<div class="panel-name"><span class="name-txt">' + esc(a.name) + '</span> <span class="status-pill st-' + st + '">' + STATUS_LABEL[st] + '</span></div>' +
        '<div class="panel-meta">🔌 ' + esc(a.integration) + ' · 📡 ' + esc(ch.detail) + '</div>' +
        (a.badge ? '<div class="panel-meta"><span class="free-badge">🪙 ' + esc(a.badge) + '</span></div>' : '') +
      '</div>' +
    '</div>';
    html += '<p class="panel-desc">' + esc(a.desc) + '</p>';

    if (st === 'resting' || st === 'sleeping' || st === 'meeting' || st === 'offduty') {
      const label = st === 'meeting' ? '회의 중' : st === 'resting' ? '휴식 중' : st === 'offduty' ? '퇴근 · 한도소진' : '졸고 있음';
      const sub = st === 'meeting' ? (S.meeting.presenter === a.id ? '회의실 스크린 앞에서 발표 중입니다.' : '회의실 테이블에 앉아 참석 중입니다.')
        : st === 'resting' ? (REST_LINE[R.restSpot] || '잠깐 쉬는 중') + ' — 자리에서 쉬고 있습니다.'
        : st === 'offduty' ? (a.id === 'gpt' ? 'ChatGPT 무료 한도를 다 써서 퇴근했습니다.' : '퇴근 중입니다.') + ' 지금 보낸 업무는 대체 AI(백업)로 투입되거나, 아래 출근 버튼으로 다시 깨울 수 있습니다.'
        : '책상에 엎드려 꾸벅 졸고 있습니다.';
      html += '<div class="panel-section" style="' + styleVars + '">' +
        '<div class="sec-label">현재 상태 <span class="hint">대기 중 · ' + label + '</span></div>' +
        '<h3 class="task-title">' + (t ? esc(t.title) : '배정된 업무 없음 · ' + label) + '</h3>' +
        '<p class="task-desc">' + esc(sub) + (st === 'offduty' ? '' : ' 아래 명령을 보내면 바로 깨어나 책상으로 달려갑니다!') + '</p>' +
      '</div>';
    } else if (t) {
      const parent = t.parentId ? getTask(t.parentId) : null;
      const parentAg = parent ? getAgent(parent.assignee) : null;
      const ds = t.dispatch_status || 'bridge_pending';
      html += '<div class="panel-section" style="' + styleVars + '">' +
        '<div class="sec-label">지금 하는 일' + (parentAg ? ' <span class="hint">🔗 선행: ' + esc(parentAg.name) + '</span>' : '') + '</div>' +
        '<h3 class="task-title">' + esc(t.title) + '</h3>' +
        '<p class="task-desc">' + esc(t.desc || '') + '</p>' +
        (st === 'working' || st === 'review' || st === 'reporting'
          ? '<div class="progress-row"><div class="progress-big"><i data-live-fill="' + t.id + '" style="width:' + Math.round(t.progress) + '%"></i></div><b data-live-pct="' + t.id + '">' + Math.round(t.progress) + '%</b></div>'
          : '<div class="progress-row"><div class="progress-big"><i style="width:' + Math.round(t.progress || 0) + '%"></i></div><b>' + Math.round(t.progress || 0) + '%</b></div>') +
        '<div class="task-meta">' +
          '<span>⏱ 경과 <b data-elapsed="' + t.id + '">' + elapsedText(t) + '</b></span>' +
          '<span>📌 ' + (t.status === 'queued' ? (st === 'assign' ? '지시 중' : '선행 대기') : TASK_STATUS_LABEL[t.status]) + '</span>' +
          (t.status === 'review' ? '<span>🤖 자동 검수까지 <b data-countdown="' + t.id + '">' + Math.max(0, Math.ceil((REVIEW_MS - (Date.now() - (t.reviewSince || Date.now()))) / 1000)) + '초</b></span>' : '') +
          (t.status === 'working' ? '<span>🎯 예상 완료 <b>약 ' + Math.max(1, Math.ceil((100 - t.progress) / (a.rate || 0.4))) + '초</b> 후</span>' : '') +
        '</div>' +
        '<div class="dispatch-line"><span class="ds-badge ds-' + ds + '">' + (ds === 'dispatched' ? '전달 완료' : ds === 'failed' ? '전달 실패' : '브리지 대기') + '</span>' +
          '<span>' + esc(DS_LABEL[ds] || '') + '</span>' +
          '<button class="btn-copy" type="button" data-act="copy-packet" data-task="' + t.id + '">📋 지시서 복사</button>' +
        '</div>' +
        '<div class="task-meta"><span>🧾 진도 보고 필수 · 마지막 보고 <b data-last-report="' + t.id + '">' + (t.last_report_at ? timeAgo(t.last_report_at) : '없음') + '</b></span></div>' +
        (t.fallback ? '<div class="fallback-note">⚠ 원 담당 ' + esc(getAgent(t.fallback.from).name) + ' 대신 <b>' + esc(getAgent(t.fallback.to).name) + '</b> 투입 (' + esc(t.fallback.reason) + ')</div>' : '') +
        (st === 'offduty'
          ? '<div class="fallback-bar"><span>🏠 ' + esc(a.name) + ' 퇴근 중 — <b>' + esc(getAgent(pickBackup(a.id, t.id) || 'pickle').name) + '</b>에게 대체 투입할 수 있어요.</span>' +
            '<button type="button" data-act="fallback-offduty" data-task="' + t.id + '">대체 AI 즉시 투입</button></div>'
          : (t.fallback_offer && t.status !== 'done'
            ? '<div class="fallback-bar"><span>⚠ 원 담당 ' + esc(a.name) + ' 과부하(' + activeCount(a.id, t.id) + '건 진행 중) — <b>대신 ' + esc(getAgent(t.fallback_offer.to).name) + ' 투입?</b></span>' +
              '<button type="button" data-act="apply-fallback" data-task="' + t.id + '">대체 AI 즉시 투입</button></div>'
            : '')) +
      '</div>';
    } else if (doneList.length) {
      const d = doneList[0];
      const darts = S.artifacts.filter((x) => x.taskId === d.id);
      html += '<div class="panel-section" style="' + styleVars + '">' +
        '<div class="sec-label">마지막 완료 업무</div>' +
        '<h3 class="task-title">' + esc(d.title) + '</h3>' +
        '<p class="task-desc">' + esc(d.desc || '') + '</p>' +
        '<div class="task-meta"><span>⏱ 소요 <b>' + elapsedText(d) + '</b></span><span>✅ ' + (d.doneAt ? timeAgo(d.doneAt) : '') + ' 완료</span></div>' +
      '</div>';
      if (darts.length) html += '<div class="panel-section"><div class="sec-label">완료 결과물</div><div class="art-list">' + darts.map((x) => artifactCardHTML(x)).join('') + '</div></div>';
    } else {
      html += '<div class="panel-section"><div class="sec-label">지금 하는 일</div><div class="empty-box">지금 맡은 업무가 없습니다.<br>아래 <b>명령</b>을 입력하면 이 직원에게 바로 배정됩니다.</div></div>';
    }

    if (t && t.status === 'review') {
      html += '<div class="review-actions">' +
        '<button class="btn-approve" type="button" data-act="approve" data-task="' + t.id + '">✓ 검수 승인하고 완료</button>' +
        '<button class="btn-reject" type="button" data-act="reject" data-task="' + t.id + '">↺ 반려</button>' +
      '</div>';
    }

    // === AI별 전용 업무지시 윈도우 ===
    const draft = panelDraft[a.id] || '';
    const modes = [['auto', '자동(연출)'], ['visit', '🏃 찾아가기'], ['summon', '📞 불러서'], ['urgent', '⚡ 급하게(대체)']];
    html += '<form class="cw-cmd" data-agent="' + a.id + '" autocomplete="off">' +
      '<div class="cw-cmd-label"><span class="k">업무지시</span> ' + esc(a.name) + ' 전용 윈도우' + (st === 'sleeping' || st === 'resting' ? ' <span class="hint">— 보내면 바로 깨워요!</span>' : '') + '</div>' +
      '<div class="cw-dispatch">' +
        '<div class="cw-ch"><b>📡 ' + esc(ch.name) + '</b><span class="cw-ch-k">' + esc(ch.detail) + '</span></div>' +
        '<input class="cw-webhook" data-webhook="' + a.id + '" type="url" placeholder="webhook URL (선택) — ' + esc(ch.ph) + '" value="' + esc((S.webhooks && S.webhooks[a.id]) || '') + '" aria-label="' + esc(a.name) + ' webhook URL">' +
        '<label class="cw-req"><input type="checkbox" checked disabled> <span>공용 워크보드 실시간 진도 등록 필수 <em>(착수 · 25/50/75% · 완료 보고)</em></span><i class="req-badge">필수</i></label>' +
      '</div>' +
      '<div class="cw-modes"><span>지시 방식</span>' +
        modes.map(([m, label]) => '<button class="mode-chip' + (S.assignMode === m ? ' on' : '') + '" type="button" data-mode="' + m + '">' + label + '</button>').join('') +
      '</div>' +
      '<textarea id="agentCmdInput" name="cmd" rows="2" placeholder="예: ' + esc((AGENT_CHIPS[a.id] || ['업무를 지시해 보세요'])[0]) + '" aria-label="' + esc(a.name) + '에게 보낼 명령">' + esc(draft) + '</textarea>' +
      '<div class="cw-cmd-row">' +
        '<button class="btn-run" type="submit">⚡ 명령 보내기</button>' +
        (st === 'sleeping' || st === 'resting' || st === 'meeting' || st === 'done' || st === 'reporting' ? '<button class="btn-wake" type="button" data-act="wake">🪑 복귀</button>' : '') +
      '</div>' +
      '<div class="cw-chips">' + (AGENT_CHIPS[a.id] || []).map((c) => '<button class="chip" type="button" data-fill="' + esc(c) + '">' + esc(c) + '</button>').join('') + '</div>' +
    '</form>';

    html += '<div class="panel-actions">' +
      '<button class="act-btn act-meet' + (R.override === 'meeting' ? ' is-on' : '') + '" type="button" data-act="' + (R.override === 'meeting' ? 'dismiss' : 'summon') + '">' + (R.override === 'meeting' ? '↩ 회의실에서 복귀' : '🏢 회의실로 소집') + '</button>' +
      '<button class="act-btn act-rest' + (R.override === 'rest' ? ' is-on' : '') + '" type="button" data-act="rest">' + (R.override === 'rest' ? '↩ 복귀' : '☕ 휴식 보내기') + '</button>' +
      '<button class="act-btn act-sleep' + (R.override === 'sleep' ? ' is-on' : '') + '" type="button" data-act="sleep">' + (R.override === 'sleep' ? '↩ 깨우기' : '😴 졸기') + '</button>' +
      '<button class="act-btn act-off' + (isOffDuty(a.id) ? ' is-on' : '') + '" type="button" data-act="offduty">' + (isOffDuty(a.id) ? '🟢 출근시키기' : (a.id === 'gpt' ? '🪫 무료 한도 소진 · 퇴근' : '🏠 퇴근(대체)')) + '</button>' +
    '</div>';

    if (t && t.status !== 'done') {
      html += '<div class="panel-section"><div class="sec-label">재배당 <span class="hint">누르면 즉시 담당이 이동합니다</span></div>' +
        '<div class="reassign-grid">' +
        AGENTS.filter((x) => x.id !== a.id).map((x) => {
          const xs = agentStatus(x);
          const off = isOffDuty(x.id);
          const busy = !off && isBusy(x.id, t.id);
          const mark = off ? '퇴근' : busy ? '과부하' : STATUS_SHORT[xs];
          const bk = (off || busy) ? pickBackup(x.id, t.id, [a.id]) : null;
          return '<button class="re-btn' + (busy ? ' is-busy' : '') + (off ? ' is-off' : '') + '" type="button" data-to="' + x.id + '" data-task="' + t.id + '" style="--rc:' + x.c + '" title="' + esc(x.name) + (busy ? ' 과부하' : off ? ' 퇴근' : '') + (bk ? ' — 대신 ' + esc(getAgent(bk).name) + ' 투입' : '') + '에게 재배당">' +
            charSVG(x) + '<span>' + esc(x.name.replace(/ (실장|대리|사원|과장|주임)$/, '')) + '</span><small>' + mark + '</small>' +
          '</button>';
        }).join('') +
        '</div></div>';
    }

    if (t) {
      const logs = (t.logs || []).slice().sort((x, y) => y.t - x.t);
      html += '<div class="panel-section"><div class="sec-label">진행 로그 <span class="hint">' + logs.length + '건</span></div>' +
        '<ol class="tl">' + logs.map((l) => {
          const ag = getAgent(l.who) || getAgent('pickle');
          return '<li style="--c-dot:' + ag.c + '"><div class="tl-head"><b style="color:' + ag.c + '">' + esc(ag.name) + '</b><time>' + hhmm(l.t) + '</time></div>' + esc(l.text) + '</li>';
        }).join('') + '</ol></div>';
      html += '<div class="panel-section"><div class="sec-label">결과물 미리보기</div>' +
        (arts.length ? '<div class="art-list">' + arts.map((x) => artifactCardHTML(x)).join('') + '</div>'
          : '<div class="empty-box">아직 산출물이 없습니다.<br>' + (t.status === 'review' ? '검수 승인 후 작업공간 보드에 자동 공유됩니다.' : '완료되면 작업공간 보드에 자동 공유됩니다.') + '</div>') +
      '</div>';
    }
    if (queued.length) {
      html += '<div class="panel-section"><div class="sec-label">다음 대기 업무</div><ul class="queue-list">' +
        queued.map((x) => {
          const p = x.parentId ? getTask(x.parentId) : null;
          const waiting = p && p.status !== 'done';
          return '<li><span class="q-dot" style="background:' + a.c + '"></span><span>' + esc(x.title) + '</span><em>' + (waiting ? '선행 대기' : '곧 시작') + '</em></li>';
        }).join('') + '</ul></div>';
    }
    return html;
  }

  // 업무지시 윈도우 안의 입력칸(명령 textarea · webhook URL input)에 포커스가 있는지
  function panelFieldFocused() {
    const ae = document.activeElement;
    return !!(ae && els.panel && els.panel.contains(ae) && (ae.tagName === 'TEXTAREA' || ae.tagName === 'INPUT'));
  }
  // 입력 중에는 innerHTML을 다시 그리지 않고 변하는 값(상태 배지 · 지시 방식 칩)만 DOM을 직접 패치
  function updatePanelLive(a) {
    if (!els.panel) return;
    const st = agentStatus(a);
    const pill = $('.panel-name .status-pill', els.panel);
    if (pill && pill._st !== st) {
      pill._st = st;
      pill.className = 'status-pill st-' + st;
      pill.textContent = STATUS_LABEL[st];
    }
    $$('.cw-modes [data-mode]', els.panel).forEach((btn) => {
      const on = btn.dataset.mode === (S.assignMode || 'auto');
      if (btn.classList.contains('on') !== on) btn.classList.toggle('on', on);
    });
  }

  function renderPanel(force) {
    if (!document.body.classList.contains('panel-open')) {
      if (els.panel.innerHTML) els.panel.innerHTML = '';
      lastPanelKey = '';
      pendingRebuild = false;
      return;
    }
    const a = getAgent(S.selectedId) || getAgent('pickle');
    const key = panelKey(a);
    // 입력칸에 포커스가 있는 동안은 강제 렌더(자율 틱의 render(structural) · 원격 동기화의 render(true))라도
    // innerHTML 전체 재렌더를 절대 하지 않는다 — 포커스 · IME 한글 조합 · 커서 · 입력 텍스트 보존
    if (panelFieldFocused()) {
      pendingRebuild = true;
      updatePanelLive(a);
      return;
    }
    if (!force && key === lastPanelKey) return;
    pendingRebuild = false;
    lastPanelKey = key;
    const prev = $('.cw-scroll', els.panel);
    const prevScroll = prev ? prev.scrollTop : 0;
    els.panel.style.setProperty('--c', a.c);
    els.panel.style.setProperty('--c1', a.c1);
    els.panel.innerHTML =
      '<div class="cw-bar" style="--c:' + a.c + ';--c1:' + a.c1 + '">' +
        '<span class="cw-dots" aria-hidden="true"><i></i><i></i><i></i></span>' +
        '<span class="cw-title">업무지시 윈도우 · ' + esc(a.name) + '</span>' +
        '<button class="cw-close" type="button" data-close aria-label="닫기">✕</button>' +
      '</div>' +
      '<div class="cw-scroll">' + panelBodyHTML(a) + '</div>';
    const sc = $('.cw-scroll', els.panel);
    if (sc) sc.scrollTop = prevScroll;
  }

  /* ---------- 공용 작업공간 탭 ---------- */
  function buildChains() {
    const byParent = {};
    S.tasks.forEach((t) => { if (t.parentId) (byParent[t.parentId] = byParent[t.parentId] || []).push(t); });
    const chains = [];
    S.tasks.forEach((t) => {
      if (t.parentId || !byParent[t.id]) return;
      const chain = [t];
      const walk = (p) => (byParent[p.id] || []).sort((a, b) => a.createdAt - b.createdAt).forEach((c) => { chain.push(c); walk(c); });
      walk(t);
      chains.push(chain);
    });
    return chains;
  }
  function chainStepHTML(t) {
    const ag = getAgent(t.assignee);
    const label = t.status === 'working'
      ? '<span class="cs-st" data-chain-pct="' + t.id + '">' + Math.round(t.progress) + '%</span>'
      : '<span class="cs-st">' + (t.status === 'review' ? '검수 대기' : t.status === 'done' ? '완료' : '선행 대기') + '</span>';
    return '<div class="chain-step st-' + t.status + '" style="--c:' + ag.c + '">' +
      '<span class="cs-ic">' + charSVG(ag) + '</span>' +
      '<div class="cs-body"><b>' + esc(ag.name) + '</b><span class="cs-t">' + esc(t.title) + '</span></div>' +
      label +
    '</div>';
  }
  function evHTML(e) {
    const ag = getAgent(e.agentId) || getAgent('pickle');
    return '<li class="ev-item ev-' + e.kind + '"><span class="ev-ic">' + (EV_ICON[e.kind] || '•') + '</span>' +
      '<div class="ev-body"><b>' + esc(ag.name) + '</b> ' + esc(e.text) +
      '<span class="ev-time">' + hhmm(e.t) + ' · ' + timeAgo(e.t) + '</span></div></li>';
  }
  function renderWorkspace(force) {
    const key = [
      S.artifacts.length, S.artifacts.map((a) => a.id).join(','),
      S.tasks.map((t) => t.id + t.status + t.assignee + Math.round(t.progress / 10)).join(','),
      S.events.length, S.events[0] ? S.events[0].id : ''
    ].join('|');
    if (!force && key === lastWsKey) return;
    lastWsKey = key;
    const chains = buildChains();
    els.ws.innerHTML =
      '<div class="ws-grid">' +
        '<div class="ws-main">' +
          '<section class="ws-section">' +
            '<h2>📎 공유 산출물 보드 <span class="count">' + S.artifacts.length + '</span></h2>' +
            (S.artifacts.length
              ? '<div class="artifact-grid">' + S.artifacts.map((a) => artifactCardHTML(a, { gotoBtn: true })).join('') + '</div>'
              : '<div class="empty-box">아직 공유된 산출물이 없습니다. 업무가 완료되면 이곳에 자동으로 올라옵니다.</div>') +
          '</section>' +
          '<section class="ws-section">' +
            '<h2>🔗 협업 체인 <span class="count">' + chains.length + '</span></h2>' +
            '<p class="ws-note">선행 업무가 끝나면 담당 직원이 서류를 들고 후행 직원에게 직접 걸어가 전달합니다. 공용 워크보드(workboard.html)에서도 같은 내용을 실시간으로 볼 수 있어요.</p>' +
            (chains.length
              ? chains.map((chain) => '<div class="chain">' + chain.map(chainStepHTML).join('<span class="chain-arrow" aria-hidden="true">➜</span>') + '</div>').join('')
              : '<div class="empty-box">협업 체인이 없습니다. 명령창에 “노원구 아파트 입찰 자료 만들어서 디자인까지”처럼 두 부서 이상이 걸린 업무를 지시하면 자동으로 만들어집니다.</div>') +
          '</section>' +
        '</div>' +
        '<aside class="ws-side">' +
          '<h2>🕒 전체 타임라인</h2>' +
          '<ol class="ev-list">' + (S.events.length ? S.events.map(evHTML).join('') : '<li class="ev-item">아직 기록이 없습니다</li>') + '</ol>' +
        '</aside>' +
      '</div>';
  }

  function updateLive() {
    if (!els.panel) return;
    $$('[data-elapsed]', els.panel).forEach((el) => {
      const t = getTask(el.dataset.elapsed);
      if (t) { const s = elapsedText(t); if (el.textContent !== s) el.textContent = s; }
    });
    $$('[data-live-fill]', els.panel).forEach((el) => {
      const t = getTask(el.dataset.liveFill);
      if (t) el.style.width = Math.round(t.progress) + '%';
    });
    $$('[data-live-pct]', els.panel).forEach((el) => {
      const t = getTask(el.dataset.livePct);
      if (t) el.textContent = Math.round(t.progress) + '%';
    });
    $$('[data-countdown]', els.panel).forEach((el) => {
      const t = getTask(el.dataset.countdown);
      if (t && t.status === 'review') el.textContent = Math.max(0, Math.ceil((REVIEW_MS - (Date.now() - (t.reviewSince || Date.now()))) / 1000)) + '초';
    });
    $$('[data-last-report]', els.panel).forEach((el) => {
      const t = getTask(el.dataset.lastReport);
      const s = t && t.last_report_at ? timeAgo(t.last_report_at) : '없음';
      if (el.textContent !== s) el.textContent = s;
    });
    $$('[data-chain-pct]', els.ws).forEach((el) => {
      const t = getTask(el.dataset.chainPct);
      if (t && t.status === 'working') el.textContent = Math.round(t.progress) + '%';
    });
  }

  function render(force) {
    renderAgents();
    updateStats();
    renderAutoBtn();
    updateWorkBoard();
    renderSlide();
    renderPanel(force === true);
    if (S.tab === 'workspace') renderWorkspace(force === true);
    updateLive();
    if (document.body.classList.contains('chat-open')) maybeRenderChat();
  }

  /* ============ 12b. 공통 명령창 — 사내 단톡방 (호출 · 오더 · 진도 보고 · 피클 실장 동석) ============ */
  const CHAT_TARGETS = [
    { id: 'everyone', label: '@전체' }, { id: 'pickle', label: '@피클' }, { id: 'claude', label: '@클로드' },
    { id: 'gemini', label: '@재미나이' }, { id: 'gpt', label: '@GPT' }, { id: 'muse', label: '@뮤즈' }, { id: 'bird', label: '@버드' },
    { id: 'all', label: '@에이닷올' }
  ];
  const MENTION_MAP = {
    '피클': 'pickle', '실장': 'pickle', 'pickle': 'pickle', '피클실장': 'pickle',
    '클로드': 'claude', 'claude': 'claude',
    '재미나이': 'gemini', '제미나이': 'gemini', 'gemini': 'gemini',
    'gpt': 'gpt', '지피티': 'gpt', '알바': 'gpt',
    '뮤즈': 'muse', 'muse': 'muse',
    '버드': 'bird', 'bird': 'bird',
    '에이닷올': 'all', '에이닷': 'all', 'all': 'all', 'a.ll': 'all', 'a.all': 'all', '에이닷올주임': 'all',
    '전체': 'everyone', '모두': 'everyone', '다들': 'everyone', '전원': 'everyone', '전체보고': 'everyone'
  };
  const CHAT_QUICK = [
    { t: 'order', text: '@클로드 야구게임 UI 확인해서 수정해' },
    { t: 'report', text: '@뮤즈 일 어디까지 됐어?' },
    { t: 'report', text: '@전체 보고' },
    { t: 'order', text: '@에이닷올 거래처 전화 대신 걸어줘' },
    { t: 'order', text: '@재미나이 노원구 입찰공고 문서 정리해' },
    { t: 'order', text: '@버드 미읽음 메일 정리해' },
    { t: 'report', text: '@버드 진도 보고' }
  ];
  let chatTarget = 'everyone';
  let chatPresent = true;
  let chatMode = 'indirect';   // 'direct' = 해당 AI webhook 직접 POST · 'indirect' = 피클 실장 경유 브리지 패킷
  let lastChatKey = '';

  function chatPush(from, to, text, kind, taskId) {
    S.chat = Array.isArray(S.chat) ? S.chat : [];
    S.chat.push({ id: uid('msg'), t: now(), from, to: to || 'everyone', text, kind: kind || 'reply', taskId: taskId || null });
    if (S.chat.length > 80) S.chat.splice(0, S.chat.length - 80);
  }
  function chatParseTarget(text) {
    const m = /^\s*@\s*([^\s,]+)\s*/.exec(text || '');
    if (m) {
      const key = m[1].replace(/[!?.,~]/g, '');
      const id = MENTION_MAP[key] || MENTION_MAP[key.toLowerCase()];
      if (id) return { id, text: text.slice(m[0].length).trim() };
    }
    return { id: null, text: (text || '').trim() };
  }
  function chatIsReportIntent(text) {
    const t = String(text || '').replace(/보고서|보고용|보고할|보고서류/g, ' ');
    return /보고|어디까지|얼마나\s*(됐|했|왔|되)|진행\s*(상황|률|률은|도|됐)|진도|상태\s*(어때|알려|보고|는)|현황|됐어\s*[?？]|끝났|마무리\s*(됐|되었)|어떻게\s*(됐|되)|어느\s*정도/.test(t);
  }
  function chatMsgHTML(m) {
    const isUser = m.from === 'user';
    const ag = isUser ? null : getAgent(m.from);
    const color = isUser ? '#4f46e5' : (ag ? ag.c : '#64748b');
    const name = isUser ? '지사장님' : (ag ? ag.name : '시스템');
    const role = ag ? (ag.role + ' · ' + ag.dept) : '';
    const toAg = getAgent(m.to);
    const toLabel = m.to === 'everyone' ? '@전체' : (toAg ? '@' + toAg.name.replace(/ (실장|대리|사원|과장|주임)$/, '') : '');
    const tag = m.kind === 'present' ? '<span class="chat-tag present">🤝 동석</span>'
      : m.kind === 'report' ? '<span class="chat-tag report">📊 진도 보고</span>'
      : m.kind === 'order' ? '<span class="chat-tag order">📨 오더</span>' : '';
    let deliver = '';
    if (m.taskId) {
      const tk = getTask(m.taskId);
      if (tk) {
        const dmode = tk.dispatch_mode || 'indirect';
        const ds = tk.dispatch_status || 'bridge_pending';
        const modeLabel = dmode === 'direct' ? '⚡ 직접 webhook' : '🧭 간접(피클 실장 브리지)';
        const dsLabel = ds === 'dispatched' ? '전달 완료' : ds === 'failed' ? '전달 실패 · 지시서 복사 필요' : 'bridge_pending · 브리지 대기';
        deliver = '<div class="chat-deliver">' +
          '<span class="chat-badge ' + dmode + '">' + modeLabel + '</span>' +
          '<span class="chat-ds ds-' + ds + '">' + dsLabel + '</span>' +
          '<button type="button" class="chat-copy" data-copy-chat="' + tk.id + '">📋 지시서 복사</button>' +
        '</div>';
      }
    }
    return '<div class="chat-msg' + (isUser ? ' me' : '') + (m.kind === 'present' ? ' present' : '') + '" style="--c:' + color + '">' +
      '<div class="chat-line">' +
        (isUser ? '' : '<span class="chat-av" aria-hidden="true">' + aiIcon(m.from) + '</span>') +
        '<div class="chat-body">' +
          '<div class="chat-who"><b>' + esc(name) + '</b>' + (role ? '<span class="chat-role">' + esc(role) + '</span>' : '') + (!isUser && m.kind !== 'present' && toLabel ? '<span>→ ' + esc(toLabel) + '</span>' : '') + tag + '<time>' + hhmm(m.t) + '</time></div>' +
          '<div class="chat-txt">' + esc(m.text) + '</div>' +
          deliver +
        '</div>' +
      '</div>' +
    '</div>';
  }
  const CHAT_EMPTY_HTML = '💬 사내 단톡방 — 누구든 불러서 오더를 내리거나 진도를 물어보세요.<br>예: “@클로드 야구게임 UI 확인해서 수정해” · “@뮤즈 일 어디까지 됐어?”<br>수신자를 고르고 <b>🤝 피클 실장 동석</b>을 켜면 실장이 사전 브리핑·리스크·후속 조치를 덧붙입니다.<br>오더는 <b>직접 webhook</b> 또는 <b>간접(피클 실장 브리지)</b> 패킷으로 실제 전달됩니다.';

  // 수신자 칩 · 전달 방식 · 빠른 예시는 한 번만 만들고, 이후에는 활성 클래스만 토글한다 (입력칸 영역은 절대 재생성 금지)
  function buildChatStatic() {
    if (els.chatRecip && !els.chatRecip.dataset.built) {
      els.chatRecip.innerHTML = CHAT_TARGETS.map((c) => {
        const ag = getAgent(c.id);
        const col = c.id === 'everyone' ? '#4f46e5' : (ag ? ag.c : '#4f46e5');
        return '<button type="button" class="chat-chip' + (chatTarget === c.id ? ' on' : '') + '" data-chat-target="' + c.id + '" style="--c:' + col + '">' + c.label + '</button>';
      }).join('');
      els.chatRecip.dataset.built = '1';
    }
    if (els.chatModeRow && !els.chatModeRow.dataset.built) {
      els.chatModeRow.innerHTML = '<span class="cm-label">전달</span>' +
        '<button type="button" class="chat-mode' + (chatMode === 'direct' ? ' on' : '') + '" data-chat-mode="direct" title="해당 AI webhook으로 지시 패킷을 직접 POST">⚡ 직접 webhook</button>' +
        '<button type="button" class="chat-mode' + (chatMode === 'indirect' ? ' on' : '') + '" data-chat-mode="indirect" title="피클 실장 경유 브리지 패킷(사전 브리핑 + 공용 워크보드 실시간 진도 등록 필수 포함)">🧭 간접(실장 브리지)</button>';
      els.chatModeRow.dataset.built = '1';
    }
    if (els.chatQuick && !els.chatQuick.dataset.built) {
      els.chatQuick.innerHTML = CHAT_QUICK.map((q) => '<button type="button" class="chat-q" data-chat-quick="' + esc(q.text) + '" data-chat-kind="' + q.t + '">' + esc(q.text) + '</button>').join('');
      els.chatQuick.dataset.built = '1';
    }
  }
  function chatMsgSig(m) {
    const tk = m.taskId ? getTask(m.taskId) : null;
    return m.id + '|' + (tk ? (tk.dispatch_mode || '') + '|' + (tk.dispatch_status || '') : '');
  }
  // 메시지 목록만 갱신 — 새 메시지는 append, 전달 배지가 바뀐 메시지만 다시 그린다. 입력칸(form)은 건드리지 않는다
  function renderChatLog(stick) {
    if (!els.chatLog) return;
    const list = Array.isArray(S.chat) ? S.chat : [];
    const sigs = list.map(chatMsgSig);
    const prev = els.chatLog._sigs || [];
    let keep = 0;
    while (keep < prev.length && keep < sigs.length && prev[keep] === sigs[keep]) keep++;
    if (!list.length) {
      if (!els.chatLog.querySelector('.chat-empty')) els.chatLog.innerHTML = '<div class="chat-empty">' + CHAT_EMPTY_HTML + '</div>';
      els.chatLog._sigs = [];
      return;
    }
    const em = els.chatLog.querySelector('.chat-empty');
    if (em) em.remove();
    const msgNodes = Array.from(els.chatLog.children).filter((n) => n.classList.contains('chat-msg'));
    if (msgNodes.length > keep) msgNodes.slice(keep).forEach((n) => n.remove());
    if (msgNodes.length < keep) keep = msgNodes.length;
    if (keep < list.length) {
      const tmp = document.createElement('div');
      const frag = document.createDocumentFragment();
      for (let i = keep; i < list.length; i++) {
        tmp.innerHTML = chatMsgHTML(list[i]);
        if (tmp.firstElementChild) frag.appendChild(tmp.firstElementChild);
      }
      els.chatLog.appendChild(frag);
    }
    els.chatLog._sigs = sigs;
    if (stick !== false) els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }
  function renderChat(stick) {
    if (!els.chatPanel) return;
    lastChatKey = chatKey();
    buildChatStatic();
    if (els.chatRecip) {
      $$('[data-chat-target]', els.chatRecip).forEach((b) => b.classList.toggle('on', b.dataset.chatTarget === chatTarget));
    }
    const canPres = chatTarget !== 'pickle' && chatTarget !== 'everyone';
    if (els.chatPickle) { els.chatPickle.disabled = !canPres; els.chatPickle.checked = canPres ? !!chatPresent : false; }
    if (els.chatPresRow) els.chatPresRow.classList.toggle('is-disabled', !canPres);
    if (els.chatModeRow) {
      $$('[data-chat-mode]', els.chatModeRow).forEach((b) => b.classList.toggle('on', b.dataset.chatMode === chatMode));
    }
    renderChatLog(stick);
    if (els.chatBtn) els.chatBtn.classList.toggle('is-open', document.body.classList.contains('chat-open'));
  }
  function chatKey() {
    const list = Array.isArray(S.chat) ? S.chat : [];
    const st = list.filter((m) => m.taskId).map((m) => {
      const t = getTask(m.taskId);
      return m.id + ':' + (t ? (t.dispatch_mode || '') + (t.dispatch_status || '') : '-');
    }).join(',');
    return [list.length, list.length ? list[list.length - 1].id : '', st, chatTarget, chatPresent ? 1 : 0, chatMode].join('|');
  }
  function maybeRenderChat() {
    if (!els.chatLog) return;
    const k = chatKey();
    if (k === lastChatKey) return;
    const stick = (els.chatLog.scrollHeight - els.chatLog.scrollTop - els.chatLog.clientHeight) < 90;
    renderChat(stick);
  }
  function chatSetTarget(id) {
    chatTarget = id;
    if (id !== 'pickle' && id !== 'everyone') chatPresent = true;
    renderChat();
  }
  function openChat() {
    if (document.body.classList.contains('panel-open')) closePanel();
    document.body.classList.add('chat-open');
    renderChat();
    if (els.chatLog) els.chatLog.scrollTop = els.chatLog.scrollHeight;
  }
  function closeChat() {
    document.body.classList.remove('chat-open');
    if (els.chatBtn) els.chatBtn.classList.remove('is-open');
  }
  function toggleChat() {
    if (document.body.classList.contains('chat-open')) closeChat(); else openChat();
  }

  /* ---------- 실제 AI 전달 파이프라인 (직접 webhook / 간접 피클 실장 브리지) ---------- */
  async function postPacket(t, url, label) {
    try {
      const ctrl = new AbortController();
      const to = setTimeout(() => ctrl.abort(), 4500);
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(t.dispatch_packet), signal: ctrl.signal });
      clearTimeout(to);
      if (res.ok) {
        t.dispatch_status = 'dispatched';
        pushEvent('assign', 'pickle', t.id, '단톡방 오더 — ' + label + '로 지시 패킷 전달 완료 (HTTP ' + res.status + ')');
      } else {
        t.dispatch_status = 'failed';
        pushEvent('assign', 'pickle', t.id, '단톡방 오더 — ' + label + ' 전달 실패(HTTP ' + res.status + ') · 지시서 복사 필요');
      }
    } catch (err) {
      t.dispatch_status = 'failed';
      pushEvent('assign', 'pickle', t.id, '단톡방 오더 — ' + label + ' 전달 실패 · 지시서 복사 필요');
    }
    save(); if (document.body.classList.contains('chat-open')) renderChat(true); render(true);
  }
  function sendDelivery(t, chainLabel, briefing) {
    const mode = chatMode === 'direct' ? 'direct' : 'indirect';
    t.dispatch_mode = mode;
    let pkt = t.dispatch_packet || buildDispatchPacket(t, chainLabel);
    if (mode === 'indirect') {
      // 피클 실장 경유 브리지 패킷 — 사전 브리핑 + 공용 워크보드 실시간 진도 등록 필수 요건 동봉
      pkt = Object.assign({}, pkt, {
        packet_version: 'sim-office-v1', delivery_mode: 'indirect',
        relay: {
          via: 'pickle', relay_name: '피클 실장 브리지',
          briefing: briefing || '',
          requirement: '공용 워크보드 실시간 진도 등록 필수 — 착수(0%) · 25/50/75% · 100% 완료 보고',
          followup: '완료 시 피클 실장 검수·승인 → 산출물 워크보드 공유 → 후행 업무 자동 핸드오프'
        }
      });
      pkt.instructions_ko = '[피클 실장 경유 간접 지시 — 사전 브리핑]\n' + (briefing || '') + '\n\n■ 공용 워크보드 실시간 진도 등록 필수 — 착수(0%) · 25/50/75% · 100% 완료 보고\n\n' + (pkt.instructions_ko || '');
      t.dispatch_packet = pkt;
      const url = (S.webhooks && S.webhooks.pickle) ? String(S.webhooks.pickle).trim() : '';
      if (!/^https?:\/\//i.test(url)) { t.dispatch_status = 'bridge_pending'; return; }
      return postPacket(t, url, '피클 실장 브리지');
    }
    t.dispatch_packet = pkt;
    const url = (S.webhooks && S.webhooks[t.assignee]) ? String(S.webhooks[t.assignee]).trim() : '';
    if (!/^https?:\/\//i.test(url)) { t.dispatch_status = 'bridge_pending'; return; }
    return postPacket(t, url, getAgent(t.assignee).name + ' webhook');
  }

  function chatOrder(target, text) {
    if (!text) { chatPush('pickle', 'user', '무슨 업무를 지시할지 한 줄 적어 주세요. 예: “@클로드 야구게임 UI 확인해서 수정해”', 'system'); renderChat(); save(); return; }
    const present = chatPresent && target !== 'pickle' && target !== 'everyone';
    const res = commandAssign(text, target === 'everyone' ? null : target, target === 'everyone' ? { assignMode: 'auto', skipDispatch: true } : { assignMode: present ? 'visit' : 'auto', huddle: present, skipDispatch: true });
    if (!res || !res.created || !res.created.length) { chatPush('pickle', 'user', '업무를 배정하지 못했습니다.', 'system'); renderChat(); return; }
    const head = res.created[0];
    const ag = getAgent(head.assignee);
    const cur = activeTask(ag);
    const briefing = '지사장님이 단톡방에서 직접 호출 — ' + ag.name + ' 현재 ' + (cur && cur.status === 'working' ? '“' + truncate(cur.title, 22) + '” ' + Math.round(cur.progress) + '% 진행 중' : '대기 중') + '. ' + (isBusy(head.assignee, head.id) ? '기존 업무와 겹쳐 우선순위 조정 필요.' : '바로 착수 가능.') + ' 완료 시 피클 실장 검수·승인 후 후속 업무 핸드오프.';
    // 실제 전달 — 직접 webhook 또는 간접(피클 실장 브리지) 패킷
    res.created.forEach((c) => sendDelivery(c, res.chainLabel, briefing));
    if (present) {
      chatPush('pickle', 'user', '🤝 동석 — 사전 브리핑: ' + ag.name + ' — 지금 ' + (cur && cur.status === 'working' ? '“' + truncate(cur.title, 22) + '” ' + Math.round(cur.progress) + '% 진행 중' : '대기 중') + '. 리스크: ' + (isBusy(head.assignee, head.id) ? '기존 업무와 겹쳐 우선순위 조정 필요' : '없음 — 바로 착수 가능') + '. 후속 조치: 완료되면 제가 검수·승인해서 산출물을 워크보드에 공유하겠습니다.', 'present');
    }
    if (res.created.length > 1) {
      chatPush(head.assignee, 'user', '네! “' + truncate(head.title, 26) + '” 받았습니다. 협업 체인 ' + res.chainLabel + ' 순서로 진행하고, 착수·25/50/75%·완료를 공용 워크보드에 실시간 등록할게요.', 'reply', head.id);
      res.created.slice(1).forEach((c) => {
        const ca = getAgent(c.assignee);
        chatPush(ca.id, 'user', '대기 — 선행 결과 받는 대로 “' + truncate(c.title, 24) + '” 이어받아 바로 착수하겠습니다.', 'reply', c.id);
      });
    } else {
      chatPush(ag.id, 'user', '네! “' + truncate(head.title, 26) + '” 받았습니다 — 바로 착수해서 공용 워크보드에 실시간 진도 등록할게요.' + (present ? ' 실장님 동석 확인!' : ''), 'reply', head.id);
    }
    renderChat(); save();
  }

  function chatAgentLine(a, t, st) {
    const tnow = now();
    if (t && t.status === 'working') {
      const pct = Math.round(t.progress);
      const last = t.last_report_at ? timeAgo(t.last_report_at) : '아직 없음';
      const child = S.tasks.find((c) => c.parentId === t.id && c.status === 'queued');
      const next = child ? getAgent(child.assignee).name + '에게 전달 → “' + truncate(child.title, 20) + '”' : '100% 완료 보고 → 실장실 검수·승인 → 산출물 워크보드 공유';
      return '“' + truncate(t.title, 26) + '” ' + pct + '% 진행 중이에요. 마지막 진도 보고 ' + last + ' · 다음 단계: ' + next + (pct < 100 ? ' · 예상 완료 약 ' + Math.max(1, Math.ceil((100 - pct) / (a.rate || 0.4))) + '초 후' : '') + '.';
    }
    if (t && t.status === 'review') return '“' + truncate(t.title, 26) + '” 100% 완료해서 검수 대기 중이에요 (' + timeAgo(t.reviewSince || tnow) + ' 접수). 승인되면 산출물을 워크보드에 올립니다.';
    if (t && t.status === 'queued') {
      const p = t.parentId ? getTask(t.parentId) : null;
      return '“' + truncate(t.title, 26) + '” ' + (p ? getAgent(p.assignee).name + '의 “' + truncate(p.title, 18) + '” 완료를 기다리는 중이에요.' : '곧 착수합니다.');
    }
    const lastDone = S.tasks.filter((x) => x.assignee === a.id && x.status === 'done').sort((x, y) => (y.doneAt || 0) - (x.doneAt || 0))[0];
    return lastDone ? '지금 맡은 업무는 없고, 마지막 완료는 “' + truncate(lastDone.title, 24) + '” (' + timeAgo(lastDone.doneAt) + ')예요. 새 업무 대기 중입니다.' : '지금 맡은 업무는 없고 새 업무 대기 중이에요.';
  }
  function chatReport(target) {
    const tnow = now();
    const ids = target === 'everyone' ? AGENTS.map((a) => a.id) : [target];
    let any = false;
    ids.forEach((id) => {
      const a = getAgent(id); if (!a) return;
      const R = RT[id];
      const t = activeTask(a);
      const st = agentStatus(a);
      let line = chatAgentLine(a, t, st);
      if (st === 'resting') line = '☕ ' + (REST_LINE[R.restSpot] || '휴식 중') + ' — ' + line;
      else if (st === 'sleeping') line = '💤 책상에서 꾸벅… — ' + line;
      else if (st === 'meeting') line = '🏢 회의 중 — ' + line;
      else if (st === 'offduty') line = '🏠 퇴근·한도 소진 중 — ' + line;
      else if (st === 'reporting') line = '📤 실장실 앞 완료 보고 중 — ' + line;
      else if (st === 'handoff') line = '📄 결과물 전달 중 — ' + line;
      chatPush(id, 'user', line, 'report');
      flashBubble(id, '보고! ' + (t ? truncate(t.title, 12) + (t.status === 'working' ? ' ' + Math.round(t.progress) + '%' : t.status === 'review' ? ' 검수 대기' : '') : '대기 중'), 4200);
      wakeFx(id);
      any = true;
    });
    if (any && chatPresent) {
      if (target === 'everyone') {
        const wN = S.tasks.filter((x) => x.status === 'working').length, rN = S.tasks.filter((x) => x.status === 'review').length;
        chatPush('pickle', 'user', '🤝 동석 — 전체 현황 요약: 진행 중 ' + wN + '건 · 검수 대기 ' + rN + '건 · 공유 산출물 ' + S.artifacts.length + '건입니다. 막히는 건 없고, 완료되는 대로 제가 검수·승인 후 후속 업무까지 이어 붙이겠습니다.', 'present');
      } else if (target !== 'pickle') {
        chatPush('pickle', 'user', '🤝 동석 — 위 진도 확인했습니다. 일정대로 가고 있고, 완료되면 제가 검수·승인하고 산출물을 워크보드에 공유하겠습니다.', 'present');
      }
    }
    if (!any) chatPush('pickle', 'user', '보고받을 담당을 찾지 못했습니다.', 'system');
    renderChat(); render(true); save();
  }

  function chatSend(forcedKind) {
    const raw = (els.chatInput ? els.chatInput.value : '').trim();
    if (!raw) { if (els.chatInput) els.chatInput.focus(); toast('💬 단톡방에 보낼 내용을 입력해 주세요'); return; }
    const parsed = chatParseTarget(raw);
    const target = parsed.id || chatTarget || 'everyone';
    const text = parsed.text || raw;
    const kind = forcedKind || (chatIsReportIntent(text) ? 'report' : 'order');
    if (els.chatInput) els.chatInput.value = '';
    markUserAction();
    chatPush('user', target, raw, kind);
    if (kind === 'report') chatReport(target);
    else chatOrder(target, text);
  }

  /* ---------- 동석 호출 연출 (실장실 문 앞으로 함께 모이기) ---------- */
  function runHuddle(t, workerId) {
    const id = uid('sq');
    const w = getAgent(workerId);
    const sx = { id, kind: 'huddle', task: t.id, worker: workerId, step: 'go' };
    SEQS[id] = sx;
    prepForSeq('pickle', id);
    prepForSeq(workerId, id);
    flashBubble('pickle', w.name + ', 잠깐 실장실 앞으로 와 주세요!', 2800);
    flashBubble(workerId, '네, 바로 갈게요!', 2400);
    pushEvent('comment', 'pickle', t.id, '단톡방 호출 — ' + w.name + ' · 피클 실장 동석(실장실 앞)');
    syncAll(); save(); render(true);
  }
  function finishHuddle(id) {
    const sx = SEQS[id]; if (!sx) return;
    delete SEQS[id];
    if (RT.pickle.seqId === id) RT.pickle.seqId = null;
    if (RT[sx.worker].seqId === id) RT[sx.worker].seqId = null;
    const t = getTask(sx.task);
    if (t && t.status === 'queued') { activateTask(t); RT[sx.worker].carry = 'doc'; flashBubble(sx.worker, '동석 브리핑 들었습니다! 바로 착수!', 2800); }
    syncAll(); save(); render(true);
  }

  /* ---------- Google Drive 자료실 명판 모달 ---------- */
  function openDriveModal() {
    if (!els.driveModal) return;
    if (document.body.classList.contains('chat-open')) closeChat();
    if (document.body.classList.contains('panel-open')) closePanel();
    markUserAction();
    const arts = (S.artifacts || []).slice(0, 6);
    els.driveBody.innerHTML =
      '<a class="drive-open" href="' + DRIVE_ARCHIVE_URL + '" target="_blank" rel="noopener">📂 Google Drive \'AI-Office\' 폴더 열기</a>' +
      '<div class="drive-sub">' +
        '<a href="' + DRIVE_FOLDERS.shared + '" target="_blank" rel="noopener">shared<small>공유 산출물</small></a>' +
        '<a href="' + DRIVE_FOLDERS.workboard + '" target="_blank" rel="noopener">workboard<small>워크보드 백업</small></a>' +
        '<a href="' + DRIVE_FOLDERS.inbox + '" target="_blank" rel="noopener">inbox<small>AI별 지시 우편함</small></a>' +
        '<a href="' + DRIVE_FOLDERS.outbox + '" target="_blank" rel="noopener">outbox<small>AI별 결과물</small></a>' +
      '</div>' +
      '<div class="drive-note"><b>자료실 쓰임</b> — 직원들이 작업 중 필요한 기존 자료를 여기서 찾아 참고하고, 완료·승인된 산출물은 이 자료실에 정리합니다. 폴더 구조는 <code>drive-store/folders.json</code>(AI-Office · shared · workboard · inbox/outbox/{agent})과 같습니다.</div>' +
      '<div class="drive-note"><b>연동 상태</b> — 실제 Google Drive 공용 폴더(<code>AI-Office</code>)가 생성되어 명판이 위 링크로 연결됩니다. 자료실 방문·정리 <b>모션과 로그는 시뮬레이션</b>이며, 실제 <code>shared_store</code> 업로드 연동 전까지는 파일을 직접 올리지는 않습니다.</div>' +
      '<div class="drive-list"><h4>최근 자료실에 정리된 산출물 (' + S.artifacts.length + '건)</h4>' +
        (arts.length ? arts.map((art) => {
          const ag = getAgent(art.agentId);
          return '<div class="drive-item"><span>' + (TYPE_ICON[art.type] || '📄') + '</span><b>' + esc(art.title) + '</b><span>' + esc(ag ? ag.name : '') + '</span><span class="sim">시뮬레이션</span><time>' + timeAgo(art.createdAt) + '</time></div>';
        }).join('') : '<div class="drive-item"><b>아직 정리된 산출물이 없습니다</b></div>') +
      '</div>';
    els.driveModal.classList.add('open');
  }
  function closeDriveModal() {
    if (els.driveModal) els.driveModal.classList.remove('open');
  }

  /* ============ 13. UI 이벤트 ============ */
  function toast(msg) {
    if (!els.toastWrap) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    while (els.toastWrap.children.length >= 2) els.toastWrap.firstChild.remove();
    els.toastWrap.appendChild(el);
    setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 320); }, 3000);
  }

  function openPanel(id, opts) {
    if (!getAgent(id)) return;
    if (document.body.classList.contains('chat-open')) closeChat();
    closeDriveModal();
    S.selectedId = id;
    document.body.classList.add('panel-open');
    renderPanel(true);
    renderAgents();
    updateWorkBoard();
    if (opts && opts.focusCmd) {
      const ta = $('#agentCmdInput', els.panel);
      if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
    }
    save();
  }
  function closePanel() {
    document.body.classList.remove('panel-open');
    els.panel.innerHTML = '';
    lastPanelKey = '';
    pendingRebuild = false;
    renderAgents();
    updateWorkBoard();
  }

  function applyTab(tab) {
    S.tab = tab === 'workspace' ? 'workspace' : 'office';
    document.body.dataset.tab = S.tab;
    $$('.tab').forEach((b) => {
      const on = b.dataset.tab === S.tab;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.officePane.hidden = S.tab !== 'office';
    els.ws.hidden = S.tab !== 'workspace';
    if (S.tab === 'workspace') closePanel();
    if (S.tab === 'office') requestAnimationFrame(fitStage);
  }
  function setTab(tab) { applyTab(tab); render(true); save(); }

  function buildControls() {
    els.cmdAssignee.innerHTML = '<option value="">🤖 자동 배정 (피클 실장)</option>' +
      AGENTS.filter((a) => a.id !== 'pickle').map((a) => '<option value="' + a.id + '">' + esc(a.name) + '</option>').join('');
    els.cmdMode.value = S.assignMode || 'auto';
    els.cmdChips.innerHTML =
      CHIP_COMMANDS.map((c) => '<button class="chip" type="button" data-cmd="' + esc(c) + '">' + esc(c) + '</button>').join('') +
      '<span class="chip-sep" aria-hidden="true"></span>' +
      DEMO_ACTIONS.map((d) => '<button class="chip chip-demo" type="button" data-demo="' + d.id + '">' + d.label + '</button>').join('');
    els.cmdChips.addEventListener('click', (e) => {
      const demo = e.target.closest('.chip-demo');
      if (demo) { runDemo(demo.dataset.demo); return; }
      const chip = e.target.closest('.chip');
      if (!chip) return;
      els.cmdInput.value = chip.dataset.cmd;
      els.cmdInput.focus();
    });
    els.cmdForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const text = els.cmdInput.value.trim();
      if (!text) { els.cmdInput.focus(); return; }
      const mode = els.cmdMode ? els.cmdMode.value : 'auto';
      commandAssign(text, els.cmdAssignee.value || null, { assignMode: mode });
      els.cmdInput.value = '';
      els.cmdAssignee.value = '';
    });
    els.cmdMode.addEventListener('change', () => { S.assignMode = els.cmdMode.value; save(); });
  }

  function fitStage() {
    const wrap = els.stageWrap;
    const cw = wrap.clientWidth, ch = wrap.clientHeight;
    if (cw < 20) return;
    const ratio = 1672 / 941;
    const zoomed = document.body.classList.contains('zoomed');
    const narrow = window.innerWidth <= 760;
    // 폴더블 펼침·태블릿(761~1120px)은 한 화면 고정 대신 문서 스크롤 + 가로 꽉 찬 스테이지
    const stacked = narrow || window.innerWidth <= 1120;
    let w, h;
    if (zoomed) {
      w = stacked ? cw * 1.95 : Math.min(cw * 1.95, (ch > 20 ? ch : cw * 1.95 / ratio) * ratio);
      h = w / ratio;
      wrap.classList.add('is-zoomed');
    } else if (stacked) {
      w = cw; h = w / ratio;
      wrap.classList.remove('is-zoomed');
    } else {
      if (ch < 20) return;
      w = Math.min(cw, ch * ratio);
      h = w / ratio;
      wrap.classList.remove('is-zoomed');
    }
    els.stage.style.width = Math.round(w) + 'px';
    els.stage.style.height = Math.round(h) + 'px';
    els.stage.style.setProperty('--k', (Math.max(w, 320) / 1210).toFixed(4));
  }

  function cacheEls() {
    els.hud = $('#hud');
    els.topStats = $('#topStats');
    els.tabArtifactCount = $('#tabArtifactCount');
    els.meetBtn = $('#meetBtn');
    els.autoBtn = $('#autoBtn');
    els.chatBtn = $('#chatBtn');
    els.chatPanel = $('#chatPanel');
    els.chatRecip = $('#chatRecip');
    els.chatPresRow = $('#chatPresRow');
    els.chatPickle = $('#chatPickle');
    els.chatModeRow = $('#chatModeRow');
    els.chatLog = $('#chatLog');
    els.chatQuick = $('#chatQuick');
    els.chatForm = $('#chatForm');
    els.chatInput = $('#chatInput');
    els.resetBtn = $('#resetBtn');
    els.layout = $('#layout');
    els.officePane = $('#tab-office');
    els.ws = $('#workspacePane');
    els.stageWrap = $('#stageWrap');
    els.stage = $('#stage');
    els.office = $('#office');
    els.slideLayer = $('#slideLayer');
    els.glowLayer = $('#glowLayer');
    els.agentsLayer = $('#agents');
    els.stageHint = $('#stageHint');
    els.zoomBtn = $('#zoomBtn');
    els.workBoard = $('#workBoard');
    els.wbSummary = $('#wbSummary');
    els.wbToggle = $('#wbToggle');
    els.wbList = $('#wbList');
    els.cmdForm = $('#cmdForm');
    els.cmdInput = $('#cmdInput');
    els.cmdAssignee = $('#cmdAssignee');
    els.cmdMode = $('#cmdMode');
    els.cmdChips = $('#cmdChips');
    els.panel = $('#panel');
    els.sheetBackdrop = $('#sheetBackdrop');
    els.driveSign = $('#driveSign');
    els.driveModal = $('#driveModal');
    els.driveBody = $('#driveBody');
    els.driveClose = $('#driveClose');
    els.toastWrap = $('#toastWrap');
  }

  function bindGlobalEvents() {
    $$('.tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));

    els.agentsLayer.addEventListener('click', (e) => {
      const ag = e.target.closest('.agent');
      if (ag) { openPanel(ag.dataset.agent); return; }
    });
    els.office.addEventListener('click', (e) => {
      if (e.target === els.office && document.body.classList.contains('panel-open')) closePanel();
    });

    els.wbList.addEventListener('click', (e) => {
      const card = e.target.closest('.wb-card');
      if (card) openPanel(card.dataset.agent);
    });
    els.wbToggle.addEventListener('click', () => {
      els.workBoard.classList.toggle('is-collapsed');
      const col = els.workBoard.classList.contains('is-collapsed');
      els.wbToggle.textContent = col ? '펼치기 ▾' : '접기 ▴';
    });

    els.panel.addEventListener('click', (e) => {
      const close = e.target.closest('[data-close]');
      if (close) { closePanel(); return; }
      const fill = e.target.closest('[data-fill]');
      if (fill) {
        const ta = $('#agentCmdInput', els.panel);
        if (ta) { ta.value = fill.dataset.fill; panelDraft[S.selectedId] = ta.value; ta.focus(); }
        return;
      }
      const modeBtn = e.target.closest('[data-mode]');
      if (modeBtn) {
        S.assignMode = modeBtn.dataset.mode;
        if (els.cmdMode) els.cmdMode.value = S.assignMode;
        save();
        renderPanel(true);
        return;
      }
      const re = e.target.closest('[data-to]');
      if (re) { doReassign(re.dataset.task, re.dataset.to); return; }
      const act = e.target.closest('[data-act]');
      if (act) {
        const kind = act.dataset.act;
        if (kind === 'approve') { const t = getTask(act.dataset.task); approveTask(t, false); syncAll(); save(); render(true); }
        else if (kind === 'reject') { const t = getTask(act.dataset.task); rejectTask(t); }
        else if (kind === 'summon') summonAgent(S.selectedId);
        else if (kind === 'dismiss') dismissAgent(S.selectedId);
        else if (kind === 'rest') sendRest(S.selectedId);
        else if (kind === 'sleep') sendSleep(S.selectedId);
        else if (kind === 'copy-packet') copyPacket(act.dataset.task);
        else if (kind === 'offduty') setOffDuty(S.selectedId, !isOffDuty(S.selectedId));
        else if (kind === 'apply-fallback') applyFallback(act.dataset.task);
        else if (kind === 'fallback-offduty') {
          const tt = getTask(act.dataset.task);
          if (tt) {
            const bk = pickBackup(tt.assignee, tt.id);
            if (bk) doReassign(tt.id, bk, { direct: true, fb: { from: tt.assignee, to: bk, reason: 'quota_off' } });
          }
        }
        else if (kind === 'wake') {
          const R = RT[S.selectedId];
          detachSeq(S.selectedId);
          if (R.override) clearOverride(S.selectedId, true);
          R.idleMode = null; R.restSpot = null; R.until = 0; R.doneUntil = 0; R.handoffTo = null; R.reporting = null; R.carry = null;
          flashBubble(S.selectedId, '네, 자리로 돌아갈게요!', 2400);
          syncAll(); save(); render(true);
        }
        return;
      }
    });
    els.panel.addEventListener('input', (e) => {
      if (!e.target) return;
      markUserAction();
      if (e.target.id === 'agentCmdInput') panelDraft[S.selectedId] = e.target.value;
      if (e.target.dataset && e.target.dataset.webhook) {
        S.webhooks = S.webhooks || {};
        S.webhooks[e.target.dataset.webhook] = e.target.value.trim();
        save();
      }
    });
    els.panel.addEventListener('change', (e) => {
      if (e.target && e.target.dataset && e.target.dataset.webhook) {
        S.webhooks = S.webhooks || {};
        S.webhooks[e.target.dataset.webhook] = e.target.value.trim();
        save();
        toast(e.target.value.trim() ? '🔗 webhook URL 저장 — 다음 지시부터 실제 전송합니다' : '🔗 webhook 해제 — 지시서 복사 모드로 동작합니다');
      }
    });
    els.panel.addEventListener('focusout', () => {
      setTimeout(() => {
        if (pendingRebuild && !(document.activeElement && els.panel.contains(document.activeElement))) renderPanel(true);
      }, 0);
    });
    els.panel.addEventListener('submit', (e) => {
      const form = e.target.closest('.cw-cmd');
      if (!form) return;
      e.preventDefault();
      const ta = $('textarea', form);
      const text = (ta ? ta.value : '').trim();
      const agentId = form.dataset.agent;
      if (!text) { if (ta) ta.focus(); toast('명령 내용을 입력해 주세요'); return; }
      panelDraft[agentId] = '';
      if (ta) ta.blur();
      commandAssign(text, agentId, { assignMode: S.assignMode || 'auto' });
      lastPanelKey = '';
      renderPanel(true);
      renderAgents(); updateWorkBoard(); updateStats();
    });

    els.ws.addEventListener('click', (e) => {
      const g = e.target.closest('[data-goto-agent]');
      if (g) { setTab('office'); openPanel(g.dataset.gotoAgent); }
    });

    els.sheetBackdrop.addEventListener('click', closePanel);
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return;
      if (els.driveModal && els.driveModal.classList.contains('open')) closeDriveModal();
      else if (document.body.classList.contains('panel-open')) closePanel();
      else if (document.body.classList.contains('chat-open')) closeChat();
    });

    els.meetBtn.addEventListener('click', () => { if (S.meeting.presenter) endMeeting(false); else summonAll(); });
    if (els.driveSign) els.driveSign.addEventListener('click', (e) => { e.stopPropagation(); openDriveModal(); });
    if (els.driveClose) els.driveClose.addEventListener('click', closeDriveModal);
    if (els.driveModal) els.driveModal.addEventListener('click', (e) => { if (e.target === els.driveModal) closeDriveModal(); });
    if (els.autoBtn) els.autoBtn.addEventListener('click', () => { setAuto(!S.auto); });
    if (els.chatBtn) els.chatBtn.addEventListener('click', () => toggleChat());
    if (els.chatPanel) {
      els.chatPanel.addEventListener('click', (e) => {
        const chip = e.target.closest('[data-chat-target]');
        if (chip) { chatSetTarget(chip.dataset.chatTarget); markUserAction(); return; }
        const modeBtn = e.target.closest('[data-chat-mode]');
        if (modeBtn) { chatMode = modeBtn.dataset.chatMode; markUserAction(); renderChat(); save(); return; }
        const q = e.target.closest('[data-chat-quick]');
        if (q) {
          els.chatInput.value = q.dataset.chatQuick;
          const p = chatParseTarget(q.dataset.chatQuick);
          if (p.id) chatSetTarget(p.id);
          els.chatInput.focus(); markUserAction();
          return;
        }
        const cp = e.target.closest('[data-copy-chat]');
        if (cp) { copyPacket(cp.dataset.copyChat); return; }
        if (e.target.closest('#chatClose')) { closeChat(); return; }
        if (e.target.closest('#chatOrderBtn')) { chatSend('order'); return; }
        if (e.target.closest('#chatReportBtn')) { chatSend('report'); return; }
      });
      els.chatForm.addEventListener('submit', (e) => { e.preventDefault(); chatSend(null); });
      if (els.chatPickle) els.chatPickle.addEventListener('change', () => { chatPresent = els.chatPickle.checked; markUserAction(); });
      if (els.chatInput) els.chatInput.addEventListener('input', () => { markUserAction(); });
      if (els.chatInput) els.chatInput.addEventListener('focus', () => { markUserAction(); });
    }
    if (els.cmdInput) els.cmdInput.addEventListener('input', () => { markUserAction(); });
    if (els.cmdInput) els.cmdInput.addEventListener('focus', () => { markUserAction(); });

    els.zoomBtn.addEventListener('click', () => {
      document.body.classList.toggle('zoomed');
      const on = document.body.classList.contains('zoomed');
      els.zoomBtn.classList.toggle('is-on', on);
      els.zoomBtn.textContent = on ? '🔍 맞춤' : '🔍 크게';
      fitStage();
    });

    els.resetBtn.addEventListener('click', () => {
      try { localStorage.removeItem(STORAGE_KEY); } catch (err) { /* ignore */ }
      panelDraft = {};
      closePanel();
      closeChat();
      seed();
      applyTab('office');
      fitStage();
      render(true);
      save();
      toast('↺ 데모 상태를 처음으로 초기화했습니다');
    });

    window.addEventListener('resize', () => { fitStage(); });
    if (window.ResizeObserver) {
      try { new ResizeObserver(() => fitStage()).observe(els.stageWrap); } catch (err) { /* ignore */ }
    }
    document.addEventListener('visibilitychange', () => { if (!document.hidden) { lastTickWall = Date.now(); frame.last = performance.now(); } });
    window.addEventListener('pagehide', () => save());
  }

  function init() {
    cacheEls();
    const saved = load();
    if (saved) {
      S.tasks = saved.tasks;
      S.artifacts = saved.artifacts;
      S.events = saved.events || [];
      S.selectedId = getAgent(saved.selectedId) ? saved.selectedId : 'claude';
      S.tab = saved.tab === 'workspace' ? 'workspace' : 'office';
      S.tick = saved.tick || 0;
      S.assignMode = saved.assignMode || 'auto';
      S.webhooks = saved.webhooks || {};
      S.offDuty = saved.offDuty || {};
      S.auto = saved.auto !== false;
      S.autoGptOff = !!saved.autoGptOff;
      S.chat = Array.isArray(saved.chat) ? saved.chat : [];
      S.meeting = { presenter: null, since: 0, topic: '' };
      seedRuntime(false);
    } else {
      seed();
    }
    // 자율 연출로 잠시 소진된 GPT 한도는 새로 열면 바로 복구
    if (S.autoGptOff) {
      S.autoGptOff = false;
      if (S.offDuty && S.offDuty.gpt) S.offDuty.gpt = false;
    }
    buildStage();
    buildWorkBoard();
    buildControls();
    bindGlobalEvents();
    applyTab(S.tab);
    fitStage();
    setTab(S.tab);
    render(true);
    applyPositions();
    save();
    lastTickWall = Date.now();
    autoNextEventAt = Date.now() + AUTO_EVENT_MIN_MS + Math.floor(Math.random() * (AUTO_EVENT_MAX_MS - AUTO_EVENT_MIN_MS));
    setInterval(tick, 1000);
    requestAnimationFrame(frame);
    setTimeout(() => els.stageHint.classList.add('show'), 300);
    setTimeout(() => els.stageHint.classList.remove('show'), 5200);
    setTimeout(fitStage, 120);
    setTimeout(fitStage, 500);
  }

  // 테스트/디버그용 훅
  window.AIOffice = {
    get state() { return S; }, RT, SPOTS, NODES, AGENTS, AGENT_MAP, SEQS, CHANNELS,
    get autoNextEventAt() { return autoNextEventAt; },
    agentStatus, activeTask, commandAssign, runDemo, summonAll, summonAgent, dismissAgent, endMeeting,
    sendRest, sendSleep, doReassign, approveTask, rejectTask, tick, render, fitStage, openPanel, closePanel,
    copyPacket, buildDispatchPacket, setOffDuty, applyFallback, isOffDuty, isBusy, pickBackup, STORAGE_KEY, SYNC_CHANNEL,
    setAuto, runAutoEvent, autoBlocked, autoAssignChore, markUserAction, chooseIdleRoam, idleRoamTick, AUTO_CHORES, VISIT_LINES, spotOccupied, SPOT_GROUP,
    openChat, closeChat, toggleChat, chatSend, chatOrder, chatReport, sendDelivery, chatPickup: null,
    openDriveModal, closeDriveModal, DRIVE_ARCHIVE_URL, DRIVE_FOLDERS,
    get chat() { return { target: chatTarget, present: chatPresent, mode: chatMode }; },
    set chatMode(v) { chatMode = v === 'direct' ? 'direct' : 'indirect'; },
    set chatTarget(v) { chatTarget = v; },
    set chatPresent(v) { chatPresent = !!v; }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
