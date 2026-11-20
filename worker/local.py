"""Run the CLAP engine over stdin/stdout, or prepare its model cache."""

import argparse
from contextlib import redirect_stdout
import json
import logging
import sys

from worker import Config, EmbeddingEngine, LOG, MAX_AUDIO_BYTES, MAX_JSON_BYTES, MODELS, WorkerError


def serve(engine, reader, writer):
    # Each JSON line can be followed by exactly audioBytes raw bytes.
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
        try:
            operation = request.get("operation")
            model = request.get("model", "clap")
            if not isinstance(model, str):
                raise WorkerError("invalid_model", "Unknown embedding model")
            if operation == "health":
                result = engine.health()
            elif operation == "text":
                result = engine.embed_text(request.get("text"), model)
            elif operation == "audio" and audio:
                result = engine.embed_audio(audio, model)
            else:
                raise WorkerError("invalid_request", "Unknown operation or missing audio")
            response = {"result": result}
        except WorkerError as exc:
            response = {"error": {"code": exc.code, "message": str(exc), "status": exc.status}}
        except Exception:
            LOG.exception("embedding_failed")
            response = {"error": {"code": "embedding_failed", "status": 500,
                                  "message": "Embedding failed; check the analyzer log"}}
        writer.write(json.dumps(response, allow_nan=False, separators=(",", ":")).encode() + b"\n")
        writer.flush()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--warmup", choices=(*MODELS, "translator", "all"),
                        help="Prepare the specified pinned weights in the cache and exit")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    output = sys.stdout.buffer
    with redirect_stdout(sys.stderr):
        engine = EmbeddingEngine(Config.from_environment(offline=args.warmup is None))
        if args.warmup:
            engine.warmup(args.warmup)
        else:
            serve(engine, sys.stdin.buffer, output)


if __name__ == "__main__":
    main()
