import { usePowerSync, useQuery, useStatus } from '@powersync/react';
import {
  createDraftVoucher,
  finalizeVoucher,
  getLocalPrincipal,
  MY_CASH_BOXES_SQL,
  PeriodClosedError,
  PermissionDeniedError,
  VOUCHERS_SQL,
  type CashBoxListRow,
  type VoucherListRow,
} from '@engaz/data';
import { can, hasProjectScope, type Principal } from '@engaz/domain';
import { Link } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { errorText, useApp } from '../src/app-state';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function HomeScreen() {
  const db = usePowerSync();
  const status = useStatus();
  const app = useApp();
  const [principal, setPrincipal] = useState<Principal | null>(null);
  const [amount, setAmount] = useState('1500');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(0);

  useEffect(() => {
    getLocalPrincipal(db)
      .then(setPrincipal)
      .catch((cause: unknown) => setMessage(errorText(cause)));
  }, [db]);

  // The work still waiting to upload stays visible (local-work rule); it survives sign-in problems.
  useEffect(() => {
    const read = () => {
      db.getUploadQueueStats()
        .then((stats) => setPending(stats.count))
        .catch(() => undefined);
    };
    read();
    const timer = setInterval(read, 2000);
    return () => clearInterval(timer);
  }, [db]);

  const { data: vouchers } = useQuery<VoucherListRow>(VOUCHERS_SQL);
  const { data: boxes } = useQuery<CashBoxListRow>(MY_CASH_BOXES_SQL, [principal?.deviceId ?? '']);
  const box = boxes[0];
  const canWrite = principal !== null && can(principal.role, 'pv.write');
  const projectId = principal && hasProjectScope(principal.role) ? (principal.projectIds[0] ?? null) : null;

  async function postVoucher(): Promise<void> {
    if (!box) return;
    try {
      const id = await createDraftVoucher(db, { docDate: today(), amount, cashBoxId: box.id, expenseAccount: '5201-LABOR', projectId, memo: null });
      setMessage(`اترحّل: ${await finalizeVoucher(db, id)}`);
    } catch (cause) {
      if (cause instanceof PeriodClosedError) setMessage('الفترة مقفولة على الجهاز ده');
      else if (cause instanceof PermissionDeniedError) setMessage(`مش مسموح: ${cause.reason}`);
      else setMessage(errorText(cause));
    }
  }

  async function run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (cause) {
      setMessage(errorText(cause));
    }
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.status}>{principal ? `الدور: ${principal.role}` : '...'}</Text>
      <Text>
        {status.connected ? 'متصل' : 'offline'} · آخر مزامنة: {status.lastSyncedAt?.toLocaleTimeString() ?? 'لسه'}
      </Text>
      <Text>مستنية الرفع: {pending}</Text>
      {app.syncBlock ? (
        <View style={styles.banner}>
          <Text>{app.syncBlock}</Text>
          <View style={styles.row}>
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => void run(async () => setMessage(`اتصدّر ملف فيه ${await app.exportPendingWork()} عملية`))}>
              <Text>تصدير ملف المزامنة</Text>
            </Pressable>
            <Pressable accessibilityRole="button" style={styles.button} onPress={() => app.reauthenticate()}>
              <Text>دخول بالباسورد</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
      {!canWrite ? (
        <Text>قراءة بس</Text>
      ) : box ? (
        <View style={styles.row}>
          <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="المبلغ" />
          <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void postVoucher()}>
            <Text>ترحيل سند صرف</Text>
          </Pressable>
        </View>
      ) : (
        <Text>مفيش خزنة مملوكة للجهاز ده</Text>
      )}
      <Text>الخزائن: {boxes.length > 0 ? boxes.map((item) => item.name).join('، ') : 'مفيش'}</Text>
      <View style={styles.row}>
        {principal?.role === 'owner' ? (
          <Link href="/devices" style={styles.button}>
            الأجهزة
          </Link>
        ) : null}
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void run(() => app.signOut())}>
          <Text>تسجيل خروج</Text>
        </Pressable>
      </View>
      <Text>{message}</Text>
      <FlatList
        data={vouchers}
        keyExtractor={(voucher) => voucher.id}
        renderItem={({ item }) => (
          <Text style={styles.item}>
            {item.doc_number ?? 'مسودة'} · {item.status} · {item.amount} · {item.doc_date}
            {item.quarantine_reason ? ` · ${item.quarantine_reason}` : ''}
          </Text>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, padding: 16, gap: 12 },
  status: { fontWeight: '600' },
  banner: { padding: 12, borderRadius: 10, backgroundColor: '#fef3c7', gap: 8 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 8, minWidth: 120 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
});
