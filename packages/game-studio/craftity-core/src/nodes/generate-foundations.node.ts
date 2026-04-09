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
  ValidationResult,
} from "@carefree-studio/shared"

export interface GenerateFoundationsInput {
  prd: ParsedPrd
  design: ProjectDesign
  assets: AssetManifest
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
