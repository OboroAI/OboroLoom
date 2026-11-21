"""Configuration shared by the local and HTTP workers."""

import os
from dataclasses import dataclass
from pathlib import Path
from typing import Self

from oboro_worker.constants import DEFAULT_AUDIO_TMP, DEFAULT_MODEL_CACHE


@dataclass(frozen=True)
class Config:
    """Settings for model loading and bounded audio decoding."""

    device: str = "cpu"
    cache: Path = DEFAULT_MODEL_CACHE
    ffmpeg: str = "ffmpeg"
    ffprobe: str = "ffprobe"
    audio_tmp: Path = DEFAULT_AUDIO_TMP
    decode_timeout: int = 30
    threads: int = 4
    offline: bool = True
    enable_mert: bool = False
    enable_muq: bool = False

    @classmethod
    def from_environment(cls, *, offline: bool = True, **options) -> Self:
        """Load and validate the shared worker environment."""
        config = cls(
            offline=offline,
            enable_mert=os.environ.get("OBORO_ENABLE_MERT") == "1",
            enable_muq=os.environ.get("OBORO_ENABLE_MUQ") == "1",
            device=os.environ.get("OBORO_DEVICE", "cpu"),
            cache=Path(os.environ.get("OBORO_MODEL_CACHE", str(cls.cache))).expanduser(),
            ffmpeg=os.environ.get("OBORO_FFMPEG", "ffmpeg"),
            ffprobe=os.environ.get("OBORO_FFPROBE", "ffprobe"),
            audio_tmp=Path(os.environ.get("OBORO_AUDIO_TMP", str(cls.audio_tmp))).expanduser(),
            threads=int(os.environ.get("OBORO_TORCH_THREADS", "4")),
            **options,
        )

        if config.device not in ("cpu", "mps"):
            raise ValueError("OBORO_DEVICE must be cpu or mps")
        if not 1 <= config.threads <= 32:
            raise ValueError("OBORO_TORCH_THREADS must be between 1 and 32")

        if not config.cache.is_absolute():
            raise ValueError("OBORO_MODEL_CACHE must be an absolute path")
        validate_audio_tmp(config.audio_tmp)

        return config


def validate_audio_tmp(directory: Path) -> None:
    """Require an absolute path for the audio temporary directory."""
    if not directory.is_absolute():
        raise ValueError("OBORO_AUDIO_TMP must be an absolute path")
