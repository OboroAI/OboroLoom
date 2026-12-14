<p align="center">
  <img src="assets/oboro-loom.png" alt="Oboro Loom — Music Discovery" width="100%">
</p>

<div align="center">

# Oboro Loom

**Find music by description, a favorite track, or a few seconds of audio.**

`Web player` &nbsp;·&nbsp; `Terminal UI` &nbsp;·&nbsp; `CLI`

[Quick start](#quick-start) · [Terminal guide](docs/QUICKSTART.md) · [Documentation (RU)](docs/README.md) · [Release v0.7.1](https://github.com/OboroAI/OboroLoom/releases/tag/v0.7.1)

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

[Add your music](docs/QUICKSTART.md#use-your-own-music) · [Choose a model](docs/QUICKSTART.md#choose-a-model) · [Credits and licenses](docs/CREDITS.md)
