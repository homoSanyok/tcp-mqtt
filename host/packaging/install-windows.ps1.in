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
Write-Host "[tcp-mqtt] Installing the native host at $installedHost."
New-Item -ItemType Directory -Path $installDir -Force | Out-Null
Copy-Item -LiteralPath $bundledHost -Destination $installedHost -Force

Write-Host '[tcp-mqtt] Preparing the localhost TLS certificate.'
$certificateName = & $installedHost --prepare-install-certificate
if ($LASTEXITCODE -ne 0) {
    throw 'Could not prepare the localhost certificate.'
}
$publicCertificate = Join-Path (Join-Path $installDir 'certificates') $certificateName
Write-Host '[tcp-mqtt] Trusting the localhost TLS certificate in the Windows system certificate store. This step requires administrator rights.'
& "$env:SystemRoot\System32\certutil.exe" -f -addstore Root $publicCertificate
if ($LASTEXITCODE -ne 0) {
    throw 'Could not install the localhost certificate in the machine trust store.'
}

Write-Host '[tcp-mqtt] Registering the native host for Chrome and Chromium.'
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
