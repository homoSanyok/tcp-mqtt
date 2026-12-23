#Requires -Version 5.1
#Requires -RunAsAdministrator

param(
    [Parameter(Mandatory)]
    [ValidatePattern('(?-i:^[a-p]{32}$)')]
    [string] $ExtensionId
)

$ErrorActionPreference = 'Stop'
if (-not [Environment]::Is64BitOperatingSystem) {
    throw 'The Windows host requires a 64-bit operating system.'
}

$bundledHost = Join-Path $PSScriptRoot '..\host\tcp-mqtt-host-windows-amd64.exe'
$installDir = Join-Path $env:LOCALAPPDATA 'tcp-mqtt'
$installedHost = Join-Path $installDir 'tcp-mqtt-host.exe'
$manifest = Join-Path $installDir 'com.tcp_mqtt.host.json'

if (-not (Test-Path -LiteralPath $bundledHost -PathType Leaf)) {
    throw "Host binary missing: $bundledHost"
}
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Copy-Item -LiteralPath $bundledHost -Destination $installedHost -Force

$certificateName = & $installedHost --prepare-install-certificate
if ($LASTEXITCODE -ne 0) {
    throw 'Could not prepare the localhost certificate.'
}
$publicCertificate = Join-Path (Join-Path $installDir 'certificates') $certificateName
& "$env:SystemRoot\System32\certutil.exe" -f -addstore Root $publicCertificate
if ($LASTEXITCODE -ne 0) {
    throw 'Could not install the localhost certificate in the machine trust store.'
}

& $installedHost --install-native-manifest $ExtensionId $manifest
if ($LASTEXITCODE -ne 0) {
    throw 'Could not write the native messaging manifest.'
}
foreach ($browserKey in 'Google\Chrome', 'Chromium') {
    $key = "HKCU:\Software\$browserKey\NativeMessagingHosts\com.tcp_mqtt.host"
    if (-not (Test-Path -LiteralPath $key)) {
        New-Item -Path $key -Force | Out-Null
    }
    (Get-Item -LiteralPath $key).SetValue('', $manifest, [Microsoft.Win32.RegistryValueKind]::String)
}

Write-Host 'tcp-mqtt installed for Windows. Restart the browser.'
