"""Exercise optional model isolation and versioned feature extraction without model downloads."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from oboro_worker.constants import MODELS
from oboro_worker.constants.experimental import MUQ_DEPENDENCIES
from oboro_worker.embedding_engine import EmbeddingEngine
from oboro_worker.errors import WorkerError
from oboro_worker.model_backends import chunk_features, load_muq
from oboro_worker.types.config import Config


class OptionalModelsTests(unittest.TestCase):
    def test_marian_uses_cpu_for_mps_search_and_keeps_acoustic_device(self):
        engine = EmbeddingEngine(Config(device="mps"))
        translator = engine.runtime.translator
        tokenizer, model = Mock(), Mock()
        modules = {
            "torch": SimpleNamespace(float32="float32"),
            "transformers": SimpleNamespace(MarianTokenizer=tokenizer, MarianMTModel=model),
        }
        with patch.dict(sys.modules, modules):
            translator.load()
        self.assertEqual(translator.device, "cpu")
        model.from_pretrained.return_value.eval.return_value.to.assert_called_once_with(device="cpu", dtype="float32")
        self.assertEqual(engine.config.device, "mps")

    def test_opt_in_is_independent_and_precedes_decoder_or_model_import(self):
        for opts, disabled in (
            ({}, ("mert", "mert-mixed", "muq")),
            ({"enable_mert": True}, ("muq",)),
            ({"enable_muq": True}, ("mert", "mert-mixed")),
        ):
            engine = EmbeddingEngine(Config(**opts))
            with patch.object(engine.runtime, "torch") as runtime:
                for name in disabled:
                    with (
                        self.subTest(name=name, opts=opts),
                        self.assertRaises(WorkerError) as error,
                    ):
                        engine.embed_audio(b"test bytes", name)
                    self.assertEqual(error.exception.code, "model_disabled")
                runtime.assert_not_called()

    def test_mert_shares_weights_but_exposes_distinct_pooling_and_version(self):
        import torch

        engine = EmbeddingEngine(Config(enable_mert=True))
        processor = Mock(return_value=SimpleNamespace(to=lambda _: {}))
        states = tuple(torch.tensor([[[layer, 1], [layer, 3]]], dtype=torch.float) for layer in range(13))
        model = Mock(return_value=SimpleNamespace(last_hidden_state=states[-1], hidden_states=states))
        with (
            patch.object(engine.runtime, "torch", return_value=torch),
            patch(
                "oboro_worker.model_runtime.load_backend",
                return_value=(processor, model),
            ) as load,
        ):
            self.assertIs(engine.runtime.load("mert")[1], engine.runtime.load("mert-mixed")[1])
            load.assert_called_once()
            self.assertEqual(load.call_args.args[2]["revision"], MODELS["mert-mixed"]["revision"])

        for name, expected in (("mert", [12, 2]), ("mert-mixed", [9, 2])):
            vector, weight = chunk_features(name, [], 24000, processor, model, "cpu", torch)
            self.assertEqual(vector.tolist(), expected)
            self.assertEqual(weight, 2)
            with self.assertRaises(WorkerError) as error:
                engine.embed_text("music", name)
            self.assertEqual(error.exception.code, "invalid_model")
        self.assertNotEqual(MODELS["mert"]["embeddingVersion"], MODELS["mert-mixed"]["embeddingVersion"])

    def test_cached_clap_requires_the_pinned_loader_weights_and_processor(self):
        with tempfile.TemporaryDirectory() as temp:
            engine = EmbeddingEngine(Config(cache=Path(temp)))
            spec = MODELS["clap"]
            root = Path(temp) / "hub" / ("models--" + spec["id"].replace("/", "--")) / "snapshots" / spec["revision"]
            root.mkdir(parents=True)
            for name in ("config.json", "model.safetensors", "preprocessor_config.json"):
                (root / name).touch()
            self.assertFalse(engine.health()["models"]["clap"]["cached"])
            (root / "pytorch_model.bin").touch()
            self.assertFalse(engine.health()["models"]["clap"]["cached"])
            (root / "tokenizer.json").touch()
            self.assertTrue(engine.health()["models"]["clap"]["cached"])

    def test_interrupted_muq_warmup_is_not_reported_as_cached(self):
        with tempfile.TemporaryDirectory() as temp:
            engine = EmbeddingEngine(Config(cache=Path(temp), enable_muq=True))

            def add(repo, revision, *names):
                folder = Path(temp) / "hub" / ("models--" + repo.replace("/", "--")) / "snapshots" / revision
                folder.mkdir(parents=True, exist_ok=True)
                for name in names:
                    (folder / name).touch()

            spec = MODELS["muq"]
            add(spec["id"], spec["revision"], "config.json", "pytorch_model.bin")
            self.assertFalse(engine.health()["models"]["muq"]["cached"])
            for repo, revision in MUQ_DEPENDENCIES.values():
                add(repo, revision, "config.json", "model.safetensors")
            self.assertFalse(engine.health()["models"]["muq"]["cached"])
            add(*MUQ_DEPENDENCIES["text"], "tokenizer.json")
            self.assertTrue(engine.health()["models"]["muq"]["cached"])

    def test_muq_resolves_pinned_local_towers_and_a_single_copy_of_nested_weights(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            config = {
                "audio_model": {"name": MUQ_DEPENDENCIES["audio"][0]},
                "text_model": {"name": "xlm-roberta-base"},
            }
            (root / "config.json").write_text(json.dumps(config))
            paths = [str(root), str(root / "audio"), str(root / "text")]
            fetch = Mock(side_effect=paths)
            constructor, tokenizer, checkpoint = Mock(), Mock(), Mock()
            options = {
                "cache_dir": temp,
                "revision": MODELS["muq"]["revision"],
                "local_files_only": True,
            }
            modules = {
                "muq": SimpleNamespace(MuQMuLan=constructor),
                "huggingface_hub": SimpleNamespace(snapshot_download=fetch),
                "transformers": SimpleNamespace(AutoTokenizer=tokenizer),
                "torch": SimpleNamespace(load=checkpoint),
            }
            with patch.dict(sys.modules, modules):
                load_muq(MODELS["muq"], options)

            repos = [(c.args[0], c.kwargs["revision"]) for c in fetch.call_args_list]
            self.assertEqual(
                repos,
                [
                    (MODELS["muq"]["id"], MODELS["muq"]["revision"]),
                    *MUQ_DEPENDENCIES.values(),
                ],
            )
            for call in fetch.call_args_list:
                self.assertTrue(call.kwargs["local_files_only"])
            for call in fetch.call_args_list[1:]:
                self.assertIn("model.safetensors", call.kwargs["allow_patterns"])
                self.assertNotIn("pytorch_model.bin", call.kwargs["allow_patterns"])
            local_config = constructor.call_args.kwargs["config"]
            self.assertEqual(
                [local_config[f"{name}_model"]["name"] for name in ("audio", "text")],
                paths[1:],
            )
            tokenizer.from_pretrained.assert_called_once_with(paths[2], local_files_only=True)
            checkpoint.assert_called_once_with(
                root / "pytorch_model.bin",
                weights_only=True,
                mmap=True,
                map_location="cpu",
            )
