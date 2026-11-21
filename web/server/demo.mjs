import { access, mkdtemp, mkdir, rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { generateDemo } from '../../examples/demo/generate.mjs'

export async function demoCatalog(directory) {
  const dest = join(directory, 'demo-v1'),
    catalog = join(dest, 'catalog.json')
  try {
    await access(catalog)
    return catalog
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const staging = await mkdtemp(join(directory, '.demo-'))
  try {
    await generateDemo(staging)
    try {
      await rename(staging, dest)
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error
      await access(catalog)
    }
    return catalog
  } finally {
    await rm(staging, { recursive: true, force: true })
  }
}
