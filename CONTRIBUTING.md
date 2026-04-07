# Contributing to Carefree Studio

Thanks for your interest in contributing! This guide will help you get set up.

## Development Setup

### 1. Fork and clone

```bash
git clone https://github.com/<your-username>/carefree-studio.git
cd carefree-studio
```

### 2. Install dependencies

```bash
pnpm install
```

### 3. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local` and add at least one LLM API key (`OPENAI_API_KEY` or `ANTHROPIC_API_KEY`).

### 4. Start the database

```bash
docker compose up -d
```

### 5. Run database migrations

```bash
pnpm --filter @carefree-studio/api db:push
```

### 6. Start development

```bash
pnpm dev
```

## Pull Request Guidelines

- Create a feature branch from `main` (e.g. `feat/improve-scraper`)
- Write clear, descriptive commit messages
- Ensure `pnpm build` passes before submitting
- Keep PRs focused — one feature or fix per PR
- Add tests for new functionality when applicable

## Code Style

- **TypeScript** with strict mode enabled
- **ESLint** + **Prettier** for formatting
- Run `pnpm lint` to check for issues
- Follow existing patterns in the codebase

## Project Structure

```
carefree-studio/
├── apps/game-studio/
│   ├── api/          # NestJS backend
│   └── web/          # Next.js frontend
├── packages/game-studio/
│   ├── gentity-core/ # Market analysis pipeline
│   ├── craftity-core/ # Game code generation
│   ├── scraper-adapters/ # App store scrapers
│   ├── shared/       # Shared types
│   ├── gentity-cli/  # CLI tool
│   └── gentity-mcp/  # MCP server
└── docs/             # Design specs
```

## Questions?

Open an issue and we will be happy to help.
