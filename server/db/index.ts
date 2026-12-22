import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.ts';

const { Pool } = pg;

export const connectionString =
  process.env.DATABASE_URL ?? 'postgresql://import_intel:import_intel_dev@localhost:5432/import_intel';

export const pool = new Pool({ connectionString });
export const db = drizzle(pool, { schema });
