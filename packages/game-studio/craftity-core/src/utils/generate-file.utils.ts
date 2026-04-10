// src/utils/generate-file.utils.ts

import { HumanMessage, SystemMessage } from "@langchain/core/messages"
import { buildGenerateFilePrompt } from "../prompts/system-prompts.js"
import { stripMarkdownCodeBlock, stripNonCodePreamble } from "./strip-markdown.js"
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
 * Generates a single TypeScript source file using an LLM.
 * Shared by all generation nodes.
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
  const response = await model.invoke([
    new SystemMessage(systemPrompt),
    new HumanMessage(
      `Generate the complete TypeScript source file for: ${filePath}\n\nOutput ONLY pure TypeScript code — no markdown code blocks, no backticks, no explanations.`
    ),
  ])

  const raw = extractTextContent(response.content as string | Array<Record<string, unknown>>)
  return { path: filePath, content: stripNonCodePreamble(stripMarkdownCodeBlock(raw)) }
}
