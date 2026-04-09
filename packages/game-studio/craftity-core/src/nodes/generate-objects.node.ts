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
