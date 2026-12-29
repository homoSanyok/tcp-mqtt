import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

import { nativeHostName } from '@/lib/native-host';
import { readTrustedOrigins, webClientOrigin } from '@/lib/trusted-origins';
import type { TrustedOriginUpdateResult } from '@/lib/trusted-origins';

interface MqttSettings {
  broker: string;
  brokerCA?: string;
  clientId: string;
}

export type MqttCommand =
  | {
      type: 'startBridge';
      connection: MqttSettings;
      authorizeLocalWss?: boolean;
    }
  | { type: 'disconnect' };

export type MqttSetup = 'nativeHost' | 'localWss';

export interface MqttMessage {
  id: number;
  time: number;
  source?: 'broker' | 'client';
  topic: string;
  topicAlias?: number;
  payload?: string;
  payloadEncoding?: 'base64';
  payloadTruncated?: boolean;
}

export interface MqttBridge {
  url: string;
  mqttVersion: string;
  downloadBytes: number;
  uploadBytes: number;
  messages?: MqttMessage[] | null;
}

export type MqttState =
  | { phase: 'idle'; error?: string; setupRequired?: MqttSetup }
  | { phase: 'connecting'; setupRequired?: 'localWss' }
  | ({ phase: 'connected' | 'disconnecting' } & MqttBridge);

const nativeTimeoutMs = 15_000;
const localWssTimeoutMs = 135_000;
const statusIntervalMs = 1_000;

type PopupPort = ReturnType<typeof browser.runtime.connect>;
type NativePort = ReturnType<typeof browser.runtime.connectNative>;
type StartCommand = Extract<MqttCommand, { type: 'startBridge' }>;
type NativeCommand =
  | (StartCommand & { allowedOrigins: string[] })
  | { type: 'hello' | 'status' | 'disconnect' };

interface NativeTraffic {
  sent: number;
  received: number;
}

interface NativeReply {
  id: string;
  ok: boolean;
  error?: string;
  errorCode?: string;
  wssUrl?: string;
  connected?: boolean;
  mqttOverWs?: boolean;
  bridgeClientId?: boolean;
  bridgeCredentials?: boolean;
  originAllowlist?: boolean;
  brokerTLS?: boolean;
  mqttVersions?: string[];
  brokerError?: string;
  traffic?: NativeTraffic;
  messages?: MqttMessage[];
}

function isNativeTraffic(traffic: unknown): traffic is NativeTraffic {
  return typeof traffic === 'object' && traffic !== null &&
    'sent' in traffic && typeof traffic.sent === 'number' && Number.isSafeInteger(traffic.sent) && traffic.sent >= 0 &&
    'received' in traffic && typeof traffic.received === 'number' && Number.isSafeInteger(traffic.received) && traffic.received >= 0;
}

function isMqttMessage(message: unknown): message is MqttMessage {
  return typeof message === 'object' && message !== null &&
    'id' in message && typeof message.id === 'number' && Number.isSafeInteger(message.id) && message.id > 0 &&
    'time' in message && typeof message.time === 'number' && Number.isSafeInteger(message.time) &&
    Math.abs(message.time) <= 8.64e15 &&
    (!('source' in message) || message.source === 'broker' || message.source === 'client') &&
    'topic' in message && typeof message.topic === 'string' &&
    (!('topicAlias' in message) || (typeof message.topicAlias === 'number' &&
      Number.isInteger(message.topicAlias) && message.topicAlias > 0 && message.topicAlias <= 65535)) &&
    (!('payload' in message) || typeof message.payload === 'string') &&
    (!('payloadEncoding' in message) || message.payloadEncoding === 'base64') &&
    (!('payloadTruncated' in message) || typeof message.payloadTruncated === 'boolean');
}

function isNativeReply(reply: unknown): reply is NativeReply {
  return typeof reply === 'object' && reply !== null &&
    'id' in reply && typeof reply.id === 'string' &&
    'ok' in reply && typeof reply.ok === 'boolean' &&
    (!('error' in reply) || typeof reply.error === 'string') &&
    (!('errorCode' in reply) || typeof reply.errorCode === 'string') &&
    (!('wssUrl' in reply) || typeof reply.wssUrl === 'string') &&
    (!('mqttOverWs' in reply) || typeof reply.mqttOverWs === 'boolean') &&
    (!('bridgeClientId' in reply) || typeof reply.bridgeClientId === 'boolean') &&
    (!('bridgeCredentials' in reply) || typeof reply.bridgeCredentials === 'boolean') &&
    (!('originAllowlist' in reply) || typeof reply.originAllowlist === 'boolean') &&
    (!('brokerTLS' in reply) || typeof reply.brokerTLS === 'boolean') &&
    (!('brokerError' in reply) || typeof reply.brokerError === 'string') &&
    (!('mqttVersions' in reply) || (Array.isArray(reply.mqttVersions) &&
      reply.mqttVersions.every((version: unknown) => typeof version === 'string'))) &&
    (!('traffic' in reply) || isNativeTraffic(reply.traffic)) &&
    (!('messages' in reply) || (Array.isArray(reply.messages) && reply.messages.every(isMqttMessage))) &&
    (!('connected' in reply) || typeof reply.connected === 'boolean');
}

export default defineBackground(() => {
  const popups = new Set<PopupPort>();
  let state: MqttState = { phase: 'idle' };
  let nativePort: NativePort | undefined;
  let pending: NativeCommand['type'] | undefined;
  let startRequest: StartCommand | undefined;
  let originUpdates = Promise.resolve();
  let usesClientIdOverride = false;
  let replyTimer: ReturnType<typeof setTimeout> | undefined;
  let statusTimer: ReturnType<typeof setInterval> | undefined;

  function publish(popup: PopupPort): void {
    try {
      popup.postMessage(state);
    } catch {
      popups.delete(popup);
    }
  }

  function setState(next: MqttState): void {
    state = next;
    for (const popup of popups) {
      publish(popup);
    }
  }

  function finish(error?: string, setupRequired?: MqttSetup): void {
    clearTimeout(replyTimer);
    clearInterval(statusTimer);
    pending = undefined;
    startRequest = undefined;
    const port = nativePort;
    nativePort = undefined;
    port?.disconnect();
    setState({ phase: 'idle', error, setupRequired });
  }

  function send(command: NativeCommand): void {
    clearTimeout(replyTimer);
    pending = command.type;
    const authorizing = command.type === 'startBridge' && command.authorizeLocalWss;
    replyTimer = setTimeout(() => {
      if (authorizing) {
        finish('Не дождались подтверждения доверия к сертификату. Повторите попытку.', 'localWss');
      } else {
        finish('Go-хост не ответил вовремя.');
      }
    }, authorizing ? localWssTimeoutMs : nativeTimeoutMs);
    try {
      nativePort?.postMessage({ ...command, id: command.type });
    } catch (error) {
      finish(error instanceof Error ? error.message : 'Не удалось отправить команду Go-хосту.');
    }
  }

  function handleError(reply: NativeReply): void {
    if (reply.errorCode === 'local_wss_setup_required') {
      finish(reply.error ?? 'Trust the local WSS certificate to start the bridge.', 'localWss');
      return;
    }
    if (reply.errorCode === 'local_wss_setup_failed') {
      finish(reply.error ?? 'Не удалось настроить доверие к localhost.', 'localWss');
      return;
    }
    if (reply.id !== 'disconnect' && reply.error === 'unknown request type') {
      finish('Переустановите Go-хост из текущей версии проекта.', 'nativeHost');
      return;
    }
    finish(reply.error ?? 'Go-хост отклонил запрос.');
  }

  async function startWithTrustedOrigins(port: NativePort, command: StartCommand): Promise<void> {
    try {
      await originUpdates;
      const allowedOrigins = await readTrustedOrigins();
      if (nativePort === port) {
        const { broker, brokerCA, clientId } = command.connection;
        send({ ...command, connection: { broker, brokerCA, clientId }, allowedOrigins });
      }
    } catch (error) {
      if (nativePort === port) {
        finish(error instanceof Error ? error.message : 'Could not load trusted sites.');
      }
    }
  }

  function handleNativeReply(port: NativePort, reply: unknown): void {
    if (nativePort !== port || !isNativeReply(reply)) {
      return;
    }
    if (reply.id === 'brokerFailure') {
      if (state.phase === 'connecting' || state.phase === 'connected') {
        finish(reply.error ?? 'Соединение с MQTT-брокером разорвано.');
      }
      return;
    }
    if (reply.id !== pending) {
      return;
    }
    clearTimeout(replyTimer);
    pending = undefined;

    if (!reply.ok) {
      handleError(reply);
      return;
    }
    switch (reply.id) {
      case 'hello': {
        const command = startRequest;
        startRequest = undefined;
        if (reply.originAllowlist !== true || !command ||
          (command.connection.broker.startsWith('tls://') && reply.brokerTLS !== true)) {
          finish('Переустановите Go-хост из текущей версии проекта.', 'nativeHost');
          return;
        }
        void startWithTrustedOrigins(port, command);
        break;
      }
      case 'startBridge':
        if (!reply.wssUrl || reply.mqttOverWs !== true ||
          (usesClientIdOverride && reply.bridgeClientId !== true && reply.bridgeCredentials !== true)) {
          finish('Переустановите Go-хост из текущей версии проекта.', 'nativeHost');
          return;
        }
        setState({
          phase: 'connected',
          url: reply.wssUrl,
          mqttVersion: reply.mqttVersions?.join(', ') ?? '',
          downloadBytes: reply.traffic?.received ?? 0,
          uploadBytes: reply.traffic?.sent ?? 0,
          messages: reply.messages ?? null,
        });
        statusTimer = setInterval(() => {
          if (state.phase === 'connected' && !pending) {
            send({ type: 'status' });
          }
        }, statusIntervalMs);
        break;
      case 'status':
        if (reply.brokerError || reply.connected !== true) {
          finish(reply.brokerError ?? 'Локальный MQTT-мост остановился.');
        } else if (state.phase === 'connected') {
          setState({
            ...state,
            mqttVersion: reply.mqttVersions?.join(', ') ?? '',
            downloadBytes: reply.traffic?.received ?? state.downloadBytes,
            uploadBytes: reply.traffic?.sent ?? state.uploadBytes,
            messages: reply.messages ?? state.messages,
          });
        }
        break;
      case 'disconnect':
        finish();
        break;
    }
  }

  function handleCommand(popup: PopupPort, command: MqttCommand): void {
    if (command.type === 'disconnect') {
      if (state.phase === 'connected') {
        setState({ ...state, phase: 'disconnecting' });
        send(command);
      } else if (state.phase === 'connecting') {
        finish();
      } else {
        publish(popup);
      }
      return;
    }
    if (command.type !== 'startBridge' || state.phase !== 'idle') {
      publish(popup);
      return;
    }

    usesClientIdOverride = command.connection.clientId !== '';
    startRequest = command;
    setState({ phase: 'connecting', setupRequired: command.authorizeLocalWss ? 'localWss' : undefined });
    try {
      const port = browser.runtime.connectNative(nativeHostName);
      nativePort = port;
      port.onMessage.addListener((reply: unknown) => handleNativeReply(port, reply));
      port.onDisconnect.addListener(() => {
        const error = browser.runtime.lastError?.message;
        if (nativePort !== port) {
          return;
        }
        nativePort = undefined;
        if (error && /not found|forbidden|failed to start/i.test(error)) {
          finish(`Chrome не смог запустить Go-хост. ${error}`, 'nativeHost');
        } else {
          finish(error ?? 'Go-хост закрыл соединение.');
        }
      });
      send({ type: 'hello' });
    } catch (error) {
      finish(error instanceof Error ? error.message : 'Не удалось запустить Go-хост.', 'nativeHost');
    }
  }

  browser.runtime.onMessage.addListener((message: unknown, sender, sendResponse: (result: TrustedOriginUpdateResult) => void) => {
    if (sender.url !== browser.runtime.getURL('/popup.html') || typeof message !== 'object' || message === null ||
      !('type' in message) || message.type !== 'updateTrustedOrigin' ||
      !('origin' in message) || typeof message.origin !== 'string' || webClientOrigin(message.origin) !== message.origin ||
      !('allowed' in message) || typeof message.allowed !== 'boolean') {
      return;
    }
    if (state.phase !== 'idle') {
      sendResponse({ error: 'Stop the bridge to edit trusted sites.' });
      return;
    }

    const { origin, allowed } = message;
    const update = originUpdates.then(async () => {
      const origins = new Set(await readTrustedOrigins());
      if (allowed) {
        origins.add(origin);
      } else {
        origins.delete(origin);
      }
      const next = [...origins];
      await browser.storage.local.set({ trustedWebOrigins: next });
      return next;
    });
    originUpdates = update.then(() => undefined, () => undefined);
    void update.then(
      (origins) => sendResponse({ origins }),
      () => sendResponse({ error: 'Could not save trusted sites.' }),
    );
    return true;
  });

  browser.runtime.onConnect.addListener((popup) => {
    if (popup.name !== 'tcp-mqtt-popup' || popup.sender?.url !== browser.runtime.getURL('/popup.html')) {
      return;
    }
    popups.add(popup);
    popup.onDisconnect.addListener(() => popups.delete(popup));
    popup.onMessage.addListener((command: MqttCommand) => handleCommand(popup, command));
    publish(popup);
  });
});
