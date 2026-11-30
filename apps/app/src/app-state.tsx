/** M1b split (final review): the state lives in src/state/*; this file keeps the old import path for the screens. */
export { api } from './state/api';
export { AppProvider, useApp } from './state/AppProvider';
export { errorText, retryAfterText } from './state/messages';
export { LocalWorkKeptError, type AppState, type Phase } from './state/types';
