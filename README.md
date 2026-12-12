# Lá chắn chống lừa đảo cho gia đình

Dự án hackathon Nhánh 2 – Anti-Scam. Tiện ích Chrome giúp cha mẹ kiểm tra nội dung đáng ngờ, xem lý do cảnh báo và nhờ người thân xác minh trước khi chuyển tiền hoặc cung cấp thông tin cá nhân.

| Vị trí | Vai trò | Công nghệ |
| --- | --- | --- |
| [extension/](extension/) | Giao diện Chrome và quét nhanh | Manifest V3, WXT, TypeScript, React, Tailwind CSS |
| [backend/](backend/) | API phân tích, kết nối model và cổng gửi SMS | Python, FastAPI, Pydantic |
| [docs/](docs/) | Kiến trúc, công nghệ và phạm vi bản thi | Markdown |
| [Hackathon-Template](https://github.com/Lypfy/Hackathon-Template) | Starter cũ để tham khảo | Next.js, Azure SQL, FastAPI mẫu |

Bản khởi đầu chạy được luồng **bôi đen tin nhắn → Quét nhanh → FastAPI → cảnh báo theo từ khóa**. Tự động theo dõi, phân tích ảnh/QR, Gemini và SMS là các phần tiếp theo, được mô tả trong [kiến trúc](docs/architecture.md).

## Chạy thử trên Windows

Từ thư mục gốc repo, mở PowerShell:

```powershell
cd backend
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Mở [Swagger UI](http://127.0.0.1:8000/docs) để thử `POST /api/v1/scans`. Ví dụ body: `{"text":"Chuyển tiền gấp và gửi mã OTP cho người lạ"}`.

Mở terminal thứ hai từ thư mục gốc repo. Cần Node.js **22.12 trở lên**.

```powershell
cd extension
npm.cmd ci
npm.cmd run build
```

Trong Chrome, mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và trỏ đến `extension/.output/chrome-mv3/`. Nếu còn bản nạp từ thư mục `extension/` cũ, gỡ bản đó khỏi Chrome trước. Mở một trang web bình thường, bôi đen câu cần kiểm tra, bấm vào biểu tượng tiện ích và chọn **Quét nhanh**. API local chỉ lắng nghe trên máy đang chạy demo.

Khi phát triển popup, có thể chạy `npm.cmd run dev` trong `extension/`. Dùng `npm.cmd run typecheck` để kiểm tra kiểu TypeScript và `npm.cmd run build` để tạo lại bản cài thử.

Mỗi thành viên làm việc trên một nhánh và mở pull request vào `main`. Khi thêm biến môi trường, chỉ commit file mẫu và tài liệu cấu hình.
