# oboro-music TUI

Терминальный клиент Music Core на Bun, TypeScript, OpenTUI и Solid. Discovery ищет и ранжирует треки по метаданным, Library показывает локальный каталог и фильтрует его через тот же источник Music Core. Memory, Model, Providers и Settings показывают состояние подключений и настроек. Аудиоанализ, воспроизведение, история прослушиваний и сетевые провайдеры в текущей версии не подключены.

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
| `?` | Показать команды |
| `q`, `Ctrl+C` | Выйти |

Мышью можно переключать вкладки, фокусировать поле поиска, запускать поиск, выбирать треки и прокручивать список.

## Проверка

```sh
bun run typecheck
bun test
```
