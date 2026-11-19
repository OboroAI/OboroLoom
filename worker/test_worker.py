"""Protocol and decoder regressions; no model weights are downloaded by these tests."""

import http.client
import hashlib
import io
import json
import math
import os
import secrets
from pathlib import Path
import struct
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
import wave

from worker import (Config, EmbeddingEngine, MAX_AUDIO_BYTES, MODELS, WorkerError,
                    WorkerHTTPServer, chunk_starts, decode_audio, decode_audio_segments,
                    normalize, segment_plan)


TOKEN = secrets.token_urlsafe(32)


def wav_fixture(seconds=0.5, rate=8000, silent=False, quiet_intro=0, changing=False):
    data = io.BytesIO()
    with wave.open(data, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(rate)
        output.writeframes(b"".join(struct.pack("<h", 0 if silent or index < quiet_intro * rate else
                             int(8000 * math.sin(2 * math.pi *
                                 (880 if changing and index > seconds * rate / 2 else 440) * index / rate)))
                             for index in range(int(seconds * rate))))
    return data.getvalue()


class UnitTests(unittest.TestCase):
    def test_normalize_is_cosine_ready_and_rejects_invalid_vectors(self):
        self.assertEqual(normalize([3, 4]), [0.6, 0.8])
        for vector in ([0, 0], [float("nan")], [float("inf")], []):
            with self.assertRaises(WorkerError):
                normalize(vector)

    def test_clap_fixed_crops_cover_final_segment_without_randomness(self):
        self.assertEqual(chunk_starts(7, 10, 5), [0])
        self.assertEqual(chunk_starts(15, 10, 5), [0, 5])
        self.assertEqual(chunk_starts(13, 10, 5), [0, 3])

    def test_environment_requires_credentials_and_absolute_cache(self):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(ValueError):
                Config.from_environment()
        with patch.dict(os.environ, {"OBORO_WORKER_TOKEN": TOKEN,
                                    "OBORO_MODEL_CACHE": "relative/cache"}, clear=True):
            with self.assertRaises(ValueError):
                Config.from_environment()

    def test_health_is_lazy(self):
        engine = EmbeddingEngine(Config(token=TOKEN))
        self.assertIsNone(engine._torch)
        self.assertEqual(engine.health()["models"]["clap"]["state"], "unloaded")
        self.assertEqual(engine.health()["limits"]["audioSeconds"], 60)
        self.assertEqual(engine.health()["limits"]["sourceSeconds"], 1800)
        self.assertEqual(engine.health()["version"], 3)
        self.assertTrue(engine.health()["capabilities"]["segmentEmbeddings"])
        self.assertEqual(engine.health()["translator"]["state"], "unloaded")

    def test_ffmpeg_resamples_and_caps_audio_duration(self):
        audio = decode_audio(wav_fixture(seconds=90), 24000, Config(token=TOKEN))
        self.assertEqual(len(audio), 60 * 24000)
        self.assertTrue(all(math.isfinite(float(x)) for x in audio))

    def test_segment_plan_covers_short_audio_and_spans_full_track(self):
        self.assertEqual(segment_plan(0.5), [(0, 0.5)])
        self.assertEqual(segment_plan(25), [(0, 10), (10, 10), (20, 5)])
        self.assertEqual(segment_plan(60), [(x, 10) for x in range(0, 60, 10)])
        self.assertEqual(segment_plan(90), [(x, 10) for x in (0, 16, 32, 48, 64, 80)])
        for duration in (0, 0.1, float("nan"), float("inf"), 1801):
            with self.assertRaises(WorkerError):
                segment_plan(duration)

    def test_ffmpeg_samples_late_audio_and_reports_exact_pcm_provenance(self):
        import numpy as np
        payload = wav_fixture(seconds=90, changing=True)
        segments, analysis = decode_audio_segments(payload, 24000, Config(token=TOKEN))
        self.assertEqual([x["startSeconds"] for x in analysis["segments"]], [0, 16, 32, 48, 64, 80])
        self.assertEqual(analysis["sourceDurationSeconds"], 90)
        self.assertEqual(analysis["analyzedDurationSeconds"], 60)
        self.assertEqual(analysis["pcmSha256"], hashlib.sha256(b"".join(x.tobytes() for x in segments)).hexdigest())
        # The last window really contains the changed sound after the midpoint.
        def dominant_frequency(audio):
            return float(np.fft.rfftfreq(len(audio), 1 / 24000)[np.abs(np.fft.rfft(audio)).argmax()])
        self.assertAlmostEqual(dominant_frequency(segments[0]), 440)
        self.assertAlmostEqual(dominant_frequency(segments[-1]), 880)

    def test_silent_intro_does_not_hide_music_later_in_selected_file(self):
        _, analysis = decode_audio_segments(wav_fixture(seconds=90, quiet_intro=30), 24000, Config(token=TOKEN))
        self.assertEqual(analysis["analyzedDurationSeconds"], 40)
        self.assertEqual([x["startSeconds"] for x in analysis["segments"]], [32, 48, 64, 80])
        self.assertEqual([x["reason"] for x in analysis["skippedSegments"]], ["silent", "silent"])

    def test_seekable_mp3_and_m4a_decode_beyond_the_start(self):
        # M4A's index is at the end: a seekable fd supports the complete container.
        with tempfile.TemporaryDirectory() as directory:
            for extension, codec in (("mp3", "libmp3lame"), ("m4a", "aac")):
                output = Path(directory) / ("fixture." + extension)
                subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-c:a", codec, str(output)],
                               input=wav_fixture(seconds=25), check=True, capture_output=True)
                segments, analysis = decode_audio_segments(output.read_bytes(), 24000, Config(token=TOKEN))
                self.assertEqual(len(segments), 3)
                self.assertEqual(analysis["segments"][-1]["startSeconds"], 20)
                self.assertGreater(analysis["analyzedDurationSeconds"], 24.5)

    def test_temporary_audio_is_cleaned_after_success_and_decoder_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Config(token=TOKEN, audio_tmp=Path(directory))
            decode_audio(wav_fixture(), 24000, config)
            self.assertEqual(list(Path(directory).iterdir()), [])
            with self.assertRaises(WorkerError):
                decode_audio(b"invalid", 24000, config)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_decoder_rejects_relative_temp_directory(self):
        with self.assertRaises(ValueError):
            decode_audio(wav_fixture(), 24000, Config(token=TOKEN, audio_tmp=Path("relative/tmp")))

    def test_decode_deadline_covers_probe_and_all_windows(self):
        with tempfile.TemporaryDirectory() as directory:
            with patch("worker.subprocess.run", side_effect=subprocess.TimeoutExpired("ffprobe", 30)):
                with self.assertRaises(WorkerError) as error:
                    decode_audio(wav_fixture(), 24000, Config(token=TOKEN, audio_tmp=Path(directory)))
            self.assertEqual(error.exception.code, "decode_timeout")
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_ffmpeg_rejects_silence_and_non_audio(self):
        for payload, code in [(wav_fixture(silent=True), "silent_audio"),
                              (b"this is not audio", "invalid_audio")]:
            with self.assertRaises(WorkerError) as error:
                decode_audio(payload, 48000, Config(token=TOKEN))
            self.assertEqual(error.exception.code, code)

    def test_ffmpeg_cannot_resolve_playlist_files_or_network_urls(self):
        # Playlist bytes must not turn an audio upload into arbitrary file/network access.
        payload = b"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nhttp://localhost:9/file.wav\n#EXT-X-ENDLIST\n"
        with self.assertRaises(WorkerError) as error:
            decode_audio(payload, 48000, Config(token=TOKEN))
        self.assertEqual(error.exception.code, "invalid_audio")

    def test_ffmpeg_rejects_concat_and_playlist_symlink_references(self):
        with tempfile.TemporaryDirectory() as directory:
            local_audio = Path(directory) / "allowed.wav"
            local_audio.write_bytes(wav_fixture())
            link = Path(directory) / "symlink.wav"
            link.symlink_to(local_audio)
            payloads = [f"ffconcat version 1.0\nfile '{link}'\n",
                        f"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\n{link}\n#EXT-X-ENDLIST\n"]
            for payload in payloads:
                with self.assertRaises(WorkerError) as error:
                    decode_audio(payload.encode(), 24000, Config(token=TOKEN))
                self.assertEqual(error.exception.code, "invalid_audio")

    def test_audio_engine_preserves_input_boundaries_and_hashes_payload(self):
        # Real tensor operations with a model stub verify routing/pooling, not model quality.
        import numpy as np
        import torch
        for name in ("clap", "music-clap"):
            rate = MODELS[name]["sampleRate"]
            segments = [np.full(rate * 10, 0.1, dtype=np.float32),
                        np.full(round(rate * 5.1), 0.2, dtype=np.float32)]
            analysis = {"analyzedDurationSeconds": 15.1, "segments": [
                {"startSeconds": 0, "durationSeconds": 10},
                {"startSeconds": 80, "durationSeconds": 5.1}]}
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
            engine = EmbeddingEngine(Config(token=TOKEN))
            engine._torch = torch
            with patch.object(engine, "_runtime"), patch.object(engine, "_load", return_value=(processor, ModelStub())), \
                 patch.object(engine, "_vocals", return_value=None), \
                 patch("worker.decode_audio_segments", return_value=(segments, analysis)):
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
        pulse = rng.normal(0, .3, 240).astype(np.float32) * np.hanning(240)
        for start in range(rate // 2, len(clicks) - 240, rate // 2):
            clicks[start:start + 240] += pulse
        result = estimate_tempo([clicks], rate)
        self.assertAlmostEqual(result["tempoBpm"], 120, delta=2)
        self.assertGreater(result["tempoConfidence"], .5)
        self.assertIsNone(estimate_tempo([np.zeros(rate * 10)], rate)["tempoBpm"])
        tone = .1 * np.sin(2 * np.pi * 440 * np.arange(rate * 10) / rate)
        self.assertIsNone(estimate_tempo([tone], rate)["tempoBpm"])

    def test_strict_token_validation_never_truncates_or_runs_model(self):
        import torch
        from types import SimpleNamespace
        from unittest.mock import Mock
        engine = EmbeddingEngine(Config(token=TOKEN))
        engine._torch = torch
        tokenizer = Mock(return_value={"input_ids": torch.ones(1, 78, dtype=torch.long)})
        model = Mock()
        with self.assertRaises(WorkerError) as error:
            engine._text_vectors(["long description"], "clap", SimpleNamespace(tokenizer=tokenizer), model)
        self.assertEqual((error.exception.code, error.exception.status), ("text_too_long", 422))
        model.get_text_features.assert_not_called()
        self.assertFalse(tokenizer.call_args.kwargs["truncation"])

    def test_translation_preserves_english_and_rejects_other_scripts(self):
        from text_normalization import LocalTranslator
        from unittest.mock import Mock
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
        from unittest.mock import Mock
        from text_normalization import LocalTranslator
        translator = LocalTranslator(Path("/unused"), "cpu", WorkerError, Mock())
        tokenizer = Mock(return_value={"input_ids": torch.tensor([[3, 2]])})
        tokenizer.eos_token_id = 2
        tokenizer.decode.return_value = "slow музыка"
        model = Mock()
        model.generate.return_value = torch.tensor([[0, 10, 2]])
        with patch.object(translator, "load", return_value=(tokenizer, model)):
            with self.assertRaises(WorkerError) as error:
                translator.normalize("спокойная музыка")
        self.assertEqual(error.exception.code, "translation_failed")

    def test_vocal_score_has_correct_sign(self):
        import torch
        engine = EmbeddingEngine(Config(token=TOKEN))
        engine._torch = torch
        prototypes = torch.tensor([[1., 0.]] * 3 + [[0., 1.]] * 3)
        with patch.object(engine, "_text_vectors", return_value=(prototypes, [3] * 6)) as text:
            positive = engine._vocals([1., 0.], "clap", None, None)
            negative = engine._vocals([0., 1.], "clap", None, None)
            self.assertGreater(positive["score"], 0)
            self.assertLess(negative["score"], 0)
            self.assertFalse(positive["calibrated"])
            self.assertEqual(text.call_count, 1)

    def test_model_registry_uses_pinned_revisions_and_no_paths(self):
        self.assertEqual(set(MODELS), {"clap", "music-clap"})
        for spec in MODELS.values():
            self.assertRegex(spec["revision"], r"^[a-f0-9]{40}$")
            self.assertRegex(spec["id"], r"^[\w.-]+/[\w.-]+$")


class ProtocolTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.engine = EmbeddingEngine(Config(token=TOKEN))
        cls.server = WorkerHTTPServer(Config(token=TOKEN, port=0), cls.engine)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path, body=None, headers=None):
        connection = http.client.HTTPConnection("localhost", self.server.server_port, timeout=3)
        try:
            connection.request(method, path, body=body, headers=headers or {})
            response = connection.getresponse()
            return response.status, json.loads(response.read())
        finally:
            connection.close()

    def auth(self, **headers):
        return {"Authorization": "Bearer " + TOKEN, **headers}

    def test_health_requires_token_and_disallows_browser_origin(self):
        self.assertEqual(self.request("GET", "/health")[0], 401)
        self.assertEqual(self.request("GET", "/health", headers=self.auth(Origin="http://example.invalid"))[0], 403)
        status, body = self.request("GET", "/health", headers=self.auth())
        self.assertEqual(status, 200)
        self.assertEqual(body["models"]["music-clap"]["state"], "unloaded")

    def test_invalid_text_does_not_load_models(self):
        for payload in ({"text": ""}, {"text": 123}, {"text": "a" * 1001}, {"text": "ok", "path": "/etc/passwd"}):
            status, _ = self.request("POST", "/embed/text", json.dumps(payload),
                                     self.auth(**{"Content-Type": "application/json"}))
            self.assertEqual(status, 400)
        self.assertIsNone(self.engine._torch)

    def test_rejects_large_content_length_before_reading(self):
        status, _ = self.request("POST", "/embed/audio?model=clap", b"x",
                                 self.auth(**{"Content-Type": "audio/mpeg",
                                              "Content-Length": str(MAX_AUDIO_BYTES + 1)}))
        self.assertEqual(status, 413)

    def test_rejects_unknown_or_ambiguous_model(self):
        for query in ("model=fake", "model=clap&model=mert", "model=clap&path=x"):
            status, _ = self.request("POST", "/embed/audio?" + query, b"x",
                                     self.auth(**{"Content-Type": "audio/mpeg"}))
            self.assertEqual(status, 400)

    def test_busy_returns_429_without_starting_second_inference(self):
        self.engine.gate.acquire()
        try:
            status, body = self.request("POST", "/embed/text", b'{"text":"techno"}',
                                        self.auth(**{"Content-Type": "application/json"}))
            self.assertEqual(status, 429)
            self.assertEqual(body["error"]["code"], "worker_busy")
        finally:
            self.engine.gate.release()

    def test_text_route_uses_real_engine_interface(self):
        # Stub only the expensive model method, never the running worker or runtime verification.
        expected = {"model": "clap", "embedding": [0.6, 0.8]}
        with patch.object(self.engine, "embed_text", return_value=expected) as embed:
            status, body = self.request("POST", "/embed/text", b'{"text":"dark techno"}',
                                        self.auth(**{"Content-Type": "application/json"}))
        self.assertEqual((status, body), (200, expected))
        embed.assert_called_once_with("dark techno")

    def test_text_model_selection_and_unknown_key_rejection(self):
        with patch.object(self.engine, "embed_text", return_value={"model": "music-clap"}) as embed:
            status, body = self.request("POST", "/embed/text", json.dumps({"text": "techno", "model": "music-clap"}),
                                        self.auth(**{"Content-Type": "application/json"}))
        self.assertEqual(status, 200)
        embed.assert_called_once_with("techno", "music-clap")
        for model in ("mert", "https://example.invalid/model", {}, None):
            status, _ = self.request("POST", "/embed/text", json.dumps({"text": "techno", "model": model}),
                                     self.auth(**{"Content-Type": "application/json"}))
            self.assertEqual(status, 400)

    def test_explicit_semantic_errors_survive_http(self):
        with patch.object(self.engine, "embed_text", side_effect=WorkerError("text_too_long", "Shorten description", 422)):
            status, body = self.request("POST", "/embed/text", b'{"text":"long"}',
                                        self.auth(**{"Content-Type": "application/json"}))
        self.assertEqual((status, body["error"]["code"]), (422, "text_too_long"))


if __name__ == "__main__":
    unittest.main()
