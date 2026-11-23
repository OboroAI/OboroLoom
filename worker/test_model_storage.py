"""Verify size reporting against isolated caches, without downloads."""

import tempfile
import unittest
from pathlib import Path

from oboro_worker.constants import MODELS
from oboro_worker.constants.model_storage import REPOSITORY_BYTES
from oboro_worker.model_files import repository_root
from oboro_worker.model_storage import model_storage, model_storage_inventory


class ModelStorageTests(unittest.TestCase):
    def test_missing_models_include_shared_dependencies_in_download_estimates(self):
        with tempfile.TemporaryDirectory() as temporary:
            sizes = model_storage_inventory(Path(temporary))

        self.assertEqual(sizes["clap"]["installedBytes"], 0)
        self.assertGreater(sizes["clap"]["downloadBytes"], 0)
        self.assertEqual(sizes["mert"], sizes["mert-mixed"])
        self.assertEqual(
            sizes["hybrid"]["downloadBytes"],
            sizes["clap"]["downloadBytes"] + sizes["mert"]["downloadBytes"],
        )
        self.assertEqual(
            sizes["muq"]["downloadBytes"],
            sum(
                REPOSITORY_BYTES[repo]
                for repo in (
                    "OpenMuQ/MuQ-MuLan-large",
                    "OpenMuQ/MuQ-large-msd-iter",
                    "FacebookAI/xlm-roberta-base",
                )
            ),
        )

    def test_installed_bytes_deduplicate_links_and_ignore_other_revisions(self):
        with tempfile.TemporaryDirectory() as temporary:
            cache = Path(temporary)
            spec = MODELS["mert"]
            root = repository_root(cache, spec["id"])
            snapshot = root / "snapshots" / spec["revision"]
            snapshot.mkdir(parents=True)
            blobs = root / "blobs"
            blobs.mkdir()
            weights = blobs / "weights"
            weights.write_bytes(b"x" * 1024)
            (snapshot / "pytorch_model.bin").symlink_to(weights)
            (snapshot / "same-weights.bin").symlink_to(weights)
            (snapshot / "config.json").write_bytes(b"{}")
            other = root / "snapshots" / "other"
            other.mkdir()
            (other / "pytorch_model.bin").write_bytes(b"y" * 2048)

            measured = model_storage(cache, "mert")
            self.assertEqual(measured["installedBytes"], 1026)
            self.assertEqual(
                measured["downloadBytes"], REPOSITORY_BYTES[spec["id"]] - 1026
            )
            self.assertEqual(model_storage(cache, "mert-mixed"), measured)


if __name__ == "__main__":
    unittest.main()
