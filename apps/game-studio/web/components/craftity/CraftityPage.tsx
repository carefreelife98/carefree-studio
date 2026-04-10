"use client"

import { useEffect, useRef, useState } from "react"
import type { CraftityEvent, LlmConfig } from "@carefree-studio/shared"
import { DEFAULT_LLM_CONFIG } from "@carefree-studio/shared"
import { startCraft, subscribeToCraftStream, getGameFiles } from "@/lib/api/craftity"
import { useWebContainer } from "./useWebContainer"
import { GamePreview } from "./GamePreview"
import { GenerationProgress } from "./GenerationProgress"

export function CraftityPage() {
  const [events, setEvents] = useState<CraftityEvent[]>([])
  const [latestMessage, setLatestMessage] = useState("")
  const [craftError, setCraftError] = useState<string | null>(null)
  const { state: wcState, mountAndRun, teardown } = useWebContainer()
  const cleanupRef = useRef<(() => void) | null>(null)
  const startedRef = useRef(false)

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true

    const abortController = new AbortController()
    const prdMarkdown = localStorage.getItem("craftity-prd") ?? ""
    const storedLlm = localStorage.getItem("craftity-llm")
    const llm: LlmConfig = storedLlm
      ? (JSON.parse(storedLlm) as LlmConfig)
      : DEFAULT_LLM_CONFIG

    const run = async () => {
      try {
        const { streamId } = await startCraft({ prdMarkdown, llm })
        if (abortController.signal.aborted) return

        const cleanup = subscribeToCraftStream(streamId, {
          onEvent: (event) => {
            setEvents((prev) => {
              const next = [...prev, event]
              return next.length > 200 ? next.slice(-200) : next
            })
            if (event.type === "status") {
              setLatestMessage(event.message)
            }
          },
          onDone: async (gameId) => {
            setLatestMessage("파일 로드 중...")
            try {
              const files = await getGameFiles(gameId)
              await mountAndRun(files)
            } catch (err) {
              setCraftError(err instanceof Error ? err.message : "파일 로드 실패")
            }
          },
          onError: (message) => {
            setCraftError(message)
          },
        })

        cleanupRef.current = cleanup
      } catch (err) {
        if (abortController.signal.aborted) return
        setCraftError(err instanceof Error ? err.message : "게임 생성 시작 실패")
      }
    }

    void run()

    return () => {
      abortController.abort()
      cleanupRef.current?.()
      teardown()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const displayError = craftError ?? wcState.error

  return (
    <div className="flex h-[calc(100vh-4rem)]">
      <div className="flex-1 p-4">
        <GamePreview url={wcState.url} status={wcState.status} error={wcState.error} />
      </div>
      <div className="w-[400px] border-l overflow-y-auto">
        <GenerationProgress
          events={events}
          latestMessage={latestMessage}
          error={displayError}
        />
      </div>
    </div>
  )
}
