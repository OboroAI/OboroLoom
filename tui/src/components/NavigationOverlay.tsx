import type { StateProps } from "../types/tui"
import { onLeftClick } from "../state/pointer"
import { NavigationPanel } from "./NavigationPanel"

export function NavigationOverlay({ state }: StateProps) {
  return (
    <box
      position="absolute"
      top={state.navigation.chromeHeight()}
      right={0}
      bottom={state.navigation.chromeHeight()}
      left={0}
      zIndex={1}
      onMouseDown={onLeftClick(state.navigation.closeMenu, true)}
    >
      <box position="absolute" left={0} top={0}>
        <NavigationPanel state={state} floating />
      </box>
    </box>
  )
}
