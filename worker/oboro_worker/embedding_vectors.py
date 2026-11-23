"""Compute normalized text, segment, and vocal features from loaded models."""

import math
from collections.abc import Iterable

from text_normalization import checked_inputs

from oboro_worker.constants import (
    MIN_AUDIO_SECONDS,
    SEGMENT_SECONDS,
    TEXT_MODELS,
    TEXT_TOKEN_LIMITS,
    VOCAL_PROMPTS,
)
from oboro_worker.constants.experimental import MERT_MODELS
from oboro_worker.errors import WorkerError
from oboro_worker.model_backends import chunk_features
from oboro_worker.model_runtime import ModelRuntime


def normalize(values: Iterable[float]) -> list[float]:
    """Use actual finite model features; reject invalid output instead of fabricating scores."""
    vector = [float(value) for value in values]
    if not vector or not all(math.isfinite(value) for value in vector):
        raise WorkerError(
            "invalid_embedding", "The model returned an invalid embedding", 502
        )

    norm = math.sqrt(math.fsum(value * value for value in vector))
    if not math.isfinite(norm) or norm < 1e-12:
        raise WorkerError(
            "invalid_embedding", "The model returned a zero embedding", 502
        )

    return [value / norm for value in vector]


class EmbeddingVectors:
    """Pool model features and cache vocal prototypes for one runtime."""

    def __init__(self, runtime: ModelRuntime) -> None:
        self.runtime = runtime
        self._vocal_prototypes = {}

    def text(self, texts, name, processor, model):
        """Validate token budgets before extracting native text features."""
        tokenizer = processor if name == "muq" else processor.tokenizer
        token_counts = [
            checked_inputs(tokenizer, text, TEXT_TOKEN_LIMITS[name], WorkerError)[1]
            for text in texts
        ]

        with self.runtime.torch().inference_mode():
            if name == "muq":
                vectors = (
                    self.runtime.torch()
                    .stack([model(texts=[text])[0] for text in texts])
                    .float()
                    .cpu()
                )
                return vectors, token_counts
            inputs = tokenizer(
                texts, return_tensors="pt", padding=True, truncation=False
            )
            inputs = {
                key: value.to(self.runtime.config.device)
                for key, value in inputs.items()
            }
            vectors = model.get_text_features(**inputs).float().cpu()

        return vectors, token_counts

    def vocals(self, vector, name, processor, model):
        """Compare audio against cached vocal and instrumental text prototypes."""
        if name not in TEXT_MODELS:
            return None

        if name not in self._vocal_prototypes:
            prototypes, _ = self.text(VOCAL_PROMPTS, name, processor, model)
            prototypes = self.runtime.torch().nn.functional.normalize(
                prototypes, dim=-1
            )
            self._vocal_prototypes[name] = [
                normalize(prototypes[:3].mean(dim=0).tolist()),
                normalize(prototypes[3:].mean(dim=0).tolist()),
            ]

        vocal, instrumental = self._vocal_prototypes[name]
        score = math.fsum(
            value * (voiced - unvoiced)
            for value, voiced, unvoiced in zip(
                normalize(vector), vocal, instrumental, strict=False
            )
        )

        return {
            "score": round(score, 6),
            "method": "music-text-prototype-cosine-margin-v1",
            "model": name,
            "confidence": "low",
            "calibrated": False,
            "meaning": "positive supports vocals; negative supports instrumental; not a probability",
        }

    def audio(self, name, segments, spans, sample_rate, processor, model):
        """Pool balanced chunks while preserving each source segment's provenance."""
        vectors = []
        weights = []
        segment_embeddings = []

        with self.runtime.torch().inference_mode():
            for audio, span in zip(segments, spans, strict=False):
                segment_vectors, segment_weights = self._segment_vectors(
                    name, audio, sample_rate, processor, model
                )
                if not segment_vectors:
                    continue

                vectors.extend(segment_vectors)
                weights.extend(segment_weights)
                segment_embedding = normalize(
                    self._weighted_mean(segment_vectors, segment_weights)
                )
                segment_embeddings.append({**span, "embedding": segment_embedding})

            if not vectors:
                raise WorkerError(
                    "audio_too_short", "No usable model input chunks", 422
                )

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

            vector, weight = chunk_features(
                name,
                chunk,
                sample_rate,
                processor,
                model,
                self.runtime.config.device,
                self.runtime.torch(),
            )
            vectors.append(vector * weight)
            weights.append(weight)

        return vectors, weights

    def _weighted_mean(self, vectors, weights) -> list[float]:
        return (self.runtime.torch().stack(vectors).sum(dim=0) / sum(weights)).tolist()
