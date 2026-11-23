# Контракты ядра и API

Документ описывает реализацию версии 0.4.0. Это три разных интерфейса: JavaScript-ядро, веб-сервер приложения и локальный Python-анализатор. HTTP API приложения не является HTTP API анализатора.

## Публичные входы JavaScript

Пути задаёт [package.json](../package.json). Внутри репозитория доступны импорты по имени пакета; для отдельного потребителя потребуется настроить локальную зависимость: пакет помечен `private`.

| Вход | Экспорты |
| --- | --- |
| `music-core` | `createSearch`, `createLocalTracks`, `makeFragment`, `makeWaveform`, `validateFragment`, `combineProviders`, `identity`, `rankRecordings`, `SEARCH_DEPTHS`, `createHistory`, `smartQueue`, `createProviderSuite`, `loadProviderConfig`, `importLibrary`, `createEmbeddingCache`, `buildVectorIndex`, `createVectorIndex` |
| `music-core/local-analyzer` | `createLocalAnalyzer` |
| `music-core/http-worker` | `createWorkerClient` |
| `music-core/listenbrainz` | `createDiscoveryProviders` — совместимый вход адаптера Discovery |

Минимальный метаданный поиск без файлов, Python и сети:

```js
import { createLocalTracks, createSearch } from 'music-core'

const tracks = createLocalTracks([
  { id: 'example:1', title: 'Quiet Tide', artist: 'Example', genre: 'ambient' },
])
const search = createSearch({ tracks, cacheDirectory: null })
const result = await search({ text: 'ambient' })
console.log(result.results)
```

### createSearch

Фабрика принимает объект зависимостей и возвращает асинхронную функцию `search(request)`.

| Зависимость | Контракт |
| --- | --- |
| `tracks` | Библиотека: `get(id, options)`, `readAudio(track, options)`; дополнительные методы нужны для локального индекса и фрагментов |
| `providers = tracks` | Обязательный `search(input)` для получения кандидатов |
| `analyzer = worker` | Необязательный анализатор с `embedText` и `embedAudio`; отсутствие включает поиск по каталогу |
| `worker` | Совместимый старый способ передать анализатор; включает ограничения старого worker-контракта |
| `getCandidateAudio` | Получение разрешённых байтов кандидата. Автоматически берётся из `tracks.readAudio` только при `providers === tracks` |
| `rank = rankRecordings` | Функция ранжирования; получает кандидатов и параметры модели, предпочтений, лимита, векторов и обратной связи |
| `profileEnabled = true` | Включение акустического профиля запроса |
| `cacheDirectory` | Путь к кэшу; `undefined` выбирает стандартный, `null` отключает |
| `vectorIndex` | Индекс локальной библиотеки для акустического отбора кандидатов |

Поля запроса:

| Поле | Назначение и значение по умолчанию |
| --- | --- |
| `text` | Описание или текст для каталожного поиска |
| `audio` | Байты референса; не путь и не URL |
| `reference`, `referenceId` | Готовая запись или ID, разрешаемый через `tracks` |
| `fragment` | `{ startSeconds, endSeconds }`; интервал 1–120 секунд в пределах записи |
| `catalogQuery = ''` | Отдельная строка ограничения каталога |
| `model = 'clap'` | Модель акустического запроса; без анализатора значение не создаёт акустический поиск |
| `depth = 'balanced'` | `fast`, `balanced`, `deep` |
| `preferences = {}` | Предпочтения темпа, настроения, жанра и вокала; подробнее в [поиске](SEARCH.md) |
| `diversity = 'balanced'` | Политика разнообразия |
| `excludeIdentities = []` | Уже вычисленные идентификаторы исключаемых записей |
| `hideLibrary = false` | Исключить библиотечные совпадения из внешних рекомендаций |
| `feedback = []` | Подготовленные историей сигналы лайков |
| `onProgress`, `signal` | Обратный вызов прогресса и `AbortSignal` |

`hideSeen`, `hideKnown` и `online` интерпретируют клиентские адаптеры. Само ядро получает готовые исключения и выбранную композицию провайдеров. Значение `metadata` — соглашение CLI/TUI; в веб-запросе метаданный режим задаётся отсутствием `model`.

Ответ содержит `results`, `normalizedText`, `query`, `model`, `profile`, `stats`, `warnings`, `providers`. `model` отсутствует, когда акустический запрос не сформирован. `feedbackVectors` добавляется как неперечисляемое свойство: его можно передать истории, но `JSON.stringify` его не включает. CLI/TUI дополнительно формируют свои `searchId` и `request`.

Прогресс передаёт стадии `preparing`, `candidates`, `analysis`, `ranking` и сообщения/счётчики по мере работы. Отмена проверяется между этапами и перед возвратом результата. `onProgress` вызывается синхронно без перехвата его исключений: обработчик потребителя не должен бросать ошибку, если поиск нужно продолжить. Механизм — в [progress.mjs](../src/search/progress.mjs).

### Провайдер и анализатор

Провайдер `search(input)` получает референс/seed, запрос, жанр, профиль, акустические сведения, лимиты, `excludeIdentities` в виде `Set`, `hideLibrary` и `signal`. Возвращает `{ tracks, warnings?, providers?, resolvedSeed? }`. `combineProviders` и `createProviderSuite` собирают локальные и внешние источники; подробности — [провайдеры](PROVIDERS.md).

Анализатор реализует `embedText(text, model, { signal })` и `embedAudio(bytes, model, { signal })`; `health({ signal })` позволяет проверить готовность и версию. Базовый ответ эмбеддинга:

| Поле | Смысл |
| --- | --- |
| `model`, `modelId`, `revision`, `embeddingVersion` | Происхождение и совместимость представления |
| `dimension`, `embedding` | Размерность и конечный числовой вектор |
| `modality`, `elapsedMs` | Тип входа и время обработки |
| `originalText`, `normalizedText`, `tokenCount`, `translation` | Дополнительные поля текста |
| `audioSha256`, `sampleRate`, `durationSeconds` | Дополнительные поля аудио; хеш фактически переданных байтов |
| `analysis` | Длительность исходника/проанализированного материала и границы сегментов |
| `segmentEmbeddings`, `acousticFeatures` | Векторы сегментов, темп и оценка вокала |

Модель, ревизия, версия представления и размерность должны совпадать при сравнении. Для аудио проверяется соответствие хеша; произвольный вектор нельзя выдавать за результат анализа конкретной записи.

### Каталог, история, индекс и аудио

| Фабрика/функция | Основные операции |
| --- | --- |
| `createLocalTracks(rows, { root })` | `get`, `browse`, `search`, `findRecordings`, `audioIds`, `fingerprint`, `audioFile`, `readAudio`, `readFragment`, `waveform`; `root` разрешает относительные пути |
| `createHistory({ directory, owner = 'local', now = Date.now })` | `recordSearch`, `list`, `rate`, `removeRating`, `likes`, `exclusions`, `feedback`, `importStudio`; операции возвращают Promise |
| `history.recordSearch({ id?, request, results, feedbackVectors? })` | Сохранить выдачу и показы; возвращает ID. Повтор того же ID не перезаписывает поиск |
| `history.rate({ searchId, trackId, rating })` | Оценить запись из показанной выдачи: `like`, `dislike`, `known` |
| `history.removeRating({ searchId, trackId })` | Снять оценку, сохранив информацию о снятии для миграции |
| `smartQueue({ tracks, reference, queued, excluded, history, similar, limit = 10, playlistSongIds })` | Возвращает массив `{ track, source, reason }`; `source` равен `similar` либо `library` |
| `buildVectorIndex({ directory, cacheDirectory, tracks, analyzer, model = 'clap', signal, onProgress })` | Построить индекс; итог содержит `indexed`, `total`, `failed`, `unchanged`, `warnings` |
| `createVectorIndex(directory)` | `entries(tracks, model, options)` и `scores(tracks, query, options)`; учитывает модель и актуальность файла |
| `createEmbeddingCache({ directory, maxBytes })` | `get(key, validate)` и `put(key, value, signal)`; по умолчанию 256 МиБ |
| `validateFragment(fragment, duration)` | Проверить обе границы и длительность |
| `makeFragment(bytes, fragment, signal)` | Декодировать и вырезать WAV через FFmpeg |
| `makeWaveform(bytes, signal, metadataDuration)` | Получить длительность и нормированные пики волны |

Форматы записей и побочные эффекты импорта описаны в [LIBRARY.md](LIBRARY.md), расположение данных — в [DATA.md](DATA.md). Публичный снимок записи скрывает файловый путь; наличие `hasAudio` и `canPreview` отражает разные возможности анализа и воспроизведения.

## HTTP API веб-приложения

Базовый адрес — origin веб-клиента. Общий маршрут устанавливает `Cache-Control: private, no-store`, а JSON-помощник переопределяет его значением `no-store`. В режиме пользователей нужен HTTP Basic; разрешение выполняется в контексте конкретного владельца. Проверяются Host и происхождение запроса. За reverse proxy требуется точный HTTPS-origin и исходный Host, см. [WEB.md](WEB.md).

Обычное тело запроса — JSON-объект, `Content-Type: application/json`, максимум 16 КиБ. Неверный JSON даёт 400, слишком большой запрос — 413, неподходящий Content-Type — 415. Ошибки имеют вид `{ "error": "сообщение" }`; сервер скрывает внутренние сообщения HTTP-ошибок 500+. Ошибка внутри фонового задания доступна в поле `error` его статуса.

### Каталог и пользовательские данные

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| `GET /api/setup` | — | `{ owner, audio, devices, providers, scrobbling }`; `audio` означает подключённый адаптер, а не загруженные веса |
| `GET /api/library` | `q`, `kind=track/artist/album`, либо `id` | Массив снимков, до 100 строк при browse; запрос ID возвращает 0 или 1 строку |
| `GET /api/history` | — | Массив сохранённых поисков: `id`, `createdAt`, `request`, `results` |
| `GET /api/likes` | — | Массив лайков со снимками трека/запроса и временем оценки |
| `POST /api/rate` | `{ searchId, trackId, rating }` | Результат сохранения оценки |
| `DELETE /api/rate` | `{ searchId, trackId }` | Результат снятия оценки |
| `POST /api/providers/check` | `{ provider }` | Диагностика включённого провайдера; ID перечислены в [PROVIDERS.md](PROVIDERS.md) |
| `GET /api/enrich?id=…` | ID записи библиотеки или сохранённой выдачи | Обогащённые сведения; неизвестная запись — 404 |
| `POST /api/queue` | `{ referenceId, queued?, similar? }` | Массив `{ track, source, reason }`; референс должен принадлежать библиотеке |

`queued` и `similar` передают массивы записей/их идентифицирующих полей, а не произвольные пути к аудио. Сервер очереди выбирает до 10 000 библиотечных кандидатов, применяет исключения с `hideKnown: true` и лайки, затем вызывает общее ядро очереди.

### Поиск и индексирование

| Метод и путь | Вход | Результат |
| --- | --- | --- |
| `POST /api/jobs` | Параметры поиска | HTTP 202, `{ id }` |
| `POST /api/index` | `{ model }` отдельной акустической модели | HTTP 202, `{ id }` |
| `GET /api/jobs/<id>` | ID задания | `{ id, state, progress, result?, error? }` |
| `DELETE /api/jobs/<id>` | ID задания | `{ id }`, запрос отмены |
| `GET /api/models` | — | `{ models, device, decoderAvailable }`; при отключённом анализаторе — 400 |

Тело поиска принимает `text`, `referenceId`, `fragment`, `model`, `depth`, `preferences`, `diversity`, `hideSeen`, `hideKnown`, `online`, `hideLibrary`, `catalogQuery`. Хотя бы `text` или `referenceId` должен быть строкой. Для поиска только по предпочтениям клиент передаёт `text: ""`. Семантическая проверка происходит внутри задания: принятие HTTP 202 ещё не означает успешный поиск.

Метаданный запрос к локальному серверу:

```sh
curl -sS http://127.0.0.1:8787/api/jobs \
  -H 'Content-Type: application/json' \
  --data '{"text":"ambient","depth":"balanced","online":false}'
```

Запрос по фрагменту, если CLAP подготовлен:

```json
{
  "referenceId": "demo:tide",
  "model": "clap",
  "fragment": { "startSeconds": 3, "endSeconds": 7 },
  "depth": "balanced",
  "online": false,
  "hideSeen": false,
  "hideKnown": false,
  "preferences": {},
  "diversity": "balanced"
}
```

Состояния: `running` → `complete`, `error` или `cancelled`. Отмена посылает сигнал; `cancelled` появляется после обработки сигнала. Завершённый поиск содержит обычный ответ ядра в `result`, индексирование — сводку индекса. Оба вида операций используют один менеджер заданий.

Лимиты: одно неотменённое активное задание на владельца, четыре незавершённых на сервер, до 100 сохранённых статусов, срок хранения завершённого задания 30 минут, тайм-аут выполнения 20 минут. Отменённое, но ещё не завершившееся задание продолжает занимать общий лимит. Чужой, истёкший или потерянный после перезапуска ID возвращает 404. Лимит параллельности возвращает 429. История SQLite живёт отдельно от этих временных статусов.

### Поток аудио и волна

`GET /api/stream?id=…` отдаёт разрешённые байты библиотечной или показанной записи. Локальный полный файл передаётся потоком с поддержкой одного диапазона `Range: bytes=…`: 200 без диапазона, 206 с ним, 416 для неверного диапазона. Ограничение 32 МиБ анализатора не ограничивает полное потоковое чтение локального файла.

Пара `start` и `end` в секундах запрашивает фрагмент WAV; одна граница без другой даёт 400. Интервал проходит общую валидацию. Удалённое аудио разрешается провайдером и ограничено его правилами размера и доступа.

`GET /api/wave?id=…` возвращает `{ duration, peaks }`. Волна описывает всю запись; переданные границы, если есть, валидируются, но не превращают волну в отдельный фрагмент. Одновременно разрешено четыре запроса аудио/волны на контекст владельца; превышение — 429.

### Аккаунты скробблинга

| Метод | Тело/результат |
| --- | --- |
| `GET /api/listen/accounts` | Состояния ListenBrainz и Last.fm: подключение, для Last.fm — наличие конфигурации приложения |
| `POST /api/listen/accounts` | `{ provider, action, token? }`; ListenBrainz: `connect`, `disconnect`; Last.fm: `start`, `finish`, `disconnect`. Старт Last.fm возвращает `authorizeUrl` |
| `POST /api/listen` | `{ id, trackId, startedAt, playedSeconds, nowPlaying? }`; сервер проверяет библиотечный трек, порог длительности и прошедшее время; возвращает признак принятия |

Клиент не может прислать произвольные метаданные вместо библиотечной записи. Превью не создаёт обычное событие прослушивания. Подробнее — [скробблинг](WEB.md#скробблинг).

### Spotify

Префикс: `/api/discovery/spotify`. Это отдельное подключение аккаунта для Web Playback; конфигурация провайдера Spotify служит поиску ссылок.

| Метод и суффикс | Контракт |
| --- | --- |
| `GET /status` | `configured`, `connected`, `redirectUri`, `reason`, при наличии `expiresAt` |
| `POST /authorize` | Создать одноразовый state/PKCE и вернуть `authorizeUrl` |
| `GET /callback?state=…&code=…` | HTML для окна входа; отправляет opener сообщение `oboro-spotify-auth` и закрывается |
| `POST /token` | Вернуть `accessToken` и `expiresIn`; обновление объединяется для одной сессии |
| `POST /play` | `{ deviceId, spotifyUri }`; разрешён URI точного трека; результат `{ ok: true }` |
| `DELETE /disconnect` | Удалить подключение и pending state; результат `{ ok: true }` |

Требуются HTTPS-origin и правильный Host; изменяющие запросы проверяют Origin. Тело ограничено 4 КиБ. Браузер определяется cookie `__Host-oboro-spotify-browser` с `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`. State привязан к владельцу, браузеру и origin, действует 10 минут и расходуется один раз. Общий лимит — 60 запросов в минуту на владельца, авторизация — 10. Ошибки возвращаются как `{ error: reason }`.

Refresh-токен хранится зашифрованно на сервере. Access-токен передаётся браузеру для официального SDK и хранится в памяти клиента. SDK, Premium, доступ приложения и рынок могут ограничить воспроизведение даже при рабочем серверном OAuth. См. [WEB.md](WEB.md#spotify).

### WebSocket устройств

`/api/playback/ws` доступен только при `OBORO_WEB_DEVICES=1`, с проверкой origin и владельца. Протокол JSON версии `v: 1`; поле `t` задаёт тип сообщения.

| Тип | Назначение |
| --- | --- |
| `register` | Клиент сообщает `name` и `key`; сервер отвечает `hello` с `deviceId` |
| `snapshot`, `devices` | Получение/рассылка списка устройств и снимков состояния |
| `state` | Публикация состояния плеера; сервер связывает его с устройством |
| `cmd` | `{ to, commandId, args }`; сервер пересылает команду целевому устройству с отправителем |
| `ack` | Подтверждение `{ to, commandId, ok }` от получателя |
| `ping`, `pong` | Проверка связи |

Команды: `play`, `pause`, `next`, `previous`, `smart`, `restore`, `clearQueue`, `volume`, `seek`, `playTrack`, `preview`, `removeTrack`, `moveTrack`, `playTracks`. В аргументах передаются очищенные снимки треков; файловые пути и произвольные внешние URL не являются частью команд. Громкость ограничена 0–1, позиция неотрицательна, очередь — 256 строк.

Лимиты: 12 соединений владельца, регистрация за 10 секунд, сообщение до 512 КиБ, до 32 ожидающих команд. Сервер ждёт ack 8 секунд, клиент — 9. Передача очереди считается успешной только после подтверждения. Подробное поведение интерфейса при отключении устройства — в [WEB.md](WEB.md#устройства).

## Локальный Python-протокол

`createLocalAnalyzer` запускает `worker/local.py` лениво, по первому запросу. Один экземпляр сериализует операции в одном дочернем процессе. Стандартные тайм-ауты: 3,5 секунды для health, 15 минут для эмбеддинга. `close()` завершает процесс и закрывает экземпляр. Отмена активного запроса убивает дочерний процесс; следующий запрос может запустить новый. Отмена ожидающего запроса не должна останавливать чужую активную операцию.

stdin: одна строка JSON-заголовка с переводом строки, затем ровно `audioBytes` сырых байтов. Для текста и health байтов нет. Заголовок ограничен 8 КиБ, аудио — 32 МиБ.

```json
{"operation":"text","model":"clap","text":"quiet ambient music"}
```

```json
{"operation":"audio","model":"clap","audioBytes":96044}
```

stdout: по одной строке `{ "result": … }` либо `{ "error": { "code": …, "message": …, "status": … } }`. Диагностические логи идут в stderr. Некорректное кадрирование потока завершает процесс; ошибка самой модели возвращается в протоколе.

Обычный локальный процесс использует офлайн-загрузку весов. `--warmup <model|translator|all>` разрешает подготовку из сети и завершает процесс после неё. `hybrid` собирается в JavaScript из двух моделей, отдельного Python backend с таким именем нет.

## Совместимый HTTP-анализатор

`worker/worker.py` запускает адаптер из `worker/http_server.py`. Он предназначен для локального небраузерного клиента, требует Bearer-токен и отклоняет `Origin`. JS-клиент `createWorkerClient({ origin, token })` принимает только `http://localhost:<port>` без пути, query, hash и credentials. По умолчанию порт 8765. Переменные окружения — в [CONFIGURATION.md](CONFIGURATION.md).

| Маршрут | Формат |
| --- | --- |
| `GET /health` | Без query; возвращает состояние анализатора напрямую |
| `POST /embed/text` | Без query, JSON `{ text, model? }`, максимум 8 КиБ; неизвестные поля запрещены |
| `POST /embed/audio?model=clap` | Ровно один известный model; бинарное `audio/*` или `application/octet-stream`, максимум 32 МиБ |

Для POST обязателен один корректный `Content-Length`; chunked/Transfer-Encoding не принимается. Один инференс одновременно: занятость — 429 с `Retry-After: 2`. Допускается до восьми HTTP-соединений; переполнение — 503. Тайм-аут чтения по умолчанию 30 секунд. Ошибка: `{ error: { code, message } }`.

JS-клиент повторяет 429 до 60 раз с паузой 2 секунды, ограничивает JSON-ответ 2 МиБ и запрещает redirect. HTTP-конфигурация Python по умолчанию разрешает загрузку весов; это отличается от обычного stdin/stdout-процесса. Для гарантированно локальной работы подготовьте веса и используйте локальный адаптер либо явно настройте офлайн-окружение Hugging Face.

## Где проверять контракт

[Маршруты веба](../web/server/routes.mjs), [контекст поиска](../web/server/context.mjs), [задания](../web/server/jobs.mjs), [Spotify](../web/server/spotify.mjs), [устройства](../web/server/devices.mjs), [локальный адаптер](../src/local-analyzer.mjs), [HTTP-клиент](../src/worker-client.mjs), [Python HTTP](../worker/http_server.py). Регрессионные проверки находятся в [test](../test) и [worker](../worker); команды — в [DEVELOPMENT.md](DEVELOPMENT.md).
