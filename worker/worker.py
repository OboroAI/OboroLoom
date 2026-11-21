"""Compatibility imports and entry point for the HTTP embedding worker."""

from audio_features import estimate_tempo
from oboro_worker.audio_decoder import (
    chunk_starts,
    decode_audio,
    decode_audio_segments,
    segment_plan,
)
from oboro_worker.constants import (
    AUDIO_FORMATS,
    LOG,
    MAX_AUDIO_BYTES,
    MAX_AUDIO_SECONDS,
    MAX_JSON_BYTES,
    MAX_SEGMENTS,
    MAX_SOURCE_SECONDS,
    MIN_AUDIO_SECONDS,
    MODELS,
    SEGMENT_SECONDS,
    TEXT_MODELS,
    TRANSLATOR,
    VOCAL_PROMPTS,
)
from oboro_worker.embedding_engine import EmbeddingEngine, normalize
from oboro_worker.errors import WorkerError
from oboro_worker.types.config import Config, validate_audio_tmp
from text_normalization import (
    LocalTranslator,
    checked_inputs,
    clean_text,
    text_language,
)

__all__ = [
    "AUDIO_FORMATS",
    "LOG",
    "MAX_AUDIO_BYTES",
    "MAX_AUDIO_SECONDS",
    "MAX_JSON_BYTES",
    "MAX_SEGMENTS",
    "MAX_SOURCE_SECONDS",
    "MIN_AUDIO_SECONDS",
    "MODELS",
    "SEGMENT_SECONDS",
    "TEXT_MODELS",
    "TRANSLATOR",
    "VOCAL_PROMPTS",
    "Config",
    "EmbeddingEngine",
    "LocalTranslator",
    "WorkerError",
    "checked_inputs",
    "chunk_starts",
    "clean_text",
    "decode_audio",
    "decode_audio_segments",
    "estimate_tempo",
    "normalize",
    "segment_plan",
    "text_language",
    "validate_audio_tmp",
]


if __name__ == "__main__":
    from http_server import main

    main()
