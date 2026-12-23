import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

const rawUrl = process.env.DATABASE_URL?.trim() ?? '';
const isPostgresUrl = /^postgres(ql)?:\/\//i.test(rawUrl);

export const dbDriver: 'pg' | 'pglite' = isPostgresUrl ? 'pg' : 'pglite';
export const connectionString = isPostgresUrl ? rawUrl : '';

let poolInstance: pg.Pool | null = null;
let pgliteInstance: PGlite | null = null;
let dbInstance: NodePgDatabase<typeof schema>;
let resolvedTargetLabel: string;

if (isPostgresUrl) {
  poolInstance = new Pool({ connectionString: rawUrl });
  dbInstance = drizzlePg(poolInstance, { schema });
  resolvedTargetLabel = 'PostgreSQL (pg)';
} else {
  let dataDir: string;
  if (/^pglite:\/\//i.test(rawUrl)) {
    const suffix = rawUrl.slice('pglite://'.length).trim();
    if (suffix === 'memory' || suffix === ':memory:') {
      dataDir = 'memory://';
    } else {
      dataDir = path.resolve(process.cwd(), suffix || '.data/pglite');
    }
  } else {
    const envDir = process.env.PGLITE_DATA_DIR?.trim();
    dataDir = envDir
      ? path.resolve(process.cwd(), envDir)
      : path.resolve(process.cwd(), '.data/pglite');
  }

  if (dataDir !== 'memory://') {
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
    pgliteInstance = new PGlite(dataDir);
    const rel = path.relative(process.cwd(), dataDir) || dataDir;
    resolvedTargetLabel = `Embedded PGlite (${rel.replace(/\\/g, '/')})`;
  } else {
    pgliteInstance = new PGlite();
    resolvedTargetLabel = 'Embedded PGlite (memory)';
  }

  dbInstance = drizzlePglite(pgliteInstance, {
    schema,
  }) as unknown as NodePgDatabase<typeof schema>;
}

export const pool = poolInstance;
export const db = dbInstance;
export const dbTargetLabel = resolvedTargetLabel;

export async function execSql(sql: string): Promise<void> {
  if (poolInstance) {
    await poolInstance.query(sql);
    return;
  }
  // PostgreSQL 16+ in PGlite provides gen_random_uuid() natively without pgcrypto extension
  const cleanedSql = sql.replace(/^\s*CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pgcrypto\s*;\s*$/gim, '');
  await pgliteInstance!.exec(cleanedSql);
}

export async function closeDb(): Promise<void> {
  if (poolInstance) {
    await poolInstance.end();
    return;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
  }
}
