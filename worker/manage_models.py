"""Install isolated environments and pinned model weights for Oboro Loom."""

import argparse
import os
import shutil
import subprocess
import sys
from pathlib import Path

from oboro_worker.constants.installation import MODEL_GROUPS, WORKER_ROOT
from oboro_worker.install_progress import emit
from oboro_worker.model_environments import (
    ensure_environment,
    probe,
    read_registry,
    write_registry,
)
from oboro_worker.model_files import download_weights, remove_weights, weights_present
from oboro_worker.model_storage import model_storage_inventory


def remove_unused_environments(directory: Path, cache: Path) -> None:
    """Keep shared or external interpreters; remove only unused managed venvs."""
    registry = read_registry(directory)
    for profile, entry in tuple(registry.items()):
        owned = entry.get("managed")
        if not owned:
            continue
        users = [
            name
            for name, value in registry.items()
            if value["python"] == entry["python"]
        ]
        needed = any(
            weights_present(cache, model)
            for model in MODEL_GROUPS
            if ("muq" if model == "muq" else "base") in users
        )
        if needed:
            continue
        path = Path(owned)
        if path.parent != directory / "environments" or path.is_symlink():
            raise RuntimeError("Refusing to remove an external environment")
        shutil.rmtree(path) if path.exists() else None
        for name in users:
            registry.pop(name, None)
    write_registry(directory, registry)


def main() -> None:
    """Stream setup phases while keeping the normal worker offline."""
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "operation",
        choices=("probe", "environment", "install", "weights", "remove", "inventory"),
    )
    parser.add_argument("--target", choices=MODEL_GROUPS, default="clap")
    parser.add_argument("--profile", choices=("base", "muq"), default="base")
    parser.add_argument("--state-dir", type=Path)
    parser.add_argument("--cache", type=Path)
    parser.add_argument("--python", default=sys.executable)
    args = parser.parse_args()
    if (
        args.operation in ("install", "remove", "environment")
        and os.name != "nt"
        and os.getpgrp() != os.getpid()
    ):
        # Bun's child_process adapter does not always honor detached on macOS.
        # Keep pip and download children in one cancellable process group.
        os.setsid()
    if args.operation == "probe":
        sys.exit(0 if probe(args.profile) else 1)
    if args.operation == "inventory":
        emit("inventory", storage=model_storage_inventory(args.cache))
        return
    if args.operation == "weights":
        download_weights(args.cache, args.target)
        return

    if args.operation == "remove":
        emit("removing", args.target)
        remove_weights(args.cache, args.target)
        remove_unused_environments(args.state_dir, args.cache)
        emit(
            "removed",
            args.target,
            models={name: weights_present(args.cache, name) for name in MODEL_GROUPS},
        )
        return

    profile = "muq" if args.target == "muq" else "base"
    python = ensure_environment(args.state_dir, profile, args.python)
    if args.operation == "environment":
        emit("ready", python)
        return

    environment = {
        **os.environ,
        "HF_HOME": str(args.cache),
        "HF_HUB_CACHE": str(args.cache / "hub"),
        "HF_HUB_DISABLE_IMPLICIT_TOKEN": "1",
        "HF_HUB_DISABLE_TELEMETRY": "1",
        "HF_HUB_DISABLE_PROGRESS_BARS": "1",
        "HF_HUB_DISABLE_XET": "1",
    }
    environment.pop("HF_HUB_OFFLINE", None)
    subprocess.run(
        [
            python,
            "-B",
            str(WORKER_ROOT / "manage_models.py"),
            "weights",
            "--target",
            args.target,
            "--cache",
            str(args.cache),
        ],
        env=environment,
        check=True,
    )
    emit("installed", args.target, python=python)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:  # noqa: BLE001 - serialize failures at the process boundary.
        emit("error", str(error))
        sys.exit(1)
