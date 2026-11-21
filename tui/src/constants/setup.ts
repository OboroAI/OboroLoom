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
      { key: "file", label: "Audio path", example: "File path" },
    ],
  },
  import: {
    title: "Import music library", action: "Import",
    fields: [{ key: "path", label: "Source", example: "Folder or catalog.json" }],
  },
  options: {
    title: "Discovery options", action: "Search",
    fields: [
      { key: "description", label: "Description", example: "Text or reference" },
      { key: "track", label: "Reference ID", example: "Track ID" },
      { key: "start", label: "Start", example: "Seconds or MM:SS" },
      { key: "end", label: "End", example: "Seconds or MM:SS" },
      { key: "genre", label: "Genre", example: "ambient, jazz…" },
      { key: "mood", label: "Mood", example: "calm, dark…" },
      { key: "tempo", label: "Tempo", example: "slow / moderate / fast" },
      { key: "instrument", label: "Instrument", example: "piano, synths…" },
      { key: "vocals", label: "Vocals", example: "instrumental / vocals" },
      { key: "diversity", label: "Diversity", example: "close / balanced / explore" },
      { key: "depth", label: "Depth", example: "fast / balanced / deep" },
      { key: "model", label: "Model", example: "metadata, clap, music-clap, mert, mert-mixed, muq, hybrid" },
    ],
  },
  providers: {
    title: "Connect provider configuration", action: "Connect",
    fields: [{ key: "path", label: "Config JSON", example: "Blank to disconnect" }],
  },
  providerCheck: {
    title: "Check provider", action: "Test",
    fields: [{ key: "provider", label: "Provider", example: "lastfm, deezer, spotify, navidrome, open-audio" }],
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

export const discoveryFilters = [
  { key: "s", setting: "hideSeen", label: "Hide seen" },
  { key: "x", setting: "hideLibrary", label: "External only" },
  { key: "k", setting: "hideKnown", label: "Hide known" },
] as const

export const setupLayout = { contentWidth: 78, fieldLabelWidth: 12, sourceNameWidth: 16, shortTestWidth: 32 } as const
