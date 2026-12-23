import { useEffect, useId, useState } from 'react';
import type { ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

import { NativeHostCommand } from './Installation';
import type { NativeHostOS } from './Installation';

const removeOSItems: { value: NativeHostOS; label: string }[] = [
  { value: 'win', label: 'Windows' },
  { value: 'mac', label: 'macOS' },
  { value: 'linux', label: 'Linux' },
];

const removeInstructions: Record<NativeHostOS, string> = {
  win: 'Run the command in PowerShell as administrator.',
  mac: 'Run the command in Terminal.' +
    (import.meta.env.DEV ? ' Run it from the project root to unregister the development profile.' : ''),
  linux: 'Run the command in a terminal as your browser user.',
};

function isRemoveOS(value: string): value is NativeHostOS {
  return value === 'win' || value === 'mac' || value === 'linux';
}

export function Remove(): ReactNode {
  const [os, setOS] = useState<NativeHostOS>();
  const osId = useId();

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
            <NativeHostCommand os={os} action="uninstall" />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
