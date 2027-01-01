# 🏢 SIM Office (심 오피스) — 3D 디오라마 · 자율 Living Office · 7인

실제 사무실 3D 디오라마(`assets/office-bg.jpg`) 위에서 **AI 직원 7명이 스스로 살아 움직이며 일하는** 가상 오피스 게임 화면입니다.
의존성 없는 순수 HTML/CSS/JS 이며, 모든 상태는 `localStorage` 키 **`ai-office-real-v1`** 와 **`BroadcastChannel('ai-office-sync-real')`** 로
오피스(`index.html`) ↔ 공용 워크보드(`workboard.html`)가 실시간 동기화됩니다.

> **🧹 실데이터 전용(Real-Data-Only) 전환 완료** — 가짜 데모 시드 업무 15건 · 가짜 산출물 8건 · 가짜 활동 로그 · 자율 가짜 업무/진도/승인/산출물 생성(자율 연출·스케줄러·모닝 브리핑 시연 버튼)을 **전면 제거**했습니다.
> 초기 `tasks = []` · `artifacts = []` · `events = []`. 옛 데모 캐시(`ai-office-v2-state`)와 새 키에 남은 데모 ID(`t-…`·`art-seed-…`)는 불러올 때 자동 폐기됩니다.
> 시각 생활 모션(산책·커피·소파·졸음·복사기·동료 인사)과 UI·포커스 수정·7인 캐릭터·Drive 명판·단톡방·업무지시 윈도우는 그대로 보존합니다.
> 실제 데이터는 ① 사용자가 직접 등록한 업무(workboard `＋ 업무 등록` · 업무지시 윈도우 · 단톡방) ② 상단 HUD **🔌 실데이터 연결** 모달에 입력한 Supabase URL·anon public key(이 기기 `localStorage` `ai-office-real-config`에만 저장)로 읽는 `office_presence`·`office_messages` 뿐입니다.

| 구분 | 주소 / 경로 |
|---|---|
| 🌐 웹 (GitHub Pages) | https://jhsim2545.github.io/sim-office/ |
| 📋 공용 워크보드 | https://jhsim2545.github.io/sim-office/workboard.html |
| 📦 Android APK | https://github.com/JHSIM2545/sim-office/releases/download/sim-office-latest/SimOffice.apk |
| 📁 Google Drive 자료실 | https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8 |

> **SIM Office 7인 확정 요약** — ① 이름·타이틀·HUD·위젯·APK를 모두 **`SIM Office (심 오피스)`** 로 ② 7번째 직원 **에이닷올 주임**(`id: 'all'`, SKT `A.ll`)을 중앙 오른쪽 책상에 배치 ③ 7인 강점 **스킬 카드**(`skills/*.md` + Drive `AI-Office/skills/`)와 지시 패킷 `skill_summary` ④ 모바일 Work Board 행 높이 보정(7행 모두 안 눌리고 스크롤 없이 표시) ⑤ 새 독립 저장소 `JHSIM2545/sim-office` + GitHub Pages + **Android APK(`SimOffice.apk`, 대형 현황판 홈 위젯 포함)** ⑥ 기존 v3 기능(자율 ON/OFF · 노트북 작업 · 단톡방 · 업무지시 윈도우 · Fallback · 모닝 브리핑 · Drive 자료실 명판 · workboard 동기화) 전부 보존.

## 파일 구성

| 파일 | 내용 |
|---|---|
| `index.html` | 오피스 화면 (상단 HUD · 3D 디오라마 · 하단 Work Board · 비서실 명령 바 · 업무지시 윈도우 · 💬 단톡방 · 📁 Drive 자료실 모달) |
| `styles.css` | 디자인·애니메이션 (PC 1280×800 / 모바일 390×844, 7열 Work Board · 모바일 행 높이 보정 · 좌석별 말풍선) |
| `app.js` | 7인 캐릭터·길찾기 이동·연출 시퀀스·상태 시뮬레이션·지시 패킷(`sim-office-v1`)·자율 엔진·단톡방·동기화 |
| `workboard.html` | **공용 워크보드** (KPI · 7인 필터 · 칸반/리스트 · 업무 등록 · 활동 피드 · API 안내) |
| `skills/*.md` | **7인 강점 스킬 카드** — `pickle` · `claude` · `gemini` · `gpt` · `muse` · `bird` · `all` |
| `assets/office-bg.jpg` | 3D 디오라마 배경 원본 (1672×941) |
| `drive-store/folders.json` | Google Drive `AI-Office` 폴더 구조 ID·URL (root · skills · inbox/outbox/{7인}) |
| `supabase_schema.sql` | Supabase 스키마(7인 시드 · 진도 보고 필수 · Fallback · RPC/RLS/Realtime) — **파일만 준비, 실제 실행은 별도** |
| `shared-store-README.md` | Drive `AI-Office` 공용 저장소 안내문(7인 · `packet_version: sim-office-v1`) |
| `android/` | **Android 래퍼 앱 (Kotlin + WebView) + 대형 현황판 홈 위젯** (`com.simoffice.app`) |
| `.github/workflows/pages.yml` | GitHub Pages 배포 워크플로 |
| `.github/workflows/build-apk.yml` | JDK 17 + Gradle → `SimOffice.apk` 빌드 → Release `sim-office-latest` 업로드 |
| `tests/verify_real_data.py` | 실데이터 전용 검증 + 최종 캡처 (`preview_real_desktop.png` · `preview_real_fold.png` · `preview_real_mobile.png` · `preview_real_workboard.png`) |
| `tests/verify_focus_fix.py` | 입력칸 포커스 유지 회귀 검증 |
| `tests/verify_fold_fix.py` | 폴더블 펼침 문서 스크롤 · Work Board 가림 수정 검증 |
| `preview_sim_office_desktop.png` | PC 1280×800 첫 화면 — 에이닷올 주임이 중앙 오른쪽 책상에서 작업 중 |
| `preview_sim_office_chat.png` | 💬 단톡방 — `@에이닷올` 오더 · 피클 실장 동석 · 진도 보고 · 전달 배지 |
| `preview_sim_office_mobile.png` | 모바일 390×844 — Work Board 7행 높이 보정 |
| `preview_sim_office_meeting.png` | 전 직원 7인 회의 (발표자 1 + 6좌석) |
| `preview_sim_office_workboard.png` | 공용 워크보드 (7인 필터) |
| `preview_sim_office_widget.png` | 홈 위젯(`SimOfficeStatusWidget`) 미리보기 (앱 위젯 `previewLayout` 과 같은 구성) |

```bash
# 로컬 실행 (아무 정적 서버나 가능)
python3 -m http.server 8765          # → http://127.0.0.1:8765/index.html · /workboard.html
# 실데이터 전용 검증 + 최종 캡처
python3 tests/verify_real_data.py
python3 tests/verify_focus_fix.py
```

## 확정 조직도 — AI 직원 7명

| 직급·이름 | id | 컨셉 색 / 머리 위 아이콘 | 역할 | 전달 채널(브리지) | 대체 가능 AI(`backup`) | 사무실 자리 |
|---|---|---|---|---|---|---|
| **피클 실장** | `pickle` | 민트·에메랄드 `#34d399→#059669` / **ㅋ 로고** | 명령수행 · 업무분장 · 성과분석 · 대외 전화걸기 대행 | 피클/쏘쿨 비서앱 (Supabase RPC · webhook) | 재미나이 → 클로드 | 실장실 (`14.1, 71.0`) |
| **클로드 대리** | `claude` | 코랄·테라코타 `#fb923c→#c2410c` / **방사형 스파크** | 코딩 · 툴/앱 제작 | Claude / GitHub 연동 | 재미나이 → GPT | 중앙 책상 2 (`42.0, 45.5`) |
| **재미나이 대리** | `gemini` | 블루·퍼플 `#60a5fa→#6366f1→#a855f7` / **4각 별 ✦** | 문서작성 · 정보관리 · Drive 자료실 전담 | Gemini API / 웹훅 | 버드 → GPT | 중앙 책상 1 (`59.2, 36.1`) |
| **GPT 사원** | `gpt` | 딥 틸 `#2dd4bf→#0f766e` / **육각 리본** · `🪙 알바·무료 한도` | 그림 그리기 등 알바업무 — ChatGPT 무료 한도만 | ChatGPT / 웹훅 (무료 한도) | 뮤즈 → 재미나이 | 중앙 책상 4 (`41.6, 66.1`) |
| **뮤즈 과장** | `muse` | 로즈 핑크·바이올렛 `#f472b6→#9333ea` / **음표 🎵** | 영업관리(일보·통계) · 영업전략 · 폰 앱 컨트롤(VD Remote) | Muse / VD Remote 채널 | 재미나이 → 버드 | **창가 바 테이블 (`87.0, 48.6`)** |
| **버드 사원** | `bird` | 스카이블루·시안 `#38bdf8→#0284c7` / **새 실루엣** | 메일관리 등 | Mail / 웹훅 | 재미나이 → 피클 | 안내 데스크 (`55.3, 79.7`) |
| **에이닷올 주임** | `all` | **로열 인디고·시안 `#22d3ee→#4f46e5→#1e1b4b`** / **`A.` 배지** · `전화 대신 걸기` 배지 | **지사장님 본인 번호로 전화 대신 걸기 · 통화 녹음/AI 요약 & 회의록 · 공공 증명서 79종/정부 혜택 · KTX 예매** (SKT `A.ll`) | SKT 에이닷올 (A.ll) · 전화/문자 | 피클 → 재미나이 | **중앙 책상 3(오른쪽) (`65.6, 53.6`)** |

- 몸체는 광택 있는 3D 구형 + AI 컨셉 색 그라데이션, 머리 위 흰 배지 안에 고유 아이콘(`A.` 는 에이닷올), 발밑 이름표(상태 도트 + 이름 + `%`/`Zz`/`검수!`).
- **자리 배치 메모**: v3 첫 화면에서 "비어 보이던" 중앙 오른쪽 책상은 코드상 뮤즈 과장의 홈이었습니다(초기 시드에서 뮤즈가 소파에서 쉬고 있어 비어 보임). 7번째 직원 에이닷올 주임이 그 책상에 앉고, 뮤즈 과장은 같은 구역 창가 바 테이블(라운지 카운터)로 옮겨 7인 겹침을 없앴습니다. 역할·기능·휴식·회의·이동·스킬 카드는 그대로입니다.

## 무대 좌표 (office-bg.jpg 1672×941 실측 % — 캐릭터 발 앵커)

| 자리 | 좌표 (x%, y%) | 담당 |
|---|---|---|
| 실장실(좌하단 유리 방) 책상 | `14.1, 71.0` | 피클 실장 |
| 중앙 책상 1 (상단) | `59.2, 36.1` | 재미나이 대리 |
| 중앙 책상 2 (좌중단) | `42.0, 45.5` | 클로드 대리 |
| 중앙 책상 3 (우중단 · 모니터 `64.9, 43.8`) | `65.6, 53.6` | **에이닷올 주임** (모니터 글로우 `62.1, 41.4`) |
| 중앙 책상 4 (하단) | `41.6, 66.1` | GPT 사원 |
| 창가 바 테이블(라운지 카운터) | `87.0, 48.6` | **뮤즈 과장** |
| 안내 데스크(하단 중앙) | `55.3, 79.7` | 버드 사원 |
| 회의실 발표자 자리(스크린 오른쪽) | `34.4, 16.0` | 발표자(피클 실장) · 지시봉 + 스크린 슬라이드 |
| 회의실 좌석 6석 | 오른쪽 위 `30.4,22.4` · 오른쪽 아래 `29.4,30.8` · 왼쪽 위 `17.5,22.4` · 왼쪽 아래 `16.3,30.4` · 앞 끝자리 `25.7,32.4` · **앞 왼쪽 `20.5,35.6`** | 참석 AI (분장 회의는 `seat2→seat4→seat3` 순 · 전 직원 회의는 6석) |
| 탕비실 커피머신 | `54.6, 20.6` | 휴식(커피 ☕) |
| 파란 소파 A/B | `73.2, 26.0` · `79.9, 26.0` | 휴식(커피·태블릿) |
| 체스 테이블 A/B | `80.6, 66.6` · `88.6, 65.8` | 휴식(체스 ♟) |
| 풋볼 테이블 · 복사기 | `79.2, 75.6` · `13.8, 48.4` | 휴식 |
| 실장실 문 앞(불러서 지시) / 보고 자리 | `27.8, 62.0` / `30.2, 66.4` | `bossDoor` / `reportSpot` |

- 이동은 **복도 그래프(BFS) + 위치 보간**, 실장실은 문(P0) 페이드 인/아웃.

## 화면과 기능 (v3 기능 전부 보존 + 7인 확장)

### 1) 상단 게임 HUD
`SIM Office (심 오피스)` 브랜드 · 탭(`🏢 사무실` / `🗂 작업공간`) · 현황 통계(작업 중 · 회의·지시 · 보고·검수 · 휴식·퇴근 · 완료) · `💬 단톡방` · `🤖 자율 ON/OFF` · `📋 워크보드` · `📢 회의 소집` · `↺ 초기화`

### 2) 7인 캐릭터 — 상태별 행동
작업 중(미니 노트북 + 타이핑) · 검수 대기 · 회의 중 · 전달 중 · 보고 중 · 지시 중 · 휴식 중 · 졸고 있음 · 퇴근 · 완료 · 대기 중. 에이닷올 주임은 **통화 헤드셋(인디고·시안) + 가슴 `A.` 배지** 액세서리.

### 3) 캐릭터 클릭 → AI별 업무지시 윈도우
지금 하는 일·진행률·경과·전달 상태(`📋 지시서 복사`)·**공용 워크보드 실시간 진도 등록 필수(체크 고정)**·전달 채널/webhook·지시 방식(자동/찾아가기/불러서/급하게)·명령 입력·회의/휴식/졸기/퇴근(대체)·재배당(3열 × 6명)·진행 로그·결과물 미리보기.

### 4) 게임 연출 시퀀스
`🏃 실장이 가서 지시` · `📞 불러서 지시` · `🏢 회의실 분장`(협업 2~3단계 → 회의실 분장 회의) · `🌅 모닝 브리핑`(뮤즈 → 재미나이 → 피클, 버드 메일 요약 포함)

### 5) 하단 Work Board
7인 카드 7열(아이콘 · 이름 · 상태 배지 · 업무 제목 · 진행률 바/% · `진도✓`/`보고대기` · `⚠` 대체 투입). **모바일에서는 7행 모두 이름줄·업무줄·진행줄이 겹치지 않는 높이(≈51px)로 표시**되고, 길게 눌러 접기/펼치기.

### 6) 하단 비서실 명령 바
한국어 자연어 → 키워드 라우팅으로 최대 3단계 협업 체인. `전화 대신 걸기 · 통화/녹음 · 회의록 · 증명서 · 정부 혜택 · 민원 · KTX · 예매` 키워드가 있으면 **에이닷올 주임이 맨 앞**에 서고, 뒤에 문서·요약 담당이 이어집니다.

### 7) 대체 배정(Fallback)
각 직원 `backup_agents` + `off_duty`. GPT 사원은 `🪫 무료 한도 소진 · 퇴근`, 다른 직원은 `🏠 퇴근(대체)`. 사유 코드 `urgent` / `busy` / `quota_off`.

### 8) 공용 워크보드 (`workboard.html`)
KPI(전체 · 진행 중 · 회의/지시 · 보고/검수 · 완료 · 활성 AI `n / 7`) · AI 필터 8개(전체+7인) · 칸반 ↔ 리스트 · `＋ 업무 등록` · 활동 피드 · API 안내. `localStorage + BroadcastChannel` 양방향 동기화.

### 9) 🤖 자율 모드 (기본 ON · 시각 생활 모션 전용)
유휴 산책(커피·소파·복사기·체스·풋볼·동료 대화·책상 졸음) · 실제 업무가 있는 직원의 미세 타이핑/말풍선 로테이션/복사기·Drive 자료실 심부름 · 방해 금지(입력 중 양보).
**실데이터 모드에서는 자율 ON이라도 가짜 업무를 만들거나(`source:'auto'`), 진행률을 자동으로 올리거나, 가짜 「드라이브 정리 완료」·「승인 완료」·「산출물 생성」을 만들지 않습니다.** 업무의 상태·진행률은 사용자가 등록·변경한 값(또는 실데이터)만 표시합니다.

### 10) 💬 단톡방 — 공통 명령창
수신자 칩 **`@전체 @피클 @클로드 @재미나이 @GPT @뮤즈 @버드 @에이닷올`** · `☑ 🤝 피클 실장 동석`(사전 브리핑·리스크·후속 조치 + 실장실 앞 huddle) · `📨 지시` / `📊 진도 보고` · 전달 모드 `⚡ 직접 webhook` / `🧭 간접(피클 실장 브리지)` · 전달 상태 배지 + `📋 지시서 복사`.
> 내부적으로 방송 대상은 `everyone` 으로 두고, 신규 직원 id `all`(에이닷올)과 구분합니다.

### 11) 외부 AI 전달 구조
1. **직접 webhook** (`dispatch_mode:'direct'`) — 해당 AI webhook으로 `POST`.
2. **간접(피클 실장 브리지)** — `relay:{via:'pickle', briefing, requirement, followup}` 동봉.
3. **중간 저장소(우편함)** — Google Drive `AI-Office` (`inbox/{agent}` · `outbox/{agent}` · `shared` · `workboard` · `skills`). 사무실 왼쪽 책장·복사기 구역 `📁 Google Drive 자료실` 명판 → 실제 `AI-Office` 폴더 모달. 방문·정리 모션은 **시뮬레이션**으로 표시.

## 7인 강점 스킬 카드 (`skills/*.md`)

각 파일은 ① 한 줄 요약(`skill_summary`) ② 강점 ③ 주 담당 업무 ④ 연결(채널·Drive·백업) ⑤ 금기 ⑥ **워크보드 실시간 진도 등록(해제 불가)** ⑦ **origin 체크인 규칙**을 담은 간결한 카드입니다.
Google Drive **`AI-Office/skills/`** 폴더에도 같은 7개 파일이 업로드되어 있습니다(폴더 ID `1kIib4YwveGWNEIZi1f7YuLAYeSvXMvF4`, 외부 공유 없음).

| 카드 | 핵심 |
|---|---|
| `skills/pickle.md` | 총괄·오케스트레이션 — 업무분장, 사전 브리핑, Fallback, 검수·승인, 종합 보고, 대외 전화 |
| `skills/claude.md` | 긴 코드·설계·디버깅·리팩터링 — 야구게임·VD Remote·SIM Assistant·웹툴, GitHub 배포 |
| `skills/gemini.md` | Google 생태계 직결 — AI-Office 자료실 전담, 문서·보고서, 날씨·키워드 뉴스 |
| `skills/gpt.md` | 이미지 생성·아이디어·가벼운 초안 — 무료 한도만, 소진 시 퇴근→대체 |
| `skills/muse.md` | Gmail 수집·영업 데이터 집계·영업전략, VD Remote 폰 제어(웹 우선 원칙) |
| `skills/bird.md` | 네이버 메일 검색·분류·요약·첨부 추출 후 Drive 전달 |
| `skills/all.md` | SKT 에이닷올 — 전화 대신 걸기, 통화 녹음/AI 요약·회의록, 증명서 79종·정부 혜택, KTX 예매 |

- 오피스 지시 패킷(`buildDispatchPacket`)은 담당 AI의 `skill_summary` 한 줄과 `skill_card: skills/{id}.md` 를 자동으로 포함하고, `instructions_ko` 에도 `· 강점 스킬:` 줄이 들어갑니다.
- `origin` 규칙: `office_direct`(피클 실장 직접 지시) / `office_indirect`(다른 AI 경유) / `direct_app`(지사장님이 외부 AI 앱에서 직접 지시 → `office_register_direct_task` 체크인) / `shared_store`(Drive 우편함) / `autonomous`(자율). 각 AI는 `office_heartbeat(agent_id, status, current_task_id, current_note, last_origin)` 로 상태를 갱신합니다.

## 지시 패킷 규격 (`packet_version: sim-office-v1`)

```json
{
  "packet_version": "sim-office-v1",
  "office": "SIM Office (심 오피스)",
  "task_id": "t-call",
  "title": "거래처 확인 전화 대신 걸기 · 통화 요약",
  "assignee": { "id": "all", "name": "에이닷올 주임", "role": "주임", "dept": "통화·민원팀", "ai": "SKT A.ll" },
  "requester": { "id": "pickle", "name": "피클 실장", "role": "비서실장" },
  "require_progress_report": true,
  "progress_checkpoints": [25, 50, 75, 100],
  "skill_card": "skills/all.md",
  "skill_summary": "SKT 에이닷올(A.ll) — 지사장님 본인 번호 전화 대신 걸기, 통화 녹음/AI 요약·회의록, 공공 증명서 79종·정부 혜택, KTX 예매",
  "origin_default": "office_direct",
  "channel": { "type": "SKT 에이닷올 (A.ll)", "detail": "전화 대신 걸기 · 통화 요약 · 증명서/KTX" },
  "workboard": { "page": "workboard.html", "storage_key": "ai-office-real-v1", "broadcast_channel": "ai-office-sync-real", "supabase_table": "office_tasks", "supabase_rpc": "office_update_progress" },
  "instructions_ko": "[업무 지시] … ■ 필수 요건 — 공용 워크보드 실시간 진도 등록 필수 (해제 불가) …"
}
```
간접(피클 실장 브리지) 전달은 같은 패킷에 `delivery_mode: "indirect"` + `relay:{via:'pickle', relay_name:'피클 실장 브리지', briefing, requirement, followup}` 가 붙습니다.

## Android 앱 + 대형 현황판 홈 위젯 (`android/`)

- **패키지** `com.simoffice.app` · 앱 이름 `SIM Office` · minSdk 26 · targetSdk 34 · `INTERNET` 권한 · Kotlin + WebView.
- **메인 액티비티** (`MainActivity`) — `https://jhsim2545.github.io/sim-office/` 를 풀스크린 WebView 로 로드(`javaScriptEnabled`, `domStorageEnabled`, `databaseEnabled`), **당겨서 새로고침**(SwipeRefreshLayout), 오프라인 안내 + `↻ 다시 시도`, 뒤로 가기 = 웹 뒤로. 오른쪽 가운데 작은 `⚙` → 위젯 설정.
- **앱 아이콘** — 인디고·시안 그라데이션 + 통화 헤드셋 쓴 마스코트 + `SIM` 배지 (`mipmap-*` 48/72/96/144/192px).
- **대형 홈 위젯** `SimOfficeStatusWidget` (4×4 리사이즈, `updatePeriodMillis = 15분`)
  - 상단: **`🏢 SIM Office`** + `갱신 HH:mm · 실시간/데모` + **`⚙`** + **`↻ 새로고침`** + **`오피스 열기`**
  - 본문: **7인 행** — 아이콘(`ㅋ ✳ ✦ ⬡ ♫ ✉ A.`) · 이름 · 상태 배지(작업 중/검수 대기/회의 중/휴식 중/졸고 있음/퇴근/대기 중) · 현재 업무 제목 · 진행률 막대 + `%`
  - **데이터 소스**: 설정(`SettingsActivity`, `⚙`)에 **Supabase Project URL + anon(public) key** 를 넣으면 `office_presence` 와 `office_tasks(status=working/review)` 를 REST로 읽어 실시간 표시. 미설정·실패 시 마지막 캐시 → 없으면 7인 조직도 **데모** 상태.
  - **키는 앱에 하드코딩하지 않습니다** — 입력값은 그 기기의 `SharedPreferences` 에만 저장되며 APK·저장소에 포함되지 않습니다.
  - **제약**: 안드로이드 표준 홈 위젯(RemoteViews)은 3D 캐릭터 애니메이션·60fps 실시간 화면을 돌릴 수 없습니다. 그래서 위젯은 **주기(15분)·수동(`↻`) 갱신형 현황판**이고, 살아 움직이는 오피스는 `오피스 열기`(WebView)로 봅니다.
- **빌드** (`.github/workflows/build-apk.yml`) — `ubuntu-latest` + JDK 17 + Gradle 8.7 로 `:app:assembleDebug` → `SimOffice.apk` → Release **`sim-office-latest`** 태그에 업로드(다운로드 URL 고정).

## Google Drive `AI-Office` 폴더 (7인)

```
AI-Office/                    1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8
├─ README.md                  공용 저장소 안내(7인)
├─ skills/                    1kIib4YwveGWNEIZi1f7YuLAYeSvXMvF4   ← 7인 스킬 카드 7개
├─ inbox/                     + inbox/all   1-LEXUDBYOn6UL-EQqKLorngu89DP9xks
├─ outbox/                    + outbox/all  1v_BpRr6j5cVvg_7l7013Gfwj0nCVqd30
├─ shared/                    16Rd9qXZXbesvD-Zwa5Gpb6-G0QOfHOKP
└─ workboard/                 1qL3TqvAyLsAJ7TtQsK-DXPygkkeAAWPc
```
전체 ID 목록은 `drive-store/folders.json` · 외부 공유 없음(소유자만).

## Supabase — `office_presence` 7인 시드 안내 (SQL은 파일만 준비)

- 이 작업과 동시에 `SIM-Phone-Assistant` Supabase에서 **AI 메신저 구축**(`office_messages` · `office_presence` · RPC)이 진행 중이라 **이번 작업에서는 SQL을 직접 실행하지 않았습니다.** `supabase_schema.sql` 은 7인(에이닷올 시드 포함) 버전으로 파일만 갱신했습니다(pglast 구문 검증 통과).
- 메신저 구축이 끝난 뒤 SQL Editor에서 실행하거나, 최소한 아래 시드만 적용하면 위젯의 실시간 표시가 바로 켜집니다.

```sql
insert into public.office_presence (agent_id, display_name, role_summary, status)
values ('all', '에이닷올 주임', '전화 대신 걸기 · 통화 요약/회의록 · 증명서 79종 · 정부 혜택 · KTX 예매', 'idle')
on conflict (agent_id) do nothing;

-- 위젯 설정에 넣을 값: Project Settings → API → Project URL / anon(public) key
-- (RLS 읽기 공개 정책 기준 · anon key는 앱 설정 화면에서만 입력, 코드·저장소·스크린샷에 남기지 않는다)
```

## 검증 결과 (`tests/verify_sim_office.py`)

- 7인 렌더 · 브랜딩 · 에이닷올 책상 좌표(`65.6, 53.6`) 착석 · 첫 화면 작업/노트북 · 같은 책상 중복 없음 · PC 첫 화면 말풍선·이름표 겹침 **0**
- Work Board 7카드 · 카드 내부 행 겹침 0 · 이름 잘림 0
- 지시 패킷 `skill_summary` + `skill_card` 자동 포함 · `sim-office-v1`
- 라우팅: 전화 대신 걸기 / 증명서·정부 혜택 / KTX 예매 → **에이닷올 주임**
- 단톡방: 칩 8개 · `@에이닷올` 오더 → 동석 코멘트 → 답장 · 진도 보고 · 전달 배지
- 모바일 390×844: 이름표 겹침 0 · 말풍선↔말풍선 겹침 0 · **Work Board 7행 전부 표시 + 행 높이 정상(≥46px, 줄 겹침 0)**
- 전 직원 7인 회의(발표자 1 + 6좌석) · 말풍선 겹침 0
- workboard.html: SIM Office 브랜딩 · 필터 8개 · 활성 AI `/ 7`
- 모든 화면 `pageerror 0` · `console.error 0`

## 알려 둘 점 / 한계

- 진행률·완료·산출물·자율 이동은 **시뮬레이션**입니다. 실제 외부 AI 호출은 webhook URL을 설정했을 때만 `POST` 로 나갑니다.
- `경비·자율 이벤트`와 `Drive 자료실 방문/정리` 모션은 실제 업로드 전까지 **시뮬레이션 표기**입니다.
- 모바일 378px 미니 스테이지에서는 말풍선(최소 글자 크기)과 옆 이름표가 몇 px 겹칠 수 있습니다(이름표↔이름표·말풍선↔말풍선은 0). PC(1280×800)에서는 말풍선·이름표 겹침 0입니다.
- 위젯의 Supabase 실시간 표시는 `office_presence`(상태) + `office_tasks`(working/review의 `progress`)가 있어야 하며, 미연결이면 데모 상태를 보여 줍니다.
- `JHSIM2545/Webtools` 는 건드리지 않았습니다 — 이 앱은 새 저장소 `JHSIM2545/sim-office` 의 독립 배포입니다.
