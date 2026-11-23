"""Emit the installer's small JSON-lines protocol without terminal escape codes."""

import json
import re
import subprocess
import time
from collections import deque


def emit(stage: str, label: str = "", **values) -> None:
    """Publish a phase or measured transfer counters."""
    print(json.dumps({"stage": stage, "label": label, **values}), flush=True)


def run_pip(command: list[str]) -> None:
    """Read pip's raw download counters and keep dependency errors concise."""
    label = "Python packages"
    started = time.monotonic()
    previous = 0
    errors = deque(maxlen=12)
    with subprocess.Popen(
        command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, bufsize=1
    ) as child:
        for line in child.stdout:
            line = line.strip()
            errors.append(line)
            if line.startswith(("Downloading ", "Using cached ")):
                label = line.split()[1].split("-")[0]
                previous = 0
                started = time.monotonic()
                emit("dependencies", label)
            elif match := re.fullmatch(r"Progress (\d+) of (\d+)", line):
                completed, total = map(int, match.groups())
                if completed < previous:
                    started = time.monotonic()
                previous = completed
                elapsed = max(0.001, time.monotonic() - started)
                emit(
                    "dependencies",
                    label,
                    completed=completed,
                    total=total,
                    remainingSeconds=(total - completed) / (completed / elapsed)
                    if completed
                    else None,
                )
            elif line.startswith("Installing collected packages"):
                emit("configuring", "Python packages")
        if child.wait():
            raise RuntimeError("\n".join(errors))
