<p align="center">
  <img src="assets/oboro-loom.png" alt="Oboro Loom — Music Discovery" width="100%">
</p>

<div align="center">

# Oboro Loom

**Find music by description, a favorite track, or a few seconds of audio.**

`Web player` &nbsp;·&nbsp; `Terminal UI` &nbsp;·&nbsp; `CLI`

[Quick start](#quick-start) · [Terminal guide](docs/QUICKSTART.md) · [Models](#models-on-hugging-face) · [Documentation (RU)](docs/README.md) · [Release v0.7.2](https://github.com/OboroAI/OboroLoom/releases/tag/v0.7.2)

</div>

Search local files or connect a [Navidrome library](docs/PROVIDERS.md). If you like the piano intro to a song, select just those bars to find tracks with a similar sound. Save favorites, revisit searches, or let the smart queue pick the next track.

## Quick start

With **Node.js 22.13+**, run these commands from the project root.

```sh
npm ci
npm run web
```

Open the address printed in the terminal. On a fresh setup, Loom generates three demo tracks. Type `ambient` and press **Enter** to find **Tide** and **Inlet**. The web interface is in Russian.

The demo searches metadata and needs no Python or model downloads. To match audio, [set up a local model](docs/QUICKSTART.md#search-by-sound) with Python 3.12, FFmpeg and ffprobe.

[Add your music](docs/QUICKSTART.md#use-your-own-music) · [Choose a model](docs/QUICKSTART.md#choose-a-model)

## Models on Hugging Face

We plan to switch Loom’s CLAP and MERT search modes to our [Oboro AI](https://huggingface.co/oboro-ai) models in a future release.

| Search | In v0.7.2 | Planned Oboro model |
| --- | --- | --- |
| Text and audio | [LAION CLAP](https://huggingface.co/laion/clap-htsat-unfused) | [Oboro-CLAP-SBS](https://huggingface.co/oboro-ai/Oboro-CLAP-SBS) offers profiles for general similarity, instrumentation and drum timbre. |
| Audio only | [MERT-v1-95M](https://huggingface.co/m-a-p/MERT-v1-95M) | [Oboro-MERT-SBS](https://huggingface.co/oboro-ai/Oboro-MERT-SBS) lets you search by melody, drum pattern or vocals. |

Loom also supports [Music-CLAP](https://huggingface.co/laion/larger_clap_music) and [MuQ-MuLan](https://huggingface.co/OpenMuQ/MuQ-MuLan-large) for text and audio search. [OPUS-MT](https://huggingface.co/Helsinki-NLP/opus-mt-ru-en) translates Russian descriptions into English locally.

## License

Oboro Loom code is licensed under the [GNU General Public License, version 3 only](LICENSE) (`GPL-3.0-only`). [Model weights, recordings and third-party components](docs/CREDITS.md) have separate terms.
