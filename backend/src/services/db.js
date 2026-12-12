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

export async function getPool() {
  if (!poolPromise) {
    const pool = new sql.ConnectionPool(connectionConfig());
    const pending = pool.connect().catch(async error => {
      if (poolPromise === pending) poolPromise = undefined;
      await pool.close().catch(() => {});
      throw error;
    });
    poolPromise = pending;
  }
  return poolPromise;
}

export async function checkDbHealth() {
  try {
    const pool = await getPool();
    await pool.request().query('SELECT 1 AS ok;');
    return 'ok';
  } catch {
    return 'error';
  }
}

/** @typedef {{ id: number | string, type: string, value: string, note: string | null }} BlacklistHit */

/**
 * @param {{ domains?: string[], phones?: string[], accounts?: string[] }} [input]
 * @returns {Promise<BlacklistHit[]>}
 */
export async function checkBlacklist({ domains = [], phones = [], accounts = [] } = {}) {
  const normalizeDomain = value => value.toLowerCase().replace(/\.$/, '');
  const candidates = [];
  for (const [type, values, normalize] of [
    ['domain', domains, normalizeDomain],
    ['phone', phones, value => value.replace(/[\s().-]/g, '')],
    ['account', accounts, value => value.replace(/\s/g, '')],
  ]) {
    if (!Array.isArray(values)) throw new TypeError(`Invalid blacklist input: ${type}`);
    const unique = new Set(values.filter(value => typeof value === 'string').map(value => normalize(value.trim())));
    for (const value of unique) {
      if (value && value.length <= 2048) candidates.push({ type, value });
    }
  }
  if (!candidates.length) return [];

  const pool = await getPool();
  const result = await pool.request()
    .input('candidates', sql.NVarChar(sql.MAX), JSON.stringify(candidates))
    .query(`
      SELECT b.id, b.type, b.value, b.note
      FROM dbo.blacklist AS b
      WHERE EXISTS (
        SELECT 1 FROM OPENJSON(@candidates)
          WITH (type nvarchar(50), value nvarchar(2048)) AS c
        WHERE c.type = b.type AND c.value = b.value
      )
      ORDER BY b.id;
    `);
  return result.recordset;
}

/** @param {{requestId: string, source: string, level: string, scenarioId?: string | null, contentHash: string}} entry */
export async function logCheck({ requestId, source, level, scenarioId = null, contentHash }) {
  if (typeof contentHash !== 'string' || !/^[a-f0-9]{64}$/i.test(contentHash)) {
    throw new TypeError('contentHash must be a SHA-256 hex digest.');
  }
  const pool = await getPool();
  await pool.request()
    .input('requestId', sql.VarChar(64), requestId)
    .input('source', sql.NVarChar(50), source)
    .input('level', sql.NVarChar(20), level)
    .input('scenarioId', sql.NVarChar(80), scenarioId)
    .input('contentHash', sql.Char(64), contentHash)
    .query(`INSERT INTO dbo.check_logs (request_id, source, level, scenario_id, content_hash)
      VALUES (@requestId, @source, @level, @scenarioId, @contentHash);`);
}

export async function logSms({ requestId, maskedPhone, status, errorCode = null }) {
  if (typeof maskedPhone !== 'string' || !/[*•xX]/.test(maskedPhone) ||
      (maskedPhone.match(/\d/g) ?? []).length > 4) {
    throw new TypeError('maskedPhone must mask all but at most four digits.');
  }
  const pool = await getPool();
  await pool.request()
    .input('requestId', sql.VarChar(64), requestId)
    .input('maskedPhone', sql.NVarChar(32), maskedPhone)
    .input('status', sql.NVarChar(30), status)
    .input('errorCode', sql.NVarChar(100), errorCode)
    .query(`INSERT INTO dbo.sms_logs (request_id, masked_phone, status, error_code)
      VALUES (@requestId, @maskedPhone, @status, @errorCode);`);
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
