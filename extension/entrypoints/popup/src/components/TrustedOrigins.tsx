import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { browser } from 'wxt/browser';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { readDefaultTrustedOrigins, readTrustedOrigins, webClientOrigin } from '@/lib/trusted-origins';
import type { TrustedOriginUpdate, TrustedOriginUpdateResult } from '@/lib/trusted-origins';

const trustedSitesReadmeUrl = 'https://github.com/homoSanyok/tcp-mqtt/blob/main/README.md#trusted-sites';

interface TrustedOriginsProps {
  locked: boolean;
}

export function TrustedOrigins({ locked }: TrustedOriginsProps): ReactNode {
  const [origins, setOrigins] = useState<string[]>();
  const [defaultOrigins, setDefaultOrigins] = useState<string[]>([]);
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const inputId = useId();
  const disabled = locked || saving || origins === undefined;
  const customOrigins = origins?.filter((origin) => !defaultOrigins.includes(origin)) ?? [];

  useEffect(() => {
    let active = true;
    async function refresh(): Promise<void> {
      try {
        const defaults = await readDefaultTrustedOrigins();
        const saved = await readTrustedOrigins(defaults);
        if (active) {
          setDefaultOrigins(defaults);
          setOrigins(saved);
        }
      } catch {
        if (active) {
          setError('Could not load trusted sites.');
        }
      }
    }

    const handleChange: Parameters<typeof browser.storage.onChanged.addListener>[0] = (changes, area) => {
      if (area === 'local' && 'trustedWebOrigins' in changes) {
        void refresh();
      }
    };
    browser.storage.onChanged.addListener(handleChange);
    void refresh();
    return () => {
      active = false;
      browser.storage.onChanged.removeListener(handleChange);
    };
  }, []);

  async function updateOrigin(origin: string, allowed: boolean): Promise<void> {
    setSaving(true);
    setError('');
    try {
      const request: TrustedOriginUpdate = { type: 'updateTrustedOrigin', origin, allowed };
      const reply: TrustedOriginUpdateResult | undefined = await browser.runtime.sendMessage(request);
      if (!reply || 'error' in reply) {
        setError(reply?.error ?? 'Could not save trusted sites.');
        return;
      }
      setOrigins(reply.origins);
      if (allowed) {
        setAddress('');
      }
    } catch {
      setError('Could not save trusted sites.');
    } finally {
      setSaving(false);
    }
  }

  function addOrigin(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (disabled) {
      return;
    }
    const origin = webClientOrigin(address);
    if (!origin) {
      setError('Enter the HTTP or HTTPS address of your web MQTT client.');
      return;
    }
    const { hostname } = new URL(origin);
    if (hostname === 'localhost' || hostname === '127.0.0.1') {
      setError('This local address is already trusted.');
      return;
    }
    if (origins?.includes(origin)) {
      setError('This site is already trusted.');
      return;
    }
    void updateOrigin(origin, true);
  }

  return (
    <Card size="sm">
      <CardHeader>
        <CardTitle>Trusted sites</CardTitle>
        <CardDescription>
          {locked ? 'Stop the bridge to edit this list.' : 'Allow web MQTT clients from these sites to connect to the bridge.'}
          <span className="text-muted-foreground text-label block"><code>localhost</code> is always trusted.</span>
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {customOrigins.length > 0 && (
          <ul className="mb-1 flex flex-col gap-2">
            {customOrigins.map((origin) => (
              <li key={origin} className="flex items-center justify-between gap-2">
                <span className="min-w-0 wrap-anywhere">{origin}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className="cursor-pointer"
                  disabled={disabled}
                  aria-label={`Remove ${origin}`}
                  onClick={() => void updateOrigin(origin, false)}
                >
                  <Trash2Icon aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={addOrigin}>
          <Field>
            <Label htmlFor={inputId}>Web client URL</Label>
            <div className="flex items-center gap-2">
              <Input
                id={inputId}
                type="url"
                placeholder="https://mqtt.example.com"
                value={address}
                disabled={disabled}
                required
                onChange={(event) => setAddress(event.target.value)}
              />
              <Button type="submit" size="icon" className="cursor-pointer" disabled={disabled} aria-label="Add site">
                <PlusIcon aria-hidden="true" />
              </Button>
            </div>
          </Field>
        </form>
        {error && (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <p className="text-label border-t border-border pt-1.5">
          See the{' '}
          <Button
            variant="link"
            nativeButton={false}
            className="inline h-auto cursor-pointer border-0 p-0 text-[length:inherit] leading-[inherit]"
            render={<a href={trustedSitesReadmeUrl} target="_blank" rel="noreferrer" role="link" />}
          >
            default trusted sites
          </Button>{' '}
          in the project README.
        </p>
      </CardContent>
    </Card>
  );
}
