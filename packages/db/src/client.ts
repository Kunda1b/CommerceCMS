import pg from 'pg';
const { Pool } = pg;

const pool = new Pool({
  connectionString: process.env['DATABASE_URL'] || 'postgresql://cmsadmin:cmssecret@localhost:5432/commercecms',
  min: parseInt(process.env['DATABASE_POOL_MIN'] || '2', 10),
  max: parseInt(process.env['DATABASE_POOL_MAX'] || '20', 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
});

pool.on('error', (err) => {
  console.error('Unexpected database pool error:', err);
});

async function query<T extends pg.QueryResultRow = any>(
  text: string,
  params?: unknown[],
): Promise<pg.QueryResult<T>> {
  const start = Date.now();
  const result = await pool.query<T>(text, params);
  const duration = Date.now() - start;

  if (duration > 100) {
    console.warn(`Slow query (${duration}ms): ${text.substring(0, 200)}`);
  }

  return result;
}

async function getClient(): Promise<pg.PoolClient> {
  return pool.connect();
}

async function setTenantContext(client: pg.PoolClient | pg.QueryResultRow, tenantId: string): Promise<void> {
  await client.query('SELECT set_config($1, $2, true)', ['app.tenant_id', tenantId]);
}

async function withTenant<T>(
  tenantId: string,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await setTenantContext(client, tenantId);
    return await fn(client);
  } finally {
    client.release();
  }
}

async function transaction<T>(
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

function close(): Promise<void> {
  return pool.end();
}

export { pool, query, getClient, setTenantContext, withTenant, transaction, close };
