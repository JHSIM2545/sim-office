/* =========================================================
   SIM Office (심 오피스) v4 — 3D 아이소메트릭 사무실 (three@0.170.0)
   · 왼쪽 패널: 밝은 3D 사무실 — 7인 책상 구역 + 회의 탁자 + 소파 휴게 구역 + Google Drive 자료실 명판 책장
   · 피클 실장(대장)이 가운데 실장 자리 · 회의 탁자 좌석 주도
   · 오른쪽 단톡방의 실제 상태(office_presence / office_messages)만 받아서 움직인다 — 가짜 연출 없음
   · three@0.170.0 은 저장소에 번들(vendor/three-0.170.0.module.min.js) → 실패 시 jsDelivr CDN 폴백
   · WebGL 불가·로드 실패 시 mountOffice() 가 예외를 던지고, app.js 가 2D 폴백 안내를 띄운다
   ========================================================= */

const LOCAL_THREE = './vendor/three-0.170.0.module.min.js';
const CDN_THREE = 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js';

let THREE_CACHE = null;
async function loadThree() {
  if (THREE_CACHE) return THREE_CACHE;
  let err = null;
  for (const src of [LOCAL_THREE, CDN_THREE]) {
    try {
      const m = await import(/* @vite-ignore */ src);
      if (m && m.WebGLRenderer) { THREE_CACHE = m; return m; }
    } catch (e) { err = e; }
  }
  throw new Error('three.js load failed: ' + (err && err.message ? err.message : err));
}

/* 7인 정의 — 색상은 SIM Office 확정 컨셉 색 (피클 민트 · 클로드 오렌지 · 재미나이 보라 · GPT 초록 · 뮤즈 블루 · 버드 앰버 · 에이닷올 코랄) */
export const OFFICE_AGENTS = [
  { id: 'pickle', short: '피클', color: '#10b981', dark: '#047857' },
  { id: 'claude', short: '클로드', color: '#f97316', dark: '#c2410c' },
  { id: 'gemini', short: '재미나이', color: '#8b5cf6', dark: '#6d28d9' },
  { id: 'gpt', short: 'GPT', color: '#22c55e', dark: '#15803d' },
  { id: 'muse', short: '뮤즈', color: '#3b82f6', dark: '#1d4ed8' },
  { id: 'bird', short: '버드', color: '#f59e0b', dark: '#b45309' },
  { id: 'all', short: '에이닷올', color: '#ef4444', dark: '#b91c1c' },
];

/* 좌표계: 바닥 x∈[-11.4, 11.4], z∈[-7.8, 8.4] · y 위쪽 */
const DESK_Z = -5.25;          // 팀원 책상 중심 z
const LEADER_DESK_Z = -4.35;   // 실장 책상(살짝 앞)
const SEAT_OFF = 1.05;         // 책상 뒤 좌석 오프셋
const TABLE = { x: 4.7, z: 1.35, r: 1.85, seatR: 2.75 };
const SOFA = { x: -5.9, z: 2.75 };   // 소파 등받이 중심 x,z

/* 책상 좌석 x */
const SEAT_X = { pickle: 0, claude: -8.0, gemini: -5.3, gpt: -2.6, muse: 2.6, bird: 5.3, all: 8.0 };
/* 회의 탁자 좌석 각도(라디안) — 피클이 탁자 앞쪽 진행석 */
const MEET_ANGLE = { pickle: -0.9, claude: -1.85, gemini: -2.75, gpt: 2.75, muse: 1.85, bird: 0.95, all: 0.05 };
/* 소파 좌석 x (3자리 — 휴식 인원이 많으면 가장자리로) */
const SOFA_X = [-7.25, -5.9, -4.55];

function deskSeat(id) { return { x: SEAT_X[id], z: (id === 'pickle' ? LEADER_DESK_Z : DESK_Z) - SEAT_OFF, y: 0, kind: 'desk' }; }
function meetSeat(id) {
  const a = MEET_ANGLE[id];
  return { x: TABLE.x + Math.sin(a) * TABLE.seatR, z: TABLE.z + Math.cos(a) * TABLE.seatR, y: 0, kind: 'meeting' };
}
function sofaSeat(id, idx) {
  const x = SOFA_X[Math.max(0, Math.min(SOFA_X.length - 1, idx))];
  return { x, z: SOFA.z + 0.55, y: 0.26, kind: 'sofa' };
}

export async function mountOffice(el, opts = {}) {
  const THREE = await loadThree();
  const { RoundedBoxGeometry } = { RoundedBoxGeometry: null }; // (core 에 없음 — 일반 Box 사용)

  /* ---------- 렌더러 ---------- */
  const canvasHost = document.createElement('div');
  canvasHost.className = 'o3-canvas-host';
  el.appendChild(canvasHost);
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
  } catch (e) {
    el.removeChild(canvasHost);
    throw new Error('WebGL unavailable: ' + (e && e.message ? e.message : e));
  }
  /* 소프트웨어 렌더러(SwiftShader · llvmpipe)면 품질을 낮춰 프레임을 지킨다 */
  let softGL = false;
  try {
    const gl = renderer.getContext();
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rname = String(dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '');
    softGL = /swiftshader|llvmpipe|software|basic render/i.test(rname);
  } catch (e) { softGL = false; }
  const dpr = softGL ? 1 : Math.min(2, window.devicePixelRatio || 1);
  renderer.setPixelRatio(dpr);
  renderer.shadowMap.enabled = !softGL;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  canvasHost.appendChild(renderer.domElement);

  const overlay = document.createElement('div');
  overlay.className = 'o3-overlay';
  overlay.setAttribute('aria-hidden', 'true');
  el.appendChild(overlay);

  /* ---------- 씬 ---------- */
  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#edf1f8');
  scene.fog = new THREE.Fog('#edf1f8', 62, 110);

  const cam = new THREE.PerspectiveCamera(26, 1.35, 1, 200);
  const CAM_DIR = new THREE.Vector3(0.14, 0.78, 0.75).normalize(); // 살짝 오른쪽 위 대각선
  const CAM_TARGET = new THREE.Vector3(0, 0.4, 0.15);
  const CAM_DIST = 45;

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd5dcea, 1.25));
  const sun = new THREE.DirectionalLight(0xffffff, 1.55);
  sun.position.set(-9, 22, 13);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = -15; sun.shadow.camera.right = 15;
  sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
  sun.shadow.camera.near = 1; sun.shadow.camera.far = 60;
  sun.shadow.bias = -0.0008;
  scene.add(sun);
  scene.add(new THREE.AmbientLight(0xffffff, 0.25));

  /* ---------- 재질 헬퍼 ---------- */
  const M = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.68, metalness: 0.02, ...o });
  const C = {
    wall: M('#f6f8fb', { roughness: 0.9 }),
    wallSide: M('#e9eef6', { roughness: 0.9 }),
    floor: M('#eef1f6'),
    wood: M('#f0dfc2', { roughness: 0.85 }),
    woodDark: M('#d9bf97', { roughness: 0.8 }),
    blue: M('#c9dcf5', { roughness: 0.9 }),
    mint: M('#cdebd9', { roughness: 0.9 }),
    white: M('#ffffff', { roughness: 0.55 }),
    w2: M('#e3e8f0', { roughness: 0.7 }),
    w3: M('#b9c3d4', { roughness: 0.6 }),
    dark: M('#2b3347', { roughness: 0.5 }),
    gold: M('#f6c453', { roughness: 0.35, metalness: 0.35 }),
    leaf: M('#7cc79a', { roughness: 0.75 }),
    leafDark: M('#5bb07f', { roughness: 0.75 }),
    pot: M('#f1ece4', { roughness: 0.8 }),
    screenOff: M('#dfe5ee', { roughness: 0.3 }),
  };

  const add = (parent, geo, mat, x = 0, y = 0, z = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  const box = (parent, w, h, d, mat, x, y, z, cast = true) => {
    const m = add(parent, new THREE.BoxGeometry(w, h, d), mat, x, y, z);
    m.castShadow = cast; m.receiveShadow = true;
    return m;
  };
  const cyl = (parent, rt, rb, h, mat, x, y, z, seg = 28) => {
    const m = add(parent, new THREE.CylinderGeometry(rt, rb, h, seg), mat, x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };
  const sph = (parent, r, mat, x, y, z, ws = 20, hs = 14) => {
    const m = add(parent, new THREE.SphereGeometry(r, ws, hs), mat, x, y, z);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  };

  /* ---------- 방 바닥 · 벽 ---------- */
  const room = new THREE.Group();
  scene.add(room);
  box(room, 23.2, 0.5, 16.6, C.floor, 0, -0.25, 0.4, false);
  box(room, 23.2, 3.6, 0.35, C.wall, 0, 1.8, -7.9);
  box(room, 0.3, 3.0, 16.6, C.wallSide, -11.6, 1.5, 0.4);
  box(room, 0.3, 3.0, 16.6, C.wallSide, 11.6, 1.5, 0.4);
  box(room, 23.2, 0.22, 0.12, C.w3, 0, 0.11, -7.7, false); // 걸레받이

  /* 구역 바닥 색 */
  const zone = (x0, x1, z0, z1, mat) => {
    const m = box(room, x1 - x0, 0.04, z1 - z0, mat, (x0 + x1) / 2, 0.02, (z0 + z1) / 2, false);
    m.receiveShadow = true; return m;
  };
  zone(-11.4, 11.4, -7.7, -1.55, C.wood);           // 책상 구역 (우드)
  zone(1.55, 7.95, -1.55, 4.75, C.blue);            // 회의 구역 (블루)
  zone(-9.2, -2.5, 1.55, 6.6, C.mint);              // 소파 휴게 구역 (민트)
  const grid = new THREE.GridHelper(23, 23, '#dfe4ee', '#dfe4ee');
  grid.scale.z = 16.2 / 23;
  grid.position.set(0, 0.045, 0.4);
  grid.material.transparent = true; grid.material.opacity = 0.55;
  room.add(grid);

  /* ---------- 라벨 텍스처 ---------- */
  function makeTextTexture(lines, { w = 512, h = 256, bg = '#ffffff', fg = '#1f2937', accent = null, fontSize = null, bold = true } = {}) {
    const cv = document.createElement('canvas');
    cv.width = w; cv.height = h;
    const cx = cv.getContext('2d');
    cx.fillStyle = bg; cx.fillRect(0, 0, w, h);
    if (accent) { cx.fillStyle = accent; cx.fillRect(0, 0, w, Math.round(h * 0.08)); }
    const arr = Array.isArray(lines) ? lines : [lines];
    const fs = fontSize || Math.floor(h * (arr.length > 1 ? 0.34 : 0.5));
    cx.fillStyle = fg;
    cx.textAlign = 'center'; cx.textBaseline = 'middle';
    cx.font = `${bold ? '800' : '600'} ${fs}px "Pretendard","Noto Sans KR","Malgun Gothic","Apple SD Gothic Neo",sans-serif`;
    arr.forEach((t, i) => {
      const y = (h * (i + 0.5)) / arr.length + (accent ? h * 0.04 : 0);
      cx.fillText(t, w / 2, y);
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return tex;
  }

  /* ---------- Google Drive 자료실 명판 (뒷벽 + 책장) ---------- */
  const driveSign = new THREE.Group();
  {
    const tex = makeTextTexture(['📁 Google Drive 자료실', 'AI-Office 공용 폴더'], { w: 1024, h: 256, bg: '#ffffff', fg: '#1f3a5f', accent: '#34a853', fontSize: 76 });
    const plate = add(driveSign, new THREE.PlaneGeometry(7.4, 1.55), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 2.62, 0);
    plate.name = 'driveSign';
    const back = box(driveSign, 7.7, 1.85, 0.1, C.white, 0, 2.62, -0.06);
    back.castShadow = false;
  }
  driveSign.position.set(0, 0, -7.66);
  room.add(driveSign);

  const wallTitle = new THREE.Group();
  {
    const tex = makeTextTexture(['SIM OFFICE', '피클 대장판 · 7인 AI 사무실'], { w: 1024, h: 256, bg: '#eef2ff', fg: '#4338ca', accent: '#6366f1', fontSize: 86 });
    add(wallTitle, new THREE.PlaneGeometry(4.6, 1.2), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }), 0, 2.55, 0);
    box(wallTitle, 4.85, 1.45, 0.1, C.white, 0, 2.55, -0.06, false);
  }
  wallTitle.position.set(-8.3, 0, -7.66);
  room.add(wallTitle);

  /* 책장 (Drive 폴더 보관) — 뒷벽 오른쪽 */
  {
    const sh = new THREE.Group();
    box(sh, 3.2, 2.5, 0.62, C.white, 0, 1.25, 0);
    for (let r = 0; r < 3; r++) {
      box(sh, 2.95, 0.05, 0.56, C.w2, 0, 0.42 + r * 0.72, 0.02, false);
      for (let i = 0; i < 6; i++) {
        const cols = ['#93c5fd', '#86efac', '#fcd34d', '#f9a8d4', '#c4b5fd', '#fdba74'];
        box(sh, 0.26, 0.5, 0.4, M(cols[(i + r) % cols.length], { roughness: 0.8 }), -1.15 + i * 0.46, 0.7 + r * 0.72, 0.06, false);
      }
    }
    const tag = makeTextTexture('📁 Drive', { w: 512, h: 160, bg: '#34a853', fg: '#ffffff', fontSize: 82 });
    add(sh, new THREE.PlaneGeometry(1.9, 0.6), new THREE.MeshBasicMaterial({ map: tag, toneMapped: false }), 0, 2.86, 0.02);
    sh.position.set(8.6, 0, -7.35);
    room.add(sh);
  }

  /* ---------- 화분 ---------- */
  function plant(x, z, k = 1) {
    const g = new THREE.Group();
    cyl(g, 0.42, 0.32, 0.62, C.pot, 0, 0.31, 0);
    for (let i = 0; i < 8; i++) {
      const a = i * 0.85;
      const b = sph(g, 0.3, i % 2 ? C.leaf : C.leafDark, Math.cos(a) * 0.28, 1.0 + (i % 3) * 0.26, Math.sin(a) * 0.28, 12, 10);
      b.scale.set(0.78, 1.12, 0.78);
      b.castShadow = false;
    }
    g.scale.setScalar(k);
    g.position.set(x, 0, z);
    room.add(g);
  }
  plant(-10.6, -6.9, 1.05); plant(10.7, -6.9, 1.05); plant(-10.6, 7.5, 1.0); plant(10.7, 7.6, 1.0); plant(0.9, 7.7, 0.85);

  /* ---------- 구분 화단(낮은 파티션) ---------- */
  function hedge(x, z, len, alongX = true) {
    const w = alongX ? len : 0.45, d = alongX ? 0.45 : len;
    box(room, w, 0.5, d, C.white, x, 0.25, z, false);
    const n = Math.max(2, Math.round(len / 0.55));
    for (let i = 0; i < n; i++) {
      const t = n === 1 ? 0 : (i / (n - 1) - 0.5) * (len - 0.55);
      const s = sph(room, 0.28, i % 2 ? C.leaf : C.leafDark, x + (alongX ? t : 0), 0.66, z + (alongX ? 0 : t), 10, 8);
      s.castShadow = false;
    }
  }
  hedge(-1.6, 1.55, 5.4, false);
  hedge(1.55, -1.55, 13, true);

  /* ---------- 책상 ---------- */
  const desks = {};
  function buildDesk(id, leader) {
    const a = OFFICE_AGENTS.find((x) => x.id === id);
    const g = new THREE.Group();
    const w = leader ? 2.7 : 2.3, d = 1.34, topY = leader ? 1.0 : 0.96;
    const top = box(g, w, 0.13, d, leader ? C.white : C.white, 0, topY, 0);
    if (leader) { top.material = M('#ffffff', { roughness: 0.45 }); box(g, w + 0.06, 0.05, d + 0.06, C.gold, 0, topY - 0.085, 0, false); }
    for (const sx of [-1, 1]) box(g, 0.12, topY, d - 0.24, C.w2, sx * (w / 2 - 0.12), topY / 2, 0);
    box(g, w - 0.5, 0.38, 0.08, C.w2, 0, topY - 0.33, d / 2 - 0.14, false); // 서랍 전면
    const knob = sph(g, 0.05, C.w3, 0, topY - 0.33, d / 2 - 0.09, 10, 8); knob.castShadow = false;
    const c1 = cyl(g, 0.1, 0.09, 0.2, C.w2, w / 2 - 0.42, topY + 0.16, 0.32, 14); c1.castShadow = false; // 컵
    box(g, 0.42, 0.06, 0.6, C.w2, -w / 2 + 0.36, topY + 0.09, 0.16, false); // 노트
    box(g, 0.36, 0.05, 0.52, C.white, -w / 2 + 0.35, topY + 0.145, 0.16, false);

    /* 노트북 — 화면에 이름 라벤더 */
    const lap = new THREE.Group();
    lap.position.set(0, topY + 0.07, 0.08);
    box(lap, 1.02, 0.045, 0.66, C.w3, 0, 0, 0, false);
    box(lap, 0.86, 0.012, 0.3, C.dark, 0, 0.03, 0.08, false);
    const lid = new THREE.Group();
    lid.position.set(0, 0.02, -0.33);
    lid.rotation.x = -0.24;
    box(lid, 1.02, 0.66, 0.045, C.white, 0, 0.33, 0, false);
    const tex = makeTextTexture(a.short, { w: 256, h: 160, bg: '#ffffff', fg: a.dark || '#1f2937', accent: a.color, fontSize: 74 });
    const screenMat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, transparent: true, opacity: 0.92 });
    const screen = add(lid, new THREE.PlaneGeometry(0.9, 0.54), screenMat, 0, 0.33, 0.025);
    const glow = add(lid, new THREE.PlaneGeometry(0.98, 0.62), new THREE.MeshBasicMaterial({ color: a.color, transparent: true, opacity: 0, toneMapped: false }), 0, 0.33, 0.02);
    lap.add(lid);
    g.add(lap);

    /* 의자 */
    const ch = new THREE.Group();
    ch.position.set(0, 0, -SEAT_OFF - 0.02);
    box(ch, 0.95, 0.14, 0.9, C.w2, 0, 0.58, 0, false);
    box(ch, 0.95, 0.72, 0.14, C.w2, 0, 1.02, -0.42, false);
    cyl(ch, 0.06, 0.06, 0.52, C.w3, 0, 0.27, 0, 12);
    cyl(ch, 0.4, 0.42, 0.06, C.w3, 0, 0.04, 0, 20);
    g.add(ch);

    /* 이름 명판 */
    const plateTex = makeTextTexture(leader ? '👑 피클 실장' : a.short, { w: 256, h: 80, bg: leader ? '#ecfdf5' : '#ffffff', fg: leader ? '#047857' : a.dark || '#334155', accent: a.color, fontSize: 44 });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(leader ? 1.25 : 0.86, leader ? 0.39 : 0.27), new THREE.MeshBasicMaterial({ map: plateTex, toneMapped: false }));
    plate.position.set(0, topY + 0.15, d / 2 - 0.02);
    plate.rotation.x = -0.5;
    g.add(plate);

    g.position.set(SEAT_X[id], 0, leader ? LEADER_DESK_Z : DESK_Z);
    room.add(g);
    desks[id] = { g, lid, screen, screenMat, glow, color: a.color, leader };
  }
  OFFICE_AGENTS.forEach((a) => buildDesk(a.id, a.id === 'pickle'));

  /* ---------- 회의 탁자 ---------- */
  {
    const g = new THREE.Group();
    cyl(g, TABLE.r, TABLE.r, 0.14, C.white, 0, 0.94, 0, 48);
    cyl(g, TABLE.r - 0.15, TABLE.r - 0.15, 0.03, M('#eef2f8'), 0, 1.015, 0, 48).castShadow = false;
    cyl(g, 0.16, 0.16, 0.86, C.w3, 0, 0.45, 0, 16);
    cyl(g, 0.85, 0.92, 0.08, C.w3, 0, 0.04, 0, 36);
    // 탁자 위 노트·컵
    box(g, 0.44, 0.04, 0.6, C.w2, -0.5, 1.05, 0.2, false);
    cyl(g, 0.09, 0.08, 0.2, C.w2, 0.7, 1.1, -0.4, 14).castShadow = false;
    const tag = makeTextTexture('회의 탁자', { w: 384, h: 96, bg: '#ffffff', fg: '#1e40af', accent: '#3b82f6', fontSize: 48 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), new THREE.MeshBasicMaterial({ map: tag, toneMapped: false }));
    p.rotation.x = -Math.PI / 2; p.position.set(0, 1.036, 0.45); g.add(p);
    // 원형 스툴 7개
    offAgents().forEach((a) => {
      const s = meetSeat(a.id);
      const st = new THREE.Group();
      cyl(st, 0.42, 0.42, 0.14, C.w2, 0, 0.58, 0, 24).castShadow = false;
      cyl(st, 0.07, 0.07, 0.52, C.w3, 0, 0.3, 0, 12);
      cyl(st, 0.3, 0.3, 0.05, C.w3, 0, 0.03, 0, 20);
      st.position.set(s.x - TABLE.x, 0, s.z - TABLE.z);
      g.add(st);
    });
    g.position.set(TABLE.x, 0, TABLE.z);
    room.add(g);
  }
  function offAgents() { return OFFICE_AGENTS; }

  /* ---------- 소파 휴게 구역 ---------- */
  {
    const g = new THREE.Group();
    // 러그
    box(room, 6.8, 0.045, 4.6, M('#e6f6ec', { roughness: 0.95 }), SOFA.x, 0.03, SOFA.z + 0.5, false);
    box(g, 4.7, 0.52, 1.75, C.white, 0, 0.4, 0);
    box(g, 4.7, 1.15, 0.42, C.white, 0, 0.86, -0.86);
    for (const a of [-1, 1]) box(g, 0.42, 0.95, 1.8, C.white, a * 2.2, 0.62, 0);
    for (const a of [-0.9, 0.9]) box(g, 1.25, 0.14, 1.2, M('#d9f2e4', { roughness: 0.9 }), a, 0.72, 0.14, false);
    // 낮은 테이블
    cyl(g, 0.75, 0.75, 0.08, C.white, 0.2, 0.56, 2.35, 32);
    cyl(g, 0.08, 0.08, 0.52, C.w3, 0.2, 0.28, 2.35, 12);
    cyl(g, 0.11, 0.1, 0.2, C.w2, 0.4, 0.7, 2.35, 14);
    // 빈백 2개
    for (const [bx, bz] of [[-2.6, 2.9], [1.8, 3.5]]) {
      const b = sph(g, 0.86, M('#e8eefb'), bx, 0.42, bz, 18, 12); b.scale.y = 0.6;
    }
    g.position.set(SOFA.x, 0, SOFA.z);
    room.add(g);
    // 소파 위 명판
    const tag = makeTextTexture('☕ 휴게 구역', { w: 384, h: 96, bg: '#ffffff', fg: '#047857', accent: '#34d399', fontSize: 46 });
    const p = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.42), new THREE.MeshBasicMaterial({ map: tag, toneMapped: false }));
    p.position.set(SOFA.x, 1.52, SOFA.z - 1.1); g.add(p);
  }

  /* ---------- 캐릭터 ---------- */
  const chars = {};
  function makeGuy(a) {
    const g = new THREE.Group();
    const col = new THREE.Color(a.color);
    const mat = M(col, { roughness: 0.5 });
    const matDark = M(new THREE.Color(a.dark || a.color), { roughness: 0.55 });
    const white = M('#ffffff', { roughness: 0.3 });
    const black = M('#1b1d24', { roughness: 0.25 });

    const body = sph(g, 0.4, mat, 0, 0.82, 0, 26, 20);
    body.scale.set(1.0, 1.12, 0.95);
    const head = new THREE.Group();
    head.position.set(0, 1.76, 0);
    const skull = sph(head, 0.62, mat, 0, 0, 0, 32, 24);
    skull.scale.set(1.05, 0.96, 0.98);
    const eyes = [];
    for (const s of [-1, 1]) {
      const w = sph(head, 0.155, white, s * 0.235, 0.02, 0.52, 18, 14); w.scale.z = 0.5; w.castShadow = false;
      const p = sph(head, 0.078, black, s * 0.215, 0.02, 0.6, 14, 12); p.scale.z = 0.4; p.castShadow = false;
      eyes.push(p);
      const cheek = sph(head, 0.09, M('#ff9aa8', { roughness: 0.9 }), s * 0.38, -0.14, 0.48, 12, 10);
      cheek.scale.z = 0.35; cheek.castShadow = false;
    }
    // 입
    const mouth = add(head, new THREE.TorusGeometry(0.1, 0.022, 8, 16, Math.PI), black, 0, -0.12, 0.57);
    mouth.rotation.z = Math.PI; mouth.castShadow = false;
    g.add(head);

    const arms = [];
    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.38, 1.12, 0);
      const m = add(arm, new THREE.CapsuleGeometry(0.11, 0.32, 6, 12), mat, 0, -0.26, 0);
      m.castShadow = false;
      const hand = sph(arm, 0.135, mat, 0, -0.52, 0, 12, 10); hand.castShadow = false;
      g.add(arm); arms.push(arm);
    }
    const legs = [];
    for (const s of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(s * 0.19, 0.42, 0);
      const m = add(leg, new THREE.CapsuleGeometry(0.14, 0.2, 6, 12), matDark, 0, -0.14, 0);
      m.castShadow = false;
      const foot = sph(leg, 0.18, matDark, 0, -0.32, 0.09, 12, 10); foot.scale.set(1, 0.55, 1.3); foot.castShadow = false;
      g.add(leg); legs.push(leg);
    }
    // 대장 왕관 (피클)
    if (a.id === 'pickle') {
      cyl(g, 0.3, 0.24, 0.16, C.gold, 0, 2.42, 0, 16);
      for (let i = 0; i < 5; i++) {
        const ang = (i / 5) * Math.PI * 2;
        const cone = add(g, new THREE.ConeGeometry(0.075, 0.2, 8), C.gold, Math.cos(ang) * 0.26, 2.57, Math.sin(ang) * 0.26);
        cone.castShadow = false;
      }
    }
    g.userData = { id: a.id, body, head, arms, legs };
    scene.add(g);
    return { g, head, arms, legs, eyes, body };
  }
  OFFICE_AGENTS.forEach((a) => { chars[a.id] = makeGuy(a); });

  /* ---------- 이름표 · 말풍선 오버레이 ---------- */
  const ov = {};
  OFFICE_AGENTS.forEach((a, ai) => {
    const tag = document.createElement('div');
    tag.className = 'o3-tag' + (a.id === 'pickle' ? ' is-leader' : '');
    tag.innerHTML = `<i style="background:${a.color}"></i><span class="o3-tag-name">${a.id === 'pickle' ? '👑피클 대장' : a.short}</span>`;
    overlay.appendChild(tag);
    const bub = document.createElement('div');
    bub.className = 'o3-bub';
    overlay.appendChild(bub);
    ov[a.id] = { tag, bub, lastX: -999, lastY: -999, lastTxt: '', lastKind: '', idx: ai };
  });

  /* ---------- 상태(외부 주입) ---------- */
  const state = {
    agents: {}, // id → { zone:'desk'|'meeting'|'sofa', mode, bubble, bubbleKind }
    arriveOrder: [],
  };
  const RT = {};
  OFFICE_AGENTS.forEach((a, i) => {
    const s = deskSeat(a.id);
    RT[a.id] = {
      x: s.x, z: s.z, y: 0, kind: 'desk', mode: 'idle', bubble: '', bubbleKind: '',
      path: [], walking: false, dir: 0, phase: i * 0.7, t0: performance.now() / 1000,
      seatedBlend: 0, walkBlend: 0, bump: 0, sitY: 0, cur: null, target: s,
    };
  });

  /* ---------- 길찾기: 원형 장애물(회의 탁자·소파) 피하기 + 책상 앞 통로 ---------- */
  const OBSTACLES = [
    { x: TABLE.x, z: TABLE.z, r: TABLE.r + 0.45 },
    { x: SOFA.x, z: SOFA.z + 0.15, r: 2.5 },
  ];
  const AISLE_Z = -3.45; // 책상 바로 앞 통로
  function viaOut(seat) {
    if (seat.kind === 'desk') return { x: seat.x, z: AISLE_Z };
    if (seat.kind === 'sofa') return { x: seat.x, z: SOFA.z + 2.6 };
    return null;
  }
  function segDist(px, pz, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const L = dx * dx + dz * dz || 1e-6;
    let t = ((px - ax) * dx + (pz - az) * dz) / L;
    t = Math.max(0, Math.min(1, t));
    return { d: Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t, cx: ax + dx * t, cz: az + dz * t };
  }
  function planPath(from, to, fromKind, toKind) {
    const pts = [{ x: from.x, z: from.z }];
    const vo = viaOut({ kind: fromKind, x: from.x, z: from.z });
    if (vo && Math.hypot(vo.x - from.x, vo.z - from.z) > 0.15) pts.push(vo);
    let cur = pts[pts.length - 1];
    // 장애물 회피: 두 후보 우회점 중 짧은 쪽
    for (const ob of OBSTACLES) {
      const hit = segDist(ob.x, ob.z, cur.x, cur.z, to.x, to.z);
      if (hit.d < ob.r) {
        const dx = to.x - cur.x, dz = to.z - cur.z;
        const L = Math.hypot(dx, dz) || 1;
        const nx = -dz / L, nz = dx / L;
        const c1 = { x: ob.x + nx * (ob.r + 0.25), z: ob.z + nz * (ob.r + 0.25) };
        const c2 = { x: ob.x - nx * (ob.r + 0.25), z: ob.z - nz * (ob.r + 0.25) };
        const len = (c) => Math.hypot(c.x - cur.x, c.z - cur.z) + Math.hypot(to.x - c.x, to.z - c.z);
        const c = len(c1) <= len(c2) ? c1 : c2;
        pts.push(c); cur = c;
      }
    }
    const vi = viaOut({ kind: toKind, x: to.x, z: to.z });
    if (vi && Math.hypot(vi.x - to.x, vi.z - to.z) > 0.15) pts.push(vi);
    pts.push({ x: to.x, z: to.z });
    return pts;
  }

  function setZone(id, seat, mode, bubble, bubbleKind) {
    const r = RT[id];
    r.mode = mode; r.bubble = bubble || ''; r.bubbleKind = bubbleKind || '';
    const changed = !r.target || r.target.kind !== seat.kind || Math.hypot(r.target.x - seat.x, r.target.z - seat.z) > 0.05;
    if (changed) {
      r.target = seat;
      const cur = { x: r.x, z: r.z };
      r.path = planPath(cur, seat, r.kind, seat.kind).slice(1);
      r.walking = r.path.length > 0;
      if (r.walking) r.walkStart = performance.now() / 1000;
      r.arriveKind = seat.kind;
    }
  }
  function updateAgents(list) {
    // list: [{id, zone, mode, bubble, bubbleKind}]
    let sofaIdx = 0;
    for (const s of list) {
      const id = s.id; if (!RT[id]) continue;
      let seat;
      if (s.zone === 'meeting') seat = meetSeat(id);
      else if (s.zone === 'sofa') seat = sofaSeat(id, sofaIdx++);
      else seat = deskSeat(id);
      setZone(id, seat, s.mode, s.bubble, s.bubbleKind);
    }
  }

  /* ---------- 크기/화면 ---------- */
  let W = 1, H = 1;
  function size() {
    const w = el.clientWidth || 1, h = el.clientHeight || 1;
    if (w === W && h === H) return;
    W = w; H = h;
    renderer.setSize(W, H, false);
    renderer.domElement.style.width = W + 'px';
    renderer.domElement.style.height = H + 'px';
    const a = W / H;
    cam.aspect = a;
    const baseA = 1.28;
    if (a < baseA) cam.fov = 2 * Math.atan(Math.tan((26 * Math.PI) / 360) * (baseA / a)) * (180 / Math.PI);
    else cam.fov = 26;
    /* 좁은(폰) 화면: 살짝 축소 + 아래로 내려 상단 HUD·말풍선 잘림 방지 */
    const narrow = W < 520;
    const dist = CAM_DIST * (narrow ? 1.09 : 1);
    const dy = narrow ? 1.05 : 0;
    cam.position.copy(CAM_DIR).multiplyScalar(dist).add(CAM_TARGET);
    cam.position.y += dy;
    cam.lookAt(CAM_TARGET.x, CAM_TARGET.y + dy, CAM_TARGET.z);
    cam.updateProjectionMatrix();
    overlay.style.fontSize = Math.max(9.4, Math.min(16, Math.min(W / 640, H / 540) * 13)).toFixed(1) + 'px';
    overlay.classList.toggle('is-narrow', W < 520);
    draw();
  }

  /* ---------- 선택(클릭) ---------- */
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let downPt = null;
  const dom = renderer.domElement;
  dom.addEventListener('pointerdown', (e) => { downPt = { x: e.clientX, y: e.clientY }; });
  dom.addEventListener('pointerup', (e) => {
    if (!downPt || Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y) > 8) return;
    downPt = null;
    const rect = dom.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ndc, cam);
    const hitDrive = ray.intersectObjects([driveSign], true);
    if (hitDrive.length) { if (opts.onDrive) opts.onDrive(); return; }
    const roots = OFFICE_AGENTS.map((a) => chars[a.id].g);
    const hits = ray.intersectObjects(roots, true);
    if (hits.length) {
      let o = hits[0].object;
      while (o && !o.userData?.id) o = o.parent;
      if (o && o.userData.id && opts.onSelectAgent) opts.onSelectAgent(o.userData.id);
    }
  });
  dom.addEventListener('pointermove', (e) => {
    const rect = dom.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    ray.setFromCamera(ndc, cam);
    const hit = ray.intersectObjects([driveSign, ...OFFICE_AGENTS.map((a) => chars[a.id].g)], true);
    dom.style.cursor = hit.length ? 'pointer' : 'default';
  });

  /* ---------- 애니메이션 ---------- */
  const SPEED = 4.6;
  const tmpV = new THREE.Vector3();
  function scr(x, y, z) {
    tmpV.set(x, y, z).project(cam);
    return [(tmpV.x + 1) * W / 2, (1 - tmpV.y) * H / 2];
  }
  function placeOverlay(id) {
    const r = RT[id], c = chars[id], o = ov[id];
    c.head.getWorldPosition(tmpV);
    const [sx, sy] = scr(tmpV.x, tmpV.y + 0.95, tmpV.z);
    const x = Math.max(30, Math.min(W - 30, sx));
    const y = Math.max(14, Math.min(H - 12, sy));
    const narrow = W < 520;
    const lift = (narrow ? 15 : 20) + (o.idx % 2) * (narrow ? 11 : 14) + (id === 'pickle' ? 3 : 0);
    if (Math.abs(x - o.lastX) > 0.4 || Math.abs(y - o.lastY) > 0.4) {
      o.tag.style.transform = `translate(${x.toFixed(1)}px, ${(y - (narrow ? 0 : 2)).toFixed(1)}px) translate(-50%, -50%)`;
      o.bub.style.transform = `translate(${x.toFixed(1)}px, ${(y - lift).toFixed(1)}px) translate(-50%, -100%)`;
      o.lastX = x; o.lastY = y;
    }
    const txt = r.bubble || '';
    if (txt !== o.lastTxt || r.bubbleKind !== o.lastKind) {
      o.lastTxt = txt; o.lastKind = r.bubbleKind;
      o.bub.textContent = txt;
      o.bub.className = 'o3-bub' + (txt ? ' is-on' : '') + (r.bubbleKind ? ' is-' + r.bubbleKind : '');
    }
  }

  let lastT = performance.now() / 1000;
  let raf = 0, alive = true, lastDraw = 0, frames = 0, fpsT = 0, fps = 0;

  function step(dt, t) {
    for (const a of OFFICE_AGENTS) {
      const id = a.id, r = RT[id], c = chars[id];
      let moving = false;
      if (r.walking && r.path.length) {
        const nxt = r.path[0];
        const dx = nxt.x - r.x, dz = nxt.z - r.z;
        const dist = Math.hypot(dx, dz);
        const stepLen = SPEED * dt;
        if (dist <= stepLen) {
          r.x = nxt.x; r.z = nxt.z; r.path.shift();
          if (!r.path.length) { r.walking = false; r.kind = r.arriveKind || r.kind; }
        } else {
          r.x += (dx / dist) * stepLen; r.z += (dz / dist) * stepLen; moving = true;
        }
        r.dir = Math.atan2(dx, dz);
      }
      const k = 1 - Math.exp(-dt / 0.09);
      r.walkBlend += ((moving ? 1 : 0) - r.walkBlend) * k;
      const wantSit = (!r.walking && (r.target?.kind === 'sofa' || r.target?.kind === 'meeting')) ? 1 : 0;
      r.seatedBlend += (wantSit - r.seatedBlend) * (1 - Math.exp(-dt / 0.13));

      const bob = Math.sin(t * 2.1 + r.phase);
      const walkY = Math.abs(Math.sin(t * 11 + r.phase)) * 0.18 * r.walkBlend;
      const sitDrop = -0.3 * r.seatedBlend;

      // 응답 완료 직후 살짝 점프
      c.g.position.set(r.x, walkY + sitDrop + (r.kind === 'desk' ? 0 : 0), r.z);
      const targetRot = r.walking ? r.dir : (r.target?.kind === 'meeting' ? Math.atan2(TABLE.x - r.x, TABLE.z - r.z) : 0);
      let dr = targetRot - c.g.rotation.y;
      dr = Math.atan2(Math.sin(dr), Math.cos(dr));
      c.g.rotation.y += dr * (1 - Math.exp(-dt / 0.12));
      c.g.scale.y = 1 - 0.12 * r.seatedBlend;

      c.head.rotation.set(0, 0, 0);
      const arm0 = c.arms[0].rotation, arm1 = c.arms[1].rotation;
      const sw = Math.sin(t * 11 + r.phase) * 0.6 * r.walkBlend;
      arm0.x = sw; arm1.x = -sw; arm0.z = -0.12; arm1.z = 0.12;

      if (r.walkBlend < 0.4 && !r.walking) {
        if (r.mode === 'work') {
          const ty = Math.sin(t * 14 + r.phase) * 0.16;
          arm0.x = -1.05 + ty; arm1.x = -1.05 - ty; arm0.z = 0.24; arm1.z = -0.24;
          c.head.rotation.x = -0.08 + Math.sin(t * 4.2 + r.phase) * 0.04;
        } else if (r.mode === 'sleep') {
          arm0.x = -0.35; arm1.x = -0.35; arm0.z = 0.1; arm1.z = -0.1;
          c.head.rotation.x = 0.34 + Math.sin(t * 1.4 + r.phase) * 0.05;
          c.head.rotation.z = 0.1;
        } else if (r.mode === 'rest') {
          arm0.x = -0.85; arm1.x = -0.85; arm0.z = 0.28; arm1.z = -0.28;
          c.head.rotation.x = -0.05 + bob * 0.03;
        } else if (r.mode === 'meet') {
          arm0.x = -0.55; arm1.x = -0.55; arm0.z = 0.2; arm1.z = -0.2;
          c.head.rotation.y = Math.sin(t * 1.1 + r.phase) * 0.16;
        } else if (r.mode === 'replied') {
          arm0.x = -2.2 + Math.sin(t * 12) * 0.2; arm1.x = -2.2 - Math.sin(t * 12) * 0.2;
          c.head.rotation.z = Math.sin(t * 8) * 0.08;
        } else if (r.mode === 'check') {
          arm0.x = -0.5 + Math.sin(t * 5) * 0.1; arm1.x = -0.4;
          c.head.rotation.y = Math.sin(t * 2.6 + r.phase) * 0.22;
        } else {
          c.head.rotation.x = Math.sin(t * 1.2 + r.phase) * 0.04;
          c.head.rotation.z = Math.sin(t * 0.9 + r.phase) * 0.05;
        }
      } else if (r.walkBlend >= 0.4) {
        c.head.rotation.x = 0.06;
      }
      // 눈 깜빡임
      const blink = ((t + r.phase * 0.4) % 3.4) < 0.1;
      c.head.visible = true;
      c.eyes.forEach((e) => { e.visible = !blink; });

      // 노트북 작업 Glow
      const d = desks[id];
      if (d) {
        const on = r.mode === 'work' || r.mode === 'check' ? 1 : 0;
        d.glow.material.opacity += ((on ? 0.32 + Math.sin(t * 5) * 0.08 : 0) - d.glow.material.opacity) * (1 - Math.exp(-dt / 0.2));
        d.screenMat.opacity = on ? 1 : 0.86;
      }
      placeOverlay(id);
    }
  }

  function draw() {
    renderer.render(scene, cam);
  }
  let lastRenderMs = 0;
  const FRAME_MIN_MS = 1000 / 30; // 최대 30fps — 배터리·발열 절약
  function loop(nowMs) {
    if (!alive) return;
    raf = requestAnimationFrame(loop);
    const t = nowMs / 1000;
    if (document.hidden) { lastT = t; return; }
    if (nowMs - lastRenderMs < FRAME_MIN_MS) return;
    lastRenderMs = nowMs;
    let dt = Math.min(0.05, Math.max(0.001, t - lastT));
    lastT = t;
    step(dt, t);
    draw();
    frames++; if (t - fpsT > 1) { fps = frames / (t - fpsT); frames = 0; fpsT = t; }
  }

  const ro = new ResizeObserver(() => { size(); });
  ro.observe(el);
  size();
  // 첫 프레임은 동기 렌더
  step(0.016, performance.now() / 1000);
  draw();
  raf = requestAnimationFrame(loop);

  return {
    update(list) { updateAgents(list); },
    focus(id) { /* 카메라 강조는 생략 — 선택 시 @멘션 삽입 */ },
    dispose() {
      alive = false; cancelAnimationFrame(raf); ro.disconnect();
      scene.traverse((o) => { o.geometry?.dispose?.(); if (o.material) { (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.map?.dispose?.(); m.dispose?.(); }); } });
      renderer.dispose();
      el.innerHTML = '';
    },
    debug() { return { fps, W, H, rt: RT, cam: { pos: cam.position.toArray(), fov: cam.fov } }; },
  };
}

/* 3D 가용성 사전 점검 — WebGL2/1 컨텍스트 생성 가능 여부 */
export function webglSupported() {
  try {
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl') || c.getContext('experimental-webgl');
    return !!gl;
  } catch (e) { return false; }
}
