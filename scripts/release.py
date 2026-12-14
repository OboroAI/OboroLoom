"""Build a byte-for-byte reproducible source distribution from the public file allowlist."""

import argparse
import gzip
import hashlib
import io
import itertools
import json
import re
import tarfile
from pathlib import Path
from tempfile import TemporaryDirectory

README_BANNER = "assets/oboro-loom.png"


def source_files(root: Path) -> list[Path]:
    """Collect only application sources, tests, examples, docs and build inputs."""
    patterns = (
        "README.md",
        "DESIGN.md",
        "LICENSE*",
        "licenses/*.txt",
        "package.json",
        "package-lock.json",
        "biome.json",
        "Dockerfile",
        ".dockerignore",
        ".github/workflows/discovery.yml",
        "scripts/release.py",
        "scripts/smoke-install.mjs",
        "scripts/import-history.mjs",
        "docs/*.md",
        "src/**/*.mjs",
        "test/*.test.mjs",
        "test-support/*.mjs",
        "test/fixtures/**/*.json",
        "evaluation/*.mjs",
        "evaluation/*.md",
        "evaluation/*.json",
        "examples/demo/*.mjs",
        "examples/demo/*.json",
        "examples/demo/*.md",
        "tui/README.md",
        "tui/package.json",
        "tui/bun.lock",
        "tui/bunfig.toml",
        "tui/tsconfig.json",
        "tui/scripts/**/*.mjs",
        "tui/src/**/*.ts",
        "tui/src/**/*.tsx",
        "tui/fixtures/*.json",
        "tui/test/*.ts",
        "tui/test/*.tsx",
        "tui/test-support/*.ts",
        "tui/test-support/*.mjs",
        "worker/*.py",
        "worker/oboro_worker/**/*.py",
        "worker/requirements*.txt",
        "web/**/*.mjs",
        "web/public/**/*.js",
        "web/public/**/*.css",
        "web/public/**/*.html",
    )
    paths = set(
        itertools.chain.from_iterable(root.glob(pattern) for pattern in patterns)
    )
    paths.update((root / README_BANNER, root / "LICENSE"))
    if any(path.is_symlink() or not path.is_file() for path in paths):
        raise ValueError("Unexpected link or directory in distribution inputs")
    return sorted(paths, key=lambda path: path.relative_to(root).as_posix())


def build(root: Path, directory: Path) -> Path:
    """Normalize archive paths, owners, modes and timestamps; verify packaged text."""
    version = json.loads((root / "tui/package.json").read_text())["version"]
    if not re.fullmatch(r"\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?", version):
        raise ValueError("Invalid TUI release version")
    prefix = f"oboro-loom-{version}"
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"{prefix}.tar.gz"
    private_path = re.compile(
        rb"(?:/(?:Users|Volumes)/[^ /]+/|[A-Za-z]:\\Users\\[^\\]+\\)"
    )
    private_key = re.compile(
        rb"-----BEGIN (?:OPENSSH |RSA |EC )?PRIVATE KEY-----|github_pat_[a-zA-Z0-9_]{35,}"
    )
    with TemporaryDirectory(dir=directory) as staging:
        temporary = Path(staging) / target.name
        with (
            temporary.open("wb") as raw,
            gzip.GzipFile(fileobj=raw, filename="", mode="wb", mtime=0) as zipped,
            tarfile.open(
                fileobj=zipped, mode="w", format=tarfile.PAX_FORMAT
            ) as archive,
        ):
            for path in source_files(root):
                relative = path.relative_to(root).as_posix()
                data = path.read_bytes()
                if relative != README_BANNER:
                    data = data.replace(b"\r\n", b"\n")
                if private_path.search(data) or private_key.search(data):
                    raise ValueError(
                        f"Personal path or credential marker in {path.relative_to(root)}"
                    )
                info = tarfile.TarInfo(f"{prefix}/{relative}")
                info.size = len(data)
                info.mode = 0o755 if relative == "tui/src/cli.ts" else 0o644
                archive.addfile(info, io.BytesIO(data))
        temporary.replace(target)
    return target


def main() -> None:
    """Write the release archive and print its SHA-256 for independent comparison."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output_directory", type=Path)
    args = parser.parse_args()
    path = build(Path(__file__).resolve().parents[1], args.output_directory.resolve())
    print(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {path.name}")


if __name__ == "__main__":
    main()
