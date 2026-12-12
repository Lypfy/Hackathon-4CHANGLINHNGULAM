# Lá chắn chống lừa đảo cho gia đình

Dự án Nhánh 2 – Anti-Scam. Tiện ích Chrome giúp cha mẹ kiểm tra nội dung đáng ngờ và nhờ người thân xác minh trước khi bấm link, chuyển tiền hoặc cung cấp thông tin cá nhân.

| Thành phần | Công nghệ đã chốt | Trạng thái |
| --- | --- | --- |
| [Extension](extension/) | Chrome Manifest V3, WXT, TypeScript, React, Tailwind CSS | Popup Quét nhanh hoạt động. Theo dõi Zalo Web mặc định tắt và Side Panel là các bước tiếp theo. |
| [Backend](backend/) | Node.js 22.12+, Express 5 và TypeScript | API quét văn bản theo luật đã chạy. Gemini 3.1 Flash-Lite và kiểm tra URL chi tiết chưa được tích hợp. |
| Ảnh và QR | Jimp, jsQR và Tesseract.js với dữ liệu tiếng Việt cài qua npm | Popup quét PNG/JPEG, phân biệt link và VietQR, đọc chữ nếu không thấy QR. |
| [Kho tri thức](backend/db/schema.sql) | SQL Server 2025, `VECTOR(768)`, truy xuất cosine | Đã có schema. Chưa có dữ liệu, script nhập hoặc API truy xuất. |
| SMS | TextBee REST API, Android và SIM | Có cấu hình mẫu. Phần gửi và theo dõi trạng thái chưa kết nối. Người dùng phải xác nhận gửi. |

[Kiến trúc](docs/architecture.md) ghi thứ tự triển khai. Xem [cây thư mục](docs/project-layout.md) để biết vị trí code hiện tại và các module dự kiến.

## Chạy thử luồng Quét nhanh trên Windows

Cần Node.js 22.12 trở lên. Mở PowerShell ở gốc repo, chạy:

```powershell
cd backend
npm.cmd ci
npm.cmd run dev
```

Mở [trang kiểm tra API](http://127.0.0.1:8000/health) rồi thử quét trong PowerShell:

```powershell
$body = @{ text = "Chuyển tiền gấp và gửi mã OTP" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://127.0.0.1:8000/api/v1/scans -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body))
```

Trong terminal khác ở gốc repo, dùng Node.js 22.12 trở lên:

```powershell
cd extension
npm.cmd ci
npm.cmd run build
```

Mở `chrome://extensions`, bật **Developer mode**, chọn **Load unpacked** rồi trỏ tới `extension/.output/chrome-mv3/`. Bôi đen một đoạn văn trên trang web và bấm **Quét nhanh**. Chạy `npm.cmd run typecheck` để kiểm tra TypeScript.

Để thử ảnh, chọn **Quét ảnh hoặc mã QR** trong popup và tải ảnh PNG/JPEG tối đa 5 MB, tối đa 8 triệu pixel. Có thể dùng [mã QR thử](samples/qr-url.png). Mã QR được đọc tại backend, không tự mở link. Nếu không thấy QR, backend đọc chữ tiếng Việt; dữ liệu OCR được cài cùng `npm ci` và không phải tải khi quét.

Khi triển khai các tích hợp, dùng [mẫu cấu hình backend](backend/.env.example) để tạo file `backend/.env` trên máy. Giữ API key, mật khẩu và số điện thoại thật ngoài Git.

Sau khi đã cài dependency trong `backend/` và `extension/`, có thể dùng `npm.cmd run dev` ở gốc repo để chạy backend. Trong terminal khác, dùng `npm.cmd test` để kiểm tra API, `npm.cmd run typecheck` để kiểm tra cả backend và extension, hoặc `npm.cmd run build` để build extension.
