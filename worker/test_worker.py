"""Test embedding orchestration, model policy, and acoustic features."""

import hashlib
import os
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import Mock, patch

from text_normalization import LocalTranslator

from worker import MODELS, Config, EmbeddingEngine, WorkerError, normalize


class WorkerTests(unittest.TestCase):
    def test_normalize_is_cosine_ready_and_rejects_invalid_vectors(self):
        self.assertEqual(normalize([3, 4]), [0.6, 0.8])

        for vector in ([0, 0], [float("nan")], [float("inf")], []):
            with self.assertRaises(WorkerError):
                normalize(vector)

    def test_config_defaults_to_offline_and_requires_absolute_cache(self):
        with patch.dict(os.environ, {}, clear=True):
            self.assertTrue(Config.from_environment().offline)

        with patch.dict(os.environ, {"OBORO_MODEL_CACHE": "relative/cache"}, clear=True), self.assertRaises(ValueError):
            Config.from_environment()

    def test_health_is_lazy(self):
        engine = EmbeddingEngine(Config())

        self.assertIsNone(engine.runtime._torch)
        self.assertEqual(engine.health()["models"]["clap"]["state"], "unloaded")
        self.assertEqual(engine.health()["limits"]["audioSeconds"], 60)
        self.assertEqual(engine.health()["limits"]["sourceSeconds"], 1800)
        self.assertEqual(engine.health()["version"], 3)
        self.assertTrue(engine.health()["capabilities"]["segmentEmbeddings"])
        self.assertEqual(engine.health()["translator"]["state"], "unloaded")

    def test_audio_engine_preserves_input_boundaries_and_hashes_payload(self):
        # Real tensor operations with a model stub verify routing/pooling, not model quality.
        import numpy as np
        import torch

        for name in ("clap", "music-clap"):
            with self.subTest(model=name):
                self._check_audio_embedding(name, np, torch)

    def _check_audio_embedding(self, name, np, torch):
        rate = MODELS[name]["sampleRate"]
        segments = [np.full(rate * 10, 0.1, dtype=np.float32), np.full(round(rate * 5.1), 0.2, dtype=np.float32)]
        analysis = {
            "analyzedDurationSeconds": 15.1,
            "segments": [{"startSeconds": 0, "durationSeconds": 10}, {"startSeconds": 80, "durationSeconds": 5.1}],
        }
        observed = []

        def processor(*, audio, **kwargs):
            chunk = audio
            observed.append(chunk)

            return {"input_values": torch.from_numpy(chunk).unsqueeze(0)}

        class ModelStub:
            def get_audio_features(self, **kwargs):
                vector = torch.zeros(1, MODELS[name]["dimension"])
                vector[0, 0 if kwargs["input_values"].mean() < 0.15 else 1] = 1

                return vector

        engine = EmbeddingEngine(Config())
        engine.runtime._torch = torch

        with (
            patch.object(engine.runtime, "torch", return_value=torch),
            patch.object(engine.runtime, "load", return_value=(processor, ModelStub())),
            patch.object(engine.vectors, "vocals", return_value=None),
            patch("oboro_worker.embedding_engine.decode_audio_segments", return_value=(segments, analysis)),
        ):
            result = engine.embed_audio(b"the exact selected audio bytes", name)

        self.assertEqual(sum(map(len, observed)), sum(map(len, segments)))
        self.assertTrue(all(np.all(chunk == chunk[0]) for chunk in observed))
        self.assertTrue(all(len(chunk) <= rate * 10 for chunk in observed))

        self.assertEqual(result["audioSha256"], hashlib.sha256(b"the exact selected audio bytes").hexdigest())
        self.assertEqual(result["analysis"], analysis)
        self.assertEqual(result["dimension"], MODELS[name]["dimension"])
        self.assertTrue(result["embeddingVersion"].endswith("-v2"))

        self.assertEqual([v["startSeconds"] for v in result["segmentEmbeddings"]], [0, 80])
        for segment in result["segmentEmbeddings"]:
            self.assertAlmostEqual(sum(v * v for v in segment["embedding"]), 1)

        self.assertIn("tempoBpm", result["acousticFeatures"])
        self.assertAlmostEqual(result["embedding"][0] / result["embedding"][1], 10 / 5.1, places=6)

    def test_tempo_reports_periodicity_and_unknown_for_unpitched_constant(self):
        import numpy as np
        from audio_features import estimate_tempo

        rate = 24000
        clicks = np.zeros(rate * 10, dtype=np.float32)
        rng = np.random.default_rng(123)
        pulse = rng.normal(0, 0.3, 240).astype(np.float32) * np.hanning(240)
        for start in range(rate // 2, len(clicks) - 240, rate // 2):
            clicks[start : start + 240] += pulse

        result = estimate_tempo([clicks], rate)
        self.assertAlmostEqual(result["tempoBpm"], 120, delta=2)
        self.assertGreater(result["tempoConfidence"], 0.5)

        self.assertIsNone(estimate_tempo([np.zeros(rate * 10)], rate)["tempoBpm"])
        tone = 0.1 * np.sin(2 * np.pi * 440 * np.arange(rate * 10) / rate)
        self.assertIsNone(estimate_tempo([tone], rate)["tempoBpm"])

    def test_strict_token_validation_never_truncates_or_runs_model(self):
        import torch

        engine = EmbeddingEngine(Config())
        engine.runtime._torch = torch
        tokenizer = Mock(return_value={"input_ids": torch.ones(1, 78, dtype=torch.long)})
        model = Mock()

        with self.assertRaises(WorkerError) as error:
            engine.vectors.text(["long description"], "clap", SimpleNamespace(tokenizer=tokenizer), model)

        self.assertEqual((error.exception.code, error.exception.status), ("text_too_long", 422))
        model.get_text_features.assert_not_called()
        self.assertFalse(tokenizer.call_args.kwargs["truncation"])

    def test_translation_preserves_english_and_rejects_other_scripts(self):
        translator = LocalTranslator(Path("/unused"), "cpu", WorkerError, Mock())
        with patch.object(translator, "load") as load:
            text, info = translator.normalize("  atmospheric   techno ")
            self.assertEqual(text, "atmospheric techno")
            self.assertFalse(info["applied"])

            with self.assertRaises(WorkerError) as error:
                translator.normalize("你好")
            self.assertEqual(error.exception.code, "unsupported_language")
            load.assert_not_called()

    def test_translation_rejects_partial_cyrillic_output(self):
        import torch

        translator = LocalTranslator(Path("/unused"), "cpu", WorkerError, Mock())
        tokenizer = Mock(return_value={"input_ids": torch.tensor([[3, 2]])})
        tokenizer.eos_token_id = 2
        tokenizer.decode.return_value = "slow музыка"
        model = Mock()
        model.generate.return_value = torch.tensor([[0, 10, 2]])

        with patch.object(translator, "load", return_value=(tokenizer, model)), self.assertRaises(WorkerError) as error:
            translator.normalize("спокойная музыка")

        self.assertEqual(error.exception.code, "translation_failed")

    def test_vocal_score_has_correct_sign(self):
        import torch

        engine = EmbeddingEngine(Config())
        engine.runtime._torch = torch
        prototypes = torch.tensor([[1.0, 0.0]] * 3 + [[0.0, 1.0]] * 3)

        with patch.object(engine.vectors, "text", return_value=(prototypes, [3] * 6)) as text:
            positive = engine.vectors.vocals([1.0, 0.0], "clap", None, None)
            negative = engine.vectors.vocals([0.0, 1.0], "clap", None, None)

            self.assertGreater(positive["score"], 0)
            self.assertLess(negative["score"], 0)
            self.assertFalse(positive["calibrated"])
            self.assertEqual(text.call_count, 1)

    def test_model_registry_uses_pinned_revisions_and_no_paths(self):
        self.assertEqual(set(MODELS), {"clap", "music-clap", "mert", "mert-mixed", "muq"})
        for spec in MODELS.values():
            self.assertRegex(spec["revision"], r"^[a-f0-9]{40}$")
            self.assertRegex(spec["id"], r"^[\w.-]+/[\w.-]+$")
