# Cấu trúc triển khai

Cây dự án dùng Node.js + Express + TypeScript và tuân theo entrypoint của WXT. Mục “dự kiến” chỉ vị trí để nhóm đặt code khi triển khai.

```text
Hackathon/
├── README.md
├── package.json                   # dev, dev:extension, build, test, typecheck
├── backend/
│   ├── .env.example                # Gemini, SQL Server và TextBee
│   ├── package.json               # dev, start, test
│   ├── package-lock.json          # Cố định dependency backend
│   ├── tsconfig.json               # Kiểm tra kiểu backend và kiểm thử
│   ├── src/
│   │   ├── server.ts              # Khởi động server local
│   │   ├── app.ts                 # Khởi tạo Express và định tuyến
│   │   ├── config.ts              # Cổng và giới hạn đầu vào
│   │   ├── middleware/
│   │   │   └── localOrigin.ts      # Kiểm tra Origin cho bản demo local
│   │   ├── routes/
│   │   │   └── analyze.ts         # POST /api/v1/scans và /api/v1/scans/image
│   │   ├── services/
│   │   │   ├── orchestrator.ts     # Chạy đọc QR trước, OCR khi cần
│   │   │   ├── scorer.ts          # Chấm rủi ro bằng luật văn bản
│   │   │   ├── qrDecoder.ts       # Đọc QR, kiểm tra CRC của VietQR
│   │   │   └── ocrService.ts      # Chữ tiếng Việt từ ảnh qua Tesseract.js
│   │   └── utils/
│   │       └── imageInput.ts      # Kiểm tra loại, kích thước và giải mã ảnh
│   ├── db/
│   │   └── schema.sql             # SQL Server 2025, VECTOR(768)
│   ├── data/
│   │   └── README.md              # Hợp đồng dữ liệu kịch bản và đoạn trích
│   └── test/
│       └── scans.test.ts          # Kiểm tra API bằng các mẫu dùng chung
├── extension/
│   ├── package.json               # dev, build, typecheck
│   ├── wxt.config.ts              # WXT sinh Manifest V3 khi build
│   ├── entrypoints/popup/         # Popup React và Tailwind
│   └── features/scanning/         # Đọc lựa chọn và gọi API quét
├── samples/
│   ├── text.json                  # Mẫu giả lập và kết quả mong đợi
│   └── qr-url.png                 # QR giả lập cho kiểm thử và demo
└── docs/
    ├── architecture.md
    └── project-layout.md
```

| Phần trong mẫu gốc | Vị trí dự kiến |
| --- | --- |
| Config và auth | `backend/src/config.ts`. Khi API chạy ngoài máy local, đặt xác thực trong `backend/src/middleware/auth.ts`. |
| URL, AI và RAG | `backend/src/services/urlAnalyzer.ts`, `aiService.ts`, `ragService.ts`; nối vào `orchestrator.ts` khi có tích hợp. |
| Seed, RAG và kết nối SQL | `backend/db/seed.ts`, `backend/src/services/db.ts` và `ragService.ts`. Tài liệu để nhập đặt trong `backend/data/`. |
| Gửi SMS, chống trùng và lưu trạng thái | `backend/src/services/smsService.ts`. Route xác nhận gửi đặt trong `backend/src/routes/`. |
| Background, Side Panel và content script | `extension/entrypoints/background.ts`, `extension/entrypoints/sidepanel/`, `extension/entrypoints/zalo.content.ts`. Logic theo dõi dùng chung đặt trong `extension/features/autowatch/`. |
| Dữ liệu OCR và mẫu demo | Dữ liệu tiếng Việt cài qua npm. Mẫu ảnh, URL và QR đã ẩn thông tin lưu trong `samples/`. |

SQL Vector RAG, Gemini, theo dõi Zalo và SMS chưa được nối vào luồng chạy. Popup đã có quét ảnh/QR. Các mẫu kiểm tra hành vi hiện tại; chúng chưa phải bộ đánh giá độ chính xác của sản phẩm.
