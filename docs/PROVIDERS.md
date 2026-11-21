# Источники Discovery

Локальный JSON-каталог работает без учётных записей. Терминальный клиент включает анонимный ListenBrainz при первой настройке. Для автономной работы выполните `oboro-music configure --listenbrainz off` и отключите остальные источники в файле конфигурации.

## Подключение

Создайте личный JSON-файл на машине, где работает Oboro Music. У пользователя веб-сервера может быть собственный файл. Путь выбирается в Providers, через `oboro-music configure --providers-file /path/to/providers.json` или переменную `OBORO_PROVIDERS_FILE`. Измените `enabled` на `true` у нужных источников и перезапустите клиент после правки файла. В терминале переключатель ListenBrainz сохраняется отдельно. Проверьте соединение в Providers или командой `oboro-music provider open-audio`, подставив идентификатор из таблицы.

```json
{
  "listenbrainz": true,
  "openAudio": { "enabled": true },
  "lastfm": { "enabled": false, "apiKey": "" },
  "acoustid": { "enabled": false, "clientKey": "" },
  "deezer": { "enabled": false },
  "spotify": { "enabled": false, "clientId": "", "clientSecret": "", "market": "GB" },
  "navidrome": { "enabled": false, "url": "", "username": "", "password": "", "musicFolderId": "1", "sonic": false }
}
```

| ID проверки | Что подключается | Доступ |
| --- | --- | --- |
| `listenbrainz` | Поиск по тегу, MBID исполнителя и записи. Идентификация по сохранённым MBID, ISRC или точным метаданным и длительности. Неоднозначные версии остаются раздельными. | Вход свободный. Применяются лимиты Labs и MusicBrainz. [ListenBrainz](https://listenbrainz.readthedocs.io/en/latest/users/api/metadata.html) · [MusicBrainz](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting) |
| `open-audio` | Оригиналы двух записей Wikimedia Commons, локальный анализ и прослушивание по разрешениям манифеста. | Вход свободный. [Манифест с происхождением](../examples/demo/open-audio.json) |
| `lastfm` | Похожие записи, похожие исполнители и их популярные треки. Карточки содержат ссылку на Last.fm. | Зарегистрируйте приложение и скопируйте API key. Для коммерческой поставки согласуйте условия с Last.fm. [Регистрация](https://www.last.fm/api/account/create) · [Условия](https://www.last.fm/api/tos) |
| `acoustid` | При поиске по целой локальной записи и отсутствии точного MBID утилита `fpcalc` вычисляет отпечаток. В запрос уходят отпечаток и длина записи. | Включите ListenBrainz, установите Chromaprint с `fpcalc` и укажите ключ приложения AcoustID. Пользовательский ключ для отправки своих записей имеет другое назначение. [Регистрация приложения](https://acoustid.org/new-application) · [Правила сервиса](https://acoustid.org/webservice) |
| `deezer` | Метаданные, связанные исполнители, жанровые плейлисты и официальный виджет. | Включайте только в согласованном с Deezer приложении и сценарии, включая хранение информации о результатах в истории. Стандартные условия ограничивают копирование контента, применение в AI и коммерческое использование. Воспроизведение записей предоставляет виджет Deezer. [Условия, раздел III](https://developers.deezer.com/termsofuse) |
| `spotify` | Точная ссылка по запросу карточки, с проверкой ISRC, названия, исполнителя, длительности и рынка. | Возьмите Client ID/Secret из своего приложения. Задайте двухбуквенный код рынка. Вход Web Playback и разрешение на публичное потоковое воспроизведение оформляются отдельно. [Dashboard](https://developer.spotify.com/dashboard) · [Политика платформы](https://developer.spotify.com/policy) |
| `navidrome` | Серверная библиотека, поиск `search3`, чтение `stream`, список `getSimilarSongs2`. При `sonic: true` добавляются результаты `getSonicSimilarTracks` на совместимом сервере. | Укажите адрес Navidrome и учётные данные пользователя с доступом к медиатеке. `musicFolderId` ограничивает библиотеку, при отсутствии поля используются все доступные пользователю папки. Для удалённого подключения нужен HTTPS. На одном устройстве доступен HTTP через loopback. [OpenSubsonic](https://opensubsonic.github.io/docs/endpoints/) · [Sonic similarity](https://opensubsonic.github.io/docs/extensions/sonicsimilarity/) |

При отзыве доступа измените `enabled` на `false`. Ключи и пароли хранятся в выбранном файле. На macOS и Linux ограничьте доступ к нему владельцем с помощью `chmod 600`. Для Spotify и Deezer проверка API или учётной записи сама по себе не подтверждает согласование публичной поставки.

## Записи и лицензии

Команда `oboro-music demo` создаёт автономную медиатеку в профиле. Для переносимого примера выполните `node examples/demo/generate.mjs ./oboro-demo`. Каталог содержит три оригинальные синтезированные записи по 12 секунд. Их можно слушать, копировать, анализировать и изменять на условиях [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/).

Сетевой пример запрашивает оригинал исполнения и проверяет его SHA-256. Автор, произведение, источник и лицензия сохраняются с каждой записью. Включены «Gnossienne No. 1» Эрика Сати в исполнении La Pianista, CC BY-SA 3.0, и «Gymnopédie No. 1» Эрика Сати в исполнении Kevin MacLeod, CC BY 3.0. При распространении производного материала соблюдайте условия соответствующей записи. [La Pianista](https://commons.wikimedia.org/wiki/File:Satie_-_Gnossienne_1.ogg) · [Kevin MacLeod](https://commons.wikimedia.org/wiki/File:Kevin_MacLeod_-_Erik_Satie_Gymnopedie_No_1.ogg)

Чтобы подключить свою подборку, скопируйте пример манифеста и укажите его в `openAudio.manifest`. Относительный путь считается от JSON-файла провайдеров. Укажите источник и лицензию каждой записи, точный хеш, HTTPS-адрес оригинала и отдельные разрешения `allowPlayback` и `allowAnalysis`. Поля задаёт владелец конфигурации по правам на исходник. Сетевой оригинал ограничен 32 МиБ. При смене байтов потребуется повторная проверка источника и обновление хеша.

## Проверки

21 ноября 2026 года проверены анонимный поиск MusicBrainz по ISRC, реальный ответ ListenBrainz Labs, получение метаданных по MBID и ветка tag radio. Обе записи Wikimedia получены и сверены по SHA-256. Контрактные тесты остальных интеграций используют локальные ответы. Проверка собственными аккаунтами Last.fm, AcoustID, Spotify, согласованным приложением Deezer и пользовательским сервером Navidrome остаётся отдельным этапом.
