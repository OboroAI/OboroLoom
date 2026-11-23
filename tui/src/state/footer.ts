import { layout } from "../constants/tui"
import type { FooterOptions } from "../types/footer"

export function createFooterState(options: FooterOptions) {
  const settingsLabel = () => options.t("Settings")
  const helpLabel = () => options.t(options.back() ? "Back" : "Help")
  const quitLabel = () => options.t("Quit")
  const leadingWidth = () => options.leadingWidth?.() ?? 0
  const rightWidth = () => helpLabel().length + quitLabel().length + 4
  const showSettings = () =>
    options.width() >=
    settingsLabel().length +
      rightWidth() +
      leadingWidth() +
      layout.footerActionsPadding
  const modeWidth = () =>
    Math.max(
      3,
      options.width() -
        rightWidth() -
        leadingWidth() -
        (showSettings() ? settingsLabel().length + 2 : 0),
    )

  function modeLabel() {
    const title = options.mode()
    const full = `${options.t("Mode")} · ${title}`
    const available = modeWidth() - 2
    if (full.length <= available) return full
    if (title.length <= available) return title

    return `${title.slice(0, Math.max(0, available - 1))}…`
  }

  return {
    settingsLabel,
    helpLabel,
    quitLabel,
    showSettings,
    modeLabel,
    modeWidth: () => Math.min(modeWidth(), modeLabel().length + 2),
  }
}
