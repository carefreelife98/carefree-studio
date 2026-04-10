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

/**
 * Strips any non-code preamble that the LLM might prepend to its response.
 * Looks for the first line that starts with `import`, `export`, `//`, or `type`
 * and discards everything before it.
 *
 * Falls back to the original text if no code-start pattern is found.
 */
export function stripNonCodePreamble(text: string): string {
  const lines = text.split("\n")
  const codeStartIndex = lines.findIndex((line) => {
    const trimmed = line.trimStart()
    return (
      trimmed.startsWith("import ") ||
      trimmed.startsWith("import{") ||
      trimmed.startsWith("export ") ||
      trimmed.startsWith("// ") ||
      trimmed.startsWith("//!") ||
      trimmed.startsWith("type ") ||
      trimmed.startsWith("interface ") ||
      trimmed.startsWith("const ") ||
      trimmed.startsWith("class ") ||
      trimmed.startsWith("enum ") ||
      trimmed.startsWith("declare ")
    )
  })

  if (codeStartIndex <= 0) return text
  return lines.slice(codeStartIndex).join("\n")
}
