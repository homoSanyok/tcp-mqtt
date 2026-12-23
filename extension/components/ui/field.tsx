import type { ReactNode } from 'react';

interface FieldProps {
  children: ReactNode;
}

export function Field({ children }: FieldProps): ReactNode {
  return <div className="grid min-w-0 gap-1">{children}</div>;
}
