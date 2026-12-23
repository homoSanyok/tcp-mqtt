<p align="center">
  <strong>English</strong> · <a href="./README.ru.md">Русский</a> · <a href="./README.es.md">Español</a>
</p>

<p align="center">
  <img src="./extension/public/favicon.svg" alt="tcp-mqtt logo" width="96" height="96">
</p>

<h1 align="center">tcp-mqtt</h1>

<p align="center"><strong>MQTT over TCP for web clients</strong></p>

<p align="center">
  <a href="#installing-and-uninstalling-the-host"><img src="https://img.shields.io/badge/Chromium-extension-2563eb" alt="Chromium extension"></a>
  <a href="#macos-apple-silicon-and-linux-x86-64"><img src="https://img.shields.io/badge/macOS-ARM64-475569" alt="Host for macOS ARM64"></a>
  <a href="#macos-apple-silicon-and-linux-x86-64"><img src="https://img.shields.io/badge/Linux-x86--64-475569" alt="Host for Linux x86-64"></a>
  <a href="#windows-x64"><img src="https://img.shields.io/badge/Windows-x64-475569" alt="Host for Windows x64"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-15803d" alt="MIT license"></a>
</p>

This Chromium extension connects existing web-based MQTT clients to brokers that listen for MQTT over TCP. For example, enter the local WSS URL from the extension in MQTTX Web to connect to Mosquitto on port `1883`.

## How it works

Browser-based MQTT clients can connect over WebSocket. Connecting to a broker’s MQTT port requires a local process with TCP access. Chromium starts that process, a host written in Go, through Native Messaging.

- The extension sends the broker address, connection settings, and start and disconnect commands to the host. It displays the bridge status and local address.
- The host reads commands from `stdin` and writes responses to `stdout`. It opens a local WSS listener, opens a TCP connection to the broker for each WebSocket client, and forwards MQTT packets in both directions.
- If you set a Client ID or credentials in the popup, the host uses them in the MQTT `CONNECT` packet. It closes the local WSS listener and TCP connections to the broker when it receives `disconnect` or when the Native Messaging channel closes.
- The host can also open its own MQTT session to publish and subscribe using JSON commands. See the [Native Messaging protocol](#native-messaging-protocol) for details.

## Installing and uninstalling the host

Install tcp-mqtt from the Chrome Web Store. Open the extension popup and copy the command for your operating system. The install command in the popup includes your extension ID. The commands below download the script and the prebuilt host binary from the same GitHub commit. The install commands prompt for the extension ID shown on `chrome://extensions`.

The installer registers the host with the browser and configures trust for the local WSS certificate. Restart Chrome after installing the host. Close Chrome before uninstalling it.

### macOS (Apple Silicon) and Linux (x86-64)

Run the commands as the user who runs Chrome. The scripts use `sudo` to update certificate trust. On Linux, install `certutil` (`libnss3-tools` on Debian and Ubuntu, `nss-tools` on Fedora and RHEL) and the system package `ca-certificates`.

**Install**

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

**Uninstall**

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

### Windows (x64)

Open Windows PowerShell as an administrator using the same account that runs Chrome.

**Install**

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

**Uninstall**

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

## Connecting to a broker

1. Enter the broker’s TCP address in the extension popup, for example `tcp://127.0.0.1:1883`. Enter a Client ID, username, and password if needed.
2. Click **Start bridge**.
3. Copy the WSS address from the popup. In MQTTX Web, select `wss://`, enter `localhost` in the Host field, and enter the port from the address in the Port field, for example `1883`.

## Extension development

With Node.js 22.18 or later, start WXT in development mode from the repository root.

```sh
npm ci
npm run start
```

WXT opens Chrome with a persistent profile at `extension/.wxt/chrome-data` and reloads the extension when you save files in `extension/`. Open the `tcp-mqtt` popup from Chrome’s extensions menu. The popup’s markup and styles are in `extension/entrypoints/popup/`.

`npm run build` builds the Chrome extension in `extension/.output/chrome-mv3/`.

## Native Messaging protocol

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
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"}}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

### WebSocket

A standard MQTT client connects to `wssUrl` using the `mqtt` WebSocket subprotocol. The bridge forwards binary MQTT data between the WebSocket and the TCP connection to the broker. Each client has its own MQTT session with a Client ID, credentials, and protocol version.

The listener accepts WebSocket connections on any URL path without a token.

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

The extension popup sends `startBridge` and uses the returned `wssUrl`. If the host returns `local_wss_setup_required`, run the [host installer for your operating system](#installing-and-uninstalling-the-host), restart Chrome, and start the bridge again.

Native Messaging clients can provide their own certificate through `webSocketTLS` using absolute `certFile` and `keyFile` paths to PEM files.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"}}
```

With this setting, `connect` returns `wsUrl` and `wssUrl` on the same port. The Go host distinguishes HTTP from TLS using the first bytes of the incoming connection. An MQTT client can use either address.
