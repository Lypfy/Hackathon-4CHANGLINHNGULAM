import { setTimeout as sleep } from 'node:timers/promises';
import { queryDocuments, closeDatabase } from './db.js';

export class RagRetrievalError extends Error {
  constructor(code, stage, message) {
    super(message);
    this.name = 'RagRetrievalError';
    this.code = code;
    this.stage = stage;
  }
}

function normalize(values) {
  if (!Array.isArray(values) || values.length !== 768 ||
      Array.from(values).some(value => typeof value !== 'number' || !Number.isFinite(value))) {
    throw new Error('Invalid query embedding');
  }
  const norm = Math.hypot(...values);
  if (!Number.isFinite(norm) || norm === 0) throw new Error('Zero query embedding');
  return values.map(value => value / norm);
}

export async function embedText(text, taskType = 'RETRIEVAL_QUERY') {
  if (typeof text !== 'string' || !text.trim()) throw new TypeError('Embedding requires text.');
  if (!['RETRIEVAL_QUERY', 'RETRIEVAL_DOCUMENT'].includes(taskType)) {
    throw new TypeError('Invalid embedding task.');
  }
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) throw new Error('Missing GEMINI_API_KEY');
  const signal = AbortSignal.timeout(5000);
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch('https://generativelanguage.googleapis.com/v1beta/models/gemini-embedding-001:embedContent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        model: 'models/gemini-embedding-001',
        content: { parts: [{ text }] },
        taskType, outputDimensionality: 768,
      }),
      signal,
    });
    if (!response.ok) {
      await response.body?.cancel();
      if ([429, 500, 502, 503, 504].includes(response.status) && attempt < 2) {
        await sleep(500 * 2 ** attempt, undefined, { signal });
        continue;
      }
      throw new Error(`Gemini HTTP ${response.status}`);
    }
    return normalize((await response.json()).embedding?.values);
  }
}

export function createRagService(dependencies = {}) {
  const embed = dependencies.embedQuery ?? embedText;
  const query = dependencies.queryDocuments ?? queryDocuments;
  return {
    async retrieve(text, k = 3) {
      const topK = k && typeof k === 'object' ? k.topK ?? 3 : k;
      if (typeof text !== 'string' || !text.trim() || text.length > 8000 ||
          !Number.isInteger(topK) || topK < 1 || topK > 20) {
        throw new RagRetrievalError('RAG_INVALID_INPUT', 'input', 'Provide a query and topK between 1 and 20.');
      }
      let embedding;
      try {
        embedding = normalize(await embed(text.trim(), 'RETRIEVAL_QUERY'));
      } catch {
        throw new RagRetrievalError('RAG_EMBEDDING_ERROR', 'embedding', 'Unable to embed the retrieval query.');
      }
      try {
        const rows = await query(embedding, topK);
        return rows.map(row => ({
          id: row.id, scenarioId: row.scenarioId, title: row.title,
          source: row.source, url: row.url, content: row.content, distance: row.distance,
        }));
      } catch {
        // Preserve a stable public error contract, without SQL credentials/details.
        throw new RagRetrievalError('RAG_DB_ERROR', 'database', 'Knowledge retrieval database is unavailable.');
      }
    },
  };
}

export const { retrieve } = createRagService();
export const close = closeDatabase;
