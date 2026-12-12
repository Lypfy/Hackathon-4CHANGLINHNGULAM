import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { createHash, randomUUID } from 'node:crypto';
import sql from 'mssql';
import * as rag from '../src/services/ragService.js';
import { getPool, checkDbHealth, checkBlacklist, logCheck, logSms } from '../src/services/db.js';

const embedding = [1, ...Array(767).fill(0)];
function service(dependencies) {
  assert.equal(typeof rag.createRagService, 'function', 'RAG service must be implemented');
  return rag.createRagService(dependencies);
}

test('retrieve wraps a DB failure as RAG_DB_ERROR without leaking driver details', async () => {
  const instance = service({
    embedQuery: async () => embedding,
    queryDocuments: async () => { throw new Error('password=DO_NOT_EXPOSE; server=private'); },
  });
  await assert.rejects(instance.retrieve('Có người yêu cầu chuyển tiền để điều tra'), error => {
    assert.ok(error instanceof rag.RagRetrievalError);
    assert.equal(error.code, 'RAG_DB_ERROR');
    assert.equal(error.stage, 'database');
    assert.doesNotMatch(error.message, /DO_NOT_EXPOSE|private/);
    assert.equal(error.cause, undefined);
    return true;
  });
});

test('retrieve distinguishes embedding failures from a valid empty DB result', async () => {
  const failing = service({
    embedQuery: async () => { throw new Error('API_KEY=DO_NOT_EXPOSE'); },
    queryDocuments: async () => { throw new Error('Must not run'); },
  });
  await assert.rejects(failing.retrieve('Câu hỏi'), error => {
    assert.ok(error instanceof rag.RagRetrievalError);
    assert.equal(error.code, 'RAG_EMBEDDING_ERROR');
    assert.equal(error.stage, 'embedding');
    assert.doesNotMatch(error.message, /DO_NOT_EXPOSE/);
    return true;
  });
  const empty = service({ embedQuery: async () => embedding, queryDocuments: async () => [] });
  assert.deepEqual(await empty.retrieve('Không tìm thấy nội dung liên quan'), []);
});

test('embedText uses one five-second deadline for a Gemini request', async t => {
  const previousKey = process.env.GEMINI_API_KEY;
  process.env.GEMINI_API_KEY = 'test-key';
  t.after(() => {
    if (previousKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = previousKey;
  });
  const signal = new AbortController().signal;
  const deadline = t.mock.method(AbortSignal, 'timeout', () => signal);
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    assert.equal(options.signal, signal);
    assert.equal(JSON.parse(options.body).taskType, 'RETRIEVAL_DOCUMENT');
    return Response.json({ embedding: { values: embedding } });
  });
  assert.equal(typeof rag.embedText, 'function');
  assert.deepEqual(await rag.embedText('Tài liệu mẫu', 'RETRIEVAL_DOCUMENT'), embedding);
  assert.deepEqual(deadline.mock.calls.map(call => call.arguments), [[5000]]);
});

test('retrieve returns scenarioId and source evidence needed by its caller', async () => {
  const instance = service({
    embedQuery: async () => embedding,
    queryDocuments: async (_embedding, k) => {
      assert.equal(k, 5);
      return [{
        id: 'KB001', scenarioId: 'SC001', title: 'Cảnh báo giả danh',
        source: 'Bộ Công an', url: 'https://bocongan.gov.vn/', content: 'Không chuyển tiền.', distance: 0.1,
      }];
    },
  });
  assert.deepEqual(await instance.retrieve('Giả công an', 5), [{
    id: 'KB001', scenarioId: 'SC001', title: 'Cảnh báo giả danh',
    source: 'Bộ Công an', url: 'https://bocongan.gov.vn/', content: 'Không chuyển tiền.', distance: 0.1,
  }]);
});

test('retrieve rejects blank queries and invalid topK before external calls', async () => {
  const instance = service({
    embedQuery: async () => { throw new Error('External call must not run'); },
    queryDocuments: async () => { throw new Error('External call must not run'); },
  });
  for (const query of ['', '   ', null]) {
    await assert.rejects(instance.retrieve(query), error => error.code === 'RAG_INVALID_INPUT');
  }
  for (const topK of [0, -1, 1.5, 21, '3']) {
    await assert.rejects(instance.retrieve('Câu hỏi', { topK }), error => error.code === 'RAG_INVALID_INPUT');
  }
});

// Fixed questions/labels: do not derive expected IDs from retrieved documents.
const questions = [
  { name: 'giả công an', scenarioId: 'SC001', query: 'Có người xưng cán bộ điều tra nói tôi dính vụ rửa tiền, bắt chuyển hết tiết kiệm sang tài khoản an toàn. Tôi có phải làm không?' },
  { name: 'việc nhẹ lương cao', scenarioId: 'SC006', query: 'Em được tuyển làm ở nhà, chỉ bấm đơn trên điện thoại mà thu nhập rất cao. Muốn nhận hoa hồng phải ứng tiền làm nhiệm vụ trước, có đáng tin không?' },
  { name: 'VNeID', scenarioId: 'SC002', query: 'Một người bảo là công an phường gửi file cài đặt VNeID ngoài cửa hàng ứng dụng và yêu cầu nâng mức định danh ngay. Tôi nên xử lý ra sao?' },
  { name: 'biên lai giả', scenarioId: 'SC011', query: 'Khách mua hàng đưa ảnh báo chuyển khoản thành công nhưng tài khoản tôi chưa tăng số dư, họ cứ giục giao hàng. Có thể là bill giả không?' },
  { name: 'chuyển nhầm tiền', scenarioId: 'SC013', query: 'Tôi nhận khoản tiền lạ, người gọi nói gửi nhầm rồi bắt trả sang một số tài khoản khác. Tôi nên trả ngay hay nhờ ngân hàng tra soát?' },
  { name: 'sinh trắc học', scenarioId: 'SC004', query: 'Tài khoản hỗ trợ Vietcombank nhắn riêng xin ảnh căn cước và video khuôn mặt để cập nhật sinh trắc học hộ tôi. Có nên cung cấp không?' },
  { name: 'đầu tư', scenarioId: 'SC008', query: 'Nhóm chứng khoán cho thấy tài khoản đang lãi lớn nhưng muốn rút họ bắt đóng thuế và nạp thêm tiền đối ứng. Tôi có đang bị lừa không?' },
  { name: 'vay online', scenarioId: 'SC007', query: 'Người cho vay bảo hồ sơ đã duyệt, nhưng số tài khoản bị sai nên phải chuyển phí sửa rồi mới được giải ngân. Có nên trả phí không?' },
  { name: 'quà tình cảm', scenarioId: 'SC009', query: 'Bạn trai quen trên mạng ở nước ngoài nói gửi quà kèm đô la, giờ có người yêu cầu tôi trả phí vận chuyển để nhận. Đây có phải bẫy không?' },
  { name: 'shipper', scenarioId: 'SC010', query: 'Shipper nói lần thanh toán vừa rồi đã kích hoạt gói hội viên, mỗi tháng sẽ bị trừ tiền. Họ đưa tôi số của quản lý để chuyển tiền hủy gói.' },
];

const hasDatabase = Boolean(process.env.SQL_CONNECTION_STRING || process.env.SQLSERVER_CONNECTION_STRING ||
  (process.env.DB_SERVER && process.env.DB_DATABASE && process.env.DB_USER && process.env.DB_PASSWORD));
const integrationEnabled = hasDatabase && Boolean(process.env.GEMINI_API_KEY);

test('DB logging rejects raw phone numbers and invalid content hashes', async () => {
  await assert.rejects(logSms({ maskedPhone: '0901234567' }), /maskedPhone/);
  await assert.rejects(logCheck({ contentHash: 'raw message' }), /SHA-256/);
  assert.deepEqual(await checkBlacklist({}), []);
});

test('integration: DB health, blacklist lookup, and both log writes', { skip: !hasDatabase }, async t => {
  assert.equal(await checkDbHealth(), 'ok');
  const hits = await checkBlacklist({ domains: [' BCAVNEID.COM. '] });
  assert.ok(hits.some(hit => hit.type === 'domain' && hit.value === 'bcavneid.com'));

  const pool = await getPool();
  const transaction = new sql.Transaction(pool);
  await transaction.begin();
  t.mock.method(pool, 'request', () => new sql.Request(transaction));
  try {
    const requestId = randomUUID();
    const contentHash = createHash('sha256').update('synthetic backend test').digest('hex');
    await logCheck({ requestId, source: 'test', level: 'YELLOW', scenarioId: 'SC001', contentHash });
    await logSms({ requestId, maskedPhone: '******1234', status: 'pending' });
    const result = await new sql.Request(transaction).input('id', sql.VarChar(64), requestId).query(`
      SELECT c.content_hash, s.masked_phone FROM dbo.check_logs AS c
      JOIN dbo.sms_logs AS s ON s.request_id = c.request_id WHERE c.request_id = @id;
    `);
    assert.deepEqual(result.recordset, [{ content_hash: contentHash, masked_phone: '******1234' }]);
  } finally {
    await transaction.rollback();
  }
});

after(async () => {
  if (typeof rag.close === 'function') await rag.close();
});

test('integration: at least 8 of 10 fixed questions return the expected scenarioId in the top 3', {
  skip: integrationEnabled ? false : 'Requires SQL_CONNECTION_STRING (or supported DB config) and GEMINI_API_KEY',
  timeout: 240000,
}, async t => {
  assert.equal(typeof rag.retrieve, 'function');
  let hits = 0;
  const failures = [];
  for (const entry of questions) {
    try {
      const documents = await rag.retrieve(entry.query, { topK: 3 });
      assert.ok(documents.length > 0 && documents.length <= 3);
      for (const document of documents) {
        assert.ok(Number.isFinite(document.distance));
        assert.ok(document.source && document.url && document.content);
      }
      const top3 = documents.map(document => document.scenarioId);
      const hit = top3.includes(entry.scenarioId);
      if (hit) hits++;
      t.diagnostic(`${hit ? 'HIT' : 'MISS'} ${entry.name}: expected=${entry.scenarioId}; top3=${top3.join(',')}`);
    } catch (error) {
      failures.push(`${entry.name}: ${error.code || 'ASSERTION_OR_RETRIEVAL_ERROR'}`);
    }
  }
  t.diagnostic(`Recall@3: ${hits}/10`);
  assert.deepEqual(failures, [], 'Retrieval failures must not count as acceptable misses');
  assert.ok(hits >= 8, `Expected at least 8/10 top-3 matches, got ${hits}/10`);
});
