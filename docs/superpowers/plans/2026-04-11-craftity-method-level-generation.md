# Craftity Method-Level Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Generate scene files method-by-method via individual LLM calls, eliminating truncation by keeping each call under 200 lines.

**Architecture:** Add `generateFileByMethods` function that takes a scaffold and method list, calls LLM sequentially per method (with accumulated context), parses responses into fields/body/helpers sections, and assembles the final file by inserting results into the scaffold. Only scene files use this; others continue using `generateSingleFile`.

**Tech Stack:** TypeScript, LangChain, Vitest

**Spec:** `docs/superpowers/specs/2026-04-11-craftity-method-level-generation-design.md`

---

## File Structure

### New files

| File | Responsibility |
|------|---------------|
| `src/utils/method-generator.ts` | `generateFileByMethods` + `parseMethodResponse` + `assembleFile` |
| `src/__tests__/method-generator.test.ts` | Unit tests for parsing and assembly |

### Modified files

| File | Change |
|------|--------|
| `src/nodes/generate-scenes.node.ts` | Use `generateFileByMethods` for scene files with scaffolds |

All paths relative to `packages/game-studio/craftity-core/`.

---

## Task 1: Create method response parser and file assembler

**Files:**
- Create: `src/utils/method-generator.ts`
- Create: `src/__tests__/method-generator.test.ts`

- [ ] **Step 1: Write failing tests for parsing and assembly**

```typescript
// src/__tests__/method-generator.test.ts

import { describe, it, expect } from "vitest"
import { parseMethodResponse, assembleFile } from "../utils/method-generator.js"

describe("parseMethodResponse", () => {
  it("parses response with all three sections", () => {
    const raw = `// --- FIELDS ---
private player!: Player;
private battleStarted: boolean = false;

// --- METHOD ---
create(): void {
  this.player = new Player(this, 100, 200);
  this.battleStarted = false;
}

// --- HELPERS ---
private setupColliders(): void {
  this.physics.add.collider(this.player, this.platforms);
}`

    const result = parseMethodResponse(raw, "create")
    expect(result.methodName).toBe("create")
    expect(result.fields).toHaveLength(2)
    expect(result.fields[0]).toContain("private player!: Player")
    expect(result.fields[1]).toContain("private battleStarted")
    expect(result.methodBody).toContain("create(): void {")
    expect(result.methodBody).toContain("this.player = new Player")
    expect(result.helpers).toHaveLength(1)
    expect(result.helpers[0]).toContain("private setupColliders")
  })

  it("parses response with method only (no fields, no helpers)", () => {
    const raw = `// --- METHOD ---
preload(): void {
  // nothing to preload
}`

    const result = parseMethodResponse(raw, "preload")
    expect(result.methodName).toBe("preload")
    expect(result.fields).toHaveLength(0)
    expect(result.methodBody).toContain("preload(): void")
    expect(result.helpers).toHaveLength(0)
  })

  it("treats entire response as method body when no section markers present", () => {
    const raw = `update(time: number, delta: number): void {
  if (!this.battleStarted) return;
  this.battleService.tick(delta);
}`

    const result = parseMethodResponse(raw, "update")
    expect(result.methodBody).toContain("update(time: number, delta: number): void")
    expect(result.fields).toHaveLength(0)
    expect(result.helpers).toHaveLength(0)
  })

  it("parses multiple helpers", () => {
    const raw = `// --- METHOD ---
create(): void {
  this.setupUI();
  this.setupPhysics();
}

// --- HELPERS ---
private setupUI(): void {
  this.add.text(100, 100, 'Hello');
}

private setupPhysics(): void {
  this.physics.add.collider(this.a, this.b);
}`

    const result = parseMethodResponse(raw, "create")
    expect(result.helpers).toHaveLength(2)
    expect(result.helpers[0]).toContain("setupUI")
    expect(result.helpers[1]).toContain("setupPhysics")
  })
})

describe("assembleFile", () => {
  const scaffold = `import Phaser from 'phaser';
import { BattleService } from '../services/BattleService.js';

export class GameScene extends Phaser.Scene {
  private readonly battleService: BattleService = new BattleService();

  constructor() {
    super({ key: 'GameScene' });
  }

  preload(): void {
    // TODO: implement
  }

  create(): void {
    // TODO: implement
  }

  update(time: number, delta: number): void {
    // TODO: implement
  }
}`

  it("replaces TODO methods with implementations", () => {
    const results = [
      {
        methodName: "preload",
        fields: [],
        methodBody: "  preload(): void {\n    // empty\n  }",
        helpers: [],
      },
      {
        methodName: "create",
        fields: ["  private player!: Phaser.GameObjects.Sprite;"],
        methodBody: "  create(): void {\n    this.player = this.add.sprite(100, 100, 'hero');\n  }",
        helpers: [],
      },
      {
        methodName: "update",
        fields: [],
        methodBody: "  update(time: number, delta: number): void {\n    this.player.x += 1;\n  }",
        helpers: ["  private resetPlayer(): void {\n    this.player.setPosition(0, 0);\n  }"],
      },
    ]

    const assembled = assembleFile(scaffold, results)

    // Fields inserted
    expect(assembled).toContain("private player!: Phaser.GameObjects.Sprite")

    // Methods replaced
    expect(assembled).not.toContain("// TODO: implement")
    expect(assembled).toContain("this.player = this.add.sprite(100, 100, 'hero')")
    expect(assembled).toContain("this.player.x += 1")

    // Helpers inserted before closing brace
    expect(assembled).toContain("private resetPlayer(): void")

    // Structure preserved
    expect(assembled).toContain("import Phaser from 'phaser'")
    expect(assembled).toContain("export class GameScene extends Phaser.Scene {")
    expect(assembled).toContain("private readonly battleService: BattleService = new BattleService()")
  })

  it("handles empty results gracefully", () => {
    const assembled = assembleFile(scaffold, [])
    // Original scaffold preserved (with TODOs still in place)
    expect(assembled).toContain("// TODO: implement")
  })
})
```

- [ ] **Step 2: Run tests to verify they fail**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/method-generator.test.ts
```

Expected: FAIL — `Cannot find module '../utils/method-generator.js'`

- [ ] **Step 3: Implement parser and assembler**

```typescript
// src/utils/method-generator.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { stripMarkdownCodeBlock, stripNonCodePreamble } from "./strip-markdown.js"
import { extractTextContent } from "./generate-file.utils.js"
import { buildDependencies } from "./prompt-context.js"
import { logger } from "../logger.js"
import type { LlmModel } from "../llm/factory.js"
import type { GeneratedFile } from "@carefree-studio/shared"

// ── Types ──

export interface MethodResult {
  methodName: string
  fields: string[]
  methodBody: string
  helpers: string[]
}

interface MethodSpec {
  name: string
  params: string
  returnType: string
}

// ── Parser ──

/**
 * Parses LLM response into fields, method body, and helpers.
 * Expects optional section markers: // --- FIELDS ---, // --- METHOD ---, // --- HELPERS ---
 * If no markers, treats entire response as method body.
 */
export function parseMethodResponse(raw: string, methodName: string): MethodResult {
  const cleaned = stripNonCodePreamble(stripMarkdownCodeBlock(raw)).trim()

  const fieldsMarker = "// --- FIELDS ---"
  const methodMarker = "// --- METHOD ---"
  const helpersMarker = "// --- HELPERS ---"

  const hasMarkers = cleaned.includes(methodMarker)

  if (!hasMarkers) {
    return { methodName, fields: [], methodBody: cleaned, helpers: [] }
  }

  // Extract sections by marker positions
  const fieldsStart = cleaned.indexOf(fieldsMarker)
  const methodStart = cleaned.indexOf(methodMarker)
  const helpersStart = cleaned.indexOf(helpersMarker)

  // Fields section
  const fields: string[] = []
  if (fieldsStart !== -1) {
    const fieldsEnd = methodStart !== -1 ? methodStart : helpersStart !== -1 ? helpersStart : cleaned.length
    const fieldsContent = cleaned.slice(fieldsStart + fieldsMarker.length, fieldsEnd).trim()
    if (fieldsContent) {
      fields.push(...fieldsContent.split("\n").map((l) => l.trimEnd()).filter((l) => l.length > 0))
    }
  }

  // Method section
  let methodBody = ""
  if (methodStart !== -1) {
    const methodEnd = helpersStart !== -1 ? helpersStart : cleaned.length
    methodBody = cleaned.slice(methodStart + methodMarker.length, methodEnd).trim()
  }

  // Helpers section
  const helpers: string[] = []
  if (helpersStart !== -1) {
    const helpersContent = cleaned.slice(helpersStart + helpersMarker.length).trim()
    if (helpersContent) {
      // Split by "private " at the start of a line to separate multiple helpers
      const helperBlocks = helpersContent.split(/\n(?=\s*private\s)/).filter((b) => b.trim().length > 0)
      helpers.push(...helperBlocks)
    }
  }

  return { methodName, fields, methodBody, helpers }
}

// ── Assembler ──

/**
 * Assembles the final file by inserting method results into the scaffold.
 */
export function assembleFile(scaffold: string, results: MethodResult[]): string {
  let code = scaffold

  // 1. Collect all fields and insert after the last service instance line
  const allFields = results.flatMap((r) => r.fields).filter((f) => f.trim().length > 0)
  if (allFields.length > 0) {
    const fieldsBlock = allFields.map((f) => f.startsWith("  ") ? f : `  ${f}`).join("\n")
    // Find the constructor or first method to insert fields before it
    const constructorMatch = code.match(/^(\s*constructor\s*\()/m)
    const firstMethodMatch = code.match(/^(\s*(?:preload|create|update)\s*\()/m)
    const insertPoint = constructorMatch ?? firstMethodMatch
    if (insertPoint?.index != null) {
      code = code.slice(0, insertPoint.index) + fieldsBlock + "\n\n" + code.slice(insertPoint.index)
    }
  }

  // 2. Replace each TODO method with the actual implementation
  for (const result of results) {
    if (!result.methodBody) continue
    // Match the TODO stub: methodName(...): returnType {\n    // TODO: implement\n  }
    const todoPattern = new RegExp(
      `(\\s*)${result.methodName}\\s*\\([^)]*\\)\\s*:\\s*\\w+\\s*\\{[\\s\\S]*?// TODO: implement[\\s\\S]*?\\}`,
      "m"
    )
    const match = code.match(todoPattern)
    if (match) {
      const indent = match[1] || "  "
      const indentedBody = result.methodBody
        .split("\n")
        .map((line) => (line.trim().length === 0 ? "" : line.startsWith(indent) ? line : `${indent}${line}`))
        .join("\n")
      code = code.replace(match[0], indentedBody)
    }
  }

  // 3. Insert all helpers before the closing brace of the class
  const allHelpers = results.flatMap((r) => r.helpers).filter((h) => h.trim().length > 0)
  if (allHelpers.length > 0) {
    const helpersBlock = allHelpers
      .map((h) => h.split("\n").map((line) => (line.trim().length === 0 ? "" : line.startsWith("  ") ? line : `  ${line}`)).join("\n"))
      .join("\n\n")
    // Find the last closing brace (class end)
    const lastBraceIndex = code.lastIndexOf("}")
    if (lastBraceIndex !== -1) {
      code = code.slice(0, lastBraceIndex) + "\n" + helpersBlock + "\n" + code.slice(lastBraceIndex)
    }
  }

  return code
}

// ── Generator ──

/**
 * Generates a scene file by calling LLM once per method, then assembling results.
 * Each call gets the scaffold + contracts + previously generated methods as context.
 */
export async function generateFileByMethods(
  model: LlmModel,
  filePath: string,
  description: string,
  scaffold: string,
  methods: MethodSpec[],
  contracts: GeneratedFile[],
  foundationFiles: GeneratedFile[],
  samePhaseFiles?: GeneratedFile[],
  hasServices?: boolean
): Promise<GeneratedFile> {
  logger.info(`[method-gen] ${filePath} | methods=${methods.map((m) => m.name).join(",")}`)

  const results: MethodResult[] = []
  let accumulatedCode = "" // previously generated method bodies for context

  for (const method of methods) {
    logger.info(`[method-gen] ${filePath}.${method.name}() — generating`)

    const context = buildMethodContext({
      filePath,
      description,
      scaffold,
      method,
      contracts,
      foundationFiles,
      samePhaseFiles,
      hasServices,
      previousMethods: accumulatedCode,
    })

    const humanMessage = [
      `Implement the ${method.name}() method for ${filePath.split("/").pop()?.replace(".ts", "")}.`,
      "",
      "Return your response in this EXACT format:",
      "",
      "// --- FIELDS ---",
      "(any private field declarations this method needs, e.g. private player!: Player;)",
      "(omit this section if no fields needed)",
      "",
      "// --- METHOD ---",
      `${method.name}(${method.params}): ${method.returnType} {`,
      "  // your implementation",
      "}",
      "",
      "// --- HELPERS ---",
      "(any private helper methods, omit if none needed)",
      "",
      "Output ONLY TypeScript code with section markers. No explanations.",
    ].join("\n")

    const response = await model.invoke([
      new SystemMessage(context),
      new HumanMessage(humanMessage),
    ])

    const raw = extractTextContent(response.content as string | Array<Record<string, unknown>>)
    const result = parseMethodResponse(raw, method.name)

    const bodyLines = result.methodBody.split("\n").length
    const helperLines = result.helpers.reduce((sum, h) => sum + h.split("\n").length, 0)
    logger.info(`[method-gen] ${filePath}.${method.name}() DONE | bodyLines=${bodyLines} | helpers=${result.helpers.length} (${helperLines} lines) | fields=${result.fields.length}`)

    results.push(result)

    // Accumulate for next method's context
    accumulatedCode += `\n\n// --- ${method.name}() ---\n`
    if (result.fields.length > 0) accumulatedCode += result.fields.join("\n") + "\n"
    accumulatedCode += result.methodBody
    if (result.helpers.length > 0) accumulatedCode += "\n" + result.helpers.join("\n")
  }

  // Assemble final file
  const assembled = assembleFile(scaffold, results)
  const totalLines = assembled.split("\n").length
  logger.info(`[method-gen] ${filePath} ASSEMBLED | totalLines=${totalLines}`)

  return { path: filePath, content: assembled }
}

// ── Context Builder ──

function buildMethodContext(options: {
  filePath: string
  description: string
  scaffold: string
  method: MethodSpec
  contracts: GeneratedFile[]
  foundationFiles: GeneratedFile[]
  samePhaseFiles?: GeneratedFile[]
  hasServices?: boolean
  previousMethods: string
}): string {
  const { filePath, description, scaffold, method, contracts, foundationFiles, samePhaseFiles, hasServices, previousMethods } = options

  const sections: string[] = []

  sections.push([
    `You are implementing the ${method.name}() method for a Phaser 3 game scene: ${filePath}`,
    "",
    `Scene description: ${description}`,
  ].join("\n"))

  sections.push([
    "[SCAFFOLD — class structure with service instances]",
    "```typescript",
    scaffold,
    "```",
  ].join("\n"))

  if (previousMethods.trim()) {
    sections.push([
      "[ALREADY IMPLEMENTED — methods generated so far]",
      "Use this.* fields and helpers defined here.",
      "```typescript",
      previousMethods.trim(),
      "```",
    ].join("\n"))
  }

  const deps = buildDependencies({
    currentFilePath: filePath,
    contracts,
    foundationFiles,
    samePhaseFiles,
    hasServices,
  })
  sections.push(deps)

  return sections.join("\n\n")
}
```

- [ ] **Step 4: Run tests to verify they pass**

```bash
cd packages/game-studio/craftity-core && npx vitest run src/__tests__/method-generator.test.ts
```

Expected: All tests PASS

- [ ] **Step 5: Commit**

```bash
git add src/utils/method-generator.ts src/__tests__/method-generator.test.ts
git commit -m "feat(craftity): add method-level generation with parser and assembler"
```

---

## Task 2: Integrate into `generate-scenes` node

**Files:**
- Modify: `src/nodes/generate-scenes.node.ts`

- [ ] **Step 1: Add import and use `generateFileByMethods` for scene files with scaffolds**

Add import at top:

```typescript
import { generateFileByMethods } from "../utils/method-generator.js"
import type { ContractFile } from "../contracts/schema.js"
```

Create a helper function to extract method specs from contracts:

```typescript
function getMethodsFromContracts(contracts: GeneratedFile[], tsFilePath: string): { name: string; params: string; returnType: string }[] | null {
  const dtsPath = tsFilePath.replace(/\.ts$/, ".d.ts")
  const contract = contracts.find((c) => c.path === dtsPath)
  if (!contract) return null
  
  // Parse method signatures from rendered .d.ts content
  const methodPattern = /^\s+(\w+)\(([^)]*)\):\s*(.+)$/gm
  const methods: { name: string; params: string; returnType: string }[] = []
  let match
  while ((match = methodPattern.exec(contract.content)) !== null) {
    const [, name, params, returnType] = match
    if (name !== "constructor") {
      methods.push({ name, params, returnType: returnType.trim() })
    }
  }
  return methods.length > 0 ? methods : null
}
```

Then in the `process()` method, replace each `generateSingleFile` call for scenes with a conditional:

For BootScene:
```typescript
    const bootScaffold = scaffolds.find((s) => s.path === "src/scenes/BootScene.ts")?.content
    const bootMethods = getMethodsFromContracts(contracts, "src/scenes/BootScene.ts")
    
    const bootFile = (bootScaffold && bootMethods)
      ? await generateFileByMethods(
          this.model, "src/scenes/BootScene.ts",
          "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
          bootScaffold, bootMethods, contracts, foundations, accumulatedSceneFiles, hasServices
        )
      : await generateSingleFile(
          this.model, "src/scenes/BootScene.ts",
          "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
          buildDependencies({ currentFilePath: "src/scenes/BootScene.ts", contracts, foundationFiles: foundations, samePhaseFiles: accumulatedSceneFiles, hasServices, scaffold: bootScaffold }),
          assetManifestStr, 3
        )
```

Apply the same pattern for MenuScene, GameScene, and the additional scenes loop.

- [ ] **Step 2: Run all tests**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 3: Commit**

```bash
git add src/nodes/generate-scenes.node.ts
git commit -m "feat(craftity): use method-level generation for scene files"
```

---

## Task 3: Final verification

- [ ] **Step 1: Run full test suite**

```bash
cd packages/game-studio/craftity-core && npx vitest run
```

Expected: All tests PASS

- [ ] **Step 2: Verify method-generator logs are working**

Check that the logger calls compile correctly by inspecting the built output or running a quick manual test.

- [ ] **Step 3: Check no regressions in existing generation paths**

```bash
grep -r "generateSingleFile" packages/game-studio/craftity-core/src/nodes/ --include="*.ts"
```

Expected: `generateSingleFile` still used in `generate-foundations`, `generate-services`, `generate-objects`, `generate-entry`, and as fallback in `generate-scenes`.
