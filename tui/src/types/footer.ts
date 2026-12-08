import type { Accessor } from "solid-js"

export interface FooterOptions {
  width: Accessor<number>
  leadingWidth: Accessor<number>
  mode: Accessor<string>
  depth: Accessor<string>
  back: Accessor<boolean>
  t: (label: string) => string
}
