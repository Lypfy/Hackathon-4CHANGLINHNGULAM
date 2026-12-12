# Kiến trúc đã chốt cho bản thi

```text
Chrome Extension MV3 / WXT
  → Quét nhanh, hoặc theo dõi Zalo Web khi đã bật
  → Lọc cục bộ, bỏ trùng, giảm dữ liệu gửi đi
  → Express: luật + kiểm tra URL, Tesseract.js/jsQR khi có ảnh
  → SQL Server Vector RAG + Gemini cho nội dung cần phân tích sâu
  ← Mức rủi ro, dấu hiệu và việc nên làm
  → Người dùng xác nhận “Hỏi người thân”
  → Express → TextBee → điện thoại Android + SIM → người thân
```

## Vị trí code và dữ liệu

| Đường dẫn | Trách nhiệm |
| --- | --- |
| `extension/entrypoints/popup/` | Popup React đang dùng cho Quét nhanh. Thêm Side Panel bằng entrypoint WXT riêng khi triển khai. |
| `extension/features/scanning/` | Đọc phần văn bản được chọn và gọi API, dùng chung khi mở rộng giao diện. Tách tính năng theo dõi sang `features/autowatch/` khi triển khai. |
| `backend/src/app.ts` và `backend/src/routes/` | Ứng dụng Express viết bằng TypeScript. Giữ `POST /api/v1/scans`, `POST /api/v1/scans/image` và `GET /health`. |
| `backend/src/services/` | `scorer.ts` chấm theo luật; `orchestrator.ts` gọi `qrDecoder.ts` và `ocrService.ts` khi quét ảnh. Tích hợp URL và Gemini sẽ bổ sung tại đây. |
| `backend/db/` và `backend/data/` | Schema SQL Server 2025 và dữ liệu nguồn có nhãn. Khi nối RAG, đặt `ragService.js` trong `backend/src/services/`. |
| `backend/.env.example` | Mẫu cấu hình Gemini, SQL Server và TextBee. Khi tích hợp SMS, đặt client và logic gửi trong `backend/src/services/smsService.ts`. |

## Phạm vi và hành vi của bản thi

- **Giao diện và theo dõi:** Giữ WXT + TypeScript + React + Tailwind. Ưu tiên Zalo Web cho tự theo dõi, mặc định tắt và xin quyền theo website khi người dùng bật. Dùng content script và `MutationObserver` để nhận nội dung mới, lọc trùng và bỏ ô nhập liệu. Giữ Quét nhanh trên các trang khác.
- **Nhận diện:** Node.js và Express chạy bộ luật. Tách URL, kiểm tra tên miền và dấu hiệu giả mạo mà không tải trang đích người dùng gửi. Gọi Gemini 3.1 Flash-Lite cho ca cần phân tích sâu. Mức Xanh nghĩa là chưa thấy dấu hiệu đáng ngờ trong nội dung được kiểm tra.
- **Ảnh/QR:** Người dùng chủ động chọn ảnh PNG/JPEG. Backend dùng Jimp và jsQR để đọc mã, phân biệt URL với VietQR và kiểm tra CRC. Nếu mã chứa dữ liệu thanh toán, hiển thị mã ngân hàng, số tài khoản đã che và số tiền khi có. Nếu không có QR, đọc chữ tiếng Việt bằng Tesseract.js. Đối chiếu nội dung chat với thông tin trên QR là phần tiếp theo. Ảnh biên lai không xác minh tiền đã về.
- **Kho tri thức:** Dùng `gemini-embedding-001` với 768 chiều cho cùng một không gian vector ở lúc nhập dữ liệu và lúc truy vấn. Truy xuất bằng `VECTOR_DISTANCE('cosine', ...)` trên SQL Server 2025, đưa đoạn trích và nguồn cho Gemini. Khi truy xuất lỗi, vẫn trả kết quả từ các tầng còn dùng được và báo thiếu dữ liệu.
- **SMS:** Sau khi người dùng xem trước và xác nhận, Express gửi bản tóm tắt qua `POST /gateway/send-sms` của TextBee tới số đã định cấu hình. Lưu `smsBatchId` để kiểm tra trạng thái. Chỉ hiện **Đã gửi** khi trạng thái là `sent` hoặc `delivered`. Dùng chống gửi trùng và giới hạn tần suất. Khi không gửi được, hiển thị **Sao chép cảnh báo**.

## Thứ tự triển khai

1. Giữ bản Quét nhanh ổn định, chốt mẫu API và thử TextBee trên hai điện thoại.
2. Hoàn thiện theo dõi Zalo Web và kiểm tra trên cả tin bình thường lẫn tin đáng ngờ.
3. Nạp kho tri thức SQL Server, tích hợp Gemini và nối luồng **Hỏi người thân** có xác nhận.
4. Thêm QR rồi OCR. Tổng duyệt **tin mới → cảnh báo → xác nhận → SMS thật**.

Tài liệu kỹ thuật: [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [Gemini embeddings](https://aistudio.google.com/docs/embeddings), [SQL Server VECTOR_DISTANCE](https://learn.microsoft.com/en-us/sql/t-sql/functions/vector-distance-transact-sql), [TextBee gửi SMS](https://textbee.dev/docs/sending-sms/sending-sms), [TextBee trạng thái gửi](https://textbee.dev/docs/sending-sms/delivery-status).
