import type { MoneyString } from '@engaz/domain';
import { formatAmount, type AmountFormat } from '@engaz/i18n';
import { View } from 'react-native';
import { amountTone } from '../tone';
import { AppText } from './AppText';
import { Num, type NumProps } from './Num';

export interface AmountProps extends Omit<NumProps, 'children'> {
  /** null: a held row with no amount (review I2); shown as a muted dash instead of throwing while rendering. */
  value: MoneyString | null;
  format?: AmountFormat;
  /** The translated currency label (t('common.currency')), shown small after the number. */
  currency?: string;
  /** Red for a minus sign, green for a plus sign (spec 9.1). */
  colored?: boolean;
}

/** The same character as common.dash in both catalogs: a symbol, not a word. */
const NO_AMOUNT = '—';

/** A money amount from its decimal string: 1,234.50 in both languages (spec 9.2, decision D7). */
export function Amount({ value, format, currency, colored = false, tone, ...rest }: AmountProps) {
  if (value === null) {
    return (
      <Num {...rest} tone="muted">
        {NO_AMOUNT}
      </Num>
    );
  }
  const text = formatAmount(value, format);
  const resolvedTone = tone ?? (colored ? amountTone(text) : undefined);
  const number = (
    <Num {...rest} tone={resolvedTone}>
      {text}
    </Num>
  );
  if (!currency) return number;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 5 }}>
      {number}
      <AppText variant="small" tone="muted">
        {currency}
      </AppText>
    </View>
  );
}
