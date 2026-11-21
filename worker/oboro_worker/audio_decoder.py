"""Decode bounded windows of a seekable audio upload with FFmpeg."""

from __future__ import annotations

import hashlib
import json
import math
import shutil
import subprocess
import tempfile
import time
from functools import lru_cache
from typing import TYPE_CHECKING, BinaryIO

from oboro_worker.constants import (
    DECODER_INPUT_OPTIONS,
    MAX_AUDIO_BYTES,
    MAX_AUDIO_SECONDS,
    MAX_SEGMENTS,
    MAX_SOURCE_SECONDS,
    MIN_AUDIO_SECONDS,
    SEGMENT_SECONDS,
)
from oboro_worker.errors import WorkerError
from oboro_worker.types.audio import AudioAnalysis, AudioSpan, SkippedAudioSpan
from oboro_worker.types.config import Config, validate_audio_tmp

if TYPE_CHECKING:
    from numpy import float32
    from numpy.typing import NDArray


def chunk_starts(sample_count: int, window_samples: int, hop_samples: int) -> list[int]:
    """Return fixed crop offsets, including the last full crop."""
    if sample_count <= window_samples:
        return [0]

    final_start = sample_count - window_samples
    starts = list(range(0, final_start + 1, hop_samples))
    if starts[-1] != final_start:
        starts.append(final_start)

    return starts


def segment_plan(duration: float) -> list[tuple[float, float]]:
    """Cover short excerpts or sample six disjoint windows across the whole track."""
    if not math.isfinite(duration) or duration < MIN_AUDIO_SECONDS:
        raise WorkerError("audio_too_short", "At least 0.25 seconds of audio is required", 422)
    if duration > MAX_SOURCE_SECONDS:
        raise WorkerError("audio_too_long", "The source exceeds the 30-minute limit", 413)

    if duration <= MAX_AUDIO_SECONDS:
        return [
            (float(start), min(SEGMENT_SECONDS, duration - start))
            for start in range(0, math.ceil(duration), SEGMENT_SECONDS)
            if duration - start >= MIN_AUDIO_SECONDS
        ]

    return [
        (index * (duration - SEGMENT_SECONDS) / (MAX_SEGMENTS - 1), SEGMENT_SECONDS) for index in range(MAX_SEGMENTS)
    ]


@lru_cache(maxsize=8)
def _supports_seekable_input(executable: str) -> bool:
    """Read the binary's input protocol list once per running worker."""
    try:
        result = subprocess.run(
            [executable, "-hide_banner", "-protocols"], capture_output=True, text=True, timeout=3, check=False,
        )
    except (OSError, subprocess.TimeoutExpired):
        return False
    inputs = result.stdout.partition("Input:")[2].partition("Output:")[0]
    return result.returncode == 0 and "fd" in inputs.split()


def decoder_available(config: Config) -> bool:
    """Both selected binaries must accept a seekable file on stdin."""
    ffmpeg = shutil.which(config.ffmpeg)
    ffprobe = shutil.which(config.ffprobe)
    return bool(ffmpeg and ffprobe and _supports_seekable_input(ffmpeg) and _supports_seekable_input(ffprobe))


def _run_decoder(command: list[str], source: BinaryIO, deadline: float) -> subprocess.CompletedProcess[bytes]:
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise WorkerError("decode_timeout", "Audio probing and decoding timed out", 422)

    source.seek(0)
    try:
        return subprocess.run(
            command,
            stdin=source,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
            timeout=remaining,
            check=False,
        )
    except subprocess.TimeoutExpired as exc:
        raise WorkerError("decode_timeout", "Audio probing and decoding timed out", 422) from exc


def _probe_duration(source: BinaryIO, config: Config, deadline: float) -> float:
    command = [
        config.ffprobe,
        "-v",
        "error",
        *DECODER_INPUT_OPTIONS,
        "-select_streams",
        "a:0",
        "-show_entries",
        "format=duration:stream=duration",
        "-of",
        "json",
        "fd:",
    ]

    probe = _run_decoder(command, source, deadline)
    if probe.returncode:
        raise WorkerError("invalid_audio", "The audio format could not be decoded", 422)

    try:
        metadata = json.loads(probe.stdout)
        streams = metadata["streams"]
        if not streams:
            raise ValueError("No audio stream")

        duration = float(streams[0].get("duration") or metadata.get("format", {}).get("duration"))
        if not math.isfinite(duration) or duration <= 0:
            raise ValueError("Invalid duration")
    except (ValueError, TypeError, KeyError, IndexError) as exc:
        raise WorkerError(
            "invalid_audio_duration",
            "A complete audio file with a readable duration is required",
            422,
        ) from exc

    return duration


def _decode_window(
    source: BinaryIO,
    config: Config,
    deadline: float,
    sample_rate: int,
    start: float,
    seconds: float,
) -> NDArray[float32]:
    import numpy as np

    command = [
        config.ffmpeg,
        "-hide_banner",
        "-loglevel",
        "error",
        "-nostdin",
        *DECODER_INPUT_OPTIONS,
        "-threads",
        "1",
        "-ss",
        f"{start:.9f}",
        "-i",
        "fd:",
        "-map",
        "0:a:0",
        "-vn",
        "-sn",
        "-dn",
        "-t",
        f"{seconds:.9f}",
        "-ac",
        "1",
        "-ar",
        str(sample_rate),
        "-f",
        "f32le",
        "pipe:1",
    ]

    decoded = _run_decoder(command, source, deadline)
    if decoded.returncode or not decoded.stdout or len(decoded.stdout) % 4:
        raise WorkerError("invalid_audio", "A selected audio window could not be decoded", 422)

    audio = np.frombuffer(decoded.stdout, dtype="<f4")[: round(sample_rate * seconds)].copy()
    if not np.isfinite(audio).all():
        raise WorkerError("invalid_audio", "Audio contains non-finite samples", 422)

    return audio


def decode_audio_segments(
    payload: bytes,
    sample_rate: int,
    config: Config,
) -> tuple[list[NDArray[float32]], AudioAnalysis]:
    """Decode bounded, representative windows of these exact uploaded audio bytes."""
    # Import NumPy before starting the decode deadline.
    import numpy as np

    if not payload:
        raise WorkerError("empty_audio", "Audio body is empty")
    if len(payload) > MAX_AUDIO_BYTES:
        raise WorkerError("audio_too_large", "Audio exceeds the 32 MiB limit", 413)

    if not decoder_available(config):
        raise WorkerError("decoder_unavailable", "ffmpeg and ffprobe are required", 503)

    validate_audio_tmp(config.audio_tmp)
    config.audio_tmp.mkdir(parents=True, exist_ok=True, mode=0o700)
    deadline = time.monotonic() + config.decode_timeout

    segments = []
    ranges: list[AudioSpan] = []
    skipped: list[SkippedAudioSpan] = []
    pcm_hash = hashlib.sha256()

    with tempfile.TemporaryFile(dir=config.audio_tmp) as source:
        source.write(payload)
        source.flush()

        duration = _probe_duration(source, config, deadline)
        for start, seconds in segment_plan(duration):
            audio = _decode_window(source, config, deadline, sample_rate, start, seconds)
            span = AudioSpan(startSeconds=round(start, 6), durationSeconds=round(len(audio) / sample_rate, 6))

            if len(audio) < sample_rate * MIN_AUDIO_SECONDS:
                skipped.append({**span, "reason": "too_short"})
                continue

            if float(np.max(np.abs(audio))) < 1e-7:
                skipped.append({**span, "reason": "silent"})
                continue

            segments.append(audio)
            ranges.append(span)
            pcm_hash.update(audio.astype("<f4", copy=False).tobytes())

    if not segments:
        raise WorkerError("silent_audio", "The sampled audio windows contain no usable sound", 422)

    analysis = AudioAnalysis(
        strategy="uniform-six-windows-v2",
        sourceDurationSeconds=round(duration, 6),
        analyzedDurationSeconds=round(sum(len(audio) for audio in segments) / sample_rate, 6),
        segments=ranges,
        skippedSegments=skipped,
        pcmSha256=pcm_hash.hexdigest(),
    )

    return segments, analysis


def decode_audio(payload: bytes, sample_rate: int, config: Config) -> NDArray[float32]:
    """Return concatenated samples for callers that do not need segment boundaries."""
    import numpy as np

    segments, _ = decode_audio_segments(payload, sample_rate, config)

    return np.concatenate(segments)
