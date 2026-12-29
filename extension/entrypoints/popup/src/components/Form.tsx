import { Switch } from '@base-ui/react/switch';
import { LoaderCircleIcon } from 'lucide-react';
import { useContext, useRef } from 'react';
import type { FormEvent, ReactNode } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import type { PopupStateContext } from '../Layout';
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

  const { form, setForm, setupRequired, loading, busy, requestConnect } = popup;
  const trustRequired = setupRequired === 'localWss';
  const authorizing = trustRequired && busy;
  const brokerPort = form.useTLS ? '8883' : '1883';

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
                  Enter the broker hostname, IPv4 address, or IPv6 address. The default port is {brokerPort}. To specify a port, use broker.example.com:{brokerPort} or [2001:db8::1]:{brokerPort}.
                </Help>
              </div>
              <Input
                id="broker"
                value={form.url}
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                placeholder={`broker.example.com:${brokerPort}`}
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
            <div className="flex items-center justify-between gap-2">
              <label id="broker-tls-label" htmlFor="broker-tls" className="text-general">Use TLS</label>
              <Switch.Root
                id="broker-tls"
                aria-labelledby="broker-tls-label"
                checked={form.useTLS}
                disabled={loading || busy}
                onCheckedChange={(useTLS) => setForm({ ...form, useTLS })}
                className="group inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-input bg-input p-0.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 data-checked:bg-primary data-disabled:cursor-not-allowed data-disabled:opacity-50"
              >
                <Switch.Thumb className="size-3.5 rounded-full bg-background transition-transform group-data-checked:translate-x-4" />
              </Switch.Root>
            </div>
            {form.useTLS && (
              <Field>
                {form.brokerCA ? (
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 wrap-anywhere">{form.brokerCA.name}</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      aria-label="Remove broker certificate"
                      onClick={() => setForm({ ...form, brokerCA: undefined })}
                    >
                      Remove
                    </Button>
                  </div>
                ) : (
                  <Input
                    id="broker-ca"
                    type="file"
                    accept=".pem,.crt,.cer,.der"
                    aria-label="Broker certificate (optional)"
                    aria-describedby="broker-ca-description"
                    onChange={(event) => setForm({ ...form, brokerCA: event.currentTarget.files?.[0] })}
                  />
                )}
                <p id="broker-ca-description" className="text-label text-muted-foreground">
                  PEM or DER. Leave this empty to use system trust.
                </p>
              </Field>
            )}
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
          {trustRequired && (
            <Alert>
              <AlertTitle>Trust the local WSS certificate</AlertTitle>
              <AlertDescription id="local-wss-description">
                Allow the host to add the <code>tcp-mqtt localhost</code> certificate to your trust store.
                If your system asks for confirmation, approve the request to start the bridge.
              </AlertDescription>
              <Button
                className="col-span-full justify-self-start"
                type="button"
                disabled={busy}
                aria-describedby="local-wss-description"
                onClick={authorizeAndConnect}
              >
                {authorizing && <LoaderCircleIcon className="motion-safe:animate-spin" aria-hidden="true" />}
                {authorizing ? 'Waiting for certificate trust…' : 'Trust certificate and start bridge'}
              </Button>
            </Alert>
          )}
        </CardContent>
      </Card>
    </form>
  );
}
