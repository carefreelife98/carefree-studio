// src/__tests__/contracts-renderer.test.ts

import { describe, it, expect } from "vitest"
import { renderContract, renderAllContracts } from "../contracts/renderer.js"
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
