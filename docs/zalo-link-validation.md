# Kiểm chứng bảo vệ link Zalo

Chạy từ gốc repo bằng PowerShell. Dùng tiến trình riêng với `$env:GEMINI_API_KEY=' '` để các test Gemini trực tiếp có sẵn tự bỏ qua. Chạy `npm.cmd run typecheck`, `npm.cmd test`. Khóa Google chỉ cấu hình ở backend dưới tên SAFE_BROWSING_API_KEY. Thiếu khóa thì báo thiếu nguồn Google.

## Kết quả cục bộ

- `node --test backend/test/zaloLinkFlow.test.js` qua 200 ca tổng hợp. Gồm 40 bình thường, 30 dễ nhầm, 20 ngân hàng, 15 cơ quan, 10 giao hàng, 10 nhận thưởng, 15 biểu mẫu, 15 rút gọn, 20 chia tin, 10 nhiều URL, 15 mất nguồn. Kiểm tra mức từng URL và độ trễ bắt buộc. Các ca dùng mẫu lặp, nguồn dữ liệu giả và luật thật.
- Chrome headless mở `tests/zaloLinks.html` với API extension giả, trả PASS cho 2 link, 1 nhãn đỏ và 1 cảnh báo chung. Không cấp quyền file cho extension.
- Kiểm thử Node mô phỏng thời gian, thao tác mở link và xác nhận SMS. Không dùng SMS thật.

## Còn cần đo trên Zalo Web

Dùng tài khoản thử đã được phép. Xác minh DOM chat riêng, nhóm, người gửi, tin của chính mình, anchor và preview. Kiểm tra click, Ctrl + click, nút giữa và Enter, focus, Esc, mất mạng, chuyển phòng, bật/tắt AutoWatch, liên kết dài, hết 10 giây, ghi nhớ 5 phút và tin nhắn mới. Đếm số lần mở trước xác nhận. Không gửi SMS thật trong demo tự động.

Dùng bộ nhãn độc lập với fixture và dịch vụ thật trước khi báo cáo chỉ số. Với nhãn xác định, dự báo dương là RED. Tính precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN), tỷ lệ đỏ nhầm = FP/(FP+TN). Tách YELLOW, UNKNOWN và lỗi nguồn. Đo P95 từ lúc phát hiện đến quyết định đầu tiên, loại 10 giây chờ chủ động. Chưa có số đo thực tế.
