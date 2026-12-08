import type { StateProps } from "../types/tui"
import { ProviderSetupPane } from "./ProviderSetupPane"
import { ModalLayer } from "./ModalLayer"

export function SetupModal({ state }: StateProps) {
  return (
    <ModalLayer>
      <ProviderSetupPane state={state} />
    </ModalLayer>
  )
}
