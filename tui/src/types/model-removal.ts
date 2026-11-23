import type { WeightTarget } from "./discovery"

export interface ModelRemovalOptions {
  canRemove: () => boolean
  beforeOpen: () => void
  remove: (target: WeightTarget) => void
  t: (label: string) => string
}
