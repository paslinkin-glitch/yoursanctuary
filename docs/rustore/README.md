# YOURSANCTUARY × RuStore: автоматическая публикация

Документ описывает инфраструктуру релизов Android-приложения YOURSANCTUARY в
RuStore. Инфраструктура живёт в `main` и не меняет функциональность приложения:
исходники Android читаются из ветки `android/ys-android-00` (переопределяется
входным параметром `android_ref`).

## 1. Что уже проверено

| Проверка | Результат |
| --- | --- |
| Официальная документация RuStore API | Изучена: `https://public-api.rustore.ru` (в документации также указан `public-api-m.rustore.ru`), JWE-авторизация, публикация, модерация, бета-тестирование |
| Секреты репозитория | `RUSTORE_KEY_ID` и `RUSTORE_PRIVATE_KEY` присутствуют (проверено через GitHub API, значения не читались) |
| Расположение Android-проекта | Ветка `android/ys-android-00`, каталог `android-app/`, `applicationId = ru.yoursanctuary.android` |
| Подпись | В проекте не было release-подписи; добавлена конфигурация, читающая постоянный keystore из секретов |
| versionCode | `8` в исходниках; CI считает `1000 + github.run_number` и передаёт через `-Pys.versionCode`. Проверено: run 3 → `DEBUG_APK_VERSION_CODE=1003` |
| Release gate каталога | **Не пройден**: в `catalog.json` 2 клипа, 0 с `releaseApproved=true`; требуется 90 |
| Авторизация RuStore API | **OK** (run [47475358474](https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47475358474), 2026-12-05): JWE получен на GitHub-hosted runner |
| Карточка приложения | Найдена: `appId=2063796926`, `appName=Yoursanctuary`, `appStatus=NOT_PUBLISHED`, `packageName` пуст, `versionCode=0` |
| Активная версия в RuStore | **Нет**. Пока нет пакета и активной версии, Public API не может создать черновик |
| Сборка и подпись CI | **OK** (run [47477283248](https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47477283248)): unit-тесты, debug APK с `versionCode=1003`, `signingReport` с эфемерным ключом `ys-ci`; production keystore ещё не добавлен |
| Release gate | **FAIL** в том же run: `Release blocked: require 90 unique, fully approved clips` — публикация остановлена до готовности каталога |
| Android APK после изменения build.gradle | **OK** (run [47475085379](https://github.com/paslinkin-glitch/yoursanctuary/actions/runs/47475085379)): существующий workflow собрал debug APK |

Проверка выполнена только на чтение. Значения `RUSTORE_KEY_ID` и
`RUSTORE_PRIVATE_KEY` не выводились: GitHub маскирует их, отчёт содержит лишь
`AUTH=OK`, `APP_ID`, `APP_STATUS` и список блокеров.

## 2. Архитектура

```
main (control plane)
├── .github/workflows/rustore-api-check.yml   read-only проверка авторизации и состояния
├── .github/workflows/rustore-release.yml     verify / release / beta / stop-beta
├── .github/workflows/rustore-watch.yml       уведомления о модерации (schedule)
├── .github/workflows/rustore-selftest.yml    офлайн-тесты и YAML
└── scripts/rustore/
    ├── rustore_api.py    клиент API: подпись, retry, redaction, multipart
    ├── planner.py        идемпотентный план релиза
    ├── versioning.py     versionCode/versionName
    ├── notify.py         Telegram Bot API
    └── release.py        CLI: auth-check / preflight / submit / status / watch
android/ys-android-00 (app source)
└── android-app/app/build.gradle.kts   release signing + -Pys.versionCode/versionName
```

Почему control plane в `main`: GitHub разрешает `workflow_dispatch` и
`schedule` только для workflow, присутствующих в ветке по умолчанию. Поэтому
workflow лежат в `main`, а Android-исходники подтягиваются вторым
`actions/checkout` по `android_ref`. Когда Android-проект переедет в `main`,
достаточно задать переменную репозитория `RUSTORE_ANDROID_REF=main` или
передавать `android_ref=main`.

## 3. Официальный API: что используется

Хост: `https://public-api.rustore.ru`.

Официальная документация указывает `https://public-api-m.rustore.ru`. Этот хост
отдаёт сертификат `Russian Trusted Sub CA`, которого нет в стандартном
хранилище Ubuntu на GitHub runner, поэтому pipeline по умолчанию использует
`https://public-api.rustore.ru`: тот же IP `95.163.61.56` и тот же API, но с
публично доверенным сертификатом HARICA. Для self-hosted runner в РФ можно
вернуть `-m` через переменную `RUSTORE_API_BASE`. Отключать проверку TLS
нельзя.

Авторизация:

1. `POST /public/auth/` с телом `{keyId, timestamp, signature}`.
2. `signature` — RSA PKCS#1 v1.5, SHA-512, от строки `keyId + timestamp`.
   Приватный ключ из RuStore Console хранится в base64 (PEM/DER); клиент
   принимает и base64, и чистый PEM.
3. Ответ содержит JWE-токен на 900 секунд; он передаётся в заголовке
   `Public-Token`. Клиент кеширует токен и обновляет его за 60 секунд до
   истечения.

Публикация:

| Шаг | Метод |
| --- | --- |
| Список приложений | `GET /public/v1/application` |
| Версии и статусы | `GET /public/v1/application/{package}/version` |
| Черновик версии | `POST /public/v1/application/{package}/version` |
| Загрузка APK | `POST /public/v1/application/{package}/version/{id}/apk?isMainApk=true` |
| Отправка на модерацию | `POST /public/v1/application/{package}/version/{id}/commit` |
| Публикация вручную | `POST /public/v1/application/{package}/version/{id}/publish` |
| Завершение беты | `POST /public/v1/apps/{package}/beta-testing/stop?passed=true` |

`publishType=INSTANTLY` означает, что RuStore опубликует версию сам после
успешной модерации. `publishType=MANUAL` оставляет публикацию за человеком.

Важное ограничение API: черновик можно создать только при наличии активной
версии приложения. Первую версию нужно один раз загрузить через RuStore
Console; после этого API умеет обновлять приложение. Это не обходится кодом.

## 4. Секреты

Уже есть:

| Секрет | Назначение |
| --- | --- |
| `RUSTORE_KEY_ID` | ID ключа RuStore API |
| `RUSTORE_PRIVATE_KEY` | base64 приватного ключа RuStore API |

Нужно добавить для подписи:

| Секрет | Назначение |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | base64 постоянного upload-keystore (PKCS#12) |
| `ANDROID_KEYSTORE_PASSWORD` | пароль хранилища |
| `ANDROID_KEY_ALIAS` | alias ключа |
| `ANDROID_KEY_PASSWORD` | пароль ключа (можно не задавать, если совпадает с хранилищем) |
| `ANDROID_KEYSTORE_TYPE` | `PKCS12` (необязательно) |
| `ANDROID_CERT_SHA256` | SHA-256 отпечаток сертификата для pinning (настоятельно рекомендуется) |

Опционально:

| Секрет | Назначение |
| --- | --- |
| `TELEGRAM_BOT_TOKEN` | токен бота |
| `TELEGRAM_CHAT_ID` | chat id получателя |
| `TELEGRAM_MESSAGE_THREAD_ID` | id темы форума (необязательно) |

Переменные репозитория (Settings → Variables):

| Переменная | Значение |
| --- | --- |
| `RUSTORE_PACKAGE_NAME` | `ru.yoursanctuary.android` |
| `RUSTORE_AUTO_PUBLISH` | `false` по умолчанию; `true` разрешает watch авто-публикацию MANUAL-версий с маркером `[YS-CI` |
| `RUSTORE_VERSION_OFFSET` | запас, если `run_number` когда-либо сбросится |

Секреты не печатаются: GitHub маскирует их, клиент дополнительно вырезает
JWE, подписи и приватные ключи из сообщений об ошибках. Keystore в CI
декодируется в `$RUNNER_TEMP` с правами `600` и не попадает в артефакты.

## 5. Workflows и режимы

### `RuStore API - authorization and app state`

Ручной read-only прогон. Проверяет подпись, получение JWE, список приложений,
версии и активную версию. Пишет `rustore-api-report.json` и summary. Ничего не
меняет в RuStore. Запускать первым.

### `RuStore release`

Все режимы запускаются только вручную (`workflow_dispatch`), автоматического
релиза по push нет.

| Режим | Что делает |
| --- | --- |
| `verify` (по умолчанию) | read-only preflight, unit-тесты, release gate (информативно), debug APK, `signingReport` на эфемерном ключе |
| `release` | preflight, gate, signed APK + AAB, загрузка, модерация, публикация по `publish_type` |
| `beta` | то же, но черновик создаётся с `testingType=BETA` |
| `stop-beta` | завершает бету: `beta_passed=true` → перенос в релиз, `false` → снять |

Защита от случайной публикации:

- `dry_run=true` по умолчанию — сборка и подпись без создания черновика;
- для `release`/`beta` нужно ввести `confirm=PUBLISH`;
- `manual` — публикация только после решения человека; `instant` — RuStore
  публикует сам после модерации;
- артефакты APK/AAB хранятся 14 дней, keystore — никогда.

### `RuStore moderation watch`

`schedule` каждые 6 часов плюс ручной запуск. Сравнивает статусы версий с
предыдущим снимком и присылает в Telegram события `ready`, `published`,
`rejected`. При `RUSTORE_AUTO_PUBLISH=true` и маркере `[YS-CI` в `whatsNew`
может опубликовать MANUAL-версию, прошедшую модерацию. По умолчанию выключено.

### `RuStore pipeline self-test`

`push`/`pull_request` по путям `scripts/rustore/**` и workflow-файлам.
Запускает 16 офлайн-тестов (подпись, retry, 401, 429, multipart, дедупликация,
редакция секретов) и проверяет YAML.

## 6. versionCode и защита от дублей

`versionCode = 1000 + github.run_number` (настраивается `RUSTORE_VERSION_OFFSET`).
`run_number` монотонно растёт в рамках workflow, поэтому код не повторяется.
Повторный запуск того же workflow использует тот же код и:

- если версия уже `ACTIVE` — сообщает `already_active` и ничего не делает;
- если `READY_FOR_PUBLICATION` — не пересоздаёт черновик;
- если `DRAFT` — переиспользует `versionId` и обновляет APK;
- если `TAKEN_FOR_MODERATION` — ждёт, а не создаёт дубль;
- если код меньше активного — останавливается с `VERSION_CODE_NOT_GREATER`.

Перед загрузкой проверяется, что код больше активного. Параллельные запуски
сериализуются `concurrency: rustore-release`. Старые версии не архивируются.

## 7. Ошибки, повторы, уведомления

- Retry: `408/425/429/500/502/503/504`, сетевые ошибки и таймауты; экспоненциальная
  задержка 1–30 с с jitter, учёт `Retry-After`, до 5 попыток. `401` — одно
  обновление JWE. `400/403` не повторяются: это ошибка запроса или прав ключа.
- Загрузка APK — потоковый multipart, повтор с переоткрытием файла. Ошибка
  «main apk file is already uploaded» трактуется как успешная идемпотентная
  повторная загрузка.
- Отчёт `rustore-submit-report.json` содержит только версии, статусы, SHA-256
  APK и тайминги; секретов там нет.
- Telegram: старт/успех/провал, отправка на модерацию, изменения статусов.
  Если секреты не заданы, шаг пишет `TELEGRAM_SKIPPED` и не валит сборку.

### Как подключить Telegram

1. В `@BotFather` выполнить `/newbot`, получить токен.
2. Добавить бота в личный чат или канал (в канале — администратором).
3. Написать боту сообщение и открыть
   `https://api.telegram.org/bot<TOKEN>/getUpdates`, взять `chat.id`.
4. Добавить `TELEGRAM_BOT_TOKEN` и `TELEGRAM_CHAT_ID` в GitHub Secrets.
5. Проверить: `python3 scripts/rustore/notify.py --text "YOURSANCTUARY test"`.

Токен не печатается и не попадает в отчёты: `notify.py` логирует только статус
отправки, а URL Bot API с токеном никогда не выводится.

## 8. Бета-тестирование

`mode=beta` создаёт черновик с `testingType=BETA`, загружает APK и отправляет
на модерацию. После одобрения бета-версия появляется в RuStore с меткой β;
подключиться может любой пользователь по ссылке из карточки (RuStore 1.80+).

Ограничение API: отдельного метода «начать бета-тестирование» в публичной
документации нет. Если после модерации тестирование не стартовало
автоматически, один раз нажмите «Начать тестирование» в RuStore Console.
Завершение тестирования автоматизировано: `mode=stop-beta`.

Открытая бета доступна только после первой основной публикации и только для
бесплатного приложения — оба условия совпадают с текущим продуктом.

## 9. Бесплатность

- GitHub Actions: публичный репозиторий, стандартные `ubuntu-24.04` runner —
  бесплатно.
- RuStore API и модерация — без оплаты.
- Telegram Bot API — бесплатно.
- Никаких платных сервисов, подписок или прокси не используется.

## 10. Runbook

1. `RuStore API - authorization and app state` (strict=false). Убедиться:
   `AUTH=OK`, `APP_FOUND=YES`, `ACTIVE_VERSION_CODE` есть.
2. Если активной версии нет — один раз опубликовать первую версию через
   RuStore Console. Без этого API-публикация невозможна.
3. Убедиться, что release gate каталога проходит: 90 уникальных клипов,
   все флаги `releaseVerified` выставлены. Сейчас это главный блокер.
4. `RuStore release`, `mode=verify`, `dry_run=true` — проверка сборки и подписи.
5. `RuStore release`, `mode=release`, `dry_run=true`, `confirm=PUBLISH` —
   собранный и подписанный APK/AAB без загрузки.
6. `RuStore release`, `mode=release`, `dry_run=false`, `confirm=PUBLISH`,
   `publish_type=manual` — черновик, APK, модерация. Публикация — вручную в
   Console после уведомления `ready`.
7. Для автоматической публикации после модерации — `publish_type=instant`.
8. Для беты — `mode=beta`; после проверки — `mode=stop-beta`, `beta_passed=true`.

### Первая публикация (bootstrap)

Public API не создаёт первый черновик, поэтому первый APK загружается вручную
один раз:

1. Добавить `ANDROID_*` секреты постоянного upload-keystore.
2. Дождаться, пока release gate каталога станет `PASS`.
3. Запустить `RuStore release`: `mode=release`, `dry_run=true`,
   `confirm=PUBLISH`. Сборка подпишет APK/AAB, но ничего не загрузит.
4. Скачать artifact `rustore-release-<run_id>`, взять `app-release.apk`.
5. В RuStore Console загрузить этот APK как первую версию приложения
   `Yoursanctuary`. Пакет должен быть `ru.yoursanctuary.android`, подпись —
   тот же upload key, `versionCode` — из artifact (`build-info.json`).
6. Повторить `RuStore API - authorization and app state`: появятся
   `PACKAGE_ASSIGNED=YES` и `ACTIVE_VERSION_CODE`.
7. Дальше использовать `mode=release`, `dry_run=false`, `confirm=PUBLISH`.

Если карточка RuStore уже привязана к другому пакету, исправить
`RUSTORE_PACKAGE_NAME` до первой загрузки: после публикации `applicationId`
менять нельзя.

## 11. Диагностика

| Симптом | Причина | Действие |
| --- | --- | --- |
| `AUTH=FAILED` + `SSL: CERTIFICATE_VERIFY_FAILED` | выбран `public-api-m.rustore.ru` с российским CA | оставить `public-api.rustore.ru`; не отключать TLS |
| `AUTH=FAILED` + `400 Range timestamp not valid` | часы runner ушли больше чем на 60 с | повторить; проверить NTP runner |
| `403` на метод API | у ключа нет этого метода | Console → API RuStore → редактировать ключ → добавить методы |
| `PACKAGE_NOT_ASSIGNED` | у карточки ещё нет пакета/активной версии | bootstrap через Console |
| `NO_ACTIVE_VERSION` | нет опубликованной версии | bootstrap через Console |
| `VERSION_CODE_NOT_GREATER` | `run_number` сбросился | задать `RUSTORE_VERSION_OFFSET` больше активного кода |
| `DRAFT_TESTING_TYPE_CONFLICT` | черновик уже создан для другого канала | завершить/удалить черновик в Console, повторить |
| `CATALOG_GATE=FAIL` | меньше 90 approved клипов | не публиковать; дождаться каталога |
| `TELEGRAM_SKIPPED` | нет секретов бота | добавить `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID` |

## 12. Текущие блокирующие факторы

1. **Каталог не готов**: `catalog.json` содержит 2 клипа и 0 approved,
   `verifyReleaseCatalog` требует 90. Релизная сборка осознанно падает.
2. **Нет пакета и активной версии в RuStore**: карточка `Yoursanctuary`
   (`appId=2063796926`) существует в статусе `NOT_PUBLISHED`, но `packageName`
   пуст. Первую версию нужно один раз загрузить через RuStore Console; Public
   API не создаёт первый черновик. После этого `packageName` появится и
   `package_name=ru.yoursanctuary.android` можно проверить повторно.
3. **Нет постоянного upload-keystore** в секретах. Пока не добавлены
   `ANDROID_KEYSTORE_BASE64` и пароли, режимы `release`/`beta` не начнут
   подписанную сборку. `verify` работает на эфемерном ключе.
4. **Telegram не настроен**: секреты `TELEGRAM_BOT_TOKEN`/`TELEGRAM_CHAT_ID`
   отсутствуют; уведомления тихо пропускаются.
5. **Первая бета** может потребовать одного нажатия «Начать тестирование» в
   Console, если API не запускает её автоматически.

Ни один из этих факторов не мешает проверить API, собрать инфраструктуру и
прогнать офлайн-тесты. Реальная публикация до готовности приложения не
запускалась.
