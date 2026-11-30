import { usePowerSync } from '@powersync/react';
import { ApiError, getLocalPrincipal, pendingWork, type PendingWork } from '@engaz/data';
import { cairoToday, type Role } from '@engaz/domain';
import { formatShortDate, formatTime } from '@engaz/i18n';
import { AppText, Banner, Clay, Column, Row, Solid } from '@engaz/ui';
import { useEffect, useRef, useState } from 'react';
import { api, errorText, useApp } from '../src/app-state';
import { ask } from '../src/ask';
import { useI18n } from '../src/i18n/I18nProvider';
import { createSingleFlight } from '../src/state/single-flight';
import { BACKUPS_SUPPORTED, deleteBackup, listBackups, shareBackup } from '../src/sync-files/backups';
import { SyncFileError } from '../src/sync-files/errors';
import { importAllowed, importErrorKey, importResultMessage } from '../src/sync-files/import-result';
import { hasNewerCopy, parseSyncFileName } from '../src/sync-files/names';
import { pickSyncFile } from '../src/sync-files/pick';

type Action = 'export' | 'import' | 'copy';

/** "2026-11-30T10-05-06-789Z" from a file name back to a Date. */
function backupDate(at: string): Date {
  return new Date(at.replace(/T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z$/, 'T$1:$2:$3.$4Z'));
}

/** Spec 5.11: export (every role that writes), copies kept on the phone, and import on every platform (A13, D15). */
export default function SyncFilesScreen() {
  const db = usePowerSync();
  const app = useApp();
  const { t } = useI18n();
  const [role, setRole] = useState<Role | null>(null);
  const [pending, setPending] = useState<PendingWork>({ documents: 0, ops: 0, capped: false });
  const [backups, setBackups] = useState<string[]>([]);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const [running, setRunning] = useState<Action | null>(null);
  const flight = useRef(createSingleFlight()).current;
  const busy = running !== null;

  async function refresh(): Promise<void> {
    setPending(await pendingWork(db));
    setBackups(await listBackups());
  }

  useEffect(() => {
    getLocalPrincipal(db)
      .then((principal) => setRole(principal.role))
      .catch(() => undefined);
    refresh().catch(() => undefined);
  }, [db]);

  /** One action at a time: a double tap never exports, imports, shares or deletes twice. Only the running button spins. */
  async function run(which: Action, action: () => Promise<string>): Promise<void> {
    await flight(async () => {
      setRunning(which);
      setMessage(null);
      try {
        setMessage({ tone: 'info', text: await action() });
      } catch (cause) {
        const key = cause instanceof SyncFileError ? cause.key : cause instanceof ApiError ? importErrorKey(cause) : null;
        setMessage({ tone: 'danger', text: key ? t(key) : t('syncFiles.failed', { reason: errorText(cause) }) });
      } finally {
        setRunning(null);
        refresh().catch(() => undefined);
      }
    });
  }

  /** The same call on every platform: the file's text to POST /api/sync/import-file, and the honest counts back. */
  async function importFile(): Promise<string> {
    if (!app.tokens) return t('syncFiles.needsOnline');
    const picked = await pickSyncFile();
    if (!picked) return '';
    const result = await api.importSyncFile(await app.tokens.getAccessToken(), picked.text);
    const outcome = importResultMessage(result);
    return t(outcome.key, outcome.params);
  }

  async function remove(name: string): Promise<string> {
    const code = parseSyncFileName(name)?.deviceCode ?? '';
    if (!(await ask(t('syncFiles.deleteTitle'), t('syncFiles.deleteBody', { name, code }), t('syncFiles.delete')))) return '';
    await deleteBackup(name);
    return '';
  }

  return (
    <Column gap={12} style={{ padding: 4 }}>
      <AppText variant="title" accessibilityRole="header">
        {t('syncFiles.title')}
      </AppText>
      {message && message.text ? <Banner tone={message.tone} message={message.text} /> : null}

      <Solid style={{ gap: 10 }}>
        <AppText variant="section">{t('syncFiles.exportTitle')}</AppText>
        <AppText tone="muted">{pending.ops === 0 ? t('syncFiles.nothingPending') : t('syncFiles.exportBody', { documents: pending.documents, ops: pending.ops })}</AppText>
        <Clay
          variant="primary"
          label={t('syncFiles.export')}
          busy={running === 'export'}
          disabled={busy && running !== 'export'}
          onPress={() => void run('export', async () => t('syncFiles.exported', { count: await app.exportPendingWork() }))}
        />
      </Solid>

      {BACKUPS_SUPPORTED ? (
        <Solid style={{ gap: 10 }}>
          <AppText variant="section">{t('syncFiles.backupsTitle')}</AppText>
          <AppText tone="muted">{t('syncFiles.backupsBody')}</AppText>
          {backups.length === 0 ? <AppText tone="muted">{t('syncFiles.noBackups')}</AppText> : null}
          {backups.map((name) => {
            const parsed = parseSyncFileName(name);
            const at = parsed ? backupDate(parsed.at) : new Date(0);
            const time = formatTime(at);
            return (
              <Row key={name} justify="space-between" wrap>
                <AppText>{t('syncFiles.backup', { code: parsed?.deviceCode ?? '', date: formatShortDate(cairoToday(at)), time })}</AppText>
                <Row gap={6}>
                  <Clay size="sm" label={t('syncFiles.share')} disabled={busy} onPress={() => void run('copy', async () => (await shareBackup(name), ''))} />
                  {/* Review I1: only a copy that a newer copy of the same device code covers. */}
                  {hasNewerCopy(backups, name) ? <Clay size="sm" variant="danger" label={t('syncFiles.delete')} disabled={busy} onPress={() => void run('copy', () => remove(name))} /> : null}
                </Row>
              </Row>
            );
          })}
        </Solid>
      ) : null}

      {importAllowed(role) ? (
        <Solid style={{ gap: 10 }}>
          <AppText variant="section">{t('syncFiles.importTitle')}</AppText>
          <AppText tone="muted">{t('syncFiles.importBody')}</AppText>
          <Clay label={t('syncFiles.import')} busy={running === 'import'} disabled={busy && running !== 'import'} onPress={() => void run('import', importFile)} />
        </Solid>
      ) : null}
    </Column>
  );
}
