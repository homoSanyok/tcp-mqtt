#Requires -Version 5.1
#Requires -RunAsAdministrator

$ErrorActionPreference = 'Stop'
$bundledHost = Join-Path $PSScriptRoot '..\host\tcp-mqtt-host-windows-amd64.exe'
$installDir = Join-Path $env:LOCALAPPDATA 'tcp-mqtt'
$installedHost = Join-Path $installDir 'tcp-mqtt-host.exe'
$manifest = Join-Path $installDir 'com.tcp_mqtt.host.json'
$certificateDir = Join-Path $installDir 'certificates'

if (-not (Test-Path -LiteralPath $bundledHost -PathType Leaf)) {
    throw "Host binary missing: $bundledHost"
}
Write-Host '[tcp-mqtt] Finding the installed localhost TLS certificates.'
& $bundledHost --archive-install-certificate $installedHost
if ($LASTEXITCODE -ne 0) {
    throw 'Could not read the localhost certificate.'
}

$certificates = @()
if (Test-Path -LiteralPath $certificateDir -PathType Container) {
    $certificates = @(Get-ChildItem -LiteralPath $certificateDir -File -Filter '*.pem' |
        Where-Object { $_.Name -cmatch '^[0-9a-f]{64}\.pem$' })
}
foreach ($file in $certificates) {
    $encoded = (Get-Content -LiteralPath $file.FullName -Raw) -replace '-----BEGIN CERTIFICATE-----|-----END CERTIFICATE-----|\s'
    $certificate = [System.Security.Cryptography.X509Certificates.X509Certificate2]::new(
        [Convert]::FromBase64String($encoded)
    )
    try {
        foreach ($store in 'LocalMachine', 'CurrentUser') {
            $trustedPath = "Cert:\$store\Root\$($certificate.Thumbprint)"
            if (Test-Path -LiteralPath $trustedPath) {
                Write-Host "[tcp-mqtt] Removing the localhost TLS certificate from the $store certificate store."
                Remove-Item -LiteralPath $trustedPath
            }
        }
    } finally {
        $certificate.Dispose()
    }
}

Write-Host '[tcp-mqtt] Removing the browser native messaging registrations.'
foreach ($browserKey in 'Google\Chrome', 'Chromium') {
    $key = "HKCU:\Software\$browserKey\NativeMessagingHosts\com.tcp_mqtt.host"
    if ((Test-Path -LiteralPath $key) -and (Get-Item -LiteralPath $key).GetValue('') -eq $manifest) {
        Remove-Item -LiteralPath $key
    }
}
& $bundledHost --remove-native-manifests $installedHost $manifest
if ($LASTEXITCODE -ne 0) {
    throw 'Could not remove the native messaging manifest.'
}

Write-Host "[tcp-mqtt] Removing native host files from $installDir."
foreach ($path in @($installedHost, (Join-Path $installDir 'localhost-tls.pem')) + $certificates.FullName) {
    if ($path -and (Test-Path -LiteralPath $path -PathType Leaf)) {
        Remove-Item -LiteralPath $path
    }
}
foreach ($path in (Join-Path $installDir 'registrations'), $certificateDir, $installDir) {
    if ((Test-Path -LiteralPath $path -PathType Container) -and
        -not (Get-ChildItem -LiteralPath $path -Force | Select-Object -First 1)) {
        Remove-Item -LiteralPath $path
    }
}

Write-Host 'tcp-mqtt removed from Windows. Restart the browser.'
