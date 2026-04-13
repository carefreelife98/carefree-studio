// src/__tests__/method-generator.test.ts

import { describe, it, expect } from "vitest"
import { parseMethodResponse, assembleFile } from "../utils/method-generator.js"

describe("parseMethodResponse", () => {
  it("parses response with all three sections", () => {
    const raw = `// --- FIELDS ---
private player!: Player;
private battleStarted: boolean = false;

// --- METHOD ---
create(): void {
  this.player = new Player(this, 100, 200);
  this.battleStarted = false;
}

// --- HELPERS ---
private setupColliders(): void {
  this.physics.add.collider(this.player, this.platforms);
}`

    const result = parseMethodResponse(raw, "create")
    expect(result.methodName).toBe("create")
    expect(result.fields).toHaveLength(2)
    expect(result.fields[0]).toContain("private player!: Player")
    expect(result.fields[1]).toContain("private battleStarted")
    expect(result.methodBody).toContain("create(): void {")
    expect(result.methodBody).toContain("this.player = new Player")
    expect(result.helpers).toHaveLength(1)
    expect(result.helpers[0]).toContain("private setupColliders")
  })

  it("parses response with method only (no fields, no helpers)", () => {
    const raw = `// --- METHOD ---
preload(): void {
  // nothing to preload
}`

    const result = parseMethodResponse(raw, "preload")
    expect(result.methodName).toBe("preload")
    expect(result.fields).toHaveLength(0)
    expect(result.methodBody).toContain("preload(): void")
    expect(result.helpers).toHaveLength(0)
  })

  it("treats entire response as method body when no section markers present", () => {
    const raw = `update(time: number, delta: number): void {
  if (!this.battleStarted) return;
  this.battleService.tick(delta);
}`

    const result = parseMethodResponse(raw, "update")
    expect(result.methodBody).toContain("update(time: number, delta: number): void")
    expect(result.fields).toHaveLength(0)
    expect(result.helpers).toHaveLength(0)
  })

  it("parses multiple helpers", () => {
    const raw = `// --- METHOD ---
create(): void {
  this.setupUI();
  this.setupPhysics();
}

// --- HELPERS ---
private setupUI(): void {
  this.add.text(100, 100, 'Hello');
}

private setupPhysics(): void {
  this.physics.add.collider(this.a, this.b);
}`

    const result = parseMethodResponse(raw, "create")
    expect(result.helpers).toHaveLength(2)
    expect(result.helpers[0]).toContain("setupUI")
    expect(result.helpers[1]).toContain("setupPhysics")
  })
})

describe("assembleFile", () => {
  const scaffold = `import Phaser from 'phaser';
import { BattleService } from '../services/BattleService.js';

export class GameScene extends Phaser.Scene {
  private readonly battleService: BattleService = new BattleService();

  constructor() {
    super({ key: 'GameScene' });
  }

  preload(): void {
    // TODO: implement
  }

  create(): void {
    // TODO: implement
  }

  update(time: number, delta: number): void {
    // TODO: implement
  }
}`

  it("replaces TODO methods with implementations", () => {
    const results = [
      {
        methodName: "preload",
        fields: [],
        methodBody: "  preload(): void {\n    // empty\n  }",
        helpers: [],
      },
      {
        methodName: "create",
        fields: ["  private player!: Phaser.GameObjects.Sprite;"],
        methodBody: "  create(): void {\n    this.player = this.add.sprite(100, 100, 'hero');\n  }",
        helpers: [],
      },
      {
        methodName: "update",
        fields: [],
        methodBody: "  update(time: number, delta: number): void {\n    this.player.x += 1;\n  }",
        helpers: ["  private resetPlayer(): void {\n    this.player.setPosition(0, 0);\n  }"],
      },
    ]

    const assembled = assembleFile(scaffold, results)

    expect(assembled).toContain("private player!: Phaser.GameObjects.Sprite")
    expect(assembled).not.toContain("// TODO: implement")
    expect(assembled).toContain("this.player = this.add.sprite(100, 100, 'hero')")
    expect(assembled).toContain("this.player.x += 1")
    expect(assembled).toContain("private resetPlayer(): void")
    expect(assembled).toContain("import Phaser from 'phaser'")
    expect(assembled).toContain("export class GameScene extends Phaser.Scene {")
    expect(assembled).toContain("private readonly battleService: BattleService = new BattleService()")
  })

  it("handles empty results gracefully", () => {
    const assembled = assembleFile(scaffold, [])
    expect(assembled).toContain("// TODO: implement")
  })
})
