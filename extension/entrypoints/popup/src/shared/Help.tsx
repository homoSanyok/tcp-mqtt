import { InfoIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface HelpProps {
  label: string;
  children: ReactNode;
}

export function Help({ label, children }: HelpProps): ReactNode {
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        nativeButton={false}
        openOnHover
        render={<span className="inline-flex" />}
      >
        <InfoIcon aria-hidden="true" size={14} />
      </PopoverTrigger>
      <PopoverContent aria-label={label} align="start">
        {children}
      </PopoverContent>
    </Popover>
  );
}
