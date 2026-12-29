import { browser } from 'wxt/browser';

export interface TrustedOriginUpdate {
  type: 'updateTrustedOrigin';
  origin: string;
  allowed: boolean;
}

export type TrustedOriginUpdateResult = { origins: string[] } | { error: string };

export function webClientOrigin(value: string): string | undefined {
  const address = value.trim();
  if (!/^https?:\/\//i.test(address) || address.includes('\\')) {
    return undefined;
  }
  try {
    const url = new URL(address);
    if (url.hostname && !/[*,]/.test(url.hostname) && !url.username && !url.password) {
      return url.origin;
    }
  } catch {
    return undefined;
  }
}

function isOriginList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((origin: unknown) =>
    typeof origin === 'string' && webClientOrigin(origin) === origin);
}

export async function readDefaultTrustedOrigins(): Promise<string[]> {
  const response = await fetch(browser.runtime.getURL('/trusted-origins.json'));
  if (!response.ok) {
    throw new Error('Could not load the default trusted sites.');
  }
  const origins: unknown = await response.json();
  if (!isOriginList(origins)) {
    throw new Error('The default list of trusted sites is invalid.');
  }
  return origins;
}

export async function readTrustedOrigins(defaultOrigins?: string[]): Promise<string[]> {
  const { trustedWebOrigins } = await browser.storage.local.get('trustedWebOrigins');
  if (trustedWebOrigins === undefined) {
    return defaultOrigins ?? readDefaultTrustedOrigins();
  }
  if (!isOriginList(trustedWebOrigins)) {
    throw new Error('The saved list of trusted sites is invalid.');
  }
  return trustedWebOrigins;
}
