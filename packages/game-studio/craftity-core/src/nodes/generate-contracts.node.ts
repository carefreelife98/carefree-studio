// src/nodes/generate-contracts.node.ts

import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { ContractsOutputSchema } from "../contracts/schema.js"
import { renderAllContracts, renderScaffold } from "../contracts/renderer.js"
import { buildContractsSystemPrompt, buildContractsHumanPrompt } from "../contracts/prompt.js"
import { logger } from "../logger.js"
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
  scaffolds: GeneratedFile[]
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

      const scaffolds: GeneratedFile[] = structured.files
        .map((file) => {
          const scaffold = renderScaffold(file)
          if (!scaffold) return null
          const tsPath = file.path.replace(/\.d\.ts$/, ".ts")
          return { path: tsPath, content: scaffold } as GeneratedFile
        })
        .filter((s): s is GeneratedFile => s !== null)

      logger.info(`[contracts] Generated ${contracts.length} contracts, ${scaffolds.length} scaffolds`)
      for (const s of scaffolds) {
        const lines = s.content.split("\n").length
        const hasServiceInstance = s.content.includes("private readonly")
        logger.info(`[contracts] scaffold: ${s.path} | lines=${lines} | hasServiceInstance=${hasServiceInstance}`)
      }

      this.emitProgress("계약 TSC 검증 중", 60 + attempt * 10)

      // 3. TSC 컴파일 검증
      const errors = await this.deps.validateFn(contracts)
      if (errors.length === 0) {
        this.emitProgress("인터페이스 계약 생성 완료", 100)
        return {
          contracts,
          scaffolds,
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
