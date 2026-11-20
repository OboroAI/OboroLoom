# oboro-music TUI

Терминальный клиент Music Core на Bun, TypeScript, OpenTUI и Solid. Discovery ищет треки, Library показывает и фильтрует локальный каталог, Memory хранит запросы текущей сессии. В Providers настраиваются источники Discovery, в Model — режим ранжирования, глубина поиска и окружение для аудиоанализа. Каталог подключается отдельно в Settings.

## Запуск

Нужен Bun 1.3.14 или новее и терминал с поддержкой мыши. В каталоге `tui/` выполните:

```sh
bun install --frozen-lockfile
bun run dev
```

Чтобы запускать `oboro-music` из любой папки на macOS или Linux, добавьте ссылку в каталог из `PATH`. Например, из `tui/`:

```sh
mkdir -p ~/.local/bin
ln -s "$PWD/src/cli.ts" ~/.local/bin/oboro-music
oboro-music --help
```

## Настройка Discovery

Настройки Providers и Model доступны до подключения каталога. Они сохраняются в `$XDG_CONFIG_HOME/oboro-music/discovery.json` или `~/.config/oboro-music/discovery.json` и применяются также к `oboro-music search`.

- В **Providers** клавиша `l` включает ListenBrainz, `t` проверяет соединение. Провайдер получает метаданные из публичного API без аккаунта. Для пробы введите `ambient` или `jazz` в Discovery. Если позже подключить локальный каталог, Discovery ищет в обоих источниках, а Library показывает локальные треки.
- В **Model** клавиши `m`, `c` и `u` выбирают метаданные, CLAP и Music-CLAP. `d` меняет глубину поиска. Через `e` можно указать Python, папку с весами, CPU/MPS, FFmpeg и ffprobe. Пустые поля используют окружение или значения по умолчанию. При наличии `.venv` в проекте её Python подставляется автоматически.
- Для акустического поиска в выбранном Python нужны зависимости из [worker/requirements.txt](../worker/requirements.txt) и FFmpeg с ffprobe. Клавиша `p` загружает веса выбранной модели, `t` в Model загружает веса переводчика для запросов на русском. `v` проверяет загрузку модели и поддержку декодирования. Без локальных треков с полем `file` Discovery использует метаданные.

## Каталог

Все вкладки доступны сразу. В Settings нажмите `c` (Connect catalog), чтобы выбрать готовый JSON. Путь сохраняется между запусками. Нажмите `a` (Add track) в Library или Settings, чтобы ввести трек вручную. `Tab` и `Shift+Tab` переключают поля, `Enter` сохраняет, `Esc` закрывает форму.

Первый трек создаёт каталог по умолчанию в `$XDG_CONFIG_HOME/oboro-music/catalog.json` или `~/.config/oboro-music/catalog.json`. Если каталог уже подключён, новый трек добавляется в него. В Settings действие `d` (Use default) возвращает путь по умолчанию.

При запуске `--catalog` имеет приоритет над `OBORO_MUSIC_CATALOG`, а оба переопределяют сохранённый в TUI путь. Пример JSON:

```json
[
  {
    "id": "night-air",
    "title": "Night Air",
    "artist": "Example Artist",
    "album": "Blue Hour",
    "genre": "ambient",
    "duration": 234
  }
]
```

Поля `id`, `title` и `artist` обязательны. Идентификаторы уникальны. `duration` задаётся в секундах. Если передано поле `file`, относительный путь отсчитывается от каталога с JSON-файлом.

```sh
oboro-music --catalog ./catalog.json
oboro-music status --catalog ./catalog.json
oboro-music search ambient --catalog ./catalog.json --json
```

| Клавиши | Действие |
| --- | --- |
| `1`–`6`, `Tab`, `Shift+Tab` | Выбрать вкладку |
| `/`, `Enter` | Ввести и отправить запрос |
| `↑` / `↓`, `j` / `k`, `PgUp` / `PgDn` | Перейти по трекам |
| `Enter` при выбранном треке | Открыть сведения о треке |
| `Esc` | Выйти из поля, закрыть сведения или отменить поиск |
| `c` в Settings | Подключить JSON-каталог |
| `a` в Library или Settings | Добавить трек |
| `d` в Settings | Вернуться к каталогу по умолчанию |
| `r` в Settings | Перечитать каталог с диска |
| `?` | Показать команды |
| `q`, `Ctrl+C` | Выйти |

Мышью можно переключать вкладки, фокусировать поле поиска, запускать поиск, выбирать треки, прокручивать список и перечитывать каталог в Settings. Перезагрузка сбрасывает результаты и статистику последнего поиска. Введённый текст и история сессии сохраняются.

## Проверка

```sh
bun run typecheck
bun test
```
