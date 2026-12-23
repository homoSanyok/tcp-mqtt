import { CheckIcon, CopyIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

interface CopyButtonProps {
  id: string;
  value: string;
  label: string;
  showValue?: boolean;
}

export function CopyButton({ id, value, label, showValue = true }: CopyButtonProps): ReactNode {
  const [copyStatus, setCopyStatus] = useState<'copied' | 'error'>();

  useEffect(() => {
    if (copyStatus === 'copied') {
      const timer = window.setTimeout(() => setCopyStatus(undefined), 3000);
      return () => window.clearTimeout(timer);
    }
  }, [copyStatus]);

  async function copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('error');
    }
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        {showValue && <code className="text-general min-w-0 flex-1 break-all font-mono">{value}</code>}
        <Button
          id={id}
          type="button"
          variant="outline"
          size="icon"
          className="cursor-pointer"
          aria-label={label}
          onClick={() => void copy()}
        >
          {copyStatus === 'copied' ? <CheckIcon aria-hidden="true" size={14} /> : <CopyIcon aria-hidden="true" size={14} />}
        </Button>
      </div>
      <div className={copyStatus === 'error' ? 'text-general' : 'sr-only'} role="status">
        {copyStatus === 'copied' && 'Copied.'}
        {copyStatus === 'error' && 'Could not copy to the clipboard.'}
      </div>
    </div>
  );
}
