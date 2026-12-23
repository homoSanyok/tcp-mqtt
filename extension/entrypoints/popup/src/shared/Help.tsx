import { AlertCircleIcon, InfoIcon } from 'lucide-react';
import type { ReactNode } from 'react';

import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';

interface HelpProps {
  label: string;
  children: ReactNode;
  isError?: boolean;
}

export function Help({ label, children, isError = false }: HelpProps): ReactNode {
  const Icon = isError ? AlertCircleIcon : InfoIcon;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        nativeButton={false}
        openOnHover
        render={<span className="inline-flex cursor-help" />}
      >
        <Icon aria-hidden="true" size={14} className={isError ? 'text-destructive' : undefined} />
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align="start"
        className={`px-3 py-2${isError ? ' text-destructive wrap-anywhere' : ''}`}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
