import { Show } from "solid-js"
import { colors, layout as limits } from "../constants/tui"
import type { ProviderDialogProps } from "../types/tui"
import { SurfaceBorder } from "./SurfaceBorder"

export function ProviderDialog(props: ProviderDialogProps) {
  const { paddedProviderDialog: padded, roomyProviderSetup: roomy } =
    props.state.layout

  return (
    <box
      width="100%"
      maxWidth={limits.providerSetupWidth}
      maxHeight="100%"
      minHeight={0}
      padding={padded() ? 1 : 0}
    >
      <Show when={padded()}>
        <SurfaceBorder color={colors.border} />
      </Show>
      <box
        minHeight={0}
        flexShrink={1}
        backgroundColor={colors.background}
        paddingRight={roomy() ? 2 : padded() ? 1 : 0}
        paddingLeft={roomy() ? 3 : padded() ? 1 : 0}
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
    </box>
  )
}
