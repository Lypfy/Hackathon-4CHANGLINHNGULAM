import sql from 'mssql';

let poolPromise;

function connectionConfig() {
  const connectionString = process.env.SQL_CONNECTION_STRING || process.env.SQLSERVER_CONNECTION_STRING;
  if (connectionString?.trim()) return connectionString.trim();
  for (const key of ['DB_SERVER', 'DB_DATABASE', 'DB_USER', 'DB_PASSWORD']) {
    if (!process.env[key]?.trim()) throw new Error(`Missing database setting: ${key}`);
  }
  const port = Number(process.env.DB_PORT || 1433);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid DB_PORT');
  return {
    server: process.env.DB_SERVER.trim(), database: process.env.DB_DATABASE.trim(),
    user: process.env.DB_USER.trim(), password: process.env.DB_PASSWORD, port,
    connectionTimeout: 15000, requestTimeout: 15000,
    options: { encrypt: true, trustServerCertificate: false },
  };
}

async function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(connectionConfig());
    poolPromise = pool.connect().catch(async error => {
      poolPromise = undefined;
      await pool.close().catch(() => {});
      throw error;
    });
  }
  return poolPromise;
}

export async function queryDocuments(embedding, topK) {
  const pool = await getPool();
  const result = await pool.request()
    .input('q', sql.NVarChar(sql.MAX), JSON.stringify(embedding))
    .input('k', sql.Int, topK)
    .query(`
      SELECT TOP (@k) id, scenario_id AS scenarioId, title, source, url, content,
        VECTOR_DISTANCE('cosine', embedding, CAST(@q AS VECTOR(768))) AS distance
      FROM dbo.kb_documents
      ORDER BY distance ASC;
    `);
  return result.recordset;
}

export async function closeDatabase() {
  const pending = poolPromise;
  poolPromise = undefined;
  if (pending) await (await pending).close();
}
