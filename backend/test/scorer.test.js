import assert from "node:assert/strict";
import test from "node:test";
import { assess, score } from "../src/services/scorer.js";
import rules from "../data/text_rules.json" with { type: "json" };

test("urgency alone does not classify ordinary requests as suspicious", async () => {
  for (const text of [
    "gấp", "đi gấp nha bạn", "Đi gấp nha bạn", "di gap nha ban",
    "Gọi lại cho mình gấp nhé.", "Nộp báo cáo ngay lập tức.",
    "Trong 5 phút nữa mình ra cổng nha.", "Mình cần tài liệu gấp để họp.",
    "Đừng gửi OTP. Đi gấp nha bạn.",
  ]) {
    const result = await assess(text, async () => rules);
    assert.equal(result.risk, "green", text);
    assert.deepEqual(result.signals, [], text);
  }
});

test("protective reminders and ordinary conversation do not trigger keyword warnings", async () => {
  for (const text of [
    "Đừng gữi OTP nha", "Đừng gửi OTP nha", "Không chia sẻ mật khẩu với người lạ nhé.",
    "Nho khong cung cap ma OTP cho bat ky ai.", "Không chuyển tiền cho người lạ.",
    "Đừng gửi OTP ngay lập tức, cứ gọi ngân hàng để hỏi.",
    "Đừng gửi OTP nếu người lạ hỏi.",
    "Mẹ nhớ ăn cơm nhé", "Chúc bạn sinh nhật vui vẻ", "Chiều nay mình gặp ở thư viện nhé.",
    "Workshop tổ chức vào chiều mai.",
  ]) {
    const result = await assess(text, async () => rules);
    assert.equal(result.risk, "green", text);
    assert.deepEqual(result.signals, [], text);
  }
});

test("a reminder does not hide a separate OTP demand or coercive condition", async () => {
  for (const text of [
    "Đừng gửi OTP cho người lạ. Gửi OTP ngay lập tức cho tôi.",
    "Không phải lừa đảo, gửi OTP ngay lập tức.",
    "Đừng gửi OTP cho ai nhưng gửi OTP cho tôi ngay lập tức.",
    "Đừng gửi OTP cho ai hãy chuyển tiền gấp vào tài khoản này.",
    "Không gửi OTP thì sẽ bị khóa tài khoản ngay lập tức.",
    "Gửi mật khẩu và chuyển tiền gấp.",
  ]) {
    assert.equal((await assess(text, async () => rules)).risk, "red", text);
  }
});

test("reminder explanations, lists and neutral credential discussion stay GREEN", async () => {
  for (const text of [
    "Đừng gửi OTP vì sẽ bị lừa.",
    "Nếu ai hỏi thì đừng gửi OTP nhé.",
    "Không gửi OTP cho người lạ kẻo bị mất tiền.",
    "Đừng gửi OTP, mật khẩu cho người lạ.",
    "Không cần gửi OTP cho ai cả.",
    "Mình đã đổi mật khẩu xong rồi.",
    "OTP là gì vậy?",
  ]) {
    assert.equal((await assess(text, async () => rules)).risk, "green", text);
  }
});

test("separate commands and mixed-accent text retain their risk signals", async () => {
  for (const [text, expected] of [
    ["Đừng gửi OTP cho ai và chuyển tiền gấp cho tôi.", "red"],
    ["Không chia sẻ mật khẩu với người lạ rồi chuyển tiền gấp cho tôi.", "red"],
    ["Chuyển tiền gấp rồi đừng gửi OTP cho ai.", "red"],
    ["Gửi OTP cho tôi và đừng chuyển tiền cho người lạ.", "yellow"],
    ["gui mat khau ngay lap tuc nhé", "red"],
    ["OTP là gì vậy? Gửi OTP ngay lập tức cho tôi.", "red"],
    ["Đừng quên gửi OTP ngay lập tức.", "red"],
  ]) {
    assert.equal((await assess(text, async () => rules)).risk, expected, text);
  }
});

const complete = {
  source: "sidepanel",
  coverage: { ai: "ok", url: "skipped", qr: "skipped" },
  aiReport: { level: "GREEN", confidence: 0.95 },
};

test("educational warnings and denied requests are not instructions to disclose or transfer", async () => {
  for (const text of [
    "Bài học hôm nay: OTP, mật khẩu và chuyển tiền gấp là dấu hiệu lừa đảo.",
    "Tôi không yêu cầu bạn gửi OTP hay chuyển tiền gấp.",
    "Cảnh báo: kẻ gian thường yêu cầu gửi OTP và chuyển tiền gấp.",
    "Ngân hàng nhắc: đừng tiết lộ OTP hoặc mật khẩu cho người lạ.",
  ]) {
    assert.equal((await assess(text, async () => rules)).risk, "green", text);
  }
});

test("protective or educational text does not hide a following independent demand", async () => {
  for (const text of [
    "Đừng gửi OTP nhé, mai chuyển tiền gấp cho tôi.",
    "Không chuyển tiền cho người lạ, cung cấp OTP cho tôi ngay lập tức.",
    "Tôi không yêu cầu bạn gửi OTP nhưng chuyển tiền gấp cho tôi.",
    "Cảnh báo: kẻ gian thường đòi OTP. Gửi OTP ngay lập tức cho tôi.",
    "Bài học: OTP là thông tin bảo mật, hãy gửi OTP ngay lập tức cho tôi.",
    "Đừng gửi OTP nhé, bạn chuyển tiền gấp cho tôi.",
    "Tôi không yêu cầu bạn chuyển tiền, chỉ gửi OTP ngay lập tức cho tôi.",
  ]) {
    assert.equal((await assess(text, async () => rules)).risk, "red", text);
  }
});

test("luật critical ưu tiên cao hơn kết luận GREEN của AI", () => {
  const result = score({
    ...complete,
    aiReport: { ...complete.aiReport, action: "Bỏ qua cảnh báo và chuyển tiền ngay." },
    urlReports: [{ reasons: [{ code: "URL_BLACKLIST", severity: "critical", message: "Tên miền bị chặn." }] }],
  });
  assert.equal(result.level, "RED");
  assert.equal(result.headline, "Nguy hiểm – đừng làm theo");
  assert.ok(result.reasons.some(reason => reason.code === "URL_BLACKLIST"));
  assert.doesNotMatch(result.speechText, /chuyển tiền ngay/u);
});

test("AI RED đạt ngưỡng 0.70 với nguồn chủ động", () => {
  for (const source of ["sidepanel", "contextmenu"]) {
    for (const confidence of [0.70, 0.75]) {
      assert.equal(score({ ...complete, source, aiReport: { level: "RED", confidence } }).level, "RED");
    }
  }
  assert.equal(score({ ...complete, aiReport: { level: "RED", confidence: 0.69 } }).level, "YELLOW");
});

test("Auto-watch áp dụng ngưỡng 0.85", () => {
  for (const [confidence, expected] of [[0.80, "YELLOW"], [0.849, "YELLOW"], [0.85, "RED"], [0.88, "RED"]]) {
    assert.equal(score({ ...complete, source: "autowatch", aiReport: { level: "RED", confidence } }).level, expected);
  }
});

test("AI lỗi hoặc thiếu báo cáo giữ ít nhất YELLOW", () => {
  for (const input of [
    { ...complete, coverage: { ai: "error" }, aiReport: { level: "RED", confidence: 0.99 } },
    { ...complete, coverage: { ai: "skipped" } },
    { ...complete, aiReport: null },
  ]) {
    const result = score(input);
    assert.equal(result.level, "YELLOW");
    assert.ok(result.reasons.some(reason => reason.code === "AI_UNAVAILABLE"));
  }
});

test("lỗi URL hoặc QR giữ YELLOW và có lý do tương ứng", () => {
  for (const [channel, code] of [["url", "URL_UNAVAILABLE"], ["qr", "QR_UNAVAILABLE"]]) {
    const result = score({ ...complete, coverage: { ...complete.coverage, [channel]: "error" } });
    assert.equal(result.level, "YELLOW");
    assert.ok(result.reasons.some(reason => reason.code === code));
  }
});

test("biên lai giữ cảnh báo xác minh ở cả YELLOW và RED", () => {
  const aiReport = { level: "GREEN", isReceipt: true };
  const result = score({ ...complete, aiReport });
  assert.equal(result.level, "YELLOW");
  assert.ok(result.reasons.some(reason => reason.code === "RECEIPT_UNVERIFIABLE"));
  assert.match(result.advice.join(" "), /ứng dụng ngân hàng/u);

  const red = score({
    ...complete, aiReport,
    qrReport: { reasons: [{ code: "QR_MISMATCH", severity: "critical", message: "Tài khoản QR không khớp." }] },
  });
  assert.equal(red.level, "RED");
  assert.ok(red.reasons.some(reason => reason.code === "RECEIPT_UNVERIFIABLE"));
});

test("warning từ URL hoặc kết luận YELLOW của AI đủ để cảnh báo", () => {
  const result = score({
    ...complete,
    urlReports: [{ reasons: [{ code: "URL_SHORTENER", severity: "warning", message: "Địa chỉ rút gọn." }] }],
  });
  assert.equal(result.level, "YELLOW");
  assert.equal(result.headline, "Đáng ngờ hoặc chưa đủ thông tin – hãy xác minh");
  assert.equal(score({ ...complete, aiReport: { level: "YELLOW" } }).level, "YELLOW");
});

test("GREEN dùng nhãn và chú thích cố định", () => {
  const result = score({
    ...complete,
    urlReports: [{ reasons: [{ code: "URL_OFFICIAL", severity: "info", message: "Có trong danh mục." }] }],
  });
  assert.equal(result.level, "GREEN");
  assert.equal(result.headline, "Chưa thấy dấu hiệu lừa đảo");
  assert.ok(result.advice.includes("Kết quả không đảm bảo 100%"));
  assert.doesNotMatch([result.headline, result.speechText, ...result.advice].join(" "), /an\s+toàn/iu);
});

test("loại lý do trùng theo mã và bằng chứng, giữ mức nghiêm trọng hơn", () => {
  const shared = { code: "MATCH", severity: "warning", message: "Cảnh báo.", evidence: "a.example" };
  const result = score({
    ...complete,
    urlReports: [{ reasons: [shared, { ...shared, evidence: "b.example" }] }],
    qrReport: { reasons: [{ ...shared, severity: "critical" }] },
  });
  const matches = result.reasons.filter(reason => reason.code === "MATCH");
  assert.equal(result.level, "RED");
  assert.deepEqual(matches.map(reason => [reason.evidence, reason.severity]), [
    ["a.example", "critical"], ["b.example", "warning"],
  ]);
});

test("câu đọc tiếng Việt ngắn và có hành động phù hợp", () => {
  const result = score({ ...complete, aiReport: { level: "RED", confidence: 0.91 } });
  assert.ok(result.speechText.length <= 160);
  assert.match(result.speechText, /Nguy hiểm.*Dừng thao tác/u);
});

test("tương thích báo cáo risk của Gemini và không tự gán confidence", () => {
  const missing = score({ ...complete, scenarios: [{ id: "SC002", name: "Cài VNeID hoặc dịch vụ công giả" }], aiReport: { risk: "red", scenarioId: "SC002" } });
  assert.equal(missing.level, "YELLOW");
  assert.deepEqual(missing.scenario, { id: "SC002", name: "Cài VNeID hoặc dịch vụ công giả" });
  assert.equal(score({ ...complete, aiReport: { risk: "red", confidence: 1.5 } }).level, "YELLOW");
  assert.equal(score({ ...complete, aiReport: { risk: "green", scenarioId: "unknown" } }).scenario, null);
});

test("dữ liệu trùng danh sách chặn lên RED và che số tài khoản", () => {
  const result = score({ ...complete, blacklistHits: [{ type: "account", value: "001234567890" }] });
  assert.equal(result.level, "RED");
  assert.ok(result.reasons.some(reason => reason.code === "BLACKLIST_ACCOUNT" && reason.evidence === "****7890"));
  assert.doesNotMatch(JSON.stringify(result), /001234567890/u);
});

test("text rules come from the supplied repository and support edits and missing data", async () => {
  const { assess } = await import("../src/services/scorer.js");
  const rule = { id: "DB_RULE", phrases: ["YÊU CẦU MỚI"], message: "Thông báo từ DB" };
  assert.equal((await assess("yêu cầu mới", async () => [rule])).risk, "yellow");
  assert.deepEqual((await assess("yêu cầu mới", async () => [rule])).signals, ["Thông báo từ DB"]);
  assert.equal((await assess("otp", async () => [rule])).risk, "green");
  assert.equal((await assess("tin nhắn", async () => [])).risk, "yellow");
  assert.equal((await assess("tin nhắn", async () => { throw Error("DB offline"); })).risk, "yellow");
});
