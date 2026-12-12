import { connectionConfig } from '../src/services/db.js';
import sql from 'mssql';
import { createHash } from 'node:crypto';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

const MODEL = 'gemini-embedding-001';
const DIMENSIONS = 768;
const TASK = 'RETRIEVAL_DOCUMENT';
const cacheDirectory = new URL('../.cache/embeddings/', import.meta.url);

export function normalizeEmbedding(values) {
  if (!Array.isArray(values) || values.length !== DIMENSIONS ||
      Array.from(values).some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('Embedding must contain exactly 768 finite numbers.');
  }
  const norm = Math.hypot(...values);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Embedding must be nonzero.');
  return values.map(value => value / norm);
}

export function embeddingKey(article) {
  return createHash('sha256').update(JSON.stringify({
    model: MODEL, dimensions: DIMENSIONS, task: TASK, normalization: 'l2-v1',
    title: article.title, content: article.content,
  })).digest('hex');
}

export function validateData(scenarios, articles, blacklist) {
  if (![scenarios, articles, blacklist].every(Array.isArray) ||
      scenarios.length === 0 || articles.length === 0) {
    throw new Error('Expected nonempty scenario/article arrays and a blacklist array.');
  }
  const check = (row, limits) => {
    for (const [key, limit] of Object.entries(limits)) {
      if (typeof row?.[key] !== 'string' || !row[key].trim() || row[key].length > limit) {
        throw new Error(`Invalid data field: ${key}.`);
      }
    }
  };
  const scenarioIds = new Set();
  for (const row of scenarios) {
    check(row, { id: 80, name: 200, description: Infinity });
    if (scenarioIds.has(row.id)) throw new Error('Duplicate scenario ID.');
    scenarioIds.add(row.id);
  }
  const articleIds = new Set();
  for (const row of articles) {
    check(row, { id: 100, scenario_id: 80, title: 300, source: 200, url: 2048, content: 800 });
    if (!scenarioIds.has(row.scenario_id)) throw new Error('Article references an unknown scenario.');
    if (articleIds.has(row.id)) throw new Error('Duplicate article ID.');
    if (new URL(row.url).protocol !== 'https:') throw new Error('Article source must use HTTPS.');
    articleIds.add(row.id);
  }
  const blacklistKeys = new Set();
  for (const row of blacklist) {
    check(row, { type: 50, value: 2048, note: Infinity });
    const key = JSON.stringify([row.type, row.value]);
    if (blacklistKeys.has(key)) throw new Error('Duplicate blacklist entry.');
    blacklistKeys.add(key);
  }
}

async function embed(article, apiKey) {
  const key = embeddingKey(article);
  const cachePath = new URL(`${key}.json`, cacheDirectory);
  try {
    const values = JSON.parse(await readFile(cachePath, 'utf8'));
    return { values: normalizeEmbedding(values), cached: true };
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error(`Invalid embedding cache for ${article.id}.`);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    let response;
    try {
      response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:embedContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({
          model: `models/${MODEL}`,
          content: { parts: [{ text: article.content }] },
          title: article.title, taskType: TASK, outputDimensionality: DIMENSIONS,
        }),
        signal: AbortSignal.timeout(30000),
      });
    } catch {
      if (attempt === 4) throw new Error(`Gemini network/timeout failure for ${article.id}.`);
      console.log(`Gemini network retry ${attempt + 1}/4 for ${article.id}.`);
      await sleep(2000 * 2 ** attempt);
      continue;
    }
    if (!response.ok) {
      const retryable = [429, 500, 502, 503, 504].includes(response.status);
      const retryAfter = Number(response.headers.get('retry-after'));
      await response.body?.cancel();
      if (!retryable || attempt === 4) {
        throw new Error(`Gemini HTTP ${response.status} for ${article.id}; check API key, model access and quota.`);
      }
      const delay = Math.min(60000, Math.max(2000 * 2 ** attempt, retryAfter * 1000 || 0));
      console.log(`Gemini HTTP ${response.status}: retry ${attempt + 1}/4 in ${delay / 1000}s.`);
      await sleep(delay);
      continue;
    }
    const payload = await response.json();
    const values = normalizeEmbedding(payload.embedding?.values);
    const temporary = new URL(`${key}.${process.pid}.tmp`, cacheDirectory);
    await writeFile(temporary, JSON.stringify(values), 'utf8');
    await rename(temporary, cachePath);
    return { values, cached: false };
  }
}

const load = async name => JSON.parse(await readFile(new URL(`../data/${name}.json`, import.meta.url), 'utf8'));

async function seedCatalogs(transaction) {
  const rules = await load('text_rules');
  for (const rule of rules) {
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(80), rule.id)
      .input('phrases', sql.NVarChar(sql.MAX), JSON.stringify(rule.phrases))
      .input('message', sql.NVarChar(500), rule.message)
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.text_rules WHERE id=@id)
        INSERT dbo.text_rules(id,phrases,message) VALUES(@id,@phrases,@message)`);
  }
  const [banks, aliases, brands] = await Promise.all([load('banks'), load('bank_aliases'), load('brands')]);
  for (const [bin, name] of Object.entries(banks)) {
    await new sql.Request(transaction)
      .input('bin', sql.Char(6), bin)
      .input('name', sql.NVarChar(200), name)
      .input('aliases', sql.NVarChar(sql.MAX), JSON.stringify(aliases[bin] ?? []))
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.banks WHERE bin=@bin)
        INSERT dbo.banks(bin,name,aliases) VALUES(@bin,@name,@aliases)`);
  }
  for (const brand of brands) {
    await new sql.Request(transaction)
      .input('id', sql.NVarChar(80), brand.id)
      .input('name', sql.NVarChar(200), brand.name)
      .input('domains', sql.NVarChar(sql.MAX), JSON.stringify(brand.officialDomains))
      .input('keywords', sql.NVarChar(sql.MAX), JSON.stringify(brand.keywords))
      .query(`IF NOT EXISTS (SELECT 1 FROM dbo.brands WHERE id=@id)
        INSERT dbo.brands(id,name,official_domains,keywords) VALUES(@id,@name,@domains,@keywords)`);
  }
}

export async function main() {
  const [scenarios, articles, blacklist] = await Promise.all([
    load('scenarios'), load('kb_articles'), load('blacklist'),
  ]);
  validateData(scenarios, articles, blacklist);
  if (articles.length < 30) throw new Error('At least 30 input articles are required.');
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY in backend/.env.');
  if (process.env.GEMINI_EMBEDDING_MODEL && process.env.GEMINI_EMBEDDING_MODEL !== MODEL) {
    throw new Error(`GEMINI_EMBEDDING_MODEL must be ${MODEL}.`);
  }

  const pool = await new sql.ConnectionPool(connectionConfig()).connect();
  try {
    await pool.request().query(await readFile(new URL('./schema.sql', import.meta.url), 'utf8'));
    console.log('Schema applied.');
    await mkdir(cacheDirectory, { recursive: true });
    const embedded = [];
    for (const article of articles) {
      const result = await embed(article, apiKey);
      embedded.push({ ...article, embedding: result.values });
      console.log(`Embedding ${embedded.length}/${articles.length}: ${article.id} (${result.cached ? 'cache' : MODEL}).`);
    }

    // Network calls finish before opening the transaction to avoid long-lived locks.
    const transaction = new sql.Transaction(pool);
    let rolledBack = false;
    transaction.on('rollback', () => { rolledBack = true; });
    await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
    try {
      await seedCatalogs(transaction);
      for (const row of scenarios) {
        await new sql.Request(transaction)
          .input('id', sql.NVarChar(80), row.id)
          .input('name', sql.NVarChar(200), row.name)
          .input('description', sql.NVarChar(sql.MAX), row.description)
          .query(`
            UPDATE dbo.scenarios SET name=@name, description=@description WHERE id=@id;
            IF @@ROWCOUNT=0 INSERT dbo.scenarios(id,name,description) VALUES(@id,@name,@description);
          `);
      }
      for (const row of blacklist) {
        await new sql.Request(transaction)
          .input('type', sql.NVarChar(50), row.type)
          .input('value', sql.NVarChar(2048), row.value)
          .input('note', sql.NVarChar(sql.MAX), row.note)
          .query(`
            UPDATE dbo.blacklist SET note=@note WHERE type=@type AND value=@value;
            IF @@ROWCOUNT=0 INSERT dbo.blacklist(type,value,note) VALUES(@type,@value,@note);
          `);
      }
      for (const row of embedded) {
        await new sql.Request(transaction)
          .input('id', sql.NVarChar(100), row.id)
          .input('scenario_id', sql.NVarChar(80), row.scenario_id)
          .input('title', sql.NVarChar(300), row.title)
          .input('source', sql.NVarChar(200), row.source)
          .input('url', sql.NVarChar(2048), row.url)
          .input('content', sql.NVarChar(sql.MAX), row.content)
          .input('q', sql.NVarChar(sql.MAX), JSON.stringify(row.embedding))
          .query(`
            UPDATE dbo.kb_documents SET scenario_id=@scenario_id, title=@title,
              source=@source, url=@url, content=@content, embedding=CAST(@q AS VECTOR(768))
            WHERE id=@id;
            IF @@ROWCOUNT=0
              INSERT dbo.kb_documents(id,scenario_id,title,source,url,content,embedding)
              VALUES(@id,@scenario_id,@title,@source,@url,@content,CAST(@q AS VECTOR(768)));
          `);
      }
      const verification = await new sql.Request(transaction)
        .input('ids', sql.NVarChar(sql.MAX), JSON.stringify(articles.map(row => row.id)))
        .query(`
          SELECT COUNT(*) AS total FROM dbo.kb_documents;
          SELECT COUNT(*) AS seeded FROM dbo.kb_documents
          WHERE id IN (SELECT value FROM OPENJSON(@ids));
        `);
      const total = verification.recordsets[0][0].total;
      const seeded = verification.recordsets[1][0].seeded;
      if (total < 30 || seeded !== articles.length) throw new Error('Seed count verification failed.');
      await transaction.commit();
      console.log(`Seed complete: ${scenarios.length} scenarios, ${blacklist.length} blacklist entries, ${seeded} documents upserted.`);
      console.log(`SELECT COUNT(*) FROM kb_documents = ${total}`);
    } catch (error) {
      if (!rolledBack) await transaction.rollback();
      throw error;
    }
  } finally {
    await pool.close();
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const run = process.argv.includes('--catalogs-only') ? async () => {
    const pool = await new sql.ConnectionPool(connectionConfig()).connect();
    try {
      const transaction = new sql.Transaction(pool);
      await transaction.begin(sql.ISOLATION_LEVEL.SERIALIZABLE);
      try {
        await seedCatalogs(transaction);
        await transaction.commit();
        console.log('Bank and brand catalogs initialized.');
      } catch (error) {
        await transaction.rollback().catch(() => {});
        throw error;
      }
    } finally {
      await pool.close();
    }
  } : main;
  run().catch(error => {
    // Driver errors can contain connection details; only display their code/number.
    if (error instanceof sql.ConnectionError || error instanceof sql.RequestError || error instanceof sql.TransactionError) {
      console.error(`Seed failed: SQL ${error.code || 'ERROR'}${error.number ? ` (${error.number})` : ''}.`);
    } else {
      const message = String(error.message).replaceAll(process.env.GEMINI_API_KEY || '\0', '[REDACTED]');
      console.error(`Seed failed: ${message}`);
    }
    process.exitCode = 1;
  });
}
