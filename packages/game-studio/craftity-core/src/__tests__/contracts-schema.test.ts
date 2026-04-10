// src/__tests__/contracts-schema.test.ts

import { describe, it, expect } from "vitest"
import { ContractsOutputSchema } from "../contracts/schema.js"

describe("ContractsOutputSchema", () => {
  it("accepts valid class contract", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [{ name: "move", params: 'direction: "left" | "right"', returnType: "void" }],
        publicProperties: [{ name: "health", type: "number", readonly: true }],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n  lives: number\n}",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).not.toThrow()
  })

  it("rejects invalid TypeScript params syntax", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [],
        className: "Player",
        constructorParams: "scene: Phaser.Scene,,,",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects invalid Phaser extends class", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [],
        className: "Player",
        extends: "Phaser.Nonexistent.Class",
        constructorParams: "scene: Phaser.Scene",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import path not ending with .js", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["Foo"], from: "../types/index" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import referencing non-existent file in contracts", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["Foo"], from: "../utils/helper.js" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("rejects import of name not exported by target file", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["NonExistent"], from: "../types/index.js" }],
        className: "Player",
        constructorParams: "",
        publicMethods: [],
        publicProperties: [],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState { score: number }",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).toThrow()
  })

  it("accepts valid cross-file import/export", () => {
    const data = {
      files: [{
        kind: "class" as const,
        path: "src/objects/Player.d.ts",
        imports: [{ names: ["GameState"], from: "../types/index.js" }],
        className: "Player",
        extends: "Phaser.Physics.Arcade.Sprite",
        constructorParams: "scene: Phaser.Scene, x: number, y: number",
        publicMethods: [],
        publicProperties: [],
      }, {
        kind: "declarations" as const,
        path: "src/types/index.d.ts",
        imports: [],
        rawDeclarations: "export interface GameState {\n  score: number\n}",
      }],
    }
    expect(() => ContractsOutputSchema.parse(data)).not.toThrow()
  })
})
