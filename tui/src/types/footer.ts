import type { Accessor } from "solid-js"

export interface FooterOptions {
  back: Accessor<boolean>
  t: (label: string) => string
}
