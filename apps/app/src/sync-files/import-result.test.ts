import { ApiError, NotSignedInError, RequestTimeoutError } from '@engaz/data';
import { ROLES } from '@engaz/domain';
import { describe, expect, it } from 'vitest';
import { importAllowed, importErrorKey, importFailureKey, importResultMessage, SYNC_FILE_MAX_BYTES, syncFileSizeError } from './import-result';

describe('import results (carry-forward T13: "applied" is never shown as live)', () => {
  it('says how many ops the server received, how many it held now, and how many were recorded or already there', () => {
    expect(importResultMessage({ applied: 7, quarantined: 2 })).toEqual({ key: 'syncFiles.importResult', params: { total: 9, held: 2, recorded: 7 } });
    expect(importResultMessage({ applied: 0, quarantined: 0 })).toEqual({ key: 'syncFiles.importEmpty', params: {} });
  });

  it('gives each refusal its own message, and leaves the rest to the general error text', () => {
    expect(importErrorKey(new ApiError(400, 'invalid_sync_file', {}))).toBe('syncFiles.invalidFile');
    expect(importErrorKey(new ApiError(403, 'company_mismatch', {}))).toBe('syncFiles.otherCompany');
    expect(importErrorKey(new ApiError(403, 'forbidden', {}))).toBe('syncFiles.noPermission');
    expect(importErrorKey(new ApiError(403, 'source_device_revoked', {}))).toBe('syncFiles.sourceRevoked');
    expect(importErrorKey(new ApiError(403, 'source_device_not_found', {}))).toBe('syncFiles.sourceUnknown');
    expect(importErrorKey(new ApiError(403, 'source_user_missing', {}))).toBe('syncFiles.sourceUnknown');
    expect(importErrorKey(new ApiError(413, 'FST_ERR_CTP_BODY_TOO_LARGE', {}))).toBe('syncFiles.tooLarge');
    // Fix round 1: an empty file fails the body schema; a token whose user no longer owns this device needs a new sign-in.
    expect(importErrorKey(new ApiError(400, 'invalid_request', {}))).toBe('syncFiles.invalidFile');
    expect(importErrorKey(new ApiError(403, 'device_mismatch', {}))).toBe('syncFiles.needsOnline');
    expect(importErrorKey(new ApiError(503, 'busy', {}))).toBeNull();
  });

  it('never shows the raw text of a failed import call (fix round 1)', () => {
    // The importer's own device was refused: the token manager reacts as on any call, and the screen asks for a sign-in.
    expect(importFailureKey(new ApiError(403, 'device_revoked', { wipe: false }), true)).toBe('syncFiles.needsOnline');
    expect(importFailureKey(new ApiError(401, 'invalid_refresh', {}), true)).toBe('syncFiles.needsOnline');
    // No answer in time, or no answer at all (the request never reached the server).
    expect(importFailureKey(new RequestTimeoutError(120_000), false)).toBe('state.noConnection');
    expect(importFailureKey(new TypeError('Network request failed'), false)).toBe('state.noConnection');
    // A refusal of the file keeps its own message; a busy server keeps the general text, which says when to try again.
    expect(importFailureKey(new ApiError(403, 'source_device_revoked', {}), false)).toBe('syncFiles.sourceRevoked');
    expect(importFailureKey(new ApiError(503, 'busy', {}), false)).toBeNull();
    // Fix round 2: no token to send is a sign-in; busy answers keep the retry text; any other server answer gets a fixed text.
    expect(importFailureKey(new NotSignedInError('no session'), false)).toBe('syncFiles.needsOnline');
    expect(importFailureKey(new ApiError(429, 'rate_limited', {}), false)).toBeNull();
    expect(importFailureKey(new ApiError(500, 'internal_error', {}), false)).toBe('syncFiles.serverFailed');
    expect(importFailureKey(new ApiError(401, 'invalid_token', {}), false)).toBe('syncFiles.serverFailed');
  });

  it('lets only the owner, the accountant and the treasurer import, on every platform (A13, decision D15)', () => {
    expect(ROLES.filter((role) => importAllowed(role))).toEqual(['owner', 'accountant', 'treasurer']);
    expect(importAllowed(null)).toBe(false);
  });

  it('refuses a file larger than any sync file before reading it, and leaves an unknown size to the server', () => {
    expect(syncFileSizeError(SYNC_FILE_MAX_BYTES)).toBeNull();
    expect(syncFileSizeError(SYNC_FILE_MAX_BYTES + 1)).toBe('syncFiles.tooLarge');
    expect(syncFileSizeError(undefined)).toBeNull();
    expect(syncFileSizeError(null)).toBeNull();
  });
});
