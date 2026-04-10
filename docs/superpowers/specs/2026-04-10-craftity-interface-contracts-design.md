# Craftity Interface Contracts Design

**Date:** 2026-04-10
**Status:** Approved
**Scope:** `generate-contracts` 노드를 추가해 파일 간 인터페이스 계약을 사전 생성하고, TSC 오류를 구조적으로 제거

## Problem Statement

현재 Craftity 코드 생성 파이프라인은 각 페이즈가 이전 페이즈의 **실제 코드**를 dependency로 받아 다음 파일을 자유 생성합니다. 파일 간 인터페이스 합의가 없으므로:

- Scene이 Object의 메서드를 호출할 때 시그니처 불일치 발생
- import 경로 오류, 타입 미존재 참조
- 복잡한 PRD에서 **33개 TSC 오류** 관찰 → fix 루프 15분+ → SSE 타임아웃

AutoBE(WRTN Labs)는 코드 생성 전 구조화된 스키마로 인터페이스를 합의해 100% 컴파일 성공률을 달성합니다. Phaser 게임 코드는 백엔드 CRUD와 달리 창의적 로직 비율이 높아 완전한 AST-first는 불가능하지만, **파일 간 참조 계약**은 동일 원리로 적용 가능합니다.

## Design Overview

`design-structure` 이후, generation 노드 이전에 `generate-contracts` 노드를 삽입합니다. 이 노드는:

1. `withStructuredOutput(Zod)` → 구조 + TypeScript 구문 검증 보장
2. 결정론적 렌더링 → `.d.ts` 코드 생성 (LLM 개입 없음)
3. TSC 컴파일 검증 → 타입 유효성 확인

생성된 `.d.ts` 계약은 각 generation 노드의 프롬프트에 텍스트로 주입됩니다.

### Graph Topology

```
parse-prd → design-structure → setup-assets → generate-contracts →
generate-foundations → generate-objects → generate-scenes → generate-entry → finalize
```

## Section 1: `generate-contracts` 노드 구조

### Input / Output

```typescript
interface GenerateContractsInput {
  design: ProjectDesign    // scenes, objects, typeDefinitions, configConstants
  assets: AssetManifest    // palette, placeholders
}

interface GenerateContractsOutput {
  contracts: GeneratedFile[]    // .d.ts 파일 배열 (메모리에만 존재)
  validation: ValidationResult  // TSC 검증 결과
}
```

### 계약 파일 목록

| 파일 | 내용 |
|------|------|
| `src/types/index.d.ts` | 게임 타입 선언 (interfaces, type aliases) |
| `src/config/constants.d.ts` | 상수 타입 선언 |
| `src/objects/{Name}.d.ts` | 각 Object 클래스 시그니처 + import |
| `src/scenes/BootScene.d.ts` | BootScene 시그니처 |
| `src/scenes/MenuScene.d.ts` | MenuScene 시그니처 |
| `src/scenes/GameScene.d.ts` | GameScene 시그니처 + object 참조 |
| 추가 scenes... | design.scenes에 따라 동적 |

`main.d.ts`는 생성하지 않음 — main.ts는 export가 없고 다른 파일이 참조하지 않음.

### 계약의 두 가지 사용 방식

1. **계약 검증**: `.d.ts` 파일끼리만 임시 디렉토리에 써서 TSC 컴파일. Phaser 타입과 함께 검증. 구현체 없이 `declare`문만이므로 충돌 없음
2. **코드 생성 주입**: 각 generation 노드의 프롬프트에 `.d.ts` 내용을 **텍스트로 주입**. 파일 시스템에 `.ts`와 `.d.ts`가 공존하지 않음

### 검증 루프

1. LLM이 `withStructuredOutput(ContractsOutputSchema)` → Zod 검증 통과
2. 결정론적 렌더링 → `.d.ts` 파일 생성
3. `validateFn(contracts)` → TSC 컴파일 검증
4. TSC 실패 시 에러를 프롬프트에 포함하여 재생성 (최대 2회)
5. 3회 모두 실패 → craft 전체 실패 (폴백 없음)

### 계약 `.d.ts` 예시

```typescript
// src/objects/Player.d.ts
import type { PlayerState } from "../types/index.js"

export declare class Player extends Phaser.Physics.Arcade.Sprite {
  constructor(scene: Phaser.Scene, x: number, y: number)
  readonly state: PlayerState
  move(direction: "left" | "right"): void
  jump(): void
  takeDamage(amount: number): void
  isDead(): boolean
}
```

```typescript
// src/scenes/GameScene.d.ts
import type { Player } from "../objects/Player.js"
import type { Enemy } from "../objects/Enemy.js"

export declare class GameScene extends Phaser.Scene {
  constructor()
  preload(): void
  create(): void
  update(time: number, delta: number): void
}
```

## Section 2: Generation 노드의 계약 소비 방식

### 계약 주입 패턴

각 generation 노드는 계약을 `dependencies` 문자열 앞에 **prepend**합니다. `buildGenerateFilePrompt`와 `generateSingleFile`의 시그니처 변경 없음.

```typescript
// 각 generation 노드에서:
const contractsText = state.contracts
  .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
  .join("\n\n")

const dependencies = [
  "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
  contractsText,
  "=== IMPLEMENTATION REFERENCES ===",
  phase1Deps,  // 이전 페이즈의 실제 코드
].join("\n\n")
```

### 노드별 수신 범위

| 노드 | 수신 계약 | 이유 |
|------|----------|------|
| `generate-foundations` | 전체 계약 | types/config 구현 시 전체 참조 관계를 알아야 함 |
| `generate-objects` | 전체 계약 | object가 types/config + 다른 object 시그니처 참조 |
| `generate-scenes` | 전체 계약 | scene이 모든 object와 types 참조 |
| `generate-entry` | 전체 계약 | main.ts가 모든 scene을 import |

### 프롬프트 지시 추가

기존 Human message에 계약 준수 지시를 추가:

```
Generate the complete TypeScript source file for: {filePath}

You MUST implement the exact interface declared in the contracts.
Do NOT change method signatures, parameter types, or return types.
Output ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.
```

### 기존 검증과의 관계

generation 후 `validateAndFix`는 **기존과 동일하게 유지**. 계약이 작동하면 오류 0에 근접해야 하지만, 만약 발생하면 기존 fix 루프가 안전망. `MAX_FIXABLE_ERRORS = 10` 가드도 유지.

## Section 3: 3단계 검증 파이프라인

### 검증 흐름

```
LLM withStructuredOutput(Zod)           → 결정론적 렌더링(.d.ts) → TSC 컴파일
↑ Layer 1a: 구조 검증 (자동 재시도)       ↑ 형식 오류 불가능          ↑ 최종 안전망
↑ Layer 1b: TS 구문 검증 (자동 재시도)
↑ Layer 1c: extends 허용 목록 (자동 재시도)
↑ Layer 1d: import 경로 교차 (자동 재시도)
↑ Layer 1e: import↔export 교차 (자동 재시도)
```

Layer 1a-1e는 모두 Zod refine으로 구현되어 `withStructuredOutput`의 자동 재시도에 포함됩니다. TSC에서 잡히던 오류의 ~70%를 이 레이어에서 선제 차단합니다.

### Layer 1: Zod 스키마 (구조 + 구문 검증)

```typescript
import * as ts from "typescript"
import { z } from "zod"

// ── TypeScript 구문 검증 헬퍼 ──

function isValidTsParams(val: string): boolean {
  if (val.trim() === "") return true
  try {
    const source = `declare function __check(${val}): void`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

function isValidTsType(val: string): boolean {
  try {
    const source = `declare const __check: ${val}`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

function isValidTsDeclarations(val: string): boolean {
  try {
    const sf = ts.createSourceFile("check.ts", val, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

// ── 공통 스키마 ──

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

// ── Discriminated Union: class 계약 vs declarations 계약 ──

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

const ContractFileSchema = z.discriminatedUnion("kind", [
  ClassContractSchema,
  DeclarationsContractSchema,
])

// ── Phaser base class 허용 목록 ──

const VALID_PHASER_BASES = new Set([
  "Phaser.Scene",
  "Phaser.GameObjects.Sprite",
  "Phaser.GameObjects.Container",
  "Phaser.GameObjects.Graphics",
  "Phaser.GameObjects.Text",
  "Phaser.GameObjects.Image",
  "Phaser.Physics.Arcade.Sprite",
  "Phaser.Physics.Arcade.Image",
])

// ── AST 기반 export 이름 추출 ──

function extractExportNames(file: z.infer<typeof ContractFileSchema>): string[] {
  if (file.kind === "class") return [file.className]
  // declarations: AST에서 export된 이름 추출
  const sf = ts.createSourceFile("tmp.ts", file.rawDeclarations, ts.ScriptTarget.Latest, true)
  const names: string[] = []
  sf.forEachChild((node) => {
    const hasExport = node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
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

// ── import 경로 해석 ──

function resolveImportPath(fromFile: string, importFrom: string): string {
  // "src/objects/Player.d.ts" + "../types/index.js" → "src/types/index.d.ts"
  const fromDir = fromFile.split("/").slice(0, -1).join("/")
  const segments = [...fromDir.split("/"), ...importFrom.replace(/\.js$/, "").split("/")]
  const resolved: string[] = []
  for (const seg of segments) {
    if (seg === "..") resolved.pop()
    else if (seg !== ".") resolved.push(seg)
  }
  return resolved.join("/") + ".d.ts"
}

// ── 최종 스키마: 파일 간 교차 검증 포함 ──

const ContractsOutputSchema = z.object({
  files: z.array(ContractFileSchema),
}).refine((data) => {
  // 검증 1: extends가 유효한 Phaser 클래스인지
  for (const file of data.files) {
    if (file.kind === "class" && file.extends) {
      if (!VALID_PHASER_BASES.has(file.extends)) return false
    }
  }
  return true
}, "extends must reference a valid Phaser base class")
.refine((data) => {
  // 검증 2: import 경로가 계약 내 실제 파일을 가리키는지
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
  // 검증 3: import한 이름이 대상 파일에서 실제로 export되는지
  const exportMap = new Map<string, string[]>()
  for (const file of data.files) {
    exportMap.set(file.path, extractExportNames(file))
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

### 각 검증 레이어가 잡는 오류

| 레이어 | 잡는 오류 | 예시 | TSC 전에 잡히는가? |
|--------|----------|------|-------------------|
| **Zod 구조** | 필드 누락, 타입 불일치, class/declarations 혼동 | `kind: "class"`인데 `rawDeclarations` 있음 → 거부 | O (자동 재시도) |
| **Zod refine (구문)** | TypeScript 구문 오류 | `params: "x: number,"` (trailing comma) → 거부 | O (자동 재시도) |
| **Zod refine (extends)** | 잘못된 Phaser 클래스 상속 | `extends: "Phaser.Arcade.Sprite"` (중간 누락) → 거부 | O (자동 재시도) |
| **Zod refine (import 경로)** | 존재하지 않는 파일 import | `from: "../utils/helper.js"` (계약에 없는 파일) → 거부 | O (자동 재시도) |
| **Zod refine (import↔export)** | 미존재 타입 import | `import { Foo }` but Foo not exported → 거부 | O (자동 재시도) |
| **렌더링** | 형식 오류 불가능 | import문, class 선언 형식은 코드가 생성 | N/A |
| **TSC 컴파일** | Phaser 타입 호환성, 복합 타입 오류 | `constructor(scene: number)` vs Phaser 기대값 | 최종 안전망 |

### Layer 2: 결정론적 렌더링

```typescript
function renderContract(file: z.infer<typeof ContractFileSchema>): GeneratedFile {
  const lines: string[] = []

  // imports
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
```

### Layer 3: TSC 컴파일 검증

기존 `validateFn` (AstValidatorService)을 그대로 사용합니다. `.d.ts` 파일을 임시 디렉토리에 써서 Phaser 타입과 함께 TSC 컴파일.

TSC 실패 시 에러를 포함하여 재생성:

```
"이전 생성에서 다음 TSC 오류가 발생했습니다:
  - src/objects/Player.d.ts:3 — 'PlayerState' is not exported from '../types/index.js'
이 오류를 수정하여 다시 생성하세요."
```

### 전체 노드 흐름 (pseudo-code)

```typescript
async process(input: GenerateContractsInput): Promise<GenerateContractsOutput> {
  const { design, assets } = input
  let lastErrors: ValidationError[] = []

  for (let attempt = 0; attempt < 3; attempt++) {
    // 1. LLM 호출 (Zod 구조 + 구문 검증 보장)
    const humanMessage = buildContractsPrompt(design, assets, lastErrors)
    const structured = await this.model
      .withStructuredOutput(ContractsOutputSchema)
      .invoke([systemMessage, humanMessage])

    // 2. 결정론적 렌더링 (LLM 개입 없음)
    const contracts = structured.files.map(renderContract)

    // 3. TSC 컴파일 검증
    const errors = await this.deps.validateFn(contracts)
    if (errors.length === 0) {
      return { contracts, validation: { passed: true, errors: [], attempt: attempt + 1 } }
    }

    lastErrors = errors
    this.emitProgress(`계약 TSC 검증 실패 (${errors.length}개 오류), 재생성 중`, -1)
  }

  // 3회 실패 → craft 전체 실패
  throw new Error(`Contract generation failed after 3 attempts: ${lastErrors.length} TSC errors`)
}
```

## State Changes (CraftityAnnotation)

```typescript
const CraftityAnnotation = Annotation.Root({
  request: Annotation<CraftityRequest>,
  parsedPrd: Annotation<ParsedPrd>,
  design: Annotation<ProjectDesign>,
  assets: Annotation<AssetManifest>,
  contracts: Annotation<GeneratedFile[]>,              // ← 추가
  contractValidation: Annotation<ValidationResult>,    // ← 추가
  foundationFiles: Annotation<GeneratedFile[]>,
  foundationValidation: Annotation<ValidationResult>,
  objectFiles: Annotation<GeneratedFile[]>,
  objectValidation: Annotation<ValidationResult>,
  sceneFiles: Annotation<GeneratedFile[]>,
  sceneValidation: Annotation<ValidationResult>,
  entryFiles: Annotation<GeneratedFile[]>,
  entryValidation: Annotation<ValidationResult>,
  result: Annotation<CraftityResult>,
  llmCallCount: Annotation<number>,
  startTimeMs: Annotation<number>,
})
```

## NodeCompleteSummary 추가

`packages/game-studio/shared/src/types/events.ts`에 추가:

```typescript
  | { kind: "generate-contracts"; fileCount: number; passed: boolean }
```

## Success Criteria

1. 계약 TSC 검증 통과율 > 90% (1차 시도)
2. Generation 후 TSC 오류 0-3개 (기존 33개 대비)
3. fix 루프 진입 빈도 < 20% (기존 100%)
4. 전체 생성 시간 증가 < 2분 (계약 생성 + 검증)
5. 계약 실패로 인한 craft 전체 실패율 < 5%
