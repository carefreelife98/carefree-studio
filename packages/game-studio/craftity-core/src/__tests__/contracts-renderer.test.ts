// src/__tests__/contracts-renderer.test.ts

import { describe, it, expect } from "vitest"
import { renderContract, renderAllContracts, renderScaffold } from "../contracts/renderer.js"
import type { ContractFile } from "../contracts/schema.js"

describe("renderContract", () => {
  it("renders class contract with imports, properties, and methods", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/Player.d.ts",
      imports: [{ names: ["GameState"], from: "../types/index.js" }],
      className: "Player",
      extends: "Phaser.Physics.Arcade.Sprite",
      constructorParams: "scene: Phaser.Scene, x: number, y: number",
      publicMethods: [
        { name: "move", params: 'direction: "left" | "right"', returnType: "void" },
        { name: "isDead", params: "", returnType: "boolean" },
      ],
      publicProperties: [{ name: "health", type: "number", readonly: true }],
    }

    const result = renderContract(file)
    expect(result.path).toBe("src/objects/Player.d.ts")
    expect(result.content).toContain('import type { GameState } from "../types/index.js"')
    expect(result.content).toContain("export declare class Player extends Phaser.Physics.Arcade.Sprite {")
    expect(result.content).toContain("constructor(scene: Phaser.Scene, x: number, y: number)")
    expect(result.content).toContain("readonly health: number")
    expect(result.content).toContain('move(direction: "left" | "right"): void')
    expect(result.content).toContain("isDead(): boolean")
    expect(result.content).toContain("}")
  })

  it("renders declarations contract with raw TypeScript", () => {
    const file: ContractFile = {
      kind: "declarations",
      path: "src/types/index.d.ts",
      imports: [],
      rawDeclarations: "export interface GameState {\n  score: number\n  lives: number\n}",
    }

    const result = renderContract(file)
    expect(result.path).toBe("src/types/index.d.ts")
    expect(result.content).toContain("export interface GameState")
    expect(result.content).toContain("score: number")
  })

  it("renders class without extends", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/HUD.d.ts",
      imports: [],
      className: "HUD",
      constructorParams: "scene: Phaser.Scene",
      publicMethods: [],
      publicProperties: [],
    }

    const result = renderContract(file)
    expect(result.content).toContain("export declare class HUD {")
    expect(result.content).not.toContain("extends")
  })
})

describe("renderScaffold", () => {
  it("returns null for declarations contract", () => {
    const file: ContractFile = {
      kind: "declarations",
      path: "src/types/index.d.ts",
      imports: [],
      rawDeclarations: "export interface GameState { score: number }",
    }
    expect(renderScaffold(file)).toBeNull()
  })

  it("renders class scaffold with service instances from imports", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/scenes/GameScene.d.ts",
      imports: [
        { names: ["BattleService"], from: "../services/BattleService.js" },
        { names: ["PartyService"], from: "../services/PartyService.js" },
        { names: ["HeroPanel"], from: "../objects/HeroPanel.js" },
        { names: ["GameState"], from: "../types/index.js" },
        { names: ["GAME_WIDTH"], from: "../config/constants.js" },
      ],
      className: "GameScene",
      extends: "Phaser.Scene",
      constructorParams: "",
      publicMethods: [
        { name: "preload", params: "", returnType: "void" },
        { name: "create", params: "", returnType: "void" },
        { name: "update", params: "time: number, delta: number", returnType: "void" },
      ],
      publicProperties: [
        { name: "score", type: "number", readonly: false },
      ],
    }

    const result = renderScaffold(file)
    expect(result).not.toBeNull()
    expect(result).toContain("import { BattleService } from '../services/BattleService.js'")
    expect(result).toContain("import { PartyService } from '../services/PartyService.js'")
    expect(result).toContain("import type { HeroPanel } from '../objects/HeroPanel.js'")
    expect(result).toContain("import type { GameState } from '../types/index.js'")
    expect(result).toContain("import { GAME_WIDTH } from '../config/constants.js'")
    expect(result).toContain("private readonly battleService: BattleService = new BattleService()")
    expect(result).toContain("private readonly partyService: PartyService = new PartyService()")
    expect(result).toContain("public score!: number")
    expect(result).toContain("export class GameScene extends Phaser.Scene {")
    expect(result).toContain("preload(): void {")
    expect(result).toContain("create(): void {")
    expect(result).toContain("update(time: number, delta: number): void {")
    expect(result).toContain("// TODO: implement")
  })

  it("renders scaffold without extends when not specified", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/services/BattleService.d.ts",
      imports: [
        { names: ["HeroData"], from: "../types/index.js" },
      ],
      className: "BattleService",
      constructorParams: "",
      publicMethods: [
        { name: "fight", params: "heroes: HeroData[]", returnType: "number" },
      ],
      publicProperties: [],
    }

    const result = renderScaffold(file)
    expect(result).not.toBeNull()
    expect(result).toContain("export class BattleService {")
    expect(result).not.toContain("extends")
  })

  it("renders Phaser import when extends is a Phaser class", () => {
    const file: ContractFile = {
      kind: "class",
      path: "src/objects/Player.d.ts",
      imports: [],
      className: "Player",
      extends: "Phaser.Physics.Arcade.Sprite",
      constructorParams: "scene: Phaser.Scene, x: number, y: number",
      publicMethods: [],
      publicProperties: [],
    }

    const result = renderScaffold(file)
    expect(result).toContain("import Phaser from 'phaser'")
    expect(result).toContain("export class Player extends Phaser.Physics.Arcade.Sprite {")
    expect(result).toContain("constructor(scene: Phaser.Scene, x: number, y: number) {")
  })
})

describe("renderAllContracts", () => {
  it("renders multiple contracts to GeneratedFile array", () => {
    const files: ContractFile[] = [
      {
        kind: "declarations",
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState { score: number }",
      },
      {
        kind: "class",
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [],
        publicProperties: [],
      },
    ]

    const results = renderAllContracts(files)
    expect(results).toHaveLength(2)
    expect(results[0].path).toBe("src/types/index.d.ts")
    expect(results[1].path).toBe("src/objects/Player.d.ts")
  })
})
