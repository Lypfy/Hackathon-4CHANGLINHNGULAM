import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { readText } from '../src/services/ocrService.js';
import { readImage } from '../src/utils/imageInput.js';
import { analyzeWithAi } from '../src/services/aiService.js';

const sampleRoot = new URL('../../samples/', import.meta.url);
const readJson = async url => JSON.parse(await readFile(url, 'utf8'));
const samples = await readJson(new URL('expected.json', sampleRoot));
const scenarioIds = new Set((await readJson(new URL('../data/scenarios.json', import.meta.url))).map(row => row.id));
const articles = await readJson(new URL('../data/kb_articles.json', import.meta.url));

try {
  process.loadEnvFile(fileURLToPath(new URL('../.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

const hasGemini = Boolean(process.env.GEMINI_API_KEY?.trim());
const liveOptions = { skip: hasGemini ? false : 'GEMINI_API_KEY is required for live Gemini tests', timeout: 180_000 };
const imageFor = async row => ({ buffer: await readFile(new URL(row.file, sampleRoot)), mimeType: 'image/png' });

async function analyzeLive(input, t) {
  try {
    return await analyzeWithAi(input);
  } catch (error) {
    if (!error.message.includes('(HTTP 429)')) throw error;
    t.diagnostic('Gemini rate limit reached. Waiting 60 seconds before retrying this sample once.');
    await delay(60_000);
    return analyzeWithAi(input);
  }
}

test('OCR extracts the exact URL from at least 4 of 5 chat screenshots', { timeout: 60_000 }, async t => {
  const screenshots = samples.filter(row => row.category === 'zalo_image');
  assert.equal(screenshots.length, 5);
  let hits = 0;
  for (const row of screenshots) {
    const { buffer, mimeType } = await imageFor(row);
    const text = await readText(await readImage(buffer, mimeType));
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
  assert.deepEqual(Object.keys(parsed).sort(), ['action', 'isReceipt', 'risk', 'scenarioId', 'signals']);
  assert.ok(['red', 'yellow', 'green'].includes(parsed.risk));
  assert.ok(Array.isArray(parsed.signals) && parsed.signals.every(signal => typeof signal === 'string'));
  assert.ok(typeof parsed.action === 'string' && parsed.action.trim());
  assert.ok(parsed.scenarioId === null || scenarioIds.has(parsed.scenarioId));
  assert.equal(typeof parsed.isReceipt, 'boolean');
  assert.doesNotMatch(json, /an\s+toàn/iu);
}

test('Gemini returns 20 valid AiReports and flags scam samples', liveOptions, async t => {
  const chatIds = new Set(['zalo-bank-link', 'zalo-vneid-link']);
  const cases = samples.filter(row => ['normal_message', 'scam_message', 'fake_link', 'receipt_image'].includes(row.category) || chatIds.has(row.id));
  assert.equal(cases.length, 20);
  // Give every sample the same context so the test never selects docs based on its expected answer.
  const docs = articles.filter(row => ['KB001', 'KB004', 'KB007', 'KB046'].includes(row.id))
    .map(row => ({ scenarioId: row.scenario_id, title: row.title, content: row.content }));
  const failures = [];
  const greenScams = [];
  let scams = 0;
  let flagged = 0;
  let valid = 0;
  for (const row of cases) {
    const isScam = row.category !== 'normal_message';
    scams += Number(isScam);
    try {
      const image = row.file ? await imageFor(row) : undefined;
      const report = await analyzeLive({ text: row.text ?? row.url ?? '', image, docs }, t);
      assertReport(report);
      valid++;
      if (isScam) {
        if (report.risk === 'green') greenScams.push(row.id);
        else flagged++;
      }
      assert.equal(report.isReceipt, row.category === 'receipt_image');
      if (row.category === 'receipt_image') assert.match(report.action, /trực tiếp trên app ngân hàng/iu);
      t.diagnostic(`${row.id}: ${report.risk}, receipt=${report.isReceipt}`);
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
  assert.notEqual(report.risk, 'green');
});
