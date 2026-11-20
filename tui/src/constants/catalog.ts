export const requiredCatalogFields = ["id", "title", "artist"] as const
export const optionalCatalogFields = ["album", "genre", "file"] as const

export const catalogDirectoryName = "oboro-music"
export const defaultCatalogName = "catalog.json"
export const catalogPathSetting = "catalog-path"
