# Oboro Music

Локальное ядро музыкального поиска. Node.js собирает кандидатов и ранжирует их, а отдельный Python worker получает эмбеддинги CLAP из текста и аудио. Для акустического сравнения приложение передаёт аудиобайты, на анализ которых у него есть права. ListenBrainz предоставляет кандидатов по тегам и MusicBrainz ID исполнителя.

## Запуск

Нужны Node.js 22+, Python 3.12 и FFmpeg с `ffprobe` и поддержкой протокола [`fd:`](https://ffmpeg.org/ffmpeg-protocols.html#fd). Проверено с FFmpeg 8.0. У Node-части нет зависимостей из npm.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r worker/requirements.txt
export OBORO_WORKER_TOKEN="$(.venv/bin/python -c 'import secrets; print(secrets.token_urlsafe(32))')"
.venv/bin/python worker/worker.py
```

Worker слушает на `localhost:8765`. Node-клиент и worker используют одну переменную `OBORO_WORKER_TOKEN`. При необходимости порт задаётся через `OBORO_WORKER_PORT`, устройство через `OBORO_DEVICE` (`cpu` по умолчанию, также доступен `mps`). Модели загружаются при первом обращении к ним. Кэш и временная область по умолчанию находятся в `worker/.cache/` и `worker/.runtime/`. Их можно вынести через `OBORO_MODEL_CACHE` и `OBORO_AUDIO_TMP`, указав абсолютные пути.

## Использование

Запустите Node.js из корня проекта с тем же `OBORO_WORKER_TOKEN`, который получил worker.

```js
import { createSearch } from './src/search.mjs'
import { createDiscoveryProviders } from './src/providers/index.mjs'
import { createWorkerClient } from './src/worker-client.mjs'

const search = createSearch({
  worker: createWorkerClient(),
  providers: createDiscoveryProviders(),
})

const { results, warnings } = await search({
  text: 'Атмосферная инструментальная музыка',
  catalogQuery: 'ambient',
  depth: 'fast',
})
console.log(results, warnings)
```

В этом примере поиск отправляет в ListenBrainz жанровый тег. Для поиска по аудио передайте `audio` вместо `text` в виде `Buffer` или `Uint8Array`, при необходимости с `reference` (метаданные образца) и `fragment: { startSeconds, endSeconds }`. Для акустического сравнения задайте `getCandidateAudio(track, { signal })` при создании поиска. Функция возвращает аудиобайты кандидата либо `null`. Результат с одними метаданными получает `matchType: 'catalog'` и `score: null`. Провайдер ListenBrainz отдаёт до 96 кандидатов за поиск.

Параметры ранжирования включают `depth` (`fast`, `balanced`, `deep`), `diversity` (`close`, `balanced`, `explore`), `preferences` (жанр, темп, вокал) и `excludeIdentities` (нормализованные пары исполнитель–трек из `identity()`). Акустический поиск проверяет ревизию модели и SHA-256 переданного аудио. Ядро держит эмбеддинги и результаты поиска в памяти на время запроса.

```sh
node --test test/*.test.mjs
.venv/bin/python -B -m unittest discover -s worker
```

## Происхождение кода

| В проекте | Исходник и изменения |
| --- | --- |
| `src/search.mjs`, `src/worker-client.mjs` | Логика в `deploy/discovery.mjs`. Отвязана от прокси, авторизации Navidrome, Subsonic, очереди задач и пользовательского индекса. |
| `src/ranking.mjs` | `deploy/discovery-ranking.mjs`. Косинус, сравнение сегментов, RRF и разнообразие результатов. |
| `src/providers/` | Прямой адаптер из `deploy/discovery-listenbrainz.mjs` и извлечение жанров из `deploy/discovery-providers.mjs`. Фильтрация и ID кандидатов адаптированы для ListenBrainz. |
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

## Что требует переработки

- Нужен источник аудиокандидатов, разрешающий акустический анализ. В исходном смешанном адаптере загрузка Deezer-превью участвовала в вычислении эмбеддингов. Условия Deezer запрещают такое использование контента. Интеграция Last.fm зависела от сопоставления с Deezer. Для неё нужен отдельный адаптер метаданных и проверка условий API. [Deezer Developer Terms](https://developers.deezer.com/termsofuse)
- Каталожные ссылки Spotify и playback/OAuth остались в исходном проекте. Независимый модуль ссылок потребует проверки правил API для выбранного сценария. [Spotify Developer Policy](https://developer.spotify.com/policy)
- MERT, MERT Mixed, MuQ и смешанный CLAP/MERT-поиск остались в исходном проекте. У закреплённых весов MERT и MuQ-MuLan указана CC BY-NC 4.0, а исходный загрузчик MERT исполнял код из репозитория модели. Для возвращения этих режимов нужны проверенный загрузчик и модель с подходящей лицензией. [MERT](https://huggingface.co/m-a-p/MERT-v1-95M/tree/12af15fef9d0ac838c3f475bfbbf26d2060dd4f5), [MuQ](https://huggingface.co/OpenMuQ/MuQ-MuLan-large/tree/2e01c796b71dca71b45251384c04cd7b237c9020)
