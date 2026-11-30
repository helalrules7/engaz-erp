import { usePowerSync, useQuery } from '@powersync/react';
import { getLocalDevice, getLocalPrincipal, getSession } from '@engaz/data';
import type { Principal } from '@engaz/domain';
import { useEffect, useState } from 'react';

export interface WhoAmI {
  principal: Principal;
  displayName: string;
  deviceCode: string;
}

/** The signed-in user of this device, read again when the synced user rows change (an owner's role change, A15). */
export function useWhoAmI(): WhoAmI | null {
  const db = usePowerSync();
  const [who, setWho] = useState<WhoAmI | null>(null);
  const { data: users } = useQuery<{ id: string; role: string; approval_limit: string | null }>('SELECT id, role, approval_limit FROM users');
  const key = JSON.stringify(users);
  useEffect(() => {
    let alive = true;
    Promise.all([getLocalPrincipal(db), getSession(db), getLocalDevice(db)])
      .then(([principal, session, device]) => {
        if (alive) setWho({ principal, displayName: session?.displayName ?? '', deviceCode: device?.deviceCode ?? '' });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [db, key]);
  return who;
}
