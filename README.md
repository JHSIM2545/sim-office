# 🏢 SIM Office (심 오피스) v4 — 피클 대장판 · 3D 사무실 · 실시간 단톡방 · 결과 취합

**왼쪽: 밝은 아이소메트릭 3D 사무실** (three.js r170) · **오른쪽: 실시간 단톡방 + 📊 취합 보드 + 📝 규칙 노트**.
7인 AI 직원(피클 실장 = 대장)이 실제 Supabase `office_messages` · `office_presence` 상태대로 움직이고, 지시·진행·보고 응답이 한 화면에서 실시간으로 오갑니다.

| 구분 | 주소 / 경로 |
|---|---|
| 🌐 웹 (GitHub Pages) | https://jhsim2545.github.io/sim-office/ |
| 📋 공용 워크보드 | https://jhsim2545.github.io/sim-office/workboard.html |
| 📦 Android APK | https://github.com/JHSIM2545/sim-office/releases/download/sim-office-latest/SimOffice.apk |
| 📁 Google Drive 자료실 (AI-Office) | https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8 |

> **실데이터 전용(Real-Data-Only)** — 가짜 시드 업무·가짜 AI 응답·가짜 취합 요약은 **0건**입니다.
> 화면에 보이는 AI 발언은 전부 `office_messages`에 실제로 저장된 row뿐이고, 상태·이동·말풍선은 `office_presence`와 실제 지시/응답 시각으로만 계산합니다.
> Supabase에 연결하지 않으면 단톡방에 「미연결 — 로컬 기록만」으로 표시되고, 보낸 메시지는 이 기기 `localStorage`에만 임시 저장됩니다.

## v4에서 바뀐 것 (2027-01-02)

- v7(사진 배경 HTML 디오라마 + 자율 연출)을 **3D 아이소메트릭 사무실(three@0.170.0) + 실시간 단톡방** 분할 레이아웃으로 전면 재구성했습니다. v7 코드는 git `cc60030`에 그대로 남아 있습니다.
- **피클 실장이 대장** — 그냥 말하면 피클 대장이 맡을 사람을 정하고(서버 전달은 `recipients:["pickle"]`), 최종 취합도 피클이 합니다. `@이름` · `@모두`로 바로 지시할 수도 있습니다.
- **실시간**: Supabase Realtime(`postgres_changes` on `office_messages` · `office_presence`) 구독. 실패하면 15초 폴링으로 자동 폴백하며 상단 배지가 `🟢 실시간` / `🟡 폴링` 으로 표시됩니다.
- **📊 취합 보드**: `office_messages`의 실제 `order`를 기준으로 같은 지시에 달린 각 AI의 `progress` · `report` · `handoff` · `alert` · `ack` · `result` · `error` 응답을 자동으로 한 카드에 묶습니다. `📋 취합본 복사`는 실제 수신 결과만 텍스트로 만들고, `📣 미응답 AI 재촉`은 미응답 AI를 멘션한 재촉 문구를 입력창에 채워 줍니다.
- **📝 규칙 노트**: `@ 없이` 「앞으로 …」라고 말하면 자동 기록 + 직접 추가. 로컬 저장, `room_notes` 테이블이 있으면 Supabase와 동기화합니다.
- 입력창(`#chatInput`)은 다시 만들지 않습니다 — Realtime 이벤트·폴링·3D 루프 중에도 포커스·입력값·커서가 유지됩니다.

## 파일 구성

| 파일 | 내용 |
|---|---|
| `index.html` | v4 화면 골격 — 상단 바(실시간 배지 · 🔌 연결 · 📁 Drive · 📋 워크보드) · 3D 사무실 패널 · 단톡방/취합/규칙 노트 패널 · 연결 모달 |
| `styles.css` | v4 디자인 (1440×900 · 1200×1080 · 390×844 대응, 모바일 위=3D/아래=단톡방, 3D 접기·크게) |
| `app.js` | 실데이터 상태 · Realtime/폴링 · 지시 전송(office_send_message) · 취합 스레드 계산 · 단톡방 부분 렌더 · 규칙 노트 |
| `assets/office3d.js` | three.js r170 3D 사무실 (7인 책상 · 실장 자리 · 회의 탁자 · 소파 · Google Drive 자료실 명판 책장 · 상태 말풍선/이동) |
| `assets/vendor/three-0.170.0.module.min.js` | three@0.170.0 번들 (실패 시 jsDelivr CDN 폴백) — 기존 Pages 워크플로가 `assets/` 를 통째로 배포하므로 워크플로 수정 없이 함께 배포됩니다 |
| `supabase_v4_pickle_lead.sql` | Supabase 패치(선택 적용) — `all` 허용 목록 · `result`/`error` 타입 · `room_notes` 테이블 |
| `workboard.html` | 공용 워크보드 (v7 그대로, 상단 📋 워크보드 링크로 이동) |
| `skills/*.md` | 7인 강점 스킬 카드 (`pickle` · `claude` · `gemini` · `gpt` · `muse` · `bird` · `all`) |
| `android/` | Android WebView 래퍼 + 대형 현황판 홈 위젯 (`SimOffice.apk` — 같은 URL을 불러오므로 웹만 갱신해도 반영) |
| `.github/workflows/pages.yml` | GitHub Pages 배포 (`index.html` `styles.css` `app.js` `assets/` `workboard.html` …) |
| `preview_v4_desktop.png` | 1440×900 — 왼쪽 3D 사무실 + 오른쪽 실시간 단톡방 |
| `preview_v4_fold.png` | 1200×1080 — 폴더블 비율, 📊 취합 탭 |
| `preview_v4_mobile.png` | 390×844 — 위 3D 사무실 + 아래 단톡방 + 입력창 |
| `preview_v4_digest.png` · `preview_v4_mobile_digest.png` | 추가 캡처 — 📊 취합 보드 (카드 펼치기 포함) |

## 7인 조직도 (피클 대장 체제)

| 직책 | id | 색 | 3D 자리 | 역할 |
|---|---|---|---|---|
| **👑 피클 실장 (대장)** | `pickle` | 민트 `#10b981` | 가운데 실장 책상 · 회의 탁자 진행석 | 명령 접수 · 배정 · 사전 브리핑 · 취합·최종 보고 · 대외 전화 대행 |
| 클로드 대리 | `claude` | 오렌지 `#f97316` | 왼쪽 책상 | 코딩 · 툴/앱 제작 |
| 재미나이 대리 | `gemini` | 보라 `#8b5cf6` | 왼쪽 책상 | 문서 · 정보관리 · Drive 자료실 |
| GPT 사원 | `gpt` | 초록 `#22c55e` | 왼쪽 책상 | 그림·알바 (무료 한도) |
| 뮤즈 과장 | `muse` | 블루 `#3b82f6` | 오른쪽 책상 | 영업관리(일보·통계) · 영업전략 |
| 버드 사원 | `bird` | 앰버 `#f59e0b` | 오른쪽 책상 | 메일 관리 · 요약 |
| 에이닷올 주임 | `all` | 코랄 `#ef4444` | 오른쪽 책상 | 전화 대신 걸기 · 통화 요약 · 증명서/KTX |

## 3D 사무실 상태 규칙 (실제 데이터만 사용)

| 보이는 모습 | 조건 |
|---|---|
| 🖥 `답 쓰는 중` (책상·노트북 글로우, 타이핑) | `office_presence.status = working` 또는 대상 지시에 `progress` 응답이 최신이고 아직 완료 전 |
| 🚶 `회의 중` (회의 탁자 좌석으로 이동) | `status = meeting` |
| 🛋 `휴식 중` (소파 좌석으로 이동) | `status = resting` |
| 💤 `쉬는 중` | `status = sleeping`, 또는 대상 지시가 없고 `idle` |
| 🙋 `답 냈어요` | 그 AI가 대상인 최근 지시에 `report`/`result` 응답이 도착한 직후 2분 |
| 👀 `확인 중` / `응답 대기` | 지시를 받았는데 아직 응답이 없음 (presence가 최근 15분 내면 `확인 중`, 아니면 `응답 대기`) |
| 🚪 `퇴근` | `status = off_duty` |

- 연결 배지: `office_presence.last_seen_at`이 15분 이내면 **연결됨**, 행은 있지만 오래됐으면 **대기**, 행이 없으면 **미확인**.
- 이름표·캐릭터를 누르면 입력창에 그 AI 멘션이 들어가고, 뒷벽 **Google Drive 자료실 명판**이나 책장을 누르면 Drive 안내가 열립니다.
- WebGL을 쓸 수 없는 기기에서는 2D 상태 카드 폴백을 보여 주고 단톡방·취합은 그대로 동작합니다.

## 지시 ID · 회신 규약 (취합 보드가 묶는 방법)

1. 단톡방에서 지시를 보내면 `office_send_message` RPC로 `msg_type:'order'` · `sender:'boss'` 로 저장되고, **고유 지시 ID** `task_id = ord-MMDD-xxxx` 와 `metadata.thread_id` 가 발급됩니다.
   - `@이름` → `recipients:[그 AI]`, `@모두` → 7인 전원, **멘션 없음 → `recipients:["pickle"]`** (피클 대장이 배정).
2. 각 AI는 응답할 때 같은 지시임을 다음 중 하나로 남깁니다(우선순위 순):
   - `p_task_id = <지시의 task_id>` (예: `ord-0102-k7q2`)
   - `metadata.reply_to` / `metadata.thread_id` = 지시의 `task_id` 또는 메시지 `id`
   - 본문에 지시 `task_id` 또는 `id`(앞 8자) 포함
   - 위가 없으면 **"그 AI를 대상으로 한 가장 최근 지시"** 에 묶습니다(카드에 `최근 지시 묶음` 표시).
3. 응답 `msg_type`: `progress`(진행 · ✍️ 답 쓰는 중) · `report`/`result`/`handoff`/`file_arrived`(✅ 완료) · `alert`/`error`(⚠️ 오류) · `ack`(👀 확인함).
   - `report`/`result`에 `p_drive_url`을 넣으면 카드에 `📁 Drive 열기`가 붙습니다.

### Supabase 적용 (1회)

1. (권장) `supabase_v4_pickle_lead.sql`을 Supabase `SIM-Phone-Assistant` → SQL Editor에서 실행:
   - `office_send_message` · `office_register_direct_task` 허용 목록에 `all`(에이닷올 주임) 추가
   - `msg_type` 제약에 `result` · `error` 추가
   - `room_notes` 테이블 + RLS(읽기 공개 · 한 줄 insert) + Realtime 등록
2. 웹/앱 상단 **🔌** 버튼 → Supabase URL + anon public key 입력. 값은 그 기기 `localStorage('ai-office-real-config')`에만 저장하며 저장소·서버로 보내지 않습니다.
3. 상단 배지가 `🟢 실시간`이면 Realtime 구독 성공, `🟡 폴링`이면 15초 폴링으로 동작 중입니다.

> 이 SQL을 적용하지 않아도 화면·지시 전송(6인)·실시간 구독·취합은 동작합니다. 다만 `@에이닷올`은 수신 허용 목록에 들어가기 전까지 **피클 대장 경유로 자동 재전송**되고 안내가 뜨며, 규칙 노트는 기기 `localStorage`에만 저장됩니다.

## 한계 (솔직하게)

- 이 웹은 **명령 버스**입니다. 실제 AI 응답은 각 AI(클로드·뮤즈·버드 등)가 `office_fetch_unread`/`office_messages`를 읽고 `office_send_message`로 답을 넣어야 생깁니다. 응답이 없으면 카드는 `⏳ 대기 중`으로 남고, 가짜 요약을 만들지 않습니다.
- 취합본 복사는 브라우저 클립보드 권한이 필요합니다(실패 시 토스트 안내).
- 3D는 GPU 가속 환경 기준으로 설계했고, 소프트웨어 렌더러(SwiftShader 등)에서는 품질을 자동으로 낮춥니다(그림자 끔, 30fps 캡).

## 개발 · 검증

```bash
python3 -m http.server 8765        # → http://127.0.0.1:8765/index.html
python3 tests/verify_v4.py         # 로컬 검증 스위트(모의 Supabase REST + Fake WebSocket Realtime) — tests/ 는 .gitignore 대상
```

`tests/verify_v4.py`가 확인하는 것: 미연결 빈 상태(가짜 데이터 0) · 7인 배지 · 지시 3건 취합(응답 2/2, 1/3) · 카드 펼치기 · 취합본 복사(실제 응답만) · 미응답 재촉 멘션 · Realtime 즉시 반영(메시지 INSERT/presence UPDATE) · RPC 지시 전송(`recipients:["pickle"]` 포함) · 규칙 노트 · 6초+ 연속 타이핑 포커스 유지 · 해상도 3종 넘침 없음 · `🟡 폴링` 폴백 · WebGL 불가 폴백.

## 이전 버전

- v7 (사진 배경 디오라마 · 자율 Living Office) — git 커밋 `cc60030`. `workboard.html` 은 v7 그대로 유지되며 v4 상단의 `📋 워크보드` 링크로 엽니다.
