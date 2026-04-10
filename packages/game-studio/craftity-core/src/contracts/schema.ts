// src/contracts/schema.ts

import * as ts from "typescript"
import { z } from "zod"

// ── TypeScript 구문 검증 헬퍼 ──

export function isValidTsParams(val: string): boolean {
  if (val.trim() === "") return true
  try {
    const source = `declare function __check(${val}): void`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

export function isValidTsType(val: string): boolean {
  try {
    const source = `declare const __check: ${val}`
    const sf = ts.createSourceFile("check.ts", source, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

export function isValidTsDeclarations(val: string): boolean {
  try {
    const sf = ts.createSourceFile("check.ts", val, ts.ScriptTarget.Latest, true)
    return sf.parseDiagnostics.length === 0
  } catch { return false }
}

// ── AST 기반 export 이름 추출 ──

export function extractExportNames(kind: "class" | "declarations", className?: string, rawDeclarations?: string): string[] {
  if (kind === "class" && className) return [className]
  if (kind === "declarations" && rawDeclarations) {
    const sf = ts.createSourceFile("tmp.ts", rawDeclarations, ts.ScriptTarget.Latest, true)
    const names: string[] = []
    sf.forEachChild((node) => {
      const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined
      const hasExport = mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      if (!hasExport) return
      if (ts.isInterfaceDeclaration(node) || ts.isTypeAliasDeclaration(node) ||
          ts.isClassDeclaration(node) || ts.isEnumDeclaration(node)) {
        if (node.name) names.push(node.name.text)
      }
      if (ts.isVariableStatement(node)) {
        for (const decl of node.declarationList.declarations) {
          if (ts.isIdentifier(decl.name)) names.push(decl.name.text)
        }
      }
    })
    return names
  }
  return []
}

// ── import 경로 해석 ──

export function resolveImportPath(fromFile: string, importFrom: string): string {
  const fromDir = fromFile.split("/").slice(0, -1).join("/")
  const segments = [...fromDir.split("/"), ...importFrom.replace(/\.js$/, "").split("/")]
  const resolved: string[] = []
  for (const seg of segments) {
    if (seg === "..") resolved.pop()
    else if (seg !== ".") resolved.push(seg)
  }
  return resolved.join("/") + ".d.ts"
}

// ── Phaser base class 허용 목록 ──

export const VALID_PHASER_BASES = new Set([
  "Phaser.Scene",
  "Phaser.GameObjects.Sprite",
  "Phaser.GameObjects.Container",
  "Phaser.GameObjects.Graphics",
  "Phaser.GameObjects.Text",
  "Phaser.GameObjects.Image",
  "Phaser.Physics.Arcade.Sprite",
  "Phaser.Physics.Arcade.Image",
])

// ── Zod 스키마 ──

const ContractImportSchema = z.object({
  names: z.array(z.string().min(1)),
  from: z.string().regex(/\.js$/, "import 경로는 .js로 끝나야 합니다"),
})

const ContractMethodSchema = z.object({
  name: z.string().min(1),
  params: z.string().refine(isValidTsParams, "Invalid TypeScript parameter syntax"),
  returnType: z.string().refine(isValidTsType, "Invalid TypeScript return type"),
})

const ContractPropertySchema = z.object({
  name: z.string().min(1),
  type: z.string().refine(isValidTsType, "Invalid TypeScript type"),
  readonly: z.boolean(),
})

const ClassContractSchema = z.object({
  kind: z.literal("class"),
  path: z.string().regex(/\.d\.ts$/),
  imports: z.array(ContractImportSchema),
  className: z.string().min(1),
  extends: z.string().optional(),
  constructorParams: z.string().refine(isValidTsParams, "Invalid constructor params"),
  publicMethods: z.array(ContractMethodSchema),
  publicProperties: z.array(ContractPropertySchema),
})

const DeclarationsContractSchema = z.object({
  kind: z.literal("declarations"),
  path: z.string().regex(/\.d\.ts$/),
  imports: z.array(ContractImportSchema),
  rawDeclarations: z.string().refine(isValidTsDeclarations, "Invalid TypeScript declarations"),
})

export const ContractFileSchema = z.discriminatedUnion("kind", [
  ClassContractSchema,
  DeclarationsContractSchema,
])

export type ContractFile = z.infer<typeof ContractFileSchema>

export const ContractsOutputSchema = z.object({
  files: z.array(ContractFileSchema),
}).refine((data) => {
  for (const file of data.files) {
    if (file.kind === "class" && file.extends) {
      if (!VALID_PHASER_BASES.has(file.extends)) return false
    }
  }
  return true
}, "extends must reference a valid Phaser base class")
.refine((data) => {
  const filePaths = new Set(data.files.map((f) => f.path))
  for (const file of data.files) {
    for (const imp of file.imports) {
      const resolved = resolveImportPath(file.path, imp.from)
      if (!filePaths.has(resolved)) return false
    }
  }
  return true
}, "Import path references a file that doesn't exist in contracts")
.refine((data) => {
  const exportMap = new Map<string, string[]>()
  for (const file of data.files) {
    const names = file.kind === "class"
      ? extractExportNames("class", file.className)
      : extractExportNames("declarations", undefined, file.rawDeclarations)
    exportMap.set(file.path, names)
  }
  for (const file of data.files) {
    for (const imp of file.imports) {
      const resolved = resolveImportPath(file.path, imp.from)
      const exports = exportMap.get(resolved) ?? []
      for (const name of imp.names) {
        if (!exports.includes(name)) return false
      }
    }
  }
  return true
}, "Imported name is not exported by the target file")
