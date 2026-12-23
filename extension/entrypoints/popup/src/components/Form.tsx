import { AlertCircleIcon, LoaderCircleIcon } from 'lucide-react';
import { useContext, useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import type { PopupStateContext } from '../Layout';
import { ConnectionSetupError } from '../hooks/useConnect';
import { Help } from '../shared/Help';

interface FormProps {
  context: PopupStateContext;
  id: string;
}

export function Form({ context, id }: FormProps): ReactNode {
  const popup = useContext(context);
  const formRef = useRef<HTMLFormElement>(null);
  if (!popup) {
    throw new Error('The form requires a popup context.');
  }

  const { form, setForm, status, setupRequired, loading, busy, requestConnect } = popup;
  const trustRequired = setupRequired === 'localWss';
  const authorizing = trustRequired && busy;
  const error = status.error instanceof ConnectionSetupError && status.error.setup === 'nativeHost' && status.error.isInitial
    ? null
    : status.error;

  function updateField(field: 'url' | 'clientId' | 'login' | 'password', value: string): void {
    setForm({ ...form, [field]: field === 'url' ? value : value || null });
  }

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!trustRequired) {
      requestConnect(true);
    }
  }

  function authorizeAndConnect(): void {
    if (formRef.current?.reportValidity()) {
      requestConnect(true);
    }
  }

  return (
    <form
      id={id}
      ref={formRef}
      className="flex max-h-full min-h-0 flex-col self-start"
      onSubmit={submit}
      aria-label="MQTT connection"
    >
      <Card className="flex min-h-0 flex-col overflow-hidden">
        <CardHeader className="shrink-0">
          <CardTitle role="heading" aria-level={2}>Connection settings</CardTitle>
        </CardHeader>
        <CardContent className="min-h-0 flex-1 space-y-3 overflow-y-auto pb-1">
          <fieldset
            disabled={loading || busy}
            aria-label="Connection settings"
            className="grid min-w-0 gap-3"
          >
            <Field>
              <div className="flex items-center gap-1">
                <Label htmlFor="broker">Broker address</Label>
                <Help label="How to enter the broker address">
                  Enter the broker hostname, IPv4 address, or IPv6 address. The default port is 1883. To use a different port, enter it as in broker.example.com:1884 or [2001:db8::1]:1884.
                </Help>
              </div>
              <Input
                id="broker"
                value={form.url}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                placeholder="broker.example.com:1883"
                onChange={(event) => updateField('url', event.currentTarget.value)}
              />
            </Field>
            <Field>
              <Label htmlFor="client-id">Client ID</Label>
              <Input
                id="client-id"
                value={form.clientId ?? ''}
                placeholder="Optional"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                onChange={(event) => updateField('clientId', event.currentTarget.value)}
              />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field>
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  value={form.login ?? ''}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  onChange={(event) => updateField('login', event.currentTarget.value)}
                />
              </Field>
              <Field>
                <Label htmlFor="password">Password</Label>
                <Input
                  id="password"
                  type="password"
                  value={form.password ?? ''}
                  autoComplete="current-password"
                  onChange={(event) => updateField('password', event.currentTarget.value)}
                />
              </Field>
            </div>
          </fieldset>
          {error && !busy && (
            <Alert variant={trustRequired ? 'default' : 'destructive'}>
              <AlertCircleIcon aria-hidden="true" />
              <AlertDescription className="min-w-0 wrap-break-word">{error.message}</AlertDescription>
            </Alert>
          )}
          {trustRequired && (
            <Alert>
              <AlertTitle>Trust the local WSS certificate</AlertTitle>
              <AlertDescription id="local-wss-description">
                To connect to <code>wss://localhost</code>, add the{' '}
                <code>tcp-mqtt localhost</code> certificate to your macOS keychain.
                This grants trust only to that certificate. If macOS prompts you, confirm to start the bridge.
              </AlertDescription>
              <Button
                className="col-span-full justify-self-start"
                type="button"
                disabled={busy}
                aria-describedby="local-wss-description"
                onClick={authorizeAndConnect}
              >
                {authorizing && <LoaderCircleIcon className="motion-safe:animate-spin" aria-hidden="true" />}
                {authorizing ? 'Waiting for macOS…' : 'Trust certificate and start bridge'}
              </Button>
            </Alert>
          )}
        </CardContent>
      </Card>
    </form>
  );
}
