export const providerSettingsFile = "providers.json"

export const providerStartupChecks = [
  "listenbrainz",
  "local",
  "deezer",
  "open-audio",
] as const

export const providerFormActions = ["save", "cancel"] as const

export const providerCards = [
  {
    id: "listenbrainz",
    description: "Find music by genre without an account.",
  },
  {
    id: "local",
    description: "Search your music from a JSON catalog or a folder.",
  },
  {
    id: "spotify",
    description: "Add Spotify links with your app credentials.",
  },
  {
    id: "deezer",
    description: "Find tracks and Deezer links without an API key.",
  },
  {
    id: "lastfm",
    description: "Find related artists and tracks with a Last.fm API key.",
  },
  {
    id: "acoustid",
    description: "Identify recordings using your AcoustID key and fpcalc.",
  },
  {
    id: "navidrome",
    description: "Browse your server library using your Navidrome login.",
  },
  {
    id: "open-audio",
    description:
      "Use the built-in collection or add a licensed audio manifest.",
  },
] as const

export const providerSetupHints = {
  spotify:
    "Copy the Client ID and Client Secret from your app in the Spotify Developer Dashboard.",
  lastfm: "Copy the API key from your Last.fm API account.",
  acoustid:
    "Copy the client key from your registered AcoustID application. Install fpcalc to check audio fingerprints.",
  navidrome:
    "Enter your server URL and Navidrome login. A folder ID limits the library to that folder.",
  "open-audio":
    "Enter a path to your manifest, or leave it blank to use the built-in collection.",
  connect: "Choose the JSON catalog you want to search in Local tracks.",
  import:
    "Enter a music folder to scan for audio or a JSON catalog to import into Local tracks.",
  audio: "Clearing a field applies Auto detection.",
} as const

export const providerForms = {
  spotify: [
    { key: "clientId", label: "Client ID", example: "Paste the app Client ID" },
    {
      key: "clientSecret",
      label: "Client Secret",
      example: "Paste the app Client Secret",
      secret: true,
    },
    {
      key: "market",
      label: "Market",
      example: "Two-letter market code, e.g. US",
    },
  ],
  lastfm: [
    {
      key: "apiKey",
      label: "API key",
      example: "Paste your Last.fm API key",
      secret: true,
    },
  ],
  acoustid: [
    {
      key: "clientKey",
      label: "Client key",
      example: "Paste your AcoustID client key",
      secret: true,
    },
  ],
  navidrome: [
    { key: "url", label: "Server URL", example: "https://music.example.org" },
    { key: "username", label: "Username", example: "Your Navidrome username" },
    {
      key: "password",
      label: "Password",
      example: "Your Navidrome password",
      secret: true,
    },
    {
      key: "musicFolderId",
      label: "Music folder ID",
      example: "All folders",
      optional: true,
    },
  ],
  "open-audio": [
    {
      key: "manifest",
      label: "Manifest",
      example: "Blank uses the built-in manifest",
      optional: true,
    },
  ],
} as const
