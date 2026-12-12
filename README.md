# Lá chắn chống lừa đảo cho gia đình

Dự án hackathon Nhánh 2 – Anti-Scam. Tiện ích Chrome giúp cha mẹ kiểm tra nội dung đáng ngờ, xem lý do cảnh báo và nhờ người thân xác minh trước khi chuyển tiền hoặc cung cấp thông tin cá nhân.

| Vị trí | Vai trò | Công nghệ |
| --- | --- | --- |
| [extension/](extension/) | Giao diện Chrome, quét nhanh, chế độ tự theo dõi theo trang | Manifest V3, JavaScript, HTML, CSS |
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

Trong Chrome, mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** và trỏ đến thư mục `extension/`. Mở một trang web bình thường, bôi đen câu cần kiểm tra, bấm vào biểu tượng tiện ích và chọn **Quét nhanh**. API local chỉ lắng nghe trên máy đang chạy demo.

Mỗi thành viên làm việc trên một nhánh và mở pull request vào `main`. Khi thêm biến môi trường, chỉ commit file mẫu và tài liệu cấu hình.
