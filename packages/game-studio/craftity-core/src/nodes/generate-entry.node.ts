// src/nodes/generate-entry.node.ts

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

export interface GenerateEntryInput {
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects + scenes) */
  previousFiles: GeneratedFile[]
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
    const { design, assets, previousFiles } = input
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

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const mainFile = await this.generateSingleFile(
      "src/main.ts",
      mainDescription,
      prevDeps,
      assetManifestStr,
      4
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
