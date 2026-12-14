# Code origins and licenses

[Oboro Loom](../README.md) · [Documentation (RU)](README.md) · [Model revisions (RU)](MODELS.md#ревизии-и-условия-весов)

## Project license

Oboro Loom is free software. You can redistribute and modify its code under the [GNU General Public License, version 3 only](../LICENSE), as published by the Free Software Foundation. It comes without warranty, including any implied warranty of merchantability or fitness for a particular purpose.

`SPDX-License-Identifier: GPL-3.0-only`

This license applies to the Oboro Loom code. Recordings, model weights and third-party dependencies retain their own terms. The source archive includes no model weights.

## Studio and Navidrome

The Discovery modules came from a Studio working copy outside Git history. They were absent from the [reviewed Navidrome revision](https://github.com/navidrome/navidrome/tree/1b46b9771229ee903d094968337d3e2efcfcbf20). The original review of selected modules and their internal imports found no copied Navidrome source files or third-party blocks with separate notices.

The [bundled Studio license](../licenses/Studio-GPL-3.0.txt) matches the [license at that Navidrome revision](https://github.com/navidrome/navidrome/blob/1b46b9771229ee903d094968337d3e2efcfcbf20/LICENSE). The Spotify integration retains its Studio attribution notices.

| Loom component | Studio source and changes |
| --- | --- |
| [Search](../src/search.mjs), [search modules](../src/search/), [worker client](../src/worker-client.mjs) | The search logic from `deploy/discovery.mjs` now runs independently of the proxy, Navidrome authentication, Subsonic, the job queue and the per-user index. |
| [Ranking](../src/ranking.mjs) and [ranking modules](../src/ranking/) | `deploy/discovery-ranking.mjs` supplied cosine similarity, segment comparisons, reciprocal rank fusion and result diversity. |
| [Providers](../src/providers/) | The ListenBrainz adapter and genre extraction came from `deploy/discovery-listenbrainz.mjs` and `deploy/discovery-providers.mjs`. Loom adapts candidate filtering and identifiers for ListenBrainz. |
| [Audio](../src/audio.mjs) | Clip validation, trimming and waveform generation came from `deploy/discovery.mjs`. |
| [Python worker](../worker/) | `discovery/worker.py`, `audio_features.py` and `text_normalization.py` supplied the CLAP and Music-CLAP integrations, tempo and vocal estimates, and local Russian-to-English translation. |
| [Web player](../web/), [history](../src/history.mjs) and [smart queue](../src/smart-queue.mjs) | Spotify authorization and the SDK client adapt Studio modules. History and the smart queue follow Studio workflows. |

The [CLAP and MERT loaders](../worker/oboro_worker/model_backends.py) use `weights_only=True`. MERT runs through the local HuBERT implementation in Transformers.

## Recordings

The [demo generator](../examples/demo/generate.mjs) synthesizes **Tide**, **Inlet** and **Relay** locally. The [demo notice](../examples/demo/NOTICE.md) covers those recordings and their metadata. The [open-audio manifest](../examples/demo/open-audio.json) lists the source, artist, attribution and license for each external recording.

## Oboro models

The planned integrations have separate model terms. See the [Oboro-CLAP-SBS terms](https://huggingface.co/oboro-ai/Oboro-CLAP-SBS#terms-of-use) and [Oboro-MERT-SBS terms](https://huggingface.co/oboro-ai/Oboro-MERT-SBS#terms-of-use) for details on the base models, adaptations and downloads.

## Dependencies and services

| Component | Terms and references |
| --- | --- |
| [Python packages](../worker/requirements.txt) | PyTorch, NumPy and SciPy use BSD-3-Clause. Transformers and SentencePiece use Apache-2.0. Sacremoses uses MIT. Installed packages may include additional notices. |
| FFmpeg and ffprobe | These external programs follow the [terms of the installed build](https://ffmpeg.org/legal.html), which may use LGPL or GPL. |
| [CLAP](https://huggingface.co/laion/clap-htsat-unfused/tree/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a) and [Music-CLAP](https://huggingface.co/laion/larger_clap_music/tree/a0b4534a14f58e20944452dff00a22a06ce629d1) | The pinned model cards specify Apache-2.0. |
| [MERT and MuQ](MODELS.md#ревизии-и-условия-весов) | The pinned MERT and MuQ weights use CC BY-NC 4.0. The model guide also lists the component encoders and their licenses. |
| [Helsinki-NLP OPUS-MT Russian to English](https://huggingface.co/Helsinki-NLP/opus-mt-ru-en/tree/fbd6dc73284f95536648512cc21d57f19191961a) | The pinned model card specifies CC BY 4.0. |
| ListenBrainz and MusicBrainz | The discovery adapter retrieves metadata without account login or audio uploads. See the [Core API](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html), [Metadata API](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html) and [MusicBrainz data licenses](https://musicbrainz.org/doc/MusicBrainz_Database/License). |
