"""Reuse compatible interpreters and manage only application-owned environments."""

import importlib
import importlib.metadata
import json
import os
import shutil
import subprocess
from pathlib import Path

from oboro_worker.constants.installation import (
    MODEL_GROUPS,
    PROFILE_IMPORTS,
    PROFILES,
    PROJECT_ROOT,
    WORKER_ROOT,
)
from oboro_worker.install_progress import emit, run_pip
from oboro_worker.model_files import weights_present


def requirements(profile: str) -> dict[str, str]:
    """Read the repository's pinned dependency list, including its base group."""
    result = {}
    paths = [WORKER_ROOT / PROFILES["base"]]
    if profile != "base":
        paths.append(WORKER_ROOT / PROFILES[profile])
    for path in paths:
        for line in path.read_text().splitlines():
            if "==" in line and not line.startswith("#"):
                name, version = line.strip().split("==", 1)
                result[name] = version
    return result


def probe(profile: str) -> bool:
    """Validate pinned packages and import the selected backend before reuse."""
    try:
        for name, version in requirements(profile).items():
            if importlib.metadata.version(name) != version:
                return False
        modules = PROFILE_IMPORTS["base"] + (
            () if profile == "base" else PROFILE_IMPORTS[profile]
        )
        for module in modules:
            importlib.import_module(module)
        if profile == "muq":
            from muq import MuQMuLan

            if MuQMuLan is None:
                return False
        return True
    except (ImportError, RuntimeError, OSError, ValueError):
        return False


def interpreter(directory: Path) -> Path:
    """Locate a venv interpreter on Windows or Unix."""
    return directory / ("Scripts/python.exe" if os.name == "nt" else "bin/python")


def read_registry(directory: Path) -> dict:
    """Read the installation registry without depending on a Python environment."""
    try:
        return json.loads((directory / "environments.json").read_text())
    except (FileNotFoundError, ValueError):
        return {}


def write_registry(directory: Path, registry: dict) -> None:
    """Atomically publish resolved interpreters for CLI and TUI."""
    directory.mkdir(parents=True, exist_ok=True)
    temporary = directory / "environments.json.tmp"
    temporary.write_text(json.dumps(registry) + "\n")
    temporary.replace(directory / "environments.json")


def compatible(python: str, profile: str) -> bool:
    """Probe a candidate in its own process, never import it into the installer."""
    try:
        result = subprocess.run(
            [
                python,
                "-B",
                str(WORKER_ROOT / "manage_models.py"),
                "probe",
                "--profile",
                profile,
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            timeout=90,
            check=False,
        )
        return result.returncode == 0
    except (OSError, subprocess.TimeoutExpired):
        return False


def ensure_environment(directory: Path, profile: str, source_python: str) -> str:
    """Reuse a suitable environment, or create and verify an isolated managed venv."""
    registry = read_registry(directory)
    owned = directory / "environments" / profile
    candidates = [
        source_python,
        registry.get(profile, {}).get("python"),
        str(interpreter(owned)),
        str(interpreter(PROJECT_ROOT / ".venv-muq")),
    ]
    candidates.extend(item.get("python") for item in registry.values())
    emit("environment", "Python")
    python = next(
        (
            candidate
            for candidate in dict.fromkeys(candidates)
            if candidate and compatible(candidate, profile)
        ),
        None,
    )
    if python is None:
        python = create_environment(owned, profile, source_python)

    registry[profile] = {
        "python": python,
        "sourcePython": source_python,
        "managed": str(owned) if Path(python) == interpreter(owned) else None,
    }
    write_registry(directory, registry)
    return python


def create_environment(owned: Path, profile: str, source_python: str) -> str:
    """Install dependencies in the managed venv and verify it before registration."""
    emit("environment", "Python")
    subprocess.run(
        [source_python, "-m", "venv", str(owned)],
        check=True,
        stdout=subprocess.DEVNULL,
    )
    python = str(interpreter(owned))

    help_text = subprocess.run(
        [python, "-m", "pip", "install", "--help"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    if "raw" not in help_text:
        run_pip(
            [
                python,
                "-m",
                "pip",
                "install",
                "--disable-pip-version-check",
                "--upgrade",
                "pip",
                "--progress-bar",
                "off",
            ]
        )
    run_pip(
        [
            python,
            "-m",
            "pip",
            "install",
            "--disable-pip-version-check",
            "--progress-bar",
            "raw",
            "-r",
            str(WORKER_ROOT / PROFILES[profile]),
        ]
    )
    emit("configuring", "Python")
    if not compatible(python, profile):
        raise RuntimeError("Python dependencies could not be loaded")

    return python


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
        if path.exists():
            shutil.rmtree(path)
        for name in users:
            registry.pop(name, None)
    write_registry(directory, registry)
