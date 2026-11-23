import { modelChoices } from "./discovery"

const modelDescriptions = {
  metadata: {
    title: "Catalog metadata",
    description: "Search titles, artists and tags without a neural model.",
    status: "No weights needed",
  },
  clap: {
    title: "CLAP",
    description: "Find music from a description or a reference recording.",
    status: "Audio model",
  },
  "music-clap": {
    title: "Music-CLAP",
    description:
      "Compare descriptions and recordings with a music-trained CLAP.",
    status: "Audio model",
  },
  mert: {
    title: "MERT",
    description:
      "Find similar recordings from audio. Text search is unavailable.",
    status: "Experimental",
  },
  "mert-mixed": {
    title: "MERT Mixed",
    description:
      "Compare audio using several MERT layers. Shares the MERT weights.",
    status: "Experimental",
  },
  muq: {
    title: "MuQ-MuLan",
    description:
      "Match music and descriptions. Requires the separate MuQ Python environment.",
    status: "Experimental",
  },
  hybrid: {
    title: "CLAP + MERT",
    description:
      "Combine CLAP and MERT rankings from the same audio reference.",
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

export const modelEngine = "PyTorch"

export const modelRuntimeFields = [
  {
    key: "python",
    label: "Python",
    description: "Runs the analyzer and its installed model dependencies.",
  },
  {
    key: "modelCache",
    label: "Weights",
    description: "Stores downloaded model files for local inference.",
  },
  {
    key: "ffmpeg",
    label: "FFmpeg",
    description: "Decodes audio and prepares fragments for the model.",
  },
  {
    key: "ffprobe",
    label: "ffprobe",
    description: "Reads audio duration, streams and file metadata.",
  },
] as const
