"""File metadata for measured model downloads."""

from dataclasses import dataclass
from pathlib import Path
from typing import TypedDict


class ModelStorage(TypedDict):
    """Local weight bytes and the estimated missing transfer."""

    installedBytes: int
    downloadBytes: int


@dataclass(frozen=True)
class DownloadFile:
    """A pinned hub file and its resumable local locations."""

    repo: str
    revision: str
    name: str
    size: int
    snapshot: Path
    partial: Path

    def completed(self) -> int:
        """Count existing or partially downloaded bytes without estimating."""
        for path in (self.snapshot, self.partial):
            try:
                return min(self.size, path.stat().st_size)
            except FileNotFoundError:
                pass
        return 0
