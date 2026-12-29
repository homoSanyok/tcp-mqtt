import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

import { nativeHostName } from '@/lib/native-host';

type ComponentState = [isThere: boolean | undefined, isNeedsUpdate: boolean];

export function useInstallation(nativeHostError?: Error): ComponentState {
  const [state, setState] = useState<ComponentState>([undefined, false]);

  useEffect(() => {
    let active = true;
    let requestId = 0;

    async function readComponent(): Promise<void> {
      const id = ++requestId;
      try {
        const reply: unknown = await browser.runtime.sendNativeMessage(nativeHostName, { id: 'hello', type: 'hello' });
        const supportsOriginAllowlist = typeof reply === 'object' && reply !== null &&
          'id' in reply && reply.id === 'hello' && 'ok' in reply && reply.ok === true &&
          'originAllowlist' in reply && reply.originAllowlist === true;
        const supportsBrokerTLS = supportsOriginAllowlist && 'brokerTLS' in reply && reply.brokerTLS === true;

        if (active && id === requestId) {
          setState([true, !supportsOriginAllowlist || (nativeHostError !== undefined && !supportsBrokerTLS)]);
        }
      } catch (error) {
        if (active && id === requestId) {
          const message = error instanceof Error ? error.message : String(error);
          const registrationUnavailable = /native messaging host not found|native messaging host is forbidden/i.test(message);

          console.warn('Could not read the native host status.', error);
          setState([!registrationUnavailable, false]);
        }
      }
    }

    void readComponent();
    window.addEventListener('focus', readComponent);
    return () => {
      active = false;
      window.removeEventListener('focus', readComponent);
    };
  }, [nativeHostError]);

  return state;
}
