"""Run a single pinned backend on a generated signal and an optional text prompt offline."""

import argparse
import hashlib
import io
import json
import math
import struct
import sys
import wave
from contextlib import redirect_stdout

from oboro_worker.constants import MODELS, TEXT_MODELS
from oboro_worker.embedding_engine import EmbeddingEngine
from oboro_worker.types.config import Config


def sample() -> bytes:
    """Build a one-second, two-note signal for inference checks."""
    output = io.BytesIO()
    with wave.open(output, "wb") as audio:
        audio.setparams((1, 2, 24000, 0, "NONE", "not compressed"))
        pcm = bytearray()
        for i in range(24000):
            frequency = 220 if i < 12000 else 330
            amplitude = 8000 * math.sin(2 * math.pi * frequency * i / 24000)
            pcm.extend(struct.pack("<h", round(amplitude)))
        audio.writeframes(pcm)
    return output.getvalue()


def checked_norm(vector: list[float], dimension: int) -> float:
    """Require a finite unit vector in the registered coordinate space."""
    norm = math.sqrt(math.fsum(value * value for value in vector))
    if len(vector) != dimension or not math.isclose(norm, 1, abs_tol=1e-5):
        raise ValueError(f"Invalid embedding of length {len(vector)} with L2 norm {norm}")
    return norm


def report(record: dict, name: str, device: str) -> dict:
    """Check model identity and expose evidence without dumping embedding values."""
    spec = MODELS[name]
    if record["model"] != name or record["modelId"] != spec["id"]:
        raise ValueError("Inference returned a different model")
    for key in ("revision", "embeddingVersion", "dimension"):
        if record[key] != spec[key]:
            raise ValueError(f"Unexpected model {key}")
    summary = {
        k: record[k]
        for k in (
            "model",
            "revision",
            "embeddingVersion",
            "dimension",
            "modality",
            "elapsedMs",
        )
    }
    return {
        **summary,
        "device": device,
        "norm": checked_norm(record["embedding"], spec["dimension"]),
    }


def main() -> None:
    """Verify audio provenance, segment geometry, and each supported output modality."""
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", choices=MODELS)
    parser.add_argument(
        "--text",
        action="append",
        help="Text prompt. Repeat to check Russian and English together.",
    )
    args = parser.parse_args()
    if args.text and args.model not in TEXT_MODELS:
        parser.error(f"{args.model} supports audio input only")

    engine = EmbeddingEngine(Config.from_environment())
    payload = sample()
    # Third-party models may print to stdout while loading.
    with redirect_stdout(sys.stderr):
        audio = engine.embed_audio(payload, args.model)
    segments = audio["segmentEmbeddings"]
    if audio["audioSha256"] != hashlib.sha256(payload).hexdigest() or len(segments) != 1:
        raise ValueError("Audio provenance did not match the fixture")
    segment = segments[0]
    if segment["startSeconds"] != 0 or not math.isclose(segment["durationSeconds"], 1, abs_tol=0.001):
        raise ValueError("Unexpected segment boundaries")
    summary = report(audio, args.model, engine.config.device)
    print(
        json.dumps(
            {
                **summary,
                "audioSha256": audio["audioSha256"],
                "segmentNorm": checked_norm(segment["embedding"], summary["dimension"]),
            }
        ),
        flush=True,
    )

    if args.model in TEXT_MODELS:
        for prompt in args.text or ["a sustained electronic tone"]:
            result = engine.embed_text(prompt, args.model)
            summary = report(result, args.model, engine.config.device)
            print(
                json.dumps(
                    {
                        **summary,
                        "sourceLanguage": result["translation"]["sourceLanguage"],
                        "normalizedText": result["normalizedText"],
                    },
                    ensure_ascii=False,
                ),
                flush=True,
            )


if __name__ == "__main__":
    main()
