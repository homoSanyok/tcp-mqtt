import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

const nativeHostName = 'com.tcp_mqtt.host';

type ComponentState = [isThere: boolean | undefined, isNeedsUpdate: boolean];

export function useInstallation(nativeHostError?: Error): ComponentState {
  const [state, setState] = useState<ComponentState>([undefined, false]);

  useEffect(() => {
    let active = true;

    async function readComponent(): Promise<void> {
      try {
        const reply: unknown = await browser.runtime.sendNativeMessage(nativeHostName, { id: 'status', type: 'status' });
        const supportsStatus = typeof reply === 'object' && reply !== null &&
          'id' in reply && reply.id === 'status' && 'ok' in reply && reply.ok === true &&
          'connected' in reply && typeof reply.connected === 'boolean';

        if (active) {
          setState([true, !supportsStatus || nativeHostError !== undefined]);
        }
      } catch (error) {
        if (active) {
          const message = error instanceof Error ? error.message : String(error);
          const registrationUnavailable = /native messaging host not found|native messaging host is forbidden/i.test(message);

          console.warn('Could not read the native host status.', error);
          setState([!registrationUnavailable, false]);
        }
      }
    }

    void readComponent();
    return () => {
      active = false;
    };
  }, [nativeHostError]);

  return state;
}
