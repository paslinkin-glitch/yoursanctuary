# YOURSANCTUARY — проверка лицензий и прав на потоковое воспроизведение
Дата проверки: 2026-12-05. Scope: Android MVP, публичный бесплатный продукт, прямой streaming, без постоянного хранения видео, без функций стокового скачивания, без обучения AI на сторонних материалах. Это документальная проверка заявленных лицензий и условий, не юридическая гарантия и не письменное разрешение площадки.

## Решение
- Wikimedia Commons: предпочтительный источник MVP. Публичное воспроизведение отдельных файлов с CC0/CC BY разрешено согласно лицензиям. Hotlinking допустим, но не гарантирован; сервис, транслирующий пользовательские поисковые запросы напрямую (hot spider), в общем случае не допускается. Поиск ограниченными пакетами заранее, хранение только метаданных, не перенаправлять каждый пользовательский запрос. При live feed/масштабной нагрузке обратиться в Foundation. API: идентифицируемый User-Agent, throttling, без обхода блокировок. CC BY-SA можно использовать с соблюдением ShareAlike для адаптаций, но для MVP временно исключить ради упрощения контроля.
- Pixabay: документация API прямо разрешает встраивать видео по возвращаемым URL. Контент-лицензия ограничивает распространение standalone и конкурирующие сервисы. Драматургическая последовательность сама по себе не доказательство нового произведения. Требуется письменное подтверждение нашего конкретного сценария, действующий API key, 24h кеш запросов, без большого числа автоматических запросов; для CC0 до 2019 отдельная проверка. Не считать весь каталог одобренным.
- Pexels: разрешает использование в проектах, но ограничивает standalone, систематическое копирование и конкурирующие сервисы. Простое кадрирование, фильтр, изменение размера недостаточны. Прямой URL и бесплатность не устанавливают право на сервис массового просмотра. Требуется подтверждение конкретного формата. Новые ключи приостановлены по FAQ от 4 декабря 2026; лимиты тоже не увеличиваются в данный момент. Не продолжать массовый автоматизированный сбор.
- Coverr: коммерческая лицензия API распространяется на все уровни, бесплатный Demo требует атрибуции и tracking согласно условиям, Production предлагается на платных планах. У документации есть формулировка о small products; не утверждать абсолютный запрет бесплатного релиза. Требуется разъяснение разрешённости бесплатной production-интеграции конкретной ленты, стабильности playback URLs и условий API. Premium preview не лицензирован для использования. Бюджет $0 — не покупать.
- Mixkit: Free License разрешает проекты, Restricted License — только личные; условия запрещают массовое скачивание ботами, конкурирующие сервисы и каталогизацию как стоковый инвентарь. Разрешение нашей автоматической интеграции и playback URL не подтверждено, исключить из MVP.
## Индивидуальные лицензии (заявленная принадлежность: Own work)
| Файл | Автор | Лицензия | Статус |
|---|---|---|---|
| [Mt Nimrod Scenic Reserve - Waterfall on Nimrod Stream](https://commons.wikimedia.org/wiki/File:Mt_Nimrod_Scenic_Reserve_-_Waterfall_on_Nimrod_Stream_(video).webm) | David Nind | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) | LICENSE_VERIFIED, candidate |
| [Cascade de Syratu](https://commons.wikimedia.org/wiki/File:Cascade_de_Syratu.webm) | Arie m den toom | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | LICENSE_VERIFIED, candidate; обязательная атрибуция |
| [Piljski vodopad](https://commons.wikimedia.org/wiki/File:Piljski_vodopad.webm) | Vilena66 | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | LICENSE_VERIFIED; отложено до проверки ShareAlike |
Все три ранее подтвердили Range 206; 1080x1920, WebM. Декодирование Android и художественная пригодность не проверены. Не заявлять, что пользовательский каталог из 90 видео готов. Не считать аудиодорожку или изображённые объекты автоматически очищенными от сторонних прав; проверять отдельно. Для MVP отключать исходное аудио до проверки, собственный звук только с подтверждёнными правами. Нативность съёмки также требует проверки. Не публиковать до всех gate.
## Release gate
Каждому ролику: source, source_page, author, license_id, license_url, verified_at, playback_url, attribution, changes, audio_rights, third_party_rights_review, art_review, tech_review, distribution_review. Допуск только при подтверждении всех применимых gate; LICENSE_VERIFIED не равно RELEASE_APPROVED. Атрибуция CC BY в доступном разделе «Авторы и лицензии» с привязкой к ролику, именем, названием, ссылками и изменениями (если были). Исключить при takedown, удалении или сомнениях в происхождении. Не присваивать авторство. Не вводить DRM/договорные ограничения, противоречащие CC.
## Официальные источники
- https://commons.wikimedia.org/wiki/Commons:Reusing_content_outside_Wikimedia/technical/en
- https://foundation.wikimedia.org/wiki/Policy:Wikimedia_Foundation_API_Usage_Guidelines
- https://pixabay.com/api/docs/
- https://pixabay.com/service/terms/
- https://www.pexels.com/terms-of-service/
- https://help.pexels.com/hc/en-us/articles/900005880463-What-are-the-Terms-and-Conditions
- https://help.pexels.com/hc/en-us/articles/900004904026-How-do-I-get-an-API-key
- https://coverr.co/license/
- https://coverr.co/developers/
- https://mixkit.co/terms/
- https://mixkit.co/license/modal/videoFree/
- https://mixkit.co/license/modal/videoRestricted/

## Запрос на подтверждение (не отправлен)
Could you confirm whether YOURSANCTUARY, a free non-stock nature relaxation Android app, may display your original vertical videos as a curated, sequential immersive experience using authorized direct video URLs, without offering downloads or a searchable stock library, without storing video files, and using a bounded metadata catalogue? Please clarify public production use on a free plan, automated metadata discovery, attribution, and whether the described playback is permitted under standalone restrictions. No claim of approval until actual written response.
