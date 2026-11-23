"""Exercise model setup, shared environments and scoped deletion without downloads."""

import json
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

from oboro_worker.constants import MODELS
from oboro_worker.constants.experimental import MUQ_DEPENDENCIES
from oboro_worker.model_environments import (
    ensure_environment,
    interpreter,
    read_registry,
    remove_unused_environments,
    write_registry,
)
from oboro_worker.model_files import remove_weights, repository_root, weights_present
from oboro_worker.types.installation import DownloadFile


def cached_model(cache: Path, model: str) -> None:
    """Build only the files required by the registry's cache-presence contract."""
    spec = MODELS[model]
    root = repository_root(cache, spec["id"]) / "snapshots" / spec["revision"]
    root.mkdir(parents=True, exist_ok=True)
    for name in (
        "config.json",
        "pytorch_model.bin",
        "preprocessor_config.json",
        "tokenizer.json",
    ):
        (root / name).write_text("fixture")
    if model == "muq":
        for repo, revision in MUQ_DEPENDENCIES.values():
            tower = repository_root(cache, repo) / "snapshots" / revision
            tower.mkdir(parents=True, exist_ok=True)
            for name in ("config.json", "model.safetensors", "tokenizer.json"):
                (tower / name).write_text("fixture")


class ModelInstallationTests(unittest.TestCase):
    def test_new_managed_environment_is_verified_before_registration(self):
        for progress_help in ("raw", "off on"):
            with (
                self.subTest(progress_help=progress_help),
                tempfile.TemporaryDirectory() as temporary,
            ):
                directory = Path(temporary)
                owned = directory / "environments" / "base"
                with (
                    patch(
                        "oboro_worker.model_environments.compatible", return_value=False
                    ) as compatible,
                    patch(
                        "oboro_worker.model_environments.subprocess.run",
                        return_value=SimpleNamespace(stdout=progress_help),
                    ) as run,
                    patch("oboro_worker.model_environments.run_pip") as pip,
                ):

                    def installed(_command, directory=directory):
                        self.assertEqual(read_registry(directory), {})
                        compatible.return_value = True

                    pip.side_effect = installed
                    python = ensure_environment(directory, "base", "source-python")

                self.assertEqual(python, str(interpreter(owned)))
                self.assertEqual(
                    run.call_args_list[0].args[0],
                    ["source-python", "-m", "venv", str(owned)],
                )
                self.assertEqual(pip.call_count, 1 if progress_help == "raw" else 2)
                self.assertIn("-r", pip.call_args.args[0])
                self.assertEqual(
                    read_registry(directory)["base"]["managed"], str(owned)
                )

    def test_failed_environment_verification_preserves_existing_registry(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            registry = {"muq": {"python": "existing", "managed": None}}
            write_registry(directory, registry)
            with (
                patch("oboro_worker.model_environments.compatible", return_value=False),
                patch(
                    "oboro_worker.model_environments.subprocess.run",
                    return_value=SimpleNamespace(stdout="raw"),
                ),
                patch("oboro_worker.model_environments.run_pip"),
                self.assertRaisesRegex(
                    RuntimeError, "dependencies could not be loaded"
                ),
            ):
                ensure_environment(directory, "base", "source-python")

            self.assertEqual(read_registry(directory), registry)

    def test_reuses_compatible_configured_environment_without_pip(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            with (
                patch("oboro_worker.model_environments.compatible", return_value=True),
                patch("oboro_worker.model_environments.run_pip") as pip,
            ):
                python = ensure_environment(directory, "muq", "existing-python")
            self.assertEqual(python, "existing-python")
            pip.assert_not_called()
            self.assertIsNone(read_registry(directory)["muq"]["managed"])

    def test_reuses_a_registered_shared_environment_when_source_lacks_dependencies(
        self,
    ):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            write_registry(
                directory,
                {"muq": {"python": "shared-python", "sourcePython": "source"}},
            )
            with (
                patch(
                    "oboro_worker.model_environments.compatible",
                    side_effect=lambda python, _profile: python == "shared-python",
                ),
                patch("oboro_worker.model_environments.run_pip") as pip,
            ):
                python = ensure_environment(directory, "base", "source")
            self.assertEqual(python, "shared-python")
            self.assertEqual(
                read_registry(directory)["base"]["python"], "shared-python"
            )
            pip.assert_not_called()

    def test_removing_muq_preserves_shared_environment_until_last_model_is_removed(
        self,
    ):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary) / "runtimes"
            cache = Path(temporary) / "weights"
            owned = directory / "environments" / "muq"
            owned.mkdir(parents=True)
            entry = {
                "python": str(interpreter(owned)),
                "sourcePython": "source",
                "managed": str(owned),
            }
            write_registry(directory, {"base": entry, "muq": entry})
            cached_model(cache, "clap")
            cached_model(cache, "muq")

            remove_weights(cache, "muq")
            remove_unused_environments(directory, cache)
            self.assertTrue(owned.exists())
            self.assertTrue(weights_present(cache, "clap"))
            self.assertFalse(weights_present(cache, "muq"))

            remove_weights(cache, "clap")
            remove_unused_environments(directory, cache)
            self.assertFalse(owned.exists())
            self.assertEqual(read_registry(directory), {})

    def test_removal_never_deletes_an_external_environment(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary) / "runtimes"
            external = Path(temporary) / "user-venv"
            external.mkdir()
            write_registry(
                directory,
                {"base": {"python": str(interpreter(external)), "managed": None}},
            )
            remove_unused_environments(directory, Path(temporary) / "empty-cache")
            self.assertTrue(external.exists())

    def test_removal_preserves_other_revisions_and_shared_blobs(self):
        with tempfile.TemporaryDirectory() as temporary:
            cache = Path(temporary)
            spec = MODELS["mert"]
            root = repository_root(cache, spec["id"])
            current = root / "snapshots" / spec["revision"]
            other = root / "snapshots" / "other-revision"
            current.mkdir(parents=True)
            other.mkdir()
            blobs = root / "blobs"
            blobs.mkdir()
            (blobs / "shared").write_text("shared")
            (blobs / "unique").write_text("unique")
            (current / "config.json").symlink_to(blobs / "shared")
            (current / "pytorch_model.bin").symlink_to(blobs / "unique")
            (other / "config.json").symlink_to(blobs / "shared")

            remove_weights(cache, "mert-mixed")
            self.assertFalse(current.exists())
            self.assertTrue(other.exists())
            self.assertTrue((blobs / "shared").exists())
            self.assertFalse((blobs / "unique").exists())

    def test_partial_download_counts_actual_resumable_bytes(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            item = DownloadFile(
                "repo", "revision", "weights", 12, root / "snapshot", root / "partial"
            )
            self.assertEqual(item.completed(), 0)
            item.partial.write_bytes(b"1234")
            self.assertEqual(item.completed(), 4)
            item.snapshot.write_bytes(b"123456789012")
            self.assertEqual(item.completed(), 12)

    def test_incomplete_registry_is_safe_to_repair(self):
        with tempfile.TemporaryDirectory() as temporary:
            directory = Path(temporary)
            (directory / "environments.json").write_text("{")
            self.assertEqual(read_registry(directory), {})
            write_registry(directory, {"base": {"python": "ready"}})
            self.assertEqual(
                json.loads((directory / "environments.json").read_text())["base"][
                    "python"
                ],
                "ready",
            )


if __name__ == "__main__":
    unittest.main()
