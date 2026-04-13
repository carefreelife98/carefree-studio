# Craftity Scaffold Rendering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render class scaffolds from `.d.ts` contracts with service instances pre-wired, so LLM only fills method bodies instead of generating entire files from scratch.

**Architecture:** Add `renderScaffold` function to `contracts/renderer.ts` that converts class contracts into `.ts` skeleton code with imports, class declarations, service instantiation, and empty method bodies. Integrate into `buildDependencies` as a new `[SCAFFOLD]` section. Update generation nodes to compute and pass scaffolds.

**Tech Stack:** TypeScript, Vitest

**Spec:** `docs/superpowers/specs/2026-04-11-craftity-scaffold-rendering-design.md`

---

## File Structure

### Modified files

| File | Change |
|------|--------|
| `src/contracts/renderer.ts` | Add `renderScaffold` function |
| `src/__tests__/contracts-renderer.test.ts` | Add scaffold tests |
| `src/utils/prompt-context.ts` | Add `scaffold` option to `buildDependencies` |
| `src/__tests__/prompt-context.test.ts` | Add scaffold section tests |
| `src/nodes/generate-services.node.ts` | Compute and pass scaffold |
| `src/nodes/generate-objects.node.ts` | Compute and pass scaffold |
| `src/nodes/generate-scenes.node.ts` | Compute and pass scaffold |

All paths relative to `packages/game-studio/craftity-core/`.

---

## Task 1: Add `renderScaffold` to renderer

**Files:**
- Modify: `src/contracts/renderer.ts`
- Modify: `src/__tests__/contracts-renderer.test.ts`

- [ ] **Step 1: Write failing tests**

Add to `src/__tests__/contracts-renderer.test.ts`:

```typescript
import { renderScaffold } from "../contracts/renderer.js"

describe("renderScaffold", () => {
  it("returns null for declarations contract", () => {
    const file: ContractFile = {
      kind: "declarations",
      path: "src/types/index.d.ts",
      imports: [],
      rawDeclarations: "export interface GameState { score: number }",
    }
    expect(renderScaffold(file)).toBeNull()
  })

  it("renders class scaffold with service instances from imports", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/scenes/GameScene.d.ts",
      imports: [
        { names: ["BattleService"], from: "../services/BattleService.js" },
        { names: ["PartyService"], from: "../services/PartyService.js" },
        { names: ["HeroPanel"], from: "../objects/HeroPanel.js" },
        { names: ["GameState"], from: "../types/index.js" },
        { names: ["GAME_WIDTH"], from: "../config/constants.js" },
      ],
      className: "GameScene",
      extends: "Phaser.Scene",
      constructorParams: "",
      publicMethods: [
        { name: "preload", params: "", returnType: "void" },
        { name: "create", params: "", returnType: "void" },
        { name: "update", params: "time: number, delta: number", returnType: "void" },
      ],
      publicProperties: [
        { name: "score", type: "number", readonly: false },
      ],
    }

    const result = renderScaffold(file)
    expect(result).not.toBeNull()

    // Service imports are value imports (not type imports)
    expect(result).toContain("import { BattleService } from '../services/BattleService.js'")
    expect(result).toContain("import { PartyService } from '../services/PartyService.js'")

    // Object imports stay as type imports
    expect(result).toContain("import type { HeroPanel } from '../objects/HeroPanel.js'")

    // Type imports stay as type imports
    expect(result).toContain("import type { GameState } from '../types/index.js'")

    // Config imports are value imports
    expect(result).toContain("import { GAME_WIDTH } from '../config/constants.js'")

    // Service instances as private readonly properties
    expect(result).toContain("private readonly battleService: BattleService = new BattleService()")
    expect(result).toContain("private readonly partyService: PartyService = new PartyService()")

    // Public properties
    expect(result).toContain("public score!: number")

    // Class declaration
    expect(result).toContain("export class GameScene extends Phaser.Scene {")

    // Empty method bodies with TODO
    expect(result).toContain("preload(): void {")
    expect(result).toContain("create(): void {")
    expect(result).toContain("update(time: number, delta: number): void {")
    expect(result).toContain("// TODO: implement")
  })

  it("renders scaffold without extends when not specified", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/services/BattleService.d.ts",
      imports: [
        { names: ["HeroData"], from: "../types/index.js" },
      ],
      className: "BattleService",
      constructorParams: "",
      publicMethods: [
        { name: "fight", params: "heroes: HeroData[]", returnType: "number" },
      ],
      publicProperties: [],
    }

    const result = renderScaffold(file)
    expect(result).not.toBeNull()
    expect(result).toContain("export class BattleService {")
    expect(result).not.toContain("extends")
    // No service instances (services don't import other services typically)
    expect(result).not.toContain("private readonly")
  })

  it("renders Phaser import when extends is a Phaser class", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/Player.d.ts",
      imports: [],
      className: "Player",
      extends: "Phaser.Physics.Arcade.Sprite",
      constructorParams: "scene: Phaser.Scene, x: number, y: number",
      publicMethods: [],
      publicProperties: [],
    }

    const result = renderScaffold(file)
    expect(result).toContain("import Phaser from 'phaser'")
    expect(result).toContain("export class Player extends Phaser.Physics.Arcade.Sprite {")
    expect(result).toContain("constructor(scene: Phaser.Scene, x: number, y: number) {")
    expect(result).toContain("super(scene, x, y, '__placeholder')")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-renderer.test.ts
```

Expected: FAIL — `renderScaffold is not exported`

- [ ] **Step 3: Implement `renderScaffold`**

Add to `src/contracts/renderer.ts`:

```typescript
/**
 * Renders a class contract into a TypeScript scaffold (.ts skeleton).
 * Returns null for declarations contracts (no scaffold needed).
 *
 * Rules:
 * - imports from ../services/*.js → value import + private readonly instance
 * - imports from ../objects/*.js → type import only
 * - imports from ../types/*.js → type import only
 * - imports from ../config/*.js → value import
 * - Phaser base class → import Phaser from 'phaser'
 */
export function renderScaffold(file: ContractFile): string | null {
  if (file.kind === "declarations") return null

  const lines: string[] = []
  const serviceImports: { name: string; from: string }[] = []

  // Add Phaser import if extending a Phaser class
  if (file.extends?.startsWith("Phaser.")) {
    lines.push("import Phaser from 'phaser';")
  }

  // Process imports by category
  for (const imp of file.imports) {
    const from = imp.from
    if (from.includes("/services/")) {
      // Service: value import + will create instance
      lines.push(`import { ${imp.names.join(", ")} } from '${from}';`)
      for (const name of imp.names) {
        serviceImports.push({ name, from })
      }
    } else if (from.includes("/config/")) {
      // Config: value import (constants need actual values)
      lines.push(`import { ${imp.names.join(", ")} } from '${from}';`)
    } else {
      // Types, objects: type import
      lines.push(`import type { ${imp.names.join(", ")} } from '${from}';`)
    }
  }

  lines.push("")

  // Class declaration
  const ext = file.extends ? ` extends ${file.extends}` : ""
  lines.push(`export class ${file.className}${ext} {`)

  // Service instances as private readonly properties
  for (const svc of serviceImports) {
    const propName = svc.name.charAt(0).toLowerCase() + svc.name.slice(1)
    lines.push(`  private readonly ${propName}: ${svc.name} = new ${svc.name}();`)
  }

  if (serviceImports.length > 0) lines.push("")

  // Public properties
  for (const prop of file.publicProperties) {
    const prefix = prop.readonly ? "readonly " : ""
    lines.push(`  public ${prefix}${prop.name}!: ${prop.type};`)
  }

  if (file.publicProperties.length > 0) lines.push("")

  // Constructor
  if (file.constructorParams || file.extends) {
    lines.push(`  constructor(${file.constructorParams}) {`)
    if (file.extends?.startsWith("Phaser.Scene")) {
      const sceneName = file.className
      lines.push(`    super({ key: '${sceneName}' });`)
    } else if (file.extends?.startsWith("Phaser.")) {
      lines.push(`    super(${file.constructorParams.split(",").map(p => p.trim().split(":")[0].trim()).join(", ")}, '__placeholder');`)
    }
    lines.push("  }")
    lines.push("")
  }

  // Public methods with empty bodies
  for (const method of file.publicMethods) {
    const params = method.params
    lines.push(`  ${method.name}(${params}): ${method.returnType} {`)
    lines.push("    // TODO: implement")
    lines.push("  }")
    lines.push("")
  }

  lines.push("}")

  return lines.join("\n")
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-renderer.test.ts
```

Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/contracts/renderer.ts src/__tests__/contracts-renderer.test.ts
git commit -m "feat(craftity): add renderScaffold for class skeleton generation from contracts"
```

---

## Task 2: Add `scaffold` option to `buildDependencies`

**Files:**
- Modify: `src/utils/prompt-context.ts`
- Modify: `src/__tests__/prompt-context.test.ts`

- [ ] **Step 1: Write failing test**

Add to `src/__tests__/prompt-context.test.ts`:

```typescript
  it("includes SCAFFOLD section when scaffold is provided", () => {
    const scaffold = `import Phaser from 'phaser';
import { BattleService } from '../services/BattleService.js';

export class GameScene extends Phaser.Scene {
  private readonly battleService: BattleService = new BattleService();

  create(): void {
    // TODO: implement
  }
}`
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      scaffold,
    })
    expect(result).toContain("[SCAFFOLD]")
    expect(result).toContain("import { BattleService }")
    expect(result).toContain("이 코드를 기반으로 완성하세요")
  })

  it("places SCAFFOLD after YOUR CONTRACT", () => {
    const scaffold = "export class GameScene extends Phaser.Scene {}"
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      scaffold,
    })
    const contractIdx = result.indexOf("[YOUR CONTRACT]")
    const scaffoldIdx = result.indexOf("[SCAFFOLD]")
    const projectIdx = result.indexOf("[PROJECT CONTRACTS]")
    expect(scaffoldIdx).toBeGreaterThan(contractIdx)
    expect(scaffoldIdx).toBeLessThan(projectIdx)
  })
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/prompt-context.test.ts
```

Expected: FAIL — `scaffold` not in options type

- [ ] **Step 3: Add `scaffold` to `buildDependencies`**

In `src/utils/prompt-context.ts`, add to `BuildDependenciesOptions`:

```typescript
  /** Pre-rendered class scaffold code for LLM to complete */
  scaffold?: string
```

In `buildDependencies`, insert after the YOUR CONTRACT section (after the `if (myContract)` block):

```typescript
  // Section 1.5: SCAFFOLD
  if (options.scaffold) {
    sections.push([
      "[SCAFFOLD]",
      "아래 코드를 기반으로 완성하세요.",
      "import문과 class 선언은 절대 변경하지 마세요.",
      "service 프로퍼티는 이미 인스턴스화되어 있으니 this.{serviceName}으로 사용하세요.",
      "각 메서드의 TODO 주석을 실제 구현으로 교체하세요.",
      "필요한 private 메서드를 자유롭게 추가할 수 있습니다.",
      "",
      "```typescript",
      options.scaffold,
      "```",
    ].join("\n"))
  }
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/prompt-context.test.ts
```

Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/prompt-context.ts src/__tests__/prompt-context.test.ts
git commit -m "feat(craftity): add scaffold section to buildDependencies"
```

---

## Task 3: Integrate scaffold into generation nodes

**Files:**
- Modify: `src/nodes/generate-services.node.ts`
- Modify: `src/nodes/generate-objects.node.ts`
- Modify: `src/nodes/generate-scenes.node.ts`

- [ ] **Step 1: Add helper to find contract and render scaffold**

In each node, add import:

```typescript
import { renderScaffold } from "../contracts/renderer.js"
import type { ContractFile } from "../contracts/schema.js"
```

Add a helper function (or inline) to find the matching contract and render scaffold:

```typescript
function findContractFile(contracts: GeneratedFile[], tsFilePath: string): ContractFile | null {
  const dtsPath = tsFilePath.replace(/\.ts$/, ".d.ts")
  const contract = contracts.find((c) => c.path === dtsPath)
  if (!contract) return null
  // Parse the contract content back to ContractFile structure
  // Since we have the rendered .d.ts but need the ContractFile, we need to pass contracts differently
}
```

**Wait — there's a problem.** `contracts` in the node is `GeneratedFile[]` (rendered `.d.ts` content), but `renderScaffold` needs `ContractFile` (the structured Zod data). The rendered `.d.ts` has already lost the structured information.

**Solution**: Pass the raw `ContractFile[]` data through state alongside the rendered contracts, OR re-parse. The simplest approach: have `renderScaffold` accept `GeneratedFile` (the rendered `.d.ts`) and parse what it needs from the text.

Actually, the simplest approach: **render scaffolds during `generate-contracts` node** and store them in state alongside contracts.

- [ ] **Step 2: Update `generate-contracts` node to also produce scaffolds**

In `src/nodes/generate-contracts.node.ts`, after rendering contracts, also render scaffolds:

Add import:
```typescript
import { renderAllContracts, renderScaffold } from "../contracts/renderer.js"
```

After `const contracts = renderAllContracts(structured.files)`, add:

```typescript
      const scaffolds: GeneratedFile[] = structured.files
        .map((file) => {
          const scaffold = renderScaffold(file)
          if (!scaffold) return null
          const tsPath = file.path.replace(/\.d\.ts$/, ".ts")
          return { path: tsPath, content: scaffold }
        })
        .filter((s): s is GeneratedFile => s !== null)
```

Update the output interface and return:

```typescript
export interface GenerateContractsOutput {
  contracts: GeneratedFile[]
  scaffolds: GeneratedFile[]    // ← add
  validation: ValidationResult
}
```

Return `scaffolds` alongside `contracts`:

```typescript
      return {
        contracts,
        scaffolds,
        validation: { passed: true, errors: [], attempt: attempt + 1 },
      }
```

Update `buildSummary`:

```typescript
  protected buildSummary(result: GenerateContractsOutput): NodeCompleteSummary {
    return {
      kind: "generate-contracts",
      fileCount: result.contracts.length,
      passed: result.validation.passed,
    }
  }
```

- [ ] **Step 3: Add `scaffolds` to graph state**

In `src/graph.ts`, add to CraftityAnnotation:

```typescript
  scaffolds: Annotation<GeneratedFile[]>,
```

Update `generate-contracts` handler:

```typescript
    .addNode("generate-contracts", async (state: CraftityState) => {
      const result = await generateContracts.execute({
        design: state.design,
        assets: state.assets,
      })
      return {
        contracts: result.contracts,
        scaffolds: result.scaffolds,
        contractValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
```

Pass `scaffolds` to downstream nodes:

```typescript
    // generate-services
    scaffolds: state.scaffolds,

    // generate-objects
    scaffolds: state.scaffolds,

    // generate-scenes
    scaffolds: state.scaffolds,
```

- [ ] **Step 4: Update generation node input interfaces**

Add `scaffolds: GeneratedFile[]` to:
- `GenerateServicesInput`
- `GenerateObjectsInput`
- `GenerateScenesInput`

- [ ] **Step 5: Use scaffold in each node**

In `generate-services.node.ts`, update the `process` method:

```typescript
    const serviceFiles = await Promise.all(
      design.services.map((svc) => {
        const filePath = `src/services/${svc.name}.ts`
        const scaffold = scaffolds.find((s) => s.path === filePath)?.content
        const deps = buildDependencies({
          currentFilePath: filePath,
          contracts,
          foundationFiles,
          scaffold,
        })
        const serviceSpecificDeps = deps + "\n\n[CONSTRAINTS]\n이 파일은 순수 TypeScript 클래스입니다. Phaser를 import하지 마세요."
        return generateSingleFile(this.model, filePath, svc.description, serviceSpecificDeps, assetManifestStr, 2)
      })
    )
```

In `generate-objects.node.ts`:

```typescript
    const objectFiles = await Promise.all(
      design.objects.map((obj) => {
        const filePath = `src/objects/${obj.name}.ts`
        const scaffold = scaffolds.find((s) => s.path === filePath)?.content
        const deps = buildDependencies({
          currentFilePath: filePath,
          contracts,
          foundationFiles,
          hasServices: design.services.length > 0,
          scaffold,
        })
        return generateSingleFile(this.model, filePath, obj.description, deps, assetManifestStr, 2)
      })
    )
```

In `generate-scenes.node.ts`, for each scene generation call, find and pass the scaffold:

```typescript
    const bootScaffold = scaffolds.find((s) => s.path === "src/scenes/BootScene.ts")?.content
    const bootFile = await generateSingleFile(
      this.model, "src/scenes/BootScene.ts",
      "BootScene: 게임 초기화 씬...",
      buildDependencies({
        currentFilePath: "src/scenes/BootScene.ts",
        contracts,
        foundationFiles: foundations,
        samePhaseFiles: accumulatedSceneFiles,
        hasServices,
        scaffold: bootScaffold,
      }),
      assetManifestStr, 3
    )
```

Same pattern for MenuScene, GameScene, and additional scenes.

- [ ] **Step 6: Commit**

```bash
git add src/nodes/generate-contracts.node.ts src/nodes/generate-services.node.ts src/nodes/generate-objects.node.ts src/nodes/generate-scenes.node.ts src/graph.ts
git commit -m "feat(craftity): integrate scaffold rendering into generation pipeline"
```

---

## Task 4: Update tests

**Files:**
- Modify: `src/__tests__/generate-contracts.test.ts`
- Modify: `src/__tests__/generate-services.test.ts`
- Modify: `src/__tests__/generate-objects.test.ts`
- Modify: `src/__tests__/generate-scenes.test.ts`
- Modify: `src/__tests__/generate-entry.test.ts`
- Modify: `src/__tests__/graph.test.ts`

- [ ] **Step 1: Update generate-contracts test**

The mock response already contains class contracts. Verify `result.scaffolds` is populated:

```typescript
    expect(result.scaffolds.length).toBeGreaterThan(0)
    // Scaffolds are .ts files, not .d.ts
    for (const scaffold of result.scaffolds) {
      expect(scaffold.path).toMatch(/\.ts$/)
      expect(scaffold.path).not.toContain(".d.ts")
    }
```

- [ ] **Step 2: Add `scaffolds: []` to all generation node test execute calls**

In `generate-services.test.ts`, `generate-objects.test.ts`, `generate-scenes.test.ts`, add `scaffolds: []` to every `node.execute({...})` call.

In `generate-entry.test.ts` — no change needed (entry doesn't use scaffolds).

- [ ] **Step 3: Update graph integration test**

Add `scaffolds` handling if needed (mock contracts response already generates class contracts, so scaffolds will be auto-generated).

- [ ] **Step 4: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/__tests__/
git commit -m "test(craftity): update all tests for scaffold rendering"
```

---

## Task 5: Final verification

- [ ] **Step 1: Run full test suite**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Verify scaffold content**

Manually inspect a rendered scaffold to verify correctness:

```bash
cd packages/game-studio/craftity-core && node -e "
const { renderScaffold } = require('./dist/contracts/renderer.js');
console.log(renderScaffold({
  kind: 'class',
  path: 'src/scenes/GameScene.d.ts',
  imports: [
    { names: ['BattleService'], from: '../services/BattleService.js' },
    { names: ['GameState'], from: '../types/index.js' },
  ],
  className: 'GameScene',
  extends: 'Phaser.Scene',
  constructorParams: '',
  publicMethods: [
    { name: 'create', params: '', returnType: 'void' },
    { name: 'update', params: 'time: number, delta: number', returnType: 'void' },
  ],
  publicProperties: [],
}));
"
```

Expected: Valid TypeScript skeleton with BattleService instance.
