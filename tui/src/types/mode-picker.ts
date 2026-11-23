import type { Accessor } from "solid-js"
import type { createDiscoverySetup } from "../state/discovery-setup"
import type { AcousticModel } from "./discovery"

export interface ModePickerOptions {
  setup: ReturnType<typeof createDiscoverySetup>
  available: (model: AcousticModel) => boolean
  isOpen: Accessor<boolean>
  close: () => void
  t: (label: string) => string
}
