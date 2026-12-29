import { createContext, useId, useState } from 'react';
import type { Context, ReactNode } from 'react';

import { Tabs, TabsContent } from '@/components/ui/tabs';

import { Footer } from './components/Footer';
import { Form } from './components/Form';
import { Header } from './components/Header';
import { Installation } from './components/Installation';
import { Monitoring } from './components/Monitoring';
import { Remove } from './components/Remove';
import { Status } from './components/Status';
import { TrustedOrigins } from './components/TrustedOrigins';
import { ConnectionSetupError, useConnect } from './hooks/useConnect';
import type { ConnectionPhase, ConnectStatus } from './hooks/useConnect';
import { useForm } from './hooks/useForm';
import type { BrokerForm } from './hooks/useForm';
import { useInstallation } from './hooks/useInstallation';
import { useLocation } from './hooks/useLocation';

interface PopupContextValue {
  form: BrokerForm;
  setForm: (form: BrokerForm) => void;
  status: ConnectStatus;
  setupRequired: ConnectionSetupError['setup'] | undefined;
  loading: boolean;
  busy: boolean;
  requestConnect: (connect: boolean) => void;
}

export type PopupStateContext = Context<PopupContextValue | null>;

const PopupContext = createContext<PopupContextValue | null>(null);

export function Layout(): ReactNode {
  const [phase, setPhase] = useState<ConnectionPhase>('loading');
  const [form, setForm, loadingForm] = useForm(isFormLocked);
  const [status, setConnect] = useConnect(form, setPhase);
  const formId = useId();
  const busy = phase === 'connecting' || phase === 'disconnecting';
  const setupError = status.error instanceof ConnectionSetupError ? status.error : undefined;
  const setupRequired = setupError?.setup;
  const [isThere, isNeedsUpdate] = useInstallation(setupError?.setup === 'nativeHost' && !setupError.isInitial ? setupError : undefined);
  const [selectedLocation, setLocation] = useLocation();
  const isComponentMissing = isThere === false;
  const location = isComponentMissing ? 'update' : selectedLocation;
  const loading = loadingForm || phase === 'loading' || isThere === undefined;
  const installationActive = isComponentMissing || isNeedsUpdate;
  const isMonitoringView = location === 'home' && !installationActive && status.connectStatus;

  function isFormLocked(): boolean {
    return loading || busy || installationActive || status.connectStatus;
  }

  function requestConnect(connect: boolean): void {
    if (loading || busy || installationActive) {
      return;
    }
    setConnect(connect);
  }

  return (
    <PopupContext.Provider value={{ form, setForm, status, setupRequired, loading, busy, requestConnect }}>
      <Tabs
        render={<main />}
        className="h-[600px] gap-3.5 overflow-x-hidden overflow-y-auto p-4 [body:has(&)]:overflow-hidden"
        value={location}
        onValueChange={(value) => {
          if (value === 'home' || value === 'trustedSites' || value === 'remove') {
            setLocation(value);
          }
        }}
      >
        <Header isComponentMissing={isComponentMissing} isConnected={status.connectStatus} />
        <TabsContent
          value={isComponentMissing ? 'update' : 'home'}
          className={installationActive ? 'flex-none' : 'grid min-h-0 grid-rows-[auto_minmax(0,1fr)] gap-3'}
        >
          {installationActive ? (
            <Installation isNeedsUpdate={isNeedsUpdate} />
          ) : (
            <>
              <Status context={PopupContext} formId={formId} />
              {isMonitoringView ? (
                <Monitoring messages={status.messages} />
              ) : (
                <Form context={PopupContext} id={formId} />
              )}
            </>
          )}
        </TabsContent>
        <TabsContent value="trustedSites" className="flex-none">
          <TrustedOrigins locked={phase !== 'idle'} />
        </TabsContent>
        <TabsContent value="remove" className="flex-none">
          <Remove />
        </TabsContent>
        {!isMonitoringView && <Footer />}
      </Tabs>
    </PopupContext.Provider>
  );
}
