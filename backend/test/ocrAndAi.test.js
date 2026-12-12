import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { readText } from '../src/services/ocrService.js';
import { readImage } from '../src/utils/imageInput.js';
import { analyzeWithAi } from '../src/services/aiService.js';
import { assessDeep } from '../src/services/orchestrator.js';

const sampleRoot = new URL('../../samples/', import.meta.url);
const readJson = async url => JSON.parse(await readFile(url, 'utf8'));
const samples = await readJson(new URL('expected.json', sampleRoot));
const scenarios = await readJson(new URL('../data/scenarios.json', import.meta.url));
const scenarioIds = new Set(scenarios.map(row => row.id));
const articles = await readJson(new URL('../data/kb_articles.json', import.meta.url));

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
const liveOptions = { skip: hasGemini ? false : 'GEMINI_API_KEY is required for live Gemini tests', timeout: 180_000 };
const imageFor = async row => (await readFile(new URL(row.file, sampleRoot))).toString('base64');

async function analyzeLive(input, t) {
  try {
    return await analyzeWithAi({ ...input, scenarios });
  } catch (error) {
    const rateLimited = error.message.includes('(HTTP 429)');
    if (!rateLimited && !error.message.includes('(HTTP 503)')) throw error;
    const wait = rateLimited ? 60_000 : 2000;
    t.diagnostic(`Gemini returned a temporary error. Retrying this sample once after ${wait / 1000}s.`);
    await delay(wait, undefined, { signal: t.signal });
    return analyzeWithAi({ ...input, scenarios });
  }
}

test('OCR extracts the exact URL from at least 4 of 5 chat screenshots', { timeout: 60_000 }, async t => {
  const screenshots = samples.filter(row => row.category === 'zalo_image');
  assert.equal(screenshots.length, 5);
  let hits = 0;
  for (const row of screenshots) {
    const buffer = await readFile(new URL(row.file, sampleRoot));
    const text = await readText(await readImage(buffer, 'image/png'));
    const links = text.match(/https?:\/\/[a-z0-9.-]+(?:\/[a-z0-9/_?&=.-]*)?/gi) ?? [];
    const hit = links.includes(row.expected.visibleUrl);
    hits += Number(hit);
    t.diagnostic(`${row.id}: ${hit ? 'hit' : `miss (${links.join(', ') || 'no URL'})`}`);
  }
  t.diagnostic(`Exact OCR URL matches: ${hits}/5`);
  assert.ok(hits >= 4, `Expected at least 4 exact URLs, got ${hits}`);
});

function assertReport(report) {
  const json = JSON.stringify(report);
  const parsed = JSON.parse(json);
  assert.deepEqual(Object.keys(parsed).sort(), ['advice', 'confidence', 'extracted', 'isReceipt', 'level', 'receiptFindings', 'redFlags', 'scenarioId', 'summaryForElder', 'usedDocIds']);
  assert.ok(['RED', 'YELLOW', 'GREEN'].includes(parsed.level));
  assert.ok(Number.isFinite(parsed.confidence) && parsed.confidence >= 0 && parsed.confidence <= 1);
  for (const list of [parsed.redFlags, parsed.advice, parsed.receiptFindings, parsed.extracted.phones, parsed.extracted.urls]) {
    assert.ok(Array.isArray(list) && list.every(item => typeof item === 'string'));
  }
  assert.ok(Array.isArray(parsed.usedDocIds) && parsed.usedDocIds.every(Number.isInteger));
  assert.deepEqual(Object.keys(parsed.extracted).sort(), ['amounts', 'bankAccounts', 'phones', 'urls']);
  assert.ok(Array.isArray(parsed.extracted.amounts) && parsed.extracted.amounts.every(Number.isFinite));
  assert.ok(Array.isArray(parsed.extracted.bankAccounts) && parsed.extracted.bankAccounts.every(row => typeof row.bank === 'string' && typeof row.account === 'string'));
  assert.ok(typeof parsed.summaryForElder === 'string' && parsed.summaryForElder.trim());
  assert.ok(parsed.scenarioId === null || scenarioIds.has(parsed.scenarioId));
  assert.equal(typeof parsed.isReceipt, 'boolean');
  assert.doesNotMatch(json, /an\s+toàn/iu);
}

test('deep scan preserves the local warning and passes empty docs to AI after a RAG error', async () => {
  const baseline = { risk: 'red', signals: ['Dấu hiệu theo luật'], action: 'Dừng giao dịch.' };
  const report = { level: 'YELLOW', redFlags: [], isReceipt: false };
  const result = await assessDeep({ ocrText: 'Yêu cầu chuyển tiền' }, baseline, {
    retrieve: async () => { throw new Error('SQL offline'); },
    analyzeWithAi: async ({ docs, ocrText }) => {
      assert.deepEqual(docs, []);
      assert.equal(ocrText, 'Yêu cầu chuyển tiền');
      return report;
    },
  });
  assert.deepEqual(result, { ...baseline, aiReport: report, coverage: { rag: 'error', ai: 'ok' } });
});

test('Gemini returns 20 valid AiReports and flags scam samples', liveOptions, async t => {
  const chatIds = new Set(['zalo-bank-link', 'zalo-vneid-link']);
  const cases = samples.filter(row => ['normal_message', 'scam_message', 'fake_link', 'receipt_image'].includes(row.category) || chatIds.has(row.id));
  assert.equal(cases.length, 20);
  // Give every sample the same context so the test never selects docs based on its expected answer.
  const docs = articles.filter(row => ['KB001', 'KB004', 'KB007', 'KB046'].includes(row.id))
    .map(row => ({ id: row.id, scenarioId: row.scenario_id, title: row.title, content: row.content }));
  const failures = [];
  const greenScams = [];
  let scams = 0;
  let flagged = 0;
  let valid = 0;
  for (const row of cases) {
    const isScam = row.category !== 'normal_message';
    scams += Number(isScam);
    try {
      const imageBase64 = row.file ? await imageFor(row) : undefined;
      const report = await analyzeLive({ text: row.text ?? row.url ?? '', imageBase64, docs }, t);
      assertReport(report);
      assert.ok(report.usedDocIds.every(id => [1, 4, 7, 46].includes(id)));
      valid++;
      if (isScam) {
        if (report.level === 'GREEN') greenScams.push(row.id);
        else flagged++;
      }
      assert.equal(report.isReceipt, row.category === 'receipt_image');
      if (row.category === 'receipt_image') assert.match(report.advice.join(' '), /trực tiếp trên app ngân hàng/iu);
      t.diagnostic(`${row.id}: ${report.level}, receipt=${report.isReceipt}`);
    } catch (error) {
      failures.push(`${row.id}: ${error.message}`);
    }
  }
  t.diagnostic(`Valid reports: ${valid}/20. Scams flagged yellow or red: ${flagged}/${scams}. Green scams: ${greenScams.length}.`);
  assert.deepEqual(failures, []);
  assert.equal(valid, 20);
  assert.ok(flagged >= Math.ceil(0.8 * scams));
  assert.deepEqual(greenScams, []);
});

test('Gemini returns an AiReport with an empty RAG context', liveOptions, async t => {
  const report = await analyzeLive({
    text: 'Một người xưng cán bộ điều tra, cáo buộc tôi liên quan vụ án và yêu cầu chuyển tiền tiết kiệm để xác minh.',
    docs: [],
  }, t);
  assertReport(report);
  assert.equal(report.scenarioId, 'SC001');
  assert.notEqual(report.level, 'GREEN');
  assert.deepEqual(report.usedDocIds, []);
});
