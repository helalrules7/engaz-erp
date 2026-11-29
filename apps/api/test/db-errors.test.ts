import { describe, expect, it } from 'vitest';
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
});
