"""Paths and dependency groups owned by the local model installer."""

from pathlib import Path

WORKER_ROOT = Path(__file__).resolve().parents[2]
PROJECT_ROOT = WORKER_ROOT.parent
PROFILES = {"base": "requirements.txt", "muq": "requirements-muq.txt"}
PROFILE_IMPORTS = {
    "base": ("torch", "transformers", "numpy", "scipy", "sentencepiece", "sacremoses"),
    "muq": (
        "muq",
        "torchaudio",
        "torchvision",
        "einops",
        "librosa",
        "soundfile",
        "easydict",
        "x_clip",
    ),
}
MODEL_GROUPS = {
    "clap": ("clap",),
    "music-clap": ("music-clap",),
    "mert": ("mert",),
    "mert-mixed": ("mert",),
    "muq": ("muq",),
    "hybrid": ("clap", "mert"),
    "translator": ("translator",),
}
WEIGHT_PATTERNS = ("*.json", "*.txt", "*.model", "*.bpe", "pytorch_model.bin", "*.spm")
TOWER_PATTERNS = ("*.json", "*.txt", "*.model", "*.bpe", "model.safetensors")
PROGRESS_INTERVAL = 0.25
