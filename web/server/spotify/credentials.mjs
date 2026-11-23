// Adapted from Navidrome Studio. See licenses/Studio-GPL-3.0.txt.
import fs from 'node:fs/promises'
import path from 'node:path'
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from 'node:crypto'
import { fail, random, secretString } from './protocol.mjs'

export function openCredentials(cacheDir, clientSecret, clientId) {
  const directory = path.join(cacheDir, 'spotify-playback')
  const filename = key => path.join(directory, key + '.json')
  const encryptionKey = key =>
    hkdfSync(
      'sha256',
      clientSecret,
      clientId,
      'oboro-spotify-playback-v1:' + key,
      32,
    )
  async function read(key) {
    try {
      const info = await fs.stat(filename(key))
      if (!info.isFile() || info.size > 32768) throw new Error()
      const wrapped = JSON.parse(await fs.readFile(filename(key), 'utf8'))
      if (wrapped.version !== 1) throw new Error()
      const decipher = createDecipheriv(
        'aes-256-gcm',
        encryptionKey(key),
        Buffer.from(wrapped.iv, 'base64url'),
      )
      decipher.setAAD(Buffer.from(key))
      decipher.setAuthTag(Buffer.from(wrapped.tag, 'base64url'))
      const value = JSON.parse(
        Buffer.concat([
          decipher.update(Buffer.from(wrapped.data, 'base64url')),
          decipher.final(),
        ]).toString(),
      )
      if (!secretString(value.refreshToken)) throw new Error()
      return value
    } catch (error) {
      if (error.code === 'ENOENT') return null
      throw fail(503, 'credential_storage_unavailable')
    }
  }

  async function write(key, value) {
    const temp = filename(key) + '.' + random() + '.tmp'
    try {
      await fs.mkdir(directory, { recursive: true, mode: 0o700 })
      const iv = randomBytes(12),
        cipher = createCipheriv('aes-256-gcm', encryptionKey(key), iv)
      cipher.setAAD(Buffer.from(key))
      const data = Buffer.concat([
        cipher.update(JSON.stringify(value)),
        cipher.final(),
      ])
      await fs.writeFile(
        temp,
        JSON.stringify({
          version: 1,
          iv: iv.toString('base64url'),
          tag: cipher.getAuthTag().toString('base64url'),
          data: data.toString('base64url'),
        }),
        { mode: 0o600, flag: 'wx' },
      )
      await fs.rename(temp, filename(key))
    } catch {
      throw fail(503, 'credential_storage_unavailable')
    } finally {
      await fs.unlink(temp).catch(() => {})
    }
  }

  async function remove(key) {
    try {
      await fs.unlink(filename(key))
    } catch (error) {
      if (error.code !== 'ENOENT')
        throw fail(503, 'credential_storage_unavailable')
    }
  }

  return { read, write, remove }
}
