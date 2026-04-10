// src/__tests__/generate-contracts.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockStructuredResponse = {
    files: [
      {
        kind: "declarations",
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n}",
      },
      {
        kind: "declarations",
        path: "src/config/constants.d.ts",
        imports: [],
        rawDeclarations: "export declare const GAME_WIDTH: number\nexport declare const GAME_HEIGHT: number",
      },
      {
        kind: "class",
        path: "src/scenes/BootScene.d.ts",
        imports: [],
        className: "BootScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/MenuScene.d.ts",
        imports: [],
        className: "MenuScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
      {
        kind: "class",
        path: "src/scenes/GameScene.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "GameScene",
        extends: "Phaser.Scene",
        constructorParams: "",
        publicMethods: [
          { name: "preload", params: "", returnType: "void" },
          { name: "create", params: "", returnType: "void" },
          { name: "update", params: "time: number, delta: number", returnType: "void" },
        ],
        publicProperties: [],
      },
    ],
  }

  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
    withStructuredOutput: vi.fn(() => ({
      invoke: vi.fn(() => Promise.resolve(mockStructuredResponse)),
    })),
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

import { GenerateContractsNode } from "../nodes/generate-contracts.node.js"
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
  typeDefinitions: "export interface GameState { score: number }",
  configConstants: "export const GAME_WIDTH = 800;",
}

const mockAssets: AssetManifest = { palette: ["#1a1a2e"], placeholders: [] }

describe("GenerateContractsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates .d.ts contracts and validates them", async () => {
    const node = new GenerateContractsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      design: mockDesign,
      assets: mockAssets,
    })

    expect(result.contracts.length).toBeGreaterThan(0)
    expect(result.validation.passed).toBe(true)

    for (const contract of result.contracts) {
      expect(contract.path).toMatch(/\.d\.ts$/)
      expect(contract.content.length).toBeGreaterThan(0)
    }

    expect(validateFn).toHaveBeenCalledTimes(1)
  })
})
