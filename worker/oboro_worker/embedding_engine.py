"""Validate requests and orchestrate local embedding and acoustic analysis."""

import hashlib
import time

from audio_features import estimate_tempo
from text_normalization import clean_text, text_language

from oboro_worker.audio_decoder import decode_audio_segments
from oboro_worker.constants import MAX_TEXT_CHARACTERS, MODELS, TEXT_MODELS
from oboro_worker.embedding_vectors import EmbeddingVectors, normalize
from oboro_worker.errors import WorkerError
from oboro_worker.model_runtime import ModelRuntime
from oboro_worker.types.config import Config


class EmbeddingEngine:
    """Embed text or sampled audio using a shared lazy model runtime."""

    def __init__(self, config: Config) -> None:
        self.config = config
        self.runtime = ModelRuntime(config)
        self.vectors = EmbeddingVectors(self.runtime)

    def health(self) -> dict:
        """Describe readiness without importing models or loading weights."""
        return self.runtime.health()

    def warmup(self, target: str) -> None:
        """Prepare explicitly requested weights."""
        self.runtime.warmup(target)

    def _result(self, name, vector, started, **extra):
        spec = MODELS[name]
        embedding = normalize(vector)
        if len(embedding) != spec["dimension"]:
            raise WorkerError(
                "invalid_embedding", "The model returned an unexpected dimension", 502
            )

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

    def embed_text(self, text: str, name: str = "clap") -> dict:
        """Embed a Russian or English description and return its translation metadata."""
        if (
            not isinstance(text, str)
            or not text.strip()
            or len(text) > MAX_TEXT_CHARACTERS
        ):
            raise WorkerError("invalid_text", "Text must contain 1 to 1000 characters")

        if name not in TEXT_MODELS:
            raise WorkerError(
                "invalid_model", "Select CLAP, Music-CLAP or MuQ for text search"
            )

        if not self.runtime.enabled(name):
            raise WorkerError(
                "model_disabled", f"Enable the optional {name} backend", 503
            )

        if text_language(clean_text(text)) == "unsupported":
            raise WorkerError(
                "unsupported_language",
                "Only Russian and English descriptions are supported",
                422,
            )

        started = time.monotonic()
        self.runtime.torch()
        normalized, translation = self.runtime.translator.normalize(text)

        processor, model = self.runtime.load(name)
        vectors, counts = self.vectors.text([normalized], name, processor, model)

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

    def embed_audio(self, payload: bytes, name: str) -> dict:
        """Embed sampled audio and return its provenance and acoustic features."""
        if name not in MODELS:
            raise WorkerError("invalid_model", "Unknown audio model")

        started = time.monotonic()
        if not self.runtime.enabled(name):
            raise WorkerError(
                "model_disabled", f"Enable the optional {name} backend", 503
            )
        # Initialize dependencies before decoding; decoding precedes expensive model loading.
        self.runtime.torch()
        sample_rate = MODELS[name]["sampleRate"]
        segments, analysis = decode_audio_segments(payload, sample_rate, self.config)

        processor, model = self.runtime.load(name)
        vector, segment_embeddings = self.vectors.audio(
            name,
            segments,
            analysis["segments"],
            sample_rate,
            processor,
            model,
        )

        features_started = time.monotonic()
        acoustic = {
            **estimate_tempo(segments, sample_rate),
            "vocals": self.vectors.vocals(vector, name, processor, model),
        }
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
