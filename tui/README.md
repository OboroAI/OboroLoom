# Терминальный клиент Oboro Music

Discovery ищет по описанию, записи или её фрагменту. Library ищет в своей медиатеке. Memory хранит результаты, параметры запуска и избранное между сессиями.

## Первый запуск

Из каталога `tui/` установите зависимости Bun и откройте интерфейс. Для рендеринга нужен интерактивный терминал. Основные действия работают с клавиатуры и мышью.

```sh
bun install --frozen-lockfile
bun run dev
```

На первом экране выберите жанр стрелками и нажмите `Enter` или щёлкните по нему. Для своего запроса нажмите `/`. Кнопка **Русский** переключает язык в новом профиле. В **Settings / Настройки** можно выбрать **Demo library / Демо-медиатека** для трёх синтезированных записей, подключить JSON или импортировать музыкальную папку. Для полностью локального поиска отключите ListenBrainz во вкладке **Providers / Источники**. Поиск по метаданным работает без Python, аккаунта и ключей. Папочный импорт читает теги через `ffprobe`.

Команды ниже используют имя `oboro-music`. В каталоге `tui/` его можно заменить на `bun src/cli.ts`. В macOS и Linux можно добавить исполняемый файл в свой PATH.

```sh
mkdir -p ~/.local/bin
ln -s "$PWD/src/cli.ts" ~/.local/bin/oboro-music
oboro-music --help
```

## Библиотека и поиск

```sh
oboro-music configure --language ru --listenbrainz off
oboro-music demo
oboro-music library --kind album --json
oboro-music search ambient --json
oboro-music search --track demo:tide --depth fast --json
```

`demo` подключает каталог в личном профиле и возвращает его путь. Для собственной коллекции создайте отдельный каталог и укажите его в Settings или флагом `--catalog`.

```sh
oboro-music import ~/Music --catalog ./collection.json
oboro-music library "Архив" --kind artist --catalog ./collection.json
```

При импорте папки Oboro обновляет метаданные её файлов. Импорт JSON переносит записи исходного каталога в целевой и пересчитывает относительные пути. Для открытия готового JSON без записи в него используйте **Connect catalog** или `--catalog`. Порядок выбора при старте — `--catalog`, `OBORO_MUSIC_CATALOG`, сохранённый путь, затем каталог профиля. Старые JSON со строковыми `id`, `artist`, `title` поддерживаются. `duration` задаётся в секундах.

Во вкладке **Модель** доступны Python, устройство, FFmpeg, ffprobe и папка весов. Сначала установите зависимости выбранного воркера по инструкции в корне проекта. Загрузка весов запускается явно. Для текстовых запросов на русском дополнительно подготовьте переводчик.

```sh
oboro-music prepare clap
oboro-music prepare translator
oboro-music configure --model clap --device cpu
oboro-music doctor
oboro-music index --progress
oboro-music search --track demo:tide --start 0:02 --end 0:07 --progress --json
oboro-music search "просторный звук" --genre ambient --instrument piano --tempo slow --instrumental
```

Начало и конец принимают секунды и ММ:СС. Длительность фрагмента — от 1 до 120 секунд в пределах записи. Параметр `--instrumental` использует классификацию проанализированного звука. Для метаданных будет показано сообщение о доступном режиме. Исходный запрос сохраняется в `request`, составленное описание и перевод доступны в `query`. Флаг `--progress` выводит стадии в stderr, а JSON остаётся в stdout.

MERT, MERT Mixed и Hybrid требуют аудиореференса. MuQ поддерживает текст и звук и требует отдельного окружения. Выбор экспериментальной модели в CLI/TUI явно включает её в конкретном процессе воркера. Подробнее о зависимостях и условиях весов — в [инструкции проекта](../README.md).

## История, очередь и прослушивание

`search --json` возвращает `searchId` и список записей с `id`. Подставьте эти значения для оценки или повтора запроса.

```sh
oboro-music history --json
oboro-music rate <search-id> <track-id> like
oboro-music likes --json
oboro-music replay <search-id>
oboro-music rate <search-id> <track-id> remove
oboro-music queue --track demo:tide --queued demo:relay --json
oboro-music path demo:tide demo:relay --model clap --steps 1 --json
```

В **Memory / История** доступны просмотр избранного, воспроизведение, повтор с исходными параметрами и снятие оценки. Настройки **Hide seen**, **Hide known** и **External only** исключают виденное за последние 30 дней, отмеченное знакомым и собственную медиатеку соответственно. При отсутствии подходящих похожих записей очередь может продолжиться треками из библиотеки. Для локального Sonic Path сначала постройте индекс обоих треков одной и той же моделью. Для серверных записей нужен Navidrome с поддержкой `sonicSimilarity`.

Для локального воспроизведения в терминале установите `ffplay` или укажите `OBORO_FFPLAY`. При отсутствии разрешённого аудио действие прослушивания открывает доступную каталожную ссылку в системном браузере. Полный плеер и официальный Spotify Playback доступны в веб-клиенте.

## Подключение источников

ListenBrainz по умолчанию работает без ключа. Чтобы подключить дополнительные источники, сохраните их настройки в личном JSON. **Providers → Configuration** подключает файл по пути. В CLI тот же файл задаёт `configure --providers-file <path>` или переменная окружения `OBORO_PROVIDERS_FILE`. Пример подключения Navidrome и встроенного манифеста разрешённого аудио:

```json
{
  "navidrome": {
    "enabled": true,
    "url": "https://music.example.org",
    "username": "your-user",
    "password": "your-password",
    "musicFolderId": "1"
  },
  "openAudio": { "enabled": true }
}
```

Используйте URL и учётные данные своего сервера. `musicFolderId` ограничивает выбранную библиотеку. Для Last.fm укажите `lastfm.enabled` и `lastfm.apiKey`, для AcoustID — `acoustid.enabled`, `acoustid.clientKey` и установленный `fpcalc`. Для ссылок Spotify нужны `spotify.enabled`, `clientId`, `clientSecret` и `market`. Ключи хранятся в указанном вами личном файле. В macOS/Linux ограничьте его права командой `chmod 600`. Для отключения выставьте `enabled: false` и перечитайте настройки. [Last.fm](https://www.last.fm/api/account/create) · [AcoustID](https://acoustid.org/applications) · [Spotify Dashboard](https://developer.spotify.com/dashboard)

Проверить соединение можно через **Providers → Test source** либо командой. При включённом Navidrome его записи доступны в Library вместе с локальными. Deezer предоставляет каталожные сведения и ссылку на виджет при доступе приложения.

```sh
oboro-music configure --providers-file ./providers.json
oboro-music provider open-audio
oboro-music provider navidrome
oboro-music details --track demo:tide --json
```

## Клавиши

| Где | Клавиши | Действие |
| --- | --- | --- |
| Везде | `1`–`6`, `Tab`, `Shift+Tab` | Переключить вкладку |
| Поиск или медиатека | `/`, `Enter`, `↑↓` | Ввод, запуск, выбор результата |
| Discovery | `o`, `x`, `r` | Параметры, отмена активного поиска, сброс результата |
| Discovery | `l`, `d`, `n` | Нравится, не нравится, знакомое |
| Library | `s`, `f` | Найти похожее по треку или выбрать фрагмент |
| Library | `g`, `i`, `b`, `y` | Треки/артисты/альбомы, импорт, индекс, умная очередь |
| Запись | `p`, `e` | Слушать или открыть ссылку, получить сведения |
| Memory | `↑↓`, `Enter`, `o` | Выбрать сохранённый запрос, повторить, открыть параметры |
| Memory | `p`, `d`, `y` | Слушать избранное, снять оценку, запустить очередь |
| Providers | `l`, `t`, `c`, `v` | Переключить и проверить ListenBrainz, подключить конфигурацию, проверить источник |
| Settings | `c`, `r`, `d` | Подключить, перечитать или вернуть основной каталог |
| Settings | `a`, `i`, `m`, `b`, `l` | Добавить запись, импортировать папку, открыть демо, построить индекс, сменить язык |
| Settings | `s`, `x`, `k` | Переключить фильтры виденного, своей медиатеки и знакомых записей |
| Model | `d`, `e`, `p`, `v`, `t` | Глубина, окружение, загрузка модели, проверка, переводчик |
| Форма | `Tab`, `Shift+Tab`, `Enter`, `Esc` | Сменить поле, сохранить, закрыть |
| Везде | `?`, `q`, `Ctrl+C` | Справка и выход |

Нижняя строка показывает доступные действия, их можно нажимать мышью. Клавиша `?` открывает справку по текущей вкладке. Переход между вкладками сохраняет активный поиск. Запуск другого поиска в Discovery отменяет предыдущий. Временные результаты Library ведутся отдельно. Настройки, история и данные индекса находятся в `$XDG_CONFIG_HOME/oboro-music` или `~/.config/oboro-music`. У каждого файла каталога своя история и индекс. При переносе профиля сохраните каталог и папку настроек.

## Проверка

```sh
bun run typecheck
bun test
```
