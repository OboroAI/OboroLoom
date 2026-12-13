export const diversities = ["close", "balanced", "explore"] as const
export const tempos = ["slow", "moderate", "fast"] as const
export const vocalModes = ["vocals", "instrumental"] as const
export const libraryKinds = ["track", "artist", "album"] as const
export const libraryLabels = {
  track: { title: "Tracks", column: "Title", empty: "No tracks yet." },
  artist: { title: "Artists", column: "Artist", empty: "No artists" },
  album: { title: "Albums", column: "Album", empty: "No albums" },
} as const
export const recentSearchLimit = 3
export const discoveryGenres = ["ambient", "jazz", "electronic", "rock"]
export const ratingNames = ["like", "dislike", "known"] as const
export const ratingMessages = {
  like: "Liked",
  dislike: "Disliked",
  known: "Marked as known",
  remove: "Rating removed",
} as const
