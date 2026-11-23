import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { modelManagerScript } from "./constants/model-installation"
import type {
  ModelInstallProgress,
  ModelProcessOptions,
} from "./types/model-installation"

export async function runModelProcess({
  python,
  args,
  signal,
  onProgress,
}: ModelProcessOptions) {
  signal.throwIfAborted()
  const child = spawn(python, ["-B", modelManagerScript, ...args], {
    detached: process.platform !== "win32",
    windowsHide: true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, PYTHONUNBUFFERED: "1" },
  })
  let failure = "Model installation failed"
  let diagnostics = ""
  let last: ModelInstallProgress | undefined
  const abort = () => {
    if (!child.pid) return
    if (process.platform === "win32") {
      spawn("taskkill", ["/pid", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      }).on("error", () => child.kill())
    } else {
      try {
        process.kill(-child.pid, "SIGKILL")
      } catch {
        child.kill("SIGKILL")
      }
    }
  }
  signal.addEventListener("abort", abort, { once: true })
  if (signal.aborted) abort()

  const lines = createInterface({ input: child.stdout })
  lines.on("line", (line) => {
    try {
      const progress: ModelInstallProgress = JSON.parse(line)
      if (!progress.stage) return
      last = progress
      if (progress.stage === "error") failure = progress.label || failure
      onProgress(progress)
    } catch {
      // Third-party import chatter is not part of the installer's protocol.
    }
  })
  child.stderr.on("data", (chunk) => {
    diagnostics = (diagnostics + chunk).slice(-4000)
  })

  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once("error", reject)
      child.once("close", resolve)
    })
    signal.throwIfAborted()
    if (code !== 0)
      throw new Error(
        last?.stage === "error"
          ? failure
          : diagnostics.trim().split("\n").at(-1) || failure,
      )
    return last
  } finally {
    signal.removeEventListener("abort", abort)
    lines.close()
  }
}
