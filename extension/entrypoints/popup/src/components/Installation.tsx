import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { CopyButton } from '../shared/CopyButton';

const profileArgs = import.meta.env.DEV ? ' chrome "$PWD/extension/.wxt/chrome-data"' : '';
const installCommand = `bash scripts/install-macos.sh ${browser.runtime.id}${profileArgs}`;

type InstallationOS = 'win' | 'mac' | 'linux';

const installationOSItems: { value: InstallationOS; label: string }[] = [
  { value: 'win', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

interface InstallationProps {
  isNeedsUpdate: boolean;
}

export function Installation({ isNeedsUpdate }: InstallationProps): ReactNode {
  const [os, setOS] = useState<InstallationOS>();
  const osId = useId();
  const commandId = useId();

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
        {os === 'mac' && (
          <div className="space-y-1.5">
            <p className="text-general">
              Run the command in Terminal from the project root, then reopen the extension.
            </p>
            <Field>
              <Label htmlFor={commandId}>Install command</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={commandId}
                  className="min-w-0 flex-1 font-mono"
                  value={installCommand}
                  readOnly
                  onFocus={(event) => event.currentTarget.select()}
                />
                <CopyButton id={`${commandId}-copy`} value={installCommand} label="Copy the install command" showValue={false} />
              </div>
            </Field>
          </div>
        )}
        {(os === 'win' || os === 'linux') && (
          <p className="text-general">
            The extension does not yet provide an install command for this OS.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
