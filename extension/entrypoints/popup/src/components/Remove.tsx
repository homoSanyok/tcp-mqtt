import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { CopyButton } from '../shared/CopyButton';

const hostName = 'com.tcp_mqtt.host';
const manifestName = `${hostName}.json`;
const macOSDevManifest = import.meta.env.DEV
  ? ` "extension/.wxt/chrome-data/NativeMessagingHosts/${manifestName}"`
  : '';

const removeCommands = {
  win: String.raw`& {
    $ErrorActionPreference = 'Stop';
    foreach ($browser in 'Google\Chrome', 'Google\ChromeForTesting', 'Chromium') {
      $key = Join-Path "HKCU:\Software\$browser\NativeMessagingHosts" '${hostName}';
      if (!(Test-Path -LiteralPath $key)) { continue };
      $manifestPath = (Get-Item -LiteralPath $key).GetValue('');
      if ($manifestPath -and (Test-Path -LiteralPath $manifestPath -PathType Leaf)) {
        $manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json;
        if ($manifest.name -ne '${hostName}') { continue };
        $binaryPath = $manifest.path;
        if ([IO.Path]::GetFileName($binaryPath) -in 'tcp-mqtt-host.exe', 'tcp-mqtt-host') {
          if (![IO.Path]::IsPathRooted($binaryPath)) {
            $binaryPath = Join-Path ([IO.Path]::GetDirectoryName($manifestPath)) $binaryPath
          };
          if (Test-Path -LiteralPath $binaryPath -PathType Leaf) { Remove-Item -LiteralPath $binaryPath };
        };
        Remove-Item -LiteralPath $manifestPath;
      };
      Remove-Item -LiteralPath $key;
    }
  }`.replace(/\n\s*/g, ' '),
  mac: [
    'rm -f --',
    '"$HOME/Library/Application Support/tcp-mqtt/tcp-mqtt-host"',
    '"$HOME/Library/Application Support/tcp-mqtt/localhost-tls.pem"',
    `"$HOME/Library/Application Support/Google/Chrome/NativeMessagingHosts/${manifestName}"`,
    `"$HOME/Library/Application Support/Google/ChromeForTesting/NativeMessagingHosts/${manifestName}"`,
    `"$HOME/Library/Application Support/Chromium/NativeMessagingHosts/${manifestName}"${macOSDevManifest}`,
  ].join(' '),
  linux: 'bash scripts/uninstall-linux.sh',
};

type RemoveOS = keyof typeof removeCommands;

const removeOSItems: { value: RemoveOS; label: string }[] = [
  { value: 'win', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

const removeInstructions: Record<RemoveOS, string> = {
  win: 'Run the command in PowerShell. It unregisters the native host for the current user and removes the files specified during manual installation.',
  mac: 'Run the command in Terminal. It removes the native host and its registration.' +
    (import.meta.env.DEV ? ' To unregister the host from the development profile, run the command from the project root.' : '') +
    ' After running the command, manually delete the “tcp-mqtt localhost” certificate from Keychain Access.',
  linux: 'Run the command from the directory containing the scripts and host folders used for installation. The script removes the native host, its browser registrations, and its localhost certificate. It uses sudo to update the system certificate store.',
};

function isRemoveOS(value: string): value is RemoveOS {
  return value === 'win' || value === 'mac' || value === 'linux';
}

export function Remove(): ReactNode {
  const [os, setOS] = useState<RemoveOS>();
  const osId = useId();
  const commandId = useId();

  useEffect(() => {
    let active = true;
    void browser.runtime.getPlatformInfo().then(({ os: platformOS }) => {
      if (active && isRemoveOS(platformOS)) {
        setOS((selectedOS) => selectedOS ?? platformOS);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  return (
    <Card className="shrink-0">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>Uninstall the native host</CardTitle>
        <CardDescription>
          Copy the command for your OS and close the browser before running it.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field>
          <Label htmlFor={osId}>Operating system</Label>
          <Select
            items={removeOSItems}
            value={os ?? null}
            onValueChange={(value) => setOS(value ?? undefined)}
          >
            <SelectTrigger id={osId} className="w-full">
              <SelectValue placeholder="Select an OS" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {removeOSItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {os && (
          <div className="space-y-1.5">
            <p className="text-general">{removeInstructions[os]}</p>
            <Field>
              <Label htmlFor={commandId}>Uninstall command</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={commandId}
                  className="min-w-0 flex-1 font-mono"
                  value={removeCommands[os]}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
                <CopyButton
                  key={os}
                  id={`${commandId}-copy`}
                  value={removeCommands[os]}
                  label="Copy the uninstall command"
                  showValue={false}
                />
              </div>
            </Field>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
