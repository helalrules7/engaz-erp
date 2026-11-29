export interface ApiConfig {
  databaseUrl: string;
  jwtSecretB64Url: string;
  jwtAudience: string;
  powersyncUrl: string;
  syncFileKeyHex: string;
  enableDevRoutes: boolean;
  devRoutesSecret: string | null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): ApiConfig {
  const required = (name: string): string => {
    const value = env[name];
    if (!value) throw new Error(`Missing environment variable ${name}`);
    return value;
  };
  return {
    databaseUrl: required('DATABASE_URL'),
    jwtSecretB64Url: required('PS_JWT_SECRET_B64URL'),
    jwtAudience: env.JWT_AUDIENCE ?? 'alatif-dev',
    powersyncUrl: env.POWERSYNC_URL ?? 'http://localhost:8080',
    syncFileKeyHex: required('SYNC_FILE_KEY_HEX'),
    enableDevRoutes: env.NODE_ENV !== 'production',
    devRoutesSecret: env.DEV_ROUTES_SECRET || null,
  };
}
