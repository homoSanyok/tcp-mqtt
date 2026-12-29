import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useLocalNativeHost } from '@/lib/native-host';

import { CopyButton } from '../shared/CopyButton';

const nativeHostRepository = 'homoSanyok/tcp-mqtt';
const bundledReleaseTag = import.meta.env.WXT_NATIVE_HOST_RELEASE_TAG;
const bundledScriptHashes: Record<string, string> = JSON.parse(import.meta.env.WXT_NATIVE_HOST_SCRIPT_HASHES ?? '{}');
const sha256Pattern = /^[0-9a-f]{64}$/;

interface GitHubRelease {
  tag_name: string;
  assets: { name: string; digest: string | null }[];
}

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

function getNativeHostCommand(os: NativeHostOS, action: NativeHostAction, scriptUrl: string, sha256: string): string {
  if (os === 'win') {
    const extensionArg = action === 'install' ? ` -ExtensionId '${browser.runtime.id}'` : '';
    return `& {
      $ErrorActionPreference = 'Stop';
      $script = Join-Path ([IO.Path]::GetTempPath()) ('tcp-mqtt-' + [Guid]::NewGuid().ToString('N') + '.ps1');
      try {
        Invoke-WebRequest -UseBasicParsing -Uri '${scriptUrl}' -OutFile $script;
        if ((Get-FileHash -LiteralPath $script -Algorithm SHA256).Hash -ne '${sha256}') { throw 'tcp-mqtt script SHA-256 does not match the release' };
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
    'if command -v sha256sum >/dev/null; then digest=$(sha256sum < "$file"); else digest=$(shasum -a 256 < "$file"); fi;',
    `[[ \${digest%% *} == "${sha256}" ]] || { echo "tcp-mqtt script SHA-256 does not match the release" >&2; exit 1; };`,
    'bash "$file" "$@"',
  ].join(' ');
  return `bash -c '${command}' tcp-mqtt${extensionArg}`;
}

function getLocalNativeHostCommand(os: NativeHostOS, action: NativeHostAction, script: string): string {
  if (os === 'win') {
    const extensionArg = action === 'install' ? ` -ExtensionId '${browser.runtime.id}'` : '';
    return `powershell.exe -NoProfile -ExecutionPolicy RemoteSigned -File .\\scripts\\${script}${extensionArg}`;
  }
  const extensionArg = action === 'install'
    ? ` --extension-id '${browser.runtime.id}' chrome "$PWD/extension/.wxt/chrome-data"`
    : '';
  return `bash scripts/${script}${extensionArg}`;
}

interface NativeHostCommandProps {
  os: NativeHostOS;
  action: NativeHostAction;
}

export function NativeHostCommand({ os, action }: NativeHostCommandProps): ReactNode {
  const commandId = useId();
  const [latestRelease, setLatestRelease] = useState<GitHubRelease | null>();
  const label = action === 'install' ? 'Install command' : 'Uninstall command';

  useEffect(() => {
    if (bundledReleaseTag || useLocalNativeHost) return;
    const controller = new AbortController();
    void fetch(`https://api.github.com/repos/${nativeHostRepository}/releases/latest`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Could not load the native host release');
        const release: GitHubRelease = await response.json();
        if (!release.assets.some(({ name }) => name === 'native-host-installers.json')) {
          throw new Error('Installer verification metadata is missing');
        }
        setLatestRelease(release);
      })
      .catch(() => {
        if (!controller.signal.aborted) setLatestRelease(null);
      });
    return () => controller.abort();
  }, []);

  const script = `${action}-${nativeHostScriptSuffix[os]}`;
  let command: string;
  if (useLocalNativeHost) {
    command = getLocalNativeHostCommand(os, action, script);
  } else {
    const tag = bundledReleaseTag || latestRelease?.tag_name;
    const sha256 = bundledReleaseTag
      ? bundledScriptHashes[script]
      : latestRelease?.assets.find(({ name }) => name === script)?.digest?.replace(/^sha256:/, '');
    if (!tag || !sha256 || !sha256Pattern.test(sha256)) {
      const loading = !bundledReleaseTag && latestRelease === undefined;
      return <p role="status">{loading ? 'Loading the native host release…' : 'Installer verification information is unavailable.'}</p>;
    }
    const releaseTag = encodeURIComponent(tag).replace(/'/g, '%27');
    const scriptUrl = `https://github.com/${nativeHostRepository}/releases/download/${releaseTag}/${script}`;
    command = getNativeHostCommand(os, action, scriptUrl, sha256);
  }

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
