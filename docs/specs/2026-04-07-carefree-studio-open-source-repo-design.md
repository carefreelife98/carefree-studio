# carefree-studio 독립 오픈소스 레포 설계

**날짜**: 2026-04-07
**상태**: 설계 완료
**목표**: 기존 비공개 레포의 Studio 코드를 통합하여 독립 PUBLIC 오픈소스 레포로 분리

---

## 1. 개요

Carefree Studio는 AI 기반 게임 디자인 플랫폼으로, 시장 분석(Gentity) → PRD 생성(Buildity) → 게임 코드 생성(Craftity)의 3단계 파이프라인을 제공한다.

현재 코드가 두 개의 비공개 레포에 분산되어 있다:
- **private-repo-a**: Gentity(core/CLI/MCP) + Buildity + Scraper + Shared + 설계 문서
- **private-repo-b**: Gentity + Buildity + **Craftity** + 블로그/포트폴리오

이를 `carefree-studio`라는 단일 PUBLIC 레포로 통합하여 오픈소스화한다.

---

## 2. 레포 구조

```
carefree-studio/
├── apps/
│   └── game-studio/
│       ├── api/                        # NestJS 11 백엔드
│       │   └── src/
│       │       ├── gentity/            # 분석 모듈
│       │       ├── buildity/           # PRD 생성 모듈
│       │       ├── craftity/           # 게임 코드 생성 모듈
│       │       ├── assistant/          # AI 어시스턴트
│       │       ├── scraper/            # 앱스토어 스크래핑
│       │       └── database/           # Drizzle ORM + 스키마
│       └── web/                        # Next.js 16 프론트엔드
│           └── app/
│               ├── gentity/            # 분석 페이지
│               ├── buildity/           # PRD 생성 페이지
│               └── craftity/           # 게임 코드 생성 페이지
├── packages/
│   └── game-studio/
│       ├── shared/                     # 공유 타입/상수 (@carefree-studio/shared)
│       ├── gentity-core/               # LangGraph 분석 파이프라인 (@carefree-studio/gentity-core)
│       ├── craftity-core/              # LangGraph 게임 코드 생성 (@carefree-studio/craftity-core)
│       ├── scraper-adapters/           # Google Play/App Store 스크래퍼 (@carefree-studio/scraper-adapters)
│       ├── gentity-cli/                # CLI 도구 (@carefree-studio/gentity-cli)
│       └── gentity-mcp/                # MCP 서버 (@carefree-studio/gentity-mcp)
├── docs/
│   ├── carefree-studio-design.md       # 제품 설계 문서
│   └── specs/                          # 기능별 설계 문서
├── LICENSE                             # MIT
├── README.md                           # 오픈소스 README (영문)
├── CONTRIBUTING.md                     # 기여 가이드
├── .env.example                        # 환경변수 예시
├── docker-compose.yml                  # 로컬 개발 환경 (PostgreSQL)
├── turbo.json
├── pnpm-workspace.yaml
└── tsconfig.base.json
```

### pnpm-workspace.yaml

```yaml
packages:
  - "apps/game-studio/*"
  - "packages/game-studio/*"
```

### 패키지 네이밍

npm 패키지 이름은 현재와 동일하게 유지 (폴더 구조로만 계층화):

| 폴더 경로 | npm 패키지 이름 |
|-----------|----------------|
| packages/game-studio/shared | @carefree-studio/shared |
| packages/game-studio/gentity-core | @carefree-studio/gentity-core |
| packages/game-studio/craftity-core | @carefree-studio/craftity-core |
| packages/game-studio/scraper-adapters | @carefree-studio/scraper-adapters |
| packages/game-studio/gentity-cli | @carefree-studio/gentity-cli |
| packages/game-studio/gentity-mcp | @carefree-studio/gentity-mcp |

---

## 3. 코드 소스 매핑

### CarefreeHub 기준 (최신)

| 소스 | 대상 |
|------|------|
| CarefreeHub/packages/shared | packages/game-studio/shared |
| CarefreeHub/packages/gentity-core | packages/game-studio/gentity-core |
| CarefreeHub/packages/craftity-core | packages/game-studio/craftity-core |
| CarefreeHub/packages/scraper-adapters | packages/game-studio/scraper-adapters |
| CarefreeHub/apps/studio-api | apps/game-studio/api |
| CarefreeHub/apps/studio-web | apps/game-studio/web |

### private-repo-a에서 병합 (고유 코드)

| 소스 | 대상 |
|------|------|
| private-repo-a/packages/gentity-cli | packages/game-studio/gentity-cli |
| private-repo-a/packages/gentity-mcp | packages/game-studio/gentity-mcp |
| private-repo-a/docs/carefree-studio-design.md | docs/carefree-studio-design.md |

---

## 4. 마이그레이션 전략

### Phase 1: CarefreeHub에서 Studio 코드 추출

`git filter-repo`를 사용하여 CarefreeHub에서 Studio 관련 파일만 추출:

**포함 경로:**
- `apps/studio-api/`
- `apps/studio-web/`
- `packages/shared/`
- `packages/gentity-core/`
- `packages/craftity-core/`
- `packages/scraper-adapters/`
- `turbo.json`
- `tsconfig.base.json`
- `pnpm-workspace.yaml`
- `package.json` (루트)
- `docs/superpowers/specs/` (Studio 관련 설계 문서)

**제외 경로:**
- `apps/web/` (블로그)
- `apps/server/` (블로그 서버)
- `packages/gentity-core/` 외 블로그 관련 패키지

### Phase 2: 경로 리네이밍

추출 후 경로를 변경:
- `apps/studio-api/` → `apps/game-studio/api/`
- `apps/studio-web/` → `apps/game-studio/web/`
- `packages/shared/` → `packages/game-studio/shared/`
- `packages/gentity-core/` → `packages/game-studio/gentity-core/`
- `packages/craftity-core/` → `packages/game-studio/craftity-core/`
- `packages/scraper-adapters/` → `packages/game-studio/scraper-adapters/`

### Phase 3: private-repo-a 고유 코드 병합

private-repo-a에서 다음 코드를 복사 (히스토리 보존이 어려우므로 단일 커밋으로):
- `packages/gentity-cli/` → `packages/game-studio/gentity-cli/`
- `packages/gentity-mcp/` → `packages/game-studio/gentity-mcp/`
- `docs/carefree-studio-design.md` → `docs/carefree-studio-design.md`

### Phase 4: 민감 정보 제거 및 오픈소스 파일 추가

1. **민감 정보 스캔**: `.env`, API 키, 내부 URL, 회사명 등 제거
2. **LICENSE**: MIT 라이선스 파일 추가
3. **README.md**: 영문 오픈소스 README
4. **.env.example**: 필요한 환경변수 목록 (값 없이)
5. **CONTRIBUTING.md**: 기여 가이드
6. **docker-compose.yml**: PostgreSQL + API + Web 로컬 개발 환경

### Phase 5: 설정 파일 업데이트

1. **pnpm-workspace.yaml**: `packages/game-studio/*`, `apps/game-studio/*`로 변경
2. **turbo.json**: 기존과 동일
3. **tsconfig.base.json**: 기존과 동일
4. **각 package.json**: workspace 의존성 경로 확인
5. **각 tsconfig.json**: project reference 경로 업데이트

### Phase 6: 빌드 검증 및 퍼블리시

1. `pnpm install && pnpm build` — 전체 빌드 통과 확인
2. GitHub 새 레포 생성 (`carefreelife98/carefree-studio`, PUBLIC)
3. `git remote add origin` + `git push`
4. GitHub README 확인, 라이선스 배지 추가

---

## 5. 오픈소스 README 구조

```markdown
# Carefree Studio

AI-powered game design platform — from market research to playable code.

[배지: MIT License, Build Status, npm version]

## What is Carefree Studio?

3-step AI pipeline for indie game developers:

1. **Gentity** — Analyze competitors, extract user reviews, generate game concepts
2. **Buildity** — Convert concepts into structured PRDs with guided chip selection
3. **Craftity** — Generate compilable Phaser 3 game code with AST validation

## Quick Start

[Docker Compose 기반 로컬 실행 가이드]

## Packages

[각 패키지 설명 + 독립 사용법]

## Contributing

[CONTRIBUTING.md 링크]

## License

MIT
```

---

## 6. 주의사항

### 민감 정보 체크리스트

- [ ] `.env` 파일 제거 (`.env.example`만 포함)
- [ ] API 키/시크릿 하드코딩 여부 확인
- [ ] 내부 서버 URL (Cloudflare Tunnel 등) 제거
- [ ] 내부 회사명 참조 제거
- [ ] 데이터베이스 접속 정보 제거
- [ ] Docker 이미지의 개인 레지스트리 참조 제거

### 경로 변경 시 업데이트 필요 항목

- 모든 `package.json`의 `workspace:*` 의존성
- 모든 `tsconfig.json`의 `references` 경로
- 모든 import 문의 상대 경로 (패키지 간 참조는 변경 없음, npm 이름 동일)
- turbo.json의 태스크 설정
- Docker Compose의 빌드 컨텍스트 경로
- CI/CD 설정 (있다면)

---

## 7. 향후 확장

`apps/` 및 `packages/` 하위에 `game-studio/` 계층이 있으므로, 향후 다른 도메인의 studio를 추가할 수 있다:

```
carefree-studio/
├── apps/
│   ├── game-studio/        # 게임 디자인 플랫폼
│   └── music-studio/       # (향후) 음악 제작 플랫폼
├── packages/
│   ├── game-studio/
│   └── music-studio/
```
