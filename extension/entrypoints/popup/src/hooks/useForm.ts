import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

export interface BrokerForm {
  url: string;
  useTLS: boolean;
  brokerCA?: File;
  clientId: string | null;
  login: string | null;
  password: string | null;
  useWSS?: boolean;
}

const emptyForm: BrokerForm = { url: '', useTLS: false, clientId: null, login: null, password: null };

async function restoreForm(): Promise<BrokerForm> {
  const [local, session] = await Promise.all([
    browser.storage.local.get('mqttDraft'),
    browser.storage.session.get('mqttPassword'),
  ]);
  const draft: unknown = local.mqttDraft;
  if (typeof draft !== 'object' || draft === null) {
    return emptyForm;
  }

  const credentialsDisabled = 'useCredentials' in draft && draft.useCredentials === false;
  const form: BrokerForm = {
    url: 'broker' in draft && typeof draft.broker === 'string' ? draft.broker.replace(/^(tcp|mqtt):\/\//i, '') : '',
    useTLS: 'useTLS' in draft && draft.useTLS === true,
    clientId: 'clientId' in draft && typeof draft.clientId === 'string' ? draft.clientId || null : null,
    login: !credentialsDisabled && 'username' in draft && typeof draft.username === 'string' ? draft.username || null : null,
    password: !credentialsDisabled && typeof session.mqttPassword === 'string' ? session.mqttPassword || null : null,
  };
  if ('useWSS' in draft && typeof draft.useWSS === 'boolean') {
    form.useWSS = draft.useWSS;
  }
  return form;
}

async function saveForm({ url, useTLS, clientId, login, password, useWSS }: BrokerForm): Promise<void> {
  try {
    const mqttDraft = { broker: url, useTLS, clientId: clientId ?? '', username: login ?? '', useWSS };
    await Promise.all([
      browser.storage.local.set({ mqttDraft }),
      browser.storage.session.set({ mqttPassword: password ?? '' }),
    ]);
  } catch (error) {
    console.warn('Не удалось сохранить параметры MQTT.', error);
  }
}

export function useForm(isLocked: () => boolean): [BrokerForm, (form: BrokerForm) => void] {
  const [draft, setDraft] = useState<BrokerForm | null>(null);

  useEffect(() => {
    let active = true;
    void restoreForm().then((savedForm) => {
      if (active) {
        setDraft((current) => current ?? savedForm);
      }
    }).catch((error: unknown) => {
      console.warn('Не удалось восстановить параметры MQTT.', error);
    });

    return () => {
      active = false;
    };
  }, []);

  function setForm(form: BrokerForm): void {
    if (isLocked()) {
      return;
    }
    setDraft(form);
    void saveForm(form);
  }

  return [draft ?? emptyForm, setForm];
}
