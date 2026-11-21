"""Translate Russian descriptions to English using pinned local weights."""

import unicodedata
from collections import OrderedDict
from collections.abc import Callable
from pathlib import Path

from oboro_worker.constants import (
    LOG,
    RUSSIAN,
    TRANSLATION_CACHE_ENTRIES,
    TRANSLATION_INPUT_TOKENS,
    TRANSLATION_OUTPUT_TOKENS,
    TRANSLATOR,
)
from oboro_worker.errors import WorkerError


def text_language(text: str) -> str:
    """Classify supported scripts as Russian or English."""
    for character in text:
        if character.isalpha() and not (RUSSIAN.fullmatch(character) or "LATIN" in unicodedata.name(character, "")):
            return "unsupported"

    return "ru" if RUSSIAN.search(text) else "en"


def clean_text(text: str) -> str:
    """Normalize Unicode and collapse whitespace."""
    return " ".join(unicodedata.normalize("NFC", text).split())


def checked_inputs(tokenizer, text: str, limit: int, error_type: type[WorkerError]):
    """Tokenize without truncation and reject input exceeding the model limit."""
    inputs = tokenizer([text], return_tensors="pt", padding=True, truncation=False)
    count = int(inputs["input_ids"].shape[-1])
    if count > limit:
        raise error_type(
            "text_too_long", f"Text contains {count} tokens; maximum is {limit}. Shorten the description.", 422
        )

    return inputs, count


class LocalTranslator:
    """Load the Russian translator on demand and retain recent translations."""

    def __init__(
        self,
        cache: Path,
        device: str,
        error_type: type[WorkerError],
        mark: Callable[[str], None],
        *,
        offline: bool = True,
    ) -> None:
        self.cache, self.error_type, self.mark = cache, error_type, mark
        # Marian beam search on MPS with Torch 2.8 changes short musical phrases into unrelated text.
        self.device = "cpu" if device == "mps" else device
        self.offline = offline
        self.loaded = None
        self._cache = OrderedDict()

    def load(self):
        """Load the pinned tokenizer and model if they are not cached."""
        if self.loaded is not None:
            return self.loaded

        self.mark("loading")
        try:
            import torch
            from transformers import MarianMTModel, MarianTokenizer

            kwargs = {
                "revision": TRANSLATOR["revision"],
                "cache_dir": str(self.cache / "hub"),
                "local_files_only": self.offline,
            }

            tokenizer = MarianTokenizer.from_pretrained(TRANSLATOR["id"], **kwargs)
            model = MarianMTModel.from_pretrained(TRANSLATOR["id"], weights_only=True, use_safetensors=False, **kwargs)

            self.loaded = tokenizer, model.eval().to(device=self.device, dtype=torch.float32)
            self.mark("ready")

            return self.loaded
        except Exception as exc:
            self.mark("error")
            LOG.exception("translator_load_failed")
            raise self.error_type(
                "translation_unavailable",
                "Local Russian translation could not be loaded. Try an English description or check the worker log.",
                503,
            ) from exc

    def normalize(self, original: str) -> tuple[str, dict]:
        """Return normalized English text and its translation metadata."""
        text = clean_text(original)
        language = text_language(text)
        if language == "unsupported":
            raise self.error_type("unsupported_language", "Only Russian and English descriptions are supported.", 422)

        info = {**TRANSLATOR, "modelId": TRANSLATOR["id"], "sourceLanguage": language, "applied": language == "ru"}

        return (self._translate_russian(text) if language == "ru" else text), info

    def _translate_russian(self, text: str) -> str:
        if text in self._cache:
            self._cache.move_to_end(text)
            return self._cache[text]

        import torch

        tokenizer, model = self.load()
        inputs, _ = checked_inputs(tokenizer, text, TRANSLATION_INPUT_TOKENS, self.error_type)
        inputs = {key: value.to(self.device) for key, value in inputs.items()}

        with torch.inference_mode():
            generated = model.generate(
                **inputs, max_new_tokens=TRANSLATION_OUTPUT_TOKENS, num_beams=4, do_sample=False, early_stopping=True
            )

        ids = generated[0].tolist()
        if tokenizer.eos_token_id not in ids[1:]:
            raise self.error_type(
                "translation_incomplete", "Local translation exceeded its output limit. Shorten the description.", 422
            )

        normalized = clean_text(tokenizer.decode(ids, skip_special_tokens=True))
        if not normalized or text_language(normalized) != "en":
            raise self.error_type(
                "translation_failed",
                "The Russian description could not be translated completely. Try an English description.",
                422,
            )

        self._cache[text] = normalized
        if len(self._cache) > TRANSLATION_CACHE_ENTRIES:
            self._cache.popitem(last=False)

        return normalized
