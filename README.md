# Lá chắn chống lừa đảo cho gia đình

Dự án Nhánh 2 – Anti-Scam. Tiện ích Chrome giúp cha mẹ kiểm tra nội dung đáng ngờ và nhờ người thân xác minh trước khi bấm link, chuyển tiền hoặc cung cấp thông tin cá nhân.

| Thành phần | Công nghệ đã chốt | Trạng thái |
| --- | --- | --- |
| [Extension](extension/) | Chrome Manifest V3, WXT, TypeScript, React, Tailwind CSS | Popup Quét nhanh hoạt động. Theo dõi Zalo Web mặc định tắt và Side Panel là các bước tiếp theo. |
| [Backend](backend/) | Python, FastAPI, Pydantic. Nhận diện bằng luật và Gemini 3.1 Flash-Lite | API quét văn bản theo luật đã chạy. Gemini và kiểm tra URL chi tiết chưa được tích hợp. |
| Ảnh và QR | Tesseract OCR tiếng Việt và OpenCV | Dự kiến hỗ trợ giải mã QR và đối chiếu VietQR trước, sau đó mới thêm OCR biên lai. |
| [Kho tri thức](backend/db/schema.sql) | SQL Server 2025, `VECTOR(768)`, truy xuất cosine | Đã có schema. Chưa có dữ liệu, script nhập hoặc API truy xuất. |
| SMS | TextBee REST API, Android và SIM | Có cấu hình mẫu. Phần gửi và theo dõi trạng thái chưa kết nối. Người dùng phải xác nhận gửi. |

[Kiến trúc](docs/architecture.md) ghi thứ tự triển khai. Xem [cây thư mục](docs/project-layout.md) để biết vị trí code hiện tại và các module dự kiến.

## Chạy thử luồng Quét nhanh trên Windows

Mở PowerShell ở gốc repo, chạy:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Mở [Swagger UI](http://127.0.0.1:8000/docs) để thử `POST /api/v1/scans` với body `{"text":"Chuyển tiền gấp và gửi mã OTP"}`. Chế độ này dùng các luật cục bộ.

Trong terminal khác ở gốc repo, dùng Node.js 22.12 trở lên:

```powershell
cd extension
npm.cmd ci
npm.cmd run build
```

Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** rồi trỏ tới `extension/.output/chrome-mv3/`. Bôi đen một đoạn văn trên trang web và bấm **Quét nhanh**. Chạy `npm.cmd run typecheck` để kiểm tra TypeScript.

Khi triển khai các tích hợp, dùng [mẫu cấu hình backend](backend/.env.example) để tạo file `backend/.env` trên máy. Giữ API key, mật khẩu và số điện thoại thật ngoài Git.

Chạy kiểm thử từ thư mục `backend/`:

```powershell
.venv\Scripts\python.exe -m pip install -r requirements-dev.txt
.venv\Scripts\python.exe -m unittest discover -s tests -v
```
