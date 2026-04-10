# Carefree Studio - Architecture Document

> AI 기반 게임 디자인 플랫폼 — 시장 분석부터 플레이 가능한 코드까지

---

## 1. 프로젝트 개요

Carefree Studio는 인디 게임 개발자와 하이퍼캐주얼 게임 기획자를 위한 **엔드투엔드 AI 파이프라인**이다.
키워드 하나로 경쟁작 분석, PRD 생성, 컴파일 가능한 Phaser 3 게임 코드까지 3단계로 자동화한다.

### 핵심 가치

| 기존 방식 | Carefree Studio |
|-----------|-----------------|
| 경쟁작 1건 분석에 2~4시간 | **5분 이내** 자동 분석 |
| 컨셉 초안 작성에 반나절 | **10분 이내** AI 생성 |
| PRD를 처음부터 수동 작성 | Chip 선택 기반 **가이드 빌드** |
| 코드 프로토타입까지 수일 | **즉시** Phaser 3 코드 생성 + AST 검증 |

### 3-Phase 파이프라인

```
Gentity (분석)  ──→  Buildity (설계)  ──→  Craftity (구현)
   │                      │                      │
   │ 경쟁작 수집          │ Chip 기반 PRD        │ Phaser 3 코드
   │ 리뷰 AI 분석         │ 단계별 구체화        │ AST 검증
   │ 게임 컨셉 생성       │ 마크다운 출력        │ 즉시 플레이 가능
   ▼                      ▼                      ▼
GentityReport         PRD Markdown          CraftityResult
```

---

## 2. 모노레포 구조

pnpm 워크스페이스 + Turborepo 기반 모노레포.

```
carefree-studio/
├── apps/
│   └── game-studio/
│       ├── api/                    # NestJS 11 백엔드 서버
│       └── web/                    # Next.js 16 프론트엔드
│
├── packages/
│   └── game-studio/
│       ├── shared/                 # 공유 타입 & 상수
│       ├── scraper-adapters/       # Google Play / App Store 스크래퍼
│       ├── gentity-core/           # 시장 분석 파이프라인 (LangGraph)
│       ├── gentity-cli/            # CLI 도구
│       ├── gentity-mcp/            # MCP 서버 (Claude 연동)
│       └── craftity-core/          # 게임 코드 생성 파이프라인 (LangGraph)
│
├── docs/                           # 설계 문서 & 스펙
├── turbo.json                      # Turborepo 태스크 설정
├── pnpm-workspace.yaml             # 워크스페이스 정의
├── tsconfig.base.json              # 공통 TypeScript 설정
├── docker-compose.yml              # PostgreSQL 17 로컬 DB
└── .env.example                    # 환경변수 템플릿
```

### 워크스페이스 패키지 네이밍

모든 패키지는 `@carefree-studio/*` 스코프를 사용한다:

| 패키지명 | 경로 | 역할 |
|----------|------|------|
| `@carefree-studio/shared` | `packages/game-studio/shared` | 타입, 이벤트, 상수 |
| `@carefree-studio/scraper-adapters` | `packages/game-studio/scraper-adapters` | 앱스토어 스크래핑 |
| `@carefree-studio/gentity-core` | `packages/game-studio/gentity-core` | Gentity 핵심 로직 |
| `@carefree-studio/gentity-cli` | `packages/game-studio/gentity-cli` | CLI 인터페이스 |
| `@carefree-studio/gentity-mcp` | `packages/game-studio/gentity-mcp` | MCP 서버 |
| `@carefree-studio/craftity-core` | `packages/game-studio/craftity-core` | Craftity 핵심 로직 |

---

## 3. 기술 스택

| 레이어 | 기술 | 버전 |
|--------|------|------|
| **프론트엔드** | Next.js, React, Tailwind CSS | 16, 19, 4 |
| **백엔드** | NestJS, Express | 11 |
| **AI 오케스트레이션** | LangGraph, LangChain | ^1.2, ^1.1 |
| **LLM 프로바이더** | OpenAI, Anthropic | GPT-4.1, Claude |
| **데이터베이스** | PostgreSQL, Drizzle ORM | 17, 0.38 |
| **패키지 관리** | pnpm, Turborepo | 10, ^2.3 |
| **MCP** | @modelcontextprotocol/sdk | ^1.0 |
| **테스트** | Vitest | 3.0 |
| **언어** | TypeScript (strict mode) | 5.7 |

---

## 4. 패키지 의존성 그래프

```
                    shared
                   ╱      ╲
          scraper-adapters  (독립 타입만 사용)
           ╱         ╲
    gentity-core    craftity-core
     ╱    |    ╲         |
  CLI    MCP    API ─────┘
                 |
                Web (Next.js → API 프록시)
```

의존 방향은 항상 **위 → 아래**. 순환 의존 없음.

---

## 5. 핵심 파이프라인 상세

### 5.1 Gentity — 시장 분석 & 게임 컨셉 생성

LangGraph StateGraph 기반 6-노드 파이프라인.

```
parse → scout → validate-search → analyze → create → verify → format
                     ↑                                   │
                     └──── (재검색, 최대 2회) ────────────┘
```

| 노드 | 역할 | 핵심 동작 |
|------|------|----------|
| **parse** | 쿼리 분석 | 키워드에서 GameGenre, GameMechanic[], 검색어 추출 (structured output) |
| **scout** | 경쟁작 수집 | Google Play + App Store 동시 검색, 리뷰 수집 (동시성 3) |
| **validate-search** | 검색 검증 | 검색 결과 관련성 검증, 부적합 시 키워드 변경 후 재검색 (최대 2회) |
| **analyze** | 리뷰 분석 | 리뷰를 20개 청크로 분할, 병렬 LLM 분석 → 강점/불만/미충족 니즈/기능 요청 4개 카테고리 |
| **create** | 컨셉 생성 | 경쟁작 인사이트 기반 GameConcept 구조화 생성 + 마크다운 변환 |
| **verify** | 품질 검증 | 3가지 기준 검증: 불만 해결, 미충족 니즈 활용, 수익화 정합성 |
| **format** | 결과 포맷 | GentityReport 조립 (메타데이터, 실행 시간 포함) |

**입력**: `AnalyzeRequest { query, genre?, maxCompetitors, reviewsPerApp, llm? }`
**출력**: `GentityReport { analysisId, query, parsedParams, competitors[], insights, concept, meta }`

#### 멀티 인터페이스

동일한 `gentity-core`를 3가지 인터페이스로 제공:

- **Web UI**: API 서버 경유, SSE 스트리밍으로 실시간 진행률 표시
- **CLI**: `carefree-studio gentity <keyword>` — 터미널 스피너 + 마크다운 파일 출력
- **MCP Server**: `gentity_analyze()` 도구 — Claude Desktop/Cursor에서 직접 호출

### 5.2 Buildity — Chip 기반 PRD 빌드

API 서버 내 NestJS 서비스로 구현 (별도 core 패키지 없음).

```
칩 생성 (chips/stream)  ──→  PRD 빌드 (build/stream)
```

**6단계 스텝 위저드**:

| 스텝 | PRD 섹션 | 설명 |
|------|---------|------|
| 1 | 코어 루프 | 게임 메커닉스 선택 |
| 2 | 수익화 모델 | 광고, IAP, 배틀패스 등 |
| 3 | 타겟 유저 | 연령대, 성향 |
| 4 | 아트 스타일 | 2D 카툰, 복셀, 미니멀 등 |
| 5 | 기술 요구사항 | 엔진, 플랫폼, 방향 |
| 6 | KPI & 성공 기준 | CPI, D1, D7 목표 |

**핵심 UX 패턴**:
- AI가 이전 선택 + Gentity 인사이트를 기반으로 칩을 동적 추천
- 카테고리별 칩 새로고침 (선택된 칩은 유지)
- `[+ 직접 입력]`으로 사용자 자율성 보장
- 인사이트 힌트 카드 — "왜 이 칩을 추천하는지" 표시

**PRD 빌드 스트리밍**: 7개 섹션을 2개 그룹으로 병렬 생성

- Group A: 개요, 코어루프, 타겟유저, 아트스타일
- Group B: 수익화, 기술요구, KPI

### 5.3 Craftity — Phaser 3 게임 코드 생성

LangGraph StateGraph 기반 6-노드 파이프라인.

```
parse-prd → design-structure → setup-assets → generate-files → ast-validate → finalize
                                                                     ↑         │
                                                                     └── (재생성, 최대 3회)
```

| 노드 | 역할 | 핵심 동작 |
|------|------|----------|
| **parse-prd** | PRD 파싱 | 마크다운 → 구조화된 ParsedPrd (제목, 코어루프, 수익화, 아트, 기술, KPI) |
| **design-structure** | 구조 설계 | Scene 목록 (Boot, Menu, Game) + GameObject 정의 + TypeScript 인터페이스 |
| **setup-assets** | 에셋 설정 | 컬러 팔레트 + 플레이스홀더 에셋 (사각형, 원, 삼각형) |
| **generate-files** | 코드 생성 | 4단계 순차 생성: 타입/설정 → 오브젝트 → 씬 → 메인 엔트리 |
| **ast-validate** | 컴파일 검증 | TypeScript 컴파일러 API로 검증, 에러 시 최대 3회 재생성 |
| **finalize** | 최종화 | CraftityResult 조립 (파일, 에셋, 검증 결과, 메타데이터) |

**코드 생성 4-Phase 전략**:

```
Phase 1: types.ts + config.ts         (병렬)
Phase 2: game objects                  (병렬, Phase 1 의존)
Phase 3: scenes                        (순차, Phase 1+2 의존)
Phase 4: main.ts                       (Phase 1~3 의존)
```

**생성 템플릿**: `package.json`, `tsconfig.json`, `vite.config.ts`, `index.html`

---

## 6. API 서버 아키텍처

### NestJS 모듈 구성

```
AppModule
├── ConfigModule          # 환경변수 (.env)
├── DrizzleModule         # PostgreSQL 연결 (글로벌)
├── GentityModule         # 시장 분석 API
├── BuildityModule        # PRD 빌드 API
├── CraftityModule        # 코드 생성 API
└── AssistantModule       # AI 어시스턴트 & 키워드 추천
```

### API 엔드포인트

| Method | Path | 설명 |
|--------|------|------|
| `POST` | `/api/gentity/analyze` | 경쟁작 분석 시작 (analysisId 반환) |
| `GET` | `/api/gentity/analyze/:id/events` | 분석 진행 SSE 스트림 |
| `GET` | `/api/gentity/result/:id` | 분석 결과 조회 |
| `POST` | `/api/buildity/chips` | 칩 옵션 생성 |
| `POST` | `/api/buildity/chips/stream` | 칩 생성 스트리밍 |
| `POST` | `/api/buildity/chips/refresh` | 단일 카테고리 칩 새로고침 |
| `POST` | `/api/buildity/build` | 전체 PRD 생성 |
| `POST` | `/api/buildity/build/stream` | PRD 생성 스트리밍 |
| `POST` | `/api/craftity/craft` | 게임 코드 생성 시작 |
| `GET` | `/api/craftity/craft/:streamId/events` | 코드 생성 SSE 스트림 |
| `GET` | `/api/craftity/game/:gameId` | 게임 메타데이터 조회 |
| `GET` | `/api/craftity/game/:gameId/files` | 최신 게임 소스 파일 조회 |
| `POST` | `/api/assistant` | AI 어시스턴트 채팅 (SSE) |
| `POST` | `/api/gentity/suggest-keywords` | 트렌딩 게임 키워드 추천 |

### SSE 스트리밍 패턴

모든 장시간 작업은 Server-Sent Events로 실시간 진행률을 전달한다:

```
Client                    Server
  │── POST /analyze ──→     │  (analysisId 반환)
  │← { analysisId } ──     │
  │                         │
  │── GET /events ────→     │  (SSE 연결)
  │← node:start ──────     │
  │← node:progress ───     │  (scraping, analyzing, generating)
  │← node:complete ───     │
  │← node:start ──────     │  (다음 노드)
  │← ...                    │
  │← ping ────────────     │  (15초 하트비트)
  │← done ────────────     │  (완료)
```

- 15초 간격 하트비트 ping (유휴 타임아웃 방지)
- 연결 종료 시 자동 정리
- 에러 이벤트 포함 (node:error)

---

## 7. 데이터베이스 스키마

PostgreSQL 17 + Drizzle ORM. 6개 테이블.

```
┌─────────────┐     ┌──────────┐     ┌────────┐     ┌──────────────┐
│ competitors │◄────│ reviews  │     │analyses│────►│    prds     │
│             │  FK │          │     │        │  FK │              │
└─────────────┘     └──────────┘     └────────┘     └──────┬───────┘
                                                           │ FK
                                                    ┌──────▼───────┐
                                                    │    games     │
                                                    │              │
                                                    └──────┬───────┘
                                                           │ FK
                                                    ┌──────▼───────┐
                                                    │ gameVersions │
                                                    └──────────────┘
```

| 테이블 | 목적 | 주요 컬럼 |
|--------|------|----------|
| **competitors** | 수집된 앱 메타데이터 | platform, appId (유니크 인덱스), title, score, installs |
| **reviews** | 사용자 리뷰 | competitorId (FK), text, score, thumbsUp |
| **analyses** | Gentity 분석 결과 | query, parsedParams (JSONB), competitors (JSONB), insights (JSONB), concept (JSONB) |
| **prds** | Buildity PRD | analysisId (FK, nullable), steps (JSONB), markdown (TEXT) |
| **games** | 생성된 게임 | prdId (FK, nullable), title, status, techStack (JSONB) |
| **gameVersions** | 게임 소스 스냅샷 | gameId (FK), version, files (JSONB), assets (JSONB), generationLog (JSONB) |

---

## 8. 프론트엔드 아키텍처

### Next.js 16 App Router

```
app/
├── layout.tsx              # 전역 레이아웃 (폰트, 테마, 헤더, AI 어시스턴트)
├── page.tsx                # 랜딩 (Gentity & Buildity 카드)
├── gentity/
│   ├── page.tsx            # 분석 입력 폼
│   └── [analysisId]/
│       └── page.tsx        # 분석 결과 대시보드
├── buildity/
│   ├── page.tsx            # PRD 빌더 진입
│   ├── steps/
│   │   └── page.tsx        # 6단계 칩 선택 위저드
│   └── result/
│       └── page.tsx        # PRD 미리보기
├── craftity/
│   ├── page.tsx            # 게임 코드 뷰어
│   └── [gameId]/
│       └── page.tsx        # 특정 게임 상세
└── api/                    # Next.js API 라우트 (백엔드 프록시)
```

### 스타일링 & 디자인 시스템

- **Tailwind CSS 4** + shadcn/ui 컴포넌트
- 3가지 테마 컬러: Gentity / Buildity / Craftity
- **다크 모드** 지원 (next-themes)
- **폰트**: JetBrains Mono (코드), Pretendard (한국어), Satoshi, General Sans

### API 클라이언트 구조

```
lib/
├── api-url.ts              # NEXT_PUBLIC_API_URL 환경변수
├── api/
│   ├── gentity.ts          # analyzeGame(), getAnalysisResult(), createAnalysisEventSource()
│   ├── buildity.ts         # generateChips(), buildPrd()
│   └── craftity.ts         # startCraft(), getGame(), getGameFiles()
└── utils.ts                # 유틸리티 함수
```

Next.js API 라우트가 백엔드 API를 프록시하여 CORS 문제를 회피한다.

---

## 9. 공유 타입 시스템

`@carefree-studio/shared` 패키지가 전체 프로젝트의 타입 계약을 정의한다.

### 핵심 타입

```typescript
// Gentity
AnalyzeRequest    → GentityReport
  ├── ParsedParams     { genre, mechanics[], keywords[] }
  ├── Competitor[]     { appId, platform, title, score, installs }
  ├── ReviewInsights   { strengths[], painPoints[], unmetNeeds[], featureRequests[] }
  └── GameConcept      { title, coreLoop, mechanics[], targetUser, monetization, cpiTestPlan }

// Buildity
ChipGenerateRequest → ChipCategory[] → PrdBuildRequest → PRD Markdown

// Craftity
CraftityRequest   → CraftityResult
  ├── ParsedPrd        { title, overview, coreLoop, monetization, targetUser, artStyle, techSpec, kpi }
  ├── ProjectDesign    { scenes[], objects[], typeDefinitions, configConstants }
  ├── AssetManifest    { palette[], placeholders[] }
  ├── GeneratedFile[]  { path, content }
  └── ValidationResult { valid, errors[] }
```

### 이벤트 시스템

```typescript
type NodeEvent =
  | { type: "node:start";    nodeId: string; label: string }
  | { type: "node:progress"; nodeId: string; detail: ProgressDetail }
  | { type: "node:complete"; nodeId: string; label: string }
  | { type: "node:error";    nodeId: string; error: string }

type NodeEventEmitter = (event: NodeEvent) => void
```

모든 파이프라인 노드가 동일한 이벤트 프로토콜을 사용하여, UI/CLI/MCP 어디서든 일관된 진행률 추적이 가능하다.

### 그래프 상수

```typescript
GENTITY_NODE_IDS   = ["parse", "scout", "analyze", "create", "verify", "format"]
BUILDITY_NODE_IDS  = ["generate", "build"]
CRAFTITY_NODE_IDS  = ["parse-prd", "design-structure", "setup-assets",
                      "generate-phase-1", ..., "ast-validate", "finalize"]
```

---

## 10. 아키텍처 패턴 & 설계 원칙

### LangGraph 상태 머신

Gentity와 Craftity 모두 LangGraph `StateGraph`를 사용하여 AI 파이프라인을 구성한다.

- **노드 기반 실행**: 각 노드는 독립된 책임을 가짐
- **조건부 라우팅**: validate-search 실패 시 scout로 재진입 (최대 2회)
- **이벤트 방출**: 모든 노드가 start/progress/complete/error 이벤트 발행

### 추상 노드 베이스 클래스

```
BaseNode
├── LLM 호출 + Zod structured output
├── 재시도 로직 (지수 백오프: 1s, 2s, 3s)
├── 이벤트 방출 (NodeEventEmitter)
└── Winston 로깅
```

### LLM 팩토리

```typescript
createModel(config: LlmConfig): BaseChatModel
// provider: "anthropic" → ChatAnthropic
// provider: "openai"    → ChatOpenAI
```

### 청크 기반 처리

- 리뷰 분석: 20개 리뷰씩 청크 → 병렬 LLM 분석
- 코드 생성: 4-Phase 순차/병렬 혼합 생성

### 이중 로케일 지원

스크래퍼가 영어(US)와 한국어(KR) 두 로케일로 검색하여 중복 제거 후 병합.

---

## 11. 개발 환경

### 로컬 실행

```bash
# 1. 의존성 설치
pnpm install

# 2. DB 시작
docker compose up -d

# 3. 환경변수 설정
cp .env.example .env.local
# OPENAI_API_KEY, ANTHROPIC_API_KEY 중 하나 이상 설정

# 4. DB 마이그레이션
cd apps/game-studio/api && npx drizzle-kit push

# 5. 개발 서버 실행
pnpm dev
# Web: http://localhost:4000
# API: http://localhost:3001
```

### Turborepo 태스크

```json
{
  "dev":   { "cache": false, "interactive": true },
  "build": { "dependsOn": ["^build"], "outputs": ["dist/**", ".next/**"] },
  "lint":  { "cache": true },
  "test":  { "cache": true }
}
```

`build`는 패키지 의존성 순서를 자동으로 해결한다 (`^build`).

### CLI 직접 실행

```bash
# Gentity CLI
cd packages/game-studio/gentity-cli
pnpm build && pnpm start gentity "idle restaurant"

# MCP 서버
cd packages/game-studio/gentity-mcp
pnpm build && pnpm start
```

---

## 12. 디렉토리별 파일 목록

### apps/game-studio/api/src/

```
src/
├── main.ts                          # NestJS 부트스트랩
├── app.module.ts                    # 루트 모듈
├── request-logger.middleware.ts     # HTTP 요청 로깅
├── database/
│   ├── drizzle.module.ts            # Drizzle ORM 글로벌 모듈
│   └── schema.ts                    # 6개 테이블 스키마
├── gentity/
│   ├── gentity.module.ts
│   ├── gentity.controller.ts        # /api/gentity/*
│   └── gentity.service.ts
├── buildity/
│   ├── buildity.module.ts
│   ├── buildity.controller.ts       # /api/buildity/*
│   ├── buildity.service.ts
│   └── prd-sections.ts              # 7개 PRD 섹션 정의
├── craftity/
│   ├── craftity.module.ts
│   ├── craftity.controller.ts       # /api/craftity/*
│   ├── craftity.service.ts
│   └── ast-validator.service.ts     # TypeScript 컴파일 검증
├── assistant/
│   ├── assistant.module.ts
│   ├── assistant.controller.ts      # /api/assistant, /api/gentity/suggest-keywords
│   ├── assistant.service.ts
│   └── tools.ts                     # LangChain 에이전트 도구
└── scraper/
    ├── scraper.module.ts
    ├── google-play.service.ts       # Google Play 래퍼
    └── app-store.service.ts         # App Store 래퍼
```

### packages/game-studio/gentity-core/src/

```
src/
├── index.ts                         # 공개 API: analyze()
├── graph.ts                         # LangGraph StateGraph 정의
├── state.ts                         # 그래프 상태 타입
├── logger.ts                        # Winston 로거
├── retry.ts                         # withRetry() 지수 백오프
├── llm/
│   └── factory.ts                   # LLM 모델 생성
├── events/
│   └── emitter.ts                   # 이벤트 발행 (noop + collecting)
├── nodes/
│   ├── base.node.ts                 # 추상 베이스 노드
│   ├── parse.node.ts                # 쿼리 파싱
│   ├── scout.node.ts                # 경쟁작 수집
│   ├── validate-search.node.ts      # 검색 검증
│   ├── analyze.node.ts              # 리뷰 분석
│   ├── create.node.ts               # 컨셉 생성
│   ├── verify.node.ts               # 품질 검증
│   └── format.node.ts               # 결과 포맷
└── prompts/
    └── markdown-guide.ts            # 마크다운/Mermaid 가이드
```

### packages/game-studio/craftity-core/src/

```
src/
├── index.ts                         # 공개 API: craft()
├── graph.ts                         # LangGraph StateGraph 정의
├── state.ts                         # 그래프 상태 타입
├── logger.ts                        # Winston 로거
├── retry.ts                         # withRetry()
├── llm/
│   └── factory.ts                   # LLM 모델 생성
├── nodes/
│   ├── base.node.ts                 # 추상 베이스 노드
│   ├── parse-prd.node.ts            # PRD 마크다운 파싱
│   ├── design-structure.node.ts     # 프로젝트 구조 설계
│   ├── setup-assets.node.ts         # 에셋 매니페스트 생성
│   ├── generate-files.node.ts       # 4-Phase 코드 생성
│   ├── ast-validate.node.ts         # TypeScript 검증 + 재생성
│   └── finalize.node.ts             # 최종 결과 조립
├── prompts/
│   ├── system-prompts.ts            # 노드별 시스템 프롬프트
│   └── phaser-guide.ts              # Phaser 3 프레임워크 가이드
└── templates/
    ├── index-html.ts                # index.html 템플릿
    ├── package-json.ts              # package.json 템플릿
    ├── tsconfig-json.ts             # tsconfig.json 템플릿
    └── vite-config.ts               # vite.config.ts 템플릿
```
