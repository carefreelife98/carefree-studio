# Craftity Modular Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Split the monolithic `generate-files` node into 4 domain-specific nodes with cumulative AST validation and file-level error recovery loops.

**Architecture:** Replace `generate-files` + `ast-validate` (2 graph nodes) with `generate-foundations` + `generate-objects` + `generate-scenes` + `generate-entry` (4 graph nodes). Each node generates files, validates cumulatively (all previous phases + current), and runs an escalating recovery loop (file fix → phase regen → partial result). `AstValidateNode` becomes a utility class reused inside each generation node. The graph changes from 6 nodes to 8 nodes (parse-prd → design-structure → setup-assets → generate-foundations → generate-objects → generate-scenes → generate-entry → finalize).

**Tech Stack:** LangGraph StateGraph, LangChain messages, TypeScript AST validation via `AstValidateDeps.validateFn`, Vitest

**Spec:** `docs/superpowers/specs/2026-04-07-craftity-modular-generation-design.md`

---

## File Structure

### New files to create

| File | Responsibility |
|------|---------------|
| `src/utils/ast-validate.utils.ts` | Validation + LLM fix utility (extracted from `ast-validate.node.ts`) |
| `src/utils/strip-markdown.ts` | Shared `stripMarkdownCodeBlock()` helper |
| `src/nodes/generate-foundations.node.ts` | Phase 1: types + config generation with validation loop |
| `src/nodes/generate-objects.node.ts` | Phase 2: game object classes with cumulative validation |
| `src/nodes/generate-scenes.node.ts` | Phase 3: scene classes (sequential) with cumulative validation |
| `src/nodes/generate-entry.node.ts` | Phase 4: main.ts entry point with full validation |
| `src/__tests__/ast-validate.utils.test.ts` | Unit tests for the validation utility |
| `src/__tests__/generate-foundations.test.ts` | Unit tests for Phase 1 node |
| `src/__tests__/generate-objects.test.ts` | Unit tests for Phase 2 node |
| `src/__tests__/generate-scenes.test.ts` | Unit tests for Phase 3 node |
| `src/__tests__/generate-entry.test.ts` | Unit tests for Phase 4 node |

### Files to modify

| File | Change |
|------|--------|
| `src/graph.ts` | Replace `generate-files` + `ast-validate` with 4 new nodes; update Annotation with phase fields |
| `src/index.ts` | Update exports |
| `src/__tests__/graph.test.ts` | Update smoke test for new graph topology |
| `packages/shared/src/types/events.ts` | Add summary kinds for new nodes, remove `"generate"` and `"ast-validate"` |

### Files to delete

| File | Reason |
|------|--------|
| `src/nodes/generate-files.node.ts` | Replaced by 4 domain nodes |
| `src/nodes/ast-validate.node.ts` | Logic moved to `utils/ast-validate.utils.ts` |

All paths below are relative to `packages/game-studio/craftity-core/`.

---

## Task 1: Extract `stripMarkdownCodeBlock` to shared utility

**Files:**
- Create: `src/utils/strip-markdown.ts`

- [ ] **Step 1: Create the utility file**

```typescript
// src/utils/strip-markdown.ts

/**
 * Strips markdown code block wrappers if the LLM accidentally wraps output.
 * Handles: ```typescript, ```ts, ```js, ```javascript, bare ```
 */
export function stripMarkdownCodeBlock(text: string): string {
  const trimmed = text.trim()
  const fencePattern = /^```(?:typescript|ts|js|javascript)?\n([\s\S]*?)\n?```$/
  const match = trimmed.match(fencePattern)
  return match ? match[1].trim() : trimmed
}
```

- [ ] **Step 2: Commit**

```bash
git add src/utils/strip-markdown.ts
git commit -m "refactor(craftity): extract stripMarkdownCodeBlock to shared utility"
```

---

## Task 2: Extract AST validation utility from `ast-validate.node.ts`

**Files:**
- Create: `src/utils/ast-validate.utils.ts`
- Create: `src/__tests__/ast-validate.utils.test.ts`

- [ ] **Step 1: Write tests for the validation utility**

```typescript
// src/__tests__/ast-validate.utils.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const fixedCode = 'export const fixed = true;'
  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(() => Promise.resolve({ content: fixedCode })),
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

import { validateAndFix } from "../utils/ast-validate.utils.js"
import { createLlmModel } from "../llm/factory.js"
import type { GeneratedFile, ValidationError } from "@carefree-studio/shared"

describe("validateAndFix", () => {
  const llmModel = createLlmModel({ provider: "openai", model: "gpt-4o-mini" })

  it("returns passed=true immediately when no errors", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "export type Foo = string;" },
    ]
    const validateFn = vi.fn((): Promise<ValidationError[]> => Promise.resolve([]))

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 1,
    })

    expect(result.validation.passed).toBe(true)
    expect(result.validation.errors).toHaveLength(0)
    expect(result.files).toEqual(files)
    expect(validateFn).toHaveBeenCalledTimes(1)
  })

  it("attempts file-level fix when validation fails", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "export type Foo = ;" },
    ]
    const error: ValidationError = {
      file: "src/types/index.ts",
      line: 1,
      column: 24,
      message: "Expression expected",
      code: 1109,
    }

    let callCount = 0
    const validateFn = vi.fn((): Promise<ValidationError[]> => {
      callCount++
      // First call returns error, subsequent calls return success
      return Promise.resolve(callCount === 1 ? [error] : [])
    })

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 1,
    })

    expect(result.validation.passed).toBe(true)
    expect(validateFn).toHaveBeenCalledTimes(2)
  })

  it("returns partial result after all retries exhausted", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "bad code" },
    ]
    const error: ValidationError = {
      file: "src/types/index.ts",
      line: 1,
      column: 1,
      message: "Cannot find name 'bad'",
      code: 2304,
    }
    const validateFn = vi.fn((): Promise<ValidationError[]> => Promise.resolve([error]))

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 0,
    })

    expect(result.validation.passed).toBe(false)
    expect(result.validation.errors).toHaveLength(1)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/ast-validate.utils.test.ts
```

Expected: FAIL — `Cannot find module '../utils/ast-validate.utils.js'`

- [ ] **Step 3: Write the validation utility**

```typescript
// src/utils/ast-validate.utils.ts

import { AST_VALIDATE_FIX_PROMPT } from "../prompts/system-prompts.js"
import { stripMarkdownCodeBlock } from "./strip-markdown.js"
import type { LlmModel } from "../llm/factory.js"
import type { GeneratedFile, ValidationError, ValidationResult } from "@carefree-studio/shared"

export interface ValidateAndFixParams {
  /** Files generated in the current phase */
  files: GeneratedFile[]
  /** Files from all previous phases (used as context for validation + fix prompts) */
  allPreviousFiles: GeneratedFile[]
  /** TypeScript validation function (injected dependency) */
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
  /** LLM model for fix attempts */
  model: LlmModel
  /** Max file-level fix attempts per cycle (default 2) */
  maxFileFixAttempts?: number
  /** Max phase-level regeneration attempts (default 1) — not used in utility, caller handles regen */
  maxPhaseRegenAttempts?: number
  /** Optional progress callback */
  onProgress?: (message: string) => void
}

export interface ValidateAndFixResult {
  files: GeneratedFile[]
  validation: ValidationResult
}

/**
 * Validates files cumulatively (allPreviousFiles + current files) and attempts
 * file-level LLM fixes for errors in the current phase's files only.
 */
export async function validateAndFix(params: ValidateAndFixParams): Promise<ValidateAndFixResult> {
  const {
    files: initialFiles,
    allPreviousFiles,
    validateFn,
    model,
    maxFileFixAttempts = 2,
    onProgress,
  } = params

  let currentFiles = [...initialFiles]
  const currentFilePaths = new Set(currentFiles.map((f) => f.path))

  for (let attempt = 0; attempt <= maxFileFixAttempts; attempt++) {
    onProgress?.(`검증 중 (시도 ${attempt + 1}/${maxFileFixAttempts + 1})`)

    // Cumulative validation: all previous phases + current phase
    const allFiles = [...allPreviousFiles, ...currentFiles]
    const errors = await validateFn(allFiles)

    // Only care about errors in current phase files
    const phaseErrors = errors.filter((e) => currentFilePaths.has(e.file))

    if (phaseErrors.length === 0) {
      return {
        files: currentFiles,
        validation: { passed: true, errors: [], attempt: attempt + 1 },
      }
    }

    // Last attempt — return with errors
    if (attempt === maxFileFixAttempts) {
      return {
        files: currentFiles,
        validation: { passed: false, errors: phaseErrors, attempt: attempt + 1 },
      }
    }

    // Fix each file with errors
    onProgress?.(`${phaseErrors.length}개 오류 수정 중 (시도 ${attempt + 1})`)

    const errorFilePaths = [...new Set(phaseErrors.map((e) => e.file))]

    for (const filePath of errorFilePaths) {
      const fileErrors = phaseErrors.filter((e) => e.file === filePath)
      const targetFile = currentFiles.find((f) => f.path === filePath)
      if (!targetFile) continue

      const errorMessages = fileErrors
        .map((e) => `[${e.file}:${e.line}:${e.column}] TS${e.code}: ${e.message}`)
        .join("\n")

      const contextFiles = [...allPreviousFiles, ...currentFiles.filter((f) => f.path !== filePath)]
      const otherFilesStr = contextFiles
        .map((f) => `// === ${f.path} ===\n${f.content}`)
        .join("\n\n")

      const userMessage = [
        `## File to Fix: ${targetFile.path}`,
        "",
        "### Current Source Code",
        "```typescript",
        targetFile.content,
        "```",
        "",
        "### TypeScript Compiler Errors",
        "```",
        errorMessages,
        "```",
        "",
        "### Other Project Files (for context)",
        "```typescript",
        otherFilesStr,
        "```",
      ].join("\n")

      const response = await model.invoke([
        { role: "system", content: AST_VALIDATE_FIX_PROMPT },
        { role: "user", content: userMessage },
      ])

      const rawContent =
        typeof response.content === "string"
          ? response.content
          : Array.isArray(response.content)
            ? response.content
                .filter((c): c is { type: "text"; text: string } =>
                  typeof c === "object" && c !== null && "type" in c && c.type === "text"
                )
                .map((c) => c.text)
                .join("")
            : ""

      const fixedContent = stripMarkdownCodeBlock(rawContent)

      currentFiles = currentFiles.map((f) =>
        f.path === filePath ? { ...f, content: fixedContent } : f
      )
    }
  }

  // Unreachable fallback
  return {
    files: currentFiles,
    validation: {
      passed: false,
      errors: await validateFn([...allPreviousFiles, ...currentFiles]),
      attempt: maxFileFixAttempts + 1,
    },
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/ast-validate.utils.test.ts
```

Expected: 3 tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/ast-validate.utils.ts src/__tests__/ast-validate.utils.test.ts
git commit -m "refactor(craftity): extract validateAndFix utility from ast-validate node"
```

---

## Task 3: Update shared `NodeCompleteSummary` type

**Files:**
- Modify: `packages/game-studio/shared/src/types/events.ts:56-67`

- [ ] **Step 1: Replace summary kinds for the new node structure**

In `packages/game-studio/shared/src/types/events.ts`, replace:

```typescript
  | { kind: "generate"; fileCount: number }
  | { kind: "ast-validate"; passed: boolean; attempt: number; errorCount: number }
```

With:

```typescript
  | { kind: "generate-foundations"; fileCount: number; passed: boolean }
  | { kind: "generate-objects"; fileCount: number; passed: boolean }
  | { kind: "generate-scenes"; fileCount: number; passed: boolean }
  | { kind: "generate-entry"; fileCount: number; passed: boolean }
```

- [ ] **Step 2: Commit**

```bash
git add packages/game-studio/shared/src/types/events.ts
git commit -m "feat(shared): add summary kinds for modular generation nodes"
```

---

## Task 4: Create `generate-foundations` node (Phase 1)

**Files:**
- Create: `src/nodes/generate-foundations.node.ts`
- Create: `src/__tests__/generate-foundations.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-foundations.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export interface GameState { score: number; }'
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

import { GenerateFoundationsNode } from "../nodes/generate-foundations.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ParsedPrd, ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockPrd: ParsedPrd = {
  title: "Test Game",
  overview: "A test",
  coreLoop: "Tap",
  monetization: "Free",
  targetUser: "Casual",
  artStyle: "Pixel",
  techSpec: "Phaser 3",
  kpiMetrics: "DAU",
}

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [],
  typeDefinitions: "export interface GameState { score: number; }",
  configConstants: "export const GAME_WIDTH = 800;",
}

const mockAssets: AssetManifest = {
  palette: ["#1a1a2e"],
  placeholders: [],
}

describe("GenerateFoundationsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates types and config files", async () => {
    const node = new GenerateFoundationsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      prd: mockPrd,
      design: mockDesign,
      assets: mockAssets,
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/types/index.ts")
    expect(result.files.map((f) => f.path)).toContain("src/config/constants.ts")
    expect(result.validation.passed).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-foundations.test.ts
```

Expected: FAIL — `Cannot find module '../nodes/generate-foundations.node.js'`

- [ ] **Step 3: Write the node**

```typescript
// src/nodes/generate-foundations.node.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { stripMarkdownCodeBlock } from "../utils/strip-markdown.js"
import type {
  NodeCompleteSummary,
  NodeEventEmitter,
  LlmConfig,
  ParsedPrd,
  ProjectDesign,
  AssetManifest,
  GeneratedFile,
  ValidationError,
} from "@carefree-studio/shared"

export interface GenerateFoundationsInput {
  prd: ParsedPrd
  design: ProjectDesign
  assets: AssetManifest
}

export interface GenerateFoundationsOutput {
  files: GeneratedFile[]
  validation: import("@carefree-studio/shared").ValidationResult
}

interface GenerateFoundationsDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateFoundationsNode extends BaseNode<GenerateFoundationsInput, GenerateFoundationsOutput> {
  readonly nodeId = "generate-foundations"

  private readonly model: LlmModel
  private readonly deps: GenerateFoundationsDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateFoundationsDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateFoundationsInput): Promise<GenerateFoundationsOutput> {
    const { design, assets } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("Phase 1: 타입 정의 및 상수 파일 생성 중", 10)

    const [typesFile, configFile] = await Promise.all([
      this.generateSingleFile("src/types/index.ts", design.typeDefinitions, "", assetManifestStr, 1),
      this.generateSingleFile("src/config/constants.ts", design.configConstants, "", assetManifestStr, 1),
    ])

    this.emitProgress("Phase 1: 생성 완료, 검증 중", 60)

    const result = await validateAndFix({
      files: [typesFile, configFile],
      allPreviousFiles: [],
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("Phase 1 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateFoundationsOutput): NodeCompleteSummary {
    return {
      kind: "generate-foundations",
      fileCount: result.files.length,
      passed: result.validation.passed,
    }
  }

  private async generateSingleFile(
    filePath: string,
    description: string,
    dependencies: string,
    assetManifest: string,
    phase: number
  ): Promise<GeneratedFile> {
    this.emitProgress(`생성 중: ${filePath}`, -1)

    const systemPrompt = buildGenerateFilePrompt(phase, description, dependencies, assetManifest)
    const response = await this.model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(
        `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
      ),
    ])

    const raw =
      typeof response.content === "string"
        ? response.content
        : Array.isArray(response.content)
          ? response.content
              .filter((block): block is { type: "text"; text: string } => "type" in block && block.type === "text")
              .map((block) => block.text)
              .join("")
          : ""

    return { path: filePath, content: stripMarkdownCodeBlock(raw) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-foundations.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-foundations.node.ts src/__tests__/generate-foundations.test.ts
git commit -m "feat(craftity): add generate-foundations node (Phase 1)"
```

---

## Task 5: Create `generate-objects` node (Phase 2)

**Files:**
- Create: `src/nodes/generate-objects.node.ts`
- Create: `src/__tests__/generate-objects.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-objects.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class Player extends Phaser.GameObjects.Sprite {}'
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

import { GenerateObjectsNode } from "../nodes/generate-objects.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [
    { name: "Player", fileName: "src/objects/Player.ts", description: "Player sprite", publicInterface: "move()" },
    { name: "Enemy", fileName: "src/objects/Enemy.ts", description: "Enemy sprite", publicInterface: "attack()" },
  ],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = {
  palette: ["#1a1a2e"],
  placeholders: [],
}

const foundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateObjectsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates one file per design object", async () => {
    const node = new GenerateObjectsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      foundationFiles,
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/objects/Player.ts")
    expect(result.files.map((f) => f.path)).toContain("src/objects/Enemy.ts")
    expect(result.validation.passed).toBe(true)
  })

  it("returns empty files array when no objects in design", async () => {
    const node = new GenerateObjectsNode(emitter, "craftity", llmConfig, { validateFn })
    const emptyDesign: ProjectDesign = { ...mockDesign, objects: [] }

    const result = await node.execute({
      design: emptyDesign,
      assets: mockAssets,
      foundationFiles,
    })

    expect(result.files).toHaveLength(0)
    expect(result.validation.passed).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-objects.test.ts
```

Expected: FAIL

- [ ] **Step 3: Write the node**

```typescript
// src/nodes/generate-objects.node.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { stripMarkdownCodeBlock } from "../utils/strip-markdown.js"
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

export interface GenerateObjectsInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
}

export interface GenerateObjectsOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateObjectsDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateObjectsNode extends BaseNode<GenerateObjectsInput, GenerateObjectsOutput> {
  readonly nodeId = "generate-objects"

  private readonly model: LlmModel
  private readonly deps: GenerateObjectsDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateObjectsDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateObjectsInput): Promise<GenerateObjectsOutput> {
    const { design, assets, foundationFiles } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    if (design.objects.length === 0) {
      return { files: [], validation: { passed: true, errors: [], attempt: 1 } }
    }

    this.emitProgress("Phase 2: 게임 오브젝트 파일 생성 중", 10)

    const phase1Deps = foundationFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const objectFiles = await Promise.all(
      design.objects.map((obj) =>
        this.generateSingleFile(
          `src/objects/${obj.name}.ts`,
          obj.description,
          phase1Deps,
          assetManifestStr,
          2
        )
      )
    )

    this.emitProgress("Phase 2: 생성 완료, 검증 중", 60)

    const result = await validateAndFix({
      files: objectFiles,
      allPreviousFiles: foundationFiles,
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("Phase 2 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateObjectsOutput): NodeCompleteSummary {
    return {
      kind: "generate-objects",
      fileCount: result.files.length,
      passed: result.validation.passed,
    }
  }

  private async generateSingleFile(
    filePath: string,
    description: string,
    dependencies: string,
    assetManifest: string,
    phase: number
  ): Promise<GeneratedFile> {
    this.emitProgress(`생성 중: ${filePath}`, -1)

    const systemPrompt = buildGenerateFilePrompt(phase, description, dependencies, assetManifest)
    const response = await this.model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(
        `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
      ),
    ])

    const raw =
      typeof response.content === "string"
        ? response.content
        : Array.isArray(response.content)
          ? response.content
              .filter((block): block is { type: "text"; text: string } => "type" in block && block.type === "text")
              .map((block) => block.text)
              .join("")
          : ""

    return { path: filePath, content: stripMarkdownCodeBlock(raw) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-objects.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-objects.node.ts src/__tests__/generate-objects.test.ts
git commit -m "feat(craftity): add generate-objects node (Phase 2)"
```

---

## Task 6: Create `generate-scenes` node (Phase 3)

**Files:**
- Create: `src/nodes/generate-scenes.node.ts`
- Create: `src/__tests__/generate-scenes.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-scenes.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class TestScene extends Phaser.Scene { create() {} }'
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

import { GenerateScenesNode } from "../nodes/generate-scenes.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ParsedPrd, ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockPrd: ParsedPrd = {
  title: "Test Game",
  overview: "A test",
  coreLoop: "Tap to score",
  monetization: "Free",
  targetUser: "Casual",
  artStyle: "Pixel",
  techSpec: "Phaser 3",
  kpiMetrics: "DAU",
}

const mockDesign: ProjectDesign = {
  scenes: [
    { name: "BootScene", fileName: "src/scenes/BootScene.ts", description: "Boot", publicMethods: [] },
    { name: "MenuScene", fileName: "src/scenes/MenuScene.ts", description: "Menu", publicMethods: [] },
    { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Game", publicMethods: [] },
    { name: "ResultScene", fileName: "src/scenes/ResultScene.ts", description: "Results", publicMethods: [] },
  ],
  objects: [],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

const previousFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateScenesNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates 3 fixed scenes + additional scenes sequentially", async () => {
    const node = new GenerateScenesNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      prd: mockPrd,
      design: mockDesign,
      assets: mockAssets,
      previousFiles,
    })

    // 3 fixed (Boot, Menu, Game) + 1 additional (ResultScene)
    expect(result.files).toHaveLength(4)
    const paths = result.files.map((f) => f.path)
    expect(paths).toContain("src/scenes/BootScene.ts")
    expect(paths).toContain("src/scenes/MenuScene.ts")
    expect(paths).toContain("src/scenes/GameScene.ts")
    expect(paths).toContain("src/scenes/ResultScene.ts")
    expect(result.validation.passed).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-scenes.test.ts
```

Expected: FAIL

- [ ] **Step 3: Write the node**

```typescript
// src/nodes/generate-scenes.node.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { stripMarkdownCodeBlock } from "../utils/strip-markdown.js"
import type {
  NodeCompleteSummary,
  NodeEventEmitter,
  LlmConfig,
  ParsedPrd,
  ProjectDesign,
  AssetManifest,
  GeneratedFile,
  ValidationError,
  ValidationResult,
} from "@carefree-studio/shared"

export interface GenerateScenesInput {
  prd: ParsedPrd
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects) */
  previousFiles: GeneratedFile[]
}

export interface GenerateScenesOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateScenesDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateScenesNode extends BaseNode<GenerateScenesInput, GenerateScenesOutput> {
  readonly nodeId = "generate-scenes"

  private readonly model: LlmModel
  private readonly deps: GenerateScenesDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateScenesDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateScenesInput): Promise<GenerateScenesOutput> {
    const { prd, design, assets, previousFiles } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("Phase 3: 씬 파일 순차 생성 중", 5)

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const sceneFiles: GeneratedFile[] = []
    let accumulatedSceneDeps = prevDeps

    // Fixed scenes: Boot → Menu → Game (sequential — each depends on previous)
    const bootFile = await this.generateSingleFile(
      "src/scenes/BootScene.ts",
      "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(bootFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/BootScene.ts ===\n${bootFile.content}`
    this.emitProgress("Phase 3: BootScene 생성됨", 20)

    const menuFile = await this.generateSingleFile(
      "src/scenes/MenuScene.ts",
      "MenuScene: 타이틀과 시작 버튼을 표시하는 메뉴 씬. 버튼 클릭 시 GameScene으로 전환한다.",
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(menuFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/MenuScene.ts ===\n${menuFile.content}`
    this.emitProgress("Phase 3: MenuScene 생성됨", 35)

    const gameSceneDescription = [
      "GameScene: 핵심 게임플레이 씬.",
      `코어 루프: ${prd.coreLoop}`,
      `수익화: ${prd.monetization}`,
      `KPI 지표: ${prd.kpiMetrics}`,
      "게임 종료 시 MenuScene 또는 다음 씬으로 전환한다.",
    ].join("\n")

    const gameFile = await this.generateSingleFile(
      "src/scenes/GameScene.ts",
      gameSceneDescription,
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(gameFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/GameScene.ts ===\n${gameFile.content}`
    this.emitProgress("Phase 3: GameScene 생성됨", 50)

    // Additional scenes from design (excluding the three fixed ones)
    const fixedSceneNames = new Set(["BootScene", "MenuScene", "GameScene"])
    const additionalScenes = design.scenes.filter((s) => !fixedSceneNames.has(s.name))

    for (let i = 0; i < additionalScenes.length; i++) {
      const scene = additionalScenes[i]
      const file = await this.generateSingleFile(
        `src/scenes/${scene.name}.ts`,
        scene.description,
        accumulatedSceneDeps,
        assetManifestStr,
        3
      )
      sceneFiles.push(file)
      accumulatedSceneDeps += `\n\n=== src/scenes/${scene.name}.ts ===\n${file.content}`
      const progress = 50 + Math.round(((i + 1) / additionalScenes.length) * 20)
      this.emitProgress(`Phase 3: ${scene.name} 생성됨`, progress)
    }

    this.emitProgress("Phase 3: 생성 완료, 검증 중", 75)

    const result = await validateAndFix({
      files: sceneFiles,
      allPreviousFiles: previousFiles,
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("Phase 3 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateScenesOutput): NodeCompleteSummary {
    return {
      kind: "generate-scenes",
      fileCount: result.files.length,
      passed: result.validation.passed,
    }
  }

  private async generateSingleFile(
    filePath: string,
    description: string,
    dependencies: string,
    assetManifest: string,
    phase: number
  ): Promise<GeneratedFile> {
    this.emitProgress(`생성 중: ${filePath}`, -1)

    const systemPrompt = buildGenerateFilePrompt(phase, description, dependencies, assetManifest)
    const response = await this.model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(
        `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
      ),
    ])

    const raw =
      typeof response.content === "string"
        ? response.content
        : Array.isArray(response.content)
          ? response.content
              .filter((block): block is { type: "text"; text: string } => "type" in block && block.type === "text")
              .map((block) => block.text)
              .join("")
          : ""

    return { path: filePath, content: stripMarkdownCodeBlock(raw) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-scenes.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-scenes.node.ts src/__tests__/generate-scenes.test.ts
git commit -m "feat(craftity): add generate-scenes node (Phase 3)"
```

---

## Task 7: Create `generate-entry` node (Phase 4)

**Files:**
- Create: `src/nodes/generate-entry.node.ts`
- Create: `src/__tests__/generate-entry.test.ts`

- [ ] **Step 1: Write failing test**

```typescript
// src/__tests__/generate-entry.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'import Phaser from "phaser"; const game = new Phaser.Game({});'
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

import { GenerateEntryNode } from "../nodes/generate-entry.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [
    { name: "BootScene", fileName: "src/scenes/BootScene.ts", description: "Boot", publicMethods: [] },
    { name: "MenuScene", fileName: "src/scenes/MenuScene.ts", description: "Menu", publicMethods: [] },
    { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Game", publicMethods: [] },
  ],
  objects: [],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e", "#4488ff"], placeholders: [] }

const previousFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
  { path: "src/scenes/BootScene.ts", content: "export class BootScene extends Phaser.Scene {}" },
  { path: "src/scenes/MenuScene.ts", content: "export class MenuScene extends Phaser.Scene {}" },
  { path: "src/scenes/GameScene.ts", content: "export class GameScene extends Phaser.Scene {}" },
]

describe("GenerateEntryNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates src/main.ts", async () => {
    const node = new GenerateEntryNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      previousFiles,
    })

    expect(result.files).toHaveLength(1)
    expect(result.files[0].path).toBe("src/main.ts")
    expect(result.validation.passed).toBe(true)
  })
})
```

- [ ] **Step 2: Run test to verify it fails**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-entry.test.ts
```

Expected: FAIL

- [ ] **Step 3: Write the node**

```typescript
// src/nodes/generate-entry.node.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { stripMarkdownCodeBlock } from "../utils/strip-markdown.js"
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

export interface GenerateEntryInput {
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects + scenes) */
  previousFiles: GeneratedFile[]
}

export interface GenerateEntryOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateEntryDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateEntryNode extends BaseNode<GenerateEntryInput, GenerateEntryOutput> {
  readonly nodeId = "generate-entry"

  private readonly model: LlmModel
  private readonly deps: GenerateEntryDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateEntryDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateEntryInput): Promise<GenerateEntryOutput> {
    const { design, assets, previousFiles } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("Phase 4: main.ts 생성 중", 10)

    const allSceneNames = design.scenes.map((s) => s.name)
    const mainDescription = [
      "src/main.ts: Phaser.Game 진입점 파일.",
      "Phaser.Game 인스턴스를 생성하고 아래 설정을 사용한다:",
      "  - type: Phaser.AUTO",
      "  - width: 800, height: 600",
      "  - physics: { default: 'arcade', arcade: { gravity: { y: 0 }, debug: false } }",
      `  - scene: [${allSceneNames.join(", ")}]`,
      "  - parent: 'game-container' (선택적)",
      "  - backgroundColor: 팔레트의 background 색상",
      "모든 씬을 import하여 scene 배열에 등록해야 한다.",
    ].join("\n")

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const mainFile = await this.generateSingleFile(
      "src/main.ts",
      mainDescription,
      prevDeps,
      assetManifestStr,
      4
    )

    this.emitProgress("Phase 4: 생성 완료, 검증 중", 60)

    const result = await validateAndFix({
      files: [mainFile],
      allPreviousFiles: previousFiles,
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("Phase 4 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateEntryOutput): NodeCompleteSummary {
    return {
      kind: "generate-entry",
      fileCount: result.files.length,
      passed: result.validation.passed,
    }
  }

  private async generateSingleFile(
    filePath: string,
    description: string,
    dependencies: string,
    assetManifest: string,
    phase: number
  ): Promise<GeneratedFile> {
    this.emitProgress(`생성 중: ${filePath}`, -1)

    const systemPrompt = buildGenerateFilePrompt(phase, description, dependencies, assetManifest)
    const response = await this.model.invoke([
      new SystemMessage(systemPrompt),
      new HumanMessage(
        `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
      ),
    ])

    const raw =
      typeof response.content === "string"
        ? response.content
        : Array.isArray(response.content)
          ? response.content
              .filter((block): block is { type: "text"; text: string } => "type" in block && block.type === "text")
              .map((block) => block.text)
              .join("")
          : ""

    return { path: filePath, content: stripMarkdownCodeBlock(raw) }
  }
}
```

- [ ] **Step 4: Run test to verify it passes**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/generate-entry.test.ts
```

Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add src/nodes/generate-entry.node.ts src/__tests__/generate-entry.test.ts
git commit -m "feat(craftity): add generate-entry node (Phase 4)"
```

---

## Task 8: Rewire the graph

**Files:**
- Modify: `src/graph.ts` (full rewrite)

- [ ] **Step 1: Rewrite graph.ts with new node topology**

Replace the entire content of `src/graph.ts`:

```typescript
// packages/craftity-core/src/graph.ts

import { StateGraph, Annotation, START, END } from "@langchain/langgraph"
import type {
  NodeEventEmitter,
  LlmConfig,
  CraftityRequest,
  ParsedPrd,
  ProjectDesign,
  AssetManifest,
  GeneratedFile,
  ValidationResult,
  CraftityResult,
} from "@carefree-studio/shared"
import { ParsePrdNode } from "./nodes/parse-prd.node.js"
import { DesignStructureNode } from "./nodes/design-structure.node.js"
import { SetupAssetsNode } from "./nodes/setup-assets.node.js"
import { GenerateFoundationsNode } from "./nodes/generate-foundations.node.js"
import { GenerateObjectsNode } from "./nodes/generate-objects.node.js"
import { GenerateScenesNode } from "./nodes/generate-scenes.node.js"
import { GenerateEntryNode } from "./nodes/generate-entry.node.js"
import { FinalizeNode } from "./nodes/finalize.node.js"
import type { GeneratedFile, ValidationError } from "@carefree-studio/shared"

interface CraftityGraphDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

const DEFAULT_CRAFTITY_LLM_CONFIG: LlmConfig = {
  provider: "openai",
  model: "gpt-4.1",
}

const CraftityAnnotation = Annotation.Root({
  // Input
  request: Annotation<CraftityRequest>,
  // Phase outputs
  parsedPrd: Annotation<ParsedPrd>,
  design: Annotation<ProjectDesign>,
  assets: Annotation<AssetManifest>,
  foundationFiles: Annotation<GeneratedFile[]>,
  foundationValidation: Annotation<ValidationResult>,
  objectFiles: Annotation<GeneratedFile[]>,
  objectValidation: Annotation<ValidationResult>,
  sceneFiles: Annotation<GeneratedFile[]>,
  sceneValidation: Annotation<ValidationResult>,
  entryFiles: Annotation<GeneratedFile[]>,
  entryValidation: Annotation<ValidationResult>,
  result: Annotation<CraftityResult>,
  // Meta
  llmCallCount: Annotation<number>,
  startTimeMs: Annotation<number>,
})

type CraftityState = typeof CraftityAnnotation.State

export function buildCraftityGraph(
  emitter: NodeEventEmitter,
  deps: CraftityGraphDeps,
  llmConfig: LlmConfig = DEFAULT_CRAFTITY_LLM_CONFIG
) {
  const parsePrd = new ParsePrdNode(emitter, "craftity", llmConfig)
  const designStructure = new DesignStructureNode(emitter, "craftity", llmConfig)
  const setupAssets = new SetupAssetsNode(emitter, "craftity", llmConfig)
  const generateFoundations = new GenerateFoundationsNode(emitter, "craftity", llmConfig, deps)
  const generateObjects = new GenerateObjectsNode(emitter, "craftity", llmConfig, deps)
  const generateScenes = new GenerateScenesNode(emitter, "craftity", llmConfig, deps)
  const generateEntry = new GenerateEntryNode(emitter, "craftity", llmConfig, deps)
  const finalize = new FinalizeNode(emitter, "craftity")

  const graph = new StateGraph(CraftityAnnotation)
    .addNode("parse-prd", async (state: CraftityState) => {
      const result = await parsePrd.execute(state.request.prdMarkdown)
      return {
        parsedPrd: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("design-structure", async (state: CraftityState) => {
      const result = await designStructure.execute(state.parsedPrd)
      return {
        design: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("setup-assets", async (state: CraftityState) => {
      const result = await setupAssets.execute(state.parsedPrd)
      return {
        assets: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-foundations", async (state: CraftityState) => {
      const result = await generateFoundations.execute({
        prd: state.parsedPrd,
        design: state.design,
        assets: state.assets,
      })
      return {
        foundationFiles: result.files,
        foundationValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-objects", async (state: CraftityState) => {
      const result = await generateObjects.execute({
        design: state.design,
        assets: state.assets,
        foundationFiles: state.foundationFiles,
      })
      return {
        objectFiles: result.files,
        objectValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-scenes", async (state: CraftityState) => {
      const result = await generateScenes.execute({
        prd: state.parsedPrd,
        design: state.design,
        assets: state.assets,
        previousFiles: [...state.foundationFiles, ...state.objectFiles],
      })
      return {
        sceneFiles: result.files,
        sceneValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-entry", async (state: CraftityState) => {
      const result = await generateEntry.execute({
        design: state.design,
        assets: state.assets,
        previousFiles: [
          ...state.foundationFiles,
          ...state.objectFiles,
          ...state.sceneFiles,
        ],
      })
      return {
        entryFiles: result.files,
        entryValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("finalize", async (state: CraftityState) => {
      const executionTimeMs = Date.now() - (state.startTimeMs ?? Date.now())
      const allFiles = [
        ...state.foundationFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
        ...state.entryFiles,
      ]
      // Use the last phase's validation as the overall validation
      const validation = state.entryValidation
      const result = await finalize.execute({
        files: allFiles,
        assets: state.assets,
        design: state.design,
        validation,
        gameTitle: state.parsedPrd.title,
        llmProvider: state.request.llm?.provider ?? llmConfig.provider,
        executionTimeMs,
        llmCallCount: state.llmCallCount ?? 0,
      })
      return { result }
    })
    .addEdge(START, "parse-prd")
    .addEdge("parse-prd", "design-structure")
    .addEdge("design-structure", "setup-assets")
    .addEdge("setup-assets", "generate-foundations")
    .addEdge("generate-foundations", "generate-objects")
    .addEdge("generate-objects", "generate-scenes")
    .addEdge("generate-scenes", "generate-entry")
    .addEdge("generate-entry", "finalize")
    .addEdge("finalize", END)

  return graph.compile()
}
```

- [ ] **Step 2: Commit**

```bash
git add src/graph.ts
git commit -m "refactor(craftity): rewire graph with 4 modular generation nodes"
```

---

## Task 9: Update `index.ts` exports and `CraftityDeps`

**Files:**
- Modify: `src/index.ts`

- [ ] **Step 1: Update index.ts**

Replace the entire content of `src/index.ts`:

```typescript
// packages/craftity-core/src/index.ts

export { createNoopEmitter, createCollectingEmitter } from "./events/emitter.js"
export { createLlmModel } from "./llm/factory.js"
export { logger } from "./logger.js"
export { withRetry } from "./retry.js"
export { buildCraftityGraph } from "./graph.js"
export { validateAndFix } from "./utils/ast-validate.utils.js"

import type { GeneratedFile, ValidationError } from "@carefree-studio/shared"
import type { NodeEventEmitter } from "@carefree-studio/shared"
import { createNoopEmitter } from "./events/emitter.js"
import { buildCraftityGraph } from "./graph.js"
import type { CraftityRequest, CraftityResult } from "@carefree-studio/shared"

export interface CraftityDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export async function craft(
  request: CraftityRequest,
  deps: CraftityGraphDeps,
  emitter: NodeEventEmitter = createNoopEmitter(),
): Promise<CraftityResult> {
  const llmConfig = request.llm ?? { provider: "openai", model: "gpt-4.1" }

  const graph = buildCraftityGraph(emitter, deps, llmConfig)

  const finalState = await graph.invoke({
    request,
    llmCallCount: 0,
    startTimeMs: Date.now(),
  })

  return finalState.result
}
```

- [ ] **Step 2: Commit**

```bash
git add src/index.ts
git commit -m "refactor(craftity): update index exports for modular generation"
```

---

## Task 10: Delete old nodes

**Files:**
- Delete: `src/nodes/generate-files.node.ts`
- Delete: `src/nodes/ast-validate.node.ts`

- [ ] **Step 1: Delete the files**

```bash
git rm src/nodes/generate-files.node.ts src/nodes/ast-validate.node.ts
```

- [ ] **Step 2: Commit**

```bash
git commit -m "refactor(craftity): remove monolithic generate-files and ast-validate nodes"
```

---

## Task 11: Update integration test

**Files:**
- Modify: `src/__tests__/graph.test.ts`

- [ ] **Step 1: Update the smoke test for new graph topology**

Replace the entire content of `src/__tests__/graph.test.ts`:

```typescript
// packages/craftity-core/src/__tests__/graph.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

// ── Mock @langchain/openai BEFORE importing anything that uses it ─────────────
vi.mock("@langchain/openai", () => {
  const mockParsedPrd = {
    title: "Test Game",
    overview: "A simple test game",
    coreLoop: "Tap to score points",
    monetization: "Free-to-play",
    targetUser: "Casual gamers",
    artStyle: "Pixel art",
    techSpec: "Phaser 3, TypeScript",
    kpiMetrics: "DAU, retention",
  }

  const mockProjectDesign = {
    scenes: [
      { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Main gameplay", publicMethods: ["start"] },
    ],
    objects: [],
    typeDefinitions: "export interface GameState { score: number }",
    configConstants: "export const GAME_WIDTH = 800;",
  }

  const mockAssetManifest = {
    palette: ["#1a1a2e", "#4488ff"],
    placeholders: [
      { name: "playerSprite", shape: "rectangle" as const, color: "#4488ff", width: 32, height: 32, role: "player" },
    ],
  }

  const mockGeneratedCode = "export const placeholder = true;"

  let structuredCallIndex = 0
  const structuredResponses = [mockParsedPrd, mockProjectDesign, mockAssetManifest]

  const mockWithStructuredOutput = vi.fn(() => ({
    invoke: vi.fn(() => {
      const response = structuredResponses[structuredCallIndex % structuredResponses.length]
      structuredCallIndex++
      return Promise.resolve(response)
    }),
  }))

  const mockInvoke = vi.fn(() =>
    Promise.resolve({ content: mockGeneratedCode })
  )

  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: mockInvoke,
    withStructuredOutput: mockWithStructuredOutput,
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

import { craft } from "../index.js"
import type { GeneratedFile, ValidationError } from "@carefree-studio/shared"

describe("craft() — integration smoke test", () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("returns a CraftityResult with files, passing validation, and template files", async () => {
    const mockValidateFn = vi.fn(
      (_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([])
    )

    const result = await craft(
      {
        prdMarkdown: "# Test Game\n\nA simple tap game for testing.",
        llm: { provider: "openai", model: "gpt-4o-mini" },
      },
      { validateFn: mockValidateFn }
    )

    expect(result).toBeDefined()
    expect(result.gameId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)
    expect(result.versionId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/)

    expect(Array.isArray(result.files)).toBe(true)
    expect(result.files.length).toBeGreaterThan(0)

    const filePaths = result.files.map((f) => f.path)
    expect(filePaths).toContain("package.json")
    expect(filePaths).toContain("tsconfig.json")
    expect(filePaths).toContain("vite.config.ts")
    expect(filePaths).toContain("index.html")
    expect(filePaths).toContain("src/types/index.ts")
    expect(filePaths).toContain("src/config/constants.ts")
    expect(filePaths).toContain("src/main.ts")

    expect(result.validation.passed).toBe(true)

    expect(result.meta).toBeDefined()
    expect(result.meta.llmProvider).toBe("openai")
    expect(result.meta.llmCallCount).toBeGreaterThan(0)

    // validateFn is called 4 times (once per generation phase)
    expect(mockValidateFn).toHaveBeenCalledTimes(4)
  })
})
```

- [ ] **Step 2: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 3: Commit**

```bash
git add src/__tests__/graph.test.ts
git commit -m "test(craftity): update integration test for modular generation graph"
```

---

## Task 12: Final verification

- [ ] **Step 1: Run full test suite**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Verify no TypeScript errors**

```bash
cd packages/game-studio/craftity-core && npx tsc --noEmit
```

Expected: No errors

- [ ] **Step 3: Verify no dangling imports to deleted files**

```bash
grep -r "generate-files.node" packages/game-studio/craftity-core/src/ --include="*.ts"
grep -r "ast-validate.node" packages/game-studio/craftity-core/src/ --include="*.ts"
```

Expected: No matches (both files deleted)

- [ ] **Step 4: Final commit if any cleanup needed**

```bash
git status
```
