import { describe, expect, it } from 'vitest';
import { toWellFormedText } from '@engaz/domain';
import { classifyDbError, sanitizeForPg } from '../src/ingest/db-errors';

describe('classifyDbError', () => {
  it('classifies data exceptions as invalid_payload', () => {
    expect(classifyDbError({ code: '22008' })).toBe('invalid_payload');
  });
  it('reads the SQLSTATE from a wrapped cause', () => {
    expect(classifyDbError({ cause: { code: '23505' } })).toBe('duplicate_number');
  });
  it('classifies other integrity violations as invalid_payload', () => {
    expect(classifyDbError({ code: '23503' })).toBe('invalid_payload');
  });
  it('treats connection faults as transient', () => {
    expect(classifyDbError({ code: '08006' })).toBeNull();
  });
  it('treats unknown errors as transient', () => {
    expect(classifyDbError(new Error('x'))).toBeNull();
  });
  it('maps a primary-key clash with a row this company cannot see to id_conflict', () => {
    expect(classifyDbError({ cause: { code: '23505', constraint: 'payment_vouchers_pkey' } })).toBe('id_conflict');
  });
  it('keeps other unique violations as duplicate_number', () => {
    expect(classifyDbError({ code: '23505', constraint: 'payment_vouchers_company_doc_number_uq' })).toBe('duplicate_number');
  });
  it('maps an RLS violation to company_mismatch', () => {
    const rls = { code: '42501', message: 'new row violates row-level security policy for table "payment_vouchers"' };
    expect(classifyDbError({ message: 'Failed query: insert into "payment_vouchers"', cause: rls })).toBe('company_mismatch');
  });
  it('treats any other 42501 as transient, so a missing GRANT answers 5xx (review M11)', () => {
    expect(classifyDbError({ code: '42501', message: 'permission denied for table payment_vouchers' })).toBeNull();
  });
});

describe('classifyDbError RLS matching', () => {
  it('ignores device-supplied text in the wrapper message; only the 42501 node counts', () => {
    const wrapped = {
      message: 'Failed query: ... params: row-level security',
      cause: { code: '42501', message: 'permission denied for table payment_vouchers' },
    };
    expect(classifyDbError(wrapped)).toBeNull();
  });
});

describe('sanitizeForPg', () => {
  it('replaces NUL in nested keys and values', () => {
    expect(sanitizeForPg({ 'a\u0000b': { c: ['x\u0000y', 1] } })).toEqual({ 'a\uFFFDb': { c: ['x\uFFFDy', 1] } });
  });
  it('walks arrays of strings', () => {
    expect(sanitizeForPg(['\u0000', 'ok'])).toEqual(['\uFFFD', 'ok']);
  });
  it('returns non-string primitives unchanged', () => {
    expect(sanitizeForPg(5)).toBe(5);
    expect(sanitizeForPg(true)).toBe(true);
    expect(sanitizeForPg(null)).toBeNull();
  });
  it('replaces a lone high surrogate', () => {
    expect(sanitizeForPg('a\uD83Db')).toBe('a\uFFFDb');
    expect(sanitizeForPg('end\uD83D')).toBe('end\uFFFD');
  });
  it('replaces a lone low surrogate', () => {
    expect(sanitizeForPg('a\uDE00b')).toBe('a\uFFFDb');
    expect(sanitizeForPg('\uDE00start')).toBe('\uFFFDstart');
  });
  it('leaves a valid surrogate pair intact', () => {
    expect(sanitizeForPg('a\uD83D\uDE00b')).toBe('a\uD83D\uDE00b');
  });
  it('replaces lone surrogates in nested keys and values', () => {
    expect(sanitizeForPg({ 'k\uD800': { inner: ['\uDC00v', 'ok\uD83D\uDE00'] } })).toEqual({
      'k\uFFFD': { inner: ['\uFFFDv', 'ok\uD83D\uDE00'] },
    });
  });
});

describe('toWellFormedText', () => {
  it('replaces lone surrogates and keeps NUL for the database to reject', () => {
    expect(toWellFormedText('x\uD800\u0000\uDFFF\uD83D\uDE00')).toBe('x\uFFFD\u0000\uFFFD\uD83D\uDE00');
  });
});
