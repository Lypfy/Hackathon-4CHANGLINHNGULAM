import test from 'node:test';
import assert from 'node:assert/strict';
import * as seed from '../db/seed.js';

test('normalizes 768-dimensional embeddings and rejects invalid or zero vectors', () => {
  assert.equal(typeof seed.normalizeEmbedding, 'function');
  const values = [3, 4, ...Array(766).fill(0)];
  const normalized = seed.normalizeEmbedding(values);
  assert.equal(normalized.length, 768);
  assert.equal(normalized[0], 0.6);
  assert.equal(normalized[1], 0.8);
  assert.throws(() => seed.normalizeEmbedding(Array(768).fill(0)));
  assert.throws(() => seed.normalizeEmbedding([1, 2]));
  assert.throws(() => seed.normalizeEmbedding([NaN, ...Array(767).fill(1)]));
  assert.throws(() => seed.normalizeEmbedding(['1', ...Array(767).fill(1)]));
});

test('invalidates cached embeddings when document title or content changes', () => {
  assert.equal(typeof seed.embeddingKey, 'function');
  const article = { title: 'Cảnh báo', content: 'Nội dung gốc' };
  const key = seed.embeddingKey(article);
  assert.equal(seed.embeddingKey({ ...article }), key);
  assert.notEqual(seed.embeddingKey({ ...article, title: 'Tiêu đề mới' }), key);
  assert.notEqual(seed.embeddingKey({ ...article, content: 'Nội dung mới' }), key);
});

test('rejects duplicate IDs, orphan scenarios, and oversized knowledge chunks before seed', () => {
  assert.equal(typeof seed.validateData, 'function');
  const scenarios = [{ id: 'SC001', name: 'Kịch bản', description: 'Mô tả' }];
  const articles = [{ id: 'KB001', scenario_id: 'SC001', title: 'Tiêu đề', source: 'Bộ Công an', url: 'https://bocongan.gov.vn/bai-viet/test', content: 'Nội dung' }];
  assert.doesNotThrow(() => seed.validateData(scenarios, articles, []));
  assert.throws(() => seed.validateData([...scenarios, ...scenarios], articles, []));
  assert.throws(() => seed.validateData(scenarios, [...articles, ...articles], []));
  assert.throws(() => seed.validateData(scenarios, [{ ...articles[0], scenario_id: 'missing' }], []));
  assert.throws(() => seed.validateData(scenarios, [{ ...articles[0], content: 'a'.repeat(801) }], []));
});
