import type { ReactNode } from 'react';

import { TabsList, TabsTrigger } from '@/components/ui/tabs';

interface HeaderProps {
  isComponentMissing: boolean;
  isConnected: boolean;
}

export function Header({ isComponentMissing, isConnected }: HeaderProps): ReactNode {
  return (
    <header className="flex shrink-0 items-center gap-3 pb-1 pl-1">
      <h1 className="flex h-9 shrink-0 items-center">
        <span className="popup-logo max-w-20" role="img" aria-label="MQTT" />
      </h1>
      <TabsList className="ml-auto self-end" aria-label="Extension sections">
        <TabsTrigger
          value="home"
          disabled={isComponentMissing}
          aria-label={isConnected ? 'Home, connected' : undefined}
        >
          {isConnected && <span className="size-1.5 shrink-0 rounded-full bg-orange-500" aria-hidden="true" />}
          Home
        </TabsTrigger>
        {/* TODO: Добавить вкладку «Обновить» после реализации обновления локального компонента. */}
        {isComponentMissing && <TabsTrigger value="update">Download</TabsTrigger>}
        {!isComponentMissing && <TabsTrigger value="trustedSites">Trusted sites</TabsTrigger>}
        <TabsTrigger value="remove" disabled={isComponentMissing}>
          Uninstall
        </TabsTrigger>
      </TabsList>
    </header>
  );
}
