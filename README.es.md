<p align="center">
  <a href="./README.md">English</a> · <a href="./README.ru.md">Русский</a> · <strong>Español</strong>
</p>

<p align="center">
  <img src="./extension/public/favicon.svg" alt="Logotipo de tcp-mqtt" width="96" height="96">
</p>

<h1 align="center">tcp-mqtt</h1>

<p align="center"><strong>MQTT sobre TCP para clientes web</strong></p>

<p align="center">
  <a href="#instalación-y-desinstalación-del-host"><img src="https://img.shields.io/badge/Chromium-extension-2563eb" alt="Extensión para Chromium"></a>
  <a href="#macos-apple-silicon-y-linux-x86-64"><img src="https://img.shields.io/badge/macOS-ARM64-475569" alt="Host para macOS ARM64"></a>
  <a href="#macos-apple-silicon-y-linux-x86-64"><img src="https://img.shields.io/badge/Linux-x86--64-475569" alt="Host para Linux x86-64"></a>
  <a href="#windows-x64"><img src="https://img.shields.io/badge/Windows-x64-475569" alt="Host para Windows x64"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-15803d" alt="Licencia MIT"></a>
</p>

Esta extensión para Chromium conecta clientes MQTT web con brokers que escuchan conexiones MQTT sobre TCP. Por ejemplo, introduce en MQTTX Web la URL WSS local de la extensión para conectarte a Mosquitto en el puerto `1883`.

## Cómo funciona

Los clientes MQTT que se ejecutan en el navegador pueden conectarse por WebSocket. Para conectarse al puerto MQTT de un broker hace falta un proceso local con acceso a TCP. Chromium inicia ese proceso, un host escrito en Go, mediante Native Messaging.

- La extensión envía al host la dirección del broker, la configuración de conexión y las órdenes de inicio y desconexión. También muestra el estado del puente y su dirección local.
- El host lee las órdenes de `stdin` y escribe las respuestas en `stdout`. Abre un socket de escucha WSS local, establece una conexión TCP con el broker para cada cliente WebSocket y reenvía paquetes MQTT en ambas direcciones.
- Si indicas un ID de cliente o credenciales en el panel de la extensión, el host los usa en el paquete MQTT `CONNECT`. Cierra el socket de escucha WSS local y las conexiones TCP con el broker cuando recibe `disconnect` o se cierra el canal de Native Messaging.
- El host también puede abrir su propia sesión MQTT para publicar y suscribirse mediante órdenes JSON. Consulta el [protocolo de Native Messaging](#protocolo-de-native-messaging).

## Instalación y desinstalación del host

Instala tcp-mqtt desde Chrome Web Store. Abre el panel de la extensión y copia el comando para tu sistema operativo. El comando de instalación del panel ya incluye el ID de la extensión. Los comandos de abajo descargan el script y el binario del host desde el mismo commit de GitHub. Los comandos de instalación piden el ID de la extensión que aparece en `chrome://extensions`.

El instalador registra el host en el navegador y configura la confianza en el certificado WSS local. Reinicia Chrome después de instalar el host. Cierra Chrome antes de desinstalarlo.

### macOS (Apple Silicon) y Linux (x86-64)

Ejecuta los comandos con la misma cuenta de usuario que usa Chrome. Los scripts usan `sudo` para actualizar la confianza en el certificado. En Linux, instala `certutil` (`libnss3-tools` en Debian y Ubuntu, `nss-tools` en Fedora y RHEL) y el paquete del sistema `ca-certificates`.

**Instalación**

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

**Desinstalación**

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

### Windows (x64)

Abre Windows PowerShell como administrador con la misma cuenta que usa Chrome.

**Instalación**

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

**Desinstalación**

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

## Conexión a un broker

1. Introduce la dirección TCP del broker en el panel de la extensión, por ejemplo, `tcp://127.0.0.1:1883`. Indica el ID de cliente, el nombre de usuario y la contraseña si hace falta.
2. Haz clic en **Start bridge** para iniciar el puente.
3. Copia la dirección WSS del panel. En MQTTX Web, selecciona `wss://`, escribe `localhost` en el campo Host e introduce el puerto de la dirección en el campo Port, por ejemplo, `1883`.

## Desarrollo de la extensión

Con Node.js 22.18 o posterior, inicia WXT en modo de desarrollo desde la raíz del repositorio.

```sh
npm ci
npm run start
```

WXT abre Chrome con un perfil persistente en `extension/.wxt/chrome-data` y vuelve a cargar la extensión al guardar archivos en `extension/`. Abre el panel de `tcp-mqtt` desde el menú de extensiones de Chrome. El marcado y los estilos del panel están en `extension/entrypoints/popup/`.

`npm run build` compila la extensión para Chrome en `extension/.output/chrome-mv3/`.

## Protocolo de Native Messaging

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
{"id":"6","type":"startBridge","connection":{"broker":"tcp://broker.example.com:1883"}}
{"id":"6","ok":true,"wssUrl":"wss://localhost:1883","mqttOverWs":true,"bridgeCredentials":true}
```

### WebSocket

Un cliente MQTT estándar se conecta a `wssUrl` mediante el subprotocolo WebSocket `mqtt`. El puente reenvía los datos binarios de MQTT entre WebSocket y la conexión TCP con el broker. Cada cliente tiene su propia sesión MQTT con su ID de cliente, sus credenciales y su versión del protocolo.

El socket de escucha acepta conexiones WebSocket en cualquier ruta de la URL, sin token.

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

El panel envía `startBridge` y utiliza el valor de `wssUrl` de la respuesta. Si el host devuelve `local_wss_setup_required`, ejecuta el [instalador del host para tu sistema operativo](#instalación-y-desinstalación-del-host), reinicia Chrome y vuelve a iniciar el puente.

Los clientes de Native Messaging pueden proporcionar su propio certificado mediante `webSocketTLS`, con rutas absolutas a los archivos PEM en `certFile` y `keyFile`.

```json
{"id":"6","type":"connect","connection":{"broker":"tcp://127.0.0.1:1883","clientId":"tcp-mqtt-demo"},"webSocketTLS":{"certFile":"/path/cert.pem","keyFile":"/path/key.pem"}}
```

Con esta configuración, `connect` devuelve `wsUrl` y `wssUrl` en el mismo puerto. El host en Go distingue HTTP de TLS a partir de los primeros bytes de la conexión entrante. El cliente MQTT puede usar cualquiera de las dos direcciones.
