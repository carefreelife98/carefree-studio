// src/nodes/generate-entry.node.ts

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

export interface GenerateEntryInput {
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects + scenes) */
  previousFiles: GeneratedFile[]
  contracts: GeneratedFile[]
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
    const { design, assets, previousFiles, contracts } = input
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

    const contractsText = contracts
      .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
      .join("\n\n")

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const dependencies = [
      "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
      contractsText,
      "=== IMPLEMENTATION REFERENCES ===",
      prevDeps,
    ].join("\n\n")

    const mainFile = await generateSingleFile(
      this.model, "src/main.ts", mainDescription, dependencies, assetManifestStr, 4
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
}
