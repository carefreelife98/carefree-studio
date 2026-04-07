# Carefree Studio

**AI-powered game design platform — from market research to playable code**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

## What is Carefree Studio?

Carefree Studio is an end-to-end AI pipeline for indie game developers. It takes you from competitor analysis all the way to compilable game code in three steps:

1. **Gentity** — Analyze competitors, extract user reviews, and generate game concepts
2. **Buildity** — Convert concepts into structured PRDs with guided chip selection
3. **Craftity** — Generate compilable Phaser 3 game code with AST validation

```
┌─────────────────────────────────────────────────────────────────┐
│                      Carefree Studio                            │
│                                                                 │
│  ┌───────────┐      ┌───────────┐      ┌───────────┐           │
│  │  Gentity  │ ───> │ Buildity  │ ───> │ Craftity  │           │
│  │           │      │           │      │           │           │
│  │ Market    │      │ PRD       │      │ Game Code │           │
│  │ Research  │      │ Generation│      │ Generation│           │
│  └───────────┘      └───────────┘      └───────────┘           │
│       │                                      │                  │
│       v                                      v                  │
│  ┌──────────┐                         ┌──────────────┐          │
│  │ Scraper  │                         │ Phaser 3 App │          │
│  │ Adapters │                         │ (playable)   │          │
│  └──────────┘                         └──────────────┘          │
└─────────────────────────────────────────────────────────────────┘
```

## Quick Start

### Prerequisites

- Node.js >= 20
- pnpm >= 10
- Docker (for PostgreSQL)

### 1. Clone and install

```bash
git clone https://github.com/carefreelife98/carefree-studio.git
cd carefree-studio
pnpm install
```

### 2. Start the database

```bash
docker compose up -d
```

### 3. Configure environment

```bash
cp .env.example .env.local
# Edit .env.local and add your API keys
```

### 4. Run development servers

```bash
pnpm dev
```

The web app runs at `http://localhost:3000` and the API at `http://localhost:3001`.

## Packages

| Package | Path | Description |
|---------|------|-------------|
| `@carefree-studio/gentity-core` | `packages/game-studio/gentity-core` | LangGraph-based market analysis pipeline |
| `@carefree-studio/craftity-core` | `packages/game-studio/craftity-core` | LangGraph-based game code generation |
| `@carefree-studio/scraper-adapters` | `packages/game-studio/scraper-adapters` | Google Play / App Store scrapers |
| `@carefree-studio/shared` | `packages/game-studio/shared` | Shared types and constants |
| `@carefree-studio/gentity-cli` | `packages/game-studio/gentity-cli` | CLI tool for Gentity analysis |
| `@carefree-studio/gentity-mcp` | `packages/game-studio/gentity-mcp` | MCP server for Gentity |

## Apps

| App | Path | Description |
|-----|------|-------------|
| API | `apps/game-studio/api` | NestJS 11 backend |
| Web | `apps/game-studio/web` | Next.js 16 frontend |

## Tech Stack

- **Frontend**: Next.js 16, React 19, Tailwind CSS 4
- **Backend**: NestJS 11
- **AI Orchestration**: LangGraph, LangChain
- **LLM Providers**: OpenAI, Anthropic
- **Database**: PostgreSQL 17, Drizzle ORM
- **Package Manager**: pnpm 10 (Turborepo)
- **Language**: TypeScript (strict mode)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for development setup and PR guidelines.

## License

[MIT](LICENSE)
