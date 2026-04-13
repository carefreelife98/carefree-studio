// src/contracts/renderer.ts

import type { ContractFile } from "./schema.js"
import type { GeneratedFile } from "@carefree-studio/shared"

export function renderContract(file: ContractFile): GeneratedFile {
  const lines: string[] = []

  for (const imp of file.imports) {
    lines.push(`import type { ${imp.names.join(", ")} } from "${imp.from}"`)
  }

  if (lines.length > 0) lines.push("")

  if (file.kind === "declarations") {
    lines.push(file.rawDeclarations)
  }

  if (file.kind === "class") {
    const ext = file.extends ? ` extends ${file.extends}` : ""
    lines.push(`export declare class ${file.className}${ext} {`)
    lines.push(`  constructor(${file.constructorParams})`)

    for (const prop of file.publicProperties) {
      const prefix = prop.readonly ? "readonly " : ""
      lines.push(`  ${prefix}${prop.name}: ${prop.type}`)
    }

    for (const method of file.publicMethods) {
      lines.push(`  ${method.name}(${method.params}): ${method.returnType}`)
    }

    lines.push("}")
  }

  return { path: file.path, content: lines.join("\n") }
}

export function renderAllContracts(files: ContractFile[]): GeneratedFile[] {
  return files.map(renderContract)
}

/**
 * Renders a class contract into a TypeScript scaffold (.ts skeleton).
 * Returns null for declarations contracts (no scaffold needed).
 *
 * Import rules by path:
 * - ../services/*.js → value import + private readonly instance
 * - ../objects/*.js → type import only
 * - ../types/*.js → type import only
 * - ../config/*.js → value import
 * - Phaser base class → import Phaser from 'phaser'
 */
export function renderScaffold(file: ContractFile): string | null {
  if (file.kind === "declarations") return null

  const lines: string[] = []
  const serviceImports: { name: string; from: string }[] = []

  // Add Phaser import if extending a Phaser class
  if (file.extends?.startsWith("Phaser.")) {
    lines.push("import Phaser from 'phaser';")
  }

  // Process imports by category
  for (const imp of file.imports) {
    const from = imp.from
    if (from.includes("/services/")) {
      lines.push(`import { ${imp.names.join(", ")} } from '${from}';`)
      for (const name of imp.names) {
        serviceImports.push({ name, from })
      }
    } else if (from.includes("/config/")) {
      lines.push(`import { ${imp.names.join(", ")} } from '${from}';`)
    } else {
      lines.push(`import type { ${imp.names.join(", ")} } from '${from}';`)
    }
  }

  lines.push("")

  // Class declaration
  const ext = file.extends ? ` extends ${file.extends}` : ""
  lines.push(`export class ${file.className}${ext} {`)

  // Service instances as private readonly properties
  for (const svc of serviceImports) {
    const propName = svc.name.charAt(0).toLowerCase() + svc.name.slice(1)
    lines.push(`  private readonly ${propName}: ${svc.name} = new ${svc.name}();`)
  }

  if (serviceImports.length > 0) lines.push("")

  // Public properties
  for (const prop of file.publicProperties) {
    const prefix = prop.readonly ? "readonly " : ""
    lines.push(`  public ${prefix}${prop.name}!: ${prop.type};`)
  }

  if (file.publicProperties.length > 0) lines.push("")

  // Constructor
  if (file.constructorParams || file.extends) {
    lines.push(`  constructor(${file.constructorParams}) {`)
    if (file.extends?.startsWith("Phaser.Scene")) {
      lines.push(`    super({ key: '${file.className}' });`)
    } else if (file.extends?.startsWith("Phaser.")) {
      const paramNames = file.constructorParams
        .split(",")
        .map((p) => p.trim().split(":")[0].trim())
        .filter(Boolean)
      lines.push(`    super(${paramNames.join(", ")}, '__placeholder');`)
    }
    lines.push("  }")
    lines.push("")
  }

  // Public methods with empty bodies
  for (const method of file.publicMethods) {
    lines.push(`  ${method.name}(${method.params}): ${method.returnType} {`)
    lines.push("    // TODO: implement")
    lines.push("  }")
    lines.push("")
  }

  lines.push("}")

  return lines.join("\n")
}
