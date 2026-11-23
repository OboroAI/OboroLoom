import { batch, createSignal, onCleanup } from "solid-js"
import { connectDemo, useDefaultCatalog } from "../core"
import { errorMessage } from "../format"
import type { MusicCore } from "../types/core"
import type { CatalogStateOptions } from "../types/catalog-state"

export function createCatalogState(
  initialCore: MusicCore,
  options: CatalogStateOptions,
) {
  const [core, setCore] = createSignal(initialCore)
  const [reloading, setReloading] = createSignal(false)
  const [error, setError] = createSignal<string>()

  onCleanup(() => void core().close())

  function apply(next: MusicCore) {
    const previous = core()

    batch(() => {
      options.beforeChange()
      setCore(next)
      options.afterChange()
      setError(undefined)
    })

    void previous.close()
  }

  async function update(load: () => Promise<MusicCore>) {
    if (reloading() || options.blocked()) return

    options.beforeReload()
    setError(undefined)
    setReloading(true)

    try {
      apply(await load())
      options.afterReload()
    } catch (cause) {
      setError(errorMessage(cause))
    } finally {
      setReloading(false)
    }
  }

  const showDefaultAction = () => !reloading() && core().source === "settings"
  const reset = () => {
    if (showDefaultAction())
      void update(() => useDefaultCatalog(core().discovery))
  }

  return {
    core,
    reloading,
    error,
    apply,
    reset,
    showDefaultAction,
    reload: () => update(core().reload),
    connectDemo: () => update(() => connectDemo(core().discovery)),
  }
}
