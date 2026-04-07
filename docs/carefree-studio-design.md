# Carefree Studio - AI 기반 게임 컨셉 생성 및 PRD 빌드 플랫폼

## 목차

1. [문제 정의](#1-문제-정의)
2. [해결 방법](#2-해결-방법)
3. [사용할 AI 도구](#3-사용할-ai-도구)
4. [프로토타이핑 계획](#4-프로토타이핑-계획)
5. [프로토타이핑 방법](#5-프로토타이핑-방법)
6. [바이브 코딩 지시](#6-바이브-코딩-지시)

---

## 1. 문제 정의

### 해결하려는 문제

슈퍼센트와 같은 하이퍼캐주얼 게임 퍼블리셔의 핵심 경쟁력은 **"얼마나 많은 게임 컨셉을 빠르게 테스트하고, 시장에서 통할 컨셉을 정확히 골라내는가"**이다.

현재 이 프로세스에는 명확한 병목이 존재한다.

| 단계 | 현재 방식 | 문제점 |
|---|---|---|
| **컨셉 발굴** | 기획자가 트렌드/경험 기반으로 아이디어 도출 | 개인 경험에 의존, 장르별 편향 발생 |
| **경쟁작 분석** | 앱스토어에서 수동으로 유사 게임 검색/플레이/정리 | 1건당 2-4시간, 정성적 판단에 의존 |
| **유저 니즈 파악** | 경쟁작 리뷰를 직접 읽거나 생략 | 수천 건의 리뷰를 사람이 읽는 것은 비현실적 |
| **컨셉 정제** | 위 정보를 종합해 기획자가 수동 정리 | 정보 수집 → 정리 → 반영의 피드백 루프가 느림 |
| **PRD 작성** | 컨셉을 기반으로 기획자가 수동으로 PRD 문서 작성 | 포맷 불일치, 경쟁작 데이터 반영 누락 |

**핵심 Pain Point**: 기획자 한 명이 주당 테스트할 수 있는 컨셉 수가 제한적이며, 경쟁작 분석과 유저 인사이트 수집에 들이는 시간이 컨셉 자체를 고민하는 시간을 압도한다.

### 대상 사용자

**게임 기획자 (Game Designer / Product Manager)**

- 슈퍼센트 내부에서 새 게임 컨셉을 발굴하고 초기 기획 문서를 작성하는 사람
- 주 업무: 트렌드 파악 → 컨셉 제안 → 내부 검토 → CPI 테스트 의사결정

### 현재 업무 방식

1. 기획자가 앱스토어 트렌드, 경쟁사 게임, 개인 경험을 기반으로 게임 아이디어를 도출
2. 유사 게임을 앱스토어에서 수동 검색하고, 직접 플레이하며 분석 문서 작성
3. 유저 리뷰는 시간 부족으로 일부만 확인하거나 생략
4. 위 정보를 종합하여 게임 컨셉 문서를 수동으로 작성
5. 컨셉이 채택되면 별도로 PRD를 처음부터 수동 작성

### 주요 불편 사항

- 경쟁작 1건 분석에 2-4시간 소요. 기획 시간보다 리서치 시간이 더 길다
- 유저 리뷰에서 인사이트를 체계적으로 추출할 방법이 없다
- 컨셉 문서와 PRD 사이에 단절이 있어, 경쟁작 인사이트가 PRD에 반영되지 않는다
- 기획자 개인의 장르 편향으로 다양한 컨셉 탐색이 어렵다

### 기대 효과

- 경쟁작 분석 시간: **2-4시간 → 5분 이내**
- 컨셉 초안 작성 시간: **반나절 → 10분 이내**
- 주당 테스트 가능 컨셉 수 증가 (기획자가 분석 대신 창의적 판단에 집중)
- 컨셉 → PRD 연속성 확보 (경쟁작 인사이트가 PRD에 자동 반영)

---

## 2. 해결 방법

### 제품 개요: Carefree Studio

AI 기반 게임 컨셉 생성 및 PRD 빌드 플랫폼. 두 개의 독립 기능으로 구성된다.

```
Carefree Studio
├── Gentity  (Generate + Identity) — 경쟁작 분석 & 게임 컨셉 생성
└── Buildity (Build + Identity)    — Chip UI 기반 단계적 PRD 빌드
```

### 기능 1: Gentity

게임 장르/키워드를 입력하면 Google Play와 App Store에서 경쟁작을 자동 수집하고, 유저 리뷰를 AI로 분석하여, 경쟁작 인사이트를 반영한 게임 컨셉을 생성한다.

**제공 형태**: Web UI / MCP Server / CLI

- **Web UI**: 키워드 입력 → 분석 진행률 실시간 스트리밍 → 결과 대시보드 (경쟁작 리포트, 유저 인사이트, AI 게임 컨셉)
- **MCP Server**: Claude Desktop, Cursor 등에서 Tool로 호출. `gentity_analyze("idle restaurant")` → 분석 결과 반환
- **CLI**: 터미널에서 `npx carefree-studio gentity "idle restaurant"` → 결과 출력 + MD 파일 저장

### 기능 2: Buildity

Gentity에서 생성한 게임 컨셉(또는 직접 입력한 컨셉)을 기반으로, 달각(DalGak) 스타일의 Chip 기반 가이드 선택 UI를 통해 단계적으로 PRD를 구체화한다.

**제공 형태**: Web UI 전용

6단계 스텝 위저드:

| 스텝 | PRD 섹션 | 칩 예시 |
|---|---|---|
| 1. 코어 루프 | Game Mechanics | 터치→제조, 자동 생산, 합성, 확장 |
| 2. 수익화 모델 | Monetization | 리워드 광고, IAP, 배틀패스, 광고 제거 |
| 3. 타겟 유저 | Target Audience | 캐주얼 10대, 여성 20-30대, 전연령 |
| 4. 아트 스타일 | Art Direction | 2D 카툰, 복셀, 미니멀, 로우폴리 |
| 5. 기술 요구사항 | Technical Spec | Unity, 오프라인 지원, 세로 고정 |
| 6. KPI & 성공 기준 | Success Metrics | CPI < $0.3, D1 > 40%, D7 > 15% |

핵심 UX 요소:
- **AI 동적 칩 추천**: 각 스텝에서 이전 선택 + Gentity 인사이트를 기반으로 AI가 맥락에 맞는 칩을 추천
- **카테고리별 칩 새로고침**: 각 칩 카테고리에 🔄 버튼. 이미 선택한 칩은 유지하고 미선택 칩만 새로운 옵션으로 교체
- **직접 입력**: 모든 스텝에 `[+ 직접 입력]` 버튼으로 사용자 자율성 보장
- **인사이트 힌트 카드**: 각 스텝 하단에 Gentity의 경쟁작 분석 데이터를 근거로 "왜 이 칩을 추천하는지" 표시

### 핵심 기능 요약

| 기능 | 설명 |
|---|---|
| 경쟁작 자동 수집 | Google Play + App Store에서 키워드 기반 경쟁 게임 검색 및 메타데이터 수집 |
| 리뷰 AI 분석 | 수천 건의 유저 리뷰를 감성 분석 + 토픽 분류 + 인사이트 추출 |
| AI 게임 컨셉 생성 | 경쟁작 데이터 + 유저 인사이트를 반영한 게임 컨셉 문서 자동 생성 |
| 품질 검증 루프 | 생성된 컨셉이 인사이트를 실제로 반영했는지 AI가 검증. 미달 시 재생성 |
| Chip 기반 PRD 빌드 | 달각 스타일의 선택형 UI로 컨셉을 단계적으로 PRD로 구체화 |
| 마크다운 PRD 출력 | 최종 PRD를 마크다운으로 생성. 복사/다운로드 지원 |
| 멀티 인터페이스 | 동일한 분석 코어를 Web, MCP, CLI에서 사용 |

### 사용자 이용 흐름 (User Flow)

#### Gentity Flow

```
[1. 입력]
    │  키워드 입력: "idle restaurant"
    │  (선택) 장르 필터, 분석 옵션
    │
    ▼
[2. 분석 진행] ← 노드별 실시간 이벤트 스트리밍
    │  ✅ 쿼리 분석 완료
    │  ⏳ Google Play + App Store에서 경쟁작 15개 수집 중...
    │  ⏳ 리뷰 3,241건 분석 중...
    │  ⏳ 게임 컨셉 생성 중...
    │  ⏳ 품질 검증 중...
    │  ✅ 완료
    │
    ▼
[3. 결과 대시보드] ← 3개 탭
    │
    ├── 탭 1: 경쟁작 리포트
    │   - 경쟁 게임 카드 리스트 (앱 아이콘, 평점, 설치 수, 플랫폼 뱃지)
    │   - 장르 내 평균 평점, 설치 수 요약
    │
    ├── 탭 2: 유저 인사이트
    │   - 유저가 좋아하는 것 Top 5
    │   - 유저가 싫어하는 것 Top 5
    │   - 충족되지 않은 니즈 (기회 영역)
    │   - 리뷰 원문 샘플 (펼쳐보기)
    │
    └── 탭 3: AI 게임 컨셉
        - 게임 제목, 핵심 메카닉, 타겟 유저
        - 경쟁작 대비 차별화 포인트
        - 수익화 전략
        │
        └── [Buildity에서 PRD 만들기] ← Buildity 연결 버튼
```

#### Buildity Flow

```
[1. 컨셉 진입]
    │  Gentity 결과에서 넘어옴 OR 직접 컨셉 텍스트 입력
    │
    ▼
[2. 6스텝 Chip 위저드]
    │
    │  Step 1/6: 코어 루프
    │  → AI가 컨셉 + 인사이트 기반으로 칩 추천
    │  → 사용자가 칩 선택/해제/직접 입력
    │  → 카테고리별 🔄 새로고침 가능
    │
    │  Step 2/6: 수익화 모델
    │  Step 3/6: 타겟 유저 & 시장
    │  Step 4/6: 아트 스타일 & 분위기
    │  Step 5/6: 기술 요구사항
    │  Step 6/6: KPI & 성공 기준
    │
    ▼
[3. PRD 프리뷰 & 생성]
    │  마크다운 PRD 실시간 스트리밍 생성
    │  [복사] [MD 다운로드] [재생성] [스텝 수정하기]
```

---

## 3. 사용할 AI 도구

### AI 모델

| 모델 | 용도 | 선택 이유 |
|---|---|---|
| **Claude API (Anthropic)** | 리뷰 분석, 인사이트 추출, 컨셉 생성, 칩 추천, PRD 생성 | Structured Output 지원, 긴 컨텍스트 윈도우(리뷰 배치 처리에 적합), 한국어 품질 우수 |

### AI 오케스트레이션

| 도구 | 용도 | 선택 이유 |
|---|---|---|
| **LangChain.js** | LLM 추상화 레이어, Structured Output(Zod 스키마), Tool 정의 | Claude API를 일관된 인터페이스로 호출. 모델 교체 시 코드 변경 최소화 |
| **LangGraph.js** | StateGraph 기반 6노드 파이프라인, conditional edge, 상태 관리 | 멀티스텝 AI 파이프라인을 선언적 그래프로 구성. 조건부 분기(검증 실패 시 재생성) 지원 |

### 핵심 설계 원칙: LLM 최소 호출

LLM을 무조건 많이 쓰는 것이 아니라, 꼭 필요한 곳에만 정확히 투입한다.

| 노드 | LLM 호출 | 용도 | 비용 최적화 |
|---|---|---|---|
| PARSE (쿼리 분석) | 1회 | 자연어 → 구조화 파라미터 | Structured Output |
| SCOUT (경쟁작 수집) | 0회 | 데이터 수집 | 규칙 기반 |
| ANALYZE (리뷰 분석) | 1회 | 리뷰 배치 분석 | 전처리로 3000→300건 압축 |
| CREATE (컨셉 생성) | 1회 | 컨셉 문서 생성 | Structured Output |
| VERIFY (품질 검증) | 1회 | 인사이트 반영 검증 | 실패 시만 재시도 (최대 2회) |
| FORMAT (결과 포맷) | 0회 | 결과 조합 | 템플릿 기반 |
| **합계** | **3~4회** | | **$0.05~0.15/요청** |

일반적인 접근(리뷰당 LLM 1회 호출)과 비교하면 수백~수천 배 효율적이다.

### 데이터 수집 도구

| 도구 | 용도 |
|---|---|
| **google-play-scraper** (Node.js) | Google Play 앱 검색, 메타데이터 수집, 리뷰 수집 (앱당 200~500건) |
| **app-store-scraper** (Node.js) | Apple App Store 리뷰 수집 (국가당 ~500건) |
| **iTunes Search API** | Apple App Store 앱 검색 (무료, 인증 불필요, 최대 200건) |

### MCP (Model Context Protocol)

| 도구 | 용도 |
|---|---|
| **@modelcontextprotocol/sdk** | Gentity를 MCP Server로 제공. Claude Desktop, Cursor 등에서 Tool로 호출 가능 |

---

## 4. 프로토타이핑 계획

### 프로토타입 목적

과제 평가자에게 다음을 증명한다:

1. **설계 역량** — LangGraph 멀티스텝 파이프라인을 직접 구성할 수 있다
2. **실행력** — 기획이 아닌 실제 동작하는 제품을 만든다
3. **AI 활용 판단력** — LLM을 어디에 쓰고 어디에 안 쓰는지 의도적으로 설계한다
4. **인터페이스 확장성** — 같은 코어를 Web/MCP/CLI로 제공하는 아키텍처 감각

### 구현 범위

| 기능 | 포함 | 제외 |
|---|---|---|
| **Gentity Web UI** | 키워드 입력 → 6노드 파이프라인 실행 → 결과 대시보드 (3탭) | 로그인, 히스토리 저장 |
| **Gentity MCP Server** | Claude Desktop에서 Tool로 호출 가능한 MCP 서버 | Cursor 통합 테스트 |
| **Gentity CLI** | `npx carefree-studio gentity "keyword"` → 터미널 결과 출력 + MD 파일 저장 | npm 퍼블리시 |
| **Buildity Web UI** | 6스텝 Chip 위저드 → 마크다운 PRD 생성 → 복사/다운로드 | PRD 버전 관리, 협업 |
| **데이터 수집** | Google Play 검색 + 리뷰, Apple App Store 검색 + 리뷰 (실제 데이터) | - |
| **DB** | PostgreSQL — 경쟁작 메타데이터 + 리뷰 캐싱 + 분석 결과 저장 | 유저 관리, 인증 |

### 기술 스택

| 레이어 | 기술 | 역할 |
|---|---|---|
| **프론트엔드** | Next.js 15 (App Router) | 대시보드 UI, Server Actions, 스트리밍 응답 |
| **UI 컴포넌트** | shadcn/ui + Tailwind CSS | 프로덕션급 UI 컴포넌트 + 유틸리티 스타일링 |
| **백엔드 API** | Nest.js | REST API, 데이터 수집, WebSocket 진행률 전달 |
| **AI 오케스트레이션** | LangChain.js + LangGraph.js | 직접 설계한 StateGraph 기반 6노드 파이프라인 |
| **데이터베이스** | PostgreSQL + Drizzle ORM | 앱 메타데이터, 리뷰, 분석 결과 캐싱 |
| **데이터 수집** | google-play-scraper, app-store-scraper | 앱스토어 검색 및 리뷰 크롤링 |
| **LLM** | Claude API (Anthropic) | 리뷰 분석, 인사이트 추출, 컨셉 생성 |
| **MCP** | @modelcontextprotocol/sdk | Claude Desktop 등에서 Tool 호출 |
| **CLI** | Commander.js + ora | 터미널 인터페이스 |
| **모노레포** | Turborepo | 패키지 관리 |

### 사용할 주요 라이브러리

| 패키지 | 용도 |
|---|---|
| `@langchain/core` | LLM 추상화, Structured Output |
| `@langchain/langgraph` | StateGraph, conditional edges |
| `@langchain/anthropic` | Claude API 연결 |
| `google-play-scraper` | Google Play 데이터 수집 |
| `app-store-scraper` | Apple App Store 리뷰 수집 |
| `@modelcontextprotocol/sdk` | MCP Server 구현 |
| `commander` + `ora` | CLI 인터페이스 |
| `drizzle-orm` + `drizzle-kit` | PostgreSQL ORM + 마이그레이션 |
| `@tanstack/react-query` | 프론트엔드 데이터 페칭 |
| `tailwindcss` + `tailwindcss-animate` | 유틸리티 CSS + 애니메이션 |
| `shadcn/ui` | UI 컴포넌트 (Button, Card, Tabs, Dialog 등) |
| `motion` | React 애니메이션 (칩 선택, 카드 등장 등) |
| `react-markdown` | PRD 마크다운 렌더링 |
| `turborepo` | 모노레포 관리 |

### 입력 데이터 및 출력 방식

**입력**:
- 사용자 키워드 (자연어): `"idle restaurant"`, `"snake game casual"` 등
- (선택) 장르 필터, 분석 옵션

**출력**:

| 산출물 | 형식 | 인터페이스별 |
|---|---|---|
| 경쟁작 리포트 | JSON → 카드 UI | Web: 시각화 / MCP: 구조화 텍스트 / CLI: 테이블 |
| 유저 인사이트 | JSON → 인사이트 카드 | Web: 탭 UI / MCP: 요약 텍스트 / CLI: 컬러 출력 |
| AI 게임 컨셉 | JSON → 컨셉 카드 | Web: 상세 카드 / MCP: 구조화 텍스트 / CLI: MD 파일 |
| PRD 문서 | 마크다운 | Web: 프리뷰 + 다운로드 (Web 전용) |

---

## 5. 프로토타이핑 방법

### 프로젝트 구조

```
carefree-studio/
│
├── apps/
│   ├── web/                              # Next.js 15 (App Router)
│   │   ├── app/
│   │   │   ├── page.tsx                  # 랜딩 페이지
│   │   │   ├── gentity/
│   │   │   │   ├── page.tsx              # 입력 화면
│   │   │   │   └── [analysisId]/
│   │   │   │       └── page.tsx          # 결과 대시보드
│   │   │   └── buildity/
│   │   │       ├── page.tsx              # 컨셉 입력
│   │   │       ├── steps/
│   │   │       │   └── page.tsx          # 6스텝 Chip 위저드
│   │   │       └── result/
│   │   │           └── page.tsx          # PRD 프리뷰
│   │   │
│   │   └── components/
│   │       ├── common/                   # 공통 컴포넌트
│   │       │   ├── progress-tracker.tsx
│   │       │   ├── loading-spinner.tsx
│   │       │   └── markdown-renderer.tsx
│   │       ├── gentity/                  # Gentity 전용
│   │       │   ├── search-input.tsx
│   │       │   ├── analysis-progress.tsx
│   │       │   ├── competitor-card.tsx
│   │       │   ├── competitor-grid.tsx
│   │       │   ├── insight-panel.tsx
│   │       │   └── concept-card.tsx
│   │       ├── buildity/                 # Buildity 전용
│   │       │   ├── step-wizard.tsx
│   │       │   ├── chip-bar.tsx
│   │       │   ├── chip-category.tsx
│   │       │   ├── chip-input.tsx
│   │       │   ├── insight-hint.tsx
│   │       │   └── prd-preview.tsx
│   │       └── layout/                   # 레이아웃
│   │           ├── header.tsx
│   │           ├── sidebar.tsx
│   │           └── footer.tsx
│   │
│   └── api/                              # Nest.js
│       ├── src/
│       │   ├── gentity/
│       │   │   ├── gentity.controller.ts
│       │   │   ├── gentity.service.ts
│       │   │   └── gentity.gateway.ts    # WebSocket 진행률
│       │   ├── buildity/
│       │   │   ├── buildity.controller.ts
│       │   │   └── buildity.service.ts
│       │   ├── scraper/
│       │   │   ├── google-play.service.ts
│       │   │   └── app-store.service.ts
│       │   └── database/
│       │       ├── schema.ts             # Drizzle ORM 스키마
│       │       └── drizzle.module.ts
│       └── main.ts
│
├── packages/
│   ├── shared/                           # 프론트 + 백엔드 공유 타입
│   │   ├── src/
│   │   │   ├── types/
│   │   │   │   ├── events.ts             # NodeEvent discriminated union
│   │   │   │   ├── gentity.ts            # Gentity 도메인 타입
│   │   │   │   ├── buildity.ts           # Buildity 도메인 타입
│   │   │   │   ├── scraper.ts            # 스크래핑 결과 타입
│   │   │   │   └── api.ts               # API 요청/응답 타입
│   │   │   ├── constants/
│   │   │   │   └── graph.ts              # 그래프/노드 라벨 상수
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   ├── gentity-core/                     # 순수 파이프라인 로직
│   │   ├── src/
│   │   │   ├── graph.ts                  # LangGraph StateGraph 정의
│   │   │   ├── state.ts                  # State 타입 정의
│   │   │   ├── nodes/
│   │   │   │   ├── base.node.ts          # BaseNode 추상 클래스
│   │   │   │   ├── parse.node.ts
│   │   │   │   ├── scout.node.ts
│   │   │   │   ├── analyze.node.ts
│   │   │   │   ├── create.node.ts
│   │   │   │   ├── verify.node.ts
│   │   │   │   └── format.node.ts
│   │   │   ├── events/
│   │   │   │   └── node-event.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   ├── scraper-adapters/                 # 공유 스크래퍼 패키지
│   │   ├── src/
│   │   │   ├── google-play.adapter.ts
│   │   │   ├── app-store.adapter.ts
│   │   │   └── index.ts
│   │   └── package.json
│   │
│   ├── gentity-mcp/                      # MCP Server 어댑터
│   │   ├── src/
│   │   │   └── server.ts
│   │   └── package.json
│   │
│   └── gentity-cli/                      # CLI 어댑터
│       ├── src/
│       │   └── cli.ts
│       └── package.json
│
├── drizzle/
│   └── migrations/
│
├── docker-compose.yml                    # PostgreSQL
├── turbo.json                            # Turborepo 모노레포 설정
└── package.json
```

### AI 파이프라인 아키텍처: LangGraph.js 6노드 StateGraph

```
사용자 입력: "idle restaurant 장르로 게임 컨셉 만들어줘"
│
▼
┌─────────────────────────────────────────────────────────┐
│              LangGraph.js StateGraph                     │
│                                                         │
│  ┌──────────┐    ┌──────────┐    ┌──────────────┐       │
│  │ ① PARSE  │───▶│ ② SCOUT  │───▶│ ③ ANALYZE    │       │
│  │ 쿼리 분석 │    │ 경쟁작 수집│    │ 리뷰 분석    │       │
│  │ LLM 1회  │    │ LLM 0회  │    │ LLM 1회      │       │
│  └──────────┘    └──────────┘    └──────┬───────┘       │
│                                         │               │
│                                         ▼               │
│  ┌──────────┐    ┌──────────┐    ┌──────────────┐       │
│  │ ⑥ FORMAT │◀───│ ⑤ VERIFY │◀──│ ④ CREATE     │       │
│  │ 결과 포맷 │    │ 품질 검증 │    │ 컨셉 생성    │       │
│  │ LLM 0회  │    │ LLM 1회  │    │ LLM 1회      │       │
│  └──────────┘    └─────┬────┘    └──────────────┘       │
│                        │                                │
│                   실패 시 조건부                          │
│                   재시도 ──────▶ ④ CREATE로 복귀          │
│                   (최대 2회)                              │
│                                                         │
└─────────────────────────────────────────────────────────┘
```

#### 각 노드 상세

**① PARSE — 쿼리 분석 (LLM 1회)**

- 입력: 사용자 자연어 (`"idle restaurant 느낌의 캐주얼 게임"`)
- 처리: LLM이 Structured Output(Zod 스키마)으로 구조화된 검색 파라미터 변환
- 출력: `{ keywords: ["idle restaurant", "cooking tycoon"], genre: "simulation", mechanics: ["idle", "management"] }`

**② SCOUT — 경쟁작 수집 (LLM 0회)**

- 입력: PARSE의 구조화된 파라미터
- 처리: google-play-scraper + app-store-scraper로 키워드 검색 + 리뷰 수집
  - Google Play: `search(keyword)` → 상위 15개 게임 메타데이터 + 리뷰 200건/앱
  - App Store: iTunes Search API로 검색 + app-store-scraper로 리뷰 수집
  - 두 플랫폼 결과 병합 및 중복 제거
- 출력: `{ competitors: [...], reviews: [...] }`
- PostgreSQL 캐싱: 동일 키워드는 24시간 내 재수집 안 함

**③ ANALYZE — 리뷰 분석 (LLM 1회)**

- 입력: 경쟁작의 리뷰 (총 ~3,000건)
- 처리:
  - 규칙 기반 전처리: 중복 제거, 언어 필터, 길이 필터
  - 리뷰를 게임별로 그룹핑 후 대표 리뷰 샘플링 (~300건으로 압축)
  - LLM 1회 배치 호출: 감성 분류 + 토픽 추출 + 인사이트 요약
- 출력: `{ topStrengths, topPainPoints, unmetNeeds, trendPatterns }`

**④ CREATE — 컨셉 생성 (LLM 1회)**

- 입력: PARSE(장르/메카닉) + SCOUT(경쟁작 데이터) + ANALYZE(인사이트) 전체 컨텍스트
- 처리: Structured Output으로 게임 컨셉 문서 생성
- 출력: `{ title, coreLoop, mechanics, targetUser, differentiation, monetization, cpiTestPlan }`

**⑤ VERIFY — 품질 검증 (LLM 1회)**

- 입력: CREATE의 컨셉 문서 + ANALYZE의 인사이트
- 처리: 컨셉이 인사이트를 실제로 반영했는지 검증
- 출력: `{ passed: boolean, feedback: string }`
- 조건부 분기: 실패 시 feedback을 포함해 ④ CREATE로 복귀 (최대 2회)

**⑥ FORMAT — 결과 포맷팅 (LLM 0회)**

- 입력: 모든 노드의 결과물
- 처리: 규칙 기반으로 최종 리포트 구조 조립
- 출력: 프론트엔드에 전달할 구조화된 JSON

### BaseNode 추상 클래스 — 이벤트 발행 강제

모든 노드는 `BaseNode`를 상속받아 구현하며, `execute()` 메서드가 시작/완료/에러 이벤트를 자동 발행한다. 서브클래스는 `process()` 내에서 `emitProgress()`를 호출하여 중간 진행 이벤트를 발행한다.

```typescript
abstract class BaseNode<TInput, TOutput, TDetail extends NodeProgressDetail = NodeProgressDetail> {
  abstract readonly nodeId: string;

  constructor(
    private emitter: NodeEventEmitter,
    private graphId: string,
  ) {}

  protected abstract process(input: TInput): Promise<TOutput>;
  protected abstract buildSummary(result: TOutput): NodeCompleteSummary;

  async execute(input: TInput): Promise<TOutput> {
    this.emitStart();
    try {
      const result = await this.process(input);
      this.emitComplete(this.buildSummary(result));
      return result;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      this.emitError(message, 'INTERNAL');
      throw error;
    }
  }

  protected emitProgress(message: string, progress: number, detail?: TDetail) {
    // node:progress 이벤트 발행
  }
}
```

이벤트 스트림 예시:

```
{ graphId: "gentity", nodeId: "parse",   type: "node:start",    data: { message: "..." } }
{ graphId: "gentity", nodeId: "parse",   type: "node:complete", data: { message: "...", summary: { ... } } }
{ graphId: "gentity", nodeId: "scout",   type: "node:start",    data: { message: "..." } }
{ graphId: "gentity", nodeId: "scout",   type: "node:progress", data: { message: "Google Play에서 검색 중...", progress: 20 } }
{ graphId: "gentity", nodeId: "scout",   type: "node:progress", data: { message: "App Store에서 검색 중...", progress: 40 } }
...
```

### 멀티 인터페이스 아키텍처 — Gentity Core 분리

```
┌─────────────────────────────────────────────────┐
│              Gentity Core (패키지)                │
│                                                 │
│  LangGraph.js 6노드 파이프라인                    │
│                                                 │
│  입력: AnalyzeRequest                            │
│  출력: GentityReport                             │
└────────┬──────────┬──────────┬──────────────────┘
         │          │          │
    ┌────▼───┐ ┌────▼───┐ ┌───▼────┐
    │ Web UI │ │  MCP   │ │  CLI   │
    │ (Next) │ │ Server │ │ (npx)  │
    └────────┘ └────────┘ └────────┘
```

`gentity-core`는 어떤 인터페이스에도 의존하지 않는 순수 함수 패키지. Web/MCP/CLI가 동일한 파이프라인을 호출한다.

### 공유 타입 시스템

프론트엔드와 백엔드가 공유하는 모든 타입은 `packages/shared`에 정의한다.

**NodeEvent — Discriminated Union**:

```typescript
interface NodeStartEvent {
  type: 'node:start';
  graphId: string;
  nodeId: string;
  timestamp: number;
  data: { message: string };
}

interface NodeProgressEvent {
  type: 'node:progress';
  graphId: string;
  nodeId: string;
  timestamp: number;
  data: { message: string; progress: number; detail?: NodeProgressDetail };
}

interface NodeCompleteEvent {
  type: 'node:complete';
  graphId: string;
  nodeId: string;
  timestamp: number;
  data: { message: string; summary: NodeCompleteSummary };
}

interface NodeErrorEvent {
  type: 'node:error';
  graphId: string;
  nodeId: string;
  timestamp: number;
  data: { message: string; code: ErrorCode };
}

type NodeEvent =
  | NodeStartEvent
  | NodeProgressEvent
  | NodeCompleteEvent
  | NodeErrorEvent;
```

**NodeProgressDetail — Discriminated Union**:

```typescript
type NodeProgressDetail =
  | { kind: 'scraping'; appTitle: string; current: number; total: number }
  | { kind: 'analyzing'; reviewCount: number }
  | { kind: 'generating' };
```

**NodeCompleteSummary — Discriminated Union**:

```typescript
type NodeCompleteSummary =
  | { kind: 'scout'; competitorCount: number; reviewCount: number; platforms: Platform[] }
  | { kind: 'analyze'; strengthCount: number; painPointCount: number }
  | { kind: 'create'; conceptTitle: string }
  | { kind: 'verify'; passed: boolean; feedback?: string };
```

**그래프/노드 라벨 상수**:

```typescript
export const GRAPH_LABELS: Record<string, string> = {
  gentity: "Gentity 분석",
  buildity: "Buildity PRD 빌드",
} as const;

export const NODE_LABELS: Record<string, Record<string, string>> = {
  gentity: {
    parse: "쿼리 분석",
    scout: "경쟁작 수집",
    analyze: "리뷰 분석",
    create: "컨셉 생성",
    verify: "품질 검증",
    format: "결과 포맷",
  },
  buildity: {
    generate: "칩 생성",
    build: "PRD 생성",
  },
} as const;
```

### DB 스키마 (PostgreSQL + Drizzle ORM)

```sql
-- 경쟁작 메타데이터 캐싱
competitors
  id            UUID PRIMARY KEY
  platform      VARCHAR(20)            -- 'google_play' | 'app_store'
  app_id        VARCHAR(255)
  title         VARCHAR(255)
  score         DECIMAL(2,1)
  ratings       INTEGER
  installs      VARCHAR(50)
  genre         VARCHAR(100)
  description   TEXT
  icon_url      TEXT
  fetched_at    TIMESTAMP
  UNIQUE(platform, app_id)

-- 리뷰 캐싱
reviews
  id            UUID PRIMARY KEY
  competitor_id UUID REFERENCES competitors(id)
  platform      VARCHAR(20)
  review_id     VARCHAR(255)
  text          TEXT
  score         INTEGER                -- 1-5
  thumbs_up     INTEGER
  created_at    TIMESTAMP
  fetched_at    TIMESTAMP

-- 분석 결과 저장
analyses
  id            UUID PRIMARY KEY
  query         VARCHAR(255)
  parsed_params JSONB                  -- ParsedParams 타입
  competitors   JSONB                  -- Competitor[] 타입
  insights      JSONB                  -- ReviewInsights 타입
  concept       JSONB                  -- GameConcept 타입
  final_report  JSONB                  -- GentityReport 타입
  created_at    TIMESTAMP

-- Buildity PRD
prds
  id            UUID PRIMARY KEY
  analysis_id   UUID REFERENCES analyses(id)
  steps         JSONB                  -- BuildityStep[] 타입
  markdown      TEXT
  created_at    TIMESTAMP
```

### API 엔드포인트

| Method | Path | 설명 |
|---|---|---|
| POST | `/api/gentity/analyze` | 분석 시작 → analysisId 반환 (백그라운드 실행) |
| GET (SSE) | `/api/gentity/analyze/:id/events` | 분석 진행률 SSE 스트리밍 (NodeEvent) |
| GET | `/api/gentity/result/:id` | 분석 결과 조회 |
| POST | `/api/buildity/chips` | 스텝별 칩 생성 (LLM 1회, analysisId로 insights 조회) |
| POST | `/api/buildity/chips/refresh` | 카테고리별 칩 재생성 (LLM 1회) |
| POST | `/api/buildity/build` | 최종 PRD 마크다운 생성 (LLM 1회) |
| POST (SSE) | `/api/buildity/build/stream` | PRD 마크다운 스트리밍 생성 (텍스트 청크) |

### 프론트엔드 디자인

#### 디자인 컨셉: "Arcade Control Room"

게임 개발자의 미션 컨트롤룸. Dark theme 기반, 프로페셔널한 게임 스튜디오 내부 도구 느낌.

#### 컬러 시스템

```css
/* Base — 깊은 다크 */
--bg-primary: #0A0A0F;
--bg-secondary: #12121A;
--bg-elevated: #1A1A26;
--bg-card: #16161F;

/* Gentity Accent — Cyan (분석/탐색의 차가운 지성) */
--gentity: #00E5CC;
--gentity-glow: rgba(0, 229, 204, 0.15);

/* Buildity Accent — Amber (빌드/구축의 따뜻한 에너지) */
--buildity: #FFB547;
--buildity-glow: rgba(255, 181, 71, 0.15);

/* Text */
--text-primary: #E8E8ED;
--text-secondary: #8888A0;
--text-muted: #55556A;
```

#### 타이포그래피

| 용도 | 폰트 |
|---|---|
| Display / 브랜드 | Chakra Petch |
| Body / UI | Pretendard + Geist Sans |
| Mono / 데이터 | Geist Mono |

#### shadcn/ui 컴포넌트 매핑

| 화면 요소 | shadcn 컴포넌트 |
|---|---|
| 키워드 입력 | Input + Command (자동완성) |
| 장르 필터 | ToggleGroup |
| 분석 진행률 | Progress + 커스텀 NodeChain |
| 결과 탭 | Tabs |
| 경쟁작 카드 | Card + Badge |
| 인사이트 리스트 | Accordion |
| Chip 선택 | Toggle 커스텀 |
| Chip 카테고리 | Card + Button (🔄) |
| 스텝 위저드 | 커스텀 Stepper |
| PRD 프리뷰 | ScrollArea + react-markdown |
| 복사/다운로드 | Button + DropdownMenu |
| 힌트 카드 | Alert 커스텀 |
| 토스트 | Sonner |
| 직접 입력 모달 | Dialog |

#### 핵심 화면: Gentity 분석 진행

상단에 노드 체인(파이프라인 시각화) — 완료된 노드는 초록 체크, 진행 중 노드는 glow 펄스 애니메이션, 대기 노드는 muted. 중앙에 현재 활성 노드의 실시간 상세 정보. 하단에 이벤트 로그.

#### 핵심 화면: Buildity Chip 선택

각 칩 카테고리 우측에 🔄 새로고침 버튼. 선택된 칩은 `buildity-glow` 배경 + 보더 + 체크 아이콘. 하단에 💡 인사이트 힌트 카드 (Gentity 데이터 기반 추천 근거).

#### 모션 & 트랜지션

| 상호작용 | 효과 |
|---|---|
| 노드 진행 활성화 | glow 펄스 (CSS keyframes) |
| 경쟁작 카드 등장 | stagger fade-in + slide-up (Motion) |
| 칩 선택/해제 | scale spring + 배경색 전환 (Motion) |
| 칩 카테고리 새로고침 | fade-out → shimmer → stagger fade-in (Motion AnimatePresence) |
| PRD 생성 | 스트리밍 타이핑 효과 + 커서 블링크 |

### 구현 일정

| 날짜 | 작업 | 산출물 |
|---|---|---|
| Day 1 | 모노레포 셋업, DB 스키마, Scraper 구현 | 프로젝트 골격 + 데이터 수집 동작 |
| Day 2 | gentity-core 6노드 파이프라인 구현 | `analyze("idle restaurant")` 동작 |
| Day 3 | Nest.js API + WebSocket 진행률 | API 엔드포인트 동작 |
| Day 4 | Next.js Gentity UI (입력→진행률→결과) | Gentity 웹 기능 완성 |
| Day 5 | Buildity Chip UI + PRD 생성 | Buildity 웹 기능 완성 |
| Day 6 | MCP Server + CLI 구현 | 3개 인터페이스 모두 동작 |
| Day 7 | 데모 영상 촬영, 과제 문서 작성, PDF 제출 | 최종 제출물 |

---

## 6. 바이브 코딩 지시

> 아래는 AI에게 프로토타입 제작을 지시하는 프롬프트이다. 역할, 기능, UI, 기술 요구사항을 포함한다.

### 역할

```
당신은 시니어 풀스택 엔지니어이다. "Carefree Studio"라는 AI 기반 게임 컨셉 생성 및 PRD 빌드 플랫폼의 프로토타입을 구현한다.

이 프로젝트는 두 가지 핵심 기능으로 구성된다:
- Gentity (Generate + Identity): 경쟁작 분석 & 게임 컨셉 생성. Web UI / MCP Server / CLI 제공.
- Buildity (Build + Identity): 달각(DalGak) 스타일 Chip UI 기반 단계적 PRD 빌드. Web UI 전용.
```

### 기술 스택

```
- 모노레포: Turborepo
- 프론트엔드: Next.js 15 (App Router)
- 백엔드: Nest.js
- AI 오케스트레이션: LangChain.js + LangGraph.js (StateGraph 직접 구성)
- LLM: Claude API (@langchain/anthropic)
- 데이터베이스: PostgreSQL + Drizzle ORM
- 데이터 수집: google-play-scraper, app-store-scraper, iTunes Search API
- MCP: @modelcontextprotocol/sdk
- CLI: Commander.js + ora
- UI: shadcn/ui + Tailwind CSS + Motion (framer-motion)
```

### 프로젝트 구조

```
carefree-studio/
├── apps/
│   ├── web/         (Next.js 15)
│   └── api/         (Nest.js)
├── packages/
│   ├── shared/      (공유 타입 + 상수)
│   ├── gentity-core/ (LangGraph 파이프라인)
│   ├── gentity-mcp/ (MCP Server)
│   └── gentity-cli/ (CLI)
├── drizzle/         (마이그레이션)
├── docker-compose.yml
└── turbo.json
```

### 타입 시스템 원칙

```
- any, unknown 사용 금지. 모든 데이터에 명시적 인터페이스를 정의한다.
- Discriminated Union + 타입 가드로 런타임 분기를 타입 레벨에서 보장한다.
  - NodeEvent는 type 필드로 구분되는 discriminated union이다 (NodeStartEvent | NodeProgressEvent | NodeCompleteEvent | NodeErrorEvent).
  - NodeProgressDetail은 kind 필드로 구분된다 (scraping | analyzing | generating).
  - NodeCompleteSummary도 kind 필드로 구분된다 (scout | analyze | create | verify).
  - BuildityStep은 stepId 필드로 구분된다.
  - ApiResponse<T>는 success 필드로 구분된다 (ApiSuccess<T> | ApiError).
- 프론트/백엔드가 공유하는 타입은 반드시 packages/shared/src/types/에 정의한다. 양쪽에서 동일 타입을 중복 선언하지 않는다.
- 그래프/노드 표시 이름은 타입 필드가 아닌 packages/shared/src/constants/graph.ts의 상수 맵으로 관리한다. 이벤트에는 ID만 포함한다.
```

### 코드 품질 원칙

```
- 미사용 코드, 주석 처리된 코드, TODO 주석은 커밋하지 않는다.
- 하나의 함수/클래스는 하나의 책임만 갖는다. 200줄을 넘기면 분리를 검토한다.
- 중복 로직은 즉시 추출한다. 단, 2곳 이하의 유사 코드는 추상화하지 않는다 (premature abstraction 방지).
- 사이드 이펙트가 있는 함수는 이름에 동사를 명시한다 (fetchReviews, emitEvent). 순수 함수와 분리한다.
- 확장 가능성을 위한 사전 추상화(오버엔지니어링)를 하지 않는다. 현재 필요한 만큼만 구현한다.
- 레이어 간 의존 방향은 단방향: shared ← gentity-core ← api ← web. 역방향 참조 금지.
```

### 프론트엔드 스타일링 원칙

```
- 모든 스타일링은 Tailwind CSS 유틸리티 클래스로 작성한다. 인라인 style 속성, CSS 모듈, styled-components 등 별도 스타일링 방식을 사용하지 않는다.
- UI 컴포넌트는 shadcn/ui를 우선 사용한다. Button, Card, Badge, Tabs, Dialog 등 shadcn이 제공하는 컴포넌트가 있으면 반드시 그것을 사용하고, 커스텀 컴포넌트를 새로 만들지 않는다.
- shadcn 컴포넌트의 커스터마이징은 className prop에 Tailwind 클래스를 추가하는 방식으로 한다. 컴포넌트 내부를 직접 수정하지 않는다.
- shadcn에 없는 컴포넌트(Stepper, ChipBar 등)만 커스텀으로 구현하되, shadcn의 디자인 토큰과 Tailwind 컬러 시스템을 따른다.
- cn() 유틸리티(clsx + tailwind-merge)로 조건부 클래스를 결합한다. 삼항 연산자로 className 문자열을 직접 조합하지 않는다.
- 반응형은 Tailwind 브레이크포인트(sm:, md:, lg:)를 사용한다. 미디어 쿼리를 직접 작성하지 않는다.
- 다크 테마는 tailwind.config.ts의 확장 컬러(bg-primary, text-primary, gentity, buildity 등)를 사용한다. 하드코딩된 hex 값을 className에 직접 쓰지 않는다.
```

### Gentity Core — LangGraph 6노드 파이프라인

```
gentity-core의 핵심은 LangGraph.js StateGraph로 구성된 6노드 파이프라인이다.

노드 순서: PARSE → SCOUT → ANALYZE → CREATE → VERIFY → FORMAT

LLM 최소 호출 원칙:
- PARSE: LLM 1회. 자연어 쿼리를 Structured Output(Zod 스키마)으로 구조화 파라미터 변환.
- SCOUT: LLM 0회. google-play-scraper + app-store-scraper로 데이터 수집. 규칙 기반.
- ANALYZE: LLM 1회. 3000건 리뷰를 전처리로 300건 압축 후 1회 배치 분석.
- CREATE: LLM 1회. 모든 컨텍스트(파라미터 + 경쟁작 + 인사이트)를 주입하여 Structured Output으로 컨셉 생성.
- VERIFY: LLM 1회. 컨셉이 인사이트를 반영했는지 검증. 실패 시 conditional edge로 CREATE 복귀 (최대 2회).
- FORMAT: LLM 0회. 템플릿 기반 결과 조합.

BaseNode 추상 클래스:
- 모든 노드는 BaseNode<TInput, TOutput, TDetail>을 상속받아 구현한다.
- execute() 메서드가 node:start / node:complete / node:error 이벤트를 자동 발행한다.
- 서브클래스는 process() 내에서 emitProgress()를 호출하여 중간 진행 이벤트를 발행한다.
- 이벤트에는 graphId와 nodeId만 포함한다. 표시 이름은 프론트에서 상수 참조.

State 스키마:
interface GentityState {
  userQuery: string;
  parsedParams: ParsedParams;
  competitors: Competitor[];
  reviews: AppReview[];
  insights: ReviewInsights;
  concept: GameConcept;
  verification: VerificationResult;
  report: GentityReport;
}
```

### Gentity MCP Server

```
@modelcontextprotocol/sdk를 사용하여 Gentity Core를 MCP Server로 래핑한다.

Tool 정의:
- name: "gentity_analyze"
- description: "하이퍼캐주얼 게임 장르/키워드를 분석하여 경쟁작 리뷰 인사이트와 게임 컨셉을 생성합니다"
- inputSchema: { query: string (필수), maxCompetitors?: number, reviewsPerApp?: number }
- 출력: GentityReport를 구조화 텍스트로 변환하여 반환

gentity-core의 analyze() 함수를 그대로 호출하고, 결과를 텍스트 포맷으로 변환한다.
```

### Gentity CLI

```
Commander.js + ora를 사용하여 터미널 인터페이스를 구현한다.

명령어: npx carefree-studio gentity <keyword>
옵션: --max-competitors <number>, --reviews-per-app <number>

실행 흐름:
1. ora 스피너로 각 노드 진행 상태 표시
2. 결과를 컬러 포맷으로 터미널 출력
3. 전체 리포트를 ./gentity-report-YYYY-MM-DD.md 파일로 저장
```

### Buildity — Chip 기반 PRD 빌더

```
6스텝 위저드로 게임 컨셉을 PRD로 구체화한다.

각 스텝:
1. core_loop: 핵심 게임플레이 루프
2. monetization: 수익화 모델
3. target_user: 타겟 유저 & 시장
4. art_style: 아트 스타일 & 분위기
5. tech_spec: 기술 요구사항
6. kpi: KPI & 성공 기준

칩 생성 로직:
- 각 스텝 진입 시 POST /api/buildity/chips 호출 (LLM 1회)
- 이전 스텝 선택 + Gentity 컨셉 + 인사이트를 컨텍스트로 주입
- AI가 카테고리별 칩을 동적 생성
- 각 카테고리에 🔄 새로고침 버튼: POST /api/buildity/chips/refresh (LLM 1회)
  - 이미 선택한 칩은 유지
  - 미선택 칩은 excludeChipLabels로 제외하여 새 옵션만 생성

최종 PRD 생성:
- 모든 스텝 완료 후 POST /api/buildity/build (LLM 1회)
- 선택된 칩 + 컨셉을 기반으로 마크다운 PRD 생성
- 스트리밍 응답으로 타이핑 효과 구현
```

### 프론트엔드 디자인 요구사항

```
디자인 컨셉: "Arcade Control Room" — Dark theme 기반, 게임 스튜디오 내부 도구 느낌.

컬러:
- 배경: bg-primary(#0A0A0F), bg-secondary(#12121A), bg-elevated(#1A1A26), bg-card(#16161F)
- Gentity 액센트: gentity(#00E5CC) — 분석/탐색의 차가운 지성
- Buildity 액센트: buildity(#FFB547) — 빌드/구축의 따뜻한 에너지
- 텍스트: text-primary(#E8E8ED), text-secondary(#8888A0), text-muted(#55556A)

폰트:
- Display: "Chakra Petch" (Google Fonts)
- Body: "Pretendard" + "Geist Sans"
- Mono: "Geist Mono"

Gentity 분석 진행 화면:
- 상단에 노드 체인 시각화 (6개 노드가 좌→우로 연결)
- 완료 노드: bg-emerald-500/10 + border-emerald-500/30 + 체크 아이콘
- 진행 중 노드: bg-gentity-dim + border-gentity/30 + animate-glow-pulse
- 대기 노드: bg-bg-card + border-white/5 + text-text-muted
- 중앙에 현재 활성 노드의 실시간 상세 (발견된 앱이 하나씩 나타나는 stagger animation)
- 하단에 이벤트 로그 (Geist Mono, fade-in)

Buildity Chip 선택 화면:
- 미선택 칩: bg-bg-card border border-white/5, hover 시 border-buildity/20 + shadow-buildity-glow
- 선택 칩: bg-buildity-glow border border-buildity/40 text-buildity font-medium + 체크 아이콘
- 카테고리별 🔄 새로고침: 해당 칩들 fade-out → skeleton shimmer → 새 칩 stagger fade-in
- 하단 인사이트 힌트: bg-gentity-dim + border-l-2 border-gentity/60, 핵심 수치는 text-gentity font-semibold

PRD 프리뷰:
- ScrollArea 내 react-markdown 렌더링
- prose prose-invert prose-sm, 제목은 font-display
- 스트리밍 시 커서 블링크 (w-0.5 h-5 bg-buildity animate-pulse)
```

### DB 스키마

```
PostgreSQL + Drizzle ORM

테이블:
1. competitors: 경쟁작 메타데이터 캐싱 (platform + app_id UNIQUE)
2. reviews: 리뷰 캐싱 (competitor_id FK, platform 포함)
3. analyses: Gentity 분석 결과 (JSONB 컬럼: parsed_params, competitors, insights, concept, final_report)
4. prds: Buildity PRD (analysis_id FK, JSONB steps, TEXT markdown)

캐싱 전략: 동일 키워드는 24시간 내 재수집 안 함 (fetched_at 기준)
```

### 구현 순서

```
1. Turborepo 모노레포 초기화 + packages/shared 타입 정의
2. docker-compose.yml (PostgreSQL) + Drizzle 스키마 + 마이그레이션
3. apps/api (Nest.js) — scraper 모듈 (Google Play + App Store)
4. packages/gentity-core — BaseNode 추상 클래스 + 6노드 구현 + StateGraph
5. apps/api — Gentity API 엔드포인트 + WebSocket 이벤트 스트리밍
6. apps/web — Gentity UI (입력 → 진행률 → 결과 대시보드)
7. apps/api — Buildity API 엔드포인트 (칩 생성, 새로고침, PRD 빌드)
8. apps/web — Buildity UI (6스텝 Chip 위저드 → PRD 프리뷰)
9. packages/gentity-mcp — MCP Server
10. packages/gentity-cli — CLI
```
