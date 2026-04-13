// packages/craftity-core/src/graph.ts

import { StateGraph, Annotation, START, END } from "@langchain/langgraph"
import type {
  NodeEventEmitter,
  LlmConfig,
  CraftityRequest,
  ParsedPrd,
  ProjectDesign,
  AssetManifest,
  GeneratedFile,
  ValidationResult,
  CraftityResult,
  ValidationError,
} from "@carefree-studio/shared"
import { ParsePrdNode } from "./nodes/parse-prd.node.js"
import { DesignStructureNode } from "./nodes/design-structure.node.js"
import { SetupAssetsNode } from "./nodes/setup-assets.node.js"
import { GenerateFoundationsNode } from "./nodes/generate-foundations.node.js"
import { GenerateObjectsNode } from "./nodes/generate-objects.node.js"
import { GenerateScenesNode } from "./nodes/generate-scenes.node.js"
import { GenerateEntryNode } from "./nodes/generate-entry.node.js"
import { GenerateContractsNode } from "./nodes/generate-contracts.node.js"
import { GenerateServicesNode } from "./nodes/generate-services.node.js"
import { FinalizeNode } from "./nodes/finalize.node.js"

const DEFAULT_CRAFTITY_LLM_CONFIG: LlmConfig = {
  provider: "openai",
  model: "gpt-4.1",
}

export interface CraftityGraphDeps {
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
}

const CraftityAnnotation = Annotation.Root({
  // Input
  request: Annotation<CraftityRequest>,
  // Phase outputs
  parsedPrd: Annotation<ParsedPrd>,
  design: Annotation<ProjectDesign>,
  assets: Annotation<AssetManifest>,
  contracts: Annotation<GeneratedFile[]>,
  scaffolds: Annotation<GeneratedFile[]>,
  contractValidation: Annotation<ValidationResult>,
  foundationFiles: Annotation<GeneratedFile[]>,
  foundationValidation: Annotation<ValidationResult>,
  serviceFiles: Annotation<GeneratedFile[]>,
  serviceValidation: Annotation<ValidationResult>,
  objectFiles: Annotation<GeneratedFile[]>,
  objectValidation: Annotation<ValidationResult>,
  sceneFiles: Annotation<GeneratedFile[]>,
  sceneValidation: Annotation<ValidationResult>,
  entryFiles: Annotation<GeneratedFile[]>,
  entryValidation: Annotation<ValidationResult>,
  result: Annotation<CraftityResult>,
  // Meta
  llmCallCount: Annotation<number>,
  startTimeMs: Annotation<number>,
})

type CraftityState = typeof CraftityAnnotation.State

export function buildCraftityGraph(
  emitter: NodeEventEmitter,
  deps: CraftityGraphDeps,
  llmConfig: LlmConfig = DEFAULT_CRAFTITY_LLM_CONFIG
) {
  const parsePrd = new ParsePrdNode(emitter, "craftity", llmConfig)
  const designStructure = new DesignStructureNode(emitter, "craftity", llmConfig)
  const setupAssets = new SetupAssetsNode(emitter, "craftity", llmConfig)
  const generateContracts = new GenerateContractsNode(emitter, "craftity", llmConfig, deps)
  const generateFoundations = new GenerateFoundationsNode(emitter, "craftity", llmConfig, deps)
  const generateServices = new GenerateServicesNode(emitter, "craftity", llmConfig, deps)
  const generateObjects = new GenerateObjectsNode(emitter, "craftity", llmConfig, deps)
  const generateScenes = new GenerateScenesNode(emitter, "craftity", llmConfig, deps)
  const generateEntry = new GenerateEntryNode(emitter, "craftity", llmConfig, deps)
  const finalize = new FinalizeNode(emitter, "craftity")

  const graph = new StateGraph(CraftityAnnotation)
    .addNode("parse-prd", async (state: CraftityState) => {
      const result = await parsePrd.execute(state.request.prdMarkdown)
      return {
        parsedPrd: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("design-structure", async (state: CraftityState) => {
      const result = await designStructure.execute(state.parsedPrd)
      return {
        design: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("setup-assets", async (state: CraftityState) => {
      const result = await setupAssets.execute(state.parsedPrd)
      return {
        assets: result,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-contracts", async (state: CraftityState) => {
      const result = await generateContracts.execute({
        design: state.design,
        assets: state.assets,
      })
      return {
        contracts: result.contracts,
        scaffolds: result.scaffolds,
        contractValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-foundations", async (state: CraftityState) => {
      const result = await generateFoundations.execute({
        design: state.design,
        assets: state.assets,
        contracts: state.contracts,
      })
      return {
        foundationFiles: result.files,
        foundationValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-services", async (state: CraftityState) => {
      const result = await generateServices.execute({
        design: state.design,
        assets: state.assets,
        foundationFiles: state.foundationFiles,
        contracts: state.contracts,
        scaffolds: state.scaffolds,
      })
      return {
        serviceFiles: result.files,
        serviceValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-objects", async (state: CraftityState) => {
      const result = await generateObjects.execute({
        design: state.design,
        assets: state.assets,
        foundationFiles: [...state.foundationFiles, ...state.serviceFiles],
        contracts: state.contracts,
        scaffolds: state.scaffolds,
      })
      return {
        objectFiles: result.files,
        objectValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-scenes", async (state: CraftityState) => {
      const result = await generateScenes.execute({
        prd: state.parsedPrd,
        design: state.design,
        assets: state.assets,
        previousFiles: [...state.foundationFiles, ...state.serviceFiles, ...state.objectFiles],
        contracts: state.contracts,
        scaffolds: state.scaffolds,
      })
      return {
        sceneFiles: result.files,
        sceneValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("generate-entry", async (state: CraftityState) => {
      const result = await generateEntry.execute({
        design: state.design,
        assets: state.assets,
        previousFiles: [
          ...state.foundationFiles,
          ...state.serviceFiles,
          ...state.objectFiles,
          ...state.sceneFiles,
        ],
        contracts: state.contracts,
      })
      return {
        entryFiles: result.files,
        entryValidation: result.validation,
        llmCallCount: (state.llmCallCount ?? 0) + 1,
      }
    })
    .addNode("finalize", async (state: CraftityState) => {
      const executionTimeMs = Date.now() - (state.startTimeMs ?? Date.now())
      const allFiles = [
        ...state.foundationFiles,
        ...state.serviceFiles,
        ...state.objectFiles,
        ...state.sceneFiles,
        ...state.entryFiles,
      ]
      const validation = state.entryValidation
      const result = await finalize.execute({
        files: allFiles,
        assets: state.assets,
        design: state.design,
        validation,
        gameTitle: state.parsedPrd.title,
        llmProvider: state.request.llm?.provider ?? llmConfig.provider,
        executionTimeMs,
        llmCallCount: state.llmCallCount ?? 0,
      })
      return { result }
    })
    .addEdge(START, "parse-prd")
    .addEdge("parse-prd", "design-structure")
    .addEdge("design-structure", "setup-assets")
    .addEdge("setup-assets", "generate-contracts")
    .addEdge("generate-contracts", "generate-foundations")
    .addEdge("generate-foundations", "generate-services")
    .addEdge("generate-services", "generate-objects")
    .addEdge("generate-objects", "generate-scenes")
    .addEdge("generate-scenes", "generate-entry")
    .addEdge("generate-entry", "finalize")
    .addEdge("finalize", END)

  return graph.compile()
}
