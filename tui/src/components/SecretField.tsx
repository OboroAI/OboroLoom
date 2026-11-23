import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import { useSecretField } from "../state/secret-field"
import type { SetupFieldProps } from "../types/tui"
import { Line } from "./controls"

export function SecretField(props: SetupFieldProps) {
  const secret = useSecretField(props)

  return <box flexGrow={1} flexBasis={0} minWidth={1}
    onMouseDown={onLeftClick(secret.focus)}>
    <Line color={secret.mask() ? colors.text : colors.muted}>
      {secret.mask() || props.t(secret.placeholder())}
    </Line>
  </box>
}
