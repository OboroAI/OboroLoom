import { modelChoices } from "../constants/discovery"
import type { createDiscoverySetup } from "./discovery-setup"
import type { Tab } from "../types/tui"

export function handleSetupShortcut(tab: Tab, key: string, setup: ReturnType<typeof createDiscoverySetup>,
  openRuntime: () => void) {
  if (tab === "Providers") {
    if (key === "l") void setup.toggleProvider()
    else if (key === "t") void setup.testProvider()
    else return false

    return true
  }

  if (tab !== "Model") return false

  const model = modelChoices.find((choice) => choice.key === key)
  if (model) {
    setup.selectModel(model.id)
    return true
  }

  switch (key) {
    case "d": setup.cycleDepth(); return true
    case "e": openRuntime(); return true
    case "p": void setup.downloadWeights(); return true
    case "v": void setup.verifyModel(); return true
    case "t": void setup.downloadTranslator(); return true
    default: return false
  }
}
