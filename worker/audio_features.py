"""Estimate the tempo of representative audio segments."""

from __future__ import annotations

import math
from collections.abc import Iterable
from typing import TYPE_CHECKING

from oboro_worker.constants import TEMPO_CONFIDENCE_MEANING, TEMPO_METHOD

if TYPE_CHECKING:
    from numpy.typing import NDArray


def _estimate_segment(audio: NDArray, sample_rate: int) -> tuple[float, float] | None:
    import numpy as np
    from scipy.signal import fftconvolve, find_peaks, resample_poly, stft

    if len(audio) / sample_rate < 4:
        return None

    divisor = math.gcd(sample_rate, 8000)
    wave = resample_poly(audio, 8000 // divisor, sample_rate // divisor)
    _, _, spectrum = stft(wave, fs=8000, nperseg=512, noverlap=432, boundary=None, padded=False)
    envelope = np.maximum(np.diff(np.abs(spectrum), axis=1), 0).mean(axis=0)
    if envelope.size < 300 or float(envelope.max()) < 1e-7:
        return None

    peaks, _ = find_peaks(envelope, distance=16, prominence=max(float(envelope.std()), 1e-7))
    if len(peaks) < 4:
        return None

    onset = np.maximum(envelope - np.median(envelope), 0)
    correlation = fftconvolve(onset, onset[::-1], mode="full")[len(onset) - 1 :]
    if correlation[0] <= 1e-12:
        return None

    # The 100 Hz onset envelope gives lag bounds of 25–150 samples for 40–240 BPM.
    low, high = 25, min(150, len(correlation) - 1)
    candidates, _ = find_peaks(correlation[low - 1 : high + 2])
    candidates = candidates + low - 1
    candidates = candidates[(candidates >= low) & (candidates <= high)]
    if not len(candidates):
        return None

    lag = int(max(candidates, key=lambda index: correlation[index]))
    strength = float(np.clip(correlation[lag] / correlation[0], 0, 1))
    if strength >= 0.15:
        return 6000 / lag, strength
    return None


def estimate_tempo(segments: Iterable[NDArray], sample_rate: int) -> dict:
    """Return a weighted median tempo and the agreement between sampled segments."""
    import numpy as np

    estimates = []
    for audio in segments:
        estimate = _estimate_segment(audio, sample_rate)
        if estimate is not None:
            estimates.append(estimate)

    bpm, confidence = None, 0.0
    if estimates:
        bpms = np.array([value for value, _ in estimates])
        weights = np.array([weight for _, weight in estimates])
        order = np.argsort(bpms)
        total_weight = weights.sum()
        median_index = np.searchsorted(np.cumsum(weights[order]), total_weight / 2)
        median = float(bpms[order[median_index]])

        agreement = float(weights[np.abs(np.log2(bpms / median)) < 0.08].sum() / total_weight)
        bpm = round(median, 1)
        confidence = round(float(weights.mean()) * agreement, 4)

    return {
        "tempoBpm": bpm,
        "tempoConfidence": confidence,
        "tempoMethod": TEMPO_METHOD,
        "tempoConfidenceMeaning": TEMPO_CONFIDENCE_MEANING,
    }
