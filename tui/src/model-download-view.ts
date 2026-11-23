import {
  downloadsLayout,
  modelInstallStages,
  progressBarSymbols,
} from "./constants/model-installation"
import { colors } from "./constants/tui"
import { formatBytes } from "./format"
import type {
  ModelDownloadsOptions,
  ModelTask,
} from "./types/model-installation"

function taskStage(task: ModelTask) {
  if (task.status === "running") return task.progress.stage
  if (task.status === "done" && task.kind === "remove") return "removed"
  return task.status
}

export function taskColor(task: ModelTask) {
  if (task.status === "error") return colors.error
  if (task.status === "done") return colors.success
  if (task.status === "cancelled") return colors.warning
  return colors.accent
}

export function transfer(task: ModelTask, t: ModelDownloadsOptions["t"]) {
  const { total, completed = 0, unit, remainingSeconds } = task.progress
  if (task.status !== "running" || !total || unit === "files") return ""
  const remaining = Math.max(0, total - completed)
  const estimate =
    remainingSeconds && remainingSeconds > 0
      ? ` · ~${remainingSeconds < 60 ? `${Math.ceil(remainingSeconds)}s` : `${Math.ceil(remainingSeconds / 60)}m`}`
      : ""
  return `${formatBytes(remaining)} ${t("left")}${estimate}`
}

export function progressBar(
  task: ModelTask,
  contentWidth: number,
  tick: number,
) {
  const width = Math.max(downloadsLayout.progressMinWidth, contentWidth)
  const { completed = 0, total = 0 } = task.progress
  const { filled, empty } = progressBarSymbols
  if (task.status === "done") return filled.repeat(width)
  if (task.status !== "running") return empty.repeat(width)
  if (total > 0) {
    const completedWidth = Math.min(
      width,
      Math.floor((width * completed) / total),
    )
    return filled.repeat(completedWidth) + empty.repeat(width - completedWidth)
  }
  const position = tick % Math.max(1, width - 2)
  return (
    empty.repeat(position) +
    filled.repeat(3) +
    empty.repeat(Math.max(0, width - position - 3))
  )
}

export function taskLabel(task: ModelTask) {
  return modelInstallStages[taskStage(task)]
}
