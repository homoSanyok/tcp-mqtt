<p align="center">
  <img src="./extension/public/favicon.svg" alt="tcp-mqtt logo" width="96" height="96">
</p>

<h1 align="center">tcp-mqtt</h1>

<p align="center"><strong>Connect MQTT web clients to brokers over TCP</strong></p>

<p align="center">
  The Chromium extension creates a local WSS bridge. For example, MQTTX Web can connect to Mosquitto on port 1883 without enabling WebSocket on the broker.
</p>

<p align="center">
  <a href="#quick-start"><img src="https://img.shields.io/badge/Chromium-extension-2563eb" alt="Chromium extension"></a>
  <a href="#macos-apple-silicon-and-linux-x86-64"><img src="https://img.shields.io/badge/macOS-ARM64-475569" alt="Host for macOS ARM64"></a>
  <a href="#macos-apple-silicon-and-linux-x86-64"><img src="https://img.shields.io/badge/Linux-x86--64-475569" alt="Host for Linux x86-64"></a>
  <a href="#windows-x64"><img src="https://img.shields.io/badge/Windows-x64-475569" alt="Host for Windows x64"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-15803d" alt="MIT license"></a>
</p>

<p align="center">
  <a href="#quick-start"><strong>Quick start</strong></a> ·
  <a href="#how-it-works">Bridge diagram</a> ·
  <a href="#installing-and-uninstalling-the-host">Host commands</a>
</p>

<p align="center">
  <strong>English</strong> · <a href="./README.ru.md">Русский</a> · <a href="./README.es.md">Español</a>
</p>

## How it works

```text
Browser
┌─────────────────────┐  Native Messaging  ┌─────────────────────┐
│ tcp-mqtt extension  │ ◀────────────────▶ │ Local Go host       │
└─────────────────────┘ commands · status  │                     │
                                           │ tcp-mqtt bridge     │
┌─────────────────────┐        WSS         │                     │
│ MQTT web client     │ ◀────────────────▶ │                     │
└─────────────────────┘                    └──────────┬──────────┘
                                                      ▲
                                                      │ TCP
                                                      ▼
                                           ┌─────────────────────┐
                                           │ MQTT broker         │
                                           └─────────────────────┘
```

The extension starts the local host through Chromium Native Messaging. The web client connects to the host over WSS, and the host opens a TCP connection to the broker and forwards MQTT packets in both directions.

## Quick start

1. Install **tcp-mqtt** from the Chrome Web Store.
2. Open the extension popup, copy the host installation command for your operating system, and run it. The command already includes your extension ID.

The host is available for [macOS on Apple Silicon and Linux x86-64](#macos-apple-silicon-and-linux-x86-64), as well as [Windows x64](#windows-x64).

### Connecting to a broker

1. Enter the broker’s TCP address in the extension popup, for example `tcp://127.0.0.1:1883`. Enter a Client ID, username, and password if needed.
2. Click **Start bridge** and copy the WSS address from the popup.
3. In MQTTX Web, select `wss://` and copy the hostname and port from that address into the **Host** and **Port** fields.

<p align="center">
  <img src="./extension/public/disconnected.png" width="320" alt="The bridge is disconnected and the broker connection settings are available in the tcp-mqtt popup.">
  <img src="./extension/public/connected.png" width="320" alt="The bridge is connected. The tcp-mqtt popup shows the local WSS address and MQTT messages.">
</p>

### Trusted sites

The extension trusts these web MQTT clients by default.

| Web client | Trusted origin |
| --- | --- |
| [MQTTX Web](https://mqttx.app/web-client/) | `https://mqttx.app` |
| [HiveMQ WebSocket Client](https://www.hivemq.com/demos/websocket-client/) | `https://www.hivemq.com` |
| [flespi MQTT Board](https://mqttboard.flespi.io/) | `https://mqttboard.flespi.io` |
| [Eclipse Paho JavaScript Utility](https://eclipse.dev/paho/clients/js/utility/index.html) | `https://eclipse.dev` |
| [mqtt-admin](https://hobbyquaker.github.io/mqtt-admin/) | `https://hobbyquaker.github.io` |

The extension reads this list from [trusted-origins.json](./extension/public/trusted-origins.json). Stop the bridge to add or remove your own sites in the **Trusted sites** tab. HTTP and HTTPS pages on `localhost` and `127.0.0.1` are trusted automatically on any port.

### Connection error

<p align="center">
  <img src="./extension/public/connection-error.png" width="320" alt="The tcp-mqtt popup shows a Connection error status">
</p>

> [!TIP]
> If the popup asks you to trust the local WSS certificate, click **Trust certificate and start bridge** and approve any system prompt. On Linux, this requires NSS `certutil`.

## Installing and uninstalling the host

In the extension popup, select your operating system and copy the command to install or uninstall the host.

<p align="center">
  <img src="./extension/public/download.png" width="320" alt="Host installation screen with an operating system selector and a button to copy the command">
  <img src="./extension/public/uninstall.png" width="320" alt="Host uninstallation screen with an operating system selector and a button to copy the command">
</p>

The screenshots show the previous instructions. You can start the bridge immediately after installation and uninstall the host while Chrome is open.

For manual installation, you’ll need the extension ID from `chrome://extensions`. The commands below download the script and the prebuilt host binary from the same GitHub commit.

The installer registers the host with the browser and configures trust for the local WSS certificate.

### macOS (Apple Silicon) and Linux (x86-64)

Run the commands as the user who runs Chrome. The scripts use `sudo` to update certificate trust. On Linux, install `certutil` (`libnss3-tools` on Debian and Ubuntu, `nss-tools` on Fedora and RHEL) and the system package `ca-certificates`.

<details>
<summary><strong>Install the host</strong></summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'This command is for macOS and Linux.' >&2; exit 1 ;;
esac
read -r -p 'Extension ID from chrome://extensions: ' extension_id </dev/tty

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'Could not resolve the main commit.' >&2; exit 1; }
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
<summary>Uninstall the host</summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'This command is for macOS and Linux.' >&2; exit 1 ;;
esac

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'Could not resolve the main commit.' >&2; exit 1; }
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

Open Windows PowerShell as an administrator using the same account that runs Chrome.

<details>
<summary><strong>Install the host</strong></summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $extensionId = Read-Host 'Extension ID from chrome://extensions'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Could not resolve the main commit.' }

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
        if ($LASTEXITCODE -ne 0) { throw "The tcp-mqtt script failed with exit code $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

<details>
<summary>Uninstall the host</summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Could not resolve the main commit.' }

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
        if ($LASTEXITCODE -ne 0) { throw "The tcp-mqtt script failed with exit code $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

## Extension development

<details>
<summary>Run WXT and build for Chrome</summary>

With Node.js 22.18 or later, start WXT in development mode from the repository root.

```sh
npm ci
npm run start
```

WXT opens Chrome with a persistent profile at `extension/.wxt/chrome-data` and reloads the extension when you save files in `extension/`. Open the `tcp-mqtt` popup from Chrome’s extensions menu. The popup’s markup and styles are in `extension/entrypoints/popup/`.

`npm run build` builds the Chrome extension in `extension/.output/chrome-mv3/`.

</details>

## Native Messaging protocol

<details>
<summary>Message format, commands, and WebSocket</summary>

The host reads UTF-8 JSON from `stdin` and writes it to `stdout`. Each message starts with its length in bytes, encoded as a 32-bit integer in the platform’s native byte order.

The Native Messaging channel accepts the following commands.

```json
{"id":"1","type":"hello"}
{"id":"2","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"}}
{"id":"3","type":"publish","topic":"test/random","payload":"427"}
{"id":"4","type":"disconnect"}
{"id":"5","type":"status"}
```

For `connect`, you can pass `username` and `password` in `connection`. The default MQTT port is 1883. While connecting to MQTT, the host also starts a WebSocket server on an available port on `127.0.0.1`. Once both are ready, the host returns `wsUrl` with the address and a session token.

```json
{"id":"2","ok":true,"wsUrl":"ws://127.0.0.1:49152/mqtt?token=SESSION_TOKEN"}
{"id":"2","ok":false,"error":"clientId is required"}
```

The `publish` command uses the MQTT connection opened by `connect` in the same process. The host publishes the `payload` string to `topic` with QoS 1 and returns `ok: true` when the broker acknowledges the message.

The `startBridge` command specifies the broker’s TCP address and starts the WSS listener. The Go host connects to the broker over TCP when a WebSocket client connects. The `status` command returns `connected: true` while the listener is active.

You can set `clientId`, `username`, and `password` in `connection`. The host inserts `clientId` into the outgoing `CONNECT` packet when present. If `username` is set, the host uses the username and password from `connection`. When these fields are empty, the host preserves the values sent by the client. A response with `bridgeCredentials: true` indicates support for these settings.

```json
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"},"allowedOrigins":["https://mqttx.app"]}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

### WebSocket

A standard MQTT client connects to `wssUrl` using the `mqtt` WebSocket subprotocol. The bridge forwards binary MQTT data between the WebSocket and the TCP connection to the broker. Each client has its own MQTT session with a Client ID, credentials, and protocol version.

The `startBridge` listener accepts any URL path without a token. Both `startBridge` and `connect` reject handshakes with a missing, `null`, or untrusted `Origin`. Each `allowedOrigins` entry is an exact HTTP or HTTPS origin with the scheme, host, and any non-default port. An omitted or empty list permits only the automatically trusted local origins. The `hello` reply includes `originAllowlist: true` when the host supports this policy.

The `connect` command also supports a single client that sends JSON commands as text over WebSocket without the MQTT subprotocol.

```json
{"id":"1","type":"subscribe","topic":"test/#"}
{"id":"2","type":"publish","topic":"test/random","payload":"427"}
{"id":"3","type":"unsubscribe","topic":"test/#"}
```

A command response contains its `id` and `ok`. On failure it also contains `error`. Subscription messages arrive separately with `type: "message"` and a text `payload`.

```json
{"id":"1","ok":true}
{"type":"message","topic":"test/random","payload":"427"}
```

The JSON client’s subscriptions belong to the host’s MQTT 3.1.1 session. Clients using the MQTT subprotocol can reconnect to the returned address while the bridge is active. The host closes the WebSocket server and broker connections on `disconnect` or when the Native Messaging channel closes.

The extension popup sends `startBridge` and uses the returned `wssUrl`.

Native Messaging clients can provide their own certificate through `webSocketTLS` using absolute `certFile` and `keyFile` paths to PEM files.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"},"allowedOrigins":["https://mqttx.app"]}
```

With this setting, `connect` returns `wsUrl` and `wssUrl` on the same port. The Go host distinguishes HTTP from TLS using the first bytes of the incoming connection. An MQTT client can use either address.

</details>

## License

[MIT](./LICENSE)
