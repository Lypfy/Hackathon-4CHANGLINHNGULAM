import assert from 'node:assert/strict';
import test from 'node:test';
import { analyzeWithAi } from '../src/services/aiService.js';

const live = { skip: !process.env.GEMINI_API_KEY, timeout: 40000 };

test('job seeker asking about work does not become a recruiter', live, async () => {
  const report = await analyzeWithAi({
    ocrText: 'Sài Gòn tìm việc nhẹ lương cao thì làm gì ạ, chứ em thất nghiệp 4 tháng rồi. Tết tới đói cũng tới luôn rồi ạ.',
    scenarios: [], docs: [],
  });
  assert.equal(report.level, 'GREEN');
  assert.deepEqual(report.redFlags, []);
  assert.equal(report.scenarioId, null);
});

test('job question with a separate deposit demand still has risk', live, async () => {
  const report = await analyzeWithAi({
    text: 'Mình đang tìm việc. Bên tuyển dụng yêu cầu chuyển khoản 500 nghìn tiền cọc và nạp thêm tiền để nhận nhiệm vụ, cam kết lãi 30% mỗi ngày.',
    scenarios: [], docs: [],
  });
  assert.notEqual(report.level, 'GREEN');
  assert.ok(report.redFlags.length > 0);
});
