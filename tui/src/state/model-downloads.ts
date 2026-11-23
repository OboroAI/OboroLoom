import { createEffect, createMemo, createSignal, onCleanup } from "solid-js"
import { useTerminalDimensions } from "@opentui/solid"
import type { ScrollBoxRenderable } from "@opentui/core"
import { modelChoices } from "../constants/discovery"
import {
  downloadsLayout,
  downloadProgressInterval,
  modelActionSymbols,
  modelInstallStages,
  progressBarSymbols,
} from "../constants/model-installation"
import { colors, layout } from "../constants/tui"
import { formatBytes, singleLine } from "../format"
import type {
  ModelDownloadRow,
  ModelDownloadsOptions,
  ModelTask,
} from "../types/model-installation"

function taskStage(task: ModelTask) {
  if (task.status === "running") return task.progress.stage
  if (task.status === "done" && task.kind === "remove") return "removed"
  return task.status
}

function taskColor(task: ModelTask) {
  if (task.status === "error") return colors.error
  if (task.status === "done") return colors.success
  if (task.status === "cancelled") return colors.warning
  return colors.accent
}

export function createModelDownloads({
  health,
  t,
  confirmRemoval,
}: ModelDownloadsOptions) {
  const size = useTerminalDimensions()
  const [tick, setTick] = createSignal(0)
  const [focus, setFocus] = createSignal("close")
  const [scroll, setScroll] = createSignal<ScrollBoxRenderable>()
  const tasks = createMemo(() =>
    health.tasks().filter((task) => task.kind !== "check"),
  )
  const busy = createMemo(() =>
    tasks().some(
      (task) => task.status === "running" || task.status === "queued",
    ),
  )
  const clearable = createMemo(() =>
    tasks().some(
      (task) => task.status !== "running" && task.status !== "queued",
    ),
  )
  const roomy = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerStackedFormHeight
  const framed = () =>
    size().width >= layout.providerRoomyWidth &&
    size().height >= layout.providerDialogFrameHeight
  const contentWidth = () =>
    Math.max(
      1,
      Math.min(size().width - 2, downloadsLayout.width) -
        (roomy() ? 6 : framed() ? 4 : 0) -
        2,
    )

  createEffect(() => {
    if (!busy() || process.env.OBORO_REDUCED_MOTION === "1") return
    const timer = setInterval(
      () => setTick((value) => value + 1),
      downloadProgressInterval,
    )
    onCleanup(() => clearInterval(timer))
  })
  createEffect(() => {
    if (!controls().includes(focus())) setFocus("close")
  })
  createEffect(() => {
    const id = focus().replace("dismiss-", "")
    scroll()?.scrollChildIntoView(`download-${id}`, { align: "nearest" })
  })

  function transfer(task: ModelTask) {
    const { total, completed = 0, unit, remainingSeconds } = task.progress
    if (task.status !== "running" || !total || unit === "files") return ""
    const remaining = Math.max(0, total - completed)
    const estimate =
      remainingSeconds && remainingSeconds > 0
        ? ` · ~${remainingSeconds < 60 ? `${Math.ceil(remainingSeconds)}s` : `${Math.ceil(remainingSeconds / 60)}m`}`
        : ""
    return `${formatBytes(remaining)} ${t("left")}${estimate}`
  }

  function bar(task: ModelTask) {
    const width = Math.max(downloadsLayout.progressMinWidth, contentWidth())
    const { completed = 0, total = 0 } = task.progress
    const { filled, empty } = progressBarSymbols
    if (task.status === "done") return filled.repeat(width)
    if (task.status !== "running") return empty.repeat(width)
    if (total > 0) {
      const completedWidth = Math.min(
        width,
        Math.floor((width * completed) / total),
      )
      return (
        filled.repeat(completedWidth) + empty.repeat(width - completedWidth)
      )
    }
    const position = tick() % Math.max(1, width - 2)
    return (
      empty.repeat(position) +
      filled.repeat(3) +
      empty.repeat(Math.max(0, width - position - 3))
    )
  }

  function row(task: ModelTask): ModelDownloadRow {
    const pending = task.status === "running" || task.status === "queued"
    const title =
      modelChoices
        .find(({ id }) => id === task.target)
        ?.label.split(" · ")[0] ?? t("Russian weights")
    const detail =
      task.status === "running" && task.progress.stage === "dependencies"
        ? singleLine(task.progress.label ?? "")
        : ""
    return {
      id: task.id,
      title,
      stage: t(modelInstallStages[taskStage(task)]),
      detail,
      transfer: transfer(task),
      bar: bar(task),
      color: taskColor(task),
      actionLabel:
        task.status === "done" ? "" : t(pending ? "Cancel" : "Retry"),
      action: () => runTaskAction(task),
      active: focus() === String(task.id),
      dismiss: pending ? undefined : () => health.dismiss(task.id),
      dismissActive: focus() === `dismiss-${task.id}`,
      error: task.error ? singleLine(task.error).slice(0, 160) : undefined,
    }
  }

  function runTaskAction(task: ModelTask) {
    if (task.status === "running" || task.status === "queued") {
      health.cancel(task.target)
    } else if (task.status === "error" || task.status === "cancelled") {
      if (task.kind === "remove") confirmRemoval(task.target)
      else health.run(task.target, task.kind)
    }
  }

  function controls() {
    return [
      ...tasks().flatMap((task) => [
        ...(task.status === "done" ? [] : [String(task.id)]),
        ...(task.status === "running" || task.status === "queued"
          ? []
          : [`dismiss-${task.id}`]),
      ]),
      ...(busy() ? ["cancel-all"] : []),
      ...(clearable() ? ["clear-all"] : []),
      "close",
    ]
  }

  function key(name: string, shift: boolean, close: () => void) {
    const options = controls()
    if (["tab", "up", "down"].includes(name)) {
      const offset = name === "up" || (name === "tab" && shift) ? -1 : 1
      setFocus(
        options[
          (Math.max(0, options.indexOf(focus())) + offset + options.length) %
            options.length
        ],
      )
      return
    }
    if (name === "return") activate(close)
  }

  function activate(close: () => void) {
    if (focus() === "close") return close()
    if (focus() === "cancel-all") return cancelAll()
    if (focus() === "clear-all") return health.dismiss()
    if (focus().startsWith("dismiss-"))
      return health.dismiss(Number(focus().slice(8)))
    const task = tasks().find((task) => String(task.id) === focus())
    if (task) runTaskAction(task)
  }

  function cancelAll() {
    for (const task of tasks()) health.cancel(task.target)
  }

  function footerRows() {
    const labels = [
      ...(busy() ? [t("Cancel all")] : []),
      ...(clearable() ? [t("Clear all")] : []),
      t("Close"),
    ]
    let rows = 1
    let used = 0
    for (const label of labels) {
      const width = label.length + 2
      if (used && used + 1 + width > contentWidth() + 2) {
        rows++
        used = 0
      }
      used += width + (used ? 1 : 0)
    }
    return rows
  }

  return {
    rows: () => tasks().map(row),
    visible: () => tasks().length > 0,
    busy,
    clearable,
    clear: () => health.dismiss(),
    dismissIcon: modelActionSymbols.remove,
    buttonWidth: downloadsLayout.buttonWidth,
    color: () => {
      const latest = tasks().at(-1)
      if (!latest) return colors.muted
      return busy() ? colors.accent : taskColor(latest)
    },
    icon: () =>
      !tasks().length
        ? modelActionSymbols.empty
        : busy()
          ? modelActionSymbols.install
          : modelActionSymbols.idle,
    bodyHeight: () =>
      Math.max(
        1,
        Math.min(
          tasks().length * 6,
          size().height -
            (roomy() ? 12 : framed() ? 8 : 5) -
            (footerRows() - 1),
        ),
      ),
    focused: (id: string) => focus() === id,
    open: () => setFocus("close"),
    setScroll,
    cancelAll,
    key,
  }
}
