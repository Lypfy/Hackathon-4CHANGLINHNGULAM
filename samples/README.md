# Bộ mẫu kiểm thử quét nội dung

[`expected.json`](expected.json) liệt kê 28 mẫu và kết quả mong đợi. Các đường dẫn `file` tính từ thư mục `samples/`.

| Nhóm | Số mẫu | Nội dung |
| --- | ---: | --- |
| Tin nhắn lừa đảo | 6 | Giả công an, tuyển cộng tác viên, vay có phí, chuyển nhầm, giục chuyển tiền, đòi OTP |
| Tin nhắn bình thường | 6 | Tin gia đình, hẹn gặp và yêu cầu thông thường cần xác minh |
| Link giả | 4 | Mạo danh ngân hàng, phạt nguội, định danh, hoàn tiền |
| Ảnh hội thoại Zalo dựng | 5 | Ảnh có URL hiển thị để kiểm thử OCR |
| Ảnh VietQR | 4 | Khớp thông tin, lệch số tiền, lệch đuôi tài khoản, sai CRC |
| Ảnh biên lai giả | 2 | Biên lai rõ và mờ để kiểm tra `isReceipt` và lời khuyên xác minh |
| Ảnh QR chứa URL | 1 | Ảnh mẫu có sẵn `qr-url.png` |

Các URL giả dùng miền `.invalid`. Ảnh được dựng từ dữ liệu mẫu. VietQR dùng mã ngân hàng giả lập `000000`. Với các mẫu VietQR, `reference` là thông tin in trên ảnh để đối chiếu với nội dung QR. Các trường `expected.mismatches` và `expected.requireBankAppVerification` mô tả kết quả mong đợi cho các bước đối chiếu và phân tích khi tích hợp. `expected.quickScanRisk` áp dụng cho sáu mẫu của bộ quét theo luật trong [`text.json`](text.json).
