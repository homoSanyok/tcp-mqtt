import { useState } from 'react';

export type PopupLocation = 'home' | 'update' | 'trustedSites' | 'remove';

export function useLocation(defaultLocation: PopupLocation = 'home'): [
  location: PopupLocation,
  setLocation: (location: PopupLocation) => void,
] {
  const [location, setLocation] = useState<PopupLocation>();

  return [location ?? defaultLocation, setLocation];
}
