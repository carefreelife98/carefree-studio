// src/utils/ast-validate.utils.ts

import { AST_VALIDATE_FIX_PROMPT } from "../prompts/system-prompts.js"
import { stripMarkdownCodeBlock, stripNonCodePreamble } from "./strip-markdown.js"
import { extractTextContent } from "./generate-file.utils.js"
import type { LlmModel } from "../llm/factory.js"
import type { GeneratedFile, ValidationError, ValidationResult } from "@carefree-studio/shared"

export interface ValidateAndFixParams {
  /** Files generated in the current phase */
  files: GeneratedFile[]
  /** Files from all previous phases (used as context for validation + fix prompts) */
  allPreviousFiles: GeneratedFile[]
  /** TypeScript validation function (injected dependency) */
  validateFn: (files: GeneratedFile[]) => Promise<ValidationError[]>
  /** LLM model for fix attempts */
  model: LlmModel
  /** Max file-level fix attempts per cycle (default 2) */
  maxFileFixAttempts?: number
  /** Optional progress callback */
  onProgress?: (message: string) => void
}

export interface ValidateAndFixResult {
  files: GeneratedFile[]
  validation: ValidationResult
}

/**
 * Validates files cumulatively (allPreviousFiles + current files) and attempts
 * file-level LLM fixes for errors in the current phase's files only.
 */
export async function validateAndFix(params: ValidateAndFixParams): Promise<ValidateAndFixResult> {
  const {
    files: initialFiles,
    allPreviousFiles,
    validateFn,
    model,
    maxFileFixAttempts = 2,
    onProgress,
  } = params

  let currentFiles = [...initialFiles]
  const currentFilePaths = new Set(currentFiles.map((f) => f.path))

  for (let attempt = 0; attempt <= maxFileFixAttempts; attempt++) {
    onProgress?.(`검증 중 (시도 ${attempt + 1}/${maxFileFixAttempts + 1})`)

    // Cumulative validation: all previous phases + current phase
    const allFiles = [...allPreviousFiles, ...currentFiles]
    const errors = await validateFn(allFiles)

    // Only care about errors in current phase files
    const phaseErrors = errors.filter((e) => currentFilePaths.has(e.file))

    // Log errors for debugging
    if (phaseErrors.length > 0) {
      onProgress?.(`TSC 오류 ${phaseErrors.length}개 발견:`)
      for (const e of phaseErrors.slice(0, 5)) {
        onProgress?.(`  ${e.file}:${e.line} — TS${e.code}: ${e.message}`)
      }
      if (phaseErrors.length > 5) {
        onProgress?.(`  ... 외 ${phaseErrors.length - 5}개`)
      }
    }

    if (phaseErrors.length === 0) {
      return {
        files: currentFiles,
        validation: { passed: true, errors: [], attempt: attempt + 1 },
      }
    }

    // Last attempt — return with errors
    if (attempt === maxFileFixAttempts) {
      return {
        files: currentFiles,
        validation: { passed: false, errors: phaseErrors, attempt: attempt + 1 },
      }
    }

    // Too many errors = structural problem, skip fix attempts
    const MAX_FIXABLE_ERRORS = 10
    if (phaseErrors.length > MAX_FIXABLE_ERRORS) {
      onProgress?.(`오류 ${phaseErrors.length}개 > 임계값 ${MAX_FIXABLE_ERRORS}, 수정 생략`)
      return {
        files: currentFiles,
        validation: { passed: false, errors: phaseErrors, attempt: attempt + 1 },
      }
    }

    // Fix each file with errors
    onProgress?.(`${phaseErrors.length}개 오류 수정 중 (시도 ${attempt + 1})`)

    const errorFilePaths = [...new Set(phaseErrors.map((e) => e.file))]

    for (const filePath of errorFilePaths) {
      const fileErrors = phaseErrors.filter((e) => e.file === filePath)
      const targetFile = currentFiles.find((f) => f.path === filePath)
      if (!targetFile) continue

      const errorMessages = fileErrors
        .map((e) => `[${e.file}:${e.line}:${e.column}] TS${e.code}: ${e.message}`)
        .join("\n")

      const contextFiles = [...allPreviousFiles, ...currentFiles.filter((f) => f.path !== filePath)]
      const otherFilesStr = contextFiles
        .map((f) => `// === ${f.path} ===\n${f.content}`)
        .join("\n\n")

      const userMessage = [
        `## File to Fix: ${targetFile.path}`,
        "",
        "### Current Source Code",
        "```typescript",
        targetFile.content,
        "```",
        "",
        "### TypeScript Compiler Errors",
        "```",
        errorMessages,
        "```",
        "",
        "### Other Project Files (for context)",
        "```typescript",
        otherFilesStr,
        "```",
      ].join("\n")

      const response = await model.invoke([
        { role: "system", content: AST_VALIDATE_FIX_PROMPT },
        { role: "user", content: userMessage },
      ])

      const rawContent = extractTextContent(response.content as string | Array<Record<string, unknown>>)
      const fixedContent = stripNonCodePreamble(stripMarkdownCodeBlock(rawContent))

      currentFiles = currentFiles.map((f) =>
        f.path === filePath ? { ...f, content: fixedContent } : f
      )
    }
  }

  // Unreachable fallback
  return {
    files: currentFiles,
    validation: {
      passed: false,
      errors: await validateFn([...allPreviousFiles, ...currentFiles]),
      attempt: maxFileFixAttempts + 1,
    },
  }
}
