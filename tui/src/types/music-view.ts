import type { createMusicPane } from "../state/music-pane"
import type { StateProps, TrackDetailsProps, TrackRowProps } from "./tui"

export type MusicRowProps = TrackRowProps & {
  showArtist: boolean
  group: boolean
  number: number
}

export type TrackAction = {
  key: string
  label: string
  run: () => void
}

export type LibraryPickCount = { name: string; count: number }

export type DiscoveryPick = {
  name: string
  count?: number
  meter?: string
}

export type TrackMetadataProps = TrackDetailsProps & { t: (label: string) => string }

export type SearchToolsProps = StateProps & { pane: ReturnType<typeof createMusicPane> }
