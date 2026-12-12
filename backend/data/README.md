# Dữ liệu cho kho tri thức

`scenarios.json` chứa 15 kịch bản, mỗi mục có `id`, `name`, `description`, khớp bảng `dbo.scenarios`. ID ổn định từ `SC001` đến `SC015`.

`kb_articles.json` chứa 48 đoạn kiến thức: `SC011` có 6 đoạn về mua bán, biên lai giả và hoàn tiền, các kịch bản khác có 3 đoạn. Mỗi mục có `id`, `scenario_id`, `title`, `source`, `url`, `content`, tương ứng các cột trong `dbo.kb_documents` trước khi tạo embedding. ID từ `KB001` đến `KB048`; `scenario_id` tham chiếu `scenarios.id`. Mỗi đoạn có thể được truy xuất độc lập và luôn giữ kèm nguồn.

## Nguồn và biên soạn

- Đã mở và đối chiếu nội dung của 16 URL nguồn ngày 12/12/2026: 13 bài trên Cổng thông tin điện tử Bộ Công an, 2 bài trên website Vietcombank và 1 bài của Công an tỉnh Khánh Hòa. Mỗi đoạn lưu tên cơ quan tại `source` và URL trực tiếp bài gốc tại `url`.
- Nội dung là bản diễn giải tiếng Việt để nhận diện thủ đoạn và hướng dẫn phản ứng, không phải trích nguyên văn hay thông báo mới do các cơ quan ban hành. Ngày kiểm tra nguồn không phải ngày xuất bản bài gốc.
- `content` của từng mục không quá 800 ký tự. Bộ dữ liệu hiện có đoạn dài nhất 210 ký tự; cả `title` ghép với `content` cũng dưới 800 ký tự.
- Đây là kiến thức về dấu hiệu nghi vấn, không phải danh sách để kết luận mọi cuộc gọi, QR hoặc dịch vụ cùng loại đều là lừa đảo. Không dùng riêng độ giống văn bản để khẳng định một người hay tài khoản phạm tội.

## Nạp dữ liệu

Script seed cần nạp `scenarios` trước, sau đó tạo embedding cho từng bài và nạp vào `kb_documents`. Dùng cùng model và cách ghép `title`/`content` khi tạo embedding cho dữ liệu và khi truy vấn, với đầu ra 768 chiều. Không lưu vector giả hoặc vector toàn số 0 vào dữ liệu nguồn.

Với `mssql`, bind `JSON.stringify(embedding)` bằng `sql.NVarChar(sql.MAX)` rồi dùng `CAST(@q AS VECTOR(768))` trong SQL. Giữ nguyên `source` và `url` để API hiển thị nguồn trả lời. Xem [hướng dẫn VECTOR](../db/README.md).

`blacklist.json` chứa các mục có `type`, `value`, `note`; ghi chú giữ URL nguồn và ngày đối chiếu. Các mục seed được upsert theo `type` và `value`.

Chạy `npm.cmd run seed` từ thư mục `backend` để tạo embedding và nạp dữ liệu vào database trong `.env`. Xem [hướng dẫn seed](../db/README.md). Tin nhắn, ảnh riêng tư và thông tin tài khoản thật của người dùng không nằm trong bộ dữ liệu.
