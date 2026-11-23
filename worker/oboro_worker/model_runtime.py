"""Own pinned model lifetimes without loading dependencies during health checks."""

import os
import threading
import time

from text_normalization import LocalTranslator

from oboro_worker.audio_decoder import decoder_available
from oboro_worker.constants import (
    LOG,
    MAX_AUDIO_BYTES,
    MAX_AUDIO_SECONDS,
    MAX_CONCURRENT_INFERENCES,
    MAX_SEGMENTS,
    MAX_SOURCE_SECONDS,
    MAX_TEXT_CHARACTERS,
    MODELS,
    TEXT_MODELS,
    TEXT_TOKEN_LIMITS,
    TRANSLATOR,
)
from oboro_worker.constants.experimental import MERT_MODELS
from oboro_worker.errors import WorkerError
from oboro_worker.model_backends import cached_backend, load_backend
from oboro_worker.types.config import Config


class ModelRuntime:
    """Own lazy model loading, runtime setup, readiness, and translation."""

    def __init__(self, config: Config) -> None:
        self.config = config
        self._models = {}
        self._torch = None

        self._status_lock = threading.Lock()
        self._status = {name: {"state": "unloaded", "error": None} for name in MODELS}
        self.translator_status = {"state": "unloaded", "error": None}

        self.translator = LocalTranslator(
            config.cache,
            config.device,
            WorkerError,
            self._mark_translator,
            offline=config.offline,
        )

        self.started = time.monotonic()

    def enabled(self, name: str) -> bool:
        """Apply the configured opt-in policy before importing optional backends."""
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
                    "enabled": self.enabled(name),
                    "cached": cached_backend(self.config.cache, spec),
                    "state": self._status[name]["state"]
                    if self.enabled(name)
                    else "disabled",
                    "capabilities": {
                        "audio": True,
                        "text": name in TEXT_MODELS,
                        "segments": True,
                        "vocals": name in TEXT_MODELS,
                    },
                }
                for name, spec in MODELS.items()
            }
            translator = {**TRANSLATOR, **self.translator_status}

        return {
            "ok": True,
            "service": "oboro-loom-embeddings",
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
        names = (
            (*[name for name in MODELS if self.enabled(name)], "translator")
            if target == "all"
            else (target,)
        )
        for name in names:
            if name == "translator":
                self.torch()
                self.translator.load()
            else:
                self.load(name)

    def _mark(self, name, state, error=None):
        with self._status_lock:
            self._status[name] = {"state": state, "error": error}

    def _mark_translator(self, state):
        with self._status_lock:
            self.translator_status = {
                "state": state,
                "error": "Local translator could not be loaded"
                if state == "error"
                else None,
            }

    def torch(self):
        """Initialize the numerical runtime once with the configured cache and device."""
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
                raise WorkerError(
                    "device_unavailable",
                    "MPS is not available; select cpu explicitly",
                    503,
                )
            self._torch = torch

        return self._torch

    def load(self, name: str):
        """Reuse pinned weights and expose loading failures through health status."""
        if name not in MODELS:
            raise WorkerError("invalid_model", "Unknown embedding model")

        if not self.enabled(name):
            raise WorkerError(
                "model_disabled",
                f"Enable the optional {name} backend before loading it",
                503,
            )
        if name == "mert-mixed":
            result = self.load("mert")
            self._mark(name, "ready")
            return result

        if name in self._models:
            return self._models[name]

        self._mark(name, "loading")
        started = time.monotonic()
        try:
            torch = self.torch()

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
            LOG.info(
                "model_ready model=%s seconds=%.2f", name, time.monotonic() - started
            )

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
