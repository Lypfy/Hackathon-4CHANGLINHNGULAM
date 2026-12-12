# Khởi tạo SQL Server 2025

## Azure SQL Database

Kết nối bằng SSMS vào đúng database trên Azure, mở `schema.sql` rồi Execute (F5). Script tạo đủ 5 bảng trong database đang kết nối, không tạo database mới và không đổi database. Có thể chạy lại; các bảng đã có được giữ nguyên. Không tự migration schema cũ.

Sau đó kiểm tra bằng cấu hình `.env` hiện có:

```powershell
cd backend
npm.cmd run db:check
```

File `schema.sql` không có `GO`, nên cũng có thể đọc bằng `readFile` và thực thi toàn bộ bằng `pool.request().query(schemaText)` trong Node.js.

## Seed từ Gemini vào database

Trong `backend/.env`, cấu hình `GEMINI_API_KEY` và `SQLSERVER_CONNECTION_STRING`, hoặc dùng bộ biến `DB_SERVER`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD`, `DB_PORT` (mặc định 1433). Nếu có `GEMINI_EMBEDDING_MODEL`, giá trị phải là `gemini-embedding-001`.

Chạy từ thư mục gốc repo:

```powershell
cd backend
npm.cmd run seed
```

`seed.js` kiểm tra dữ liệu, chạy `schema.sql` trên database đã cấu hình, tạo embedding thật cho mỗi đoạn bằng `gemini-embedding-001`, `RETRIEVAL_DOCUMENT`, 768 chiều. Request truyền `title` riêng và `content` trong `parts[].text`. Vector được chuẩn hóa L2 trước khi bind vào SQL. Khi truy vấn, dùng cùng model, 768 chiều và task `RETRIEVAL_QUERY` cho câu hỏi.

Sau khi hoàn tất embedding, script upsert `scenarios`, `blacklist` và `kb_documents` trong một transaction. Upsert theo `id` với kịch bản/bài viết, theo cặp `type`/`value` với blacklist. Chạy lại cập nhật các mục nguồn, giữ nguyên các mục khác và log. Nếu ghi dữ liệu lỗi, transaction rollback; schema đã áp dụng vẫn được giữ lại.

Embedding được cache tại `backend/.cache/embeddings/`, được Git bỏ qua. Khóa cache bao gồm model, task, số chiều, cách chuẩn hóa, tiêu đề và nội dung; nội dung đổi sẽ tạo vector mới. Chạy lại hoặc chạy tiếp sau lỗi sẽ dùng cache còn hợp lệ. Xóa cache tương ứng nếu muốn gọi lại Gemini. Script retry tối đa 4 lần sau lần gọi đầu khi gặp 429/lỗi máy chủ hoặc lỗi mạng; không giữ transaction SQL trong lúc gọi Gemini.

`blacklist.json` hiện có một tên miền được Bộ Công an công bố là giả mạo, URL nguồn nằm trong `note`. Việc nạp blacklist không truy cập tên miền bị cảnh báo. Có thể bổ sung dữ liệu đã xác minh vào file này.

Seed chỉ thành công (mã 0) khi đủ tất cả ID bài viết đầu vào và tổng `kb_documents` ít nhất 30. Cuối lệnh in kết quả `SELECT COUNT(*) FROM kb_documents`. Kiểm tra các hàm xử lý seed bằng `npm.cmd run test:seed`; kiểm tra kết nối/VECTOR bằng `npm.cmd run db:check`.

Tài liệu: [Gemini embeddings](https://ai.google.dev/gemini-api/docs/embeddings).

## SQL Server cục bộ

Chạy từ thư mục gốc repo bằng Windows Authentication:

```powershell
sqlcmd -S localhost -d AntiScam -E -C -b -i backend/db/schema.sql
```

Tạo database `AntiScam` trước nếu chưa có. Hoặc mở `schema.sql` bằng SSMS, chọn database đích và chạy toàn bộ. Tài khoản cần quyền tạo bảng. `-C` chấp nhận chứng chỉ SQL Server cục bộ; khi triển khai dùng chứng chỉ tin cậy. `-b` dừng sqlcmd và trả mã lỗi nếu script thất bại.

Script thử ép JSON sang `VECTOR(768)` để kiểm tra khả năng hỗ trợ, sau đó tạo đủ 5 bảng trong một transaction. Chạy lại không xóa dữ liệu. Đây là script khởi tạo, không tự chuyển đổi schema cũ; nếu có bảng `kb_documents` của prototype, cần migration riêng.

`scenarios.id` và `kb_documents.id` là chuỗi do ứng dụng cung cấp. `blacklist.id` và `sms_logs.id` tự tăng. `check_logs.request_id` nhận ID do ứng dụng tạo, ví dụ UUID; `content_hash` lưu SHA-256 dạng hex 64 ký tự. Thời gian log mặc định là UTC. Các giá trị `type`, `source`, `level`, `status` do ứng dụng quy định.

## Truyền VECTOR bằng mssql

Khi tích hợp Node.js, cài `mssql` trong backend (`npm.cmd install mssql`) và cấu hình `SQLSERVER_CONNECTION_STRING` trỏ vào database `AntiScam`. Ví dụ bên dưới dùng một connection pool đã kết nối:

```js
import sql from 'mssql';

export async function findDocuments(pool, embedding) {
  if (!Array.isArray(embedding) || embedding.length !== 768 ||
      Array.from(embedding).some(value =>
        typeof value !== 'number' || !Number.isFinite(value)) ||
      !embedding.some(value => value !== 0)) {
    throw new Error('Cần 768 số hữu hạn và vector khác 0 để tìm cosine.');
  }

  return pool.request()
    .input('q', sql.NVarChar(sql.MAX), JSON.stringify(embedding))
    .query(`
      SELECT TOP (5) id, scenario_id, title, source, url, content,
        VECTOR_DISTANCE('cosine', embedding, CAST(@q AS VECTOR(768))) AS distance
      FROM dbo.kb_documents
      ORDER BY distance ASC;
    `);
}
```

Khi INSERT, cũng bind JSON vào tham số `sql.NVarChar(sql.MAX)` rồi dùng `CAST(@embedding AS VECTOR(768))` cho giá trị cột `embedding`. Không ghép chuỗi JSON trực tiếp vào SQL.

Tài liệu: [VECTOR và chuyển đổi JSON của Microsoft](https://learn.microsoft.com/en-us/sql/t-sql/data-types/vector-data-type?view=sql-server-ver17).
