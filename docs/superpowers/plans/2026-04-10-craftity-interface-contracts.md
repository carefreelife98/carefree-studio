# Craftity Interface Contracts Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `generate-contracts` node that produces validated `.d.ts` interface contracts before code generation, reducing TSC errors from 33 to near-zero.

**Architecture:** A new graph node between `setup-assets` and `generate-foundations` uses `withStructuredOutput(Zod)` to generate structured contract data with AST-based cross-validation, then deterministically renders `.d.ts` files. These contracts are injected into each generation node's prompt as text. 3-layer validation: Zod structure+syntax → AST cross-referencing → TSC compilation.

**Tech Stack:** LangGraph, LangChain `withStructuredOutput`, Zod with custom refines, TypeScript Compiler API (`ts.createSourceFile`), Vitest

**Spec:** `docs/superpowers/specs/2026-04-10-craftity-interface-contracts-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/contracts/schema.ts` | Zod schemas with TS AST refines + cross-validation |
| `src/contracts/renderer.ts` | Deterministic `.d.ts` rendering from structured data |
| `src/contracts/prompt.ts` | System/human prompt builders for contract generation |
| `src/nodes/generate-contracts.node.ts` | Graph node: LLM call → render → validate loop |
| `src/__tests__/contracts-schema.test.ts` | Zod schema + cross-validation tests |
| `src/__tests__/contracts-renderer.test.ts` | Renderer tests |
| `src/__tests__/generate-contracts.test.ts` | Node integration test |

### Modified files

| File | Change |
|------|--------|
| `src/graph.ts` | Add `contracts` + `contractValidation` to Annotation, wire new node |
| `src/nodes/generate-foundations.node.ts` | Prepend contracts to dependencies |
| `src/nodes/generate-objects.node.ts` | Prepend contracts to dependencies |
| `src/nodes/generate-scenes.node.ts` | Prepend contracts to dependencies |
| `src/nodes/generate-entry.node.ts` | Prepend contracts to dependencies |
| `src/index.ts` | Export new types |
| `packages/shared/src/types/events.ts` | Add `generate-contracts` summary kind |
| `src/__tests__/graph.test.ts` | Update integration test |

All paths relative to `packages/game-studio/craftity-core/` unless full path shown.

---

## Task 1: Create Zod schema with AST-based validation

**Files:**
- Create: `src/contracts/schema.ts`
- Create: `src/__tests__/contracts-schema.test.ts`

- [ ] **Step 1: Write failing tests for schema validation**

```typescript
// src/__tests__/contracts-schema.test.ts

import { describe, it, expect } from "vitest"
import { ContractsOutputSchema } from "../contracts/schema.js"

describe("ContractsOutputSchema", () => {
  it("accepts valid class contract", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [{ name: "move", params: 'direction: "left" | "right"', returnType: "void" }],
        publicProperties: [{ name: "health", type: "number", readonly: true }],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n  lives: number\n}",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).not.toThrow()
  })

  it("rejects invalid TypeScript params syntax", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [],
        className: "Player",
        constructorParams: "scene: Phaser.Scene,,,",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects invalid Phaser extends class", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [],
        className: "Player",
        extends: "Phaser.Nonexistent.Class",
        constructorParams: "scene: Phaser.Scene",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import path not ending with .js", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["Foo"], from: "../types/index" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import referencing non-existent file in contracts", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["Foo"], from: "../utils/helper.js" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import of name not exported by target file", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["NonExistent"], from: "../types/index.js" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState { score: number }",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("accepts valid cross-file import/export", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [],
        publicProperties: [],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n}",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).not.toThrow()
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-schema.test.ts
```

Expected: FAIL — `Cannot find module '../contracts/schema.js'`

- [ ] **Step 3: Implement the schema**

```typescript
// src/contracts/schema.ts

import * as ts from "typescript"
import { z } from "zod"

// ── TypeScript 구문 검증 헬퍼 ──

export function isValidTsParams(val: string): boolean {
  if (val.trim() === "") return true
  try {
    const source = `declare function __check(${val}): void`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

export function isValidTsType(val: string): boolean {
  try {
    const source = `declare const __check: ${val}`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

export function isValidTsDeclarations(val: string): boolean {
  try {
    const sf = ts.createSourceFile("check.ts", val, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

// ── AST 기반 export 이름 추출 ──

export function extractExportNames(kind: "class" | "declarations", className?: string, rawDeclarations?: string): string[] {
  if (kind === "class" && className) return [className]
  if (kind === "declarations" && rawDeclarations) {
    const sf = ts.createSourceFile("tmp.ts", rawDeclarations, ts.ScriptTarget.Latest, true)
    const names: string[] = []
    sf.forEachChild((node) => {
      const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
      const hasExport = mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      if (!hasExport) return
      if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) ||
          ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)) {
        if (node.name) names.push(node.name.text)
      }
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) names.push(decl.name.text)
        }
      }
    })
    return names
  }
  return []
}

// ── import 경로 해석 ──

export function resolveImportPath(fromFile: string, importFrom: string): string {
  const fromDir = fromFile.split("/").slice(0, -1).join("/")
  const segments = [...fromDir.split("/"), ...importFrom.replace(/\.js$/, "").split("/")]
  const resolved: string[] = []
  for (const seg of segments) {
    if (seg === "..") resolved.pop()
    else if (seg !== ".") resolved.push(seg)
  }
  return resolved.join("/") + ".d.ts"
}

// ── Phaser base class 허용 목록 ──

export const VALID_PHASER_BASES = new Set([
  "Phaser.Scene",
  "Phaser.GameObjects.Sprite",
  "Phaser.GameObjects.Container",
  "Phaser.GameObjects.Graphics",
  "Phaser.GameObjects.Text",
  "Phaser.GameObjects.Image",
  "Phaser.Physics.Arcade.Sprite",
  "Phaser.Physics.Arcade.Image",
])

// ── Zod 스키마 ──

const ContractImportSchema = z.object({
  names: z.array(z.string().min(1)),
  from: z.string().regex(/\.js$/, "import 경로는 .js로 끝나야 합니다"),
})

const ContractMethodSchema = z.object({
  name: z.string().min(1),
  params: z.string().refine(isValidTsParams, "Invalid TypeScript parameter syntax"),
  returnType: z.string().refine(isValidTsType, "Invalid TypeScript return type"),
})

const ContractPropertySchema = z.object({
  name: z.string().min(1),
  type: z.string().refine(isValidTsType, "Invalid TypeScript type"),
  readonly: z.boolean(),
})

const ClassContractSchema = z.object({
  kind: z.literal("class"),
  path: z.string().regex(/\.d\.ts$/),
  imports: z.array(ContractImportSchema),
  className: z.string().min(1),
  extends: z.string().optional(),
  constructorParams: z.string().refine(isValidTsParams, "Invalid constructor params"),
  publicMethods: z.array(ContractMethodSchema),
  publicProperties: z.array(ContractPropertySchema),
})

const DeclarationsContractSchema = z.object({
  kind: z.literal("declarations"),
  path: z.string().regex(/\.d\.ts$/),
  imports: z.array(ContractImportSchema),
  rawDeclarations: z.string().refine(isValidTsDeclarations, "Invalid TypeScript declarations"),
})

export const ContractFileSchema = z.discriminatedUnion("kind", [
  ClassContractSchema,
  DeclarationsContractSchema,
])

export type ContractFile = z.infer<typeof ContractFileSchema>

export const ContractsOutputSchema = z.object({
  files: z.array(ContractFileSchema),
}).refine((data) => {
  for (const file of data.files) {
    if (file.kind === "class" && file.extends) {
      if (!VALID_PHASER_BASES.has(file.extends)) return false
    }
  }
  return true
}, "extends must reference a valid Phaser base class")
.refine((data) => {
  const filePaths = new Set(data.files.map((f) => f.path))
  for (const file of data.files) {
    for (const imp of file.imports) {
      const resolved = resolveImportPath(file.path, imp.from)
      if (!filePaths.has(resolved)) return false
    }
  }
  return true
}, "Import path references a file that doesn't exist in contracts")
.refine((data) => {
  const exportMap = new Map<string, string[]>()
  for (const file of data.files) {
    const names = file.kind === "class"
      ? extractExportNames("class", file.className)
      : extractExportNames("declarations", undefined, file.rawDeclarations)
    exportMap.set(file.path, names)
  }
  for (const file of data.files) {
    for (const imp of file.imports) {
      const resolved = resolveImportPath(file.path, imp.from)
      const exports = exportMap.get(resolved) ?? []
      for (const name of imp.names) {
        if (!exports.includes(name)) return false
      }
    }
  }
  return true
}, "Imported name is not exported by the target file")
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-schema.test.ts
```

Expected: 7 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/contracts/schema.ts src/__tests__/contracts-schema.test.ts
git commit -m "feat(craftity): add Zod schema with AST-based cross-validation for contracts"
```

---

## Task 2: Create deterministic `.d.ts` renderer

**Files:**
- Create: `src/contracts/renderer.ts`
- Create: `src/__tests__/contracts-renderer.test.ts`

- [ ] **Step 1: Write failing tests**

```typescript
// src/__tests__/contracts-renderer.test.ts

import { describe, it, expect } from "vitest"
import { renderContract, renderAllContracts } from "../contracts/renderer.js"
import type { ContractFile } from "../contracts/schema.js"

describe("renderContract", () => {
  it("renders class contract with imports, properties, and methods", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/Player.d.ts",
      imports: [{ names: ["GameState"], from: "../types/index.js" }],
      className: "Player",
      extends: "Phaser.Physics.Arcade.Sprite",
      constructorParams: "scene: Phaser.Scene, x: number, y: number",
      publicMethods: [
        { name: "move", params: 'direction: "left" | "right"', returnType: "void" },
        { name: "isDead", params: "", returnType: "boolean" },
      ],
      publicProperties: [{ name: "health", type: "number", readonly: true }],
    }

    const result = renderContract(file)
    expect(result.path).toBe("src/objects/Player.d.ts")
    expect(result.content).toContain('import type { GameState } from "../types/index.js"')
    expect(result.content).toContain("export declare class Player extends Phaser.Physics.Arcade.Sprite {")
    expect(result.content).toContain("constructor(scene: Phaser.Scene, x: number, y: number)")
    expect(result.content).toContain("readonly health: number")
    expect(result.content).toContain('move(direction: "left" | "right"): void')
    expect(result.content).toContain("isDead(): boolean")
    expect(result.content).toContain("}")
  })

  it("renders declarations contract with raw TypeScript", () => {
    const file: ContractFile = {
      kind: "declarations",
      path: "src/types/index.d.ts",
      imports: [],
      rawDeclarations: "export interface GameState {\n  score: number\n  lives: number\n}",
    }

    const result = renderContract(file)
    expect(result.path).toBe("src/types/index.d.ts")
    expect(result.content).toContain("export interface GameState")
    expect(result.content).toContain("score: number")
  })

  it("renders class without extends", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/HUD.d.ts",
      imports: [],
      className: "HUD",
      constructorParams: "scene: Phaser.Scene",
      publicMethods: [],
      publicProperties: [],
    }

    const result = renderContract(file)
    expect(result.content).toContain("export declare class HUD {")
    expect(result.content).not.toContain("extends")
  })
})

describe("renderAllContracts", () => {
  it("renders multiple contracts to GeneratedFile array", () => {
    const files: ContractFile[] = [
      {
        kind: "declarations",
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState { score: number }",
      },
      {
        kind: "class",
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [],
        publicProperties: [],
      },
    ]

    const results = renderAllContracts(files)
    expect(results).toHaveLength(2)
    expect(results[0].path).toBe("src/types/index.d.ts")
    expect(results[1].path).toBe("src/objects/Player.d.ts")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-renderer.test.ts
```

Expected: FAIL — `Cannot find module '../contracts/renderer.js'`

- [ ] **Step 3: Implement the renderer**

```typescript
// src/contracts/renderer.ts

import type { ContractFile } from "./schema.js"
import type { GeneratedFile } from "@carefree-studio/shared"

export function renderContract(file: ContractFile): GeneratedFile {
  const lines: string[] = []

  for (const imp of file.imports) {
    lines.push(`import type { ${imp.names.join(", ")} } from "${imp.from}"`)
  }

  if (lines.length > 0) lines.push("")

  if (file.kind === "declarations") {
    lines.push(file.rawDeclarations)
  }

  if (file.kind === "class") {
    const ext = file.extends ? ` extends ${file.extends}` : ""
    lines.push(`export declare class ${file.className}${ext} {`)
    lines.push(`  constructor(${file.constructorParams})`)

    for (const prop of file.publicProperties) {
      const prefix = prop.readonly ? "readonly " : ""
      lines.push(`  ${prefix}${prop.name}: ${prop.type}`)
    }

    for (const method of file.publicMethods) {
      lines.push(`  ${method.name}(${method.params}): ${method.returnType}`)
    }

    lines.push("}")
  }

  return { path: file.path, content: lines.join("\n") }
}

export function renderAllContracts(files: ContractFile[]): GeneratedFile[] {
  return files.map(renderContract)
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/contracts-renderer.test.ts
```

Expected: 4 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/contracts/renderer.ts src/__tests__/contracts-renderer.test.ts
git commit -m "feat(craftity): add deterministic .d.ts contract renderer"
```

---

## Task 3: Create contract generation prompt

**Files:**
- Create: `src/contracts/prompt.ts`

- [ ] **Step 1: Create the prompt builder**

```typescript
// src/contracts/prompt.ts

import {
  PHASER_BEST_PRACTICES,
} from "../prompts/phaser-guide.js"
import type { ProjectDesign, AssetManifest, ValidationError } from "@carefree-studio/shared"

const CONTRACTS_SYSTEM_PROMPT = `
You are an interface architect for Phaser 3 TypeScript game projects.

Your task is to generate interface contracts (.d.ts declarations) for every file in the project.
These contracts will be used to guide code generation — each file MUST implement the exact interfaces you declare.

## Rules

1. Generate contracts for ALL source files: types, config, objects, and scenes.
2. Do NOT generate a contract for src/main.ts (it has no exports).
3. Each class contract must specify:
   - Exact import statements with .js extension (ESM)
   - The class name and which Phaser class it extends
   - Constructor parameter types
   - All public methods with full parameter and return types
   - All public properties with types and readonly markers
4. Declarations contracts (types/index.d.ts, config/constants.d.ts) contain raw TypeScript type/interface/const declarations.
5. Scene classes MUST declare: constructor(), preload(): void, create(): void, update(time: number, delta: number): void
6. Game object classes MUST have constructor(scene: Phaser.Scene, x: number, y: number) as minimum params.
7. Valid Phaser base classes for extends:
   - Phaser.Scene
   - Phaser.GameObjects.Sprite, Container, Graphics, Text, Image
   - Phaser.Physics.Arcade.Sprite, Phaser.Physics.Arcade.Image
8. Import paths MUST use .js extension and resolve to another contract file.
9. Every imported name MUST be exported by the target file.
10. No circular imports between files.

${PHASER_BEST_PRACTICES}

## Output Format

Return a JSON object with a "files" array. Each file is either:
- kind: "class" — for game objects and scenes
- kind: "declarations" — for types/index.d.ts and config/constants.d.ts

For "declarations" kind, rawDeclarations is the full TypeScript source (interfaces, types, consts) as a single string with \\n for newlines.
`.trim()

export function buildContractsSystemPrompt(): string {
  return CONTRACTS_SYSTEM_PROMPT
}

export function buildContractsHumanPrompt(
  design: ProjectDesign,
  assets: AssetManifest,
  previousErrors?: ValidationError[]
): string {
  const lines: string[] = []

  lines.push("## Project Design")
  lines.push("```json")
  lines.push(JSON.stringify(design, null, 2))
  lines.push("```")
  lines.push("")
  lines.push("## Asset Manifest")
  lines.push("```json")
  lines.push(JSON.stringify(assets, null, 2))
  lines.push("```")
  lines.push("")

  // 파일 목록 명시
  lines.push("## Files to Generate Contracts For")
  lines.push("- src/types/index.d.ts (kind: declarations)")
  lines.push("- src/config/constants.d.ts (kind: declarations)")
  for (const obj of design.objects) {
    lines.push(`- src/objects/${obj.name}.d.ts (kind: class, extends appropriate Phaser class)`)
  }
  lines.push("- src/scenes/BootScene.d.ts (kind: class, extends Phaser.Scene)")
  lines.push("- src/scenes/MenuScene.d.ts (kind: class, extends Phaser.Scene)")
  lines.push("- src/scenes/GameScene.d.ts (kind: class, extends Phaser.Scene)")
  const fixedScenes = new Set(["BootScene", "MenuScene", "GameScene"])
  for (const scene of design.scenes) {
    if (!fixedScenes.has(scene.name)) {
      lines.push(`- src/scenes/${scene.name}.d.ts (kind: class, extends Phaser.Scene)`)
    }
  }

  if (previousErrors && previousErrors.length > 0) {
    lines.push("")
    lines.push("## Previous TSC Errors (fix these in your regeneration)")
    for (const err of previousErrors) {
      lines.push(`- ${err.file}:${err.line}:${err.column} — TS${err.code}: ${err.message}`)
    }
  }

  return lines.join("\n")
}
```

- [ ] **Step 2: Commit**

```bash
git add src/contracts/prompt.ts
git commit -m "feat(craftity): add contract generation prompt builder"
```

---

## Task 4: Create `generate-contracts` node

**Files:**
- Create: `src/nodes/generate-contracts.node.ts`
- Create: `src/__tests__/generate-contracts.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-contracts.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockStructuredResponse = {
    files: [
      {
        kind: "declarations",
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n}",
      },
      {
        kind: "declarations",
        path: "src/config/constants.d.ts",
        imports: [],
        rawDeclarations: "export declare const GAME_WIDTH: number\nexport declare const GAME_HEIGHT: number",
      },
      {
        kind: "class",
        path: "src/scenes/BootScene.d.ts",
        imports: [],
        className: "BootScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/MenuScene.d.ts",
        imports: [],
        className: "MenuScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/GameScene.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "GameScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
    ],
  }

  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
    withStructuredOutput: vi.fn(() => ({
      invoke: vi.fn(() => Promise.resolve(mockStructuredResponse)),
    })),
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

import { GenerateContractsNode } from "../nodes/generate-contracts.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [
    { name: "BootScene", fileName: "src/scenes/BootScene.ts", description: "Boot", publicMethods: [] },
    { name: "MenuScene", fileName: "src/scenes/MenuScene.ts", description: "Menu", publicMethods: [] },
    { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Game", publicMethods: [] },
  ],
  objects: [],
  typeDefinitions: "export interface GameState { score: number }",
  configConstants: "export const GAME_WIDTH = 800;",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

describe("GenerateContractsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates .d.ts contracts and validates them", async () => {
    const node = new GenerateContractsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
    })

    expect(result.contracts.length).toBeGreaterThan(0)
    expect(result.validation.passed).toBe(true)

    // All contracts are .d.ts files
    for (const contract of result.contracts) {
      expect(contract.path).toMatch(/\.d\.ts$/)
      expect(contract.content.length).toBeGreaterThan(0)
    }

    // validateFn was called with rendered contracts
    expect(validateFn).toHaveBeenCalledTimes(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-contracts.test.ts
```

Expected: FAIL — `Cannot find module '../nodes/generate-contracts.node.js'`

- [ ] **Step 3: Implement the node**

```typescript
// src/nodes/generate-contracts.node.ts

import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { ContractsOutputSchema } from "../contracts/schema.js"
import { renderAllContracts } from "../contracts/renderer.js"
import { buildContractsSystemPrompt, buildContractsHumanPrompt } from "../contracts/prompt.js"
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

export interface GenerateContractsInput {
  design: ProjectDesign
  assets: AssetManifest
}

export interface GenerateContractsOutput {
  contracts: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateContractsDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateContractsNode extends BaseNode<GenerateContractsInput, GenerateContractsOutput> {
  readonly nodeId = "generate-contracts"

  private readonly model: LlmModel
  private readonly deps: GenerateContractsDeps
  private readonly maxAttempts = 3

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateContractsDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateContractsInput): Promise<GenerateContractsOutput> {
    const { design, assets } = input
    const systemPrompt = buildContractsSystemPrompt()
    let lastErrors: ValidationError[] = []

    for (let attempt = 0; attempt < this.maxAttempts; attempt++) {
      this.emitProgress(`인터페이스 계약 생성 중 (시도 ${attempt + 1}/${this.maxAttempts})`, 10 + attempt * 25)

      // 1. LLM 호출 (Zod 구조 + 구문 + 교차 검증 보장)
      const humanPrompt = buildContractsHumanPrompt(design, assets, lastErrors.length > 0 ? lastErrors : undefined)
      const structured = await this.model
        .withStructuredOutput(ContractsOutputSchema)
        .invoke([
          { role: "system", content: systemPrompt },
          { role: "user", content: humanPrompt },
        ])

      // 2. 결정론적 렌더링 (LLM 개입 없음)
      const contracts = renderAllContracts(structured.files)

      this.emitProgress("계약 TSC 검증 중", 60 + attempt * 10)

      // 3. TSC 컴파일 검증
      const errors = await this.deps.validateFn(contracts)
      if (errors.length === 0) {
        this.emitProgress("인터페이스 계약 생성 완료", 100)
        return {
          contracts,
          validation: { passed: true, errors: [], attempt: attempt + 1 },
        }
      }

      lastErrors = errors
      this.emitProgress(`계약 TSC 검증 실패 (${errors.length}개 오류), 재생성 중`, -1)
    }

    // 3회 실패 → craft 전체 실패
    throw new Error(
      `Contract generation failed after ${this.maxAttempts} attempts: ${lastErrors.length} TSC errors remaining`
    )
  }

  protected buildSummary(result: GenerateContractsOutput): NodeCompleteSummary {
    return {
      kind: "generate-contracts",
      fileCount: result.contracts.length,
      passed: result.validation.passed,
    }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-contracts.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-contracts.node.ts src/__tests__/generate-contracts.test.ts
git commit -m "feat(craftity): add generate-contracts node with 3-layer validation"
```

---

## Task 5: Update `NodeCompleteSummary` type

**Files:**
- Modify: `packages/game-studio/shared/src/types/events.ts`

- [ ] **Step 1: Add the new summary kind**

In `packages/game-studio/shared/src/types/events.ts`, add after the `"setup-assets"` line:

```typescript
  | { kind: "generate-contracts"; fileCount: number; passed: boolean }
```

- [ ] **Step 2: Commit**

```bash
git add packages/game-studio/shared/src/types/events.ts
git commit -m "feat(shared): add generate-contracts summary kind"
```

---

## Task 6: Wire `generate-contracts` into graph and update generation nodes

**Files:**
- Modify: `src/graph.ts`
- Modify: `src/nodes/generate-foundations.node.ts`
- Modify: `src/nodes/generate-objects.node.ts`
- Modify: `src/nodes/generate-scenes.node.ts`
- Modify: `src/nodes/generate-entry.node.ts`

- [ ] **Step 1: Update `graph.ts` — add imports, state fields, node registration, and edge**

Add import at top of `src/graph.ts`:

```typescript
import { GenerateContractsNode } from "./nodes/generate-contracts.node.js"
```

Add to `CraftityAnnotation`:

```typescript
  contracts: Annotation<GeneratedFile[]>,
  contractValidation: Annotation<ValidationResult>,
```

Add node instantiation in `buildCraftityGraph`:

```typescript
  const generateContracts = new GenerateContractsNode(emitter, "craftity", llmConfig, deps)
```

Add graph node after `setup-assets`:

```typescript
    .addNode("generate-contracts", async (state: CraftityState) => {
      const result = await generateContracts.execute({
        design: state.design,
        assets: state.assets,
      })
      return {
        contracts: result.contracts,
        contractValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
```

Update edges — replace:

```typescript
    .addEdge("setup-assets", "generate-foundations")
```

With:

```typescript
    .addEdge("setup-assets", "generate-contracts")
    .addEdge("generate-contracts", "generate-foundations")
```

Update `generate-foundations` node handler to pass contracts:

```typescript
    .addNode("generate-foundations", async (state: CraftityState) => {
      const result = await generateFoundations.execute({
        design: state.design,
        assets: state.assets,
        contracts: state.contracts,
      })
```

Do the same for `generate-objects`, `generate-scenes`, `generate-entry` — add `contracts: state.contracts` to each `execute()` call.

- [ ] **Step 2: Update `generate-foundations.node.ts` — accept and inject contracts**

Update the input interface:

```typescript
export interface GenerateFoundationsInput {
  design: ProjectDesign
  assets: AssetManifest
  contracts: GeneratedFile[]
}
```

Update `process()` — prepend contracts to dependencies:

```typescript
  protected async process(input: GenerateFoundationsInput): Promise<GenerateFoundationsOutput> {
    const { design, assets, contracts } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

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

The rest of `process()` remains the same.

- [ ] **Step 3: Update `generate-objects.node.ts` — accept and inject contracts**

Update input interface:

```typescript
export interface GenerateObjectsInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
  contracts: GeneratedFile[]
}
```

Update `process()` — prepend contracts:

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
    ].join("\n\n")
```

Pass `dependencies` to each `generateSingleFile` call instead of `phase1Deps`.

- [ ] **Step 4: Update `generate-scenes.node.ts` — accept and inject contracts**

Update input interface to add `contracts: GeneratedFile[]`.

Update `process()` — prepend contracts to `prevDeps`:

```typescript
    const contractsText = input.contracts
      .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
      .join("\n\n")

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    let accumulatedSceneDeps = [
      "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
      contractsText,
      "=== IMPLEMENTATION REFERENCES ===",
      prevDeps,
    ].join("\n\n")
```

- [ ] **Step 5: Update `generate-entry.node.ts` — accept and inject contracts**

Same pattern: add `contracts: GeneratedFile[]` to input, prepend to dependencies.

- [ ] **Step 6: Commit**

```bash
git add src/graph.ts src/nodes/generate-foundations.node.ts src/nodes/generate-objects.node.ts src/nodes/generate-scenes.node.ts src/nodes/generate-entry.node.ts
git commit -m "feat(craftity): wire generate-contracts into graph, inject contracts into all generation nodes"
```

---

## Task 7: Update tests

**Files:**
- Modify: `src/__tests__/generate-foundations.test.ts`
- Modify: `src/__tests__/generate-objects.test.ts`
- Modify: `src/__tests__/generate-scenes.test.ts`
- Modify: `src/__tests__/generate-entry.test.ts`
- Modify: `src/__tests__/graph.test.ts`

- [ ] **Step 1: Update unit tests — add `contracts: []` to execute inputs**

Each generation node test needs `contracts: []` added to the `execute()` call. For example in `generate-foundations.test.ts`:

```typescript
    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      contracts: [],  // ← add this
    })
```

Do the same for `generate-objects.test.ts` (add `contracts: []`), `generate-scenes.test.ts` (add `contracts: []`), `generate-entry.test.ts` (add `contracts: []`).

- [ ] **Step 2: Update integration test — add withStructuredOutput mock for contracts**

In `src/__tests__/graph.test.ts`, the `mockWithStructuredOutput` needs to handle the contracts node's call. Add a mock contracts response to the structured response cycle:

```typescript
  const mockContractsResponse = {
    files: [
      {
        kind: "declarations",
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState { score: number }",
      },
      {
        kind: "declarations",
        path: "src/config/constants.d.ts",
        imports: [],
        rawDeclarations: "export declare const GAME_WIDTH: number",
      },
      {
        kind: "class",
        path: "src/scenes/GameScene.d.ts",
        imports: [],
        className: "GameScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/BootScene.d.ts",
        imports: [],
        className: "BootScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/MenuScene.d.ts",
        imports: [],
        className: "MenuScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
    ],
  }
```

Add this to the `structuredResponses` array (4th position, after `mockAssetManifest`):

```typescript
  const structuredResponses = [mockParsedPrd, mockProjectDesign, mockAssetManifest, mockContractsResponse]
```

Update the `validateFn` call count expectation — now called 5 times (1 for contracts + 4 for generation phases, but objects is 0 so 1 + 3 = 4):

```typescript
    // validateFn called: 1 (contracts) + 1 (foundations) + 0 (objects, empty) + 1 (scenes) + 1 (entry) = 4
    expect(mockValidateFn).toHaveBeenCalledTimes(4)
```

Also verify contracts-related files exist:

```typescript
    // Contracts were generated (not in final output files, but node completed)
    expect(result.meta.llmCallCount).toBeGreaterThan(0)
```

- [ ] **Step 3: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 4: Commit**

```bash
git add src/__tests__/
git commit -m "test(craftity): update all tests for contracts integration"
```

---

## Task 8: Final verification

- [ ] **Step 1: Run full test suite**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Verify no dangling imports**

```bash
grep -r "generate-contracts" packages/game-studio/craftity-core/src/ --include="*.ts" | grep -v "__tests__" | grep -v "node_modules"
```

Expected: References in `graph.ts`, `index.ts` (if exported), and the node file itself.

- [ ] **Step 3: Check git status and final commit if needed**

```bash
git status
```
