// src/utils/method-generator.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { stripMarkdownCodeBlock, stripNonCodePreamble } from "./strip-markdown.js"
import { extractTextContent } from "./generate-file.utils.js"
import { buildDependencies } from "./prompt-context.js"
import { logger } from "../logger.js"
import type { LlmModel } from "../llm/factory.js"
import type { GeneratedFile } from "@carefree-studio/shared"

// ── Types ──

export interface MethodResult {
  methodName: string
  fields: string[]
  methodBody: string
  helpers: string[]
}

export interface MethodSpec {
  name: string
  params: string
  returnType: string
}

// ── Section Markers ──

const SECTION_MARKERS = {
  FIELDS: "// --- FIELDS ---",
  METHOD: "// --- METHOD ---",
  HELPERS: "// --- HELPERS ---",
} as const

// ── Parser ──

export function parseMethodResponse(raw: string, methodName: string): MethodResult {
  const cleaned = stripNonCodePreamble(stripMarkdownCodeBlock(raw)).trim()

  const { FIELDS: fieldsMarker, METHOD: methodMarker, HELPERS: helpersMarker } = SECTION_MARKERS

  const hasMarkers = cleaned.includes(methodMarker)

  if (!hasMarkers) {
    return { methodName, fields: [], methodBody: cleaned, helpers: [] }
  }

  const fieldsStart = cleaned.indexOf(fieldsMarker)
  const methodStart = cleaned.indexOf(methodMarker)
  const helpersStart = cleaned.indexOf(helpersMarker)

  // Fields section
  const fields: string[] = []
  if (fieldsStart !== -1) {
    const fieldsEnd = methodStart !== -1 ? methodStart : helpersStart !== -1 ? helpersStart : cleaned.length
    const fieldsContent = cleaned.slice(fieldsStart + fieldsMarker.length, fieldsEnd).trim()
    if (fieldsContent) {
      fields.push(...fieldsContent.split("\n").map((l) => l.trimEnd()).filter((l) => l.length > 0))
    }
  }

  // Method section
  let methodBody = ""
  if (methodStart !== -1) {
    const methodEnd = helpersStart !== -1 ? helpersStart : cleaned.length
    methodBody = cleaned.slice(methodStart + methodMarker.length, methodEnd).trim()
  }

  // Helpers section
  const helpers: string[] = []
  if (helpersStart !== -1) {
    const helpersContent = cleaned.slice(helpersStart + helpersMarker.length).trim()
    if (helpersContent) {
      const helperBlocks = helpersContent.split(/\n(?=\s*private\s)/).filter((b) => b.trim().length > 0)
      helpers.push(...helperBlocks)
    }
  }

  return { methodName, fields, methodBody, helpers }
}

// ── Assembler ──

export function assembleFile(scaffold: string, results: MethodResult[]): string {
  let code = scaffold

  // 1. Collect all fields and insert before constructor
  const allFields = results.flatMap((r) => r.fields).filter((f) => f.trim().length > 0)
  if (allFields.length > 0) {
    const fieldsBlock = allFields.map((f) => (f.startsWith("  ") ? f : `  ${f}`)).join("\n")
    const constructorMatch = code.match(/^(\s*constructor\s*\()/m)
    const firstMethodMatch = code.match(/^(\s*(?:preload|create|update)\s*\()/m)
    const insertPoint = constructorMatch ?? firstMethodMatch
    if (insertPoint?.index != null) {
      code = code.slice(0, insertPoint.index) + fieldsBlock + "\n\n" + code.slice(insertPoint.index)
    }
  }

  // 2. Replace each TODO method with the actual implementation
  for (const result of results) {
    if (!result.methodBody) continue
    const escapedName = result.methodName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
    const todoPattern = new RegExp(
      `([ \\t]*)${escapedName}\\s*\\([^)]*\\)\\s*:\\s*[^{]+\\{[\\s\\S]*?// TODO: implement[\\s\\S]*?\\}`,
      "m"
    )
    const match = code.match(todoPattern)
    if (match) {
      const indent = match[1] || "  "
      const indentedBody = result.methodBody
        .split("\n")
        .map((line) => {
          if (line.trim().length === 0) return ""
          return line.startsWith(indent) ? line : `${indent}${line}`
        })
        .join("\n")
      code = code.replace(match[0], indentedBody)
    }
  }

  // 3. Insert all helpers before the closing brace of the class
  const allHelpers = results.flatMap((r) => r.helpers).filter((h) => h.trim().length > 0)
  if (allHelpers.length > 0) {
    const helpersBlock = allHelpers
      .map((h) =>
        h
          .split("\n")
          .map((line) => {
            if (line.trim().length === 0) return ""
            return line.startsWith("  ") ? line : `  ${line}`
          })
          .join("\n")
      )
      .join("\n\n")
    const lastBraceIndex = code.lastIndexOf("}")
    if (lastBraceIndex !== -1) {
      code = code.slice(0, lastBraceIndex) + "\n" + helpersBlock + "\n" + code.slice(lastBraceIndex)
    }
  }

  return code
}

// ── Generator ──

export async function generateFileByMethods(
  model: LlmModel,
  filePath: string,
  description: string,
  scaffold: string,
  methods: MethodSpec[],
  contracts: GeneratedFile[],
  foundationFiles: GeneratedFile[],
  samePhaseFiles?: GeneratedFile[],
  hasServices?: boolean
): Promise<GeneratedFile> {
  logger.info(`[method-gen] ${filePath} | methods=${methods.map((m) => m.name).join(",")}`)

  const results: MethodResult[] = []
  let accumulatedCode = ""

  for (const method of methods) {
    logger.info(`[method-gen] ${filePath}.${method.name}() — generating`)

    const context = buildMethodContext({
      filePath,
      description,
      scaffold,
      method,
      contracts,
      foundationFiles,
      samePhaseFiles,
      hasServices,
      previousMethods: accumulatedCode,
    })

    const humanMessage = [
      `Implement the ${method.name}() method for ${filePath.split("/").pop()?.replace(".ts", "")}.`,
      "",
      "Return your response in this EXACT format:",
      "",
      SECTION_MARKERS.FIELDS,
      "(any private field declarations this method needs, e.g. private player!: Player;)",
      "(omit this section entirely if no fields needed)",
      "",
      SECTION_MARKERS.METHOD,
      `${method.name}(${method.params}): ${method.returnType} {`,
      "  // your implementation",
      "}",
      "",
      SECTION_MARKERS.HELPERS,
      "(any private helper methods, omit this section entirely if none needed)",
      "",
      "Output ONLY TypeScript code with section markers. No explanations, no markdown.",
    ].join("\n")

    const response = await model.invoke([
      new SystemMessage(context),
      new HumanMessage(humanMessage),
    ])

    const raw = extractTextContent(response.content as string | Array<Record<string, unknown>>)
    const result = parseMethodResponse(raw, method.name)

    const bodyLines = result.methodBody.split("\n").length
    const helperLines = result.helpers.reduce((sum, h) => sum + h.split("\n").length, 0)
    logger.info(`[method-gen] ${filePath}.${method.name}() DONE | bodyLines=${bodyLines} | helpers=${result.helpers.length} (${helperLines} lines) | fields=${result.fields.length}`)

    results.push(result)

    accumulatedCode += `\n\n// --- ${method.name}() ---\n`
    if (result.fields.length > 0) accumulatedCode += result.fields.join("\n") + "\n"
    accumulatedCode += result.methodBody
    if (result.helpers.length > 0) accumulatedCode += "\n" + result.helpers.join("\n")
  }

  const assembled = assembleFile(scaffold, results)
  const totalLines = assembled.split("\n").length
  logger.info(`[method-gen] ${filePath} ASSEMBLED | totalLines=${totalLines}`)

  return { path: filePath, content: assembled }
}

// ── Context Builder ──

function buildMethodContext(options: {
  filePath: string
  description: string
  scaffold: string
  method: MethodSpec
  contracts: GeneratedFile[]
  foundationFiles: GeneratedFile[]
  samePhaseFiles?: GeneratedFile[]
  hasServices?: boolean
  previousMethods: string
}): string {
  const { filePath, description, scaffold, method, contracts, foundationFiles, samePhaseFiles, hasServices, previousMethods } = options

  const sections: string[] = []

  sections.push([
    `You are implementing the ${method.name}() method for a Phaser 3 game scene: ${filePath}`,
    "",
    `Scene description: ${description}`,
  ].join("\n"))

  sections.push([
    "[SCAFFOLD — class structure with service instances]",
    "```typescript",
    scaffold,
    "```",
  ].join("\n"))

  if (previousMethods.trim()) {
    sections.push([
      "[ALREADY IMPLEMENTED — methods generated so far]",
      "You can use this.* fields and helpers defined here.",
      "```typescript",
      previousMethods.trim(),
      "```",
    ].join("\n"))
  }

  const deps = buildDependencies({
    currentFilePath: filePath,
    contracts,
    foundationFiles,
    samePhaseFiles,
    hasServices,
  })
  sections.push(deps)

  return sections.join("\n\n")
}
