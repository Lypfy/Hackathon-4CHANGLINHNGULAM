# Cấu trúc triển khai

Cây dự án dùng Node.js + Express và tuân theo entrypoint của WXT. Mục “dự kiến” chỉ vị trí để nhóm đặt code khi triển khai.

```text
Hackathon/
├── README.md
├── backend/
│   ├── .env.example                # Gemini, SQL Server và TextBee
│   ├── package.json               # dev, start, test
│   ├── package-lock.json          # Cố định dependency backend
│   ├── src/
│   │   ├── server.js              # Khởi động server local
│   │   ├── app.js                 # Khởi tạo Express và định tuyến
│   │   ├── config.js              # Cổng và giới hạn đầu vào
│   │   ├── routes/
│   │   │   └── scans.js           # POST /api/v1/scans
│   │   └── services/
│   │       └── detection/
│   │           └── rules.js      # Chấm theo luật hiện tại
│   ├── db/
│   │   └── schema.sql             # SQL Server 2025, VECTOR(768)
│   ├── data/
│   │   └── README.md              # Hợp đồng dữ liệu kịch bản và đoạn trích
│   └── tests/
│       └── scans.test.js          # Kiểm tra API bằng các mẫu dùng chung
├── extension/
│   ├── package.json               # dev, build, typecheck
│   ├── wxt.config.ts              # WXT sinh Manifest V3 khi build
│   ├── entrypoints/popup/         # Popup React và Tailwind
│   └── features/scanning/         # Đọc lựa chọn và gọi API quét
├── samples/
│   └── text.json                  # Mẫu giả lập và kết quả mong đợi
└── docs/
    ├── architecture.md
    └── project-layout.md
```

| Phần trong mẫu gốc | Vị trí dự kiến |
| --- | --- |
| Config và auth | `backend/src/config.js`. Thêm middleware xác thực khi API cần mở ngoài máy local. |
| Orchestrator, URL analyzer, OCR, QR và scorer | `backend/src/services/detection/`. Tách module theo chức năng khi có code. |
| Seed, RAG và kết nối SQL | `backend/db/seed.js` và `backend/src/services/knowledge/`. Tài liệu để nhập đặt trong `backend/data/`. |
| Gửi SMS, chống trùng và lưu trạng thái | `backend/src/services/alerts/`. Route xác nhận gửi đặt trong `backend/src/routes/`. |
| Background, Side Panel và content script | `extension/entrypoints/background.ts`, `extension/entrypoints/sidepanel/`, `extension/entrypoints/zalo.content.ts`. Logic theo dõi dùng chung đặt trong `extension/features/autowatch/`. |
| Dữ liệu OCR và mẫu demo | Dữ liệu ngôn ngữ Tesseract local đặt trong `backend/tessdata/` khi tích hợp; mẫu ảnh, URL và QR đã ẩn thông tin lưu trong `samples/`. |

SQL Vector RAG, Gemini, theo dõi Zalo, OCR/QR và SMS chưa được nối vào luồng chạy. Các mẫu văn bản kiểm tra hành vi của luật hiện tại; chúng chưa phải bộ đánh giá độ chính xác của sản phẩm.
