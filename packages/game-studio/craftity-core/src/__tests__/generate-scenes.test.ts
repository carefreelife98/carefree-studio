// src/__tests__/generate-scenes.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export class TestScene extends Phaser.Scene { create() {} }'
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

import { GenerateScenesNode } from "../nodes/generate-scenes.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ParsedPrd, ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockPrd: ParsedPrd = {
  title: "Test Game",
  overview: "A test",
  coreLoop: "Tap to score",
  monetization: "Free",
  targetUser: "Casual",
  artStyle: "Pixel",
  techSpec: "Phaser 3",
  kpiMetrics: "DAU",
}

const mockDesign: ProjectDesign = {
  scenes: [
    { name: "BootScene", fileName: "src/scenes/BootScene.ts", description: "Boot", publicMethods: [] },
    { name: "MenuScene", fileName: "src/scenes/MenuScene.ts", description: "Menu", publicMethods: [] },
    { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Game", publicMethods: [] },
    { name: "ResultScene", fileName: "src/scenes/ResultScene.ts", description: "Results", publicMethods: [] },
  ],
  objects: [],
  services: [],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

const previousFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("GenerateScenesNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates 3 fixed scenes + additional scenes sequentially", async () => {
    const node = new GenerateScenesNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      prd: mockPrd,
      design: mockDesign,
      assets: mockAssets,
      previousFiles,
      contracts: [],
      scaffolds: [],
    })

    // 3 fixed (Boot, Menu, Game) + 1 additional (ResultScene)
    expect(result.files).toHaveLength(4)
    const paths = result.files.map((f) => f.path)
    expect(paths).toContain("src/scenes/BootScene.ts")
    expect(paths).toContain("src/scenes/MenuScene.ts")
    expect(paths).toContain("src/scenes/GameScene.ts")
    expect(paths).toContain("src/scenes/ResultScene.ts")
    expect(result.validation.passed).toBe(true)
  })
})
