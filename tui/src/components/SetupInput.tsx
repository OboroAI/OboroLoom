import { Show } from "solid-js"
import { colors } from "../constants/tui"
import { onLeftClick } from "../state/pointer"
import { useSetupInput } from "../state/setup-input"
import type { SetupInputProps } from "../types/setup"
import { Line } from "./controls"
import { SurfaceBorder } from "./SurfaceBorder"

export function SetupInput(props: SetupInputProps) {
  const input = useSetupInput(props)

  return (
    <box
      flexDirection="row"
      flexGrow={props.roomy ? 0 : 1}
      flexBasis={props.roomy ? undefined : 0}
      minWidth={1}
      height={props.roomy ? 3 : 1}
      padding={props.roomy ? 1 : 0}
      onMouseDown={onLeftClick(input.focus, true)}
    >
      <Show when={props.roomy}>
        <SurfaceBorder
          color={input.focused() ? colors.accent : colors.border}
        />
      </Show>
      <box
        flexDirection="row"
        flexGrow={1}
        flexBasis={0}
        minWidth={1}
        alignItems="center"
        paddingX={props.roomy ? 1 : 0}
        backgroundColor={input.background()}
      >
        <Show
          when={props.field.options}
          fallback={
            <input
              ref={input.setInput}
              flexGrow={1}
              flexBasis={0}
              minWidth={1}
              focused={input.focused()}
              value={input.value()}
              placeholder={input.placeholder()}
              textColor={colors.text}
              focusedTextColor={colors.text}
              placeholderColor={colors.muted}
              backgroundColor={input.background()}
              focusedBackgroundColor={input.background()}
              cursorColor={colors.accent}
              onMouseDown={onLeftClick(input.focus)}
              onInput={input.setValue}
              onSubmit={props.editor.submit}
            />
          }
        >
          {(options) => (
            <box
              flexDirection="row"
              flexGrow={1}
              flexBasis={0}
              minWidth={1}
              justifyContent="center"
              gap={1}
            >
              <Line
                color={input.focused() ? colors.accent : colors.muted}
                onMouseDown={onLeftClick(() => input.cycle(-1))}
              >
                ◀
              </Line>
              <Line color={colors.text}>
                {options().find((option) => option.value === input.value())
                  ?.label ?? input.value()}
              </Line>
              <Line
                color={input.focused() ? colors.accent : colors.muted}
                onMouseDown={onLeftClick(() => input.cycle(1))}
              >
                ▶
              </Line>
            </box>
          )}
        </Show>
      </box>
    </box>
  )
}
