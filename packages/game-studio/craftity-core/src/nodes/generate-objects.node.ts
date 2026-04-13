// src/nodes/generate-objects.node.ts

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

export interface GenerateObjectsInput {
  design: ProjectDesign
  assets: AssetManifest
  foundationFiles: GeneratedFile[]
  contracts: GeneratedFile[]
  scaffolds: GeneratedFile[]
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
    const { design, assets, foundationFiles, contracts, scaffolds } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    if (design.objects.length === 0) {
      return { files: [], validation: { passed: true, errors: [], attempt: 1 } }
    }

    this.emitProgress("Phase 2: 게임 오브젝트 파일 생성 중", 10)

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
