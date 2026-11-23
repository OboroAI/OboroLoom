import type { StateProps } from "../types/tui"
import { ProviderSetupPane } from "./ProviderSetupPane"

export function ProviderModal({ state }: StateProps) {
  return (
    <box
      position="absolute"
      top={0}
      right={0}
      bottom={0}
      left={0}
      zIndex={1}
      alignItems="center"
      justifyContent="center"
      paddingX={1}
      paddingY={1}
      onMouseDown={(event) => event.stopPropagation()}
    >
      <ProviderSetupPane state={state} />
    </box>
  )
}
