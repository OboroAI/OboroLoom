// A one-second PCM tone exercises the audio-only model and the configured decoder.
export function modelCheckAudio() {
  const rate = 24000
  const wav = Buffer.alloc(44 + rate * 2)
  wav.write("RIFF")
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write("WAVEfmt ", 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write("data", 36)
  wav.writeUInt32LE(rate * 2, 40)
  for (let sample = 0; sample < rate; sample++) {
    wav.writeInt16LE(
      Math.round(Math.sin((sample / rate) * 440 * 2 * Math.PI) * 4096),
      44 + sample * 2,
    )
  }

  return wav
}
