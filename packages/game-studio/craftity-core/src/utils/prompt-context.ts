// src/utils/prompt-context.ts

import type { GeneratedFile } from "@carefree-studio/shared"

/**
 * Finds the .d.ts contract matching a .ts file path.
 * "src/objects/Player.ts" → finds "src/objects/Player.d.ts" in contracts.
 */
export function findContractForFile(contracts: GeneratedFile[], tsFilePath: string): string | null {
  const dtsPath = tsFilePath.replace(/\.ts$/, ".d.ts")
  const contract = contracts.find((c) => c.path === dtsPath)
  return contract?.content ?? null
}

interface BuildDependenciesOptions {
  /** Current file being generated (e.g. "src/objects/Player.ts") */
  currentFilePath: string
  /** All .d.ts contracts for the project */
  contracts: GeneratedFile[]
  /** types/index.ts + config/constants.ts actual code */
  foundationFiles: GeneratedFile[]
  /** Previous files from same generation phase (e.g. BootScene when generating MenuScene) */
  samePhaseFiles?: GeneratedFile[]
  /** Whether the project has services (triggers delegation constraint) */
  hasServices?: boolean
  /** Scaffold code to complete (placed after YOUR CONTRACT, before PROJECT CONTRACTS) */
  scaffold?: string
}

/**
 * Builds the structured dependencies string for LLM prompts.
 * 4 sections: YOUR CONTRACT / PROJECT CONTRACTS / FOUNDATION CODE / CONSTRAINTS
 */
export function buildDependencies(options: BuildDependenciesOptions): string {
  const { currentFilePath, contracts, foundationFiles, samePhaseFiles, hasServices, scaffold } = options
  const sections: string[] = []

  // Section 1: YOUR CONTRACT
  const myContract = findContractForFile(contracts, currentFilePath)
  if (myContract) {
    sections.push([
      "[YOUR CONTRACT]",
      `이 파일(${currentFilePath})이 구현해야 할 인터페이스입니다.`,
      "아래 시그니처를 정확히 구현하세요. 메서드명, 파라미터 타입, 반환 타입을 변경하지 마세요.",
      "",
      myContract,
    ].join("\n"))
  }

  // Section 1.5: SCAFFOLD
  if (scaffold) {
    sections.push([
      "[SCAFFOLD]",
      "아래 코드를 기반으로 완성하세요.",
      "import문과 class 선언은 절대 변경하지 마세요.",
      "service 프로퍼티는 이미 인스턴스화되어 있으니 this.{serviceName}으로 사용하세요.",
      "각 메서드의 TODO 주석을 실제 구현으로 교체하세요.",
      "필요한 private 메서드를 자유롭게 추가할 수 있습니다.",
      "",
      "```typescript",
      scaffold,
      "```",
    ].join("\n"))
  }

  // Section 2: PROJECT CONTRACTS
  const contractsText = contracts
    .map((c) => `// --- ${c.path} ---\n${c.content}`)
    .join("\n\n")

  sections.push([
    "[PROJECT CONTRACTS]",
    "프로젝트 전체의 인터페이스 계약입니다.",
    "다른 파일에서 export하는 클래스/타입을 import할 때 이 계약을 참고하세요.",
    "import 경로와 이름은 이 계약에 명시된 것만 사용하세요.",
    "",
    contractsText,
  ].join("\n"))

  // Section 3: FOUNDATION CODE
  if (foundationFiles.length > 0) {
    const foundationText = foundationFiles
      .map((f) => `// --- ${f.path} ---\n${f.content}`)
      .join("\n\n")

    sections.push([
      "[FOUNDATION CODE]",
      "types/index.ts와 config/constants.ts의 실제 코드입니다.",
      "enum 값, 상수 값, 타입 정의를 여기서 확인하세요.",
      "",
      foundationText,
    ].join("\n"))
  }

  // Section 3.5: SAME-PHASE CODE (scenes sequential generation)
  if (samePhaseFiles && samePhaseFiles.length > 0) {
    const samePhaseText = samePhaseFiles
      .map((f) => `// --- ${f.path} ---\n${f.content}`)
      .join("\n\n")

    sections.push([
      "[SAME-PHASE CODE]",
      "같은 단계에서 이미 생성된 파일입니다. 씬 전환 등에서 참고하세요.",
      "",
      samePhaseText,
    ].join("\n"))
  }

  // Section 4: CONSTRAINTS
  if (hasServices) {
    sections.push([
      "[CONSTRAINTS]",
      "프로젝트에 src/services/ 서비스 클래스가 존재합니다.",
      "전투 계산, 상태 관리, 보상 계산 등 비즈니스 로직은 반드시 해당 서비스를 import하여 위임하세요.",
      "Scene이나 Object에 비즈니스 로직을 직접 구현하지 마세요.",
    ].join("\n"))
  }

  return sections.join("\n\n")
}
