import type { VoucherDenial } from '@engaz/domain';
import type { MessageKey } from '@engaz/i18n';

const DENIAL_KEYS: Record<VoucherDenial, MessageKey> = {
  forbidden: 'vouchers.denial.forbidden',
  out_of_scope: 'vouchers.denial.out_of_scope',
  not_owner: 'vouchers.denial.not_owner',
  unknown_cash_box: 'vouchers.denial.unknown_cash_box',
};

/** The catalog key that says a denial in words; a value this build does not know gets the generic one. */
export function denialKey(reason: string): MessageKey {
  return (DENIAL_KEYS as Record<string, MessageKey | undefined>)[reason] ?? 'vouchers.denial.unknown';
}
