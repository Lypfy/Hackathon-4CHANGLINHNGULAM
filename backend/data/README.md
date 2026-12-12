# Dữ liệu cho kho tri thức

Đặt bộ kịch bản đã kiểm tra trong `scenarios.json`, mỗi mục có `scenario_id`, `title` và `description`. Đặt các đoạn trích nguồn trong `kb_documents.json`, mỗi mục có `document_id`, `scenario_id`, `title`, `source_name`, `source_url`, `published_at` (nếu biết) và `content`.

Script nhập dữ liệu sẽ dùng cùng model embedding với truy vấn, tạo vector 768 chiều và nạp vào [schema SQL Server](../db/schema.sql). Dùng nguồn công khai hoặc ví dụ giả lập. Tin nhắn và ảnh riêng tư của người dùng nằm ngoài bộ dữ liệu này.
