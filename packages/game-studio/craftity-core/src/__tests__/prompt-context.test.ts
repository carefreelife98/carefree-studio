// src/__tests__/prompt-context.test.ts

import { describe, it, expect } from "vitest"
import { findContractForFile, buildDependencies } from "../utils/prompt-context.js"
import type { GeneratedFile } from "@carefree-studio/shared"

const mockContracts: GeneratedFile[] = [
  { path: "src/types/index.d.ts", content: "export interface GameState { score: number }" },
  { path: "src/objects/Player.d.ts", content: "export declare class Player extends Phaser.Physics.Arcade.Sprite {}" },
  { path: "src/services/BattleService.d.ts", content: "export declare class BattleService { fight(): void }" },
  { path: "src/scenes/GameScene.d.ts", content: "export declare class GameScene extends Phaser.Scene {}" },
]

const mockFoundationFiles: GeneratedFile[] = [
  { path: "src/types/index.ts", content: "export interface GameState { score: number }" },
  { path: "src/config/constants.ts", content: "export const GAME_WIDTH = 800;" },
]

describe("findContractForFile", () => {
  it("finds matching .d.ts for a .ts file path", () => {
    const result = findContractForFile(mockContracts, "src/objects/Player.ts")
    expect(result).toBe("export declare class Player extends Phaser.Physics.Arcade.Sprite {}")
  })

  it("returns null when no matching contract exists", () => {
    const result = findContractForFile(mockContracts, "src/main.ts")
    expect(result).toBeNull()
  })
})

describe("buildDependencies", () => {
  it("includes YOUR CONTRACT section when contract exists", () => {
    const result = buildDependencies({
      currentFilePath: "src/objects/Player.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[YOUR CONTRACT]")
    expect(result).toContain("export declare class Player")
  })

  it("omits YOUR CONTRACT section when no contract exists", () => {
    const result = buildDependencies({
      currentFilePath: "src/main.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).not.toContain("[YOUR CONTRACT]")
  })

  it("includes all project contracts in PROJECT CONTRACTS section", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[PROJECT CONTRACTS]")
    expect(result).toContain("src/types/index.d.ts")
    expect(result).toContain("src/objects/Player.d.ts")
    expect(result).toContain("src/services/BattleService.d.ts")
  })

  it("includes foundation code", () => {
    const result = buildDependencies({
      currentFilePath: "src/objects/Player.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
    })
    expect(result).toContain("[FOUNDATION CODE]")
    expect(result).toContain("export const GAME_WIDTH = 800;")
  })

  it("includes same-phase files when provided", () => {
    const samePhaseFiles: GeneratedFile[] = [
      { path: "src/scenes/BootScene.ts", content: "export class BootScene extends Phaser.Scene {}" },
    ]
    const result = buildDependencies({
      currentFilePath: "src/scenes/MenuScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      samePhaseFiles,
    })
    expect(result).toContain("[SAME-PHASE CODE]")
    expect(result).toContain("src/scenes/BootScene.ts")
  })

  it("includes service constraint when hasServices is true", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      hasServices: true,
    })
    expect(result).toContain("[CONSTRAINTS]")
    expect(result).toContain("서비스")
  })

  it("omits constraint section when hasServices is false", () => {
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      hasServices: false,
    })
    expect(result).not.toContain("[CONSTRAINTS]")
  })

  it("includes SCAFFOLD section when scaffold is provided", () => {
    const scaffold = `import Phaser from 'phaser';
import { BattleService } from '../services/BattleService.js';

export class GameScene extends Phaser.Scene {
  private readonly battleService: BattleService = new BattleService();

  create(): void {
    // TODO: implement
  }
}`
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      scaffold,
    })
    expect(result).toContain("[SCAFFOLD]")
    expect(result).toContain("import { BattleService }")
    expect(result).toContain("아래 코드를 기반으로 완성하세요")
  })

  it("places SCAFFOLD after YOUR CONTRACT and before PROJECT CONTRACTS", () => {
    const scaffold = "export class GameScene extends Phaser.Scene {}"
    const result = buildDependencies({
      currentFilePath: "src/scenes/GameScene.ts",
      contracts: mockContracts,
      foundationFiles: mockFoundationFiles,
      scaffold,
    })
    const contractIdx = result.indexOf("[YOUR CONTRACT]")
    const scaffoldIdx = result.indexOf("[SCAFFOLD]")
    const projectIdx = result.indexOf("[PROJECT CONTRACTS]")
    expect(scaffoldIdx).toBeGreaterThan(contractIdx)
    expect(scaffoldIdx).toBeLessThan(projectIdx)
  })
})
