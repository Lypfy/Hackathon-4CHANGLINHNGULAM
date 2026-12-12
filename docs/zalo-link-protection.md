# Bảo vệ đường link trên Zalo Web

## Giới hạn tự quét trong hội thoại

1. Dùng chung bộ nhớ 10 tin nhận gần nhất cho từng cuộc trò chuyện trên Zalo và Messenger. Bỏ qua tin tự gửi và các tin lịch sử được chèn ở đầu.
2. Quét lần lượt các ảnh nội dung khi bật quét ảnh. Chia văn bản thành từng đợt tối đa 6 tin. Chỉ lấy ngữ cảnh link Zalo trong phạm vi trên, vẫn kiểm tra khi bấm link cũ.
3. Kiểm thử bằng Node và trang mô phỏng Chrome với tin mới, lịch sử, album, chuyển phòng và bài đăng Facebook.

## Phạm vi và cách hoạt động

Bật **Tự canh Zalo** để kiểm tra từng URL HTTP(S) trong tin nhận. Khi tắt, chức năng kiểm tra thủ công vẫn hoạt động. Extension không truy cập trang đích để phân tích hoặc giải mã chuyển hướng. Backend dùng danh sách chặn nội bộ, cấu trúc URL, danh mục thương hiệu và Gemini. Không cần khóa tra cứu URL riêng.

1. Extension lấy địa chỉ đích thật, chỉ dùng nội dung hiển thị đầy đủ nếu Zalo không cung cấp địa chỉ cho `a.text-is-link`. Bỏ qua tài nguyên ảnh không có thao tác mở link.
2. Giữ tối đa 5 tin trước và 5 tin sau của cùng người gửi trong cùng cuộc trò chuyện. Phân tích ngay khi có link, gom tin mới trong 2 giây và kiểm tra ngay nếu người dùng bấm link. Thiếu ID người gửi thì chỉ xét tin hiện tại và không tự nâng mức cảnh báo. Khi Zalo dựng lại cùng tin, dùng lại phân tích đang chạy hoặc kết quả có sẵn.
   Khi quay lại hội thoại, extension dùng lại kết quả trong tối đa 5 phút nếu nhận diện được tin nhắn và nội dung, người gửi, URL cùng ngữ cảnh vẫn khớp. Bộ nhớ tạm nằm trong tab, tối đa 100 lô. Không lưu lỗi kết nối hay kết quả thiếu phân tích AI hoặc danh mục nội bộ. Link rút gọn chưa rõ đích vẫn giữ cảnh báo và yêu cầu chờ 10 giây.

3. Background gửi tối đa 6 URL mỗi lô đến `POST /api/analyze-links`. Backend che dữ liệu nhạy cảm trước khi gửi AI, kiểm tra trích dẫn và áp luật riêng cho từng URL. Nếu có nhiều link và ít nhất một link đỏ, hiện thêm cảnh báo chung. Lỗi kết nối không được suy ra là an toàn.

| Trạng thái | Điều kiện | Khi bấm link |
|---|---|---|
| GREEN | Chưa thấy nguy cơ đáng kể | Mở ngay |
| YELLOW | Có dấu hiệu đáng nghi hoặc thiếu một nguồn kiểm tra quan trọng | Cần xác nhận |
| RED | Khớp danh sách chặn, yêu cầu OTP hoặc mật khẩu, hay mạo danh kèm yêu cầu đăng nhập | Chờ 10 giây rồi mới cho xác nhận |
| UNKNOWN | Link rút gọn chưa rõ đích, mất kết nối hoặc thiếu nhiều nguồn | Chờ 10 giây rồi mới cho xác nhận |
| PENDING | Đang xử lý | Giữ thao tác, cho phép hủy |

Bằng chứng đỏ được ưu tiên. Hết giờ không tự mở. Preview không có địa chỉ xác định thì yêu cầu xin link đầy đủ. Nhấn Esc hoặc hủy sẽ dừng mở trang. Xác nhận có hiệu lực tối đa 5 phút cho đúng người gửi, cuộc trò chuyện và URL khi có ID ổn định. Bằng chứng rủi ro mới hủy hiệu lực. Nhãn mở Side Panel để xem lý do.

Đặt `AUTO_RED_SMS=true` trong `backend/.env` rồi khởi động lại backend để tự gửi SMS qua TextBee khi quét hoặc kiểm tra link trả mức đỏ. Cần cấu hình thiết bị TextBee và số người thân. SMS tự động dùng cùng giới hạn chống gửi trùng và giới hạn tần suất với SMS thủ công. Nút hỏi người thân vẫn yêu cầu xác nhận đối với lượt gửi do người dùng chủ động bắt đầu.

Phạm vi kiểm soát gồm click, preview, Ctrl + click, nút giữa và Enter trên link được nhận diện. Menu gốc của trình duyệt và dán vào thanh địa chỉ nằm ngoài phạm vi.

## Kiểm thử

Chạy từ gốc repo bằng PowerShell. Dùng tiến trình riêng với `$env:GEMINI_API_KEY=' '` để các test Gemini trực tiếp có sẵn tự bỏ qua. Chạy `npm.cmd run typecheck`, `npm.cmd test`.

## Kết quả cục bộ

- `node --test backend/test/zaloLinkFlow.test.js` qua 200 ca tổng hợp. Gồm 40 bình thường, 30 dễ nhầm, 20 ngân hàng, 15 cơ quan, 10 giao hàng, 10 nhận thưởng, 15 biểu mẫu, 15 rút gọn, 20 chia tin, 10 nhiều URL, 10 lỗi nguồn và 5 thiếu ID người gửi. Kiểm tra mức từng URL và độ trễ bắt buộc. Các ca dùng mẫu lặp, nguồn dữ liệu giả và luật thật.
- Chrome headless mở `tests/zaloLinks.html` với API extension giả, trả PASS với 2 lượt quét cho 2 tin chứa link, 2 nhãn đỏ và 1 cảnh báo chung. Thay DOM của cùng tin và thêm ảnh quảng cáo không tạo lượt quét mới. Không cấp quyền file cho extension.
- Kiểm thử Node mô phỏng thời gian, thao tác mở link và xác nhận SMS. Không dùng SMS thật.

## Còn cần đo trên Zalo Web

Dùng tài khoản thử đã được phép. Xác minh DOM chat riêng, nhóm, người gửi, tin của chính mình, anchor và preview. Kiểm tra click, Ctrl + click, nút giữa và Enter, focus, Esc, mất mạng, chuyển phòng, bật/tắt AutoWatch, liên kết dài, hết 10 giây, ghi nhớ 5 phút và tin nhắn mới. Đếm số lần mở trước xác nhận. Không gửi SMS thật trong demo tự động.

Dùng bộ nhãn độc lập với fixture và dịch vụ thật trước khi báo cáo chỉ số. Với nhãn xác định, dự báo dương là RED. Tính precision = TP/(TP+FP), recall = TP/(TP+FN), F1 = 2TP/(2TP+FP+FN), tỷ lệ đỏ nhầm = FP/(FP+TN). Tách YELLOW, UNKNOWN và lỗi nguồn. Đo P95 từ lúc phát hiện đến quyết định đầu tiên, loại 10 giây chờ chủ động. Chưa có số đo thực tế.
