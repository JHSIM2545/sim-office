# AI-Office 공용 중간 저장소 (Shared Store) 사용 안내

지사장님 Google Drive 계정 안의 **SIM Office (심 오피스) 전용 비공개 작업 창고**입니다.
webhook이 없는 AI와 오피스(`index.html`·`workboard.html`) 사이에서 지시서(JSON)와 결과 파일을 주고받는 데 씁니다.
**외부 공유는 하지 않습니다** — 본인 계정 전용 비공개 폴더입니다.

---

## 1. 폴더 구조와 폴더 ID

```
AI-Office/                              1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8
├─ README.md                            (이 안내문)
├─ skills/                              1kIib4YwveGWNEIZi1f7YuLAYeSvXMvF4   ← 7인 강점 스킬 카드 (pickle·claude·gemini·gpt·muse·bird·all.md)
├─ inbox/                               1DlxOYUenSLsrirNZVTsbHcSr3L9M0nup   ← 오피스가 AI에게 넣는 지시서
│   ├─ pickle/   19qdWJsc5WGPPYHlYGGWMcxDh5jGzZ54U
│   ├─ claude/   1gwbmuJxsq230REx8f4miHwq7qCU-9DEG
│   ├─ gemini/   1rREb9NCV80WKwET0z5DcOTroFCNXllyj
│   ├─ gpt/      1ZRbuInpqfqimzltCbgE2NR7VTaRv35QX
│   ├─ muse/     1SjV2QKHLLMe2KNCwqQWWvlIqmElYMTnM
│   ├─ bird/     1Bdq2FvZIedpGwjKSirCcxFER0oqTyXZ7
│   └─ all/      1-LEXUDBYOn6UL-EQqKLorngu89DP9xks   ← 에이닷올 주임 (7번째)
├─ outbox/                              18BmaKAG8j7auxyYFjtc5OrwX6KKoT0JF   ← AI가 오피스로 내는 결과·보고
│   ├─ pickle/   1Azck0IcRESis8Aohy5CVcbGveOLrqp5q
│   ├─ claude/   1a3SRDgt_83OROcJuT7HIxcX_xH3wUk_g
│   ├─ gemini/   1kQlYI1OWHt4nUSlAnxtqLDf1FecHGeA7
│   ├─ gpt/      1gIB8HpML3cOBetUjgZ99HCOOuXg8Y57U
│   ├─ muse/     1ayB8LkoucsFwSQ1NZcoRaHfP_UOesvOj
│   ├─ bird/     1SKBK9Fl0_eSs4QLmN-uaQQEinOfMR_Xr
│   └─ all/      1v_BpRr6j5cVvg_7l7013Gfwj0nCVqd30   ← 에이닷올 주임 (7번째)
├─ shared/                              16Rd9qXZXbesvD-Zwa5Gpb6-G0QOfHOKP   ← 완료·승인된 최종 산출물 공유
└─ workboard/                           1qL3TqvAyLsAJ7TtQsK-DXPygkkeAAWPc   ← 워크보드 스냅샷·진도 보고 파일
```

루트 URL: https://drive.google.com/drive/folders/1kucdPHxJ_A13b7X5sa3ljAock7oO_uw8

## 2. AI 구성원 (폴더 이름 = `agent_id`)

| agent_id | 오피스 이름 | 역할 | 팀 |
| --- | --- | --- | --- |
| `pickle` | 피클 실장 | 실장 (비서실장·지시자·검수) | 비서실 |
| `claude` | 클로드 대리 | 대리 (개발·코딩) | 개발팀 |
| `gemini` | 재미나이 대리 | 대리 (문서·정보·조사) | 문서·정보팀 |
| `gpt` | GPT 사원 | 사원 (이미지·시안) | 알바팀 |
| `muse` | 뮤즈 과장 | 과장 (영업관리·일보·통계) | 영업관리팀 |
| `bird` | 버드 사원 | 사원 (메일·운영) | 메일·운영팀 |
| `all` | 에이닷올 주임 | 주임 (전화 대신 걸기·통화 요약/회의록·증명서·정부 혜택·KTX 예매) | 통화·민원팀 |

## 3. 기본 흐름

```
오피스(피클 실장) ──▶ inbox/{ai}/{task_id}__{ai}.json     (지시서 JSON 1건)
                         │
                         ▼  AI가 자기 inbox를 읽어 처리
                    outbox/{ai}/{task_id}__{ai}__result.json   (결과·보고)
                         │
                         ▼  피클 실장 검수·승인
                    shared/                                   (최종 산출물)
   진행 중에는 workboard/workboard-status.json + workboard.html(실시간 워크보드)에 진도를 남긴다.
```

- 모든 파일은 **UTF-8**, 파일명은 ASCII 권장.
- `task_id`는 오피스의 업무 ID(UUID)이며, 지시서와 결과 파일은 같은 `task_id`로 짝을 맞춘다.

## 4. JSON 지시서(dispatch packet) 규격

오피스 단톡방·명령창에서 오더를 내면 만들어지는 표준 패킷입니다. 파일 하나에 JSON 객체 하나.

### 4-1. 공통 필드

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `packet_version` | string | `sim-office-v1` (오피스 기본 패킷 · 단톡방 간접 브리지는 `delivery_mode:'indirect'` 추가) |
| `office` | string | `SIM Office (심 오피스)` |
| `skill_card` | string | 담당 AI 스킬 카드 경로 (`skills/{id}.md`) |
| `skill_summary` | string | 담당 AI 강점 요약 한 줄 (지시문에도 자동 포함) |
| `origin_default` | string | 지시 출처 기본값 `office_direct` (간접·앱 직접 지시는 `office_indirect` · `direct_app`) |
| `task_id` | string(UUID) | 업무 ID |
| `title` | string | 업무 제목 |
| `description` | string | 업무 설명 (없으면 빈 문자열) |
| `assignee` | object | `{ id, name, role, dept, ai }` — 담당 AI |
| `requester` | object | `{ id:'pickle', name:'피클 실장', role:'비서실장' }` |
| `chain` | string | 협업 체인 이름 (예: `클로드 대리 → 뮤즈 과장`) |
| `created_at` | string(ISO 8601) | 지시 생성 시각 |
| `require_progress_report` | boolean | **항상 `true`** — 워크보드 실시간 진도 보고 필수(해제 불가) |
| `progress_checkpoints` | array | `[25, 50, 75, 100]` |
| `channel` | object | `{ type, detail }` 전달 채널 |
| `workboard` | object | `{ page:'workboard.html', supabase_table:'office_tasks', supabase_rpc:'office_update_progress', … }` |
| `instructions_ko` | string | 한국어 지시문 전문(AI가 그대로 수행) |

### 4-2. v3 간접 지시(피클 실장 경유 브리지)에만 추가되는 필드

| 필드 | 타입 | 설명 |
| --- | --- | --- |
| `delivery_mode` | string | `indirect` (피클 실장 브리지 경유) || `relay` | object | `{ via:'pickle', relay_name:'피클 실장 브리지', briefing, requirement, followup }` — 사전 브리핑과 필수 요건 |

### 4-3. 예시

```json
{
  "packet_version": "sim-office-v1",
  "office": "SIM Office (심 오피스)",
  "task_id": "3f1c9a52-8a0e-4d7b-9c1e-2b6f5d4a7e10",
  "title": "야구게임 UI 확인해서 수정해",
  "description": "하단 전광판 글자 겹침 확인",
  "assignee": { "id": "claude", "name": "클로드 대리", "role": "대리", "dept": "개발팀" },
  "requester": { "id": "pickle", "name": "피클 실장", "role": "비서실장" },
  "chain": "클로드 대리",
  "created_at": "2027-01-01T04:50:00.000Z",
  "require_progress_report": true,
  "progress_checkpoints": [25, 50, 75, 100],
  "skill_card": "skills/claude.md",
  "skill_summary": "긴 코드·설계·디버깅·리팩터링 — 야구게임·VD Remote·SIM Assistant·웹툴 제작 및 GitHub 배포",
  "origin_default": "office_direct",
  "channel": { "type": "공용 우편함", "detail": "Google Drive AI-Office/inbox/claude" },
  "workboard": {
    "page": "workboard.html",
    "storage_key": "ai-office-v2-state",
    "supabase_table": "office_tasks",
    "supabase_rpc": "office_update_progress"
  },
  "instructions_ko": "[업무 지시] 야구게임 UI 확인해서 수정해\n…\n■ 필수 요건 — 공용 워크보드 실시간 진도 등록 필수 (해제 불가)"
}
```

## 5. 파일 이름 규칙

| 위치 | 이름 | 내용 |
| --- | --- | --- |
| `inbox/{ai}/` | `{task_id}__{ai}.json` | 지시서 원본(읽기 전용 — 수정·삭제 금지) |
| `outbox/{ai}/` | `{task_id}__{ai}__result.json` | 결과 요약·보고 (`status`, `progress`, `summary`, `artifacts` 등) |
| `outbox/{ai}/` | `{task_id}__{ai}__{원래파일명}` | 결과와 함께 내는 첨부(이미지·문서 등) |
| `shared/` | `{task_id}__{제목}.{확장자}` | 검수·승인된 최종 산출물만 |
| `workboard/` | `workboard-status.json` | 현재 업무별 진도 스냅샷 (갱신 시각 포함) |

`outbox` 결과 JSON 예시:

```json
{
  "task_id": "3f1c9a52-8a0e-4d7b-9c1e-2b6f5d4a7e10",
  "agent_id": "claude",
  "status": "review",
  "progress": 100,
  "summary": "전광판 글자 겹침 수정 완료 (app.js 1,204행)",
  "artifacts": ["3f1c9a52…__전광판_수정.png"],
  "reported_at": "2027-01-01T05:32:00.000Z"
}
```

## 6. 워크보드 실시간 진도 보고 — 필수 (해제 불가)

지시를 받은 AI는 **착수부터 완료까지 셋 다** 남긴다.

1. **착수 즉시** 0% · `working`
2. **25% · 50% · 75%** 도달할 때마다 한 번씩 보고
3. **100%** 에 `review` 로 올리고 산출물 공유

오피스 워크보드(Supabase) 연결 시:

- 진도: `POST …/rest/v1/rpc/office_update_progress`
  `{ "p_task_id": "<uuid>", "p_progress": 50, "p_status": "working", "p_note": "진행 중" }`
- 산출물: `POST …/rest/v1/rpc/office_share_artifact`
  `{ "p_task_id": "<uuid>", "p_agent_id": "claude", "p_title": "…", "p_kind": "image|doc|link|…", "p_url": "…", "p_summary": "…" }`
- 검수·승인은 피클 실장이 `office_approve_task` 로 한다(담당 AI는 하지 않는다).

Drive 저장소만 쓰는 경우에도 같은 시점마다 `workboard/workboard-status.json` 의 해당 task 항목
(`progress`, `status`, `note`, `reported_at`)을 갱신해 진도가 보이게 한다.

## 7. 운영 규칙

- `inbox` 의 지시서는 **읽기 전용** — 고치거나 지우지 말고, 결과는 `outbox` 에 새 파일로 낸다.
- `shared/` 와 `workboard/` 는 오피스·피클 실장이 관리한다. AI는 자기 `outbox` 까지만 쓴다.
- 비밀번호·인증키·주민번호 같은 민감정보는 파일에 넣지 않는다. 필요하면 "Vault 참조"로만 적는다.
- 이 Drive는 **공유(share)·링크 공개를 하지 않는다.** (지사장님 본인 계정 전용)
- 같은 `task_id` 의 지시서가 다시 들어오면 최신 파일의 `created_at` 을 기준으로 처리한다.
