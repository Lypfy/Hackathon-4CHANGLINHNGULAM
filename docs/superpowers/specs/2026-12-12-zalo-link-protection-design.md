# Bảo vệ đường link trên Zalo Web

Bản tổng hợp để duyệt ngày 12/12/2026. Thứ tự thiết kế và thực hiện là B (quyết định rủi ro), A (trải nghiệm), C (tích hợp). Mục tiêu là giúp cha mẹ dừng đúng lúc, hiểu lý do và chủ động hỏi người thân trước khi mở link.

## Phạm vi đã chọn

- AutoWatch bật trên Zalo Web mới bảo vệ tự động. Tắt thì dừng theo dõi, bỏ dữ liệu tạm, giữ quét thủ công. Không mở rộng quyền hay can thiệp toàn trình duyệt. Menu gốc và dán vào thanh địa chỉ ngoài phạm vi.
- Chỉ phân tích URL HTTP(S) và tin nhắn. Không thăm trang đích, theo chuyển hướng hoặc tải nội dung để kiểm tra. Dùng blacklist nội bộ, Google Safe Browsing v5, cấu trúc URL, thương hiệu và Gemini. AI cung cấp bằng chứng, luật quyết định. Cách này giúp giải thích kết quả và tránh phụ thuộc hoàn toàn vào AI hay trọng số chưa hiệu chỉnh.
- Nhận link thì phân tích ngay. Giữ tối đa 5 tin trước, tin có link và 5 tin sau của cùng người gửi trong cùng hội thoại, loại tin của chính người dùng. Tin đến sau đặt lại bộ đếm 2 giây. Bấm link thì xử lý ngay phần đang chờ. Không đợi đủ 11 tin. Không lẫn các nhóm, không lưu lịch sử dài hạn.
- Đánh giá từng URL, dùng chung ngữ cảnh. Có link đỏ thì thêm cảnh báo tổng thể. Chỉ URL tương ứng chịu quyết định của nó. Chỉ hiển thị bằng chứng có thật, che thông tin nhạy cảm trước khi gửi AI.

## B · Thứ tự ra quyết định

| Ưu tiên | Bằng chứng | Kết quả |
|---|---|---|
| 1 | Nguồn xác nhận nguy cơ cho đúng đích, hoặc bằng chứng lừa đảo đủ mạnh gắn với URL | RED, đợi 10 giây |
| 2 | Rút gọn chưa xác định đích, mất backend hoặc thiếu quá nhiều bằng chứng | UNKNOWN, đợi 10 giây |
| 3 | Dấu hiệu đáng nghi hoặc một nguồn quan trọng bị lỗi nhưng các nguồn khác đủ dùng | YELLOW, tiếp tục ngay |
| 4 | Kiểm tra đầy đủ, chưa thấy dấu hiệu đáng kể | GREEN, đi tiếp |

PENDING chỉ là trạng thái chờ. Kết quả trống từ Google không chứng minh an toàn. Không biến lỗi thành GREEN. Phân tích lại khi có dữ liệu mới. Quy tắc chi tiết bên dưới trong kế hoạch là đề xuất cần hiệu chỉnh bằng kiểm thử.

## A · Tương tác

Gắn nhãn cạnh từng link, giữ nguyên giao diện link xanh. Nhãn mở chi tiết trong Side Panel. Bấm link khi đang kiểm tra thì giữ thao tác và cho phép hủy. Popup hiện tên miền, nguyên nhân, hậu quả có thể xảy ra, lời khuyên, phần mở rộng “Tại sao đường link này nguy hiểm?” và bằng chứng. Với UNKNOWN giải thích giới hạn kiểm tra. Không khẳng định chắc chắn có lừa đảo.

Ưu tiên “Hủy thao tác”. Đóng hoặc Esc cũng hủy. “Tiếp tục truy cập” cần người dùng chủ động bấm, hết giờ không tự mở. Ghi nhớ đúng URL, người gửi và hội thoại trong 5 phút kể từ xác nhận. Bằng chứng nguy hiểm mới hủy ghi nhớ.

“Nhờ người thân xác minh” mở xác nhận SMS hiện có. Nếu chưa có số thì hướng dẫn thêm số. Nếu không thể gửi thì đề nghị gọi trực tiếp. Không gửi link, OTP, hội thoại, không tự mở link. SMS chỉ yêu cầu người thân gọi lại.

## C · Tích hợp và kiểm chứng

Bao phủ click, Link Preview, Ctrl + click, nút giữa và Enter khi có thể kiểm soát trên Zalo. Kiểm chứng bằng trang giả lập và tài khoản thử trên Zalo Web. Dùng link vô hại, dịch vụ giả lập và số giả khi chạy test. Giữ nguyên ảnh, QR, menu và luồng kiểm tra thủ công.

## Lựa chọn kỹ thuật đề nghị duyệt

- Dùng biến thể hashes.search của Safe Browsing, khóa ở backend, chỉ dùng cho bản phi thương mại. Tuân thủ [quy định hiển thị của Google](https://developers.google.com/safe-browsing/reference/Appropriate.Usage). Chỉ gắn nguồn Google cho cảnh báo Google cung cấp.
- Giới hạn ngữ cảnh theo số tin, chưa áp thêm mốc 5 phút cho tin nhắn. 5 phút đã chốt là thời hạn ghi nhớ xác nhận. Chưa xác định được người gửi thì chỉ xét tin hiện tại, báo thiếu ngữ cảnh, không ghi nhớ.
- Đề xuất tối đa 5 giây chờ phân tích, sau đó áp bảng B cho dữ liệu có được. Thời gian này tách biệt đồng hồ 10 giây. Nếu mức nguy cơ tăng khi đang mở popup, yêu cầu xem lại và tính lại thời gian chờ.
- Mục tiêu đánh giá thử trên 200 tình huống tách biệt với dữ liệu hiệu chỉnh. Precision đỏ ≥95%, recall đỏ ≥90%, F1 ≥92%, tỷ lệ đỏ nhầm ≤5%, P95 phân tích ≤5 giây. Đây là đích thử nghiệm, chưa phải số liệu đo được hay cam kết.
