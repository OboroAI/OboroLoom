import { colors, layout as limits } from "../constants/tui"
import type { ProviderDialogProps } from "../types/tui"

export function ProviderDialog(props: ProviderDialogProps) {
  const { framedProviderDialog: framed, roomyProviderSetup: roomy } =
    props.state.layout

  return (
    <box
      width="100%"
      maxWidth={limits.providerSetupWidth}
      maxHeight="100%"
      minHeight={0}
      backgroundColor={colors.background}
      border={framed() ? true : []}
      borderStyle="rounded"
      borderColor={colors.border}
      paddingX={roomy() ? 2 : framed() ? 1 : 0}
      paddingY={roomy() ? 1 : 0}
      gap={roomy() ? 1 : 0}
    >
      <text
        fg={colors.accent}
        wrapMode="word"
        maxHeight={2}
        flexShrink={0}
        selectable={false}
      >
        <strong>{props.title}</strong>
      </text>
      {props.children}
    </box>
  )
}
