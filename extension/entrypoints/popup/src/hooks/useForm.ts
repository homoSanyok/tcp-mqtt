import { useEffect, useState } from 'react';
import { browser } from 'wxt/browser';

export interface BrokerForm {
  url: string;
  useTLS: boolean;
  brokerCA?: File;
  clientId: string | null;
  useWSS?: boolean;
}

const emptyForm: BrokerForm = { url: '', useTLS: false, clientId: null };

async function restoreForm(): Promise<BrokerForm> {
  const local = await browser.storage.local.get('mqttDraft');
  const draft: unknown = local.mqttDraft;
  if (typeof draft !== 'object' || draft === null) {
    return emptyForm;
  }

  const form: BrokerForm = {
    url: 'broker' in draft && typeof draft.broker === 'string' ? draft.broker.replace(/^(tcp|mqtt):\/\//i, '') : '',
    useTLS: 'useTLS' in draft && draft.useTLS === true,
    clientId: 'clientId' in draft && typeof draft.clientId === 'string' ? draft.clientId || null : null,
  };
  if ('useWSS' in draft && typeof draft.useWSS === 'boolean') {
    form.useWSS = draft.useWSS;
  }
  if ('username' in draft || 'useCredentials' in draft) {
    await saveForm(form);
  }
  return form;
}

async function saveForm({ url, useTLS, clientId, useWSS }: BrokerForm): Promise<void> {
  try {
    const mqttDraft = { broker: url, useTLS, clientId: clientId ?? '', useWSS };
    await browser.storage.local.set({ mqttDraft });
  } catch (error) {
    console.warn('Не удалось сохранить параметры MQTT.', error);
  }
}

export function useForm(isLocked: () => boolean): [BrokerForm, (form: BrokerForm) => void, boolean] {
  const [draft, setDraft] = useState<BrokerForm | null>(null);

  useEffect(() => {
    let active = true;
    void browser.storage.session.remove('mqttPassword').catch((error: unknown) => {
      console.warn('Не удалось удалить сохранённый пароль MQTT.', error);
    });
    void restoreForm().catch((error: unknown) => {
      console.warn('Не удалось восстановить параметры MQTT.', error);
      return emptyForm;
    }).then((savedForm) => {
      if (active) {
        setDraft(savedForm);
      }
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

  return [draft ?? emptyForm, setForm, draft === null];
}
