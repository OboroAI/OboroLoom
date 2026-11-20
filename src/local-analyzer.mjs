import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { requireAudioBytes } from "./audio.mjs";
import {
  ANALYZER_DIAGNOSTICS_LIMIT,
  EMBEDDING_TIMEOUT_MS,
  HEALTH_TIMEOUT_MS,
  LOCAL_ANALYZER_SCRIPT,
} from "./constants/worker.mjs";

export function createLocalAnalyzer({
  env = process.env,
  python = env.OBORO_PYTHON ||
    (process.platform === "win32" ? "python" : "python3"),
  modelCache = env.OBORO_MODEL_CACHE,
  audioTmp = env.OBORO_AUDIO_TMP,
  stderr = "inherit",
} = {}) {
  let session;
  let queue = Promise.resolve();

  let closed = false;
  let closing;

  function stop(active) {
    if (session === active) session = undefined;

    active.child.kill("SIGKILL");

    return active.done;
  }

  function start() {
    const child = spawn(python, ["-B", LOCAL_ANALYZER_SCRIPT], {
      stdio: ["pipe", "pipe", stderr],
      windowsHide: true,
      env: {
        ...env,
        ...(modelCache && { OBORO_MODEL_CACHE: resolve(modelCache) }),
        ...(audioTmp && { OBORO_AUDIO_TMP: resolve(audioTmp) }),
      },
    });

    const active = { child };
    let diagnostics = "";
    child.stderr?.setEncoding("utf8").on("data", (chunk) => {
      diagnostics = (diagnostics + chunk).slice(-ANALYZER_DIAGNOSTICS_LIMIT);
    });

    const fail = (error) => {
      active.pending?.reject(error);
      if (session === active) stop(active);
    };

    active.done = new Promise((resolve) => {
      child.once("close", (code, signal) => {
        if (session === active) session = undefined;
        const detail = diagnostics.trim().split("\n").at(-1);
        active.pending?.reject(
          new Error(detail || `Local analyzer exited (${signal || code})`),
        );
        resolve();
      });
    });

    child.on("error", fail);
    child.stdin.on("error", fail);

    createInterface({ input: child.stdout, crlfDelay: Infinity })
      .on("error", fail)
      .on("line", (line) => active.pending?.resolve(line));

    return active;
  }

  async function readResult(active, line) {
    let response;

    try {
      response = JSON.parse(line);
    } catch (error) {
      await stop(active);
      throw new Error("Invalid local analyzer response", { cause: error });
    }

    if (response.error)
      throw Object.assign(new Error(response.error.message), response.error);

    return response.result;
  }

  async function execute(header, audio, signal) {
    signal?.throwIfAborted();

    if (closed) throw new Error("Local analyzer is closed");

    const active = (session ??= start());

    const request = Promise.withResolvers();
    active.pending = request;

    const timeout = AbortSignal.timeout(
      header.operation === "health" ? HEALTH_TIMEOUT_MS : EMBEDDING_TIMEOUT_MS,
    );
    const deadline = signal ? AbortSignal.any([timeout, signal]) : timeout;

    const abort = () => {
      request.reject(deadline.reason);
      stop(active);
    };
    deadline.addEventListener("abort", abort, { once: true });

    try {
      active.child.stdin.write(`${JSON.stringify(header)}\n`);
      if (audio) active.child.stdin.write(audio);

      const line = await request.promise;

      return await readResult(active, line);
    } finally {
      deadline.removeEventListener("abort", abort);
      active.pending = undefined;

      if (session !== active) await active.done;
    }
  }

  function request(header, audio, { signal } = {}) {
    const result = queue.then(() => execute(header, audio, signal));
    queue = result.catch(() => {});

    if (!signal) return result;

    // A caller can cancel while waiting without stopping the active request.
    const pending = Promise.withResolvers();
    const abort = () => pending.reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();

    result.then(pending.resolve, pending.reject);

    return pending.promise.finally(() =>
      signal.removeEventListener("abort", abort),
    );
  }

  return {
    health: (options) => request({ operation: "health" }, undefined, options),
    embedText: (text, model = "clap", options) =>
      request({ operation: "text", text, model }, undefined, options),

    async embedAudio(audio, model = "clap", options) {
      requireAudioBytes(audio);

      return request(
        { operation: "audio", model, audioBytes: audio.byteLength },
        audio,
        options,
      );
    },

    close() {
      if (closing) return closing;

      closed = true;
      let done;
      if (session) {
        session.pending?.reject(new Error("Local analyzer is closed"));
        done = stop(session);
      }

      closing = Promise.all([queue, done]).then(() => {});

      return closing;
    },
  };
}
