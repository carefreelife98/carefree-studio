// src/nodes/generate-scenes.node.ts

import { BaseNode } from "./base.node.js"
import { createLlmModel, type LlmModel } from "../llm/factory.js"
import { validateAndFix } from "../utils/ast-validate.utils.js"
import { generateSingleFile } from "../utils/generate-file.utils.js"
import { generateFileByMethods } from "../utils/method-generator.js"
import { buildDependencies } from "../utils/prompt-context.js"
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

function getMethodsFromContracts(contracts: GeneratedFile[], tsFilePath: string): { name: string; params: string; returnType: string }[] | null {
  const dtsPath = tsFilePath.replace(/\.ts$/, ".d.ts")
  const contract = contracts.find((c) => c.path === dtsPath)
  if (!contract) return null

  const methodPattern = /^\s+(\w+)\(([^)]*)\):\s*(.+)$/gm
  const methods: { name: string; params: string; returnType: string }[] = []
  let match
  while ((match = methodPattern.exec(contract.content)) !== null) {
    const [, name, params, returnType] = match
    if (name !== "constructor") {
      methods.push({ name, params, returnType: returnType.trim() })
    }
  }
  return methods.length > 0 ? methods : null
}

async function generateScene(
  model: LlmModel,
  filePath: string,
  description: string,
  scaffold: string | undefined,
  contracts: GeneratedFile[],
  foundations: GeneratedFile[],
  accumulatedSceneFiles: GeneratedFile[],
  hasServices: boolean,
  assetManifestStr: string
): Promise<GeneratedFile> {
  const methods = scaffold ? getMethodsFromContracts(contracts, filePath) : null

  if (scaffold && methods) {
    return generateFileByMethods(
      model, filePath, description,
      scaffold, methods, contracts, foundations, accumulatedSceneFiles, hasServices
    )
  }

  return generateSingleFile(
    model, filePath, description,
    buildDependencies({
      currentFilePath: filePath,
      contracts,
      foundationFiles: foundations,
      samePhaseFiles: accumulatedSceneFiles,
      hasServices,
      scaffold,
    }),
    assetManifestStr, 3
  )
}

export interface GenerateScenesInput {
  prd: ParsedPrd
  design: ProjectDesign
  assets: AssetManifest
  /** All files from previous phases (foundations + objects) */
  previousFiles: GeneratedFile[]
  contracts: GeneratedFile[]
  scaffolds: GeneratedFile[]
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
    const { prd, design, assets, previousFiles, contracts, scaffolds } = input
    const assetManifestStr = JSON.stringify(assets, null, 2)

    this.emitProgress("Phase 3: 씬 파일 순차 생성 중", 5)

    const hasServices = design.services.length > 0
    // Extract only types+config from previousFiles for FOUNDATION CODE section
    const foundations = previousFiles.filter(
      (f) => f.path.startsWith("src/types/") || f.path.startsWith("src/config/")
    )
    const sceneFiles: GeneratedFile[] = []
    let accumulatedSceneFiles: GeneratedFile[] = []

    // Fixed scenes: Boot → Menu → Game (sequential — each depends on previous)
    const bootScaffold = scaffolds.find((s) => s.path === "src/scenes/BootScene.ts")?.content
    const bootFile = await generateScene(
      this.model, "src/scenes/BootScene.ts",
      "BootScene: 게임 초기화 씬. 기하 도형으로 애셋 생성 후 MenuScene으로 전환한다.",
      bootScaffold, contracts, foundations, accumulatedSceneFiles, hasServices, assetManifestStr
    )
    sceneFiles.push(bootFile)
    accumulatedSceneFiles = [...accumulatedSceneFiles, bootFile]
    this.emitProgress("Phase 3: BootScene 생성됨", 20)

    const menuScaffold = scaffolds.find((s) => s.path === "src/scenes/MenuScene.ts")?.content
    const menuFile = await generateScene(
      this.model, "src/scenes/MenuScene.ts",
      "MenuScene: 타이틀과 시작 버튼을 표시하는 메뉴 씬. 버튼 클릭 시 GameScene으로 전환한다.",
      menuScaffold, contracts, foundations, accumulatedSceneFiles, hasServices, assetManifestStr
    )
    sceneFiles.push(menuFile)
    accumulatedSceneFiles = [...accumulatedSceneFiles, menuFile]
    this.emitProgress("Phase 3: MenuScene 생성됨", 35)

    const gameSceneDescription = [
      "GameScene: 핵심 게임플레이 씬.",
      `코어 루프: ${prd.coreLoop}`,
      `수익화: ${prd.monetization}`,
      `KPI 지표: ${prd.kpiMetrics}`,
      "게임 종료 시 MenuScene 또는 다음 씬으로 전환한다.",
    ].join("\n")

    const gameScaffold = scaffolds.find((s) => s.path === "src/scenes/GameScene.ts")?.content
    const gameFile = await generateScene(
      this.model, "src/scenes/GameScene.ts",
      gameSceneDescription,
      gameScaffold, contracts, foundations, accumulatedSceneFiles, hasServices, assetManifestStr
    )
    sceneFiles.push(gameFile)
    accumulatedSceneFiles = [...accumulatedSceneFiles, gameFile]
    this.emitProgress("Phase 3: GameScene 생성됨", 50)

    const fixedSceneNames = new Set(["BootScene", "MenuScene", "GameScene"])
    const additionalScenes = design.scenes.filter((s) => !fixedSceneNames.has(s.name))

    for (let i = 0; i < additionalScenes.length; i++) {
      const scene = additionalScenes[i]
      const sceneFilePath = `src/scenes/${scene.name}.ts`
      const sceneScaffold = scaffolds.find((s) => s.path === sceneFilePath)?.content
      const file = await generateScene(
        this.model, sceneFilePath, scene.description,
        sceneScaffold, contracts, foundations, accumulatedSceneFiles, hasServices, assetManifestStr
      )
      sceneFiles.push(file)
      accumulatedSceneFiles = [...accumulatedSceneFiles, file]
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
}
