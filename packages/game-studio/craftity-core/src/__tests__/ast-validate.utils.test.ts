// src/__tests__/ast-validate.utils.test.ts

import { describe, it, expect, vi, beforeEach } from "vitest"

vi.mock("@langchain/openai", () => {
  const fixedCode = 'export const fixed = true;'
  const MockChatOpenAI = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(() => Promise.resolve({ content: fixedCode })),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatOpenAI: MockChatOpenAI }
})

vi.mock("@langchain/anthropic", () => {
  const MockChatAnthropic = vi.fn().mockImplementation(() => ({
    invoke: vi.fn(),
    withStructuredOutput: vi.fn(),
  }))
  return { ChatAnthropic: MockChatAnthropic }
})

import { validateAndFix } from "../utils/ast-validate.utils.js"
import { createLlmModel } from "../llm/factory.js"
import type { GeneratedFile, ValidationError } from "@carefree-studio/shared"

describe("validateAndFix", () => {
  const llmModel = createLlmModel({ provider: "openai", model: "gpt-4o-mini" })

  it("returns passed=true immediately when no errors", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "export type Foo = string;" },
    ]
    const validateFn = vi.fn((): Promise<ValidationError[]> => Promise.resolve([]))

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 1,
    })

    expect(result.validation.passed).toBe(true)
    expect(result.validation.errors).toHaveLength(0)
    expect(result.files).toEqual(files)
    expect(validateFn).toHaveBeenCalledTimes(1)
  })

  it("attempts file-level fix when validation fails", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "export type Foo = ;" },
    ]
    const error: ValidationError = {
      file: "src/types/index.ts",
      line: 1,
      column: 24,
      message: "Expression expected",
      code: 1109,
    }

    let callCount = 0
    const validateFn = vi.fn((): Promise<ValidationError[]> => {
      callCount++
      // First call returns error, subsequent calls return success
      return Promise.resolve(callCount === 1 ? [error] : [])
    })

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 1,
    })

    expect(result.validation.passed).toBe(true)
    expect(validateFn).toHaveBeenCalledTimes(2)
  })

  it("returns partial result after all retries exhausted", async () => {
    const files: GeneratedFile[] = [
      { path: "src/types/index.ts", content: "bad code" },
    ]
    const error: ValidationError = {
      file: "src/types/index.ts",
      line: 1,
      column: 1,
      message: "Cannot find name 'bad'",
      code: 2304,
    }
    const validateFn = vi.fn((): Promise<ValidationError[]> => Promise.resolve([error]))

    const result = await validateAndFix({
      files,
      allPreviousFiles: [],
      validateFn,
      model: llmModel,
      maxFileFixAttempts: 2,
      maxPhaseRegenAttempts: 0,
    })

    expect(result.validation.passed).toBe(false)
    expect(result.validation.errors).toHaveLength(1)
  })
})
