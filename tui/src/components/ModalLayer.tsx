import type { ModalLayerProps } from "../types/tui"

export function ModalLayer(props: ModalLayerProps) {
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
      {props.children}
    </box>
  )
}
