// src/__tests__/generate-entry.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'import Phaser from "phaser"; const game = new Phaser.Game({});'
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

import { GenerateEntryNode } from "../nodes/generate-entry.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockDesign: ProjectDesign = {
  scenes: [
    { name: "BootScene", fileName: "src/scenes/BootScene.ts", description: "Boot", publicMethods: [] },
    { name: "MenuScene", fileName: "src/scenes/MenuScene.ts", description: "Menu", publicMethods: [] },
    { name: "GameScene", fileName: "src/scenes/GameScene.ts", description: "Game", publicMethods: [] },
  ],
  objects: [],
  services: [],
  typeDefinitions: "",
  configConstants: "",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e", "#4488ff"], placeholders: [] }

const previousFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number; }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
  { path: "src/scenes/BootScene.ts", content: "export class BootScene extends Phaser.Scene {}" },
  { path: "src/scenes/MenuScene.ts", content: "export class MenuScene extends Phaser.Scene {}" },
  { path: "src/scenes/GameScene.ts", content: "export class GameScene extends Phaser.Scene {}" },
]

describe("GenerateEntryNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates src/main.ts", async () => {
    const node = new GenerateEntryNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
      previousFiles,
      contracts: [],
    })

    expect(result.files).toHaveLength(1)
    expect(result.files[0].path).toBe("src/main.ts")
    expect(result.validation.passed).toBe(true)
  })
})
