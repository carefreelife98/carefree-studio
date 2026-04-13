// src/__tests__/generate-objects.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class Player extends Phaser.GameObjects.Sprite {}'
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

import { GenerateObjectsNode } from "../nodes/generate-objects.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [
    { name: "Player", fileName: "src/objects/Player.ts", description: "Player sprite", publicInterface: "move()" },
    { name: "Enemy", fileName: "src/objects/Enemy.ts", description: "Enemy sprite", publicInterface: "attack()" },
  ],
  services: [],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = {
  palette: ["#1a1a2e"],
  placeholders: [],
}

const foundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateObjectsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates one file per design object", async () => {
    const node = new GenerateObjectsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      foundationFiles,
      contracts: [],
      scaffolds: [],
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/objects/Player.ts")
    expect(result.files.map((f) => f.path)).toContain("src/objects/Enemy.ts")
    expect(result.validation.passed).toBe(true)
  })

  it("returns empty files array when no objects in design", async () => {
    const node = new GenerateObjectsNode(emitter, "craftity", llmConfig, { validateFn })
    const emptyDesign: ProjectDesign = { ...mockDesign, objects: [] }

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
