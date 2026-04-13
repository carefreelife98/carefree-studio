// src/utils/generate-file.utils.ts

import { HumanMessage, SystemMessage, AIMessage } from "@langchain/core/messages"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { stripMarkdownCodeBlock, stripNonCodePreamble } from "./strip-markdown.js"
import { logger } from "../logger.js"
import type { LlmModel } from "../llm/factory.js"
import type { GeneratedFile } from "@carefree-studio/shared"

/**
 * Extracts text content from an LLM response, handling both string and
 * ContentBlock[] response formats.
 */
export function extractTextContent(content: string | Array<Record<string, unknown>>): string {
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .filter((block): block is { type: "text"; text: string } =>
      typeof block === "object" && block !== null && "type" in block && block.type === "text"
    )
    .map((block) => block.text)
    .join("")
}

/**
 * Detects if the LLM response was truncated (hit token limit).
 * Checks both LangChain metadata and code completeness heuristics.
 */
export function isTruncated(response: AIMessage, code: string): boolean {
  // Check LangChain response metadata for finish_reason/stop_reason
  const meta = response.response_metadata as Record<string, unknown> | undefined
  if (meta) {
    const finishReason = meta.finish_reason ?? meta.stop_reason
    if (finishReason === "length" || finishReason === "max_tokens") {
      return true
    }
  }

  // Heuristic: code doesn't end with a balanced structure
  const trimmed = code.trimEnd()
  if (trimmed.length === 0) return false

  // Count braces — if unbalanced, it's truncated
  let braceDepth = 0
  for (const ch of trimmed) {
    if (ch === "{") braceDepth++
    else if (ch === "}") braceDepth--
  }
  if (braceDepth > 0) return true

  // Check if last line is a fragment (no semicolon, no brace, no comment)
  const lastLine = trimmed.split("\n").pop()?.trim() ?? ""
  if (lastLine.length > 0 && !lastLine.endsWith("}") && !lastLine.endsWith(";") &&
      !lastLine.endsWith("*/") && !lastLine.endsWith("//") && lastLine !== "") {
    return true
  }

  return false
}

const MAX_CONTINUATIONS = 3

/**
 * Generates a single TypeScript source file using an LLM.
 * Automatically continues generation if the output is truncated.
 */
export async function generateSingleFile(
  model: LlmModel,
  filePath: string,
  description: string,
  dependencies: string,
  assetManifest: string,
  phase: number
): Promise<GeneratedFile> {
  const systemPrompt = buildGenerateFilePrompt(phase, description, dependencies, assetManifest)
  const hasScaffold = dependencies.includes("[SCAFFOLD]")

  logger.info(`[generate] ${filePath} | scaffold=${hasScaffold} | phase=${phase}`)

  const humanMessage = hasScaffold
    ? `Complete the scaffold code for: ${filePath}\n\nThe [SCAFFOLD] section contains the starting code. Keep ALL imports, class declaration, and service instances exactly as provided. Fill in the method bodies and add any needed private helper methods.\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
    : `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`

  const messages: (SystemMessage | HumanMessage | AIMessage)[] = [
    new SystemMessage(systemPrompt),
    new HumanMessage(humanMessage),
  ]

  let fullCode = ""

  for (let attempt = 0; attempt <= MAX_CONTINUATIONS; attempt++) {
    const response = await model.invoke(messages)
    const raw = extractTextContent(response.content as string | Array<Record<string, unknown>>)
    const cleaned = attempt === 0
      ? stripNonCodePreamble(stripMarkdownCodeBlock(raw))
      : stripNonCodePreamble(stripMarkdownCodeBlock(raw))

    fullCode += cleaned

    const meta = response.response_metadata as Record<string, unknown> | undefined
    const finishReason = meta?.finish_reason ?? meta?.stop_reason ?? "unknown"
    const lineCount = fullCode.split("\n").length
    const truncated = isTruncated(response, fullCode)

    logger.info(`[generate] ${filePath} | attempt=${attempt} | finish_reason=${String(finishReason)} | lines=${lineCount} | truncated=${truncated}`)

    if (!truncated) {
      break
    }

    logger.warn(`[generate] ${filePath} | TRUNCATED — continuing (${attempt + 1}/${MAX_CONTINUATIONS})`)

    if (attempt < MAX_CONTINUATIONS) {
      // Add the partial response and continuation prompt to the conversation
      messages.push(new AIMessage(raw))
      messages.push(new HumanMessage(
        "The code was cut off. Continue EXACTLY from where you stopped. " +
        "Output ONLY the remaining TypeScript code — no repetition of previous code, no explanations."
      ))
    }
  }

  const finalLines = fullCode.split("\n").length
  const hasServiceImport = fullCode.includes("from '../services/") || fullCode.includes('from "../services/')
  const hasInlineService = /^class \w+Service/m.test(fullCode) && filePath.includes("/scenes/")
  logger.info(`[generate] ${filePath} DONE | lines=${finalLines} | hasServiceImport=${hasServiceImport} | hasInlineService=${hasInlineService}`)
  if (hasInlineService) {
    logger.warn(`[generate] ${filePath} — WARNING: scene contains inline service class definition, scaffold may have been ignored`)
  }

  return { path: filePath, content: fullCode }
}
