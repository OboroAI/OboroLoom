import { musicLayout } from "../constants/search-home"
import type { TuiState } from "../types/tui"

export function createMusicPane(state: TuiState) {
  const discovery = () => state.searchTab() === "Discovery"
  const home = () => discovery() && state.home.active()
  const hasPicks = () => home() && state.home.picks().length > 0
  const heading = () => hasPicks() ? state.t(state.home.title()) : state.tableLabel()
  const showSleeve = () => hasPicks() && state.layout.width() >= musicLayout.sleeveWidth && state.layout.height() >= musicLayout.sleeveHeight
  const stackTools = () => state.layout.width() < musicLayout.compactTools

  return { discovery, home, heading, showSleeve, stackTools,
    innerMargin: () => state.layout.height() >= musicLayout.generousHeight ? 1 : 0,
    notice: () => home() && state.catalogActionError() || (hasPicks() ? state.tableLabel() : ""),
    showArtist: () => state.layout.width() >= musicLayout.showArtist,
    group: () => !discovery() && state.search.kind() !== "track",
    canReset: () => Boolean(state.search.lastDiscovery() || state.search.views.Discovery.submitted),
  }
}
