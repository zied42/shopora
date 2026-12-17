import dotenv from 'dotenv';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
dotenv.config();

const num = (v: string | undefined, d: number) => (v ? Number(v) : d);
const str = (v: string | undefined, d: string) => v ?? d;

const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '',
].filter(Boolean);

const defaultWebBaseUrl = vercelOrigins.length > 0 ? vercelOrigins.join(',') : 'http://localhost:5173';

const resolvedJwtSecret = (() => {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    const seed = [
      process.env.VERCEL_DEPLOYMENT_ID,
      process.env.VERCEL_GIT_COMMIT_SHA,
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
      process.env.VERCEL_URL,
    ].filter(Boolean).join(':') || 'shopora-demo-mode';
    console.warn('[env] JWT_SECRET not set in production; using deterministic demo secret.');
    return createHash('sha256').update(seed).digest('hex');
  }
  return 'dev_secret_change_me';
})();

export const env = {
  PORT: num(process.env.PORT, 5000),
  JWT_SECRET: resolvedJwtSecret,
  DB_DRIVER: str(process.env.DB_DRIVER, 'memory').toLowerCase(),
  DB_HOST: str(process.env.DB_HOST, 'localhost'),
  DB_PORT: num(process.env.DB_PORT, 3306),
  DB_USER: str(process.env.DB_USER, 'root'),
  DB_PASSWORD: str(process.env.DB_PASSWORD, 'root'),
  DB_NAME: str(process.env.DB_NAME, 'ecommerce42'),
  DB_SSL: /^(1|true|yes|on)$/i.test(str(process.env.DB_SSL, '0')),
  API_BASE_URL: str(process.env.API_BASE_URL, 'http://localhost:5000'),
  WEB_BASE_URL: str(process.env.WEB_BASE_URL, defaultWebBaseUrl),
  FLOUCI_PUBLIC_KEY: str(process.env.FLOUCI_PUBLIC_KEY, ''),
  FLOUCI_SECRET_KEY: str(process.env.FLOUCI_SECRET_KEY, ''),
};

if (process.env.NODE_ENV === 'production') {
  const secret = env.JWT_SECRET;
  if (!secret || secret === 'dev_secret_change_me' || secret.length < 32) {
    throw new Error('Production requires JWT_SECRET with at least 32 characters.');
  }
  if (env.DB_DRIVER === 'mysql') {
    if (!process.env.DB_PASSWORD || process.env.DB_PASSWORD === 'root') {
      throw new Error('Production requires a non-default DB_PASSWORD.');
    }
    if (!/^(1|true|yes|on)$/i.test(process.env.DB_SSL ?? '')) {
      throw new Error('Production requires DB_SSL=true for MySQL connections.');
    }
  }
}

function tidbCa(): string | undefined {
  try {
    return readFileSync(resolve(process.cwd(), 'certs', 'isrg-root-x1.pem'), 'utf8');
  } catch {
    return undefined;
  }
}

export function mysqlSsl(host: string = env.DB_HOST): { ca?: string; rejectUnauthorized: boolean } | undefined {
  const isTiDb = /\.tidbcloud\.com$/i.test(host);
  if (!env.DB_SSL && !isTiDb) return undefined;
  const ca = isTiDb ? tidbCa() : undefined;
  return { ...(ca ? { ca } : {}), rejectUnauthorized: true };
}
