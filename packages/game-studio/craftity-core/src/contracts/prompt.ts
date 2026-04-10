// src/contracts/prompt.ts

import {
  PHASER_BEST_PRACTICES,
} from "../prompts/phaser-guide.js"
import type { ProjectDesign, AssetManifest, ValidationError } from "@carefree-studio/shared"

const CONTRACTS_SYSTEM_PROMPT = `
You are an interface architect for Phaser 3 TypeScript game projects.

Your task is to generate interface contracts (.d.ts declarations) for every file in the project.
These contracts will be used to guide code generation — each file MUST implement the exact interfaces you declare.

## Rules

1. Generate contracts for ALL source files: types, config, objects, and scenes.
2. Do NOT generate a contract for src/main.ts (it has no exports).
3. Each class contract must specify:
   - Exact import statements with .js extension (ESM)
   - The class name and which Phaser class it extends
   - Constructor parameter types
   - All public methods with full parameter and return types
   - All public properties with types and readonly markers
4. Declarations contracts (types/index.d.ts, config/constants.d.ts) contain raw TypeScript type/interface/const declarations.
5. Scene classes MUST declare: constructor(), preload(): void, create(): void, update(time: number, delta: number): void
6. Game object classes MUST have constructor(scene: Phaser.Scene, x: number, y: number) as minimum params.
7. Valid Phaser base classes for extends:
   - Phaser.Scene
   - Phaser.GameObjects.Sprite, Container, Graphics, Text, Image
   - Phaser.Physics.Arcade.Sprite, Phaser.Physics.Arcade.Image
8. Import paths MUST use .js extension and resolve to another contract file.
9. Every imported name MUST be exported by the target file.
10. No circular imports between files.
11. Service classes are plain TypeScript classes (NO Phaser extends). They have kind: "class" with NO extends field.
12. Service classes import ONLY from src/types/index.js and src/config/constants.js — never from Phaser or other objects/scenes.

${PHASER_BEST_PRACTICES}

## Output Format

Return a JSON object with a "files" array. Each file is either:
- kind: "class" — for game objects and scenes
- kind: "declarations" — for types/index.d.ts and config/constants.d.ts

For "declarations" kind, rawDeclarations is the full TypeScript source (interfaces, types, consts) as a single string with \\n for newlines.
`.trim()

export function buildContractsSystemPrompt(): string {
  return CONTRACTS_SYSTEM_PROMPT
}

export function buildContractsHumanPrompt(
  design: ProjectDesign,
  assets: AssetManifest,
  previousErrors?: ValidationError[]
): string {
  const lines: string[] = []

  lines.push("## Project Design")
  lines.push("```json")
  lines.push(JSON.stringify(design, null, 2))
  lines.push("```")
  lines.push("")
  lines.push("## Asset Manifest")
  lines.push("```json")
  lines.push(JSON.stringify(assets, null, 2))
  lines.push("```")
  lines.push("")

  lines.push("## Files to Generate Contracts For")
  lines.push("- src/types/index.d.ts (kind: declarations)")
  lines.push("- src/config/constants.d.ts (kind: declarations)")
  for (const obj of design.objects) {
    lines.push(`- src/objects/${obj.name}.d.ts (kind: class, extends appropriate Phaser class)`)
  }
  for (const svc of design.services) {
    lines.push(`- src/services/${svc.name}.d.ts (kind: class, NO extends — plain TS class)`)
  }
  lines.push("- src/scenes/BootScene.d.ts (kind: class, extends Phaser.Scene)")
  lines.push("- src/scenes/MenuScene.d.ts (kind: class, extends Phaser.Scene)")
  lines.push("- src/scenes/GameScene.d.ts (kind: class, extends Phaser.Scene)")
  const fixedScenes = new Set(["BootScene", "MenuScene", "GameScene"])
  for (const scene of design.scenes) {
    if (!fixedScenes.has(scene.name)) {
      lines.push(`- src/scenes/${scene.name}.d.ts (kind: class, extends Phaser.Scene)`)
    }
  }

  if (previousErrors && previousErrors.length > 0) {
    lines.push("")
    lines.push("## Previous TSC Errors (fix these in your regeneration)")
    for (const err of previousErrors) {
      lines.push(`- ${err.file}:${err.line}:${err.column} — TS${err.code}: ${err.message}`)
    }
  }

  return lines.join("\n")
}
