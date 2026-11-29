import { usePowerSync, useQuery, useStatus } from '@powersync/react';
import { buildSyncFile, createDraftVoucher, finalizeVoucher, PeriodClosedError, VOUCHERS_SQL, type VoucherListRow } from '@engaz/data';
import { useEffect, useState } from 'react';
import { FlatList, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

export default function SpikeScreen() {
  const db = usePowerSync();
  const status = useStatus();
  const { data: vouchers } = useQuery<VoucherListRow>(VOUCHERS_SQL);
  const [amount, setAmount] = useState('1500');
  const [docDate, setDocDate] = useState(today());
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      void db.getUploadQueueStats().then((stats) => setPending(stats.count));
    }, 1500);
    return () => clearInterval(timer);
  }, [db]);

  async function createVoucher(post: boolean): Promise<void> {
    try {
      const box = await db.getOptional<{ id: string }>('SELECT id FROM cash_boxes LIMIT 1');
      const id = await createDraftVoucher(db, { docDate, amount, cashBoxId: box?.id ?? '', expenseAccount: '5201-LABOR', projectId: null, memo: 'spike' });
      setMessage(post ? `اترحّل: ${await finalizeVoucher(db, id)}` : 'اتحفظ مسودة');
    } catch (cause) {
      setMessage(cause instanceof PeriodClosedError ? 'الفترة مقفولة على الجهاز ده' : String(cause));
    }
  }

  async function exportSyncFile(): Promise<void> {
    const file = await buildSyncFile(db);
    if (Platform.OS !== 'web') {
      setMessage(`ملف المزامنة جاهز (${file.length} حرف). تصديره من الموبايل في M2.`);
      return;
    }
    const url = URL.createObjectURL(new Blob([file], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `engaz-${Date.now()}.ezsync`;
    link.click();
    URL.revokeObjectURL(url);
    setMessage('اتصدّر ملف المزامنة');
  }

  return (
    <View style={styles.screen}>
      <Text style={styles.status}>
        {status.connected ? 'متصل' : 'offline'} · مستني رفع: {pending} · آخر مزامنة: {status.lastSyncedAt?.toLocaleTimeString() ?? 'لسه'}
      </Text>
      <View style={styles.row}>
        <TextInput style={styles.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" accessibilityLabel="المبلغ" />
        <TextInput style={styles.input} value={docDate} onChangeText={setDocDate} accessibilityLabel="التاريخ" />
      </View>
      <View style={styles.row}>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void createVoucher(false)}>
          <Text>مسودة</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={[styles.button, styles.primary]} onPress={() => void createVoucher(true)}>
          <Text>ترحيل</Text>
        </Pressable>
        <Pressable accessibilityRole="button" style={styles.button} onPress={() => void exportSyncFile()}>
          <Text>ملف مزامنة</Text>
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
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 8, padding: 8, minWidth: 120 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, backgroundColor: '#eee' },
  primary: { backgroundColor: '#f59e0b' },
  item: { paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: '#eee' },
});
