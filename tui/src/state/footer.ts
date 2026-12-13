import type { FooterOptions } from "../types/footer"

export function createFooterState(options: FooterOptions) {
  const { t, width, leadingWidth } = options
  const settingsLabel = () => t("Settings")
  const helpLabel = () => t(options.back() ? "Back" : "Help")
  const quitLabel = () => t("Quit")

  const buttonWidth = (label: string) => label.length + 2

  // Each separator is a dot with one column of air on either side.
  const separatorWidth = 3
  // The right group always separates Help and Quit, so it carries one separator.
  const rightWidth = () =>
    buttonWidth(helpLabel()) + buttonWidth(quitLabel()) + separatorWidth

  const fullModeLabel = () => `${t("Mode")}: ${options.mode()}`
  const fullDepthLabel = () => `${t("Depth")}: ${options.depth()}`
  const fullRuntimeLabel = () => t("Audio runtime")

  const separatorsWidth = 2 * separatorWidth
  const rowWidth = (modeWidth: number, depth: string, runtime: string) =>
    leadingWidth() +
    modeWidth +
    buttonWidth(depth) +
    buttonWidth(runtime) +
    separatorsWidth
  // The mode button always keeps at least one column for a truncated title.
  const middleLeftWidth = () =>
    rowWidth(buttonWidth("…"), fullDepthLabel(), fullRuntimeLabel())
  const compactLeftWidth = () =>
    rowWidth(buttonWidth(t("Mode")), t("Depth"), t("Audio"))

  const stacked = () => width() < compactLeftWidth() + rightWidth()
  const tight = () => width() < compactLeftWidth()
  const settingsWidth = () => buttonWidth(settingsLabel())
  // Showing Settings adds the button and the extra separator before Help.
  const showSettings = () =>
    width() >=
    compactLeftWidth() + rightWidth() + settingsWidth() + separatorWidth
  const inlineRightWidth = () =>
    stacked()
      ? 0
      : rightWidth() + (showSettings() ? settingsWidth() + separatorWidth : 0)
  const leftWidth = () => width() - inlineRightWidth()
  const compact = () => leftWidth() < middleLeftWidth()

  const depthLabel = () => (compact() ? t("Depth") : fullDepthLabel())
  const runtimeLabel = () => (compact() ? t("Audio") : fullRuntimeLabel())

  function modeLabel() {
    if (compact()) return t("Mode")
    const available =
      leftWidth() -
      leadingWidth() -
      buttonWidth(depthLabel()) -
      buttonWidth(runtimeLabel()) -
      separatorsWidth -
      2
    const title = options.mode()
    const full = fullModeLabel()
    if (full.length <= available) return full
    if (title.length <= available) return title

    return `${title.slice(0, Math.max(0, available - 1))}…`
  }

  return {
    settingsLabel,
    helpLabel,
    quitLabel,
    showSettings,
    stacked,
    tight,
    controlPadding: () => (tight() ? 0 : 1),
    modeLabel,
    depthLabel,
    runtimeLabel,
  }
}
