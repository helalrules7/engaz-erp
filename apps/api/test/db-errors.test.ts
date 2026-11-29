import { describe, expect, it } from 'vitest';
import { classifyDbError } from '../src/ingest/db-errors';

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
