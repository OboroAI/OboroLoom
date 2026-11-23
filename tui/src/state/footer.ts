import type { FooterOptions } from "../types/footer"

export function createFooterState(options: FooterOptions) {
  return {
    helpLabel: () => options.t(options.back() ? "Back" : "Help"),
    quitLabel: () => options.t("Quit"),
  }
}
