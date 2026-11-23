# Oboro Loom

Oboro Loom находит музыку по описанию, записи и выбранному отрывку. CLI, TUI и веб-клиент используют общую сборку кандидатов и акустическое сравнение.

[Репозиторий](https://github.com/OboroAI/oboro-loom) · [Релизы](https://github.com/OboroAI/oboro-loom/releases)

## Начать с демо

Установите Node.js 22.13 или новее. Выполните команды из корня проекта и откройте адрес, который напечатает сервер.

```sh
npm ci
npm run web
```

В поиске введите `ambient` или откройте медиатеку и включите **Tide**. На чистом профиле доступны три синтезированные записи, плеер, очередь, лайки и история. Локальный веб-сервер запускается на loopback. Для анализа аудио выберите модель после подготовки весов. [Веб Discovery и воспроизведение](docs/WEB.md)

Для терминала установите Bun и зависимости TUI. На чистом профиле эта последовательность создаёт демонстрационную библиотеку, отключает сетевой ListenBrainz и выполняет локальный запрос.

```sh
cd tui
bun install --frozen-lockfile
bun src/cli.ts demo
bun src/cli.ts configure --listenbrainz off
bun src/cli.ts search ambient --json
```

Свою папку можно импортировать командой `bun src/cli.ts import /path/to/music`. Доступны поиск треков, артистов и альбомов, акустический индекс, умная очередь и повтор по истории. Внешние провайдеры поддерживают независимые настройки и частичные результаты. [Установка, контейнер и откат](docs/INSTALL.md) · [CLI и TUI](tui/README.md) · [Провайдеры](docs/PROVIDERS.md)

## Ядро Node.js

```sh
node --input-type=module -e "import { createLocalTracks, createSearch } from 'music-core'; const tracks = createLocalTracks([{ id: 'demo', title: 'Night Air', artist: 'Demo', genre: 'ambient' }]); const { results } = await createSearch({ tracks })({ text: 'ambient' }); console.log(results.map(track => track.title))"
```

Для своей коллекции передайте записи с устойчивыми `id`, полями `artist` и `title` и при наличии `album`, `genre`, `duration` в секундах и `file`. Относительные пути в `file` разрешаются от `root`, по умолчанию от рабочей папки. Для переносимого списка используйте пути вида `audio/track.flac` и задавайте `root` при запуске на каждой машине. Записи с одними метаданными получают `matchType: 'catalog'` и `score: null`.

## Локальный аудиоанализ

Нужны Python 3.12, зависимости из [requirements.txt](worker/requirements.txt), FFmpeg и ffprobe с поддержкой seekable-входа [`fd:`](https://ffmpeg.org/ffmpeg-protocols.html#fd). Анализатор запускается дочерним процессом по первому запросу и обменивается данными с Node.js через stdin/stdout. Аккаунт и токен не требуются.

Для анализа нужны заранее подготовленные файлы выбранной модели. Укажите кэш через `OBORO_MODEL_CACHE` или подготовьте его отдельной командой `worker/local.py --warmup`. Подготовка может скачать публичные веса. Обычный локальный запуск читает только кэш. [Офлайн-режим Transformers](https://huggingface.co/docs/transformers/installation#offline-mode)

На macOS и Linux:

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r worker/requirements.txt
.venv/bin/python -B worker/local.py --warmup clap
```

На Windows (PowerShell):

```powershell
py -3.12 -m venv .venv
.venv/Scripts/python.exe -m pip install -r worker/requirements.txt
.venv/Scripts/python.exe -B worker/local.py --warmup clap
```

Для `music-clap` подготовьте одноимённую модель. Для текстовых запросов на русском дополнительно выполните `--warmup translator`. `--warmup all` подготавливает обе базовые модели, включённые опциональные модели и переводчик.

Сохраните пример как `local-search.mjs` в корне проекта, подставьте свои пути и запустите `node local-search.mjs`.

```js
import { createLocalTracks, createSearch } from 'music-core'
import { createLocalAnalyzer } from 'music-core/local-analyzer'

const tracks = createLocalTracks([
  { id: 'seed', title: 'Night Air', artist: 'A', file: 'audio/seed.wav' },
  { id: 'candidate', title: 'Dawn', artist: 'B', file: 'audio/candidate.flac' },
], { root: './collection' })
const analyzer = createLocalAnalyzer({
  python: process.platform === 'win32' ? './.venv/Scripts/python.exe' : './.venv/bin/python',
})

try {
  const search = createSearch({ tracks, analyzer })
  const { results, warnings } = await search({ referenceId: 'seed', depth: 'fast' })
  console.log(results, warnings)
} finally {
  await analyzer.close()
}
```

Также принимаются `text` или `audio` (`Buffer` или `Uint8Array` до 32 МиБ). Для поиска по части трека задайте `fragment: { startSeconds, endSeconds }`. Поиск проверяет ревизию модели и SHA-256 анализируемых байтов.

`OBORO_PYTHON`, `OBORO_FFMPEG` и `OBORO_FFPROBE` задают исполняемые файлы. По умолчанию они берутся из `PATH`. `OBORO_DEVICE` по умолчанию равен `cpu`, на поддерживаемых Mac можно выбрать `mps`. `OBORO_TORCH_THREADS` задаёт число потоков. Кэш моделей и временная папка по умолчанию находятся в `worker/.cache/huggingface` и `worker/.runtime/audio-tmp`. Для общего расположения укажите абсолютные `OBORO_MODEL_CACHE` и `OBORO_AUDIO_TMP`. В Node.js можно также передать `modelCache` и `audioTmp` относительно рабочей папки.

## Интерфейсы ядра

| Точка подключения | Контракт |
| --- | --- |
| `tracks` | `get(id, { signal })` для `referenceId`, `readAudio(track, { signal })` для получения байтов или `null`, `search(context)` для подбора кандидатов. `createLocalTracks` реализует все три метода. |
| `analyzer` | `embedText(text, model, { signal })`, `embedAudio(bytes, model, { signal })`. Ответ содержит `model`, `modelId`, `revision`, `embeddingVersion`, `dimension` и числовой массив `embedding`. Для аудио также нужны `audioSha256` и `analysis` с длительностью источника, длительностью анализа и сегментами. Можно добавить `health({ signal })` и `makeFragment(bytes, fragment, { signal })`. |
| `providers` | `search({ seed, reference, query, explicitGenre, profile, acoustic, limit, analysisLimit, excludeIdentities, signal })` возвращает `{ tracks, warnings?, providers? }`. `seed` используется для подбора по исходному треку. `reference` позволяет исключить исходную запись и при поиске по фрагменту. По умолчанию используется `tracks`. При явном выборе другого провайдера для его кандидатов можно передать `getCandidateAudio(track, { signal })`. |
| `rank` | `(tracks, { model, preferences, diversity, limit, vectors, signal })` возвращает упорядоченные результаты. По умолчанию работает `rankRecordings` из Discovery. |

Доступны прежние настройки `depth` (`fast`, `balanced`, `deep`), `diversity` (`close`, `balanced`, `explore`), `preferences` (жанр, темп, вокал) и `excludeIdentities` (нормализованные пары исполнитель–трек из `identity()`).

Для сетевого подбора доступны трековые, артистовые и жанровые ветки ListenBrainz. Модуль `music-core/listenbrainz` сохраняет прежний интерфейс. Для совместимости доступны прежний HTTP-клиент `music-core/http-worker`, опция `worker` в `createSearch` и запуск `python worker/worker.py` с `OBORO_WORKER_TOKEN`. Оба адаптера подключаются явно.

`combineProviders({ local, online })` объединяет локальный каталог и сетевого провайдера. При использовании `createLocalTracks` внешние кандидаты сопоставляются со всей локальной коллекцией, включая треки вне текстовой выборки. Совпавшая запись сохраняет локальный ID и позиции из источников в `catalogRanks`. Поля `recordingMbid`, `isrc` и `isrcs` в каталоге помогают сопоставить запись даже при различиях в написании исполнителя или названия. При сбое сетевого источника возвращаются доступные локальные результаты с предупреждением.

## Проверка

```sh
node --test
python -B -m unittest discover -s worker
```

Для Python-тестов используйте интерпретатор из окружения с установленными зависимостями. Тесты не загружают веса. Для проверки запуска дочернего процесса с конкретным интерпретатором задайте `OBORO_PYTHON`.

Для JS и TS установите Biome через `npm ci`. Команда `npm run lint` выводит предупреждения о сложных функциях. Чтобы отформатировать конкретный файл, передайте его путь, например `npm run format -- src/local-tracks.mjs`. Команда `npm run format:check -- <путь>` проверяет форматирование.

Для Python установите Ruff через `uv tool install ruff`. Используйте `ruff format <путь>` для форматирования и `ruff check worker` для линта.

## Происхождение кода

Веб-авторизация Spotify и клиент SDK адаптированы из модулей Studio. В архиве поставляется [текст лицензии исходной базы Studio](licenses/Studio-GPL-3.0.txt). Модули истории и умной очереди адаптируют её пользовательские сценарии. Демозаписи создаются локальным синтезатором. Источники аудиоматериалов, авторство и лицензии сторонних записей указаны в их манифесте.

| В проекте | Исходник и изменения |
| --- | --- |
| `src/search.mjs`, `src/search/`, `src/worker-client.mjs` | Логика в `deploy/discovery.mjs`. Отвязана от прокси, авторизации Navidrome, Subsonic, очереди задач и пользовательского индекса. |
| `src/ranking.mjs`, `src/ranking/` | `deploy/discovery-ranking.mjs`. Косинус, сравнение сегментов, RRF и разнообразие результатов. |
| `src/providers/` | Опциональный адаптер из `deploy/discovery-listenbrainz.mjs` и извлечение жанров из `deploy/discovery-providers.mjs`. Фильтрация и ID кандидатов адаптированы для ListenBrainz. |
| `src/audio.mjs` | Валидация фрагментов, нарезка и звуковая волна из `deploy/discovery.mjs`. |
| `worker/` | `discovery/worker.py`, `audio_features.py`, `text_normalization.py`. CLAP, Music-CLAP, темп, оценка вокала и локальный перевод с русского. Модели загружаются с фиксированных ревизий в режиме `weights_only` из файлов, опубликованных в указанных ревизиях. |

Модули Discovery находились в рабочей копии Studio вне истории Git. В исходном дереве Navidrome на проверенной ревизии этих файлов нет. Просмотр выбранных модулей и внутренних импортов не выявил скопированных исходников Navidrome или сторонних блоков с отдельными уведомлениями. Публичная лицензия на извлечённый код пока не назначена. Перед публикацией нужно подтвердить права на добавления Studio и выбрать лицензию. Лицензия GPL-3.0 относится к исходной базе Navidrome. [Лицензия проверенной ревизии Navidrome](https://github.com/navidrome/navidrome/blob/1b46b9771229ee903d094968337d3e2efcfcbf20/LICENSE)

## Внешние зависимости

| Компонент | Лицензия или условия |
| --- | --- |
| PyTorch, NumPy, SciPy, Transformers, SentencePiece и sacremoses | BSD-3-Clause для первых трёх, Apache-2.0 для Transformers и SentencePiece, MIT для sacremoses. Установленные пакеты могут содержать дополнительные уведомления. Версии в [requirements.txt](worker/requirements.txt). |
| FFmpeg и ffprobe | Внешние программы. Конкретная сборка определяет применимые условия LGPL или GPL. [FFmpeg](https://ffmpeg.org/legal.html) |
| CLAP и Music-CLAP | Apache-2.0 по карточкам зафиксированных ревизий. [CLAP](https://huggingface.co/laion/clap-htsat-unfused/tree/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a), [Music-CLAP](https://huggingface.co/laion/larger_clap_music/tree/a0b4534a14f58e20944452dff00a22a06ce629d1) |
| Переводчик Helsinki-NLP OPUS-MT ru→en | CC BY 4.0 по карточке модели. [Зафиксированная ревизия](https://huggingface.co/Helsinki-NLP/opus-mt-ru-en/tree/fbd6dc73284f95536648512cc21d57f19191961a) |
| ListenBrainz / MusicBrainz | Публичные HTTP API. Адаптер получает метаданные, без входа в аккаунт и без передачи аудио. [Core API](https://listenbrainz.readthedocs.io/en/latest/users/api/core.html), [Metadata API](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html), [лицензии данных](https://musicbrainz.org/doc/MusicBrainz_Database/License) |

## Модели и качество поиска

Базовые модели CLAP и Music-CLAP поддерживают текст и аудио. Опциональные MERT и MERT Mixed сравнивают аудио. Hybrid объединяет позиции CLAP и MERT через RRF. MuQ-MuLan поддерживает текст и аудио с отдельной установкой зависимостей. Для MERT и MuQ используются закреплённые веса CC BY-NC 4.0. MERT загружается локальным классом HuBERT из Transformers. Дистрибутив содержит загрузчик, веса пользователь готовит самостоятельно. [Модели и проверка инференса](docs/MODELS.md)

Совместимость эмбеддингов определяется моделью, ревизией и версией представления. Аудиокэш проверяет SHA-256 фактических байтов. Векторный индекс хранит только локальные записи для выбранной библиотеки. История и оценки хранятся отдельно. Для оценок из Navidrome Studio предусмотрен [импорт старой истории](docs/HISTORY.md). Результаты прогонов и схема ручной оценки 0–3 находятся в [evaluation](evaluation/README.md). Границы проверенного релиз-кандидата перечислены в [заметках о проверках](docs/RELEASE.md).
