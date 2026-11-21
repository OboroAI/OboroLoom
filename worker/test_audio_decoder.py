"""Test the real audio decoder against representative local files."""

import hashlib
import io
import math
import struct
import subprocess
import tempfile
import unittest
import wave
from pathlib import Path
from unittest.mock import patch

from worker import (
    Config,
    WorkerError,
    chunk_starts,
    decode_audio,
    decode_audio_segments,
    segment_plan,
)


def wav_fixture(seconds=0.5, rate=8000, silent=False, quiet_intro=0, changing=False):
    data = io.BytesIO()
    with wave.open(data, "wb") as output:
        output.setnchannels(1)
        output.setsampwidth(2)
        output.setframerate(rate)

        output.writeframes(
            b"".join(
                struct.pack(
                    "<h",
                    0
                    if silent or index < quiet_intro * rate
                    else int(
                        8000
                        * math.sin(
                            2 * math.pi * (880 if changing and index > seconds * rate / 2 else 440) * index / rate
                        )
                    ),
                )
                for index in range(int(seconds * rate))
            )
        )

    return data.getvalue()


class AudioDecoderTests(unittest.TestCase):
    def test_clap_fixed_crops_cover_final_segment_without_randomness(self):
        self.assertEqual(chunk_starts(7, 10, 5), [0])
        self.assertEqual(chunk_starts(15, 10, 5), [0, 5])
        self.assertEqual(chunk_starts(13, 10, 5), [0, 3])

    def test_ffmpeg_resamples_and_caps_audio_duration(self):
        audio = decode_audio(wav_fixture(seconds=90), 24000, Config())

        self.assertEqual(len(audio), 60 * 24000)
        self.assertTrue(all(math.isfinite(float(x)) for x in audio))

    def test_segment_plan_covers_short_audio_and_spans_full_track(self):
        self.assertEqual(segment_plan(0.5), [(0, 0.5)])
        self.assertEqual(segment_plan(25), [(0, 10), (10, 10), (20, 5)])
        self.assertEqual(segment_plan(60), [(x, 10) for x in range(0, 60, 10)])
        self.assertEqual(segment_plan(90), [(x, 10) for x in (0, 16, 32, 48, 64, 80)])

        for duration in (0, 0.1, float("nan"), float("inf"), 1801):
            with self.assertRaises(WorkerError):
                segment_plan(duration)

    def test_ffmpeg_samples_late_audio_and_reports_exact_pcm_provenance(self):
        import numpy as np

        payload = wav_fixture(seconds=90, changing=True)
        segments, analysis = decode_audio_segments(payload, 24000, Config())

        self.assertEqual([x["startSeconds"] for x in analysis["segments"]], [0, 16, 32, 48, 64, 80])
        self.assertEqual(analysis["sourceDurationSeconds"], 90)
        self.assertEqual(analysis["analyzedDurationSeconds"], 60)
        self.assertEqual(analysis["pcmSha256"], hashlib.sha256(b"".join(x.tobytes() for x in segments)).hexdigest())

        # The last window really contains the changed sound after the midpoint.
        def dominant_frequency(audio):
            return float(np.fft.rfftfreq(len(audio), 1 / 24000)[np.abs(np.fft.rfft(audio)).argmax()])

        self.assertAlmostEqual(dominant_frequency(segments[0]), 440)
        self.assertAlmostEqual(dominant_frequency(segments[-1]), 880)

    def test_silent_intro_does_not_hide_music_later_in_selected_file(self):
        _, analysis = decode_audio_segments(wav_fixture(seconds=90, quiet_intro=30), 24000, Config())

        self.assertEqual(analysis["analyzedDurationSeconds"], 40)
        self.assertEqual([x["startSeconds"] for x in analysis["segments"]], [32, 48, 64, 80])
        self.assertEqual([x["reason"] for x in analysis["skippedSegments"]], ["silent", "silent"])

    def test_seekable_mp3_and_m4a_decode_beyond_the_start(self):
        # M4A's index is at the end: a seekable fd supports the complete container.
        with tempfile.TemporaryDirectory() as directory:
            for extension, codec in (("mp3", "libmp3lame"), ("m4a", "aac")):
                output = Path(directory) / ("fixture." + extension)
                subprocess.run(
                    ["ffmpeg", "-v", "error", "-i", "pipe:0", "-c:a", codec, str(output)],
                    input=wav_fixture(seconds=25),
                    check=True,
                    capture_output=True,
                )

                segments, analysis = decode_audio_segments(output.read_bytes(), 24000, Config())
                self.assertEqual(len(segments), 3)
                self.assertEqual(analysis["segments"][-1]["startSeconds"], 20)
                self.assertGreater(analysis["analyzedDurationSeconds"], 24.5)

    def test_temporary_audio_is_cleaned_after_success_and_decoder_failure(self):
        with tempfile.TemporaryDirectory() as directory:
            config = Config(audio_tmp=Path(directory))
            decode_audio(wav_fixture(), 24000, config)
            self.assertEqual(list(Path(directory).iterdir()), [])

            with self.assertRaises(WorkerError):
                decode_audio(b"invalid", 24000, config)
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_decoder_rejects_relative_temp_directory(self):
        with self.assertRaises(ValueError):
            decode_audio(wav_fixture(), 24000, Config(audio_tmp=Path("relative/tmp")))

    def test_decode_deadline_covers_probe_and_all_windows(self):
        with tempfile.TemporaryDirectory() as directory:
            timeout = subprocess.TimeoutExpired("ffprobe", 30)

            with (
                patch("oboro_worker.audio_decoder.decoder_available", return_value=True),
                patch("oboro_worker.audio_decoder.subprocess.run", side_effect=timeout),
                self.assertRaises(WorkerError) as error,
            ):
                decode_audio(wav_fixture(), 24000, Config(audio_tmp=Path(directory)))

            self.assertEqual(error.exception.code, "decode_timeout")
            self.assertEqual(list(Path(directory).iterdir()), [])

    def test_ffmpeg_rejects_silence_and_non_audio(self):
        for payload, code in [(wav_fixture(silent=True), "silent_audio"), (b"this is not audio", "invalid_audio")]:
            with self.assertRaises(WorkerError) as error:
                decode_audio(payload, 48000, Config())
            self.assertEqual(error.exception.code, code)

    def test_ffmpeg_cannot_resolve_playlist_files_or_network_urls(self):
        # Playlist bytes must not turn an audio upload into arbitrary file/network access.
        payload = b"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\nhttp://localhost:9/file.wav\n#EXT-X-ENDLIST\n"

        with self.assertRaises(WorkerError) as error:
            decode_audio(payload, 48000, Config())

        self.assertEqual(error.exception.code, "invalid_audio")

    def test_ffmpeg_rejects_concat_and_playlist_symlink_references(self):
        with tempfile.TemporaryDirectory() as directory:
            local_audio = Path(directory) / "allowed.wav"
            local_audio.write_bytes(wav_fixture())
            link = Path(directory) / "symlink.wav"
            link.symlink_to(local_audio)

            payloads = [
                f"ffconcat version 1.0\nfile '{link}'\n",
                f"#EXTM3U\n#EXT-X-TARGETDURATION:10\n#EXTINF:10,\n{link}\n#EXT-X-ENDLIST\n",
            ]

            for payload in payloads:
                with self.assertRaises(WorkerError) as error:
                    decode_audio(payload.encode(), 24000, Config())
                self.assertEqual(error.exception.code, "invalid_audio")
