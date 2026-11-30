import { usePowerSync, useQuery } from '@powersync/react';
import {
  createDraftVoucher,
  finalizeVoucher,
  updateDraftVoucher,
  getLocalPrincipal,
  InvalidVoucherError,
  NotDraftError,
  MY_CASH_BOXES_SQL,
  PeriodClosedError,
  PermissionDeniedError,
  PROJECTS_SQL,
  VOUCHERS_SQL,
  type CashBoxListRow,
  type ProjectRow,
  type VoucherListRow,
} from '@engaz/data';
import { cairoToday, can, type Principal } from '@engaz/domain';
import { formatDate, type MessageKey } from '@engaz/i18n';
import { Amount, AppText, Banner, Clay, Column, Field, Num, Row, Solid, StatusPill, type StatusTone } from '@engaz/ui';
import { useEffect, useRef, useState } from 'react';
import { errorText } from '../src/app-state';
import { useI18n } from '../src/i18n/I18nProvider';
import { t as tr } from '../src/i18n/runtime';
import { createSingleFlight } from '../src/state/single-flight';
import { denialKey } from '../src/vouchers/denial';
import { postVoucher, type PendingDraft, type PostDeps } from '../src/vouchers/post';
import { amountPreview } from '../src/vouchers/preview';
import { voucherProject, voucherProjectChoices, type VoucherProjectChoices } from '../src/vouchers/project';

/** The M1 demo account until the chart of accounts arrives in M2. */
const EXPENSE_ACCOUNT = '5201-LABOR';
const LIST_LIMIT = 50;
const NO_CHOICES: VoucherProjectChoices = { projects: [], allowNone: false };

const STATUS: Record<string, { label: MessageKey; tone: StatusTone }> = {
  draft: { label: 'status.draft', tone: 'wait' },
  posted: { label: 'status.posted', tone: 'done' },
  quarantined: { label: 'status.quarantined', tone: 'danger' },
  discarded: { label: 'status.discarded', tone: 'offline' },
};

function voucherErrorText(cause: unknown): string {
  if (cause instanceof PeriodClosedError) return tr('vouchers.periodClosed');
  if (cause instanceof PermissionDeniedError) return tr('vouchers.denied', { reason: tr(denialKey(cause.reason)) });
  if (cause instanceof InvalidVoucherError) return tr('vouchers.invalid');
  return errorText(cause);
}

/** Payment vouchers on this device (M0/M1a demo, now on the design system): Cairo date, description, amount in words, project. */
export default function VouchersScreen() {
  const db = usePowerSync();
  const { t, language } = useI18n();
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [boxId, setBoxId] = useState<string | null>(null);
  /** undefined: not chosen yet, so the default applies (review I4). */
  const [pickedProject, setPickedProject] = useState<string | null | undefined>(undefined);
  const [amount, setAmount] = useState('');
  const [memo, setMemo] = useState('');
  const [message, setMessage] = useState<{ tone: 'info' | 'danger'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const flight = useRef(createSingleFlight()).current;
  /** A draft that was saved but not posted: the next tap finalizes it instead of creating another (review I1). */
  const pendingDraft = useRef<PendingDraft | null>(null);
  // The default project: an engineer's first project, "no project" for the other writers. Task 17 replaces this line with the top filter's project.
  const filterProjectId: string | null = null;

  useEffect(() => {
    getLocalPrincipal(db)
      .then(setPrincipal)
      .catch((cause: unknown) => setMessage({ tone: 'danger', text: errorText(cause) }));
  }, [db]);

  const { data: vouchers } = useQuery<VoucherListRow>(VOUCHERS_SQL);
  const { data: boxes } = useQuery<CashBoxListRow>(MY_CASH_BOXES_SQL, [principal?.deviceId ?? '']);
  const { data: projects } = useQuery<ProjectRow>(PROJECTS_SQL);
  const box = boxes.find((item) => item.id === boxId) ?? boxes[0];
  const canWrite = principal !== null && can(principal.role, 'pv.write');
  const choices = principal ? voucherProjectChoices(principal, projects) : NO_CHOICES;
  const target = voucherProject(choices, pickedProject, filterProjectId);
  const targetProject = target?.projectId ? choices.projects.find((project) => project.id === target.projectId) : undefined;
  const targetLabel = target === null ? null : targetProject ? `${targetProject.code} · ${targetProject.name}` : t('vouchers.noProject');
  const words = amountPreview(amount, language);

  /** One post at a time: a double tap creates and finalizes one voucher, not two. */
  async function post(): Promise<void> {
    if (!box || target === null || principal === null) return;
    await flight(async () => {
      setBusy(true);
      setMessage(null);
      try {
        const memoText = memo.trim();
        const form = {
          docDate: cairoToday(),
          amount: amount.trim(),
          cashBoxId: box.id,
          expenseAccount: EXPENSE_ACCOUNT,
          projectId: target.projectId,
          memo: memoText === '' ? null : memoText,
        };
        const deps: PostDeps = {
          companyId: principal.companyId,
          isPeriodClosed: async (companyId, year, month) => {
            const rows = await db.getAll<{ status: string }>('SELECT status FROM periods WHERE company_id = ? AND year = ? AND month = ?', [companyId, year, month]);
            return rows[0]?.status === 'closed';
          },
          createDraft: (input) => createDraftVoucher(db, input),
          updateDraft: (id, input) => updateDraftVoucher(db, id, input),
          finalize: (id) => finalizeVoucher(db, id),
          isGone: (cause) => cause instanceof NotDraftError,
          isPeriodClosedError: (cause) => cause instanceof PeriodClosedError,
        };
        const outcome = await postVoucher(deps, form, pendingDraft.current);
        pendingDraft.current = outcome.pending;
        if (outcome.status === 'posted') {
          setMessage({ tone: 'info', text: t('vouchers.posted', { number: outcome.number }) });
          setAmount('');
          setMemo('');
        } else {
          const reason = outcome.status === 'period_closed' ? tr('vouchers.periodClosed') : voucherErrorText(outcome.cause);
          const keptDraft = outcome.pending !== null;
          setMessage({ tone: 'danger', text: keptDraft ? t('vouchers.draftKept', { reason }) : reason });
        }
      } catch (cause) {
        setMessage({ tone: 'danger', text: voucherErrorText(cause) });
      } finally {
        setBusy(false);
      }
    });
  }

  return (
    <Column gap={12} style={{ padding: 4 }}>
      <AppText variant="title" accessibilityRole="header">
        {t('vouchers.title')}
      </AppText>
      {message ? <Banner tone={message.tone} message={message.text} /> : null}

      {!canWrite ? (
        <AppText tone="muted">{t('vouchers.readOnly')}</AppText>
      ) : !box ? (
        <AppText tone="muted">{t('vouchers.noBox')}</AppText>
      ) : (
        <Solid style={{ gap: 10 }}>
          <AppText variant="section">{t('vouchers.new')}</AppText>
          <AppText variant="small" tone="muted">
            {t('vouchers.cashBox')}
          </AppText>
          <Row gap={8} wrap>
            {boxes.map((item) => (
              <Clay key={item.id} size="sm" label={item.name} selected={item.id === box.id} onPress={() => setBoxId(item.id)} />
            ))}
          </Row>
          <AppText variant="small" tone="muted">
            {t('vouchers.project')}
          </AppText>
          {target === null ? (
            <AppText tone="neg">{t('vouchers.noProjectAllowed')}</AppText>
          ) : (
            <Row gap={8} wrap>
              {choices.allowNone ? <Clay size="sm" label={t('vouchers.noProject')} selected={target.projectId === null} onPress={() => setPickedProject(null)} /> : null}
              {choices.projects.map((project) => (
                <Clay key={project.id} size="sm" label={`${project.code} · ${project.name}`} selected={project.id === target.projectId} onPress={() => setPickedProject(project.id)} />
              ))}
            </Row>
          )}
          <Field label={t('vouchers.amount')} keyboardType="decimal-pad" ltr value={amount} onChangeText={setAmount} />
          {words ? (
            <AppText variant="small" tone="muted" accessibilityLiveRegion="polite">
              {words}
            </AppText>
          ) : null}
          <Field label={t('vouchers.memo')} value={memo} onChangeText={setMemo} maxLength={200} />
          <AppText variant="small" tone="muted">
            {t('vouchers.date', { date: formatDate(cairoToday()) })} · {t('vouchers.expense', { account: EXPENSE_ACCOUNT })}
          </AppText>
          {/* Review I4: the project the voucher goes to, said plainly before it is posted (posted vouchers never change). */}
          {targetLabel ? <Banner tone="info" message={t('vouchers.target', { project: targetLabel })} /> : null}
          <Clay variant="primary" label={t('vouchers.post')} busy={busy} disabled={words === null || target === null} onPress={() => void post()} />
        </Solid>
      )}

      <Solid style={{ gap: 8 }}>
        {vouchers.length === 0 ? <AppText tone="muted">{t('vouchers.empty')}</AppText> : null}
        {vouchers.slice(0, LIST_LIMIT).map((voucher) => {
          const status = STATUS[voucher.status] ?? { label: 'status.draft' as MessageKey, tone: 'wait' as StatusTone };
          return (
            <Row key={voucher.id} justify="space-between" wrap style={{ paddingVertical: 6 }}>
              <Column gap={2} style={{ flexShrink: 1 }}>
                {voucher.doc_number ? <Num weight={600}>{voucher.doc_number}</Num> : <AppText weight={600}>{t(status.label)}</AppText>}
                <AppText variant="small" tone="muted">
                  {formatDate(voucher.doc_date)}
                  {voucher.memo ? ` · ${voucher.memo}` : ''}
                </AppText>
                {voucher.quarantine_reason ? (
                  <AppText variant="small" tone="neg">
                    {t('vouchers.held', { reason: voucher.quarantine_reason })}
                  </AppText>
                ) : null}
              </Column>
              <Row gap={8}>
                <StatusPill tone={status.tone} label={t(status.label)} />
                {/* Review I2: a held row may have no amount; Amount shows a dash for null instead of throwing. */}
                <Amount value={voucher.amount} weight={600} />
              </Row>
            </Row>
          );
        })}
      </Solid>
    </Column>
  );
}
