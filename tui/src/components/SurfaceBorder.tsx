import { surfaceBorder } from "../constants/surface-border"
import type { SurfaceBorderProps } from "../types/tui"

export function SurfaceBorder(props: SurfaceBorderProps) {
  return (
    <>
      <box
        position="absolute"
        top={0}
        left={0}
        bottom={1}
        right={1}
        border={["top", "left"]}
        customBorderChars={surfaceBorder.topLeft}
        borderColor={props.color}
        shouldFill={false}
      />
      <box
        position="absolute"
        top={1}
        left={1}
        bottom={0}
        right={0}
        border={["bottom", "right"]}
        customBorderChars={surfaceBorder.bottomRight}
        borderColor={props.color}
        shouldFill={false}
      />
    </>
  )
}
