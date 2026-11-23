import { For, Show } from "solid-js"
import { colors } from "../constants/tui"
import type { StateProps } from "../types/tui"
import { ModalLayer } from "./ModalLayer"
import { ProviderDialog } from "./ProviderDialog"
import { Button, Line } from "./controls"

export function DownloadsModal({ state }: StateProps) {
  const { downloads } = state.models
  return (
    <ModalLayer>
      <ProviderDialog state={state} title={state.t("Notifications")}>
        <scrollbox
          ref={downloads.setScroll}
          height={downloads.bodyHeight()}
          minHeight={1}
          flexShrink={1}
        >
          <Show
            when={downloads.visible()}
            fallback={
              <Line color={colors.muted}>{state.t("No notifications")}</Line>
            }
          >
            <box gap={1}>
              <For each={downloads.rows()}>
                {(row) => (
                  <box id={`download-${row.id}`} flexShrink={0}>
                    <box
                      flexDirection="row"
                      flexWrap="wrap"
                      justifyContent="space-between"
                    >
                      <Line>
                        <strong>{row.title}</strong>
                      </Line>
                      <box flexDirection="row" gap={1}>
                        <Show when={row.actionLabel}>
                          <Button
                            label={row.actionLabel}
                            action={row.action}
                            active={row.active}
                            hoverable
                          />
                        </Show>
                        <Show when={row.dismiss}>
                          {(dismiss) => (
                            <box id={`notification-dismiss-${row.id}`}>
                              <Button
                                label={downloads.dismissIcon}
                                action={dismiss()}
                                active={row.dismissActive}
                                width={3}
                                hoverable
                              />
                            </box>
                          )}
                        </Show>
                      </box>
                    </box>
                    <Line color={colors.muted}>
                      {row.stage}
                      {row.detail ? ` · ${row.detail}` : ""}
                    </Line>
                    <Line color={row.color}>{row.bar}</Line>
                    <Show when={row.transfer}>
                      <Line color={colors.muted}>{row.transfer}</Line>
                    </Show>
                    <Show when={row.error}>
                      <text fg={colors.error} wrapMode="word" maxHeight={2}>
                        {row.error}
                      </text>
                    </Show>
                  </box>
                )}
              </For>
            </box>
          </Show>
        </scrollbox>
        <box
          flexDirection="row"
          flexWrap="wrap"
          columnGap={1}
          rowGap={0}
          flexShrink={0}
          justifyContent="space-between"
        >
          <Show when={downloads.busy()}>
            <Button
              label={state.t("Cancel all")}
              action={downloads.cancelAll}
              active={downloads.focused("cancel-all")}
              hoverable
            />
          </Show>
          <Show when={downloads.clearable()}>
            <Button
              label={state.t("Clear all")}
              action={downloads.clear}
              active={downloads.focused("clear-all")}
              hoverable
            />
          </Show>
          <box
            flexGrow={1}
            minWidth={state.t("Close").length + 2}
            flexDirection="row"
            justifyContent="flex-end"
          >
            <Button
              label={state.t("Close")}
              action={state.closeDownloads}
              active={downloads.focused("close")}
              hoverable
            />
          </box>
        </box>
      </ProviderDialog>
    </ModalLayer>
  )
}
