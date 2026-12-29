<p align="center">
  <img src="./extension/public/favicon.svg" alt="Logotipo de tcp-mqtt" width="96" height="96">
</p>

<h1 align="center">tcp-mqtt</h1>

<p align="center"><strong>Conecta clientes MQTT web a brokers por TCP</strong></p>

<p align="center">
  La extensión para Chromium crea un puente WSS local. Por ejemplo, MQTTX Web puede conectarse a Mosquitto en el puerto 1883 sin habilitar WebSocket en el broker.
</p>

<p align="center">
  <a href="#inicio-rápido"><img src="https://img.shields.io/badge/Chromium-extension-2563eb" alt="Extensión para Chromium"></a>
  <a href="#macos-apple-silicon-y-linux-x86-64"><img src="https://img.shields.io/badge/macOS-ARM64-475569" alt="Host para macOS ARM64"></a>
  <a href="#macos-apple-silicon-y-linux-x86-64"><img src="https://img.shields.io/badge/Linux-x86--64-475569" alt="Host para Linux x86-64"></a>
  <a href="#windows-x64"><img src="https://img.shields.io/badge/Windows-x64-475569" alt="Host para Windows x64"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-15803d" alt="Licencia MIT"></a>
</p>

<p align="center">
  <a href="#inicio-rápido"><strong>Inicio rápido</strong></a> ·
  <a href="#cómo-funciona">Diagrama del puente</a> ·
  <a href="#instalación-y-desinstalación-del-host">Comandos del host</a>
</p>

<p align="center">
  <a href="./README.md">English</a> · <a href="./README.ru.md">Русский</a> · <strong>Español</strong>
</p>

## Cómo funciona

```text
Navegador
┌─────────────────────┐  Native Messaging  ┌─────────────────────┐
│ Extensión tcp-mqtt  │ ◀────────────────▶ │ Host local en Go    │
└─────────────────────┘  órdenes · estado  │                     │
                                           │ Puente tcp-mqtt     │
┌─────────────────────┐        WSS         │                     │
│ Cliente MQTT web    │ ◀────────────────▶ │                     │
└─────────────────────┘                    └──────────┬──────────┘
                                                      ▲
                                                      │ TCP
                                                      ▼
                                           ┌─────────────────────┐
                                           │ Broker MQTT         │
                                           └─────────────────────┘
```

La extensión inicia el host local mediante Chromium Native Messaging. El cliente web se conecta al host por WSS. El host abre una conexión TCP con el broker y reenvía los paquetes MQTT en ambas direcciones.

## Inicio rápido

1. Instala **tcp-mqtt** desde Chrome Web Store.
2. Abre el panel de la extensión, copia el comando de instalación del host para tu sistema operativo y ejecútalo. El comando ya incluye el ID de la extensión.

El host está disponible para [macOS con Apple Silicon y Linux x86-64](#macos-apple-silicon-y-linux-x86-64), así como para [Windows x64](#windows-x64).

### Conexión a un broker

1. Introduce la dirección TCP del broker en el panel de la extensión, por ejemplo, `tcp://127.0.0.1:1883`. Indica el ID de cliente, el nombre de usuario y la contraseña si hace falta.
2. Haz clic en **Start bridge** y copia la dirección WSS del panel.
3. En MQTTX Web, selecciona `wss://` y copia el nombre del host y el puerto de esa dirección en los campos **Host** y **Port**.

<p align="center">
  <img src="./extension/public/disconnected.png" width="320" alt="El puente está desconectado y el panel de tcp-mqtt muestra los ajustes de conexión al broker.">
  <img src="./extension/public/connected.png" width="320" alt="El puente está conectado. El panel de tcp-mqtt muestra la dirección WSS local y los mensajes MQTT.">
</p>

### Sitios de confianza

La extensión autoriza estos clientes MQTT web de forma predeterminada.

| Cliente web | Origen de confianza |
| --- | --- |
| [MQTTX Web](https://mqttx.app/web-client/) | `https://mqttx.app` |
| [HiveMQ WebSocket Client](https://www.hivemq.com/demos/websocket-client/) | `https://www.hivemq.com` |
| [flespi MQTT Board](https://mqttboard.flespi.io/) | `https://mqttboard.flespi.io` |
| [Eclipse Paho JavaScript Utility](https://eclipse.dev/paho/clients/js/utility/index.html) | `https://eclipse.dev` |
| [mqtt-admin](https://hobbyquaker.github.io/mqtt-admin/) | `https://hobbyquaker.github.io` |

La extensión lee la lista de [trusted-origins.json](./extension/public/trusted-origins.json). Detén el puente para añadir o eliminar tus propios sitios en la pestaña **Trusted sites**. Las páginas HTTP y HTTPS en `localhost` y `127.0.0.1` se autorizan automáticamente en cualquier puerto.

### Error de conexión

<p align="center">
  <img src="./extension/public/connection-error.png" width="320" alt="El panel de tcp-mqtt muestra el estado Connection error">
</p>

> [!TIP]
> Si aparece el error `local_wss_setup_required` al iniciar el puente, [instala el host para tu sistema operativo](#instalación-y-desinstalación-del-host) y vuelve a iniciar el puente.

## Instalación y desinstalación del host

En el panel de la extensión, selecciona tu sistema operativo y copia el comando para instalar o desinstalar el host.

<p align="center">
  <img src="./extension/public/download.png" width="320" alt="Pantalla de instalación del host con un selector de sistema operativo y un botón para copiar el comando">
  <img src="./extension/public/uninstall.png" width="320" alt="Pantalla de desinstalación del host con un selector de sistema operativo y un botón para copiar el comando">
</p>

Las capturas muestran las indicaciones anteriores. Puedes iniciar el puente justo después de instalar el host y desinstalarlo con Chrome abierto.

Para la instalación manual, necesitas el ID de la extensión que aparece en `chrome://extensions`. Los comandos de abajo descargan el script y el binario del host desde el mismo commit de GitHub.

El instalador registra el host en el navegador y configura la confianza en el certificado WSS local.

### macOS (Apple Silicon) y Linux (x86-64)

Ejecuta los comandos con la misma cuenta de usuario que usa Chrome. Los scripts usan `sudo` para actualizar la confianza en el certificado. En Linux, instala `certutil` (`libnss3-tools` en Debian y Ubuntu, `nss-tools` en Fedora y RHEL) y el paquete del sistema `ca-certificates`.

<details>
<summary><strong>Instalar el host</strong></summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'Este comando es para macOS y Linux.' >&2; exit 1 ;;
esac
read -r -p 'ID de la extensión en chrome://extensions: ' extension_id </dev/tty

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'No se pudo obtener el commit de main.' >&2; exit 1; }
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
<summary>Desinstalar el host</summary>

```bash
bash <<'BASH'
set -euo pipefail

case "$(uname -s)" in
  Darwin) platform=macos; binary=tcp-mqtt-host-macos-arm64 ;;
  Linux) platform=linux; binary=tcp-mqtt-host-linux-amd64 ;;
  *) printf '%s\n' 'Este comando es para macOS y Linux.' >&2; exit 1 ;;
esac

curl_https() {
  curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' "$@"
}

repo=homoSanyok/tcp-mqtt
revision=$(curl_https -H 'Accept: application/vnd.github.sha' "https://api.github.com/repos/$repo/commits/main")
[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf '%s\n' 'No se pudo obtener el commit de main.' >&2; exit 1; }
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

Abre Windows PowerShell como administrador con la misma cuenta que usa Chrome.

<details>
<summary><strong>Instalar el host</strong></summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $extensionId = Read-Host 'ID de la extensión en chrome://extensions'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'No se pudo obtener el commit de main.' }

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
        if ($LASTEXITCODE -ne 0) { throw "El script de tcp-mqtt terminó con el código de error $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

<details>
<summary>Desinstalar el host</summary>

```powershell
& {
    $ErrorActionPreference = 'Stop'
    $repo = 'homoSanyok/tcp-mqtt'
    $revision = (Invoke-RestMethod "https://api.github.com/repos/$repo/commits/main").sha
    if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'No se pudo obtener el commit de main.' }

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
        if ($LASTEXITCODE -ne 0) { throw "El script de tcp-mqtt terminó con el código de error $LASTEXITCODE." }
    } finally {
        Remove-Item -LiteralPath $workDir -Recurse -Force
    }
}
```

</details>

## Desarrollo de la extensión

<details>
<summary>Ejecutar WXT y compilar para Chrome</summary>

Con Node.js 22.18 o posterior, inicia WXT en modo de desarrollo desde la raíz del repositorio.

```sh
npm ci
npm run start
```

WXT abre Chrome con un perfil persistente en `extension/.wxt/chrome-data` y vuelve a cargar la extensión al guardar archivos en `extension/`. Abre el panel de `tcp-mqtt` desde el menú de extensiones de Chrome. El marcado y los estilos del panel están en `extension/entrypoints/popup/`.

`npm run build` compila la extensión para Chrome en `extension/.output/chrome-mv3/`.

</details>

## Protocolo de Native Messaging

<details>
<summary>Formato de mensajes, órdenes y WebSocket</summary>

El host lee JSON en UTF-8 de `stdin` y lo escribe en `stdout`. Cada mensaje comienza con su longitud en bytes, codificada como un entero de 32 bits en el orden de bytes nativo de la plataforma.

El canal de Native Messaging acepta las siguientes órdenes.

```json
{"id":"1","type":"hello"}
{"id":"2","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"}}
{"id":"3","type":"publish","topic":"test/random","payload":"427"}
{"id":"4","type":"disconnect"}
{"id":"5","type":"status"}
```

Para `connect`, puedes indicar `username` y `password` en `connection`. El puerto MQTT predeterminado es el 1883. Mientras establece la conexión MQTT, el host inicia un servidor WebSocket en un puerto libre de `127.0.0.1`. Cuando ambos están listos, devuelve `wsUrl` con la dirección y un token de sesión.

```json
{"id":"2","ok":true,"wsUrl":"ws://127.0.0.1:49152/mqtt?token=SESSION_TOKEN"}
{"id":"2","ok":false,"error":"clientId is required"}
```

La orden `publish` utiliza la conexión MQTT que abrió `connect` en el mismo proceso. El host publica la cadena `payload` en el tema `topic` con QoS 1 y devuelve `ok: true` cuando el broker confirma el mensaje.

La orden `startBridge` indica la dirección TCP del broker e inicia el socket de escucha WSS. El host en Go se conecta al broker por TCP cuando recibe una conexión WebSocket. La orden `status` devuelve `connected: true` mientras el socket está activo.

Puedes indicar `clientId`, `username` y `password` en `connection`. Si indicas `clientId`, el host lo incluye en el paquete `CONNECT` saliente. Si indicas `username`, utiliza el nombre de usuario y la contraseña de `connection`. Cuando esos campos están vacíos, el host conserva los valores que envió el cliente. Una respuesta con `bridgeCredentials: true` indica que el host admite esa configuración.

```json
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"},"allowedOrigins":["https://mqttx.app"]}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

### WebSocket

Un cliente MQTT estándar se conecta a `wssUrl` mediante el subprotocolo WebSocket `mqtt`. El puente reenvía los datos binarios de MQTT entre WebSocket y la conexión TCP con el broker. Cada cliente tiene su propia sesión MQTT con su ID de cliente, sus credenciales y su versión del protocolo.

El socket de escucha de `startBridge` acepta conexiones WebSocket en cualquier ruta de la URL, sin token. Tanto `startBridge` como `connect` rechazan las solicitudes con un `Origin` ausente, `null` o sin autorización. Cada entrada de `allowedOrigins` indica un origen HTTP o HTTPS exacto con el esquema, el host y el puerto si difiere del predeterminado. Si la lista está vacía o se omite, se autorizan solo los orígenes locales de confianza automática. El host devuelve `originAllowlist: true` en la respuesta a `hello` cuando admite esta política.

La orden `connect` también admite un cliente que envía órdenes JSON como texto por WebSocket sin usar el subprotocolo MQTT.

```json
{"id":"1","type":"subscribe","topic":"test/#"}
{"id":"2","type":"publish","topic":"test/random","payload":"427"}
{"id":"3","type":"unsubscribe","topic":"test/#"}
```

La respuesta a una orden incluye su `id` y `ok`. Si falla, también incluye `error`. Los mensajes de las suscripciones llegan por separado con `type: "message"` y un `payload` de texto.

```json
{"id":"1","ok":true}
{"type":"message","topic":"test/random","payload":"427"}
```

Las suscripciones del cliente JSON pertenecen a la sesión MQTT 3.1.1 del host. Los clientes que usan el subprotocolo MQTT pueden volver a conectarse a la dirección de la respuesta mientras el puente siga activo. El host cierra el servidor WebSocket y las conexiones con el broker al recibir `disconnect` o cuando se cierra el canal de Native Messaging.

El panel envía `startBridge` y utiliza el valor de `wssUrl` de la respuesta.

Los clientes de Native Messaging pueden proporcionar su propio certificado mediante `webSocketTLS`, con rutas absolutas a los archivos PEM en `certFile` y `keyFile`.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"},"allowedOrigins":["https://mqttx.app"]}
```

Con esta configuración, `connect` devuelve `wsUrl` y `wssUrl` en el mismo puerto. El host en Go distingue HTTP de TLS a partir de los primeros bytes de la conexión entrante. El cliente MQTT puede usar cualquiera de las dos direcciones.

</details>

## Licencia

[MIT](./LICENSE)
