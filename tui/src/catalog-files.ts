import { randomUUID } from "node:crypto"
import { chmod, lstat, mkdir, open, readFile, realpath, rename, rm, stat, writeFile } from "node:fs/promises"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { catalogDirectoryName, catalogPathSetting, defaultCatalogName } from "./constants/catalog"

function hasCode(error: unknown, code: string) {
  return typeof error === "object" && error !== null && "code" in error && error.code === code
}

export function isMissingFile(error: unknown) {
  return hasCode(error, "ENOENT")
}

function configDirectory() {
  return resolve(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), catalogDirectoryName)
}

export function defaultCatalogPath() {
  return join(configDirectory(), defaultCatalogName)
}

export function resolveEnteredPath(path: string) {
  return path.startsWith("~/") ? join(homedir(), path.slice(2)) : resolve(path)
}

export async function readSetting(name: string) {
  try {
    return await readFile(join(configDirectory(), name), "utf8")
  } catch (error) {
    if (!isMissingFile(error)) throw error
  }
}

async function replaceFile(path: string, content: string, mode?: number) {
  const temporaryPath = join(dirname(path), `.oboro-music-${randomUUID()}.tmp`)

  try {
    await writeFile(temporaryPath, content, { flag: "wx", mode: 0o600 })
    if (mode !== undefined) await chmod(temporaryPath, mode & 0o777)

    await rename(temporaryPath, path)
  } finally {
    await rm(temporaryPath, { force: true })
  }
}

export async function saveSetting(name: string, content: string) {
  const directory = configDirectory()
  await mkdir(directory, { recursive: true })
  await replaceFile(join(directory, name), content)
}

export async function readCatalogPathSetting() {
  return (await readSetting(catalogPathSetting))?.trim() || undefined
}

export function saveCatalogPathSetting(path: string) {
  return saveSetting(catalogPathSetting, path)
}

export function clearCatalogPathSetting() {
  return rm(join(configDirectory(), catalogPathSetting), { force: true })
}

export async function updateCatalogFile(path: string, update: () => Promise<string>) {
  const existing = await lstat(path).catch((error) => {
    if (!isMissingFile(error)) throw error
  })
  const target = existing?.isSymbolicLink() ? await realpath(path) : path
  await mkdir(dirname(target), { recursive: true })

  const lockPath = `${target}.lock`
  const lock = await open(lockPath, "wx").catch((error) => {
    if (hasCode(error, "EEXIST")) throw new Error("Catalog is being edited. Try again in a moment.")

    throw error
  })

  try {
    const mode = target === path ? existing?.mode : (await stat(target)).mode
    await replaceFile(target, await update(), mode)
  } finally {
    await lock.close()
    await rm(lockPath, { force: true })
  }
}
