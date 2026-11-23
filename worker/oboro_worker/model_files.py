"""Pinned weight downloads with byte counters and narrowly scoped removal."""

import fnmatch
import shutil
import threading
import time
from pathlib import Path

from oboro_worker.constants import MODELS, TRANSLATOR
from oboro_worker.constants.experimental import MUQ_DEPENDENCIES
from oboro_worker.constants.installation import (
    MODEL_GROUPS,
    PROGRESS_INTERVAL,
    TOWER_PATTERNS,
    WEIGHT_PATTERNS,
)
from oboro_worker.install_progress import emit
from oboro_worker.model_backends import cached_backend
from oboro_worker.types.installation import DownloadFile


def repositories(target: str) -> list[tuple[str, str, tuple[str, ...]]]:
    """Expand a mode into its pinned repositories, including MuQ's two towers."""
    result = []
    for model in MODEL_GROUPS[target]:
        spec = TRANSLATOR if model == "translator" else MODELS[model]
        result.append((spec["id"], spec["revision"], WEIGHT_PATTERNS))
        if model == "muq":
            result.extend(
                (repo, revision, TOWER_PATTERNS)
                for repo, revision in MUQ_DEPENDENCIES.values()
            )
    return result


def repository_root(cache: Path, repo: str) -> Path:
    """Resolve only the known repository directory inside the chosen cache."""
    return cache / "hub" / ("models--" + repo.replace("/", "--"))


def weights_present(cache: Path, target: str) -> bool:
    """Report physical weight presence independently of Python dependencies."""
    if target == "translator":
        root = (
            repository_root(cache, TRANSLATOR["id"])
            / "snapshots"
            / TRANSLATOR["revision"]
        )
        return (root / "pytorch_model.bin").is_file() and (
            root / "config.json"
        ).is_file()
    return all(cached_backend(cache, MODELS[model]) for model in MODEL_GROUPS[target])


def download_plan(cache: Path, target: str) -> list[DownloadFile]:
    """Read exact sizes and blob identities from the pinned hub revisions."""
    from huggingface_hub import HfApi

    result = []
    for repo, revision, patterns in repositories(target):
        metadata = HfApi(token=False).model_info(
            repo, revision=revision, files_metadata=True
        )
        root = repository_root(cache, repo)
        for item in metadata.siblings:
            if not any(
                fnmatch.fnmatch(item.rfilename, pattern) for pattern in patterns
            ):
                continue
            blob = item.lfs.sha256 if item.lfs else item.blob_id
            result.append(
                DownloadFile(
                    repo,
                    revision,
                    item.rfilename,
                    item.size,
                    root / "snapshots" / revision / item.rfilename,
                    root / "blobs" / f"{blob}.incomplete",
                )
            )
    return result


def download_weights(cache: Path, target: str) -> None:
    """Resume missing files and emit measured aggregate remaining bytes."""
    if weights_present(cache, target):
        emit("weights", target, completed=1, total=1, unit="files")
        return
    from huggingface_hub import snapshot_download

    emit("resolving", target)
    files = download_plan(cache, target)
    total = sum(item.size for item in files)
    initial = sum(item.completed() for item in files)
    started = time.monotonic()
    stopped = threading.Event()

    def progress() -> None:
        completed = sum(item.completed() for item in files)
        transferred = max(0, completed - initial)
        elapsed = max(0.001, time.monotonic() - started)
        emit(
            "weights",
            target,
            completed=completed,
            total=total,
            remainingSeconds=(total - completed) / (transferred / elapsed)
            if transferred
            else None,
        )

    def watch() -> None:
        while not stopped.wait(PROGRESS_INTERVAL):
            progress()

    observer = threading.Thread(target=watch, daemon=True)
    observer.start()
    try:
        progress()
        for repo, revision, _patterns in repositories(target):
            snapshot_download(
                repo,
                revision=revision,
                cache_dir=cache / "hub",
                token=False,
                max_workers=1,
                allow_patterns=[item.name for item in files if item.repo == repo],
            )
        if not weights_present(cache, target):
            raise RuntimeError("The model download is incomplete")
    finally:
        stopped.set()
        observer.join()
        progress()


def remove_weights(cache: Path, target: str) -> None:
    """Remove pinned revisions and unreferenced blobs, preserving other revisions."""
    for repo, revision, _patterns in repositories(target):
        root = repository_root(cache, repo)
        snapshot = root / "snapshots" / revision
        if root.is_symlink() or snapshot.is_symlink():
            raise RuntimeError("Refusing to remove a linked model directory")
        blobs = {path.resolve() for path in snapshot.rglob("*") if path.is_symlink()}
        shutil.rmtree(snapshot, ignore_errors=False) if snapshot.exists() else None
        remaining = {
            path.resolve()
            for path in (root / "snapshots").rglob("*")
            if path.is_symlink()
        }
        for blob in blobs - remaining:
            if blob.parent == (root / "blobs").resolve():
                blob.unlink(missing_ok=True)
        for ref in (root / "refs").rglob("*"):
            if ref.is_file() and ref.read_text().strip() == revision:
                ref.unlink()
