# Oboro Loom

Oboro Loom находит музыку по описанию, записи и выбранному отрывку. CLI, TUI и веб используют общее ядро подбора и ранжирования. Доступны локальная библиотека, внешние источники, акустический индекс, история, лайки и умная очередь.

[Полная документация](docs/README.md) · [Репозиторий](https://github.com/OboroAI/oboro-loom) · [Релизы](https://github.com/OboroAI/oboro-loom/releases)

## Быстрый запуск

Нужны Node.js 22.13+ и зависимости из lock-файла. Из корня:

```sh
npm ci
npm run web
```

Откройте напечатанный адрес. Без выбранного каталога и provider-файла локальный сервер создаёт три синтезированные записи. Введите `ambient` или откройте медиатеку и включите **Tide**. Метаданный поиск работает без Python. Для волны/фрагментов нужны FFmpeg и ffprobe, для акустического поиска — подготовленная модель. [Веб-клиент](docs/WEB.md)

Для терминального клиента нужен Bun 1.3.14+. Следующие команды создают демо и сохраняют настройки в пользовательском профиле:

```sh
cd tui
bun install --frozen-lockfile
bun src/cli.ts demo
bun src/cli.ts configure --listenbrainz off --model metadata
bun src/cli.ts search ambient --json
bun src/cli.ts
```

Свою папку подключайте через Settings или `import /path/to/music --catalog /path/to/catalog.json`. Для импорта тегов нужен FFprobe. Если в профиле уже есть библиотека, учитывайте, что `demo` переключает выбранный каталог. Изолированная проверка установки из корня: `node scripts/smoke-install.mjs --audio`.

## Документация

| Тема | Руководство |
| --- | --- |
| Установка, контейнер, обновление и откат | [INSTALL](docs/INSTALL.md) |
| Все экраны, условия видимости и горячие клавиши | [TUI](docs/TUI.md), [WEB](docs/WEB.md) |
| Команды и параметры | [CLI](docs/CLI.md) |
| Алгоритм поиска, формулы, фильтры и ошибки | [SEARCH](docs/SEARCH.md) |
| Каталог, импорт, индекс, источники и модели | [LIBRARY](docs/LIBRARY.md), [PROVIDERS](docs/PROVIDERS.md), [MODELS](docs/MODELS.md) |
| Настройки, данные, история и очередь | [CONFIGURATION](docs/CONFIGURATION.md), [DATA](docs/DATA.md), [HISTORY](docs/HISTORY.md) |
| Ядро, HTTP и протокол анализатора | [API](docs/API.md), [ARCHITECTURE](docs/ARCHITECTURE.md) |
| Разработка, проверки, версия и диагностика | [DEVELOPMENT](docs/DEVELOPMENT.md), [TROUBLESHOOTING](docs/TROUBLESHOOTING.md) |

Единый источник версии — `tui/package.json`, текущая версия `0.6.0`. Документация описывает рабочее дерево на 23 ноября 2026 года; границы проверок указаны в [оглавлении](docs/README.md). Исторические результаты сохранены в [RELEASE](docs/RELEASE.md), [AUDIT](docs/AUDIT.md) и [evaluation](evaluation/README.md).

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
