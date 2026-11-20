# oboro-music TUI

Терминальный клиент Music Core на Bun, TypeScript, OpenTUI и Solid. Discovery ищет и ранжирует треки по метаданным, Library показывает и фильтрует локальный каталог. Memory показывает последние запросы Discovery за текущую сессию. Model показывает режим и статистику последнего поиска, Providers — состояние каталога и использованные источники. В Settings видны версия клиента, путь к каталогу и способ, которым он задан.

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

## Каталог

По умолчанию клиент читает `$XDG_CONFIG_HOME/oboro-music/catalog.json` или `~/.config/oboro-music/catalog.json`. Другой файл можно указать через `--catalog` или `OBORO_MUSIC_CATALOG`. Пример JSON:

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
| `r` в Settings | Перечитать каталог с диска |
| `?` | Показать команды |
| `q`, `Ctrl+C` | Выйти |

Мышью можно переключать вкладки, фокусировать поле поиска, запускать поиск, выбирать треки, прокручивать список и перечитывать каталог в Settings. Перезагрузка сбрасывает результаты и статистику последнего поиска. Введённый текст и история сессии сохраняются.

## Проверка

```sh
bun run typecheck
bun test
```
