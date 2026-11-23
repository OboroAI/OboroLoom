import type { Accessor } from "solid-js"

export interface FooterOptions {
  width: Accessor<number>
  back: Accessor<boolean>
  t: (label: string) => string
}
