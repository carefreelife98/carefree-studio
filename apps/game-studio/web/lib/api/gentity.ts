import { getApiUrl } from "@/lib/api-url"
import type { GentityReport, AnalyzeRequest, ApiResponse } from "@carefree-studio/shared"
import { isApiSuccess } from "@carefree-studio/shared"

const api = () => getApiUrl()

interface AnalyzeGameData {
  analysisId: string
}

export async function analyzeGame(request: AnalyzeRequest): Promise<AnalyzeGameData> {
  const res = await fetch(`${api()}/api/gentity/analyze`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as ApiResponse<AnalyzeGameData>
  if (!isApiSuccess(json)) throw new Error("Failed to start analysis")
  return json.data
}

export async function getAnalysisResult(analysisId: string): Promise<GentityReport | null> {
  const res = await fetch(`${api()}/api/gentity/result/${analysisId}`)
  if (!res.ok) return null
  const json = (await res.json()) as ApiResponse<GentityReport>
  if (!isApiSuccess(json)) return null
  return json.data
}

export function createAnalysisEventSource(analysisId: string): EventSource {
  return new EventSource(`${api()}/api/gentity/analyze/${analysisId}/events`)
}

export interface KeywordSuggestion {
  keyword: string
  genre: string
  description: string
}

interface SuggestKeywordsData {
  suggestions: KeywordSuggestion[]
}

export async function suggestKeywords(): Promise<KeywordSuggestion[]> {
  const res = await fetch(`${api()}/api/gentity/suggest-keywords`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as SuggestKeywordsData
  return json.suggestions
}
