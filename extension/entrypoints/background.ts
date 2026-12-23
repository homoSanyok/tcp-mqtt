import { browser } from 'wxt/browser';
import { defineBackground } from 'wxt/utils/define-background';

interface MqttSettings {
  broker: string;
  clientId: string;
  username?: string;
}

export type MqttCommand =
  | {
      type: 'startBridge';
      connection: MqttSettings & { password?: string };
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

const nativeHostName = 'com.tcp_mqtt.host';
const nativeTimeoutMs = 15_000;
const localWssTimeoutMs = 135_000;
const statusIntervalMs = 1_000;

type PopupPort = ReturnType<typeof browser.runtime.connect>;
type NativePort = ReturnType<typeof browser.runtime.connectNative>;
type NativeCommand = MqttCommand | { type: 'status' };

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
  bridgeCredentials?: boolean;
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
    (!('bridgeCredentials' in reply) || typeof reply.bridgeCredentials === 'boolean') &&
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
  let usesBrokerSettings = false;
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
        finish('Не дождались ответа от macOS. Повторите попытку.', 'localWss');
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
      if (state.phase === 'connecting' && state.setupRequired === 'localWss') {
        finish('Переустановите Go-хост из текущей версии проекта.', 'nativeHost');
      } else {
        finish('Для запуска моста нужно разрешить локальный WSS.', 'localWss');
      }
      return;
    }
    if (reply.errorCode === 'local_wss_setup_failed') {
      const error = reply.error && /cancel|denied/i.test(reply.error)
        ? 'macOS не подтвердила доверие. Нажмите кнопку ещё раз и подтвердите запрос.'
        : reply.error ?? 'Не удалось настроить доверие к localhost.';
      finish(error, 'localWss');
      return;
    }
    if (reply.id !== 'disconnect' && reply.error === 'unknown request type') {
      finish('Переустановите Go-хост из текущей версии проекта.', 'nativeHost');
      return;
    }
    finish(reply.error ?? 'Go-хост отклонил запрос.');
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
      case 'startBridge':
        if (!reply.wssUrl || reply.mqttOverWs !== true || (usesBrokerSettings && reply.bridgeCredentials !== true)) {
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

    usesBrokerSettings = command.connection.clientId !== '' || command.connection.username !== undefined;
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
      send(command);
    } catch (error) {
      finish(error instanceof Error ? error.message : 'Не удалось запустить Go-хост.', 'nativeHost');
    }
  }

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
