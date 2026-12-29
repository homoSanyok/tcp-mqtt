<p align="center">
  <img src="./extension/public/favicon.svg" alt="Логотип tcp-mqtt" width="96" height="96">
</p>

<h1 align="center">tcp-mqtt</h1>

<p align="center"><strong>Подключай веб-клиенты MQTT к брокерам по TCP</strong></p>

<p align="center">
  Расширение Chromium создаёт локальный WSS-мост. Например, MQTTX Web может подключиться к Mosquitto на порту 1883 без настройки WebSocket на брокере.
</p>

<p align="center">
  <a href="#быстрый-старт"><img src="https://img.shields.io/badge/Chromium-extension-2563eb" alt="Расширение для Chromium"></a>
  <a href="#macos-apple-silicon-и-linux-x86-64"><img src="https://img.shields.io/badge/macOS-ARM64-475569" alt="Хост для macOS ARM64"></a>
  <a href="#macos-apple-silicon-и-linux-x86-64"><img src="https://img.shields.io/badge/Linux-x86--64-475569" alt="Хост для Linux x86-64"></a>
  <a href="#windows-x64"><img src="https://img.shields.io/badge/Windows-x64-475569" alt="Хост для Windows x64"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-15803d" alt="Лицензия MIT"></a>
</p>

<p align="center">
  <a href="#быстрый-старт"><strong>Быстрый старт</strong></a> ·
  <a href="#как-это-работает">Схема моста</a> ·
  <a href="#установка-и-удаление-хоста">Команды для хоста</a>
</p>

<p align="center">
  <a href="./README.md">English</a> · <strong>Русский</strong> · <a href="./README.es.md">Español</a>
</p>

## Как это работает

```text
Браузер
┌─────────────────────┐  Native Messaging  ┌─────────────────────┐
│ Расширение tcp-mqtt │ ◀────────────────▶ │ Локальный Go-хост   │
└─────────────────────┘  команды · статус  │                     │
                                           │ Мост tcp-mqtt       │
┌─────────────────────┐        WSS         │                     │
│ Веб-клиент MQTT     │ ◀────────────────▶ │                     │
└─────────────────────┘                    └──────────┬──────────┘
                                                      ▲
                                                      │ TCP
                                                      ▼
                                           ┌─────────────────────┐
                                           │ MQTT-брокер         │
                                           └─────────────────────┘
```

Расширение запускает локальный хост через Chromium Native Messaging. Веб-клиент подключается к хосту по WSS, а хост открывает для него TCP-соединение с брокером и передаёт MQTT-пакеты в обе стороны.

## Быстрый старт

1. Установи **tcp-mqtt** из Chrome Web Store.
2. Открой окно расширения, скопируй команду установки хоста для своей ОС и выполни её. Команда уже содержит ID расширения.

Хост доступен для [macOS на Apple Silicon и Linux x86-64](#macos-apple-silicon-и-linux-x86-64), а также для [Windows x64](#windows-x64).

### Подключение к брокеру

1. В окне расширения введи TCP-адрес брокера, например `tcp://127.0.0.1:1883`. При необходимости укажи Client ID, логин и пароль.
2. Нажми **Запустить мост** и скопируй WSS-адрес из окна расширения.
3. В MQTTX Web выбери `wss://` и перенеси хост и порт из полученного адреса в поля **Host** и **Port**.

<p align="center">
  <img src="./extension/public/disconnected.png" width="320" alt="Мост отключён. В окне tcp-mqtt доступны параметры подключения к брокеру.">
  <img src="./extension/public/connected.png" width="320" alt="Мост подключён. В окне tcp-mqtt видны локальный WSS-адрес и MQTT-сообщения.">
</p>

### Доверенные сайты

Расширение доверяет этим веб-клиентам MQTT по умолчанию.

| Веб-клиент | Доверенный `Origin` |
| --- | --- |
| [MQTTX Web](https://mqttx.app/web-client/) | `https://mqttx.app` |
| [HiveMQ WebSocket Client](https://www.hivemq.com/demos/websocket-client/) | `https://www.hivemq.com` |
| [flespi MQTT Board](https://mqttboard.flespi.io/) | `https://mqttboard.flespi.io` |
| [Eclipse Paho JavaScript Utility](https://eclipse.dev/paho/clients/js/utility/index.html) | `https://eclipse.dev` |
| [mqtt-admin](https://hobbyquaker.github.io/mqtt-admin/) | `https://hobbyquaker.github.io` |

Расширение читает список из [trusted-origins.json](./extension/public/trusted-origins.json). Чтобы добавить или удалить свой сайт во вкладке **Trusted sites**, останови мост. HTTP- и HTTPS-страницы на `localhost` и `127.0.0.1` автоматически разрешены на любом порту.

### Ошибка подключения

<p align="center">
  <img src="./extension/public/connection-error.png" width="320" alt="В окне tcp-mqtt отображается статус Connection error">
</p>

> [!TIP]
> Если при запуске моста появляется ошибка `local_wss_setup_required`, [установи хост для своей ОС](#установка-и-удаление-хоста) и снова запусти мост.

## Установка и удаление хоста

В окне расширения можно выбрать ОС и скопировать команду установки или удаления хоста.

<p align="center">
  <img src="./extension/public/download.png" width="320" alt="Экран установки хоста с выбором ОС и кнопкой копирования команды">
  <img src="./extension/public/uninstall.png" width="320" alt="Экран удаления хоста с выбором ОС и кнопкой копирования команды">
</p>

На скриншотах остались прежние подсказки. После установки можно сразу запустить мост, а удалить хост можно при открытом Chrome.

Для ручной установки понадобится ID расширения со страницы `chrome://extensions`. Команды ниже скачивают скрипт и готовый бинарник хоста из одного коммита в GitHub.

Скрипт установки регистрирует хост в браузере и добавляет доверие к локальному WSS-сертификату.

### macOS (Apple Silicon) и Linux (x86-64)

Запускай команды под пользователем, который запускает Chrome. Для настройки доверия скрипты вызовут `sudo`. На Linux нужны `certutil` (`libnss3-tools` на Debian и Ubuntu, `nss-tools` на Fedora и RHEL) и системный пакет `ca-certificates`.

<details>
<summary><strong>Установить хост</strong></summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'Команда предназначена для macOS и Linux.' >&2; exit 1 ;;
esac
read -r -p 'ID расширения из chrome://extensions: ' extension_id </dev/tty

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'Не удалось получить коммит main.' >&2; exit 1; }
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/tcp-mqtt.XXXXXXXX")
trap 'rm -rf -- "$work_dir"' EXIT
mkdir "$work_dir/scripts" "$work_dir/host"

script="scripts/install-$platform.sh"
for file in "$script" scripts/host-unix.sh "host/$binary"; do
  curl_https "https://raw.githubusercontent.com/$repo/$revision/$file" -o "$work_dir/$file"
done
chmod u+x "$work_dir/host/$binary"
bash "$work_dir/$script" "$extension_id" </dev/tty
BASH
```

</details>

<details>
<summary>Удалить хост</summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'Команда предназначена для macOS и Linux.' >&2; exit 1 ;;
esac

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'Не удалось получить коммит main.' >&2; exit 1; }
work_dir=$(mktemp -d "${TMPDIR:-/tmp}/tcp-mqtt.XXXXXXXX")
trap 'rm -rf -- "$work_dir"' EXIT
mkdir "$work_dir/scripts" "$work_dir/host"

script="scripts/uninstall-$platform.sh"
for file in "$script" scripts/host-unix.sh "host/$binary"; do
  curl_https "https://raw.githubusercontent.com/$repo/$revision/$file" -o "$work_dir/$file"
done
chmod u+x "$work_dir/host/$binary"
bash "$work_dir/$script" </dev/tty
BASH
```

</details>

### Windows (x64)

Открой Windows PowerShell от имени администратора под той же учётной записью, из которой запускаешь Chrome.

<details>
<summary><strong>Установить хост</strong></summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $extensionId = Read-Host 'ID расширения из chrome://extensions'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Не удалось получить коммит main.' }

    $workDir = Join-Path ([IO.Path]::GetTempPath()) ('tcp-mqtt-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $workDir | Out-Null
    try {
        New-Item -ItemType Directory -Path "$workDir/scripts", "$workDir/host" | Out-Null
        $script = 'scripts/install-windows.ps1'
        foreach ($file in $script, 'host/tcp-mqtt-host-windows-amd64.exe') {
            Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/$repo/$revision/$file" -OutFile (Join-Path $workDir $file)
        }
        $scriptPath = Join-Path $workDir $script
        Unblock-File -LiteralPath $scriptPath
        powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $scriptPath -ExtensionId $extensionId
        if ($LASTEXITCODE -ne 0) { throw "Ошибка скрипта tcp-mqtt, код $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

<details>
<summary>Удалить хост</summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Не удалось получить коммит main.' }

    $workDir = Join-Path ([IO.Path]::GetTempPath()) ('tcp-mqtt-' + [Guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $workDir | Out-Null
    try {
        New-Item -ItemType Directory -Path "$workDir/scripts", "$workDir/host" | Out-Null
        $script = 'scripts/uninstall-windows.ps1'
        foreach ($file in $script, 'host/tcp-mqtt-host-windows-amd64.exe') {
            Invoke-WebRequest -UseBasicParsing -Uri "https://raw.githubusercontent.com/$repo/$revision/$file" -OutFile (Join-Path $workDir $file)
        }
        $scriptPath = Join-Path $workDir $script
        Unblock-File -LiteralPath $scriptPath
        powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $scriptPath
        if ($LASTEXITCODE -ne 0) { throw "Ошибка скрипта tcp-mqtt, код $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

## Разработка расширения

<details>
<summary>Запуск WXT и сборка для Chrome</summary>

Из корня проекта с Node.js 22.18 или новее запусти dev-режим WXT.

```sh
npm ci
npm run start
```

WXT открывает Chrome с постоянным профилем `extension/.wxt/chrome-data` и обновляет расширение при сохранении файлов в `extension/`. Открой popup `tcp-mqtt` в меню расширений. Его разметка и стили находятся в `extension/entrypoints/popup/`.

`npm run build` собирает расширение для Chrome в `extension/.output/chrome-mv3/`.

</details>

## Протокол Native Messaging

<details>
<summary>Формат сообщений, команды и WebSocket</summary>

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
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"},"allowedOrigins":["https://mqttx.app"]}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

### WebSocket

Стандартный MQTT-клиент подключается к `wssUrl` и использует WebSocket-подпротокол `mqtt`. Мост передаёт двоичные данные MQTT в TCP-соединение с брокером и обратно. У каждого клиента свой MQTT-сеанс с его Client ID, учётными данными и версией протокола.

Слушатель `startBridge` принимает WebSocket на любом пути без токена. Для `startBridge` и `connect` хост отклоняет рукопожатие, если `Origin` отсутствует, равен `null` или не входит в список доверенных. Записи `allowedOrigins` содержат точные HTTP- или HTTPS-источники со схемой, хостом и портом, если он отличается от стандартного. Если список пуст или отсутствует, разрешены только автоматически доверенные локальные адреса. Хост с поддержкой этой политики возвращает `originAllowlist: true` в ответ на `hello`.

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

Расширение отправляет `startBridge` и использует `wssUrl` из ответа.

Клиенты Native Messaging могут также выбрать свой сертификат через `webSocketTLS` с абсолютными путями `certFile` и `keyFile` к PEM-файлам.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"},"allowedOrigins":["https://mqttx.app"]}
```

С этой настройкой `connect` возвращает `wsUrl` и `wssUrl` с одним портом. Go распознаёт HTTP и TLS по началу входящего соединения. MQTT-клиент может использовать любой из этих адресов.

</details>

## Лицензия

[MIT](./LICENSE)
