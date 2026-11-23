# Терминальный клиент Oboro Loom

CLI и TUI подключают общее ядро проекта. Discovery ищет по описанию, треку или фрагменту; Library показывает свою медиатеку; Memory хранит запросы и лайки. Providers, Models & Modes и Settings управляют источниками, анализатором и профилем.

[Полная документация](../docs/README.md) · [Экраны и условия отображения](../docs/TUI.md) · [Справочник CLI](../docs/CLI.md)

## Первый запуск

Нужны Node.js 22.13+ и Bun 1.3.14+. Сначала выполните `npm ci` в корне, затем из `tui/`:

```sh
bun install --frozen-lockfile
bun src/cli.ts demo
bun src/cli.ts configure --language ru --listenbrainz off --model metadata
bun src/cli.ts
```

Команды создают демо и меняют выбранный каталог/настройки пользовательского профиля. Для TUI нужен интерактивный терминал; основные действия доступны с клавиатуры и мышью. Метаданный поиск не требует Python. Язык переключается в Settings, источники — в Providers.

Команды документации с именем `oboro-loom` можно выполнять как `bun src/cli.ts` из этой папки или `bun tui/src/cli.ts` из корня. Полный перечень: `bun src/cli.ts --help`.

## Основные сценарии

```sh
bun src/cli.ts import /path/to/music --catalog /path/to/catalog.json
bun src/cli.ts library --kind album --json
bun src/cli.ts search ambient --json
bun src/cli.ts search --track demo:tide --depth fast --json
bun src/cli.ts history --json
```

Папочный импорт читает теги через FFprobe. Импорт JSON заменяет целевой каталог; подключение готового JSON через `--catalog` его не импортирует. Пути и последствия операций разобраны в [LIBRARY](../docs/LIBRARY.md) и [CONFIGURATION](../docs/CONFIGURATION.md).

Для акустического поиска сначала установите Python-окружение по [INSTALL](../docs/INSTALL.md), подготовьте модель через `prepare`, проверьте `doctor` и постройте `index`. Поддержка режимов и ограничения — в [MODELS](../docs/MODELS.md). Терминальное воспроизведение использует FFplay либо открывает доступную ссылку; браузерный плеер имеет собственную очередь и интеграции.

## Разработка

Из `tui/`: `bun run typecheck`, `bun run check:architecture`, `bun test`. Из корня: `npm run lint` и `npm run format:check -- src tui/src web`. Изолированная проверка CLI: `node scripts/smoke-install.mjs --audio` из корня. [Все проверки и их предпосылки](../docs/DEVELOPMENT.md)

Компоненты находятся в `src/components`, состояние — в `src/state`, типы — в `src/types`, константы — в `src/constants`. Раскладка использует OpenTUI и токены проекта. [Архитектура и переиспользование](../docs/ARCHITECTURE.md)
