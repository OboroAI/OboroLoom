import { createMemo } from "solid-js"
import { queueOrigins } from "../constants/memory-copy"
import { matchCount, singleLine } from "../format"
import { describeRequest } from "../search-input"
import type { Track } from "../types/core"
import type { MemoryCommand, MemorySection } from "../types/memory"
import type { SearchRequest } from "../types/search"
import type { createLibraryActions } from "./library-actions"
import type { createSearchState } from "./search"

export function createMemorySections(search: ReturnType<typeof createSearchState>, actions: ReturnType<typeof createLibraryActions>) {
  function requestCommands(request: SearchRequest): MemoryCommand[] {
    if (!describeRequest(request)) return []
    return [
      { key: "return", label: "Replay", run: () => actions.replay(request) },
      { key: "o", label: "Options", run: () => actions.openOptions(request) },
    ]
  }

  function playCommand(track: Track, primary: boolean): MemoryCommand[] {
    const audio = track.canPreview ?? track.hasAudio
    // Older favorite snapshots can still resolve audio by ID without carrying a preview flag.
    if (audio === false && !track.url) return []
    return [{
      key: primary ? "return" : "p", alias: primary ? "p" : undefined,
      label: !audio && track.url ? "Open link" : "Play", run: () => actions.play(track),
    }]
  }

  return createMemo(() => {
    const queue = actions.queue()
    const queueCommands = queue.some(({ track }) => track.canPreview ?? track.hasAudio)
      ? [{ key: "y", label: "Play queue", run: actions.playQueue }]
      : []
    const groups: MemorySection[] = [
      {
        label: "Credits and links",
        rows: actions.details().map((title, index) => ({ id: `credit:${index}`, title, credit: true })),
      },
      {
        label: "Smart queue",
        rows: queue.map(({ track, source, reason }) => ({
          id: `queue:${track.id}`, title: singleLine(track.title), artist: singleLine(track.artist),
          origin: [...new Set([source, reason])].map(label => queueOrigins[label] ?? singleLine(label)),
          commands: [...playCommand(track, true), ...queueCommands],
        })),
      },
      {
        label: "Saved searches",
        rows: search.history().map(entry => ({
          id: entry.id, title: singleLine(describeRequest(entry.request)), count: matchCount(entry.results.length),
          commands: requestCommands(entry.request),
        })),
      },
      {
        label: "Liked tracks",
        rows: search.likes().map(entry => {
          const replay = requestCommands(entry.request)
          return {
            id: `rating:${entry.searchId}:${entry.trackId}`, title: singleLine(entry.track.title), artist: singleLine(entry.track.artist),
            commands: [
              ...playCommand(entry.track, !replay.length),
              ...replay,
              { key: "d", label: "Remove", run: () => void search.rate(entry.searchId, entry.trackId, "remove") },
            ],
          }
        }),
      },
    ]
    return groups.filter(group => group.rows.length)
  })
}
