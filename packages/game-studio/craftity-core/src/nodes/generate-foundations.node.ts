// src/nodes/generate-foundations.node.ts

import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { generateSingleFile } from "../utils/generate-file.utils.js"
import { buildDependencies } from "../utils/prompt-context.js"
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

export interface GenerateFoundationsInput {
  design: ProjectDesign
  assets: AssetManifest
  contracts: GeneratedFile[]
}

export interface GenerateFoundationsOutput {
  files: GeneratedFile[]
  validation: ValidationResult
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
    const { design, assets, contracts } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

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
}
