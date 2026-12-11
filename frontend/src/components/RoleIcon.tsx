import { Banknote, Crown, FileSearch, Receipt, ShieldCheck } from 'lucide-react';
import type { WorkspaceRole } from '../types';

interface RoleIconProps {
  role: WorkspaceRole;
  size?: number;
  className?: string;
}

export function RoleIcon({ role, size = 15, className = '' }: RoleIconProps) {
  switch (role) {
    case 'OWNER':
      return <Crown size={size} className={`shrink-0 ${className}`} />;
    case 'FINANCE':
      return <Banknote size={size} className={`shrink-0 ${className}`} />;
    case 'APPROVER':
      return <ShieldCheck size={size} className={`shrink-0 ${className}`} />;
    case 'AUDITOR':
      return <FileSearch size={size} className={`shrink-0 ${className}`} />;
    case 'CASHIER':
      return <Receipt size={size} className={`shrink-0 ${className}`} />;
  }
}
