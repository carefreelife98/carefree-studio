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
