import { useCallback, useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';

import type { MqttBridge, MqttCommand, MqttSetup, MqttState } from '../../../background';
import type { BrokerForm } from './useForm';

export interface ConnectStatus extends MqttBridge {
  connectStatus: boolean;
  error: Error | null;
}

export type ConnectionPhase = MqttState['phase'] | 'loading';

export class ConnectionSetupError extends Error {
  constructor(readonly setup: MqttSetup, message: string, readonly isInitial = false) {
    super(message);
    this.name = 'ConnectionSetupError';
  }
}

const disconnectedStatus: ConnectStatus = {
  connectStatus: false,
  error: null,
  mqttVersion: '',
  url: '',
  downloadBytes: 0,
  uploadBytes: 0,
  messages: null,
};

type PopupPort = ReturnType<typeof browser.runtime.connect>;
type StartCommand = Extract<MqttCommand, { type: 'startBridge' }>;

function brokerUrl(value: string): string {
  const address = value.trim().replace(/^(tcp|mqtt):\/\//i, '');
  if (!/[\s/?#@\\]/.test(address)) {
    const unbracketedIpv6 = !address.startsWith('[') && address.split(':').length > 2;
    try {
      const url = new URL(`tcp://${unbracketedIpv6 ? `[${address}]` : address}`);
      if (url.hostname && url.port !== '0') {
        return `tcp://${url.host}`;
      }
    } catch {
      // Сообщение ниже подходит и для некорректного URL.
    }
  }
  throw new Error('Enter a hostname or IP address and a valid port. For example, broker.example.com:1883.');
}

function startCommand(form: BrokerForm, authorizeLocalWss: boolean): StartCommand {
  const broker = brokerUrl(form.url);
  if (form.password && !form.login) {
    throw new Error('Enter a username when using a broker password.');
  }
  return {
    type: 'startBridge',
    connection: {
      broker,
      clientId: form.clientId?.trim() ?? '',
      username: form.login || undefined,
      password: form.password || undefined,
    },
    authorizeLocalWss,
  };
}

function readStatus(state: MqttState, isInitial: boolean): ConnectStatus {
  if (state.phase === 'idle' || state.phase === 'connecting') {
    const message = state.phase === 'idle' ? state.error : undefined;
    if (state.setupRequired) {
      return {
        ...disconnectedStatus,
        error: new ConnectionSetupError(state.setupRequired, message ?? 'Trust the local WSS certificate to start the bridge.', isInitial),
      };
    }
    return { ...disconnectedStatus, error: message ? new Error(message) : null };
  }
  return {
    connectStatus: true,
    error: null,
    mqttVersion: state.mqttVersion,
    url: state.url,
    downloadBytes: state.downloadBytes,
    uploadBytes: state.uploadBytes,
    messages: state.messages,
  };
}

export function useConnect(
  form: BrokerForm,
  onPhaseChange: (phase: ConnectionPhase) => void,
): [ConnectStatus, (connect: boolean) => void] {
  const [status, setStatus] = useState(disconnectedStatus);
  const portRef = useRef<PopupPort | null>(null);

  const reportError = useCallback((error: Error) => {
    setStatus({ ...disconnectedStatus, error });
    onPhaseChange('idle');
  }, [onPhaseChange]);

  const openPort = useCallback((): PopupPort => {
    if (portRef.current) {
      return portRef.current;
    }

    const port = browser.runtime.connect({ name: 'tcp-mqtt-popup' });
    portRef.current = port;

    let isInitial = true;
    port.onMessage.addListener((state: MqttState) => {
      if (portRef.current === port) {
        setStatus(readStatus(state, isInitial));
        isInitial = false;
        onPhaseChange(state.phase);
      }
    });
    port.onDisconnect.addListener(() => {
      const message = browser.runtime.lastError?.message;
      if (portRef.current !== port) {
        return;
      }
      portRef.current = null;
      reportError(new Error(message ?? 'The connection to the background script was closed.'));
    });
    return port;
  }, [onPhaseChange, reportError]);

  useEffect(() => {
    try {
      openPort();
    } catch (error) {
      reportError(error instanceof Error ? error : new Error('Could not communicate with the extension.'));
    }

    return () => {
      const port = portRef.current;
      portRef.current = null;
      port?.disconnect();
    };
  }, [openPort, reportError]);

  function setConnect(connect: boolean): void {
    const authorizeLocalWss = status.error instanceof ConnectionSetupError && status.error.setup === 'localWss';
    let command: MqttCommand;
    try {
      command = connect ? startCommand(form, authorizeLocalWss) : { type: 'disconnect' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Check your connection settings.';
      reportError(authorizeLocalWss ? new ConnectionSetupError('localWss', message) : new Error(message));
      return;
    }

    try {
      openPort().postMessage(command);
      onPhaseChange(connect ? 'connecting' : 'disconnecting');
    } catch (error) {
      const port = portRef.current;
      portRef.current = null;
      port?.disconnect();
      reportError(error instanceof Error ? error : new Error('Could not communicate with the extension.'));
    }
  }

  return [status, setConnect];
}
