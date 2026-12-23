import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { CopyButton } from '../shared/CopyButton';

const nativeHostRepository = 'homoSanyok/tcp-mqtt';
const nativeHostRevisionUrl = `https://api.github.com/repos/${nativeHostRepository}/commits/main`;
const nativeHostSource = `https://raw.githubusercontent.com/${nativeHostRepository}`;

export type NativeHostOS = 'win' | 'mac' | 'linux';
type NativeHostAction = 'install' | 'uninstall';

const installationOSItems: { value: NativeHostOS; label: string }[] = [
  { value: 'win', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

const nativeHostFiles = {
  win: { scriptSuffix: 'windows.ps1', binary: 'host/tcp-mqtt-host-windows-amd64.exe' },
  mac: { scriptSuffix: 'macos.sh', binary: 'host/tcp-mqtt-host-macos-arm64' },
  linux: { scriptSuffix: 'linux.sh', binary: 'host/tcp-mqtt-host-linux-amd64' },
};

function getNativeHostCommand(os: NativeHostOS, action: NativeHostAction): string {
  const { scriptSuffix, binary } = nativeHostFiles[os];
  const script = `scripts/${action}-${scriptSuffix}`;

  if (os === 'win') {
    const extensionArg = action === 'install' ? ` -ExtensionId '${browser.runtime.id}'` : '';
    return `& {
      $ErrorActionPreference = 'Stop';
      $revision = (Invoke-RestMethod -Uri '${nativeHostRevisionUrl}').sha;
      if ($revision -cnotmatch '^[0-9a-f]{40}$') { throw 'Could not resolve the main commit' };
      $tcpMqttDir = Join-Path ([IO.Path]::GetTempPath()) ('tcp-mqtt-' + [Guid]::NewGuid().ToString('N'));
      New-Item -ItemType Directory -Path $tcpMqttDir | Out-Null;
      try {
        New-Item -ItemType Directory -Path "$tcpMqttDir/scripts", "$tcpMqttDir/host" | Out-Null;
        foreach ($file in '${script}', '${binary}') {
          Invoke-WebRequest -UseBasicParsing -Uri "${nativeHostSource}/$revision/$file" -OutFile (Join-Path $tcpMqttDir $file);
        };
        $scriptPath = Join-Path $tcpMqttDir '${script}';
        Unblock-File -LiteralPath $scriptPath;
        powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File $scriptPath${extensionArg};
        if ($LASTEXITCODE -ne 0) { throw "tcp-mqtt script failed with exit code $LASTEXITCODE" };
      } finally {
        Remove-Item -LiteralPath $tcpMqttDir -Recurse -Force;
      }
    }`.replace(/\n\s*/g, ' ');
  }

  const curl = 'curl --fail --silent --show-error --location --proto "=https" --proto-redir "=https"';
  const command = [
    'set -e;',
    `revision=$(${curl} --header "Accept: application/vnd.github.sha" "${nativeHostRevisionUrl}");`,
    '[[ $revision =~ ^[0-9a-f]{40}$ ]] || { printf "%s\\n" "Could not resolve the main commit" >&2; exit 1; };',
    'tcpMqttDir=$(mktemp -d "${TMPDIR:-/tmp}/tcp-mqtt.XXXXXXXX");',
    'cleanup() { rm -rf -- "$tcpMqttDir"; }; trap cleanup EXIT;',
    'mkdir -- "$tcpMqttDir/scripts" "$tcpMqttDir/host";',
    `for file in ${script} scripts/host-unix.sh ${binary}; do`,
    `${curl} "${nativeHostSource}/$revision/$file" --output "$tcpMqttDir/$file";`,
    'done;',
    `chmod u+x "$tcpMqttDir/${binary}";`,
    `bash "$tcpMqttDir/${script}" "$@"`,
  ].join(' ');
  const extensionArg = action === 'install' ? ` '${browser.runtime.id}'` : '';
  const devProfileArg = import.meta.env.DEV && os === 'mac'
    ? `${action === 'install' ? ' chrome' : ''} "$PWD/extension/.wxt/chrome-data"`
    : '';
  return `bash -c '${command}' tcp-mqtt${extensionArg}${devProfileArg}`;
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
  mac: 'Run the command in Terminal, then restart the browser.' +
    (import.meta.env.DEV ? ' Run it from the project root to register with the development profile.' : ''),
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
