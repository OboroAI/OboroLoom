# Oboro Loom in the terminal

[Web demo](../README.md#quick-start) · [CLI reference (RU)](CLI.md) · [Terminal controls (RU)](TUI.md)

Install Node.js 22.13+ and Bun 1.3.14+. Run these commands from the repository root.

```sh
npm ci
cd tui
bun install --frozen-lockfile
```

Run the remaining Bun commands from `tui/`.

## Try the demo

These commands create a three-track library, switch the terminal interface to English and search tags locally. If you have set `OBORO_LOOM_CATALOG`, unset it for this demo. Even an empty value overrides the saved catalog.

**Already using Loom?** `demo` changes your selected catalog and `configure` saves the new settings. To test without changing your profile, run `node scripts/smoke-install.mjs` from the repository root. Add `--audio` to check FFmpeg and ffprobe as well.

```sh
bun src/cli.ts demo
bun src/cli.ts configure --language en --listenbrainz off --model metadata
bun src/cli.ts search ambient --json
bun src/cli.ts
```

The search returns **Tide** and **Inlet**. The last command opens the interactive terminal. Use **Discovery** to search, **Library** to browse, and **Memory** to revisit searches and favorites. Press `?` for keyboard shortcuts. The terminal may contact providers during startup checks even when online search is off.

## Use your own music

Install ffprobe with `fd` input support to read audio tags. In **Library**, press `i` to import a folder, or replace the paths below with your music folder and a new catalog file.

```sh
bun src/cli.ts import /path/to/music --catalog /path/to/catalog.json
bun src/cli.ts library --catalog /path/to/catalog.json --json
bun src/cli.ts --catalog /path/to/catalog.json
```

The JSON catalog points to the original files. The `--catalog` flag applies to one command. Repeat it for each search or indexing command, or save your selection in **Settings**.

Reimporting a folder removes entries for files that disappeared from that folder. Importing a JSON file replaces the destination catalog.

To use the same catalog in the web player, run `npm run web -- /path/to/catalog.json` from the repository root. The web player keeps its own settings and history. See [library formats (RU)](LIBRARY.md) and [storage (RU)](DATA.md).

## Search by sound

Install Python 3.12 and a build of FFmpeg and ffprobe that supports the `fd` input protocol. If your default Python differs, set `OBORO_PYTHON` to the absolute path of the Python 3.12 executable.

With the demo catalog selected, download CLAP, verify the model, build an index and search by clip. In the terminal UI, the download button beside CLAP in **Models & Modes** handles installation.

```sh
bun src/cli.ts prepare clap
bun src/cli.ts doctor --model clap
bun src/cli.ts index --model clap --progress
bun src/cli.ts search --track demo:tide --start 0:03 --end 0:07 --model clap
```

The index lets Loom reuse audio embeddings across searches. You can skip the indexing step for this small demo. The last command compares four seconds of **Tide** with the other two tracks. In our CLAP run, **Inlet** ranked first, followed by **Relay**.

For your own music, get a track ID with `bun src/cli.ts library --json` and choose an interval within the recording. Omit both time flags to let Loom sample the track automatically. For Russian descriptions, also run `bun src/cli.ts prepare translator`.

## Choose a model

| Mode | Input | How it works |
| --- | --- | --- |
| Metadata | Text or track | Matches catalog and provider metadata without a Python worker. |
| CLAP, Music-CLAP | Text, track or clip | Compares descriptions and recordings in a shared embedding space. |
| MERT, MERT Mixed | Track or clip | Compares audio using the last layer or a mix of three layers. |
| Hybrid | Track or clip | Combines CLAP and MERT rankings with reciprocal rank fusion. |
| MuQ-MuLan | Text, track or clip | Uses a separate [Python environment](../worker/requirements-muq.txt). |

Both MERT modes, Hybrid and MuQ are experimental. The [model guide (RU)](MODELS.md) lists pinned revisions, licenses and inference checks. The source archive includes the loaders. Loom downloads weights separately from pinned revisions.

The index covers local tracks in the selected library. Loom checks the model, revision and embedding version before comparing vectors and hashes audio bytes with SHA-256 for cache reuse. It stores history and ratings separately. See [importing Studio history (RU)](HISTORY.md) and [search quality measurements](../evaluation/README.md) for the manual 0–3 rating scale and earlier results.
