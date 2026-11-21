"""Run the CLAP engine over stdin/stdout, or prepare its model cache."""

import argparse
import json
import logging
import sys
from contextlib import redirect_stdout
from typing import BinaryIO

from oboro_worker.constants import (
    LOG,
    LOG_FORMAT,
    MAX_AUDIO_BYTES,
    MAX_JSON_BYTES,
    WARMUP_TARGETS,
)
from oboro_worker.embedding_engine import EmbeddingEngine
from oboro_worker.errors import WorkerError
from oboro_worker.types.config import Config


def _run_request(engine: EmbeddingEngine, request: dict, audio: bytes) -> dict:
    operation = request.get("operation")
    model = request.get("model", "clap")
    if not isinstance(model, str):
        raise WorkerError("invalid_model", "Unknown embedding model")

    if operation == "health":
        return engine.health()
    if operation == "text":
        return engine.embed_text(request.get("text"), model)
    if operation == "audio" and audio:
        return engine.embed_audio(audio, model)

    raise WorkerError("invalid_request", "Unknown operation or missing audio")


def _response(engine: EmbeddingEngine, request: dict, audio: bytes) -> dict:
    try:
        return {"result": _run_request(engine, request, audio)}
    except WorkerError as exc:
        return {"error": {"code": exc.code, "message": str(exc), "status": exc.status}}
    except Exception:  # noqa: BLE001 - return a protocol error and keep serving requests.
        LOG.exception("embedding_failed")

        return {
            "error": {
                "code": "embedding_failed",
                "status": 500,
                "message": "Embedding failed; check the analyzer log",
            },
        }


def serve(engine: EmbeddingEngine, reader: BinaryIO, writer: BinaryIO) -> None:
    """Read JSON headers followed by the declared number of audio bytes."""
    while line := reader.readline(MAX_JSON_BYTES + 1):
        if len(line) > MAX_JSON_BYTES or not line.endswith(b"\n"):
            raise ValueError("Invalid analyzer request header")

        request = json.loads(line)
        size = request.get("audioBytes", 0)
        if type(size) is not int or not 0 <= size <= MAX_AUDIO_BYTES:
            raise ValueError("Invalid analyzer request size")

        audio = reader.read(size)
        if len(audio) != size:
            raise EOFError("Incomplete analyzer input")

        response = _response(engine, request, audio)
        writer.write(json.dumps(response, allow_nan=False, separators=(",", ":")).encode() + b"\n")
        writer.flush()


def main() -> None:
    """Start the local analyzer or populate the model cache."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--warmup", choices=WARMUP_TARGETS, help="Prepare the specified pinned weights in the cache and exit"
    )
    args = parser.parse_args()

    logging.basicConfig(level=logging.INFO, format=LOG_FORMAT)
    output = sys.stdout.buffer
    with redirect_stdout(sys.stderr):
        engine = EmbeddingEngine(Config.from_environment(offline=args.warmup is None))
        if args.warmup:
            engine.warmup(args.warmup)
        else:
            serve(engine, sys.stdin.buffer, output)


if __name__ == "__main__":
    main()
