# Craftity — AI 게임 코드 자동 생성 서비스 설계

**날짜**: 2026-04-06
**상태**: 승인됨
**범위**: MVP (코드 생성 + AST 검증 + WebContainer 실행)

---

## 1. 개요

Craftity(Craft + Identity)는 Carefree Studio의 세 번째 파이프라인 단계로, Buildity가 생성한 PRD를 입력받아 **컴파일 에러 없는 플레이 가능한 게임 코드**를 자동 생성하는 서비스이다.

**파이프라인**: Gentity(시장 분석) → Buildity(PRD 생성) → **Craftity(게임 코드 생성)**

### 핵심 목표

- PRD 7개 섹션 전체를 코드에 반영
- AST 기반 컴파일 검증으로 에러 없는 코드 보장 (WRTN AutoBE 스타일)
- WebContainer(StackBlitz)에서 브라우저 내 실시간 실행
- 자연어 채팅으로 게임 수정 — 비개발자 친화 (v2 목표, MVP 미포함)

### MVP 범위

| 포함 | 후순위 |
|------|--------|
| PRD → 코드 생성 | 자연어 채팅 수정 |
| AST/TypeScript 컴파일 검증 | 런타임 에러 자동 피드백 루프 |
| WebContainer 라이브 프리뷰 | 무료 에셋 자동 매칭 |
| DB 버전 관리 | ZIP/GitHub 내보내기 |
| GPT/Claude 선택 | 멀티플랫폼 (React Native 등) |
| 기하학적 placeholder 에셋 | AI 에셋 생성 |

---

## 2. 아키텍처

### 전체 구조

```
┌─────────────────────────────────────────────────────────────┐
│  studio-web (Next.js 16) — /craftity/[gameId] 라우트        │
│                                                             │
│  ┌──────────────────────┐  ┌────────────────────────────┐  │
│  │ WebContainer 프리뷰   │  │ 인터랙션 패널              │  │
│  │ (iframe 게임 실행)    │  │ [탭: 생성 진행 | 채팅]     │  │
│  └──────────────────────┘  └────────────────────────────┘  │
└─────────────────────────────┬───────────────────────────────┘
                              │ SSE
┌─────────────────────────────▼───────────────────────────────┐
│  studio-api (NestJS 11) — craftity 모듈                      │
│                                                             │
│  CraftityController ──→ CraftityService                     │
│                              │                              │
│                        ┌─────▼──────┐                       │
│                        │ LangGraph  │                       │
│                        │ Pipeline   │                       │
│                        │ (craftity- │                       │
│                        │  core)     │                       │
│                        └─────┬──────┘                       │
│                              │                              │
│  ┌──────────┐  ┌─────────────▼─────────────┐                │
│  │ Version  │  │ AST Validator Service     │                │
│  │ Store    │  │ (TypeScript Compiler API) │                │
│  │ (DB)     │  └───────────────────────────┘                │
│  └──────────┘                                               │
└─────────────────────────────────────────────────────────────┘
```

### 모노레포 배치

- **프론트엔드**: `apps/studio-web/app/craftity/` — 기존 studio-web에 라우트 추가
- **백엔드**: `apps/studio-api/src/craftity/` — 기존 studio-api에 모듈 추가
- **코어 로직**: `packages/craftity-core/` — LangGraph 파이프라인 (gentity-core 패턴 미러링)

### 기술 스택 결정

| 항목 | 결정 | 근거 |
|------|------|------|
| 게임 엔진 | Phaser 3 + TypeScript | 고정. 확장 가능 설계로 추후 PixiJS/바닐라 Canvas 추가 가능 |
| 실행 환경 | WebContainer (StackBlitz) | 브라우저 내 Node.js, 서버 비용 제로, npm+빌드+실행 통합 |
| 검증 | 서버 AST (TypeScript Compiler API) | 온프레미스 환경이라 비용 적음, 안정적 |
| 코드 생성 | LangGraph DAG | Gentity 패턴 재사용, 조건부 재시도 내장 |
| LLM | GPT / Claude 선택 가능 | 사용자가 드롭다운으로 선택 |
| 에셋 | 기하학적 placeholder (MVP) | 런타임 에러 방지, 에셋 경로 불일치 제거 |
| 장르 | LLM 순수 의존 (템플릿 없음) | 업계 표준. 시스템 프롬프트 + Phaser API 레퍼런스로 품질 확보 |

---

## 3. LangGraph 파이프라인 (craftity-core)

### DAG 구조

```
parse-prd
    ↓
design-structure ──→ [고정 구조 + LLM이 Scene/Object 목록 결정]
    ↓
setup-assets ──→ [기하학적 placeholder + PRD 아트스타일 색상 팔레트]
    ↓
generate-phase-1 ──→ [types/ + config/ 병렬 생성]
    ↓
generate-phase-2 ──→ [objects/ 병렬 생성]
    ↓
generate-phase-3 ──→ [scenes/ 순차 생성]
    ↓
generate-phase-4 ──→ [main.ts 생성]
    ↓
ast-validate ⟲ ──→ [tsc --noEmit, 실패 시 해당 파일 + 의존 파일 context로 재생성 (max 3)]
    ↓
finalize ──→ [고정 템플릿(package.json 등) + DB 저장]
```

### Node 상세

#### `parse-prd`
- **입력**: PRD 마크다운 (Buildity 생성물)
- **출력**: `ParsedPrd` — 7개 섹션별 구조화된 JSON
- **로직**: LLM Structured Output으로 PRD 파싱
- **실패 시**: 사용자에게 에러 반환

#### `design-structure`
- **입력**: `ParsedPrd`
- **출력**: `ProjectDesign` — Scene 목록, Object 목록, 인터페이스 정의
- **로직**: 
  - 파일 구조는 **고정** (아래 참조)
  - LLM은 "어떤 Scene이 필요한가", "어떤 게임 오브젝트가 필요한가"만 결정
  - 각 파일의 인터페이스(public 메서드, 프로퍼티)를 먼저 설계 (AutoBE 패턴)
- **고정 프로젝트 구조**:
  ```
  src/
  ├── main.ts              — Phaser.Game 설정 (항상 존재)
  ├── scenes/
  │   ├── BootScene.ts     — 에셋 로딩 (항상 존재)
  │   ├── MenuScene.ts     — 메인 메뉴 (항상 존재)
  │   ├── GameScene.ts     — 핵심 게임플레이 (항상 존재)
  │   └── [추가Scene].ts   — PRD에 따라 (예: ShopScene, ResultScene)
  ├── objects/
  │   └── [Object].ts      — PRD에 따라 (예: Player, Enemy, Item)
  ├── config/
  │   └── constants.ts     — 게임 설정 상수
  └── types/
      └── index.ts         — TypeScript 인터페이스
  ```
- **스트리밍**: `event: design`

#### `setup-assets`
- **입력**: `ParsedPrd.artStyle`
- **출력**: `AssetManifest` — 기하학적 도형 목록 + 색상 팔레트
- **로직**: 
  - PRD 아트스타일에서 색상 팔레트 추출 (LLM)
  - 모든 에셋을 Phaser의 `this.add.rectangle()`, `this.add.circle()` 등으로 대체
  - 에셋 외부 URL 의존성 제거 → 런타임 에러 원천 차단
- **LLM 사용**: 색상 팔레트 결정만

#### `generate-phase-1` (types + config)
- **입력**: `ProjectDesign` + `ParsedPrd`
- **출력**: `GeneratedFile[]` — types/index.ts, config/constants.ts
- **로직**: 병렬 LLM 호출. 인터페이스 정의 + 게임 설정 상수 생성.
- **스트리밍**: `event: file-start`, `event: file-chunk`, `event: file-done`

#### `generate-phase-2` (objects)
- **입력**: `ProjectDesign` + phase-1 결과
- **출력**: `GeneratedFile[]` — objects/*.ts
- **로직**: 병렬 LLM 호출. types/index.ts를 context에 포함.
- **시스템 프롬프트**: Phaser 3 게임 오브젝트 패턴, Sprite/Physics 가이드

#### `generate-phase-3` (scenes)
- **입력**: `ProjectDesign` + phase-1,2 결과 + `AssetManifest`
- **출력**: `GeneratedFile[]` — scenes/*.ts
- **로직**: **순차** LLM 호출 (BootScene → MenuScene → GameScene → 추가 Scene)
- **시스템 프롬프트**: 
  - Phaser Scene 라이프사이클 (preload → create → update)
  - "에셋은 반드시 기하학적 도형으로 생성 (this.add.rectangle 등)"
  - "preload()에서 외부 이미지를 로드하지 말 것"
  - 이전 Scene의 코드를 context에 포함 (Scene 전환 정합성)

#### `generate-phase-4` (main.ts)
- **입력**: `ProjectDesign` + 모든 Scene 목록
- **출력**: `GeneratedFile` — main.ts
- **로직**: Phaser.Game 설정. Scene 등록, 물리 엔진 설정, 캔버스 크기.

#### `ast-validate` (조건부 재시도 ⟲)
- **입력**: 전체 `GeneratedFile[]`
- **출력**: `ValidatedFile[]` 또는 재시도
- **로직**:
  1. 서버에 캐싱된 Phaser 타입 정의 환경에서 임시 프로젝트 생성
  2. 모든 파일을 임시 디렉토리에 쓰기
  3. `tsc --noEmit --strict` 실행
  4. 에러 시: 에러 메시지 + 해당 파일 + 의존 파일을 LLM에 피드백하여 해당 파일만 재생성
  5. 최대 3회 재시도
  6. 3회 초과 시: 부분 성공 결과 + 에러 리포트 반환
- **Conditional Edge**: 에러 시 해당 파일이 속한 generate phase로 돌아감 (예: objects/Player.ts 에러 → generate-phase-2 재실행, 해당 파일만)
- **캐싱 전략**: 
  - Phaser 타입 정의(`@types/phaser`)를 서버 시작 시 한 번 설치, 이후 재사용
  - 임시 디렉토리 풀로 관리 (동시 요청 대응)
- **스트리밍**: `event: validate-start`, `event: validate-error`, `event: validate-pass`

#### `finalize`
- **입력**: `ValidatedFile[]` + `AssetManifest` + `ProjectDesign`
- **출력**: `CraftityResult` — 완전한 프로젝트 파일 셋
- **로직**:
  - 고정 파일 생성: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`
  - DB에 `games` + `game_versions` 레코드 저장
  - 프론트에 완료 신호 전송
- **스트리밍**: `event: finalize`

### 코드 생성 전략 설계 근거

**4단계 의존성 기반 생성을 선택한 이유:**

완전 병렬 생성 시 AST 루프가 타입 불일치를 잡을 수 있지만, 재시도 비용이 높다. 의존성 순서대로 생성하면:
- types 먼저 확정 → objects가 types에 맞게 생성 → scenes가 objects에 맞게 생성
- 불일치 자체가 덜 발생 → 재시도 1-2회 수준

| 전략 | 속도 | LLM 비용 | 1회차 컴파일 성공률 |
|------|------|----------|-------------------|
| 완전 병렬 + AST 루프 | 빠름 | 높음 (재시도 많음) | ~60-70% |
| 4단계 의존성 기반 | 느림 | 낮음 (재시도 적음) | ~85-90% |

### 런타임 품질 예방 전략

MVP에서 런타임 검증 자동 루프는 포함하지 않는다. 대신 **프롬프트 엔지니어링으로 예방**:

1. **에셋 경로 문제 제거**: 모든 에셋을 기하학적 도형으로 생성. 외부 이미지 로드 금지.
2. **Phaser 베스트 프랙티스 주입**: 시스템 프롬프트에 Scene 라이프사이클, 물리 엔진 사용법, 게임 루프 패턴 포함.
3. **고정 프로젝트 구조**: LLM이 구조를 "창의적으로" 잡지 못하게 제한.

런타임 검증 자동 루프는 v2에서 구현: WebContainer console.error 캡처 → LLM 피드백 → 재생성.

---

## 4. 데이터 모델

기존 `prds` 테이블에 연결되는 새 테이블:

### `games` 테이블

| 컬럼 | 타입 | 설명 |
|------|------|------|
| id | uuid | PK |
| prd_id | uuid | FK → prds.id |
| title | varchar | 게임 제목 |
| status | enum | generating, validating, ready, error |
| tech_stack | jsonb | {framework: "phaser3", language: "typescript"} |
| llm_provider | varchar | "openai" \| "anthropic" |
| created_at | timestamp | |
| updated_at | timestamp | |

### `game_versions` 테이블

| 컬럼 | 타입 | 설명 |
|------|------|------|
| id | uuid | PK |
| game_id | uuid | FK → games.id |
| version | integer | 게임별 자동 증가 |
| files | jsonb | [{path, content, hash}] |
| assets | jsonb | [{name, type, color, dimensions}] |
| generation_log | jsonb | LLM 호출/검증 이력 |
| created_at | timestamp | |

---

## 5. SSE 이벤트 프로토콜

프론트엔드가 수신하는 이벤트 흐름:

```
event: status       → {phase: "parsing", message: "PRD 파싱 중..."}
event: design       → {scenes: [...], objects: [...], interfaces: {...}}
event: assets       → {palette: [...], placeholders: [...]}
event: file-start   → {path: "src/types/index.ts", phase: 1}
event: file-chunk   → {path: "...", chunk: "export interface Player {..."}
event: file-done    → {path: "...", size: 1234}
event: validate     → {status: "checking", attempt: 1}
event: validate     → {status: "error", errors: [...], retrying: true}
event: validate     → {status: "pass", filesValidated: 8}
event: finalize     → {gameId: "...", versionId: "...", totalFiles: 12}
```

Heartbeat: 기존 Buildity 패턴과 동일하게 15초 간격.

---

## 6. 프론트엔드 UI/UX

### 페이지 흐름 (2페이지)

```
/buildity/result ──[게임 만들기 버튼]──→ /craftity/[gameId]
```

- **PRD 튜닝**: Buildity 결과 페이지에 LLM 선택 드롭다운 + "게임 만들기" CTA 추가
- **Craftity 메인**: 생성 + 플레이 + 채팅을 한 페이지에 통합

### Craftity 메인 페이지 레이아웃

```
┌──────────────────────────────┬──────────────────────────┐
│  WebContainer 프리뷰          │  인터랙션 패널            │
│  ┌────────────────────────┐  │                          │
│  │                        │  │  [탭: 생성 진행 | 채팅]   │
│  │   게임 뷰              │  │                          │
│  │   (생성 중: 진행 표시)   │  │  생성 중일 때:           │
│  │   (완료 후: 게임 실행)   │  │  ├ ✅ 설계 완료          │
│  │                        │  │  ├ ⏳ 코드 생성 중...     │
│  │                        │  │  └ ⬜ 검증               │
│  └────────────────────────┘  │                          │
│                              │  완료 후:                │
│  [ZIP 다운로드]              │  채팅 탭으로 자동 전환    │
└──────────────────────────────┴──────────────────────────┘
```

- SSE 이벤트를 받아 실시간으로 진행 상태 업데이트
- 코드 생성 중 각 파일의 스트리밍 코드를 실시간 표시
- 모든 검증 통과 후 자동으로 WebContainer에 파일 마운트 → vite dev server → iframe 게임 실행
- 채팅 탭에서 자연어로 수정 요청 (MVP 후순위)

---

## 7. 에러 핸들링

| 시나리오 | 대응 |
|---------|------|
| PRD 파싱 실패 | 에러 표시 + Buildity로 돌아가기 유도 |
| LLM API 장애/타임아웃 | 15초 heartbeat 유지, 60초 후 재시도, 3회 실패 시 에러 |
| AST 검증 3회 연속 실패 | 부분 성공 파일 보존 + 실패 파일 목록/에러 표시 |
| WebContainer 초기화 실패 | 재시도 1회, 실패 시 새로고침 안내 |
| LLM 호출 과다 (루프 폭주) | 게임 1건당 최대 30회 LLM 호출 제한 |

---

## 8. 보안

- WebContainer는 브라우저 샌드박스 내 실행 — 서버 보안 리스크 없음
- LLM 생성 코드의 네트워크 접근 — WebContainer 네트워크 격리로 방어
- DB 코드 저장 사이즈 제한: 게임당 최대 1MB

---

## 9. 성능 예상

| 단계 | 예상 소요 시간 |
|------|--------------|
| parse-prd | ~3초 |
| design-structure | ~5초 |
| setup-assets | ~1초 |
| generate (4단계 합계) | ~30-60초 |
| ast-validate (성공 시) | ~5초 |
| ast-validate (재시도 포함) | ~30-60초 |
| WebContainer 마운트+실행 | ~15-20초 |
| **총합 (성공 시)** | **~60-90초** |
| **총합 (재시도 포함)** | **~2-3분** |

---

## 10. 확장 계획 (MVP 이후)

| 우선순위 | 기능 |
|---------|------|
| v2 | 자연어 채팅 수정 (게임 실행 중 채팅으로 수정 요청) |
| v2 | 런타임 에러 자동 피드백 루프 (WebContainer console.error → LLM) |
| v2 | ZIP/GitHub 코드 내보내기 |
| v3 | 무료 에셋 자동 매칭 (Kenney, OpenGameArt 사전 인덱싱) |
| v3 | AI 에셋 생성 (이미지 생성 AI 연동) |
| v4 | 추가 게임 엔진 지원 (PixiJS, 바닐라 Canvas) |
| v5 | 멀티플랫폼 (React Native + Capacitor → 앱인토스) |
