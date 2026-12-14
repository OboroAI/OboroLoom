# Данные, хранение и совместимость

[Справочник](README.md) · [Настройки](CONFIGURATION.md) · [История](HISTORY.md) · [Библиотека](LIBRARY.md)

Ниже `config` означает `$XDG_CONFIG_HOME/oboro-loom` или `~/.config/oboro-loom`, `state` — `OBORO_STATE_DIR` или `~/.oboro-loom`, `hash(x)` — SHA-256 UTF-8-строки. Каталог музыки и файлы аудио могут находиться вне этих директорий.

## Карта хранилищ

| Данные | CLI/TUI | Веб |
| --- | --- | --- |
| Путь каталога | `config/catalog-path`, текст | Поле профиля users или параметр запуска |
| Каталог по умолчанию | `config/catalog.json` | Локальное демо в state, если не заданы каталог/провайдеры/users |
| Настройки | `config/discovery.json` | Окружение и users JSON |
| Источники | Активный providers.json по приоритетам | `providerFile` владельца/локального запуска |
| История | `config/history/hash(hash(absoluteCatalogPath))/history.sqlite` | `state/history/hash(owner)/history.sqlite` |
| Индекс | `config/index/hash(absoluteCatalogPath)/vectors-v1.sqlite` | `state/hash(owner)/index/hash(absoluteCatalogPath или owner)/vectors-v1.sqlite` |
| Эмбеддинги | `config/embeddings/*.json` | `state/hash(owner)/embeddings/*.json` |
| Демо | `config/demo/library-*/`, указатель `demo-library` | `state/demo-v1/catalog.json` и аудио рядом |
| Аккаунты скробблинга | Не используются TUI | `state/hash(owner)/listen-accounts-v1.sqlite` |
| Очередь скробблов | Не используется TUI | `state/hash(owner)/scrobbles.sqlite` |
| Spotify refresh credentials | Не относятся к catalog-links TUI | `state/spotify-playback/<key>.json`, key привязан к owner/browser |
| Очередь плеера, громкость, позиция | Очередь только в памяти TUI | localStorage браузера с областью owner |
| Активные HTTP-задания | Не используются | Только память серверного процесса |

Двойной хеш в пути истории TUI получается потому, что адаптер передаёт хеш пути как owner, а `ownerDirectory` хеширует owner повторно. При перемещении каталога терминальный клиент выбирает другую историю/индекс. В вебе смена каталога меняет индекс, но история привязана к логину и остаётся общей для этого owner.

Источники: [TUI discovery](../tui/src/discovery.ts), [web context](../web/server/context.mjs), [ownerDirectory](../src/history/database.mjs), [catalog-files](../tui/src/catalog-files.ts), [web demo](../web/server/demo.mjs).

## JSON и публичные снимки

Каталог — массив записей, пример и валидируемые поля в [LIBRARY](LIBRARY.md). Импорт дописывает служебный объект `importSource: {version: 1, root, stamp, sha256}`. `root`/`file` нужны для обновления локального каталога, но не должны попадать в публичные ответы результатов.

`trackSnapshot` и `requestSnapshot` выбирают поля по allowlist из [constants/history](../src/constants/history.mjs). Снимок трека сохраняет идентификаторы, описательные метаданные, оценки, происхождение, разрешения и публичные ссылки; исходный `file` и `importSource` исключены. Снимок запроса сохраняет текст/референс/фрагмент, модель, глубину, предпочтения, исключения и клиентские флаги, но не callbacks/AbortSignal.

`feedbackVectors` в ответе ядра — неперечислимое свойство: JSON.stringify его не выдаёт. Адаптер отдельно передаёт его истории для будущей персонализации. Веб дополнительно формирует trackSnapshot каждого результата. Это не означает, что любой произвольный объект провайдера автоматически проходит глубокую очистку: сохраняются значения разрешённых полей.

## История SQLite, схема 3

| Таблица | Содержание и ключ |
| --- | --- |
| `searches` | PK id; created, request/results/vectors как JSON-текст |
| `seen` | PK identity; последнее время показа и снимок трека |
| `ratings` | PK identity; stamp, rating, search_id, track_id, request, track, embeddings |
| `recording_aliases` | PK(alias, identity); связывает ID/MBID/ISRC с записью |
| `search_recordings` | PK(search_id, track_id); фиксирует identity показанной записи |
| `rating_removals` | PK identity; время удаления оценки для защиты от старого импорта |
| `studio_imports` | PK digest; уже обработанные файлы Studio |

База открывается на операцию и закрывается в `finally`. Записи выполняются в `BEGIN IMMEDIATE`; busy timeout — 5000 мс. Схема мигрирует транзакционно до `PRAGMA user_version=3`; более новая неизвестная версия отклоняется. Удаление старых поисков не удаляет самостоятельный снимок лайка. Очистка ограничивает searches=200, seen=5000, ratings=10000, rating_removals=10000; удаляет больше не нужные привязки/алиасы.

Источник: [database](../src/history/database.mjs), [records](../src/history/records.mjs), [createHistory](../src/history.mjs). Не редактируйте SQL-таблицы для обычного снятия лайка: используйте API/CLI, чтобы сохранить связанные правила.

## Индексы и кэши

| Хранилище | Формат, инвалидирование и отказ |
| --- | --- |
| FTS библиотеки | SQLite в памяти, создаётся лениво; перестраивается с новым объектом коллекции |
| Акустический индекс | `vectors-v1.sqlite`, schema 1, WAL; `vectors(model,id,version,stamp,embedding)`, PK(model,id). BLOB Float32. Проверяется stat-fingerprint и версия модели; неизвестная схема требует новой директории/перестроения |
| Эмбеддинги | `<sha256(JSON(key))>.json`: `{version:1,key,value}`. Ключ аудио/жанрового прототипа включает вид, модель, версию и SHA-256 байтов/текст прототипа. До 4 МиБ на запись, целевой общий лимит 256 МиБ |
| Очистка эмбеддингов | Периодически при записи, по mtime старых файлов до 90% лимита. Это не строгий мгновенный лимит и не LRU по чтениям |
| Метаданные провайдеров | В памяти transport; TTL 24 часа, до 512 записей/12 МиБ |
| Аудио Open audio | В памяти адаптера, по SHA-256, до 48 МиБ; при чтении возвращается копия байтов |
| Веса | Кэш Hugging Face по modelCache; не ограничен 256 МиБ кэша эмбеддингов |

В Bun на macOS после закрытия последнего соединения SQLite иногда не может открыть индекс в режиме чтения без служебных файлов WAL. С версии 0.7.1 при ошибке `SQLITE_CANTOPEN` клиент повторно открывает существующий файл через `mode=rw` и сразу включает `PRAGMA query_only=ON`. Это позволяет SQLite воссоздать служебные файлы в доступном для записи каталоге. SQL-запись через это соединение запрещена. Если самого индекса нет, поиск работает без него.

Недоступный/повреждённый embedding cache даёт промах и не препятствует инференсу; отмена не подавляется. Недоступный файл индекса/неизвестная схема обрабатываются иначе, согласно [vector-index](../src/library/vector-index.mjs), и не должны обещаться как универсальный мягкий fallback.

Источники: [embedding-cache](../src/search/embedding-cache.mjs), [storage constants](../src/constants/storage.mjs), [transport](../src/providers/transport.mjs), [open-audio](../src/providers/open-audio.mjs).

## Браузерное состояние и серверные задания

localStorage использует ключ `oboro.discovery.v1.<encodeURIComponent(owner)>.<name>`. Имена: `queue`, `index`, `position`, `volume`, `request`, `active`. При чтении отсутствующего/повреждённого значения используется fallback. Запись storage может завершиться браузерной ошибкой; приложение не синхронизирует localStorage между разными устройствами через сервер.

После обновления страницы очередь загружается на паузе с сохранённой позицией. `active` хранит ID задания; клиент возобновляет polling, пока оно есть на сервере. Само задание находится в памяти, имеет TTL после завершения и исчезает при перезапуске сервера. Сохранённый запрос можно повторить через историю, но это новая операция.

Временные TUI-очередь/сведения, pending OAuth state, состояния WebSocket-устройств и таймеры также не являются постоянной историей. Источники: [storage](../web/public/ui.js), [player-queue](../web/public/player-queue.js), [search](../web/public/search.js), [jobs](../web/server/jobs.mjs).

## Секреты и записи прослушиваний

- Providers JSON содержит ключи/пароли обычным текстом. Ввод TUI не раскрывает ранее сохранённое значение, но новый ввод не маскируется.
- Файл users содержит пароли HTTP Basic обычным текстом. Проверка использует сравнение хешей постоянного времени, но это не отдельный парольный vault.
- `listen-accounts-v1.sqlite` schema 1 хранит `accounts(provider PRIMARY KEY, credential, name)`; credential не шифруется этим модулем. Отключение сохраняет пустое значение, перекрывающее конфигурационный fallback.
- `scrobbles.sqlite` schema 1 хранит `listens(id,provider,event,sent)`, PK(id,provider). После успешной отправки event очищается, sent становится 1; текущий модуль не задаёт общий лимит числа отправленных строк.
- Spotify refresh credential шифруется AES-256-GCM; ключ выводится HKDF-SHA256 из clientSecret/clientId и ключа сессии. JSON-обёртка содержит version/iv/tag/data. Смена clientSecret/clientId может сделать старые credentials нечитаемыми; потребуется повторное подключение. Access token хранится в памяти клиента/сервера, браузер не сохраняет его в localStorage.

Источники: [listen-accounts](../web/server/listen-accounts.mjs), [scrobble](../web/server/scrobble.mjs), [credentials](../web/server/spotify/credentials.mjs), [Spotify account](../web/public/spotify/account.js). Это описание реализованного хранения, не заявление о проведённом аудите безопасности.

## Атомарность, резервные копии и восстановление

JSON записывается через временный файл в том же каталоге и rename с уборкой временного файла. Для read-modify-write каталога/провайдеров используется SQLite-sidecar `<path>.writer.sqlite`, удерживающий межпроцессную блокировку. При занятом писателе операция сразу возвращает сообщение; атомарный rename сам по себе не защищает от потери одновременных изменений.

**Sidecar нельзя удалять во время работы клиентов:** разные процессы должны блокировать один inode. После завершения соединения SQLite освобождает блокировку; наличие файла не означает зависшую операцию. Символическая ссылка назначения разрешается до записи в существующую цель.

Перед обновлением/переносом остановите клиентов и сервер; скопируйте каталоги профиля/состояния, пользовательские JSON, музыку и при необходимости веса. Сохраняйте путь каталога для продолжения той же TUI-истории. Для отката возвращайте совместимую версию приложения вместе с резервной копией базы; обратной миграции более новой схемы нет. Производные индексы можно перестроить в новой директории; кэши не заменяют резервную копию истории.

Источники: [writeJson](../src/storage/json.mjs), [withWriter](../src/storage/lock.mjs), [catalog-files](../tui/src/catalog-files.ts). Пошаговое обновление — [INSTALL](INSTALL.md), проверки миграций — [history-queue-migration](../test/history-queue-migration.test.mjs) и [discovery-storage](../test/discovery-storage.test.mjs).
