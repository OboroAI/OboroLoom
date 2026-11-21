"""Run CLAP embedding and acoustic analysis on local model weights."""

from __future__ import annotations

import hashlib
import math
import os
import threading
import time
from collections.abc import Iterable

from audio_features import estimate_tempo
from text_normalization import (
    LocalTranslator,
    checked_inputs,
    clean_text,
    text_language,
)

from oboro_worker.audio_decoder import decode_audio_segments, decoder_available
from oboro_worker.constants import (
    LOG,
    MAX_AUDIO_BYTES,
    MAX_AUDIO_SECONDS,
    MAX_CONCURRENT_INFERENCES,
    MAX_SEGMENTS,
    MAX_SOURCE_SECONDS,
    MAX_TEXT_CHARACTERS,
    MIN_AUDIO_SECONDS,
    MODELS,
    SEGMENT_SECONDS,
    TEXT_MODELS,
    TEXT_TOKEN_LIMITS,
    TRANSLATOR,
    VOCAL_PROMPTS,
)
from oboro_worker.constants.experimental import MERT_MODELS
from oboro_worker.errors import WorkerError
from oboro_worker.model_backends import cached_backend, chunk_features, load_backend
from oboro_worker.types.config import Config


def normalize(values: Iterable[float]) -> list[float]:
    """Use actual finite model features; reject invalid output instead of fabricating scores."""
    vector = [float(value) for value in values]
    if not vector or not all(math.isfinite(value) for value in vector):
        raise WorkerError("invalid_embedding", "The model returned an invalid embedding", 502)

    norm = math.sqrt(math.fsum(value * value for value in vector))
    if not math.isfinite(norm) or norm < 1e-12:
        raise WorkerError("invalid_embedding", "The model returned a zero embedding", 502)

    return [value / norm for value in vector]


class EmbeddingEngine:
    """Lazily load pinned models and embed text or sampled audio."""

    def __init__(self, config: Config) -> None:
        self.config = config
        self._models = {}
        self._torch = None

        self._status_lock = threading.Lock()
        self._status = {name: {"state": "unloaded", "error": None} for name in MODELS}
        self._translator_status = {"state": "unloaded", "error": None}

        self._translator = LocalTranslator(
            config.cache, config.device, WorkerError, self._mark_translator, offline=config.offline
        )

        self._vocal_prototypes = {}
        self.started = time.monotonic()

    def _enabled(self, name):
        if name in MERT_MODELS:
            return self.config.enable_mert
        return name != "muq" or self.config.enable_muq

    def health(self) -> dict:
        """Describe model readiness without loading weights."""
        with self._status_lock:
            models = {
                name: {
                    **spec,
                    **self._status[name],
                    "enabled": self._enabled(name),
                    "cached": cached_backend(self.config.cache, spec),
                    "state": self._status[name]["state"] if self._enabled(name) else "disabled",
                    "capabilities": {
                        "audio": True,
                        "text": name in TEXT_MODELS,
                        "segments": True,
                        "vocals": name in TEXT_MODELS,
                    },
                }
                for name, spec in MODELS.items()
            }
            translator = {**TRANSLATOR, **self._translator_status}

        return {
            "ok": True,
            "service": "oboro-music-embeddings",
            "version": 3,
            "device": self.config.device,
            "models": models,
            "translator": translator,
            "capabilities": {
                "segmentEmbeddings": True,
                "acousticFeatures": True,
                "russianTranslation": True,
                "strictTextTokens": True,
            },
            "decoderAvailable": decoder_available(self.config),
            "limits": {
                "audioBytes": MAX_AUDIO_BYTES,
                "audioSeconds": MAX_AUDIO_SECONDS,
                "sourceSeconds": MAX_SOURCE_SECONDS,
                "audioSegments": MAX_SEGMENTS,
                "textCharacters": MAX_TEXT_CHARACTERS,
                "textTokens": TEXT_TOKEN_LIMITS.copy(),
                "concurrentInferences": MAX_CONCURRENT_INFERENCES,
            },
            "uptimeSeconds": round(time.monotonic() - self.started),
        }

    def warmup(self, target: str) -> None:
        """Load the requested model, translator, or all pinned weights."""
        names = (*[name for name in MODELS if self._enabled(name)], "translator") if target == "all" else (target,)
        for name in names:
            if name == "translator":
                self._runtime()
                self._translator.load()
            else:
                self._load(name)

    def _mark(self, name, state, error=None):
        with self._status_lock:
            self._status[name] = {"state": state, "error": error}

    def _mark_translator(self, state):
        with self._status_lock:
            self._translator_status = {
                "state": state,
                "error": "Local translator could not be loaded" if state == "error" else None,
            }

    def _runtime(self):
        if self._torch is None:
            cache = self.config.cache.resolve()
            cache.mkdir(parents=True, exist_ok=True)
            # Configure HF before import; no implicit cache writes in the user's home directory.
            os.environ["HF_HOME"] = str(cache)
            os.environ["HF_HUB_CACHE"] = str(cache / "hub")
            os.environ["HF_MODULES_CACHE"] = str(cache / "modules")
            os.environ["HF_HUB_DISABLE_TELEMETRY"] = "1"
            os.environ["HF_HUB_DISABLE_IMPLICIT_TOKEN"] = "1"
            if self.config.offline:
                os.environ["HF_HUB_OFFLINE"] = "1"
            os.environ["TOKENIZERS_PARALLELISM"] = "false"

            import numpy as np
            import torch

            torch.set_num_threads(self.config.threads)
            torch.manual_seed(0)
            np.random.seed(0)

            if self.config.device == "mps" and not torch.backends.mps.is_available():
                raise WorkerError("device_unavailable", "MPS is not available; select cpu explicitly", 503)
            self._torch = torch

        return self._torch

    def _load(self, name):
        if name not in MODELS:
            raise WorkerError("invalid_model", "Unknown embedding model")

        if not self._enabled(name):
            raise WorkerError("model_disabled", f"Enable the optional {name} backend before loading it", 503)
        if name == "mert-mixed":
            result = self._load("mert")
            self._mark(name, "ready")
            return result

        if name in self._models:
            return self._models[name]

        self._mark(name, "loading")
        started = time.monotonic()
        try:
            torch = self._runtime()

            spec = MODELS[name]
            kwargs = {
                "revision": spec["revision"],
                "cache_dir": str(self.config.cache / "hub"),
                "local_files_only": self.config.offline,
            }

            processor, model = load_backend(name, spec, kwargs)
            model.eval().to(device=self.config.device, dtype=torch.float32)

            self._models[name] = (processor, model)
            self._mark(name, "ready")
            LOG.info("model_ready model=%s seconds=%.2f", name, time.monotonic() - started)

            return processor, model
        except Exception as exc:
            message = (
                "Model could not be loaded from the local cache; check installed dependencies and pinned weights"
                if self.config.offline
                else "Model could not be loaded; check the worker log"
            )
            self._mark(name, "error", message)
            LOG.exception("model_load_failed model=%s", name)

            if isinstance(exc, WorkerError):
                raise
            raise WorkerError("model_unavailable", message, 503) from exc

    def _result(self, name, vector, started, **extra):
        spec = MODELS[name]
        embedding = normalize(vector)
        if len(embedding) != spec["dimension"]:
            raise WorkerError("invalid_embedding", "The model returned an unexpected dimension", 502)

        return {
            "model": name,
            "modelId": spec["id"],
            "revision": spec["revision"],
            "dimension": len(embedding),
            "embeddingVersion": spec["embeddingVersion"],
            "embedding": embedding,
            "elapsedMs": round((time.monotonic() - started) * 1000),
            **extra,
        }

    def _text_vectors(self, texts, name, processor, model):
        tokenizer = processor if name == "muq" else processor.tokenizer
        token_counts = [checked_inputs(tokenizer, text, TEXT_TOKEN_LIMITS[name], WorkerError)[1] for text in texts]

        with self._torch.inference_mode():
            if name == "muq":
                vectors = self._torch.stack([model(texts=[text])[0] for text in texts]).float().cpu()
                return vectors, token_counts
            inputs = tokenizer(texts, return_tensors="pt", padding=True, truncation=False)
            inputs = {key: value.to(self.config.device) for key, value in inputs.items()}
            vectors = model.get_text_features(**inputs).float().cpu()

        return vectors, token_counts

    def embed_text(self, text: str, name: str = "clap") -> dict:
        """Embed a Russian or English description and return its translation metadata."""
        if not isinstance(text, str) or not text.strip() or len(text) > MAX_TEXT_CHARACTERS:
            raise WorkerError("invalid_text", "Text must contain 1 to 1000 characters")

        if name not in TEXT_MODELS:
            raise WorkerError("invalid_model", "Select CLAP, Music-CLAP or MuQ for text search")

        if not self._enabled(name):
            raise WorkerError("model_disabled", f"Enable the optional {name} backend", 503)

        if text_language(clean_text(text)) == "unsupported":
            raise WorkerError("unsupported_language", "Only Russian and English descriptions are supported", 422)

        started = time.monotonic()
        self._runtime()
        normalized, translation = self._translator.normalize(text)

        processor, model = self._load(name)
        vectors, counts = self._text_vectors([normalized], name, processor, model)

        return self._result(
            name,
            vectors[0].tolist(),
            started,
            modality="text",
            originalText=text,
            normalizedText=normalized,
            tokenCount=counts[0],
            translation=translation,
        )

    def _vocals(self, vector, name, processor, model):
        if name not in TEXT_MODELS:
            return None

        if name not in self._vocal_prototypes:
            prototypes, _ = self._text_vectors(VOCAL_PROMPTS, name, processor, model)
            prototypes = self._torch.nn.functional.normalize(prototypes, dim=-1)
            self._vocal_prototypes[name] = [
                normalize(prototypes[:3].mean(dim=0).tolist()),
                normalize(prototypes[3:].mean(dim=0).tolist()),
            ]

        vocal, instrumental = self._vocal_prototypes[name]
        score = math.fsum(
            value * (voiced - unvoiced)
            for value, voiced, unvoiced in zip(normalize(vector), vocal, instrumental, strict=False)
        )

        return {
            "score": round(score, 6),
            "method": "music-text-prototype-cosine-margin-v1",
            "model": name,
            "confidence": "low",
            "calibrated": False,
            "meaning": "positive supports vocals; negative supports instrumental; not a probability",
        }

    def embed_audio(self, payload: bytes, name: str) -> dict:
        """Embed sampled audio and return its provenance and acoustic features."""
        if name not in MODELS:
            raise WorkerError("invalid_model", "Unknown audio model")

        started = time.monotonic()
        if not self._enabled(name):
            raise WorkerError("model_disabled", f"Enable the optional {name} backend", 503)
        # Initialize dependencies before decoding; decoding precedes expensive model loading.
        self._runtime()
        sample_rate = MODELS[name]["sampleRate"]
        segments, analysis = decode_audio_segments(payload, sample_rate, self.config)

        processor, model = self._load(name)
        vector, segment_embeddings = self._audio_vectors(
            name,
            segments,
            analysis["segments"],
            sample_rate,
            processor,
            model,
        )

        features_started = time.monotonic()
        acoustic = {**estimate_tempo(segments, sample_rate), "vocals": self._vocals(vector, name, processor, model)}
        acoustic["elapsedMs"] = round((time.monotonic() - features_started) * 1000)

        return self._result(
            name,
            vector,
            started,
            modality="audio",
            sampleRate=sample_rate,
            durationSeconds=analysis["analyzedDurationSeconds"],
            analysis=analysis,
            segmentEmbeddings=segment_embeddings,
            acousticFeatures=acoustic,
            audioSha256=hashlib.sha256(payload).hexdigest(),
        )

    def _audio_vectors(self, name, segments, spans, sample_rate, processor, model):
        vectors = []
        weights = []
        segment_embeddings = []

        with self._torch.inference_mode():
            for audio, span in zip(segments, spans, strict=False):
                segment_vectors, segment_weights = self._segment_vectors(name, audio, sample_rate, processor, model)
                if not segment_vectors:
                    continue

                vectors.extend(segment_vectors)
                weights.extend(segment_weights)
                segment_embedding = normalize(self._weighted_mean(segment_vectors, segment_weights))
                segment_embeddings.append({**span, "embedding": segment_embedding})

            if not vectors:
                raise WorkerError("audio_too_short", "No usable model input chunks", 422)

            return self._weighted_mean(vectors, weights), segment_embeddings

    def _segment_vectors(self, name, audio, sample_rate, processor, model):
        # Split into balanced chunks so no short trailing fraction is discarded.
        samples = len(audio)
        chunk_seconds = 5 if name in MERT_MODELS else SEGMENT_SECONDS
        chunk_count = math.ceil(samples / (sample_rate * chunk_seconds))
        vectors, weights = [], []

        for index in range(chunk_count):
            start = index * samples // chunk_count
            end = (index + 1) * samples // chunk_count
            chunk = audio[start:end]
            if len(chunk) < sample_rate * MIN_AUDIO_SECONDS:
                continue

            vector, weight = chunk_features(name, chunk, sample_rate, processor, model, self.config.device, self._torch)
            vectors.append(vector * weight)
            weights.append(weight)

        return vectors, weights

    def _weighted_mean(self, vectors, weights) -> list[float]:
        return (self._torch.stack(vectors).sum(dim=0) / sum(weights)).tolist()
