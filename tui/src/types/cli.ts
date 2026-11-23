import type { cliOptions } from "../constants/cli"

export type CliValues = {
  [K in keyof typeof cliOptions]?: (typeof cliOptions)[K] extends {
    multiple: true
  }
    ? string[]
    : (typeof cliOptions)[K] extends { type: "boolean" }
      ? boolean
      : string
}

export interface CommandContext {
  args: string[]
  values: CliValues
  core: import("./core").MusicCore
  signal: AbortSignal
}
export type Command = (ctx: CommandContext) => void | Promise<void>
