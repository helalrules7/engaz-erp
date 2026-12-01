import { usePowerSync } from '@powersync/react';
import { ApiError, EXPORT_OP_LIMIT, getLocalPrincipal, listSyncExports, pendingWork, type PendingWork } from '@engaz/data';
import { cairoToday, type Role } from '@engaz/domain';
import { formatCount, formatDate, formatTime } from '@engaz/i18n';
import { AppText, Banner, Clay, Column, Row, Solid } from '@engaz/ui';
import { useEffect, useRef, useState } from 'react';
import { api, errorText, useApp } from '../src/app-state';
import { ask } from '../src/ask';
import { useI18n } from '../src/i18n/I18nProvider';
import { createSingleFlight } from '../src/state/single-flight';
import { BACKUPS_SUPPORTED, deleteBackup, listBackups, shareBackup } from '../src/sync-files/backups';
import { SyncFileError } from '../src/sync-files/errors';
import { importAllowed, importErrorKey, importFailureKey, importResultMessage } from '../src/sync-files/import-result';
import { hasNewerCopy, parseSyncFileName, syncFileTime } from '../src/sync-files/names';
import { pickSyncFile } from '../src/sync-files/pick';
import { exportedText } from '../src/state/messages';

type Action = 'export' | 'import' | 'copy';

/** Spec 5.11: export (every role that writes), copies kept on the phone, and import on every platform (A13, D15). */
export default function SyncFilesScreen() {
  const db = usePowerSync();
  const app = useApp();
  const { t } = useI18n();
  const [role, setRole] = useState<Role | null>(null);
  const [pending, setPending] = useState<PendingWork>({ documents: 0, ops: 0, capped: false });
  const [backups, setBackups] = useState<string[]>([]);
  /** The copies this registration wrote, in write order: a delete is offered only among them (controller decision). */
  const [written, setWritten] = useState<string[]>([]);
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const [running, setRunning] = useState<Action | null>(null);
  const flight = useRef(createSingleFlight()).current;
  const busy = running !== null;

  async function refresh(): Promise<void> {
    setPending(await pendingWork(db));
    setBackups(await listBackups());
    setWritten(await listSyncExports(db));
  }

  useEffect(() => {
    getLocalPrincipal(db)
      .then((principal) => setRole(principal.role))
      .catch(() => undefined);
    refresh().catch(() => undefined);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh() reads db: load once per database, not on every render.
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
    // The manager that gives the token hears its refusal, even if a new sign-in replaces it meanwhile.
    const tokens = app.tokens;
    if (!tokens) return t('syncFiles.needsOnline');
    const picked = await pickSyncFile();
    if (!picked) return '';
    try {
      const outcome = importResultMessage(await api.importSyncFile(await tokens.getAccessToken(), picked.text));
      return t(outcome.key, outcome.params);
    } catch (cause) {
      // A refusal of this device itself (revoked, unknown, user disabled) reaches the token manager as from any other
      // call, so the app reacts (A6, A7); a refusal of the file uses its own codes (source_*), which it ignores.
      const key = importFailureKey(cause, tokens.handleApiError(cause));
      throw key ? new SyncFileError(key) : cause;
    }
  }

  async function remove(name: string): Promise<string> {
    const code = parseSyncFileName(name)?.deviceCode ?? '';
    if (!(await ask(t('syncFiles.deleteTitle'), t('syncFiles.deleteBody', { name, code }), t('syncFiles.delete')))) return '';
    await deleteBackup(db, name);
    return '';
  }

  return (
    <Column gap={12}>
      {message && message.text ? <Banner tone={message.tone} message={message.text} /> : null}

      <Solid style={{ gap: 10 }}>
        <AppText variant="section">{t('syncFiles.exportTitle')}</AppText>
        {pending.capped ? (
          // More ops wait than one file holds, so an export could only fail (SyncFileTooLargeError): none is offered.
          <Banner tone="warn" message={t('syncFiles.tooManyOps', { max: formatCount(EXPORT_OP_LIMIT) })} />
        ) : (
          <>
            <AppText tone="muted">{pending.ops === 0 ? t('syncFiles.nothingPending') : t('syncFiles.exportBody', { documents: pending.documents, ops: pending.ops })}</AppText>
            <Clay
              variant="primary"
              label={t('syncFiles.export')}
              busy={running === 'export'}
              disabled={busy && running !== 'export'}
              onPress={() => void run('export', async () => exportedText('syncFiles.exported', await app.exportPendingWork()))}
            />
          </>
        )}
      </Solid>

      {BACKUPS_SUPPORTED ? (
        <Solid style={{ gap: 10 }}>
          <AppText variant="section">{t('syncFiles.backupsTitle')}</AppText>
          <AppText tone="muted">{t('syncFiles.backupsBody')}</AppText>
          {backups.length === 0 ? <AppText tone="muted">{t('syncFiles.noBackups')}</AppText> : null}
          {backups.map((name) => {
            const parsed = parseSyncFileName(name);
            const at = parsed ? syncFileTime(parsed.at) : new Date(0);
            const time = formatTime(at);
            return (
              <Row key={name} justify="space-between" wrap>
                <AppText>{t('syncFiles.backup', { code: parsed?.deviceCode ?? '', date: formatDate(cairoToday(at)), time })}</AppText>
                <Row gap={6}>
                  <Clay size="sm" label={t('syncFiles.share')} disabled={busy} onPress={() => void run('copy', async () => (await shareBackup(name), ''))} />
                  {/* Controller decision: only a copy this registration wrote, with a later one of the same device code still kept. */}
                  {hasNewerCopy(written, backups, name) ? <Clay size="sm" variant="danger" label={t('syncFiles.delete')} disabled={busy} onPress={() => void run('copy', () => remove(name))} /> : null}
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
