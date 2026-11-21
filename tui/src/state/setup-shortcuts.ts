import { modelChoices } from "../constants/discovery"
import { discoveryFilters } from "../constants/setup"
import type { createDiscoverySetup } from "./discovery-setup"
import type { SetupFormMode, Tab } from "../types/tui"

export function createSetupCommands(setup: ReturnType<typeof createDiscoverySetup>, openEditor: (mode: SetupFormMode) => void,
  connectDemo: () => void, index: () => void, toggleLanguage: () => void) {
  function settings(key: string) {
    const filter = discoveryFilters.find(item => item.key === key)
    if (filter) {
      void setup.configure({ [filter.setting]: !setup.settings()[filter.setting] })
      return true
    }

    switch (key) {
      case "m": connectDemo(); return true
      case "i": openEditor("import"); return true
      case "b": index(); return true
      case "l": toggleLanguage(); return true
      default: return false
    }
  }

  function providers(key: string) {
    switch (key) {
      case "l": void setup.toggleProvider(); return true
      case "t": void setup.testProvider(); return true
      case "c": openEditor("providers"); return true
      case "v": if (setup.canRunJob()) openEditor("providerCheck"); return true
      default: return false
    }
  }

  function model(key: string) {
    const choice = modelChoices.find(item => item.key === key)
    if (choice) {
      setup.selectModel(choice.id)
      return true
    }

    switch (key) {
      case "d": setup.cycleDepth(); return true
      case "e": openEditor("audio"); return true
      case "p": void setup.downloadWeights(); return true
      case "v": void setup.verifyModel(); return true
      case "t": if (setup.usesModel()) void setup.downloadTranslator(); return true
      default: return false
    }
  }

  return (tab: Tab, key: string) => {
    if (tab === "Settings") return settings(key)
    if (tab === "Providers") return providers(key)
    if (tab === "Model") return model(key)
    return false
  }
}
