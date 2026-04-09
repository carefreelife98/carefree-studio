// src/__tests__/generate-foundations.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const mockCode = 'export interface GameState { score: number; }'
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

import { GenerateFoundationsNode } from "../nodes/generate-foundations.node.js"
import { createNoopEmitter } from "../events/emitter.js"
import type { ParsedPrd, ProjectDesign, AssetManifest, GeneratedFile, ValidationError } from "@carefree-studio/shared"

const mockPrd: ParsedPrd = {
  title: "Test Game",
  overview: "A test",
  coreLoop: "Tap",
  monetization: "Free",
  targetUser: "Casual",
  artStyle: "Pixel",
  techSpec: "Phaser 3",
  kpiMetrics: "DAU",
}

const mockDesign: ProjectDesign = {
  scenes: [],
  objects: [],
  typeDefinitions: "export interface GameState { score: number; }",
  configConstants: "export const GAME_WIDTH = 800;",
}

const mockAssets: AssetManifest = {
  palette: ["#1a1a2e"],
  placeholders: [],
}

describe("GenerateFoundationsNode", () => {
  const validateFn = vi.fn((_files: GeneratedFile[]): Promise<ValidationError[]> => Promise.resolve([]))
  const emitter = createNoopEmitter()
  const llmConfig = { provider: "openai" as const, model: "gpt-4o-mini" }

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it("generates types and config files", async () => {
    const node = new GenerateFoundationsNode(emitter, "craftity", llmConfig, { validateFn })

    const result = await node.execute({
      prd: mockPrd,
      design: mockDesign,
      assets: mockAssets,
    })

    expect(result.files).toHaveLength(2)
    expect(result.files.map((f) => f.path)).toContain("src/types/index.ts")
    expect(result.files.map((f) => f.path)).toContain("src/config/constants.ts")
    expect(result.validation.passed).toBe(true)
  })
})
