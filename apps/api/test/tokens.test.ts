import { base64url, decodeProtectedHeader, SignJWT } from 'jose';
import { describe, expect, it } from 'vitest';
import { hashRefreshToken, issueAccessToken, newRefreshToken, verifyAccessToken, type AccessClaims } from '../src/auth/tokens';
import { testConfig } from './helpers';

const invalid = { statusCode: 401, code: 'invalid_token' };

const claims: AccessClaims = {
  sub: '0193a0c4-0000-7000-8000-0000000000e1',
  company_id: '00000000-0000-4000-8000-000000000001',
  device_id: '0193a0c4-0000-7000-8000-0000000000d1',
  role: 'engineer',
  project_ids: ['0193a0c4-0000-7000-8000-0000000000a1'],
};

const sign = (payload: Record<string, unknown>, key = base64url.decode(testConfig.jwtSecretB64Url)) =>
  new SignJWT(payload).setProtectedHeader({ alg: 'HS256', kid: 'dev-key-1' }).setSubject(claims.sub).setAudience('engaz-dev').setIssuedAt().setExpirationTime('5m').sign(key);

describe('access tokens', () => {
  it('round-trips every claim PowerSync and the API need, with a 15-minute life', async () => {
    const { token, expiresAt } = await issueAccessToken(testConfig, claims);
    expect(await verifyAccessToken(testConfig, token)).toEqual(claims);
    expect(expiresAt.getTime() - Date.now()).toBeGreaterThan(890_000);
    expect(expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(900_000);
  });

  it('carries the kid PowerSync expects', async () => {
    const { token } = await issueAccessToken(testConfig, claims);
    expect(decodeProtectedHeader(token).kid).toBe('dev-key-1');
  });

  it('expires after its TTL', async () => {
    const { token } = await issueAccessToken(testConfig, claims, new Date(Date.now() - 16 * 60_000));
    await expect(verifyAccessToken(testConfig, token)).rejects.toMatchObject(invalid);
  });

  it('rejects a token without device_id, with an unknown role or with bad project ids', async () => {
    const { company_id, role, project_ids, device_id } = claims;
    await expect(verifyAccessToken(testConfig, await sign({ company_id, role, project_ids }))).rejects.toMatchObject(invalid);
    await expect(verifyAccessToken(testConfig, await sign({ company_id, device_id, role: 'admin', project_ids }))).rejects.toMatchObject(invalid);
    await expect(verifyAccessToken(testConfig, await sign({ company_id, device_id, role, project_ids: ['x'] }))).rejects.toMatchObject(invalid);
  });

  it('rejects a token signed with another secret', async () => {
    const forged = await sign({ ...claims }, new TextEncoder().encode('x'.repeat(32)));
    await expect(verifyAccessToken(testConfig, forged)).rejects.toMatchObject(invalid);
  });

  // Ported from the M0 devices.test.ts, which Task 8 deletes (review M7).
  it('rejects a token for another audience', async () => {
    const other = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256', kid: 'dev-key-1' })
      .setSubject(claims.sub)
      .setAudience('someone-else')
      .setIssuedAt()
      .setExpirationTime('5m')
      .sign(base64url.decode(testConfig.jwtSecretB64Url));
    await expect(verifyAccessToken(testConfig, other)).rejects.toMatchObject(invalid);
  });

  it('rejects a token without exp', async () => {
    const forever = await new SignJWT({ ...claims })
      .setProtectedHeader({ alg: 'HS256', kid: 'dev-key-1' })
      .setSubject(claims.sub)
      .setAudience('engaz-dev')
      .setIssuedAt()
      .sign(base64url.decode(testConfig.jwtSecretB64Url));
    await expect(verifyAccessToken(testConfig, forever)).rejects.toMatchObject(invalid);
  });
});

describe('access token hardening', () => {
  const key = () => base64url.decode(testConfig.jwtSecretB64Url);
  const full = { company_id: claims.company_id, device_id: claims.device_id, role: claims.role, project_ids: claims.project_ids };
  const builder = (payload: Record<string, unknown>, header: Record<string, unknown>) =>
    new SignJWT(payload).setProtectedHeader(header as never).setAudience('engaz-dev').setIssuedAt().setExpirationTime('5m');

  it('rejects an HS512 token', async () => {
    const t = await builder(full, { alg: 'HS512', kid: 'dev-key-1' }).setSubject(claims.sub).sign(new TextEncoder().encode('x'.repeat(64)).length ? key() : key());
    await expect(verifyAccessToken(testConfig, t)).rejects.toMatchObject(invalid);
  });

  it('rejects an alg none token', async () => {
    const enc = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const t = `${enc({ alg: 'none', kid: 'dev-key-1' })}.${enc({ ...full, sub: claims.sub, aud: 'engaz-dev', exp: Math.floor(Date.now() / 1000) + 300 })}.`;
    await expect(verifyAccessToken(testConfig, t)).rejects.toMatchObject(invalid);
  });

  it('rejects a malformed token string', async () => {
    await expect(verifyAccessToken(testConfig, 'not.a.jwt')).rejects.toMatchObject(invalid);
    await expect(verifyAccessToken(testConfig, '')).rejects.toMatchObject(invalid);
  });

  it('rejects a non-UUID sub or company_id and a missing sub', async () => {
    const ok = (s: string) => builder(full, { alg: 'HS256', kid: 'dev-key-1' }).setSubject(s).sign(key());
    await expect(verifyAccessToken(testConfig, await ok('not-a-uuid'))).rejects.toMatchObject(invalid);
    const badCompany = await builder({ ...full, company_id: 'nope' }, { alg: 'HS256', kid: 'dev-key-1' }).setSubject(claims.sub).sign(key());
    await expect(verifyAccessToken(testConfig, badCompany)).rejects.toMatchObject(invalid);
    const noSub = await builder(full, { alg: 'HS256', kid: 'dev-key-1' }).sign(key());
    await expect(verifyAccessToken(testConfig, noSub)).rejects.toMatchObject(invalid);
  });

  it('rejects a missing or wrong kid', async () => {
    const noKid = await builder(full, { alg: 'HS256' }).setSubject(claims.sub).sign(key());
    const wrongKid = await builder(full, { alg: 'HS256', kid: 'other' }).setSubject(claims.sub).sign(key());
    await expect(verifyAccessToken(testConfig, noKid)).rejects.toMatchObject(invalid);
    await expect(verifyAccessToken(testConfig, wrongKid)).rejects.toMatchObject(invalid);
  });
});

describe('refresh tokens', () => {
  it('are opaque, random and stored only as a hash', () => {
    const token = newRefreshToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(newRefreshToken()).not.toBe(token);
    expect(hashRefreshToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashRefreshToken(token)).toBe(hashRefreshToken(token));
  });
});
