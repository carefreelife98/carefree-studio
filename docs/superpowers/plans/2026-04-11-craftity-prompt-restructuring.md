# Craftity Prompt Restructuring Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Restructure LLM prompt context into 4 clear sections (YOUR CONTRACT / PROJECT CONTRACTS / FOUNDATION CODE / CONSTRAINTS) and stop passing service/object implementation code to downstream nodes — only pass contracts.

**Architecture:** Create a `buildDependencies` helper that assembles the 4-section prompt from contracts and foundation files. Update all 5 generation nodes to use this helper instead of manually assembling dependency strings. The key change: services and objects pass only their `.d.ts` contracts to downstream nodes, not their actual code.

**Tech Stack:** TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-04-11-craftity-prompt-restructuring-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/utils/prompt-context.ts` | `buildDependencies` helper — assembles 4-section prompt context |
| `src/__tests__/prompt-context.test.ts` | Unit tests for the helper |

### Modified files

| File | Change |
|------|--------|
| `src/nodes/generate-foundations.node.ts` | Use `buildDependencies` |
| `src/nodes/generate-services.node.ts` | Use `buildDependencies` |
| `src/nodes/generate-objects.node.ts` | Use `buildDependencies`, remove service constraint assembly |
| `src/nodes/generate-scenes.node.ts` | Use `buildDependencies` with samePhaseFiles, remove service constraint |
| `src/nodes/generate-entry.node.ts` | Use `buildDependencies` |
| `src/graph.ts` | Stop passing serviceFiles/objectFiles as implementation code to downstream — pass foundation files only |

All paths relative to `packages/game-studio/craftity-core/`.

---

## Task 1: Create `buildDependencies` helper

**Files:**
- Create: `src/utils/prompt-context.ts`
- Create: `src/__tests__/prompt-context.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// src/__tests__/prompt-context.test.ts

import { describe, it, expect } from "vitest"
import { findContractForFile, buildDependencies } from "../utils/prompt-context.js"
import type { GeneratedFile } from "@carefree-studio/shared"

const mockContracts: GeneratedFile[] = [
  { path: "src/types/index.d.ts", content: "export interface GameState { score: number }" },
  { path: "src/objects/Player.d.ts", content: "export declare class Player extends Phaser.Physics.Arcade.Sprite {}" },
  { path: "src/services/BattleService.d.ts", content: "export declare class BattleService { fight(): void }" },
  { path: "src/scenes/GameScene.d.ts", content: "export declare class GameScene extends Phaser.Scene {}" },
]

const mockFoundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("findContractForFile", () => {
  it("finds matching .d.ts for a .ts file path", () => {
    const result = findContractForFile(mockContracts, "src/objects/Player.ts")
    expect(result).toBe("export declare class Player extends Phaser.Physics.Arcade.Sprite {}")
  })

  it("returns null when no matching contract exists", () => {
    const result = findContractForFile(mockContracts, "src/main.ts")
    expect(result).toBeNull()
  })
})

describe("buildDependencies", () => {
  it("includes YOUR CONTRACT section when contract exists", () => {
    const result = buildDependencies({
      currentFilePath: "src/objects/Player.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[YOUR CONTRACT]")
    expect(result).toContain("export declare class Player")
  })

  it("omits YOUR CONTRACT section when no contract exists", () => {
    const result = buildDependencies({
      currentFilePath: "src/main.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).not.toContain("[YOUR CONTRACT]")
  })

  it("includes all project contracts in PROJECT CONTRACTS section", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[PROJECT CONTRACTS]")
    expect(result).toContain("src/types/index.d.ts")
    expect(result).toContain("src/objects/Player.d.ts")
    expect(result).toContain("src/services/BattleService.d.ts")
  })

  it("includes foundation code", () => {
    const result = buildDependencies({
      currentFilePath: "src/objects/Player.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[FOUNDATION CODE]")
    expect(result).toContain("export const GAME_WIDTH = 800;")
  })

  it("includes same-phase files when provided", () => {
    const samePhaseFiles: GeneratedFile[] = [
      { path: "src/scenes/BootScene.ts", content: "export class BootScene extends Phaser.Scene {}" },
    ]
    const result = buildDependencies({
      currentFilePath: "src/scenes/MenuScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      samePhaseFiles,
    })
    expect(result).toContain("[SAME-PHASE CODE]")
    expect(result).toContain("src/scenes/BootScene.ts")
  })

  it("includes service constraint when hasServices is true", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      hasServices: true,
    })
    expect(result).toContain("[CONSTRAINTS]")
    expect(result).toContain("서비스")
  })

  it("omits constraint section when hasServices is false", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      hasServices: false,
    })
    expect(result).not.toContain("[CONSTRAINTS]")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/prompt-context.test.ts
```

Expected: FAIL — `Cannot find module '../utils/prompt-context.js'`

- [ ] **Step 3: Implement the helper**

```typescript
// src/utils/prompt-context.ts

import type { GeneratedFile } from "@carefree-studio/shared"

/**
 * Finds the .d.ts contract matching a .ts file path.
 * "src/objects/Player.ts" → finds "src/objects/Player.d.ts" in contracts.
 */
export function findContractForFile(contracts: GeneratedFile[], tsFilePath: string): string | null {
  const dtsPath = tsFilePath.replace(/\.ts$/, ".d.ts")
  const contract = contracts.find((c) => c.path === dtsPath)
  return contract?.content ?? null
}

interface BuildDependenciesOptions {
  /** Current file being generated (e.g. "src/objects/Player.ts") */
  currentFilePath: string
  /** All .d.ts contracts for the project */
  contracts: GeneratedFile[]
  /** types/index.ts + config/constants.ts actual code */
  foundationFiles: GeneratedFile[]
  /** Previous files from same generation phase (e.g. BootScene when generating MenuScene) */
  samePhaseFiles?: GeneratedFile[]
  /** Whether the project has services (triggers delegation constraint) */
  hasServices?: boolean
}

/**
 * Builds the structured dependencies string for LLM prompts.
 * 4 sections: YOUR CONTRACT / PROJECT CONTRACTS / FOUNDATION CODE / CONSTRAINTS
 */
export function buildDependencies(options: BuildDependenciesOptions): string {
  const { currentFilePath, contracts, foundationFiles, samePhaseFiles, hasServices } = options
  const sections: string[] = []

  // Section 1: YOUR CONTRACT
  const myContract = findContractForFile(contracts, currentFilePath)
  if (myContract) {
    sections.push([
      "[YOUR CONTRACT]",
      `이 파일(${currentFilePath})이 구현해야 할 인터페이스입니다.`,
      "아래 시그니처를 정확히 구현하세요. 메서드명, 파라미터 타입, 반환 타입을 변경하지 마세요.",
      "",
      myContract,
    ].join("\n"))
  }

  // Section 2: PROJECT CONTRACTS
  const contractsText = contracts
    .map((c) => `// --- ${c.path} ---\n${c.content}`)
    .join("\n\n")

  sections.push([
    "[PROJECT CONTRACTS]",
    "프로젝트 전체의 인터페이스 계약입니다.",
    "다른 파일에서 export하는 클래스/타입을 import할 때 이 계약을 참고하세요.",
    "import 경로와 이름은 이 계약에 명시된 것만 사용하세요.",
    "",
    contractsText,
  ].join("\n"))

  // Section 3: FOUNDATION CODE
  if (foundationFiles.length > 0) {
    const foundationText = foundationFiles
      .map((f) => `// --- ${f.path} ---\n${f.content}`)
      .join("\n\n")

    sections.push([
      "[FOUNDATION CODE]",
      "types/index.ts와 config/constants.ts의 실제 코드입니다.",
      "enum 값, 상수 값, 타입 정의를 여기서 확인하세요.",
      "",
      foundationText,
    ].join("\n"))
  }

  // Section 3.5: SAME-PHASE CODE (scenes sequential generation)
  if (samePhaseFiles && samePhaseFiles.length > 0) {
    const samePhaseText = samePhaseFiles
      .map((f) => `// --- ${f.path} ---\n${f.content}`)
      .join("\n\n")

    sections.push([
      "[SAME-PHASE CODE]",
      "같은 단계에서 이미 생성된 파일입니다. 씬 전환 등에서 참고하세요.",
      "",
      samePhaseText,
    ].join("\n"))
  }

  // Section 4: CONSTRAINTS
  if (hasServices) {
    sections.push([
      "[CONSTRAINTS]",
      "프로젝트에 src/services/ 서비스 클래스가 존재합니다.",
      "전투 계산, 상태 관리, 보상 계산 등 비즈니스 로직은 반드시 해당 서비스를 import하여 위임하세요.",
      "Scene이나 Object에 비즈니스 로직을 직접 구현하지 마세요.",
    ].join("\n"))
  }

  return sections.join("\n\n")
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/prompt-context.test.ts
```

Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/prompt-context.ts src/__tests__/prompt-context.test.ts
git commit -m "feat(craftity): add buildDependencies helper for structured prompt context"
```

---

## Task 2: Update `generate-foundations` to use `buildDependencies`

**Files:**
- Modify: `src/nodes/generate-foundations.node.ts`

- [ ] **Step 1: Rewrite `process()` method**

Replace the dependencies assembly in `process()`. Change:

```typescript
    const contractsText = contracts
      .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
      .join("\n\n")

    const contractsDeps = [
      "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
      contractsText,
      "=== END CONTRACTS ===",
    ].join("\n\n")

    this.emitProgress("Phase 1: 타입 정의 및 상수 파일 생성 중", 10)

    const [typesFile, configFile] = await Promise.all([
      generateSingleFile(this.model, "src/types/index.ts", design.typeDefinitions, contractsDeps, assetManifestStr, 1),
      generateSingleFile(this.model, "src/config/constants.ts", design.configConstants, contractsDeps, assetManifestStr, 1),
    ])
```

To:

```typescript
    this.emitProgress("Phase 1: 타입 정의 및 상수 파일 생성 중", 10)

    const [typesFile, configFile] = await Promise.all([
      generateSingleFile(
        this.model, "src/types/index.ts", design.typeDefinitions,
        buildDependencies({ currentFilePath: "src/types/index.ts", contracts, foundationFiles: [] }),
        assetManifestStr, 1
      ),
      generateSingleFile(
        this.model, "src/config/constants.ts", design.configConstants,
        buildDependencies({ currentFilePath: "src/config/constants.ts", contracts, foundationFiles: [] }),
        assetManifestStr, 1
      ),
    ])
```

Add import at top:

```typescript
import { buildDependencies } from "../utils/prompt-context.js"
```

- [ ] **Step 2: Run tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-foundations.test.ts
```

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-foundations.node.ts
git commit -m "refactor(craftity): use buildDependencies in generate-foundations"
```

---

## Task 3: Update `generate-services` to use `buildDependencies`

**Files:**
- Modify: `src/nodes/generate-services.node.ts`

- [ ] **Step 1: Rewrite dependencies assembly in `process()`**

Replace:

```typescript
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
```

With:

```typescript
    const serviceFiles = await Promise.all(
      design.services.map((svc) => {
        const deps = buildDependencies({
          currentFilePath: `src/services/${svc.name}.ts`,
          contracts,
          foundationFiles,
        })
        const serviceSpecificDeps = deps + "\n\n[CONSTRAINTS]\n이 파일은 순수 TypeScript 클래스입니다. Phaser를 import하지 마세요. src/types/index.ts의 타입만 import하세요."
        return generateSingleFile(
          this.model,
          `src/services/${svc.name}.ts`,
          svc.description,
          serviceSpecificDeps,
          assetManifestStr,
          2
        )
      })
    )
```

Add import:

```typescript
import { buildDependencies } from "../utils/prompt-context.js"
```

- [ ] **Step 2: Run tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-services.test.ts
```

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-services.node.ts
git commit -m "refactor(craftity): use buildDependencies in generate-services"
```

---

## Task 4: Update `generate-objects` to use `buildDependencies`

**Files:**
- Modify: `src/nodes/generate-objects.node.ts`

- [ ] **Step 1: Rewrite dependencies assembly**

Replace the entire block from `const contractsText` through `const objectFiles = await Promise.all(...)`:

```typescript
    const objectFiles = await Promise.all(
      design.objects.map((obj) => {
        const deps = buildDependencies({
          currentFilePath: `src/objects/${obj.name}.ts`,
          contracts,
          foundationFiles,
          hasServices: design.services.length > 0,
        })
        return generateSingleFile(
          this.model,
          `src/objects/${obj.name}.ts`,
          obj.description,
          deps,
          assetManifestStr,
          2
        )
      })
    )
```

Remove the `serviceConstraint` variable and the old `dependencies` assembly. Add import:

```typescript
import { buildDependencies } from "../utils/prompt-context.js"
```

Note: `foundationFiles` input now only contains types + config (not serviceFiles). This is handled in Task 6 (graph update).

- [ ] **Step 2: Run tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-objects.test.ts
```

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-objects.node.ts
git commit -m "refactor(craftity): use buildDependencies in generate-objects"
```

---

## Task 5: Update `generate-scenes` to use `buildDependencies`

**Files:**
- Modify: `src/nodes/generate-scenes.node.ts`

- [ ] **Step 1: Rewrite dependencies assembly**

This is the most complex node because of sequential scene generation with accumulated deps.

Replace the entire block from `const contractsText` through `let accumulatedSceneDeps`:

```typescript
    const hasServices = design.services.length > 0
    const sceneFiles: GeneratedFile[] = []
    let accumulatedSceneFiles: GeneratedFile[] = []
```

Then replace each `generateSingleFile` call pattern. For BootScene:

```typescript
    const bootFile = await generateSingleFile(
      this.model, "src/scenes/BootScene.ts",
      "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
      buildDependencies({
        currentFilePath: "src/scenes/BootScene.ts",
        contracts,
        foundationFiles: previousFiles.filter((f) => f.path.startsWith("src/types/") || f.path.startsWith("src/config/")),
        samePhaseFiles: accumulatedSceneFiles,
        hasServices,
      }),
      assetManifestStr, 3
    )
    sceneFiles.push(bootFile)
    accumulatedSceneFiles = [...accumulatedSceneFiles, bootFile]
    this.emitProgress("Phase 3: BootScene 생성됨", 20)
```

Same pattern for MenuScene, GameScene, and additional scenes — each uses `accumulatedSceneFiles` as `samePhaseFiles` and pushes to it after generation.

For additional scenes loop:

```typescript
    for (let i = 0; i < additionalScenes.length; i++) {
      const scene = additionalScenes[i]
      const file = await generateSingleFile(
        this.model, `src/scenes/${scene.name}.ts`,
        scene.description,
        buildDependencies({
          currentFilePath: `src/scenes/${scene.name}.ts`,
          contracts,
          foundationFiles: previousFiles.filter((f) => f.path.startsWith("src/types/") || f.path.startsWith("src/config/")),
          samePhaseFiles: accumulatedSceneFiles,
          hasServices,
        }),
        assetManifestStr, 3
      )
      sceneFiles.push(file)
      accumulatedSceneFiles = [...accumulatedSceneFiles, file]
      const progress = 50 + Math.round(((i + 1) / additionalScenes.length) * 20)
      this.emitProgress(`Phase 3: ${scene.name} 생성됨`, progress)
    }
```

Remove old `contractsText`, `prevDeps`, `serviceConstraint`, `accumulatedSceneDeps` variables.

Add import:

```typescript
import { buildDependencies } from "../utils/prompt-context.js"
```

- [ ] **Step 2: Run tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-scenes.test.ts
```

Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-scenes.node.ts
git commit -m "refactor(craftity): use buildDependencies in generate-scenes"
```

---

## Task 6: Update `generate-entry` and graph state

**Files:**
- Modify: `src/nodes/generate-entry.node.ts`
- Modify: `src/graph.ts`

- [ ] **Step 1: Update generate-entry to use `buildDependencies`**

Replace the dependencies assembly:

```typescript
    const mainFile = await generateSingleFile(
      this.model, "src/main.ts", mainDescription,
      buildDependencies({
        currentFilePath: "src/main.ts",
        contracts,
        foundationFiles: previousFiles.filter((f) => f.path.startsWith("src/types/") || f.path.startsWith("src/config/")),
      }),
      assetManifestStr, 4
    )
```

Remove old `contractsText`, `prevDeps`, `dependencies` variables. Add import:

```typescript
import { buildDependencies } from "../utils/prompt-context.js"
```

- [ ] **Step 2: Update graph.ts — stop passing service/object code to downstream**

In `src/graph.ts`, change `generate-objects` handler. Replace:

```typescript
      foundationFiles: [...state.foundationFiles, ...state.serviceFiles],
```

With (only pass actual foundation files):

```typescript
      foundationFiles: state.foundationFiles,
```

Change `generate-scenes` handler. Replace:

```typescript
      previousFiles: [...state.foundationFiles, ...state.serviceFiles, ...state.objectFiles],
```

With:

```typescript
      previousFiles: state.foundationFiles,
```

Change `generate-entry` handler. Replace:

```typescript
      previousFiles: [
        ...state.foundationFiles,
        ...state.serviceFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
      ],
```

With:

```typescript
      previousFiles: state.foundationFiles,
```

**Keep finalize as-is** — it still needs all files for the final output:

```typescript
      const allFiles = [
        ...state.foundationFiles,
        ...state.serviceFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
        ...state.entryFiles,
      ]
```

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-entry.node.ts src/graph.ts
git commit -m "refactor(craftity): use buildDependencies in generate-entry, stop passing impl code downstream"
```

---

## Task 7: Update tests and verify

**Files:**
- Modify: `src/__tests__/graph.test.ts`
- Run all tests

- [ ] **Step 1: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

If any tests fail due to the graph changes (e.g. `foundationFiles` no longer including `serviceFiles`), fix the test mocks accordingly.

- [ ] **Step 2: Verify no old dependency patterns remain**

```bash
grep -r "=== CONTRACT:" packages/game-studio/craftity-core/src/nodes/ --include="*.ts"
grep -r "=== INTERFACE CONTRACTS" packages/game-studio/craftity-core/src/nodes/ --include="*.ts"
grep -r "=== IMPLEMENTATION REFERENCES" packages/game-studio/craftity-core/src/nodes/ --include="*.ts"
grep -r "=== CRITICAL CONSTRAINT" packages/game-studio/craftity-core/src/nodes/ --include="*.ts"
```

Expected: No matches — all old patterns replaced by `buildDependencies`.

- [ ] **Step 3: Commit if any test fixes were needed**

```bash
git add src/__tests__/
git commit -m "test(craftity): update tests for prompt restructuring"
```
