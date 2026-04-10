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
