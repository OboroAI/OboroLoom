import { join } from "node:path"

export async function runTestCli(directory: string, ...args: string[]) {
  const child = Bun.spawn([process.execPath, "src/cli.ts", ...args, "--json"], {
    cwd: join(import.meta.dir, ".."),
    env: {
      ...process.env,
      XDG_CONFIG_HOME: directory,
      OBORO_PROVIDERS_FILE: "",
    },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [out, err, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  if (code !== 0) throw new Error(err)
  return JSON.parse(out)
}
