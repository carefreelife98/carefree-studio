// src/utils/strip-markdown.ts

/**
 * Strips markdown code block wrappers if the LLM accidentally wraps output.
 * Handles: ```typescript, ```ts, ```js, ```javascript, bare ```
 */
export function stripMarkdownCodeBlock(text: string): string {
  const trimmed = text.trim()
  const fencePattern = /^```(?:typescript|ts|js|javascript)?\n([\s\S]*?)\n?```$/
  const match = trimmed.match(fencePattern)
  return match ? match[1].trim() : trimmed
}
