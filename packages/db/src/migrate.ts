import fs from 'fs';
import path from 'path';
import { pool } from './client.js';

const MIGRATIONS_TABLE = 'schema_migrations';
const MIGRATIONS_DIR = path.join(import.meta.dirname, '..', '..', '..', 'docs', 'database');

async function ensureMigrationsTable(): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ${MIGRATIONS_TABLE} (
      version VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      checksum VARCHAR(64) NOT NULL
    );
  `);
}

function computeChecksum(content: string): string {
  let hash = 0;
  for (let i = 0; i < content.length; i++) {
    const char = content.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash;
  }
  return Math.abs(hash).toString(16).padStart(8, '0');
}

async function getAppliedMigrations(): Promise<Set<string>> {
  const result = await pool.query('SELECT version FROM schema_migrations');
  return new Set(result.rows.map((r) => r['version'] as string));
}

async function applyMigration(
  version: string,
  sql: string,
  checksum: string,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(sql);

    await client.query(
      'INSERT INTO schema_migrations (version, checksum) VALUES ($1, $2)',
      [version, checksum],
    );

    await client.query('COMMIT');
    console.log(`  ✓ Applied migration: ${version}`);
  } catch (error) {
    await client.query('ROLLBACK');
    console.error(`  ✗ Failed migration: ${version}`, error);
    throw error;
  } finally {
    client.release();
  }
}

export async function migrate(): Promise<void> {
  console.log('Running database migrations...\n');

  await ensureMigrationsTable();
  const applied = await getAppliedMigrations();

  const schemaPath = path.join(MIGRATIONS_DIR, 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    console.log('No schema file found at:', schemaPath);
    return;
  }

  const sql = fs.readFileSync(schemaPath, 'utf-8');
  const checksum = computeChecksum(sql);
  const version = 'V001__full_schema';

  if (applied.has(version)) {
    console.log('Schema already applied, checking for new migrations...');
    return;
  }

  await applyMigration(version, sql, checksum);
  console.log('\nAll migrations applied successfully.');
}

// Run directly
const isMain = process.argv[1]?.endsWith('migrate.js') || process.argv[1]?.endsWith('migrate.ts');
if (isMain) {
  migrate()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Migration failed:', err);
      process.exit(1);
    });
}
