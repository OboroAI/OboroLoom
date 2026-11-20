"""Decoded audio provenance returned by the worker transports."""

from typing import Literal, TypedDict


class AudioSpan(TypedDict):
    startSeconds: float
    durationSeconds: float


class SkippedAudioSpan(AudioSpan):
    reason: Literal["too_short", "silent"]


class AudioAnalysis(TypedDict):
    strategy: str
    sourceDurationSeconds: float
    analyzedDurationSeconds: float
    segments: list[AudioSpan]
    skippedSegments: list[SkippedAudioSpan]
    pcmSha256: str
