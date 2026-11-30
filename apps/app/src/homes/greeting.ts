import type { MessageKey } from '@engaz/i18n';

/** "صباح الخير يا ..." until noon, Cairo time; then "مساء الخير" (the accountant home of the approved screens). */
export function greetingKey(hour: number): MessageKey {
  return hour < 12 ? 'home.greeting.morning' : 'home.greeting.evening';
}
