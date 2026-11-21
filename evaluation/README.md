# Discovery evaluation

Run from the repository root with Node 22.13+ and FFmpeg. The capture uses generated four-second tones and a deterministic three-frequency DSP analyzer. The corpus exercises metadata search, a text query with acoustic candidates, a track and an actual FFmpeg fragment. It measures pipeline calls and wall time on a fixed input. CLAP/MERT relevance needs separate listening judgments on music.

```sh
node evaluation/capture.mjs > /tmp/oboro-run.json
node evaluation/compare.mjs evaluation/baseline-1ee1dd5.json /tmp/oboro-run.json
node evaluation/library-benchmark.mjs
bun evaluation/library-benchmark.mjs
```

The `cold` pass starts with an empty cache and shares it across the four queries. The `repeat` pass repeats them in order. The baseline was captured before cache integration on commit `1ee1dd5`. The checked-in second run uses persistent vectors. Each JSON retains ranked recording IDs, artist, album, acoustic coverage, model-call counts and elapsed milliseconds. Timings vary by machine and FFmpeg startup.

For listening tests, capture both systems’ ranked lists and assess the union of recording IDs per query blind to model and rank. Save integer grades 0 (unrelated), 1 (weak), 2 (relevant), 3 (strong). Pass a JSON file such as `{"text":{"complete":false,"grades":{"low":3}}}` as the third argument of `compare.mjs`. Mark a pool complete after assessing every candidate. Missing labels and missing rankings yield unknown relevance. Recall and ideal DCG use the common pool. Precision uses K even for short rankings. The report includes the contributing paired query IDs for each metric.

On the 20,000-row synthetic library, scanning all metadata took 29.5 ms per repeated query on Node and 17.2 ms on Bun. The lazy in-memory SQLite FTS5 index with BM25 ranking took 1.8 and 2.0 ms respectively on the same host. Directory imports keep JSON as their portable source of truth. Indexes are derived from the current catalog. Vector retrieval uses exact cosine within a single model revision before detailed segment comparison on the shortlist.

The second pair, `clap-baseline.json` and `clap-cached.json`, was measured offline on CPU with the pinned CLAP and Russian translator. The catalog contains the same three generated demo recordings in both runs. The original search code came from `1ee1dd5`. Both runs used the same Python runtime. Rankings matched on all five repeated queries. English and Russian descriptions fell from 27 calls each to 1 each, the full reference and fragment from 26 to zero. See the JSON for individual latencies.

```sh
OBORO_PYTHON=./.venv/bin/python OBORO_DEVICE=cpu node evaluation/capture-model.mjs > /tmp/oboro-clap.json
node evaluation/compare.mjs evaluation/clap-baseline.json /tmp/oboro-clap.json
```

The large-source check used generated CBR MP3 (36,001,965 bytes) and FLAC (66,650,314 bytes). Both produced 5,760,044 bytes of distributed 48 kHz PCM in WAV format and a separate 192,044-byte WAV for a two-second fragment near the end of the original recording. A regression test covers these contracts using a sparse 35-minute file.
