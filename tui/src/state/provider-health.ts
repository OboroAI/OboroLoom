import { createSignal, onCleanup } from "solid-js"
import type { Accessor } from "solid-js"
import { errorMessage } from "../format"
import type { MusicCore } from "../types/core"
import type { ProviderCardId, ProviderHealth } from "../types/integrations"

export function createProviderHealth(core: Accessor<MusicCore>) {
  const [results, setResults] = createSignal<
    Partial<Record<ProviderCardId, ProviderHealth>>
  >({})
  const requests = new Map<ProviderCardId, AbortController>()

  function report(id: ProviderCardId, result: ProviderHealth) {
    setResults((previous) => ({ ...previous, [id]: result }))
  }

  function cancel(id: ProviderCardId) {
    const request = requests.get(id)
    if (!request) return false

    requests.delete(id)
    request.abort()
    report(id, { phase: "cancelled" })

    return true
  }

  function invalidate(id: ProviderCardId) {
    cancel(id)
    report(id, { phase: "unchecked" })
  }

  function reset() {
    for (const request of requests.values()) request.abort()
    requests.clear()
    setResults({})
  }

  onCleanup(reset)

  async function inspect(
    id: ProviderCardId,
    signal: AbortSignal,
  ): Promise<ProviderHealth> {
    if (id !== "local") {
      const message = await core().checkProvider(id, signal, {
        allowDisabled: true,
      })

      return { phase: "available", message }
    }

    const { catalog, count, error } = await core().inspectCatalog(signal)
    if (catalog === "error") return { phase: "error", message: error }
    if (catalog === "missing") return { phase: "missing" }

    return { phase: count ? "available" : "empty", count }
  }

  async function check(id: ProviderCardId) {
    if (requests.has(id)) return
    if (
      id !== "local" &&
      !core().providerStatus.find((source) => source.id === id)?.configured
    )
      return

    const controller = new AbortController()
    requests.set(id, controller)
    report(id, { phase: "checking" })

    try {
      const result = await inspect(id, controller.signal)
      if (requests.get(id) !== controller) return

      report(id, { ...result, checkedAt: Date.now() })
    } catch (cause) {
      if (requests.get(id) !== controller) return

      report(id, {
        phase: "error",
        message: errorMessage(cause),
        checkedAt: Date.now(),
      })
    } finally {
      if (requests.get(id) === controller) requests.delete(id)
    }
  }

  return { results, check, cancel, invalidate, reset }
}
