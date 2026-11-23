import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
} from "solid-js"
import { inspectModelStorage } from "../model-installation"
import { formatBytes } from "../format"
import type { ModelStorageInventory } from "../types/model-installation"
import type { ModelStorageOptions } from "../types/models"
import type { AcousticModel } from "../types/discovery"

export function createModelStorage({
  settings,
  availability,
  tasks,
}: ModelStorageOptions) {
  const [inventory, setInventory] = createSignal<ModelStorageInventory>({})
  const runtime = createMemo(() => availability().key)
  const settled = createMemo(() =>
    tasks()
      .filter(
        (task) =>
          task.kind !== "check" &&
          task.status !== "running" &&
          task.status !== "queued",
      )
      .map((task) => `${task.id}:${task.status}`)
      .join(","),
  )

  createEffect(() => {
    runtime()
    settled()
    const controller = new AbortController()
    setInventory({})
    void inspectModelStorage(untrack(settings), controller.signal)
      .then((next) => {
        if (!controller.signal.aborted) setInventory(next)
      })
      .catch(() => {})
    onCleanup(() => controller.abort())
  })

  return (model: AcousticModel, downloaded: boolean) => {
    const storage = inventory()[model]
    if (!storage) return "—"

    return downloaded
      ? `(${formatBytes(storage.installedBytes, 0)})`
      : `≈(${formatBytes(storage.downloadBytes, 0)})`
  }
}
