// src/nodes/generate-scenes.node.ts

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

export interface GenerateScenesInput {
  prd: ParsedPrd
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects) */
  previousFiles: GeneratedFile[]
}

export interface GenerateScenesOutput {
  files: GeneratedFile[]
  validation: ValidationResult
}

interface GenerateScenesDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

export class GenerateScenesNode extends BaseNode<GenerateScenesInput, GenerateScenesOutput> {
  readonly nodeId = "generate-scenes"

  private readonly model: LlmModel
  private readonly deps: GenerateScenesDeps

  constructor(emitter: NodeEventEmitter, graphId: string, llmConfig: LlmConfig, deps: GenerateScenesDeps) {
    super(emitter, graphId)
    this.model = createLlmModel(llmConfig)
    this.deps = deps
  }

  protected async process(input: GenerateScenesInput): Promise<GenerateScenesOutput> {
    const { prd, design, assets, previousFiles } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("Phase 3: 씬 파일 순차 생성 중", 5)

    const prevDeps = previousFiles
      .map((f) => `=== ${f.path} ===\n${f.content}`)
      .join("\n\n")

    const sceneFiles: GeneratedFile[] = []
    let accumulatedSceneDeps = prevDeps

    // Fixed scenes: Boot → Menu → Game (sequential — each depends on previous)
    const bootFile = await this.generateSingleFile(
      "src/scenes/BootScene.ts",
      "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(bootFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/BootScene.ts ===\n${bootFile.content}`
    this.emitProgress("Phase 3: BootScene 생성됨", 20)

    const menuFile = await this.generateSingleFile(
      "src/scenes/MenuScene.ts",
      "MenuScene: 타이틀과 시작 버튼을 표시하는 메뉴 씬. 버튼 클릭 시 GameScene으로 전환한다.",
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(menuFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/MenuScene.ts ===\n${menuFile.content}`
    this.emitProgress("Phase 3: MenuScene 생성됨", 35)

    const gameSceneDescription = [
      "GameScene: 핵심 게임플레이 씬.",
      `코어 루프: ${prd.coreLoop}`,
      `수익화: ${prd.monetization}`,
      `KPI 지표: ${prd.kpiMetrics}`,
      "게임 종료 시 MenuScene 또는 다음 씬으로 전환한다.",
    ].join("\n")

    const gameFile = await this.generateSingleFile(
      "src/scenes/GameScene.ts",
      gameSceneDescription,
      accumulatedSceneDeps,
      assetManifestStr,
      3
    )
    sceneFiles.push(gameFile)
    accumulatedSceneDeps += `\n\n=== src/scenes/GameScene.ts ===\n${gameFile.content}`
    this.emitProgress("Phase 3: GameScene 생성됨", 50)

    // Additional scenes from design (excluding the three fixed ones)
    const fixedSceneNames = new Set(["BootScene", "MenuScene", "GameScene"])
    const additionalScenes = design.scenes.filter((s) => !fixedSceneNames.has(s.name))

    for (let i = 0; i < additionalScenes.length; i++) {
      const scene = additionalScenes[i]
      const file = await this.generateSingleFile(
        `src/scenes/${scene.name}.ts`,
        scene.description,
        accumulatedSceneDeps,
        assetManifestStr,
        3
      )
      sceneFiles.push(file)
      accumulatedSceneDeps += `\n\n=== src/scenes/${scene.name}.ts ===\n${file.content}`
      const progress = 50 + Math.round(((i + 1) / additionalScenes.length) * 20)
      this.emitProgress(`Phase 3: ${scene.name} 생성됨`, progress)
    }

    this.emitProgress("Phase 3: 생성 완료, 검증 중", 75)

    const result = await validateAndFix({
      files: sceneFiles,
      allPreviousFiles: previousFiles,
      validateFn: this.deps.validateFn,
      model: this.model,
      maxFileFixAttempts: 2,
      onProgress: (msg) => this.emitProgress(msg, -1),
    })

    this.emitProgress("Phase 3 완료", 100)
    return result
  }

  protected buildSummary(result: GenerateScenesOutput): NodeCompleteSummary {
    return {
      kind: "generate-scenes",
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
