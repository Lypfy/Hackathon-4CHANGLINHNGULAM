// @ts-check
/** @type {Array<[string[], string]>} */
const rules = [
  [["otp", "mật khẩu"], "Có nhắc tới mã OTP hoặc mật khẩu."],
  [["chuyển tiền", "chuyển khoản", "đặt cọc"], "Có yêu cầu liên quan đến chuyển tiền."],
  [["gấp", "ngay lập tức", "trong 5 phút"], "Nội dung có dấu hiệu thúc giục."],
];

/** @param {string} text @returns {import('../types/scan.js').ScanResult} */
export function assess(text) {
  const normalized = text.toLowerCase().normalize("NFC");
  const signals = rules
    .filter(([phrases]) => phrases.some(phrase => normalized.includes(phrase)))
    .map(([, reason]) => reason);

  if (signals.length >= 2) {
    return {
      risk: "red",
      signals,
      action: "Tạm dừng thao tác và gọi người thân hoặc bên liên quan qua số bạn đã biết.",
    };
  }
  if (signals.length) {
    return {
      risk: "yellow",
      signals,
      action: "Kiểm tra thêm thông tin người gửi và nội dung yêu cầu.",
    };
  }
  return {
    risk: "green",
    signals,
    action: "Chưa thấy dấu hiệu từ các luật hiện có. Hãy xác minh yêu cầu bất thường.",
  };
}
