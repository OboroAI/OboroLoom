"""Read local weight sizes without loading models or accessing the network."""

import fnmatch
from pathlib import Path

from oboro_worker.constants.installation import MODEL_GROUPS
from oboro_worker.constants.model_storage import REPOSITORY_BYTES
from oboro_worker.model_files import repositories, repository_root
from oboro_worker.types.installation import ModelStorage


def model_storage(cache: Path, target: str) -> ModelStorage:
    """Count each physical weight file once and estimate the missing download."""
    installed = 0
    download = 0
    seen = set()
    for repo, revision, patterns in repositories(target):
        snapshot = repository_root(cache, repo) / "snapshots" / revision
        present = 0
        for path in snapshot.rglob("*"):
            try:
                if not path.is_file():
                    continue
                info = path.stat()
            except FileNotFoundError:
                # An installation or removal may finish while scanning.
                continue
            identity = (info.st_dev, info.st_ino)
            if identity not in seen:
                seen.add(identity)
                installed += info.st_size
            if any(fnmatch.fnmatch(path.name, pattern) for pattern in patterns):
                present += info.st_size
        download += max(0, REPOSITORY_BYTES[repo] - present)

    return {"installedBytes": installed, "downloadBytes": download}


def model_storage_inventory(cache: Path) -> dict[str, ModelStorage]:
    """Describe every mode, including modes sharing the same weights."""
    return {target: model_storage(cache, target) for target in MODEL_GROUPS}
