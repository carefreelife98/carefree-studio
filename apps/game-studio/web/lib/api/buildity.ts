import { getApiUrl } from "@/lib/api-url"
import type {
  ChipGenerateRequest,
  ChipRefreshRequest,
  PrdBuildRequest,
  ChipCategory,
  ApiResponse,
} from "@carefree-studio/shared"
import { isApiSuccess } from "@carefree-studio/shared"

const api = () => getApiUrl()

export async function streamChips(
  request: ChipGenerateRequest,
  signal?: AbortSignal
): Promise<Response> {
  const res = await fetch(`${api()}/api/buildity/chips/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  return res
}

export async function refreshChips(request: ChipRefreshRequest): Promise<ChipCategory> {
  const res = await fetch(`${api()}/api/buildity/chips/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
  })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const json = (await res.json()) as ApiResponse<ChipCategory>
  if (!isApiSuccess(json)) throw new Error("Chip refresh failed")
  return json.data
}

export async function streamPrd(request: PrdBuildRequest, signal?: AbortSignal): Promise<Response> {
  const res = await fetch(`${api()}/api/buildity/build/stream`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(request),
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  return res
}
