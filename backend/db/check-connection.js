import sql from 'mssql';
import { getPool, closeDatabase } from '../src/services/db.js';

// Run from backend: node --env-file=.env db/check-connection.js
const expected = ['scenarios', 'kb_documents', 'blacklist', 'check_logs', 'sms_logs', 'banks', 'brands', 'text_rules'];

try {
  const pool = await getPool();
  console.log('Connection successful.');
  const tables = await pool.request().query("SELECT name FROM sys.tables WHERE schema_id = SCHEMA_ID('dbo')");
  const available = new Set(tables.recordset.map(row => row.name));
  const missing = expected.filter(name => !available.has(name));
  for (const table of expected.filter(name => available.has(name))) {
    const result = await pool.request().query(`SELECT COUNT_BIG(*) AS rows FROM dbo.[${table}]`);
    console.log(`dbo.${table}: ${result.recordset[0].rows} rows`);
  }
  const vector = await pool.request()
    .input('q', sql.NVarChar(sql.MAX), JSON.stringify([1, ...Array(767).fill(0)]))
    .query(`DECLARE @v vector(768) = CAST(@q AS vector(768));
      SELECT VECTOR_DISTANCE('cosine', @v, @v) AS distance;`);
  console.log('VECTOR(768) self-distance:', vector.recordset[0].distance);
  if (missing.length) {
    console.error('Missing tables:', missing.join(', '));
    process.exitCode = 1;
  }
} catch (error) {
  // Do not print driver messages or connection objects containing credentials.
  const code = error.code || (error.message === 'INVALID_PORT' ? 'INVALID_PORT' : 'UNKNOWN');
  console.error(`Database check failed (${code}).`);
  const hints = {
    ELOGIN: 'Check SQL authentication, credentials, and database permissions.',
    ETIMEOUT: 'Check the server address, Azure firewall, and outbound port 1433.',
    ESOCKET: 'Check DNS, networking, and TLS certificate settings.',
    EREQUEST: 'Check database permissions and native VECTOR support.',
    INVALID_PORT: 'DB_PORT must be an integer between 1 and 65535.',
  };
  console.error(hints[code] || 'Check connection settings and database availability.');
  process.exitCode = 1;
} finally {
  await closeDatabase();
}
