import { layout } from "../constants/tui"
import type { FooterOptions } from "../types/footer"

export function createFooterState(options: FooterOptions) {
  const settingsLabel = () => options.t("Settings")
  const helpLabel = () => options.t(options.back() ? "Back" : "Help")
  const quitLabel = () => options.t("Quit")

  return {
    settingsLabel,
    helpLabel,
    quitLabel,
    showSettings: () =>
      options.width() >=
      settingsLabel().length +
        helpLabel().length +
        quitLabel().length +
        layout.footerActionsPadding,
  }
}
