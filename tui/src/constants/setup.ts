export const setupForms = {
  connect: {
    title: "Connect catalog",
    action: "Connect",
    fields: [
      { key: "path", label: "JSON path", example: "~/Music/catalog.json" },
    ],
  },
  add: {
    title: "Add track",
    action: "Save track",
    fields: [
      { key: "title", label: "Title", example: "Required" },
      { key: "artist", label: "Artist", example: "Required" },
      { key: "album", label: "Album", example: "Optional" },
      { key: "genre", label: "Genre", example: "Optional" },
      {
        key: "file",
        label: "Audio path",
        example: "Optional · absolute or relative to catalog",
      },
    ],
  },
  import: {
    title: "Import music library",
    action: "Import",
    fields: [
      { key: "path", label: "Source", example: "~/Music or catalog.json" },
    ],
  },
  options: {
    title: "Discovery options",
    action: "Search",
    fields: [
      {
        key: "description",
        label: "Description",
        example: "Text search · leave empty for a reference",
      },
      {
        key: "track",
        label: "Reference ID",
        example: "Selected library track",
      },
      { key: "start", label: "Start", example: "Seconds or MM:SS" },
      { key: "end", label: "End", example: "Seconds or MM:SS" },
      { key: "genre", label: "Genre", example: "ambient, jazz…" },
      { key: "mood", label: "Mood", example: "calm, dark…" },
      { key: "tempo", label: "Tempo", example: "slow / moderate / fast" },
      { key: "instrument", label: "Instrument", example: "piano, synths…" },
      { key: "vocals", label: "Vocals", example: "instrumental / vocals" },
      {
        key: "diversity",
        label: "Diversity",
        example: "close / balanced / explore",
      },
      { key: "depth", label: "Depth", example: "fast / balanced / deep" },
      {
        key: "model",
        label: "Model",
        example: "metadata, clap, music-clap, mert, mert-mixed, muq, hybrid",
      },
    ],
  },
  audio: {
    title: "Audio runtime",
    action: "Save runtime",
    fields: [
      {
        key: "python",
        label: "Python",
        example: "Auto · interpreter or path to venv python",
      },
      {
        key: "modelCache",
        label: "Weights",
        example: "Auto · model cache directory",
      },
      {
        key: "device",
        label: "Device",
        options: [
          { value: "", label: "Auto" },
          { value: "cpu", label: "cpu" },
          { value: "mps", label: "mps" },
        ],
      },
      { key: "ffmpeg", label: "FFmpeg", example: "Auto · executable or path" },
      {
        key: "ffprobe",
        label: "FFprobe",
        example: "Auto · executable or path",
      },
    ],
  },
} as const

export const compactSetupActions: Readonly<Record<string, string>> = {
  "Save and enable": "Connect",
  "Save settings": "Save",
}
