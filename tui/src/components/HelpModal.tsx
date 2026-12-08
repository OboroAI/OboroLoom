import { For } from "solid-js"
import { colors, layout, shortcutGroups } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { Button } from "./controls"
import { ModalLayer } from "./ModalLayer"
import { ProviderDialog } from "./ProviderDialog"

export function HelpModal({ state }: StateProps) {
  const help = state.helpModal

  return (
    <ModalLayer>
      <ProviderDialog state={state} title={state.t("Keyboard shortcuts")}>
        <scrollbox
          ref={help.setScroll}
          height={help.bodyHeight()}
          minHeight={1}
          flexShrink={1}
        >
          <box
            onSizeChange={help.measureContent}
            flexShrink={0}
            paddingRight={1}
          >
            <For each={shortcutGroups}>
              {(group, groupIndex) => (
                <>
                  <text
                    fg={colors.accent}
                    marginTop={groupIndex() === 0 ? 0 : 1}
                    flexShrink={0}
                    selectable={false}
                  >
                    <strong>{state.t(group.title)}</strong>
                  </text>
                  <For each={group.items}>
                    {([key, behavior]) => (
                      <box flexDirection="row" flexShrink={0}>
                        <text
                          fg={colors.text}
                          width={layout.shortcutKeyWidth}
                          flexShrink={0}
                          wrapMode="none"
                          truncate
                          selectable={false}
                        >
                          <strong>{key}</strong>
                        </text>
                        <text
                          fg={colors.muted}
                          flexGrow={1}
                          flexShrink={1}
                          minWidth={0}
                          wrapMode="word"
                        >
                          {state.t(behavior)}
                        </text>
                      </box>
                    )}
                  </For>
                </>
              )}
            </For>
          </box>
        </scrollbox>
        <box flexDirection="row" justifyContent="flex-end" flexShrink={0}>
          <Button label={state.t("Close")} action={state.closeHelp} hoverable />
        </box>
      </ProviderDialog>
    </ModalLayer>
  )
}
