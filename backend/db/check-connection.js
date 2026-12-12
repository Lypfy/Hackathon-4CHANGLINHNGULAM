import sql from 'mssql';

// Run from backend: node --env-file=.env db/check-connection.js
let pool;

try {
  let config = process.env.SQLSERVER_CONNECTION_STRING?.trim();
  if (!config) {
    const required = ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD'];
    const missing = required.filter(key => !process.env[key]?.trim());
    if (missing.length) {
      console.error(`Missing environment variables: ${missing.join(', ')}`);
      process.exitCode = 1;
    } else {
      const port = Number(process.env.DB_PORT || 1433);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
        throw new Error('INVALID_PORT');
      }
      config = {
        server: process.env.DB_SERVER.trim(),
        database: process.env.DB_DATABASE.trim(),
        user: process.env.DB_USER.trim(),
        password: process.env.DB_PASSWORD,
        port,
        connectionTimeout: 15000,
        requestTimeout: 15000,
        options: { encrypt: true, trustServerCertificate: false },
      };
    }
  }

  if (config) {
    pool = await new sql.ConnectionPool(config).connect();
    console.log('Connection successful.');
    const tables = await pool.request().query(`
      SELECT name FROM sys.tables
      WHERE schema_id = SCHEMA_ID('dbo')
        AND name IN ('scenarios', 'kb_documents', 'blacklist', 'check_logs', 'sms_logs')
      ORDER BY name;
    `);
    console.log('Required tables found:', tables.recordset.map(row => row.name));

    const embedding = [1, ...Array(767).fill(0)];
    const vector = await pool.request()
      .input('q', sql.NVarChar(sql.MAX), JSON.stringify(embedding))
      .query(`
        DECLARE @v vector(768) = CAST(@q AS VECTOR(768));
        SELECT VECTOR_DISTANCE('cosine', @v, @v) AS distance;
      `);
    console.log('VECTOR(768) self-distance:', vector.recordset[0].distance);
    if (tables.recordset.length !== 5) {
      console.error('Database is missing required tables. Apply the schema to this database.');
      process.exitCode = 1;
    } else {
      const counts = await pool.request().query(`
        SELECT
          (SELECT COUNT(*) FROM dbo.scenarios) AS scenarios,
          (SELECT COUNT(*) FROM dbo.blacklist) AS blacklist,
          (SELECT COUNT(*) FROM dbo.kb_documents) AS kb_documents;
        SELECT vector_dimensions FROM sys.columns
        WHERE object_id = OBJECT_ID('dbo.kb_documents') AND name = 'embedding';
      `);
      console.log('Database counts:', counts.recordsets[0][0]);
      console.log('Embedding dimensions:', counts.recordsets[1][0]?.vector_dimensions);
    }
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
  await pool?.close();
}
