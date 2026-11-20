import { createMemo } from "solid-js"
import { catalogSourceLabels } from "../constants/tui"
import { countLabel, matchCount, singleLine } from "../format"
import type { Accessor } from "solid-js"
import type { MusicCore } from "../types/core"
import type { DiscoveryRun, SearchHistoryEntry } from "../types/tui"

export function createInfoState(core: Accessor<MusicCore>, reloading: Accessor<boolean>,
  history: Accessor<SearchHistoryEntry[]>, lastDiscovery: Accessor<DiscoveryRun | undefined>) {
  const historyRows = createMemo(() => history().map(({ query, count }) => ({
    query: singleLine(query),
    count: matchCount(count),
  })))

  const lastRun = createMemo(() => {
    const run = lastDiscovery()
    if (!run) return undefined

    const { query, stats } = run

    return {
      query: singleLine(query),
      candidates: countLabel(stats.candidateCount, "candidate"),
      analyzed: stats.analyzedCount,
      failed: stats.failedCount,
    }
  })

  const providersUsed = createMemo(() => lastDiscovery()?.providers
    .filter((provider) => provider.enabled)
    .map((provider) => singleLine(provider.name))
    .join(", "))

  function catalogStatus() {
    if (reloading()) return "Reloading catalog…"

    const { catalog, library } = core()
    if (catalog === "error") return "Load error"
    if (catalog === "missing") return "File missing"

    return library.length ? countLabel(library.length, "track") : "Empty catalog"
  }

  return {
    historyRows, lastRun, providersUsed, catalogStatus,
    modelLabel: () => singleLine(lastDiscovery()?.model ?? "Catalog metadata"),

    catalogError: () => reloading() ? undefined : core().error,
    catalogPath: () => singleLine(core().path),
    catalogSource: () => catalogSourceLabels[core().source],
  }
}
