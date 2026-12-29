import { ArrowDownIcon, ArrowUpIcon, LoaderCircleIcon, PowerIcon } from 'lucide-react';
import { useContext } from 'react';
import type { ReactNode } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

import type { PopupStateContext } from '../Layout';
import { ConnectionSetupError } from '../hooks/useConnect';
import { CopyButton } from '../shared/CopyButton';
import { Help } from '../shared/Help';

const bytesFormat = new Intl.NumberFormat('en-GB');

interface StatusProps {
  context: PopupStateContext;
  formId: string;
}

export interface ConnectionBadgeProps {
  connected: boolean;
  loading: boolean;
  busy: boolean;
  failed?: boolean;
}

function formatTraffic(bytes: number): string {
  return `${bytesFormat.format(bytes)} B`;
}

export function ConnectionBadge({
  connected,
  loading,
  busy,
  failed = false,
}: ConnectionBadgeProps): ReactNode {
  const active = connected && !failed;
  const label = failed ? 'Connection error' : (connected ? 'Connected' : 'Disconnected');
  const pendingLabel = connected ? 'Disconnecting…' : 'Connecting…';

  return (
    <Badge
      variant={active ? 'secondary' : 'outline'}
      className={failed ? 'border-destructive/30 bg-destructive/10 text-destructive' : undefined}
    >
      <span className={active ? 'size-1.5 rounded-full bg-primary' : 'size-1.5 rounded-full bg-current opacity-50'} />
      {loading ? 'Loading…' : (busy ? pendingLabel : label)}
    </Badge>
  );
}

export function Status({ context, formId }: StatusProps): ReactNode {
  const popup = useContext(context);
  if (!popup) {
    throw new Error('The status card requires a popup context.');
  }

  const { status, loading, busy, setupRequired, requestConnect } = popup;
  const connected = status.connectStatus;
  const error = status.error;
  const initialHostSetup = error instanceof ConnectionSetupError && error.setup === 'nativeHost' && error.isInitial;
  const connectionError = loading || busy || initialHostSetup ? null : error;

  return (
    <Card>
      <CardHeader className="items-center gap-3">
        <div className="space-y-1.5">
          <CardTitle role="heading" aria-level={2}>MQTT bridge</CardTitle>
          <div className="flex w-fit items-center gap-1">
            <ConnectionBadge
              connected={connected}
              loading={loading}
              busy={busy}
              failed={Boolean(connectionError)}
            />
            {connectionError && (
              <Help label="Connection error details" isError>{connectionError.message}</Help>
            )}
          </div>
        </div>
        <CardAction className="row-span-1 self-center">
          <Button
            type={connected ? 'button' : 'submit'}
            form={formId}
            variant={connected ? 'default' : 'secondary'}
            className="cursor-pointer"
            disabled={loading || busy || setupRequired === 'localWss'}
            onClick={connected ? () => requestConnect(false) : undefined}
          >
            {busy
              ? <LoaderCircleIcon className="motion-safe:animate-spin" aria-hidden="true" size={18} />
              : <PowerIcon aria-hidden="true" size={18} />}
            {connected ? 'Disconnect' : 'Connect'}
          </Button>
        </CardAction>
      </CardHeader>
      {connected && (
        <CardContent className="space-y-2">
          <Field>
            <div className="flex items-center gap-1">
              <Label htmlFor="wss-url">Local WSS URL</Label>
              <Help label="How to use the WSS URL">
                In your MQTT client settings, select WSS and paste the full address into the broker URL field.
                In MQTTX Web, select wss://, enter localhost in the Host field, and enter the port from the URL in the Port field.
              </Help>
            </div>
            <div className="flex items-center gap-2">
              <Input
                id="wss-url"
                className="min-w-0 flex-1 font-mono"
                value={status.url}
                readOnly
                onFocus={(event) => event.currentTarget.select()}
              />
              <CopyButton
                key={status.url}
                id="wss-url-copy"
                value={status.url}
                label="Copy the WSS URL"
                showValue={false}
              />
            </div>
          </Field>
          <div className="text-general flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
            {status.mqttVersion && <Badge variant="outline">MQTT {status.mqttVersion}</Badge>}
            <span className="text-label inline-flex items-center gap-1">
              <ArrowDownIcon className="size-3" aria-hidden="true" />
              <span className="sr-only">Received</span>
              {formatTraffic(status.downloadBytes)}
            </span>
            <span className="text-label inline-flex items-center gap-1">
              <ArrowUpIcon className="size-3" aria-hidden="true" />
              <span className="sr-only">Sent</span>
              {formatTraffic(status.uploadBytes)}
            </span>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
