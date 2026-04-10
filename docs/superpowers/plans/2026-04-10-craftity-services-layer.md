# Craftity Services Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a services layer (`generate-services` node) and improve `design-structure` prompts to structurally prevent GameScene truncation by distributing game logic across small, focused service classes.

**Architecture:** Extend `ProjectDesign` with `services: ServiceDesign[]`. Improve the `design-structure` prompt to decompose game logic into pure TypeScript service classes (no Phaser dependency) and split complex scenes into GameScene + UIScene. Add a `generate-services` node between `generate-foundations` and `generate-objects`. Services are included in contracts and passed as dependencies to downstream nodes.

**Tech Stack:** LangGraph, LangChain, Zod, TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-04-10-craftity-services-layer-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/nodes/generate-services.node.ts` | Graph node: generates pure TS service classes |
| `src/__tests__/generate-services.test.ts` | Unit tests for services node |

### Modified files

| File | Change |
|------|--------|
| `packages/shared/src/types/craftity.ts` | Add `ServiceDesign` interface, extend `ProjectDesign` |
| `packages/shared/src/types/events.ts` | Add `generate-services` summary kind |
| `src/nodes/design-structure.node.ts` | Add `ServiceDesignSchema` to Zod, update `ProjectDesignSchema` |
| `src/prompts/system-prompts.ts` | Add service + scene split rules to `DESIGN_STRUCTURE_PROMPT` |
| `src/contracts/prompt.ts` | Add service files to contract generation |
| `src/graph.ts` | Add `serviceFiles`/`serviceValidation` to state, wire new node, update downstream `previousFiles` |
| `src/nodes/generate-objects.node.ts` | Accept `serviceFiles` in input, include in `allPreviousFiles` |
| `src/nodes/generate-scenes.node.ts` | Include `serviceFiles` in `previousFiles` |
| `src/nodes/generate-entry.node.ts` | Include `serviceFiles` in `previousFiles` |
| `src/__tests__/graph.test.ts` | Update integration test |
| `src/__tests__/generate-objects.test.ts` | Add `serviceFiles: []` to execute calls |
| `src/__tests__/generate-scenes.test.ts` | Add `serviceFiles` to execute calls |
| `src/__tests__/generate-entry.test.ts` | Add `serviceFiles` to execute calls |

All paths relative to `packages/game-studio/craftity-core/` unless full path shown.

---

## Task 1: Extend shared types with `ServiceDesign`

**Files:**
- Modify: `packages/game-studio/shared/src/types/craftity.ts`
- Modify: `packages/game-studio/shared/src/types/events.ts`

- [ ] **Step 1: Add `ServiceDesign` and extend `ProjectDesign`**

In `packages/game-studio/shared/src/types/craftity.ts`, add after `ObjectDesign`:

```typescript
export interface ServiceDesign {
  name: string
  fileName: string
  description: string
  publicInterface: string
}
```

Add `services` field to `ProjectDesign`:

```typescript
export interface ProjectDesign {
  scenes: SceneDesign[]
  objects: ObjectDesign[]
  services: ServiceDesign[]
  typeDefinitions: string
  configConstants: string
}
```

- [ ] **Step 2: Add summary kind**

In `packages/game-studio/shared/src/types/events.ts`, add before `"generate-foundations"`:

```typescript
  | { kind: "generate-services"; fileCount: number; passed: boolean }
```

- [ ] **Step 3: Commit**

```bash
git add packages/game-studio/shared/src/types/craftity.ts packages/game-studio/shared/src/types/events.ts
git commit -m "feat(shared): add ServiceDesign type and generate-services summary kind"
```

---

## Task 2: Update `design-structure` node (prompt + schema)

**Files:**
- Modify: `src/prompts/system-prompts.ts`
- Modify: `src/nodes/design-structure.node.ts`

- [ ] **Step 1: Add service and scene split rules to `DESIGN_STRUCTURE_PROMPT`**

In `src/prompts/system-prompts.ts`, append the following to `DESIGN_STRUCTURE_PROMPT` before the final `Respond with ONLY valid JSON.` line:

```typescript
## Service Layer 설계

렌더링/물리와 무관한 순수 비즈니스 로직은 반드시 Service로 분리하세요.
Service는 src/services/ 디렉토리에 위치하며, Phaser를 import하지 않는 순수 TypeScript 클래스입니다.

Service 후보:
- 전투 계산 로직 (데미지, 크리티컬, 속성 상성)
- 게임 상태 관리 (자원, 레벨, 진행도)
- 보상/경제 계산 (오프라인 보상, 드롭률)
- 진행 시스템 (던전 진행, 전직 조건)

Service가 아닌 것 (→ Object로 분류):
- 화면에 표시되는 모든 것 (HUD, 패널, 모달)
- 물리 엔티티 (플레이어, 적, 투사체)
- 입력 처리가 필요한 UI 컴포넌트

단순한 게임(오브젝트 3개 이하)은 Service 없이 GameScene에 직접 구현 가능합니다.

## Scene 분리 규칙

오브젝트가 5개 이상인 복잡한 게임은 UIScene을 추가로 설계하세요:
- GameScene: 전투, 물리, 핵심 게임 루프만 담당. services를 조합하는 얇은 레이어
- UIScene: HUD, 탭, 모달 등 UI 오브젝트를 this.scene.launch()로 병렬 실행

GameScene은 200-300줄을 초과하지 않도록 설계하세요.
```

- [ ] **Step 2: Add `ServiceDesignSchema` to design-structure node**

In `src/nodes/design-structure.node.ts`, add after `ObjectDesignSchema`:

```typescript
const ServiceDesignSchema = z.object({
  name: z.string().describe("PascalCase 서비스 클래스 이름 (예: BattleManager)"),
  fileName: z.string().describe("서비스 파일 경로 (예: src/services/BattleManager.ts)"),
  description: z.string().describe("서비스의 역할 및 책임 설명 (Phaser 미사용 순수 로직)"),
  publicInterface: z.string().describe("서비스가 제공하는 public 메서드 요약"),
})
```

Add `services` to `ProjectDesignSchema`:

```typescript
const ProjectDesignSchema = z.object({
  scenes: z.array(SceneDesignSchema).describe("프로젝트에 포함될 씬 목록"),
  objects: z.array(ObjectDesignSchema).describe("프로젝트에 포함될 게임 오브젝트 목록"),
  services: z.array(ServiceDesignSchema).describe("Phaser 미사용 순수 TypeScript 서비스 클래스 목록. 단순 게임은 빈 배열"),
  typeDefinitions: z.string().describe("src/types/index.ts에 정의될 TypeScript 인터페이스 및 타입"),
  configConstants: z.string().describe("게임 설정에 사용될 상수 정의 (예: GAME_WIDTH, GAME_HEIGHT)"),
})
```

Update `buildSummary` to include service count:

```typescript
  protected buildSummary(result: ProjectDesign): NodeCompleteSummary {
    return {
      kind: "design-structure",
      sceneCount: result.scenes.length,
      objectCount: result.objects.length + result.services.length,
    }
  }
```

- [ ] **Step 3: Commit**

```bash
git add src/prompts/system-prompts.ts src/nodes/design-structure.node.ts
git commit -m "feat(craftity): add service layer rules to design-structure prompt and schema"
```

---

## Task 3: Update contracts prompt to include services

**Files:**
- Modify: `src/contracts/prompt.ts`

- [ ] **Step 1: Add service rules to system prompt and human prompt**

In `src/contracts/prompt.ts`, add to `CONTRACTS_SYSTEM_PROMPT` rules (after rule 10):

```
11. Service classes are plain TypeScript classes (NO Phaser extends). They have kind: "class" with NO extends field.
12. Service classes import ONLY from src/types/index.js and src/config/constants.js — never from Phaser or other objects/scenes.
```

In `buildContractsHumanPrompt`, add service files to the file list (after objects loop, before scenes):

```typescript
  for (const svc of design.services) {
    lines.push(`- src/services/${svc.name}.d.ts (kind: class, NO extends — plain TS class)`)
  }
```

- [ ] **Step 2: Commit**

```bash
git add src/contracts/prompt.ts
git commit -m "feat(craftity): add service contracts to prompt builder"
```

---

## Task 4: Create `generate-services` node

**Files:**
- Create: `src/nodes/generate-services.node.ts`
- Create: `src/__tests__/generate-services.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-services.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class BattleManager {\n  calculateDamage(): number { return 10; }\n}'
  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(() => Promise.resolve({ content: mockCode })),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatOpenAI: MockChatOpenAI }
})

vi.mock("@langchain/anthropic", () => {
  const MockChatAnthropic = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatAnthropic: MockChatAnthropic }
})

import { GenerateServicesNode } from "../nodes/generate-services.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [],
  services: [
    { name: "BattleManager", fileName: "src/services/BattleManager.ts", description: "Battle logic", publicInterface: "calculateDamage()" },
    { name: "RewardCalculator", fileName: "src/services/RewardCalculator.ts", description: "Reward logic", publicInterface: "calculateReward()" },
  ],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

const foundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateServicesNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates one file per service", async () => {
    const node = new GenerateServicesNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      foundationFiles,
      contracts: [],
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/services/BattleManager.ts")
    expect(result.files.map((f) => f.path)).toContain("src/services/RewardCalculator.ts")
    expect(result.validation.passed).toBe(true)
  })

  it("returns empty files when no services in design", async () => {
    const node = new GenerateServicesNode(emitter, "craftity", llmConfig, { validateFn })
    const emptyDesign: ProjectDesign = { ...mockDesign, services: [] }

    const result = await node.execute({
      design: emptyDesign,
      assets: mockAssets,
      foundationFiles,
      contracts: [],
    })

    expect(result.files).toHaveLength(0)
    expect(result.validation.passed).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-services.test.ts
```

Expected: FAIL — `Cannot find module '../nodes/generate-services.node.js'`

- [ ] **Step 3: Implement the node**

```typescript
// src/nodes/generate-services.node.ts

import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { generateSingleFile } from "../utils/generate-file.utils.js"
import type {
  NodeCompleteSummary,
  NodeEventEmitter,
  LlmConfig,
  ProjectDesign,
  AssetManifest,
  GeneratedFile,
  ValidationError,
  ValidationResult,
} from "@carefree-studio/shared"

export interface GenerateServicesInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
  contracts: GeneratedFile[]
}

export interface GenerateServicesOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateServicesDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateServicesNode extends BaseNode<GenerateServicesInput, GenerateServicesOutput> {
  readonly nodeId = "generate-services"

  private readonly model: LlmModel
  private readonly deps: GenerateServicesDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateServicesDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateServicesInput): Promise<GenerateServicesOutput> {
    const { design, assets, foundationFiles, contracts } = input

    if (design.services.length === 0) {
      return { files: [], validation: { passed: true, errors: [], attempt: 1 } }
    }

    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("서비스 클래스 생성 중", 10)

    const contractsText = contracts
      .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
      .join("\n\n")

    const phase1Deps = foundationFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const dependencies = [
      "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
      contractsText,
      "=== IMPLEMENTATION REFERENCES ===",
      phase1Deps,
      "",
      "=== IMPORTANT: 이 파일은 순수 TypeScript 클래스입니다. Phaser를 import하지 마세요. src/types/index.ts의 타입만 import하세요. ===",
    ].join("\n\n")

    const serviceFiles = await Promise.all(
      design.services.map((svc) =>
        generateSingleFile(
          this.model,
          `src/services/${svc.name}.ts`,
          svc.description,
          dependencies,
          assetManifestStr,
          2
        )
      )
    )

    this.emitProgress("서비스 생성 완료, 검증 중", 60)

    const result = await validateAndFix({
      files: serviceFiles,
      allPreviousFiles: foundationFiles,
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("서비스 생성 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateServicesOutput): NodeCompleteSummary {
    return {
      kind: "generate-services",
      fileCount: result.files.length,
      passed: result.validation.passed,
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-services.test.ts
```

Expected: 2 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-services.node.ts src/__tests__/generate-services.test.ts
git commit -m "feat(craftity): add generate-services node"
```

---

## Task 5: Wire into graph and update downstream nodes

**Files:**
- Modify: `src/graph.ts`
- Modify: `src/nodes/generate-objects.node.ts`
- Modify: `src/nodes/generate-scenes.node.ts`
- Modify: `src/nodes/generate-entry.node.ts`

- [ ] **Step 1: Update `graph.ts`**

Add import:
```typescript
import { GenerateServicesNode } from "./nodes/generate-services.node.js"
```

Add to `CraftityAnnotation` (after `foundationValidation`):
```typescript
  serviceFiles: Annotation<GeneratedFile[]>,
  serviceValidation: Annotation<ValidationResult>,
```

Add node instantiation:
```typescript
  const generateServices = new GenerateServicesNode(emitter, "craftity", llmConfig, deps)
```

Add graph node (after `generate-foundations` node):
```typescript
    .addNode("generate-services", async (state: CraftityState) => {
      const result = await generateServices.execute({
        design: state.design,
        assets: state.assets,
        foundationFiles: state.foundationFiles,
        contracts: state.contracts,
      })
      return {
        serviceFiles: result.files,
        serviceValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
```

Update edges — replace:
```typescript
    .addEdge("generate-foundations", "generate-objects")
```
With:
```typescript
    .addEdge("generate-foundations", "generate-services")
    .addEdge("generate-services", "generate-objects")
```

Update `generate-objects` handler — add `serviceFiles`:
```typescript
    .addNode("generate-objects", async (state: CraftityState) => {
      const result = await generateObjects.execute({
        design: state.design,
        assets: state.assets,
        foundationFiles: [...state.foundationFiles, ...state.serviceFiles],
        contracts: state.contracts,
      })
```

Update `generate-scenes` handler — add `serviceFiles` to `previousFiles`:
```typescript
      previousFiles: [...state.foundationFiles, ...state.serviceFiles, ...state.objectFiles],
```

Update `generate-entry` handler — add `serviceFiles` to `previousFiles`:
```typescript
      previousFiles: [
        ...state.foundationFiles,
        ...state.serviceFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
      ],
```

Update `finalize` handler — add `serviceFiles` to `allFiles`:
```typescript
      const allFiles = [
        ...state.foundationFiles,
        ...state.serviceFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
        ...state.entryFiles,
      ]
```

- [ ] **Step 2: Commit**

```bash
git add src/graph.ts
git commit -m "feat(craftity): wire generate-services into graph with downstream updates"
```

---

## Task 6: Update all tests

**Files:**
- Modify: `src/__tests__/generate-objects.test.ts`
- Modify: `src/__tests__/generate-scenes.test.ts`
- Modify: `src/__tests__/generate-entry.test.ts`
- Modify: `src/__tests__/graph.test.ts`

- [ ] **Step 1: Add `services: []` to mock designs in unit tests**

In `generate-objects.test.ts`, `generate-scenes.test.ts`, `generate-entry.test.ts`, and `generate-services.test.ts`, ensure all `mockDesign` objects include `services: []` (or actual services).

Specifically, every `ProjectDesign` mock needs the `services` field:
```typescript
const mockDesign: ProjectDesign = {
  scenes: [...],
  objects: [...],
  services: [],  // ← add this to every mock
  typeDefinitions: "...",
  configConstants: "...",
}
```

- [ ] **Step 2: Update integration test (`graph.test.ts`)**

In `graph.test.ts`, add `services: []` to `mockProjectDesign`:
```typescript
  const mockProjectDesign = {
    scenes: [...],
    objects: [],
    services: [],  // ← add
    typeDefinitions: "...",
    configConstants: "...",
  }
```

Update the `validateFn` call count — services node with empty `services: []` skips validation, so count stays the same.

- [ ] **Step 3: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/__tests__/
git commit -m "test(craftity): update all tests for services layer"
```

---

## Task 7: Final verification

- [ ] **Step 1: Run full test suite**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Verify no dangling imports**

```bash
grep -r "generate-services" packages/game-studio/craftity-core/src/ --include="*.ts" | grep -v __tests__ | grep -v node_modules
```

Expected: References in `graph.ts` and the node file.

- [ ] **Step 3: Verify `services` field in shared types**

```bash
grep -r "services:" packages/game-studio/shared/src/types/craftity.ts
```

Expected: `services: ServiceDesign[]` in `ProjectDesign`
