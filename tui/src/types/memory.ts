import type { memoryCards } from "../constants/tui"
import type { RatedEntry, SearchRequest } from "./search"
import type { ButtonProps, StateProps } from "./tui"

export type MemoryCardDefinition = (typeof memoryCards)[number]
export type MemoryCardProps = StateProps & { definition: MemoryCardDefinition }

export interface MemoryEntry {
  id: string
  title: string
  count?: string
  request: SearchRequest
  favorite?: RatedEntry
  actions: ButtonProps[]
}
