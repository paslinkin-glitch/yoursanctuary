# Подпись YOURSANCTUARY: постоянный upload-ключ

Цель — один постоянный ключ подписи на всё время жизни приложения. Потеря
ключа означает невозможность обновить уже опубликованное приложение в RuStore
(и в Google Play, если ключ используется как upload key). Ключ не хранится в
репозитории и не попадает в артефакты CI.

## 1. Один раз создать keystore

Делать это нужно на доверенной машине владельца, не в CI и не в чате. Java
`keytool` входит в JDK 17 (Android Studio → Embedded JDK, либо обычный JDK).

```bash
keytool -genkeypair \
  -keystore yoursanctuary-upload.p12 \
  -storetype PKCS12 \
  -alias yoursanctuary \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -dname "CN=YOURSANCTUARY, O=YOURSANCTUARY, C=RU"
```

Пароли придумать длинные и разные. Сохранить их в менеджере паролей.

Проверить сертификат и получить SHA-256:

```bash
keytool -list -v -keystore yoursanctuary-upload.p12 -alias yoursanctuary
```

Строка `SHA256:` — это `ANDROID_CERT_SHA256`; в CI отпечаток сравнивается с
сертификатом собранного APK, чтобы исключить случайную подпись чужим ключом.

## 2. Загрузить секреты в GitHub

Base64 без переносов строк:

```bash
base64 -w0 yoursanctuary-upload.p12 > yoursanctuary-upload.p12.b64
```

GitHub → Settings → Secrets and variables → Actions → New repository secret:

| Имя | Значение |
| --- | --- |
| `ANDROID_KEYSTORE_BASE64` | содержимое `yoursanctuary-upload.p12.b64` |
| `ANDROID_KEYSTORE_PASSWORD` | пароль хранилища |
| `ANDROID_KEY_ALIAS` | `yoursanctuary` |
| `ANDROID_KEY_PASSWORD` | пароль ключа (если отличается) |
| `ANDROID_KEYSTORE_TYPE` | `PKCS12` |
| `ANDROID_CERT_SHA256` | SHA-256 из `keytool -list -v` |

После загрузки удалить `.b64` и `.p12` из рабочей папки или перенести в
зашифрованный офлайн-архив. В репозиторий они не попадают: `*.p12`, `*.jks`,
`*.keystore` в `.gitignore`.

## 3. Резервные копии

Минимум три независимые копии:

1. менеджер паролей (файл + пароль);
2. зашифрованный архив на другом носителе;
3. распечатанный/офлайн-конверт у владельца.

GitHub Secrets — не резервная копия: значение секрета нельзя прочитать обратно.
Если keystore потерян, останется только загрузить новую версию с новым
`applicationId` либо проходить процедуру смены ключа в магазине (если она
доступна).

## 4. Google Play на будущее

- Новые приложения в Google Play обязаны использовать Play App Signing.
  Загружается не финальный ключ, а upload key (AAB подписывается им), Google
  переподписывает приложение своим app signing key.
- Для Google Play собирается `bundleRelease` (`.aab`), для RuStore — `.apk`.
  Оба артефакта подписываются одним и тем же upload-ключом из CI.
- Один и тот же `versionCode` должен быть больше предыдущего и в RuStore, и в
  Google Play. В pipeline используется единая серия `1000 + run_number`;
  не публикуйте локальные сборки с меньшим кодом.
- Подписи RuStore-APK и Google Play-версии могут различаться: Google
  переподписывает AAB. Пользователь не сможет обновить приложение «через
  магазин» с другой подписью; это нормальное ограничение двух магазинов.
- Если позже понадобится сменить upload key, Google Play позволяет
  запросить смену upload key без смены app signing key; в RuStore ключ
  меняется через поддержку/консоль. Храните старый ключ, пока все устройства
  не обновятся.

## 5. Что делает CI

- Режим `verify`: генерирует **временный** ключ в `$RUNNER_TEMP` только для
  `signingReport`. Он не публикуется и не является ключом приложения.
- Режимы `release`/`beta`: декодирует `ANDROID_KEYSTORE_BASE64` в
  `$RUNNER_TEMP/ys-release.p12`, ставит права `600`, передаёт путь и пароли
  через переменные окружения Gradle. После job файл удаляется вместе с runner.
- `apksigner verify --print-certs` проверяет подпись; при заданном
  `ANDROID_CERT_SHA256` сборка падает, если отпечаток не совпал.
- `aapt2 dump badging` проверяет фактический `versionCode` APK.
- APK, AAB и `SHA256SUMS.txt` попадают в артефакт на 14 дней. Keystore,
  пароли и JWE-токены в артефакты не попадают.

## 6. Чего делать нельзя

- Коммитить `.p12`, `.jks`, `.keystore`, base64-строку ключа, пароль.
- Печатать keystore/пароль в логах, issue, Telegram.
- Подписывать релиз debug-ключом.
- Менять `applicationId` после первой публикации.
- Использовать разные ключи для RuStore и Google Play, если планируется
  перенос пользователей между магазинами.
