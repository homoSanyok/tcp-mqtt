import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { CopyButton } from '../shared/CopyButton';

const nativeHostReleaseUrl = 'https://github.com/homoSanyok/tcp-mqtt/releases/latest/download';

export type NativeHostOS = 'win' | 'mac' | 'linux';
type NativeHostAction = 'install' | 'uninstall';

const installationOSItems: { value: NativeHostOS; label: string }[] = [
  { value: 'win', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

const nativeHostScriptSuffix = {
  win: 'windows.ps1',
  mac: 'macos.sh',
  linux: 'linux.sh',
};

function getNativeHostCommand(os: NativeHostOS, action: NativeHostAction): string {
  const scriptUrl = `${nativeHostReleaseUrl}/${action}-${nativeHostScriptSuffix[os]}`;

  if (os === 'win') {
    const extensionArg = action === 'install' ? ` -ExtensionId '${browser.runtime.id}'` : '';
    return `& {
      $ErrorActionPreference = 'Stop';
      $script = Join-Path ([IO.Path]::GetTempPath()) ('tcp-mqtt-' + [Guid]::NewGuid().ToString('N') + '.ps1');
      try {
        Invoke-WebRequest -UseBasicParsing -Uri '${scriptUrl}' -OutFile $script;
        Unblock-File -LiteralPath $script;
        powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $script${extensionArg};
        if ($LASTEXITCODE -ne 0) { throw "tcp-mqtt script failed with exit code $LASTEXITCODE" };
      } finally {
        Remove-Item -LiteralPath $script -Force -ErrorAction SilentlyContinue;
      }
    }`.replace(/\n\s*/g, ' ');
  }

  const extensionArg = action === 'install' ? ` --extension-id '${browser.runtime.id}'` : '';
  const command = [
    'set -e;',
    'file=$(mktemp "${TMPDIR:-/tmp}/tcp-mqtt.XXXXXXXX");',
    'cleanup() { rm -f -- "$file"; }; trap cleanup EXIT;',
    `curl -fsSL --proto "=https" --proto-redir "=https" "${scriptUrl}" -o "$file";`,
    'bash "$file" "$@"',
  ].join(' ');
  return `bash -c '${command}' tcp-mqtt${extensionArg}`;
}

interface NativeHostCommandProps {
  os: NativeHostOS;
  action: NativeHostAction;
}

export function NativeHostCommand({ os, action }: NativeHostCommandProps): ReactNode {
  const commandId = useId();
  const command = getNativeHostCommand(os, action);
  const label = action === 'install' ? 'Install command' : 'Uninstall command';

  return (
    <Field>
      <Label htmlFor={commandId}>{label}</Label>
      <div className="flex items-center gap-2">
        <Input
          id={commandId}
          className="min-w-0 flex-1 font-mono"
          value={command}
          readOnly
          onFocus={(event) => event.currentTarget.select()}
        />
        <CopyButton
          key={os}
          id={`${commandId}-copy`}
          value={command}
          label={`Copy the ${action} command`}
          showValue={false}
        />
      </div>
    </Field>
  );
}

const installInstructions: Record<NativeHostOS, string> = {
  win: 'Run the command in PowerShell as administrator, then restart the browser.',
  mac: 'Run the command in Terminal, then restart the browser.',
  linux: 'Run the command in a terminal as your browser user, then restart the browser.',
};

interface InstallationProps {
  isNeedsUpdate: boolean;
}

export function Installation({ isNeedsUpdate }: InstallationProps): ReactNode {
  const [os, setOS] = useState<NativeHostOS>();
  const osId = useId();

  useEffect(() => {
    let active = true;
    void browser.runtime.getPlatformInfo().then(({ os: platformOS }) => {
      if (active && (platformOS === 'win' || platformOS === 'mac' || platformOS === 'linux')) {
        setOS((selectedOS) => selectedOS ?? platformOS);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  return (
    <Card className="shrink-0">
      <CardHeader>
        <CardTitle role="heading" aria-level={2}>
          {isNeedsUpdate ? 'Update the native host' : 'Install the native host'}
        </CardTitle>
        <CardDescription>
          {isNeedsUpdate ? 'The extension requires an updated native host.' : 'The extension requires the native host.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <Field>
          <Label htmlFor={osId}>Operating system</Label>
          <Select
            items={installationOSItems}
            value={os ?? null}
            onValueChange={(value) => setOS(value ?? undefined)}
          >
            <SelectTrigger id={osId} className="w-full">
              <SelectValue placeholder="Select an OS" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              <SelectGroup>
                {installationOSItems.map(({ value, label }) => (
                  <SelectItem key={value} value={value}>{label}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
        </Field>
        {os && (
          <div className="space-y-1.5">
            <p className="text-general">{installInstructions[os]}</p>
            <NativeHostCommand os={os} action="install" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
