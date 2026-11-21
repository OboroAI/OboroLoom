# Локальные модели Oboro Music

| Выбор в CLI | Запрос | Обработка аудио | `embeddingVersion` |
| --- | --- | --- | --- |
| `clap` | Текст, запись, фрагмент | 48 кГц, 512D | `clap-unfused-uniform6x10s-mean-l2-v2` |
| `music-clap` | Текст, запись, фрагмент | 48 кГц, 512D | `clap-music-uniform6x10s-mean-l2-v2` |
| `mert` | Запись, фрагмент | 24 кГц, 768D, последний слой | `mert95-last-layer-uniform6x10s-5s-time-mean-l2-v2` |
| `mert-mixed` | Запись, фрагмент | 24 кГц, 768D, среднее слоёв 6, 9 и 12 | `mert95-layers6-9-12-uniform6x10s-5s-time-mean-l2-v3` |
| `muq` | Текст, запись, фрагмент | 24 кГц, 512D | `muq-mulan-uniform6x10s-mean-l2-v2` |
| `hybrid` | Запись, фрагмент | Раздельное сравнение CLAP и MERT, затем объединение рангов через RRF | Версия каждой из двух моделей |

Для длинного трека воркер выбирает до шести отрезков длительностью до десяти секунд. MERT обрабатывает каждый отрезок окнами до пяти секунд, усредняет выбранные слои и кадры. Все модели возвращают L2-нормализованные векторы и SHA-256 входных аудиобайтов. Полный трек и его фрагмент могут дать разные результаты. При фильтре «Без слов» MERT получает дополнительную оценку CLAP по тем же байтам. Оценка вокала основана на сходстве с наборами текстовых запросов и имеет низкую заявленную уверенность.

## Установка

Для метаданного поиска достаточно CLI или веб-клиента. Акустическому анализатору нужны Python 3.12, `ffmpeg` и `ffprobe` с протоколом `fd`. В macOS их можно установить через `brew install python@3.12 ffmpeg`. В Linux установите Python 3.12 и FFmpeg из пакетов дистрибутива, в Windows — Python 3.12 и сборку FFmpeg, добавив папку `bin` с обоими исполняемыми файлами в `PATH`. Проверьте `ffmpeg -protocols` и `ffprobe -protocols`. CLI позволяет указать абсолютные пути к исполняемым файлам. Установка CLI и команды для PowerShell приведены отдельно. [Инструкция по установке](INSTALL.md)

Из корня проекта создайте окружение для базовых моделей и подготовьте нужные веса. Команды `--warmup` скачивают файлы из закреплённых ревизий. Обычный воркер читает их локально. По умолчанию кэш находится в `worker/.cache/huggingface`. Для общего расположения установите `OBORO_MODEL_CACHE` в абсолютный путь перед подготовкой и запуском.

```sh
python3.12 -m venv .venv
.venv/bin/python -m pip install -r worker/requirements.txt
.venv/bin/python -B worker/local.py --warmup clap
.venv/bin/python -B worker/local.py --warmup translator
```

Для Music-CLAP подставьте `music-clap`. MERT, MERT Mixed, Hybrid и MuQ экспериментальные. В CLI/TUI явный выбор режима включает соответствующий backend. При прямом вызове Python или HTTP-воркера задайте `OBORO_ENABLE_MERT=1` либо `OBORO_ENABLE_MUQ=1`. MERT и MERT Mixed читают одни веса. Hybrid требует подготовленных CLAP и MERT.

```sh
OBORO_ENABLE_MERT=1 .venv/bin/python -B worker/local.py --warmup mert
python3.12 -m venv .venv-muq
.venv-muq/bin/python -m pip install -r worker/requirements-muq.txt
OBORO_ENABLE_MUQ=1 .venv-muq/bin/python -B worker/local.py --warmup muq
```

Для поиска через MuQ укажите интерпретатор `.venv-muq` в настройках Model или в `OBORO_PYTHON`. Укажите абсолютный путь, если запускаете CLI из другой папки. На macOS с поддержкой Metal можно выбрать `OBORO_DEVICE=mps`. По умолчанию используется `cpu`.

## Текст на русском и английском

Английский текст поступает в текстовый энкодер после нормализации Unicode и пробелов. Русский запрос проходит через локальный Marian RU→EN из подготовленного кэша. Перевод выполняется на CPU и при выборе MPS для акустического энкодера. Результат содержит исходный и нормализованный текст. Лимит модели применяется после перевода и составляет 77 токенов у семейства CLAP и 512 у MuQ. Слишком длинный запрос нужно сократить. При отсутствии весов перевода можно использовать английское описание или выполнить `--warmup translator`.

## Ревизии и условия весов

В исходный архив входят адаптеры и списки Python-зависимостей. Веса скачиваются при подготовке выбранного режима. Для использования и распространения моделей учитывайте условия каждой карточки. В частности, CC BY-NC 4.0 разрешает использование в некоммерческих целях при соблюдении условий атрибуции.

| Компонент | Лицензия по закреплённой карточке | Ревизия |
| --- | --- | --- |
| LAION CLAP | Apache-2.0 | [8fa0f1c6](https://huggingface.co/laion/clap-htsat-unfused/blob/8fa0f1c6d0433df6e97c127f64b2a1d6c0dcda8a/README.md) |
| LAION Music-CLAP | Apache-2.0 | [a0b4534a](https://huggingface.co/laion/larger_clap_music/blob/a0b4534a14f58e20944452dff00a22a06ce629d1/README.md) |
| MERT-v1-95M | CC BY-NC 4.0 | [12af15fe](https://huggingface.co/m-a-p/MERT-v1-95M/blob/12af15fef9d0ac838c3f475bfbbf26d2060dd4f5/README.md) |
| MuQ-MuLan-large | CC BY-NC 4.0 | [2e01c796](https://huggingface.co/OpenMuQ/MuQ-MuLan-large/blob/2e01c796b71dca71b45251384c04cd7b237c9020/README.md) |
| Аудиоэнкодер MuQ-large-msd-iter | CC BY-NC 4.0 | [0562a578](https://huggingface.co/OpenMuQ/MuQ-large-msd-iter/blob/0562a57814f6f8bbd9fdea0a25921a2fce1a841a/README.md) |
| Текстовый энкодер XLM-RoBERTa-base | MIT | [e73636d4](https://huggingface.co/FacebookAI/xlm-roberta-base/blob/e73636d4f797dec63c3081bb6ed5c7b0bb3f2089/README.md) |
| Переводчик Helsinki-NLP opus-mt-ru-en | CC BY 4.0 | [fbd6dc73](https://huggingface.co/Helsinki-NLP/opus-mt-ru-en/blob/fbd6dc73284f95536648512cc21d57f19191961a/README.md) |

MERT использует локальную реализацию HuBERT в Transformers. Загрузчик проверяет параметры архитектуры и соответствие имён и размеров весов. MuQ получает закреплённый checkpoint и две локальные зависимости. Конфигурация указывает допустимые имена обеих зависимостей, их ревизии задаёт реестр приложения. Смена версии представления требует отдельного кэша и индекса для этого представления.

## Проверка реального инференса

Скрипт генерирует монофонический WAV длительностью одну секунду, проверяет SHA-256 байтов, границы сегмента, размерность, L2-нормы и версию. Для текстовых моделей можно передать несколько `--text`. Запускайте по одной модели в отдельном процессе. Пример после подготовки весов использует офлайн-режим.

```sh
HF_HUB_OFFLINE=1 OBORO_DEVICE=cpu .venv/bin/python -B worker/smoke_models.py clap
HF_HUB_OFFLINE=1 OBORO_DEVICE=mps OBORO_ENABLE_MERT=1 .venv/bin/python -B worker/smoke_models.py mert-mixed
HF_HUB_OFFLINE=1 OBORO_DEVICE=mps OBORO_ENABLE_MUQ=1 .venv-muq/bin/python -B worker/smoke_models.py muq \
  --text 'a sustained electronic tone' --text 'медленный электронный ритм'
```

В таблице приведены времена одного запуска. Результаты зависят от оборудования и версий программ. Аудио измерено первым и включает загрузку весов. Английский запрос измерен после аудио. Одна короткая синтезированная запись проверяет исполнение модели. Метрики и методика оценки качества ранжирования на размеченном корпусе приведены отдельно. [Корпус и измерения](../evaluation/README.md)

| Модель | CPU аудио, мс | CPU текст, мс | MPS аудио, мс | MPS текст, мс |
| --- | ---: | ---: | ---: | ---: |
| CLAP | 5247 | 37 | 9162 | 1393 |
| Music-CLAP | 4515 | 39 | 5128 | 40 |
| MERT | 4175 | — | 7565 | — |
| MERT Mixed | 4143 | — | 4686 | — |
| MuQ-MuLan | 10877 | 53 | 10222 | 18 |

Все пять моделей прошли на обоих устройствах с указанной размерностью и единичной нормой в пределах `1e-5`. SHA-256 тестового WAV равен `834d79c9713d947b9794d42221a06d5cead16be9ced9dcd376184b2d1ba43cf8`.

В проверке MuQ на обоих устройствах использовался отдельный кэш, содержащий по одному файлу весов для каждой вложенной модели. При запросе «медленный электронный ритм» обе конфигурации вернули `Slow electronic rhythm`.
