import { modelChoices } from "./discovery"

const modelDescriptions = {
  metadata: {
    title: "Catalog metadata",
    description: "Search by title, artist or tags. No audio files needed.",
    status: "No weights needed",
  },
  clap: {
    title: "CLAP",
    description:
      "Describe a sound, such as soft piano, or pick a track to find similar recordings.",
    status: "Audio model",
  },
  "music-clap": {
    title: "Music-CLAP",
    description:
      "Match a description or a reference track with a version of CLAP trained on music.",
    status: "Audio model",
  },
  mert: {
    title: "MERT",
    description:
      "Pick a track or a clip to find similar recordings by sound. Requires audio input.",
    status: "Experimental",
  },
  "mert-mixed": {
    title: "MERT Mixed",
    description:
      "Compare a track or clip using three layers of MERT. Uses the same download as MERT.",
    status: "Experimental",
  },
  muq: {
    title: "MuQ-MuLan",
    description:
      "Search by track or by a detailed description. MuQ accepts longer text than CLAP.",
    status: "Experimental",
  },
  hybrid: {
    title: "CLAP + MERT",
    description:
      "Pick a track or clip. CLAP and MERT each rank the matches, then combine their results.",
    status: "Experimental",
  },
} as const

export const modelCards = modelChoices.map(({ id }) => ({
  id,
  ...modelDescriptions[id],
}))

export const modelStartupChecks = modelChoices
  .map(({ id }) => id)
  .filter((id) => id !== "metadata")

export const modelDownloadSymbols = { idle: "↓", running: "×" } as const

export const modelAvailabilityDirectory = "models"

export const modelDependencies = {
  clap: ["clap"],
  "music-clap": ["music-clap"],
  mert: ["mert"],
  "mert-mixed": ["mert-mixed"],
  muq: ["muq"],
  hybrid: ["clap", "mert"],
} as const
