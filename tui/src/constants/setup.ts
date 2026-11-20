export const setupForms = {
  connect: {
    title: "Connect catalog",
    action: "Connect",
    fields: [{ key: "path", label: "JSON path", example: "~/Music/catalog.json" }],
  },
  add: {
    title: "Add track",
    action: "Save track",
    fields: [
      { key: "title", label: "Title", example: "Required" },
      { key: "artist", label: "Artist", example: "Required" },
      { key: "album", label: "Album", example: "Optional" },
      { key: "genre", label: "Genre", example: "Optional" },
      { key: "file", label: "Audio path", example: "Optional · absolute or relative to catalog" },
    ],
  },
  audio: {
    title: "Audio runtime",
    action: "Save runtime",
    fields: [
      { key: "python", label: "Python", example: "Auto · interpreter or path to venv python" },
      { key: "modelCache", label: "Weights", example: "Auto · model cache directory" },
      { key: "device", label: "Device", example: "Auto · cpu or mps" },
      { key: "ffmpeg", label: "FFmpeg", example: "Auto · executable or path" },
      { key: "ffprobe", label: "ffprobe", example: "Auto · executable or path" },
    ],
  },
} as const
