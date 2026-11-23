# Справочник CLI

[Справочник](README.md) · [Установка](INSTALL.md) · [Терминальный интерфейс](TUI.md)

В примерах команды выполняются из каталога `tui/` после `bun install --frozen-lockfile`. Надёжная форма запуска из исходников — `bun src/cli.ts <команда>`. Имя `oboro-loom` доступно, если исполняемый файл пакета отдельно подключён в `PATH`; установка зависимостей сама по себе не означает глобальную установку команды.

Без команды открывается TUI. Ему нужны интерактивные stdin/stdout; `--json` и позиционные аргументы для `tui` отклоняются. `--help`/`-h`, команда `help` и `--version`/`-v` обрабатываются до загрузки профиля.

## Команды

| Команда | Назначение, аргументы и результат | Запись данных |
| --- | --- | --- |
| `tui` | Открыть интерактивный клиент; поддерживает `--catalog` | Дальнейшие действия пользователя |
| `status` | Состояние ядра, каталога, локальное число треков, путь и ошибка. Это не проверка моделей или внешних аккаунтов | Сервисы могут подготовить каталоги состояния |
| `search [описание]` | Discovery по описанию или `--track <id>`; выдача и предупреждения | История и кэш |
| `library [слова]` | Фильтр библиотеки, `--kind track`, `album` или `artist`; пустой запрос показывает доступную коллекцию | Производные индексы при необходимости |
| `import <папка-или-json>` | Импорт в текущий каталог; `--catalog` выбирает назначение. Выводит `catalog`, `tracks`, `added`, `updated`, `removed`, `warnings` | Каталог и служебная блокировка |
| `demo` | Создать/повторно подключить синтезированную библиотеку из трёх треков | Демо в профиле, сохранённый путь каталога |
| `index` | Построить локальный индекс модели; `--model`, `--progress`. `metadata` и `hybrid` не индексируются как единая модель | SQLite-индекс и кэш |
| `history` | Сохранённые запросы текущего каталога | Нет целевой записи |
| `likes` | Сохранённые лайки со снимками трека и запроса | Нет целевой записи |
| `rate <search-id> <track-id> <оценка>` | Оценить показанный результат: `like`, `dislike`, `known`; `remove` снимает оценку | История |
| `replay <search-id>` | Повторить сохранённые параметры запроса. Новые флаги поиска не заменяют сохранённый запрос | Новая запись истории и кэш |
| `queue --track <id>` | Подобрать продолжение; повторяемый `--queued <id>` исключает уже добавленные треки. Сам CLI не начинает воспроизведение | Поиск для очереди сохраняется в истории |
| `path <from-id> <to-id>` | Звуковой маршрут; `--steps` по умолчанию 4, `--model` либо сохранённая модель. Для локальных записей требуется соответствующий индекс; Navidrome использует серверный маршрут | Сетевые запросы/чтение индекса |
| `details --track <id>` | Обогащение записи из локального списка или сохранённых результатов; неизвестный ID — ошибка | Сетевой кэш в памяти |
| `provider <id>` | Проверить включённый и настроенный источник, либо `local` | Сетевой запрос; не включает источник |
| `configure` | Сохранить указанные настройки; без параметров также пересохраняет текущую конфигурацию и выводит её | `discovery.json` |
| `doctor` | В `metadata` сообщает готовность метаданных; для аудиомодели проверяет декодер и выполняет контрольный инференс | Чтение подготовленных весов |
| `prepare <модель>` или `prepare translator` | Подготовить веса с возможной сетевой загрузкой. `hybrid` готовит MERT и CLAP; `metadata` отклоняется. `all` есть у Python warmup, но отсутствует в этом CLI | Кэш моделей |

Полный диспетчер: [cli-actions](../tui/src/cli-actions.ts); аргументы и help: [constants/cli](../tui/src/constants/cli.ts).

## Общие флаги и вывод

| Флаг | Контракт |
| --- | --- |
| `--catalog <file>` | Путь каталога для текущего запуска. Перекрывает окружение и сохранённый путь; сам по себе не меняет сохранённый выбор и не изолирует профиль |
| `--json` | JSON в stdout; у поиска — весь ответ, у остальных команд — возвращаемое значение. Строки также кодируются JSON-строкой |
| `--progress` | У `search`, `replay`, `index` выводит стадии и счётчики в stderr |
| `--help`, `-h` | Общая справка |
| `--version`, `-v` | Версия из `tui/package.json` |

Без `--json` поиск печатает `название — исполнитель [id]`; нормализованный текст и предупреждения идут в stderr. Остальные объектные результаты печатаются форматированным JSON. Ошибка выводится как `oboro-loom: <сообщение>` и даёт код выхода 1. `status` также даёт 1 при ошибке каталога. SIGINT отменяет активную CLI-операцию; анализаторы закрываются в `finally`.

Парсер знает общий набор флагов, но применяет их конкретный обработчик: например, `--providers-file` используется командой `configure`, а не как временный override для `search`. Не считать любой распознанный флаг универсальным. Исходники: [cli](../tui/src/cli.ts), [output](../tui/src/cli/output.ts).

## Флаги поиска

| Флаг | Значения и взаимодействие |
| --- | --- |
| `--track <id>` | ID библиотечного референса; не сочетается с позиционным описанием |
| `--start`, `--end` | Обе границы фрагмента и `--track` обязательны; секунды или `MM:SS`, длина 1–120 секунд |
| `--model` | `metadata`, `clap`, `music-clap`, `mert`, `mert-mixed`, `muq`, `hybrid`; default из настроек |
| `--depth` | `fast`, `balanced`, `deep`; default из настроек |
| `--diversity` | `close`, `balanced`, `explore`; default ядра `balanced` |
| `--genre`, `--mood`, `--instrument` | Текстовые предпочтения; могут образовать описание даже без позиционного текста |
| `--tempo` | `slow`, `moderate`, `fast` |
| `--vocals` | `vocals` или `instrumental` |
| `--instrumental` | Выбирает `instrumental`, имеет приоритет над `--vocals` |
| `--hide-seen` | Исключить виденное за 30 дней; при отсутствии используется сохранённая настройка |
| `--hide-known` | Исключить `known`; при отсутствии используется сохранённая настройка |
| `--hide-library` | Внешние открытия; применяется при доступном внешнем Discovery |
| `--exclude <identity>` | Повторяемое исключение по ключу идентификации; не обязательно совпадает с отображаемым ID записи |

MERT/MERT Mixed/Hybrid требуют трек. Фрагмент требует аудиомодель. Выбранная модель, доступность аудио и `hideLibrary` нормализуются адаптером; подробные правила — [SEARCH](SEARCH.md).

```sh
bun src/cli.ts search 'ambient piano' --depth fast --json
bun src/cli.ts search --genre jazz --mood calm --diversity explore
bun src/cli.ts search --track seed --start 0:10 --end 0:25 --model clap --progress
bun src/cli.ts library 'Miles' --kind artist --json
bun src/cli.ts index --model clap --progress
bun src/cli.ts queue --track seed --queued already-queued --json
```

`seed` и `already-queued` здесь — заменяемые ID своей библиотеки. Для просмотра настоящих ID используйте `library --json`. Данные демо не гарантируют наличие таких ID.

## Настройки и обслуживание

`configure` принимает `--language ru|en`, `--listenbrainz on|off`, `--providers-file <path>`, `--model`, `--device cpu|mps`, `--depth`. Пустое значение `--providers-file ''` удаляет сохранённый override: дальше применяется окружение или стандартный файл. Выбранный непустой файл проверяется до сохранения.

```sh
bun src/cli.ts configure --language ru --listenbrainz off --model metadata
bun src/cli.ts configure --providers-file /path/to/providers.json
bun src/cli.ts provider listenbrainz
bun src/cli.ts doctor --model clap --json
bun src/cli.ts prepare clap
bun src/cli.ts prepare translator
bun src/cli.ts history --json
bun src/cli.ts replay SEARCH_ID --json
bun src/cli.ts rate SEARCH_ID TRACK_ID like
```

Проверка `provider listenbrainz` после отключения источника вернёт ошибку. TUI позволяет отдельно проверить настроенный отключённый источник; это осознанное различие интерфейсов. Поля Python/FFmpeg/кэша редактируются в Models & Modes или в конфигурационном файле, отдельных CLI-флагов для них нет.

Источники: [settings](../tui/src/cli/settings.ts), [audio-setup](../tui/src/audio-setup.ts). Приоритеты — [CONFIGURATION](CONFIGURATION.md), импорт — [LIBRARY](LIBRARY.md), история — [HISTORY](HISTORY.md).

## Безопасный проверочный запуск

`demo`, `configure`, импорт и поиск могут записывать постоянные данные. Один `--catalog` не защищает пользовательские настройки. Для полностью автономной проверки из корня используйте `node scripts/smoke-install.mjs`: он сам создаёт и удаляет временный профиль. При ручной проверке задайте отдельный `XDG_CONFIG_HOME`, контролируйте `OBORO_LOOM_CATALOG` и `OBORO_PROVIDERS_FILE`, затем отключите сетевые источники в тестовом профиле.

Проверки: [discovery-workflow](../tui/test/discovery-workflow.test.tsx), [catalog-settings](../tui/test/catalog-settings.test.tsx), [navidrome-library](../tui/test/navidrome-library.test.tsx), [smoke-install](../scripts/smoke-install.mjs). Наличие теста означает покрытие указанного контракта, а актуальные результаты запусков собраны в [DEVELOPMENT](DEVELOPMENT.md).
