"""Load pinned models and compute features in each model's native space."""

import json
import math
from pathlib import Path

from oboro_worker.constants import MODELS
from oboro_worker.constants.experimental import MERT_MODELS, MUQ_DEPENDENCIES


def cached_backend(cache: Path, spec: dict) -> bool:
    """Check local weights, including the two independently downloaded MuQ towers."""

    def snapshot(repo: str, revision: str) -> Path:
        return cache / "hub" / ("models--" + repo.replace("/", "--")) / "snapshots" / revision

    root = snapshot(spec["id"], spec["revision"])
    if not all((root / name).is_file() for name in ("config.json", "pytorch_model.bin")):
        return False
    if spec["id"] != MODELS["muq"]["id"]:
        if not (root / "preprocessor_config.json").is_file():
            return False
        if spec["id"] == MODELS["mert"]["id"]:
            return True
        return (root / "tokenizer.json").is_file() or all((root / name).is_file() for name in ("vocab.json", "merges.txt"))

    for repo, revision in MUQ_DEPENDENCIES.values():
        tower = snapshot(repo, revision)
        if not all((tower / name).is_file() for name in ("config.json", "model.safetensors")):
            return False
    text = snapshot(*MUQ_DEPENDENCIES["text"])
    return (text / "tokenizer.json").is_file() or (text / "sentencepiece.bpe.model").is_file()


def load_muq(spec, options):
    """Resolve the full dependency tree before constructing MuQ-MuLan."""
    import torch
    from huggingface_hub import snapshot_download
    from muq import MuQMuLan
    from transformers import AutoTokenizer

    location = Path(snapshot_download(spec["id"], allow_patterns=["config.json", "pytorch_model.bin"], **options))
    config = json.loads((location / "config.json").read_text())
    for name, (repo, revision) in MUQ_DEPENDENCIES.items():
        key = f"{name}_model"
        if config[key]["name"] not in (repo, repo.split("/")[-1]):
            raise ValueError(f"Unexpected nested {name} model")
        config[key]["name"] = snapshot_download(
            repo,
            allow_patterns=["*.json", "*.model", "model.safetensors"],
            **{**options, "revision": revision},
        )
    model = MuQMuLan(config=config, hf_hub_cache_dir=options["cache_dir"])
    model.load_state_dict(
        torch.load(
            location / "pytorch_model.bin",
            weights_only=True,
            mmap=True,
            map_location="cpu",
        )
    )
    return AutoTokenizer.from_pretrained(config["text_model"]["name"], local_files_only=True), model


def load_backend(name, spec, options):
    """Only instantiate known local library classes, including MERT's HuBERT graph."""
    if name == "muq":
        return load_muq(spec, options)
    if name in MERT_MODELS:
        from transformers import HubertConfig, HubertModel, Wav2Vec2FeatureExtractor

        values, _ = HubertConfig.get_config_dict(spec["id"], **options)
        config = HubertConfig.from_dict(values)
        if config.feature_extractor_cqt or config.deepnorm or config.attention_relax != -1:
            raise ValueError("Pinned MERT architecture does not match the local HuBERT loader")
        processor = Wav2Vec2FeatureExtractor.from_pretrained(spec["id"], **options)
        model, report = HubertModel.from_pretrained(
            spec["id"],
            config=config,
            weights_only=True,
            use_safetensors=False,
            output_loading_info=True,
            **options,
        )
        if any(
            report.get(key)
            for key in (
                "missing_keys",
                "unexpected_keys",
                "mismatched_keys",
                "error_msgs",
            )
        ):
            raise ValueError("MERT weights do not match the local encoder")
        return processor, model

    from transformers import ClapModel, ClapProcessor

    return (
        ClapProcessor.from_pretrained(spec["id"], **options),
        ClapModel.from_pretrained(spec["id"], weights_only=True, use_safetensors=False, **options),
    )


def chunk_features(name, chunk, rate, processor, model, device, torch):
    """Return native features and the source weight for balanced temporal pooling."""
    if name == "muq":
        wave = torch.from_numpy(chunk).unsqueeze(0).to(device)
        window = rate * 10
        if wave.shape[-1] < window:
            wave = wave.repeat(1, math.ceil(window / wave.shape[-1]))[:, :window]
        return model(wavs=wave)[0].float().cpu(), len(chunk) / rate
    if name in MERT_MODELS:
        inputs = processor(chunk, sampling_rate=rate, return_tensors="pt").to(device)
        if name == "mert-mixed":
            states = model(**inputs, output_hidden_states=True).hidden_states
            hidden = torch.stack([states[layer][0] for layer in MODELS[name]["layers"]]).mean(dim=0)
        else:
            hidden = model(**inputs).last_hidden_state[0]
        return hidden.mean(dim=0).float().cpu(), hidden.shape[0]
    inputs = processor(audio=chunk, sampling_rate=rate, return_tensors="pt")
    inputs = {key: value.to(device) for key, value in inputs.items()}
    return model.get_audio_features(**inputs)[0].float().cpu(), len(chunk) / rate
