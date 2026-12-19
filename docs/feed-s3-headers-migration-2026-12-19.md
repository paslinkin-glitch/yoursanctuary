# Применение миграции S3-заголовков ленты — 2026-12-19

- Бакет: `digital-sanctuary`, префикс `new_relise_v2/`.
- Объектов просмотрено: **546**.
- Проблемных до миграции: **459** (360 `Content-Encoding: aws-chunked`, 99 неверный `Cache-Control`: 96 × `max-age=0`, 3 × `no-cache`).
- Применено: **459 уникальных ключей**, 9 батчей по 51, **ошибок 0**.
- После миграции полный dry-run: **546 чистых, 0 проблемных**.
- Бэкап до миграции: [`docs/feed-s3-headers-before-2026-12-19.csv`](feed-s3-headers-before-2026-12-19.csv) (+ `.json`).
- Лог применения: [`reports/feed-s3-headers-apply-2026-12-19.log`](../reports/feed-s3-headers-apply-2026-12-19.log) (+ `.jsonl`, `.json`).

## 1. Проверка скрипта (шаг 1)

`scripts/feed_s3_headers.py` — read-only по умолчанию; `--apply` делает `CopyObject` с `MetadataDirective=REPLACE`. Ключевые строки [scripts/feed_s3_headers.py:19-21](../scripts/feed_s3_headers.py#L19-L21) и [scripts/feed_s3_headers.py:42-58](../scripts/feed_s3_headers.py#L42-L58):

```python
EXPECTED_CONTENT_TYPE = "video/mp4"
EXPECTED_CACHE_CONTROL = "public, max-age=31536000, immutable"

params = {
    "Bucket": bucket,
    "Key": key,
    "CopySource": {"Bucket": bucket, "Key": key},
    "MetadataDirective": "REPLACE",
    "Metadata": dict(head.get("Metadata") or {}),
    "ContentType": EXPECTED_CONTENT_TYPE,
    "CacheControl": EXPECTED_CACHE_CONTROL,
    "ContentEncoding": "identity",
}
```

Проверка `issues_for_head()` ([scripts/feed_s3_headers.py:28-39](../scripts/feed_s3_headers.py#L28-L39)) считает проблемой непустой `Content-Encoding`, если он не `identity`. Итоговое поведение:

- `aws-chunked` → `Content-Encoding: identity` (не удаление; это заложено в скрипте и закреплено тестом `test_repair_sets_identity_and_immutable_cache_and_keeps_metadata`).
- `Cache-Control` → единое `public, max-age=31536000, immutable`.
- `Content-Type` → `video/mp4` (у всех 546 объектов он уже был `video/mp4`; значение сохранено).
- `Metadata`, `ContentDisposition`, `ContentLanguage` → переносятся без изменений.

Одно важное замечание: у скрипта `--acl` по умолчанию `public-read` ([scripts/feed_s3_headers.py:169-170](../scripts/feed_s3_headers.py#L169-L170)), а в бакете ACL различаются: **535 объектов private, 11 public-read**. Прямой `feed_s3_headers.py --apply` выдал бы `public-read` всем 459 копируемым объектам и изменил бы ACL 448 приватных объектов; вариант с `--acl ""` сделал бы private 11 публичных. И то и другое выходит за рамки «меняем только Content-Encoding и Cache-Control». Поэтому `--apply` исходного скрипта **не запускался напрямую**. Вместо него использован [`scripts/feed_s3_headers_batch.py`](../scripts/feed_s3_headers_batch.py), который:

- использует ту же политику заголовков (`build_params` из `feed_s3_headers_batch.py`);
- сохраняет ACL каждого объекта: для 11 public-read передаёт `ACL=public-read`, для 448 private не передаёт `ACL`;
- делает бэкап, батчи, остановку на первой ошибке и JSONL-лог по каждому ключу;
- умеет откат из бэкапа.

Проверки: `python -m py_compile scripts/feed_s3_headers.py scripts/feed_s3_headers_batch.py` — OK; `python -m unittest discover -s scripts/tests -p "test_feed_s3_headers*.py"` — **11 tests OK** (5 исходных + 6 новых для батч-обёртки).

## 2. Бэкап (шаг 2)

Команда:

```text
python scripts/feed_s3_headers_batch.py backup \
  --env-file timeweb.env \
  --baseline docs/feed-s3-headers-2026-12-19.csv \
  --out docs/feed-s3-headers-before-2026-12-19.csv
```

Вывод:

```json
{
  "scanned": 546,
  "clean": 87,
  "problems": 459,
  "aws_chunked": 360,
  "cache_control_wrong": 99,
  "content_type_wrong": 0,
  "acl_states": {"private": 535, "public-read": 11}
}
baseline comparison: OK
```

CSV содержит 546 строк и обязательные колонки `key`, `content_encoding`, `cache_control`, `content_type`, `content_length`; дополнительно сохранены `content_disposition`, `content_language`, `metadata_json`, `etag`, `acl_state`, `acl_sha256`, `issues` — это база для проверки и отката. Рядом лежит `.json` с тем же снимком.

Лог: [`reports/feed-s3-headers-backup-2026-12-19.log`](../reports/feed-s3-headers-backup-2026-12-19.log).

## 3. Повторный dry-run (шаг 3)

Команда:

```text
python scripts/feed_s3_headers.py --dry-run --prefix new_relise_v2/ \
  --report reports/feed-s3-headers-2026-12-19-pre-apply.json
```

Вывод:

```text
{"scanned": 546, "clean": 87, "problems": 459,
 "aws_chunked": 360, "cache_control_wrong": 99,
 "content_type_wrong": 0, "repaired": 0, "failed": 0}
```

Сверка с отчётом `docs/feed-s3-headers-2026-12-19.csv`:

```text
baseline rows: 546, dry-run rows: 546
baseline vs dry-run key set equal: True
baseline vs dry-run problem key set equal: True
baseline vs dry-run field mismatches: 0
backup vs dry-run field mismatches: 0
```

Расхождений нет. Лог: [`reports/feed-s3-headers-dry-run-compare-2026-12-19.log`](../reports/feed-s3-headers-dry-run-compare-2026-12-19.log).

## 4. План и применение (шаг 4)

План: 459 проблемных ключей, **9 батчей по 51** (459 / 9 = 51). Полный список ключей по батчам: [`reports/feed-s3-headers-batch-plan-2026-12-19.txt`](../reports/feed-s3-headers-batch-plan-2026-12-19.txt).

Перед основным прогоном выполнены два canary-цикла (apply → проверка → restore → проверка → снова apply в основном прогоне):

| Ключ | Что проверяли | Apply | Restore | Итог |
| --- | --- | --- | --- | --- |
| `new_relise_v2/random/ar-04.mp4` | `aws-chunked`, public-read ACL | CE `aws-chunked` → `identity`, ACL сохранён, ETag тот же | CE → `aws-chunked` | OK |
| `new_relise_v2/random/px-29-27977624.mp4` | `max-age=0`, нет CE, private ACL | CE → `identity`, CC → `immutable` | CE снова отсутствует, CC → `max-age=0` | OK |

Canary-логи: `reports/feed-s3-headers-canary-ar-04-*.log`, `reports/feed-s3-headers-canary-px29-*.log`.

Основная команда:

```text
python scripts/feed_s3_headers_batch.py apply \
  --env-file timeweb.env \
  --backup docs/feed-s3-headers-before-2026-12-19.csv \
  --batch-size 51 --pause 0.05 --batch-pause 1
```

Результат:

```json
{
  "mode": "apply",
  "selected": 459,
  "processed": 459,
  "ok": 459,
  "failed": false,
  "batches": 9,
  "batch_size": 51,
  "elapsed_s": 352.575
}
```

- В логе 459 строк `OK batch=...`, 0 строк `ERROR`.
- Каждый ключ прологирован: `CE было→стало`, `CC было→стало`, размер, ACL, совпадение ETag.
- При первой ошибке обёртка останавливается (код возврата 1, ключ и ошибка в отчёте/логе); в этом прогоне ошибок не было.
- Батчи 1–9 завершились на 51, 102, 153, 204, 255, 306, 357, 408, 459 ключах.

Логи: [`reports/feed-s3-headers-apply-2026-12-19.log`](../reports/feed-s3-headers-apply-2026-12-19.log) (человекочитаемый) и [`reports/feed-s3-headers-apply-2026-12-19.jsonl`](../reports/feed-s3-headers-apply-2026-12-19.jsonl) (машиночитаемый). Отчёт: [`reports/feed-s3-headers-apply-2026-12-19.json`](../reports/feed-s3-headers-apply-2026-12-19.json).

## 5. Проверка после (шаг 5)

10 случайных мигрированных ключей (seed `20261219`, выборка исключает контрольные ключи stars-01) + 3 контрольных. Контроль `u-01 1080` — это `new_relise_v2/anima_animus/new-08-1080.mp4` (id `u-01` → базовый ключ `new-08.mp4`). Проверка шла по публичному URL `https://s3.twcstorage.ru/digital-sanctuary/...`: `HEAD`, затем `Range: bytes=0-1023`.

| Ключ | Роль | Было (CE / Cache-Control) | Стало (CE / Cache-Control; HEAD / Range) | Итог |
| --- | --- | --- | --- | --- |
| `new_relise_v2/shadow/ar-01.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/random/px-27-30830800-720.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/story 2/2-15.mp4` | random migrated | CE=—; CC=max-age=0 | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/shadow/ar-02.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/story 1/1-09-1080.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/random/sc-30-720.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/random/sc-27.mp4` | random migrated | CE=—; CC=max-age=0 | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/random/px-22-40384693.mp4` | random migrated | CE=—; CC=max-age=0 | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/self/px-12-28903256-1080.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/random/ar-05-720.mp4` | random migrated | CE=aws-chunked; CC=public, max-age=31536000, immutable | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/story 2/2-01-720.mp4` | control stars-01 720 | CE=—; CC=no-cache | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/story 2/2-01-1080.mp4` | control stars-01 1080 | CE=—; CC=no-cache | CE=identity; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |
| `new_relise_v2/anima_animus/new-08-1080.mp4` | control u-01 1080 | CE=—; CC=public, max-age=31536000, immutable | CE=—; CC=public, max-age=31536000, immutable; HEAD 200; Range 206 | OK |

Дополнительно для всех 13 проверено: `HEAD 200`, `Content-Type: video/mp4`, `Accept-Ranges: bytes`, `Content-Encoding` отсутствует/`identity`, `Cache-Control` единый, `Content-Length` не изменился, Range → `206` с `Content-Range: bytes 0-1023/<size>` и телом 1024 байта.

Сырые данные: [`docs/feed-s3-headers-after-2026-12-19.csv`](feed-s3-headers-after-2026-12-19.csv). Лог: [`reports/feed-s3-headers-after-checks-2026-12-19.log`](../reports/feed-s3-headers-after-checks-2026-12-19.log).

### Полный финальный аудит

- Повторный dry-run исходного скрипта: `scanned 546, clean 546, problems 0, aws_chunked 0, cache_control_wrong 0, content_type_wrong 0` — [`reports/feed-s3-headers-dry-run-after-2026-12-19.log`](../reports/feed-s3-headers-dry-run-after-2026-12-19.log).
- Сверка с бэкапом по всем 546 ключам: `after_problems 0`, `migrated_ok 459/459`, `clean_unchanged 87/87`, `acl_states {private: 535, public-read: 11}`, `failures []` — [`reports/feed-s3-headers-after-audit-2026-12-19.log`](../reports/feed-s3-headers-after-audit-2026-12-19.log). ETag, `Content-Length`, metadata и ACL у мигрированных объектов не изменились; 87 чистых ключей не тронуты.

## 6. Проверка воспроизведения MP4 / faststart (шаг 6)

Для 3 ключей запрошены первые 2 МиБ через `Range` (байты проверялись в памяти, без сохранения медиафайлов и без ffmpeg). Проверены сигнатура `ftyp` и порядок `moov` до `mdat`.

| Ключ | Range | Получено, байт | ftyp | moov | mdat | Итог |
| --- | --- | ---: | --- | ---: | ---: | --- |
| `new_relise_v2/story 2/2-01-720.mp4` | 206 / bytes 0-1916242/1916243 | 1916243 | ftyp @0 (`isom`) | 32 | 2919 | OK |
| `new_relise_v2/anima_animus/ar-09-1080.mp4` | 206 / bytes 0-2097151/6106292 | 2097152 | ftyp @0 (`isom`) | 32 | 3350 | OK |
| `new_relise_v2/anima_animus/new-08-1080.mp4` | 206 / bytes 0-2097151/16197727 | 2097152 | ftyp @0 (`isom`) | 32 | 5661 | OK |

У всех трёх `moov` (offset 32) идёт до `mdat` (offset 2919/3350/5661); faststart не сломан. Сырые данные: [`docs/feed-s3-headers-faststart-2026-12-19.csv`](feed-s3-headers-faststart-2026-12-19.csv).

## 7. Откат

Скрипт: [`scripts/feed_s3_headers_batch.py`](../scripts/feed_s3_headers_batch.py), подкоманда `restore`. Он берёт исходные `Content-Encoding`, `Cache-Control`, `Content-Type` из бэкапа, сохраняет текущие metadata/ACL, проверяет результат после копирования и останавливается на первой ошибке.

Полный откат только тех ключей, которые были затронуты в этом прогоне (459 ключей из apply-лога):

```text
python scripts/feed_s3_headers_batch.py restore \
  --env-file timeweb.env \
  --backup docs/feed-s3-headers-before-2026-12-19.csv \
  --apply-log reports/feed-s3-headers-apply-2026-12-19.jsonl \
  --batch-size 51 --pause 0.05 --batch-pause 1
```

Либо откат всех проблемных ключей из бэкапа независимо от лога:

```text
python scripts/feed_s3_headers_batch.py restore \
  --env-file timeweb.env \
  --backup docs/feed-s3-headers-before-2026-12-19.csv \
  --batch-size 51 --pause 0.05 --batch-pause 1
```

Проверка готовности отката без записи: `restore --dry-run --apply-log ...` → `restore dry run: 459 keys in 9 batches` ([`reports/feed-s3-headers-restore-dryrun-2026-12-19.log`](../reports/feed-s3-headers-restore-dryrun-2026-12-19.log)). На двух canary-ключах откат выполнен реально и подтверждён: `aws-chunked` вернулся (ar-04), `Content-Encoding` снова отсутствует (px-29), `Cache-Control` вернулся к исходному. После отката можно снова запустить `apply` (или `apply --resume`).

Важно: откат возвращает исходные 459 «проблемных» заголовков — это ожидаемо, потому что это и есть состояние до миграции. Объекты, ключи и содержимое не меняются; меняются только `Content-Encoding`, `Cache-Control` и (для полноты) `Content-Type`, который остаётся `video/mp4`.

## 8. Ограничения и примечания

- Объекты не удалялись, ключи не менялись, содержимое не перекодировалось, CDN не затрагивался.
- Изменены только `Content-Encoding` (на `identity`) и `Cache-Control`; `Content-Type` сохраняется `video/mp4`. `Metadata`, `ContentDisposition`, `ContentLanguage`, `Content-Length`, ETag и ACL сохранены и проверены.
- Исходный `scripts/feed_s3_headers.py --apply` на этом бакете не сохраняет ACL: с дефолтным `public-read` он изменит ACL 448 приватных объектов, а с `--acl ""` — 11 публичных. Для безопасного применения/отката используйте обёртку `scripts/feed_s3_headers_batch.py`, которая сохраняет ACL каждого объекта.
- Локального перекодирования и ffmpeg/Pillow не было; проверочные `Range`-байты держались в памяти.

## 9. Артефакты

| Что | Путь |
| --- | --- |
| Бэкап «до» | [`docs/feed-s3-headers-before-2026-12-19.csv`](feed-s3-headers-before-2026-12-19.csv) |
| Бэкап «до» (JSON) | [`docs/feed-s3-headers-before-2026-12-19.json`](feed-s3-headers-before-2026-12-19.json) |
| Бэкап-лог | [`reports/feed-s3-headers-backup-2026-12-19.log`](../reports/feed-s3-headers-backup-2026-12-19.log) |
| Повторный dry-run до | [`reports/feed-s3-headers-2026-12-19-pre-apply.json`](../reports/feed-s3-headers-2026-12-19-pre-apply.json) |
| Сверка dry-run | [`reports/feed-s3-headers-dry-run-compare-2026-12-19.log`](../reports/feed-s3-headers-dry-run-compare-2026-12-19.log) |
| План батчей | [`reports/feed-s3-headers-batch-plan-2026-12-19.txt`](../reports/feed-s3-headers-batch-plan-2026-12-19.txt) |
| Лог применения | [`reports/feed-s3-headers-apply-2026-12-19.log`](../reports/feed-s3-headers-apply-2026-12-19.log) |
| JSONL по ключам | [`reports/feed-s3-headers-apply-2026-12-19.jsonl`](../reports/feed-s3-headers-apply-2026-12-19.jsonl) |
| Отчёт применения | [`reports/feed-s3-headers-apply-2026-12-19.json`](../reports/feed-s3-headers-apply-2026-12-19.json) |
| Проверка после | [`docs/feed-s3-headers-after-2026-12-19.csv`](feed-s3-headers-after-2026-12-19.csv) |
| Лог проверки после | [`reports/feed-s3-headers-after-checks-2026-12-19.log`](../reports/feed-s3-headers-after-checks-2026-12-19.log) |
| Faststart | [`docs/feed-s3-headers-faststart-2026-12-19.csv`](feed-s3-headers-faststart-2026-12-19.csv) |
| Финальный dry-run | [`reports/feed-s3-headers-2026-12-19-after.json`](../reports/feed-s3-headers-2026-12-19-after.json) |
| Финальный аудит | [`reports/feed-s3-headers-after-audit-2026-12-19.json`](../reports/feed-s3-headers-after-audit-2026-12-19.json) |
| Dry-run отката | [`reports/feed-s3-headers-restore-dryrun-2026-12-19.log`](../reports/feed-s3-headers-restore-dryrun-2026-12-19.log) |
| Обёртка | [`scripts/feed_s3_headers_batch.py`](../scripts/feed_s3_headers_batch.py) |
| Тесты обёртки | [`scripts/tests/test_feed_s3_headers_batch.py`](../scripts/tests/test_feed_s3_headers_batch.py) |
| Лог целевых тестов | [`reports/feed-s3-headers-tests-2026-12-19.log`](../reports/feed-s3-headers-tests-2026-12-19.log) |
