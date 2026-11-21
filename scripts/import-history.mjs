import { stat } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { createHistory } from '../src/history.mjs'

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    catalog: { type: 'string' },
    directory: { type: 'string' },
    owner: { type: 'string' },
    help: { type: 'boolean', short: 'h' },
  },
})
if (values.help) {
  console.log(
    'node scripts/import-history.mjs STUDIO.json --catalog CATALOG.json\nnode scripts/import-history.mjs STUDIO.json --directory HISTORY_DIRECTORY --owner LOGIN',
  )
} else {
  try {
    const terminal = Boolean(values.catalog)
    if (
      positionals.length !== 1 ||
      (terminal && (values.directory || values.owner)) ||
      (!terminal && (!values.directory || !values.owner))
    ) {
      throw Error('Supply one Studio v1 JSON and either --catalog or both --directory and --owner (see --help)')
    }
    if (terminal && !(await stat(resolve(values.catalog))).isFile())
      throw Error('The selected catalog must be a file')
    const directory = terminal
      ? join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'oboro-music', 'history')
      : resolve(values.directory)
    const owner = terminal ? createHash('sha256').update(resolve(values.catalog)).digest('hex') : values.owner
    console.log(
      JSON.stringify(await createHistory({ directory, owner }).importStudio(resolve(positionals[0])), null, 2),
    )
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
