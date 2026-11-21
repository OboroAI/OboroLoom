"""Model registry, analysis settings, and protocol limits."""

import logging
import re
from pathlib import Path

from oboro_worker.constants.experimental import OPTIONAL_MODELS

MODELS = {
    "clap": {
        "id": "laion/clap-htsat-unfused",
        "revision": "8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a",
        "dimension": 512,
        "sampleRate": 48000,
        "embeddingVersion": "clap-unfused-uniform6x10s-mean-l2-v2",
    },
    "music-clap": {
        "id": "laion/larger_clap_music",
        "revision": "a0b4534a14f58e20944452dff00a22a06ce629d1",
        "dimension": 512,
        "sampleRate": 48000,
        "embeddingVersion": "clap-music-uniform6x10s-mean-l2-v2",
    },
}
BASE_MODELS = tuple(MODELS)
MODELS.update(OPTIONAL_MODELS)
TEXT_MODELS = (*BASE_MODELS, "muq")

VOCAL_PROMPTS = (
    "A music track with a person singing.",
    "A song with prominent vocals.",
    "A music recording with singing and instruments.",
    "An instrumental music track.",
    "An instrumental recording of musical instruments.",
    "An instrumental music performance.",
)

MAX_AUDIO_BYTES = 32 * 1024 * 1024
MAX_JSON_BYTES = 8 * 1024
MAX_AUDIO_SECONDS = 60
MAX_SOURCE_SECONDS = 30 * 60
SEGMENT_SECONDS = 10
MAX_SEGMENTS = MAX_AUDIO_SECONDS // SEGMENT_SECONDS
MIN_AUDIO_SECONDS = 0.25

AUDIO_FORMATS = "wav,mp3,flac,ogg,aac,mov,matroska,webm,aiff,ape,wv,asf"
# fd: can seek in a regular stdin file. Deny demuxers and protocols that open
# playlists, pathnames, or external container references.
DECODER_INPUT_OPTIONS = ("-protocol_whitelist", "fd,pipe", "-format_whitelist", AUDIO_FORMATS)

LOG = logging.getLogger("oboro-music")

TRANSLATOR = {
    "id": "Helsinki-NLP/opus-mt-ru-en",
    "revision": "fbd6dc73284f95536648512cc21d57f19191961a",
    "sourceLanguage": "ru",
    "targetLanguage": "en",
    "license": "CC-BY-4.0",
}
RUSSIAN = re.compile(r"[А-Яа-яЁё]")
TRANSLATION_INPUT_TOKENS = 512
TRANSLATION_OUTPUT_TOKENS = 256
TRANSLATION_CACHE_ENTRIES = 128

TEMPO_METHOD = "spectral-flux-autocorrelation-v1"
TEMPO_CONFIDENCE_MEANING = "onset periodicity and segment agreement; not probability"

WORKER_DIR = Path(__file__).resolve().parents[2]
DEFAULT_MODEL_CACHE = WORKER_DIR / ".cache" / "huggingface"
DEFAULT_AUDIO_TMP = WORKER_DIR / ".runtime" / "audio-tmp"

MAX_TEXT_CHARACTERS = 1000
TEXT_TOKEN_LIMITS = {**dict.fromkeys(BASE_MODELS, 77), "muq": 512}

MAX_CONCURRENT_INFERENCES = 1
MAX_HTTP_CONNECTIONS = 8

WARMUP_TARGETS = (*MODELS, "translator", "all")
LOG_FORMAT = "%(asctime)s %(levelname)s %(message)s"
