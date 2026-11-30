import { usePowerSync, useQuery } from '@powersync/react';
import { getLocalDevice, getLocalPrincipal, getSession } from '@engaz/data';
import type { Principal } from '@engaz/domain';
import { useEffect, useState } from 'react';

export interface WhoAmI {
  principal: Principal;
  displayName: string;
  deviceCode: string;
}

/**
 * The signed-in user of this device (or why it could not be read, with a retry), read again when the synced user rows
 * or project links change (an owner's role or project change, A15).
 */
export function useWhoAmI(): { who: WhoAmI | null; failed: boolean; retry: () => void } {
  const db = usePowerSync();
  const [who, setWho] = useState<WhoAmI | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const { data: users } = useQuery<{ id: string; role: string; approval_limit: string | null }>('SELECT id, role, approval_limit FROM users');
  const { data: links } = useQuery<{ user_id: string; project_id: string }>('SELECT user_id, project_id FROM user_projects ORDER BY user_id, project_id');
  const key = JSON.stringify([users, links]);
  useEffect(() => {
    let alive = true;
    Promise.all([getLocalPrincipal(db), getSession(db), getLocalDevice(db)])
      .then(([principal, session, device]) => {
        if (!alive) return;
        setWho({ principal, displayName: session?.displayName ?? '', deviceCode: device?.deviceCode ?? '' });
        setFailed(false);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [db, key, attempt]);
  return { who, failed, retry: () => { setFailed(false); setAttempt((n) => n + 1); } };
}
