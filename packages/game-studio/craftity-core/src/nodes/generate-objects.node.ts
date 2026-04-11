// src/nodes/generate-objects.node.ts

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

export interface GenerateObjectsInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
  contracts: GeneratedFile[]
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
    const { design, assets, foundationFiles, contracts } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    if (design.objects.length === 0) {
      return { files: [], validation: { passed: true, errors: [], attempt: 1 } }
    }

    this.emitProgress("Phase 2: 게임 오브젝트 파일 생성 중", 10)

    const contractsText = contracts
      .map((c) => `=== CONTRACT: ${c.path} ===\n${c.content}`)
      .join("\n\n")

    const phase1Deps = foundationFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const serviceConstraint = design.services.length > 0
      ? [
          "=== CRITICAL CONSTRAINT ===",
          "프로젝트에 src/services/ 서비스 클래스가 존재합니다.",
          "전투 계산, 상태 관리, 보상 계산 등 비즈니스 로직은 반드시 해당 서비스를 import하여 위임하세요.",
          "Object에 비즈니스 로직을 직접 구현하지 마세요.",
          "=== END CONSTRAINT ===",
        ].join("\n")
      : ""

    const dependencies = [
      "=== INTERFACE CONTRACTS (반드시 이 시그니처를 구현하세요) ===",
      contractsText,
      serviceConstraint,
      "=== IMPLEMENTATION REFERENCES ===",
      phase1Deps,
    ].filter(Boolean).join("\n\n")

    const objectFiles = await Promise.all(
      design.objects.map((obj) =>
        generateSingleFile(this.model, `src/objects/${obj.name}.ts`, obj.description, dependencies, assetManifestStr, 2)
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
}
