export interface MemoryCommand {
  key: string
  alias?: string
  label: string
  run: () => void
}

export interface MemoryRow {
  id: string
  title: string
  artist?: string
  count?: string
  origin?: string[]
  credit?: boolean
  commands?: MemoryCommand[]
}

export interface MemorySection {
  label: string
  rows: MemoryRow[]
}

export interface MemoryListRowProps {
  row: MemoryRow
  active: boolean
  select: () => void
  t: (label: string) => string
}
