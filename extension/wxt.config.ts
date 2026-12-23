import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'wxt';

import packageJson from '../package.json' with { type: 'json' };

const icons = {
  16: 'icons/16.png',
  32: 'icons/32.png',
  48: 'icons/48.png',
  128: 'icons/128.png',
};

export default defineConfig({
  vite: () => ({ plugins: [react(), tailwindcss()] }),
  manifestVersion: 3,
  zip: {
    name: packageJson.name,
    artifactTemplate: '{{name}}-{{version}}-{{browser}}{{modeSuffix}}.zip',
  },
  webExt: {
    chromiumProfile: fileURLToPath(new URL('./.wxt/chrome-data', import.meta.url)),
    keepProfileChanges: true,
  },
  manifest: {
    name: 'tcp-mqtt',
    version_name: packageJson.version,
    description: 'Подключение веб-приложений к MQTT по TCP.',
    permissions: ['nativeMessaging', 'storage'],
    icons,
    action: {
      default_icon: icons,
    },
  },
});
