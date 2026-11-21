"""Immutable revisions and analysis contracts for optional local models."""
MERT_MODELS = ("mert", "mert-mixed")
MERT_SPEC = {
    "id": "m-a-p/MERT-v1-95M",
    "revision": "12af15fef9d0ac838c3f475bfbbf26d2060dd4f5",
    "dimension": 768,
    "sampleRate": 24000,
    "experimental": True,
}
OPTIONAL_MODELS = {
    "mert": {**MERT_SPEC, "embeddingVersion": "mert95-last-layer-uniform6x10s-5s-time-mean-l2-v2"},
    "mert-mixed": {
        **MERT_SPEC, "embeddingVersion": "mert95-layers6-9-12-uniform6x10s-5s-time-mean-l2-v3",
        "layers": (6, 9, 12),
    },
    "muq": {
        "id": "OpenMuQ/MuQ-MuLan-large",
        "revision": "2e01c796b71dca71b45251384c04cd7b237c9020",
        "sampleRate": 24000, "dimension": 512, "experimental": True,
        "embeddingVersion": "muq-mulan-uniform6x10s-mean-l2-v2",
    },
}
MUQ_DEPENDENCIES = {
    "audio": ("OpenMuQ/MuQ-large-msd-iter", "0562a57814f6f8bbd9fdea0a25921a2fce1a841a"),
    "text": ("FacebookAI/xlm-roberta-base", "e73636d4f797dec63c3081bb6ed5c7b0bb3f2089"),
}
