export interface CatalogStateOptions {
  blocked: () => boolean
  beforeChange: () => void
  afterChange: () => void
  beforeReload: () => void
  afterReload: () => void
}
