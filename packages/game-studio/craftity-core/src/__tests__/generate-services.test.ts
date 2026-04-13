// src/__tests__/generate-services.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class BattleManager {\n  calculateDamage(): number { return 10; }\n}'
  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(() => Promise.resolve({ content: mockCode })),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatOpenAI: MockChatOpenAI }
})

vi.mock("@langchain/anthropic", () => {
  const MockChatAnthropic = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatAnthropic: MockChatAnthropic }
})

import { GenerateServicesNode } from "../nodes/generate-services.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [],
  services: [
    { name: "BattleManager", fileName: "src/services/BattleManager.ts", description: "Battle logic", publicInterface: "calculateDamage()" },
    { name: "RewardCalculator", fileName: "src/services/RewardCalculator.ts", description: "Reward logic", publicInterface: "calculateReward()" },
  ],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

const foundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateServicesNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates one file per service", async () => {
    const node = new GenerateServicesNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      foundationFiles,
      contracts: [],
      scaffolds: [],
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/services/BattleManager.ts")
    expect(result.files.map((f) => f.path)).toContain("src/services/RewardCalculator.ts")
    expect(result.validation.passed).toBe(true)
  })

  it("returns empty files when no services in design", async () => {
    const node = new GenerateServicesNode(emitter, "craftity", llmConfig, { validateFn })
    const emptyDesign: ProjectDesign = { ...mockDesign, services: [] }

    const result = await node.execute({
      design: emptyDesign,
      assets: mockAssets,
      foundationFiles,
      contracts: [],
      scaffolds: [],
    })

    expect(result.files).toHaveLength(0)
    expect(result.validation.passed).toBe(true)
  })
})
