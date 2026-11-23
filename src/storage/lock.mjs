import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

// SQLite holds the OS lock over the complete read/modify/rename operation.
// Leave the sidecar in place so every process locks the same inode.
export async function withWriter(
  path,
  operation,
  busyMessage = 'Catalog is being edited. Try again after the current update finishes.',
) {
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const lock = new DatabaseSync(path + '.writer.sqlite')
  try {
    try {
      lock.exec('PRAGMA busy_timeout=0')
      lock.exec('BEGIN IMMEDIATE')
    } catch (error) {
      if (
        error.errcode === 5 ||
        error.code === 'SQLITE_BUSY' ||
        /database is locked/i.test(error.message)
      ) {
        throw new Error(busyMessage)
      }
      throw error
    }
    return await operation()
  } finally {
    // Closing the connection rolls back the empty transaction. The OS also releases it on process exit.
    lock.close()
  }
}
