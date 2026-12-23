# tcp-mqtt host

Компонент `host` для Chromium Native Messaging. Для сборки нужен Go 1.24.0 или новее. Из каталога `host/` выполните `go build -o tcp-mqtt-host .`.

`host` читает и пишет UTF-8 JSON через `stdin` и `stdout`. Перед каждым сообщением записывается его длина в байтах как 32-битное число в порядке байтов платформы.

По каналу Native Messaging доступны следующие команды.

```json
{"id":"1","type":"hello"}
{"id":"2","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"}}
{"id":"3","type":"publish","topic":"test/random","payload":"427"}
{"id":"4","type":"disconnect"}
{"id":"5","type":"status"}
```

Для `connect` можно передать `username` и `password` внутри `connection`. Порт MQTT по умолчанию — 1883. Одновременно с подключением к MQTT хост запускает WebSocket-сервер на свободном порту `127.0.0.1`. Успешный ответ приходит, когда обе стороны готовы. Он содержит `wsUrl` с адресом и токеном текущей сессии.

```json
{"id":"2","ok":true,"wsUrl":"ws://127.0.0.1:49152/mqtt?token=SESSION_TOKEN"}
{"id":"2","ok":false,"error":"clientId is required"}
```

Команда `publish` использует MQTT-соединение, открытое командой `connect` в том же процессе. `host` публикует строку `payload` в топик `topic` с QoS 1 и возвращает `ok: true` после подтверждения от брокера.

Команда `startBridge` указывает TCP-адрес брокера и запускает слушатель WSS. Go-хост соединяется с брокером по TCP при входящем WebSocket-подключении. Команда `status` возвращает `connected: true`, пока слушатель активен.

В `connection` можно указать `clientId`, `username` и `password`. Если задан `clientId`, Go-хост подставляет его в исходящий `CONNECT`. Если задан `username`, хост использует логин и пароль из `connection`. Когда эти поля пустые, хост сохраняет параметры, которые передал клиент. Ответ `bridgeCredentials: true` означает, что хост поддерживает эти настройки.

```json
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"}}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

## WebSocket

Стандартный MQTT-клиент подключается к `wssUrl` и использует WebSocket-подпротокол `mqtt`. Мост передаёт двоичные данные MQTT в TCP-соединение с брокером и обратно. У каждого клиента свой MQTT-сеанс с его Client ID, учётными данными и версией протокола.

В MQTTX Web выберите `wss://`, укажите `localhost` в поле Host и порт из popup в поле Port. Слушатель принимает WebSocket на любом пути без токена. Логин и пароль брокера можно задать в popup.

Обычная команда `connect` также поддерживает одного клиента с текстовыми JSON-командами через WebSocket без MQTT-подпротокола.

```json
{"id":"1","type":"subscribe","topic":"test/#"}
{"id":"2","type":"publish","topic":"test/random","payload":"427"}
{"id":"3","type":"unsubscribe","topic":"test/#"}
```

Ответ на команду содержит её `id` и `ok`. При ошибке приходит `error`. Сообщения из подписок приходят отдельно с `type: "message"` и текстовым `payload`.

```json
{"id":"1","ok":true}
{"type":"message","topic":"test/random","payload":"427"}
```

Подписки JSON-клиента живут в MQTT 3.1.1-сессии хоста. Клиенты с MQTT-подпротоколом могут переподключаться к адресу из ответа, пока мост активен. Команда `disconnect` и закрытие канала Native Messaging закрывают WebSocket-сервер и подключения к брокеру.

Popup отправляет `startBridge` и использует `wssUrl` из ответа. Если действующего доверенного сертификата ещё нет, хост возвращает `local_wss_setup_required`. Кнопка «Разрешить WSS и запустить мост» отправляет команду с `authorizeLocalWss: true`. Хост создаёт или обновляет сертификат для `localhost` и запрашивает доверие к нему в связке ключей пользователя macOS. После подтверждения Go запускает мост. [Настройки доверия в macOS](https://support.apple.com/en-au/guide/mac-help/mchlp2824/mac)

Клиенты Native Messaging могут также выбрать свой сертификат через `webSocketTLS` с абсолютными путями `certFile` и `keyFile` к PEM-файлам.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"}}
```

С этой настройкой `connect` возвращает `wsUrl` и `wssUrl` с одним портом. Go распознаёт HTTP и TLS по началу входящего соединения. MQTT-клиент может использовать любой из этих адресов.
