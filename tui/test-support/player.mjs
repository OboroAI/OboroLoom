#!/usr/bin/env node
import { fstatSync, readSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

// Full-file playback must pass a seekable input. Read the end without scanning the file.
const stat = fstatSync(0)
const args = process.argv.slice(2)
const tail = Buffer.alloc(4)
if (stat.isFile()) readSync(0, tail, 0, tail.length, stat.size - tail.length)
else readFileSync(0).subarray(-tail.length).copy(tail)
writeFileSync(join(dirname(process.argv[1]), 'played.json'), JSON.stringify({
  args, size: stat.size, regular: stat.isFile(), tail: tail.toString('hex'),
}))
