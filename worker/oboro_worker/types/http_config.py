"""Configuration for the localhost HTTP adapter."""

import os
from dataclasses import dataclass
from typing import Self

from oboro_worker.types.config import Config


@dataclass(frozen=True)
class HttpConfig(Config):
    """Add credentials and listener settings to the shared runtime configuration."""

    token: str = ""
    host: str = "localhost"
    port: int = 8765
    read_timeout: int = 30

    @classmethod
    def from_environment(cls) -> Self:
        """Load worker settings and validate HTTP credentials and port."""
        config = super().from_environment(
            offline=False,
            token=os.environ.get("OBORO_WORKER_TOKEN", ""),
            port=int(os.environ.get("OBORO_WORKER_PORT", "8765")),
        )

        if len(config.token) < 24 or any(not 33 <= ord(character) <= 126 for character in config.token):
            raise ValueError("OBORO_WORKER_TOKEN must contain at least 24 non-whitespace ASCII characters")

        if not 1 <= config.port <= 65535:
            raise ValueError("Invalid worker port")

        return config
