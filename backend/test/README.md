# Kiểm tra RAG

Từ thư mục `backend`:

```powershell
npm.cmd run test:rag
```

Lệnh tự nạp `.env` nếu có. Unit test không gọi mạng, dùng dependency injection qua `createRagService({ embedQuery, queryDocuments })` để giả lập lỗi DB/embedding và dữ liệu trả về.

Test tích hợp chỉ chạy khi có `GEMINI_API_KEY` và cấu hình database: `SQL_CONNECTION_STRING`, `SQLSERVER_CONNECTION_STRING`, hoặc đủ `DB_SERVER`, `DB_DATABASE`, `DB_USER`, `DB_PASSWORD` (cổng mặc định 1433). Thiếu cấu hình thì test tích hợp hiển thị skip; đã cấu hình nhưng không kết nối được thì test thất bại. Unit test vẫn chạy khi thiếu cấu hình.

Test tích hợp gọi Gemini thật bằng `gemini-embedding-001`, `RETRIEVAL_QUERY`, 768 chiều, rồi truy vấn cosine trên database đã seed. Nó sử dụng 10 câu hỏi cố định với nhãn độc lập, không lấy câu hỏi từ dữ liệu KB. Ngưỡng qua là ít nhất 8/10 câu có nhãn đúng trong 3 đoạn trả về. Mỗi lỗi dịch vụ cũng làm test thất bại, không được tính thành lượt sai có thể bỏ qua. Kết quả từng câu và Recall@3 được in trong output. Top 3 là ba đoạn tài liệu, có thể trùng `scenarioId`.

Trước lần chạy tích hợp đầu tiên, chạy `npm.cmd run seed` để nạp dữ liệu, gồm `KB046`–`KB048` về biên lai giả thuộc `SC011`. Test chỉ đọc SQL, không tự seed hoặc sửa database; các câu hỏi mẫu được gửi tới Gemini và có thể dùng quota API.

## Hợp đồng lỗi cho orchestrator

`retrieve(text, { topK: 3 })` trả danh sách `{ id, scenarioId, title, source, url, content, distance }`. Lỗi DB được ném dưới dạng `RagRetrievalError` với `code = 'RAG_DB_ERROR'`, `stage = 'database'`. Lỗi Gemini/vector có `code = 'RAG_EMBEDDING_ERROR'`; đầu vào không hợp lệ có `code = 'RAG_INVALID_INPUT'`. Lỗi công khai không chứa lỗi gốc của driver hay API key.

Orchestrator có thể xử lý như sau khi tích hợp RAG:

```js
try {
  documents = await retrieve(text);
  coverage.rag = 'ok';
} catch (error) {
  if (!(error instanceof RagRetrievalError)) throw error;
  documents = [];
  coverage.rag = 'error';
}
```

`orchestrator.js` hiện chưa gọi RAG; thay đổi này cung cấp service và kiểm tra hợp đồng lỗi, chưa nối service vào luồng quét ảnh/văn bản. Kết quả rỗng từ truy vấn hợp lệ là `[]`, không tự xem là lỗi DB. Gọi `close()` từ `ragService.js` khi ứng dụng dừng để đóng connection pool; test đã đóng trong hook `after`.

Để chỉ chạy unit trên môi trường đang có cấu hình cloud:

```powershell
node --test --test-name-pattern="^retrieve" test/ragService.test.js
```

`npm.cmd test` chạy các file `test/*.test.js`. Dùng `npm.cmd run test:rag` để nạp `.env` cho test tích hợp RAG hoặc `npm.cmd run test:seed` để chạy riêng các test seed.

## Kiểm tra OCR và Gemini

Chạy từ thư mục gốc repo bằng `node --test backend/test/ocrAndAi.test.js`. Test OCR chạy Tesseract trên 5 ảnh hội thoại và so khớp URL đã đọc với `samples/expected.json`.

Nếu có `GEMINI_API_KEY` trong môi trường hoặc `backend/.env`, test gọi Gemini thật cho 20 mẫu giả lập gồm tin nhắn, link, ảnh hội thoại và biên lai. Tất cả mẫu trong nhóm lừa đảo phải có mức vàng hoặc đỏ. Một ca riêng kiểm tra Gemini vẫn trả `AiReport` khi `docs` rỗng. Khi thiếu API key, Node ghi nhận hai ca Gemini là bỏ qua và vẫn chạy OCR.
