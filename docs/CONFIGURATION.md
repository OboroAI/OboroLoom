# Настройки и переменные окружения

[Справочник](README.md) · [Форматы и хранение](DATA.md) · [Источники](PROVIDERS.md)

CLI/TUI и веб используют общее ядро, но разные профили и правила конфигурации. Веб не читает `discovery.json` терминального клиента. Переменные среды читаются процессом при запуске/создании сервиса; изменение окружения в другом терминале не обновляет уже работающий процесс.

## Приоритеты CLI/TUI

| Параметр | Порядок выбора, от высшего приоритета |
| --- | --- |
| Каталог | `--catalog` → `OBORO_LOOM_CATALOG` → файл `catalog-path` → стандартный `catalog.json` |
| Корень настроек | `$XDG_CONFIG_HOME/oboro-loom`, иначе `~/.config/oboro-loom` |
| Файл источников | Сохранённый `providerFile` → `OBORO_PROVIDERS_FILE` → `providers.json` в профиле |
| ListenBrainz | `listenBrainz` из настроек TUI перекрывает `listenbrainz` в файле источников |
| Модель, глубина, hideSeen/hideKnown/hideLibrary | Явный параметр запроса → сохранённая настройка; затем нормализация применимости клиентом |
| Python | Сохранённый `python` → `OBORO_PYTHON` → существующий `.venv` проекта → `python3` (`python` на Windows) |
| Кэш моделей | Сохранённый `modelCache` → `OBORO_MODEL_CACHE` → `worker/.cache/huggingface` |
| Устройство | Сохранённый `device` → `OBORO_DEVICE` → `cpu` |
| FFmpeg/ffprobe анализатора | Сохранённые поля → соответствующие `OBORO_*` → исполняемые файлы из PATH |

В отличие от каталога, для файла провайдеров **сохранённое значение выше окружения**. Отсутствующий стандартный `providers.json` допустим и означает `{}`; отсутствующий явно заданный файл — ошибка. При ошибке провайдеров терминальный адаптер сохраняет сообщение и создаёт базовую suite с настройкой ListenBrainz. Ошибка JSON настроек Discovery возвращает defaults и сообщение; файл автоматически не исправляется.

Пути аргументов и окружения разрешаются от текущей рабочей папки. Вводимые через формы пути поддерживают `~/`. Относительный `openAudio.manifest` разрешается от файла провайдеров. Изменения через формы/`configure` сохраняют данные и создают новый экземпляр ядра. Ручные изменения файлов надёжно применять перезапуском: Reload каталога переиспользует уже загруженные Discovery-настройки.

Источники: [core](../tui/src/core.ts), [catalog-files](../tui/src/catalog-files.ts), [provider-settings](../tui/src/provider-settings.ts), [discovery-settings](../tui/src/discovery-settings.ts), [audioRuntime](../tui/src/audio-setup.ts).

## `discovery.json`

| Поле | Тип, допустимые значения | Default и применение |
| --- | --- | --- |
| `listenBrainz` | boolean | `true`; анонимный внешний подбор |
| `model` | metadata/clap/music-clap/mert/mert-mixed/muq/hybrid | `metadata` |
| `depth` | fast/balanced/deep | `balanced` |
| `language` | en/ru | Отсутствие означает английские подписи |
| `hideSeen` | boolean | Отсутствие/значение кроме `true` означает false |
| `hideKnown` | boolean | Аналогично; исключает known |
| `hideLibrary` | boolean | Аналогично; нормализуется по доступности внешнего Discovery |
| `providerFile` | string | Отсутствие возвращает окружение/стандартный файл |
| `python`, `modelCache`, `ffmpeg`, `ffprobe` | string | Отсутствие использует runtime fallback |
| `device` | cpu/mps | Отсутствие использует runtime fallback |

```json
{
  "language": "ru",
  "listenBrainz": false,
  "model": "metadata",
  "depth": "balanced",
  "hideSeen": false,
  "hideKnown": false,
  "hideLibrary": false
}
```

Форма Audio runtime в Models & Modes меняет Python-runtime анализатора. Импорт папок, подготовка крупных локальных файлов и части веб-аудио вызывают FFmpeg/ffprobe непосредственно из Node и читают `OBORO_FFMPEG`/`OBORO_FFPROBE` процесса. Если бинарники вне PATH, задайте окружение также для этих операций; одно сохранённое поле Audio runtime не является глобальной настройкой всех вызовов FFmpeg.

## Приоритеты веба

Локальный запуск `npm run web -- /path/to/catalog.json` использует каталог из `OBORO_LOOM_CATALOG`, если переменная непустая, иначе позиционный путь. `OBORO_PROVIDERS_FILE` выбирает файл источников. Без users, каталога и providerFile сервер при первом запросе контекста создаёт демо. Наличие одного providerFile позволяет работать без локального каталога и подавляет создание демо.

В многопользовательском режиме `users[owner]` задаёт собственные `catalog`/`providerFile`; общий каталог запуска не служит автоматическим fallback пользователя. Контексты создаются лениво и кэшируются. После ручного изменения профилей или провайдеров перезапустите сервер.

Файл пользователей:

```json
{
  "listener": {
    "password": "replace-with-a-personal-random-password",
    "catalog": "/library/catalog.json",
    "providerFile": "/etc/oboro/listener-providers.json"
  }
}
```

Каждому пользователю требуется пароль не короче 16 символов и хотя бы `catalog` или `providerFile`. Для любого режима за пределами простого loopback без users/origin нужны users и точный HTTPS-origin без пути и завершающего `/`. Прокси должен сохранять Host. Приложение само TLS не завершает.

Источники: [startWeb](../web/server.mjs), [validateHost/requireOwner](../web/server/access.mjs), [createContext](../web/server/context.mjs).

## Переменные приложения

| Переменная | Default | Назначение и границы |
| --- | --- | --- |
| `XDG_CONFIG_HOME` | `~/.config` | Корень профиля CLI/TUI; не выбирает состояние веба |
| `OBORO_LOOM_CATALOG` | По правилам клиента | Путь JSON; приоритеты CLI и веба описаны выше |
| `OBORO_PROVIDERS_FILE` | По правилам клиента | Путь JSON внешних источников |
| `OBORO_PYTHON` | `python3`/`python` у прямого адаптера | Исполняемый Python; TUI дополнительно ищет проектный `.venv` |
| `OBORO_FFMPEG` | `ffmpeg` | Декодер; должен поддерживать используемый seekable-протокол `fd:` |
| `OBORO_FFPROBE` | `ffprobe` | Метаданные и проверка аудио |
| `OBORO_FFPLAY` | `ffplay` | Только воспроизведение TUI |
| `OBORO_MODEL_CACHE` | `worker/.cache/huggingface` | Веса Python; прямой Python требует абсолютный путь. Node-адаптер нормализует переданный modelCache |
| `OBORO_AUDIO_TMP` | `worker/.runtime/audio-tmp` | Временное декодирование; Python требует абсолютный путь |
| `OBORO_DEVICE` | `cpu` | Только `cpu` или `mps`; CUDA данным Config не поддерживается |
| `OBORO_TORCH_THREADS` | `4` | Целое от 1 до 32 |
| `OBORO_ENABLE_MERT` | Выключено | Только строка `1` включает MERT/MERT Mixed; нужна для Hybrid. TUI выставляет при выборе этих моделей |
| `OBORO_ENABLE_MUQ` | Выключено | Только `1` включает MuQ; TUI выставляет при выборе MuQ |
| `OBORO_EMBEDDING_CACHE` | `$XDG_CACHE_HOME/oboro-loom/embeddings-v1` | Default прямого ядра; адаптеры TUI/веба передают свои каталоги и перекрывают его |
| `XDG_CACHE_HOME` | `~/.cache` | Используется только указанным default кэша эмбеддингов |
| `OBORO_WEB_HOST` | `127.0.0.1` | Адрес HTTP listener |
| `OBORO_WEB_PORT` | `8787` | Порт веба |
| `OBORO_WEB_ORIGIN` | Вычисленный локальный HTTP-origin | Публичный HTTPS-origin при self-hosted запуске |
| `OBORO_WEB_USERS` | Не задана | Путь JSON пользователей; без файла локальный owner=`local` |
| `OBORO_STATE_DIR` | `~/.oboro-loom` | Постоянное состояние веба |
| `OBORO_WEB_AUDIO` | Включено | Только `0` отключает создание анализатора; обычное воспроизведение остаётся |
| `OBORO_WEB_DEVICES` | Выключено | Только `1` включает мост устройств |
| `OBORO_SPOTIFY_CLIENT_ID` | Пусто | Серверное OAuth-приложение Web Playback; отдельно от Spotify catalog-links в providers.json |
| `OBORO_SPOTIFY_CLIENT_SECRET` | Пусто | Секрет того же приложения; участвует также в ключе шифрования refresh-токенов |
| `OBORO_WORKER_PORT` | `8765` | HTTP-воркер и default адрес его JS-клиента |
| `OBORO_WORKER_TOKEN` | Обязателен для HTTP | Минимум 24 печатных ASCII-символа без пробелов; локальному stdin/stdout-анализатору не нужен |
| `OBORO_CHROME` | Не задана | Путь браузера только для интеграционных тестов; без него браузерные тесты пропускаются |

Подтверждение: [локальный адаптер](../src/local-analyzer.mjs), [Python Config](../worker/oboro_worker/types/config.py), [HttpConfig](../worker/oboro_worker/types/http_config.py), [storage constants](../src/constants/storage.mjs), [веб entrypoint](../web/server.mjs), [playback](../tui/src/playback.ts), [тестовый Chromium](../test-support/chromium.mjs).

## Офлайн-режим и служебные настройки

Переключатели провайдеров исключают их из поиска, но TUI отдельно запускает диагностику ListenBrainz, Deezer и Open audio, включая отключённые источники. Глобального запрета этих стартовых проб в текущих настройках нет. Для одноразового CLI-поиска они не запускаются. Флажок веб-сетевого поиска также не отключает подключённую библиотеку Navidrome. [Условия TUI](TUI.md#providers)

`worker/local.py` запускается с `offline=True`, а `--warmup` разрешает подготовку весов. Совместимый HTTP-воркер создаёт `HttpConfig` с **`offline=False`**: его нельзя описывать как гарантированно офлайн только по сходству с локальным адаптером. Для ограниченного запуска также используется `HF_HUB_OFFLINE=1`; подготовку зависимостей и весов выполняют заранее.

При инициализации runtime устанавливает `HF_HOME`, `HF_HUB_CACHE`, `HF_MODULES_CACHE` от выбранного кэша, отключает telemetry/implicit token и параллелизм tokenizers. Веса загружаются по закреплённым ревизиям. Источник — [ModelRuntime](../worker/oboro_worker/model_runtime.py).

Контейнерные defaults отличаются от запуска из исходников: `web` слушает `0.0.0.0`, ожидает `/etc/oboro/users.json`, хранит данные в `/var/lib/oboro`, аудиоанализ выключен. `audio` включает анализ, задаёт `python`, `/var/lib/oboro/models` и `/var/lib/oboro/audio-tmp`. Точные значения — [Dockerfile](../Dockerfile).

Формат providers.json и полей интеграций описан в [PROVIDERS](PROVIDERS.md); хранения секретов и восстановления — в [DATA](DATA.md). Defaults являются свойствами текущего кода, а не рекомендацией использовать один профиль для всех клиентов.
