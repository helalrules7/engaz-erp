import { useShell } from '../shell/ShellContext';
import { AccountantHome } from './AccountantHome';
import { AuditorHome } from './AuditorHome';
import { EngineerHome } from './EngineerHome';
import { OwnerHome } from './OwnerHome';
import { StorekeeperHome } from './StorekeeperHome';
import { TreasurerHome } from './TreasurerHome';

/** Decision 20: a different home for each of the six roles, on every device. The shell has read the user already. */
export function RoleHome() {
  const { who } = useShell();
  switch (who.principal.role) {
    case 'owner':
      return <OwnerHome who={who} />;
    case 'accountant':
      return <AccountantHome who={who} />;
    case 'treasurer':
      return <TreasurerHome who={who} />;
    case 'storekeeper':
      return <StorekeeperHome who={who} />;
    case 'engineer':
      return <EngineerHome who={who} />;
    case 'auditor':
      return <AuditorHome who={who} />;
  }
}
