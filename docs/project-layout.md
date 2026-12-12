# Cấu trúc triển khai

Cây dự án dùng FastAPI thay cho các module Express và tuân theo entrypoint của WXT. Mục “dự kiến” chỉ vị trí để nhóm đặt code khi triển khai.

```text
Hackathon/
├── README.md
├── backend/
│   ├── .env.example                # Gemini, SQL Server và TextBee
│   ├── requirements.txt           # Dependency để chạy API
│   ├── requirements-dev.txt       # Dependency để chạy kiểm thử
│   ├── app/
│   │   ├── main.py                # Khởi tạo FastAPI và gắn router
│   │   ├── schemas.py             # Kiểu dữ liệu API qua Pydantic
│   │   ├── api/routes/
│   │   │   ├── health.py          # GET /health
│   │   │   └── scans.py           # POST /api/v1/scans
│   │   └── services/
│   │       └── detection/
│   │           └── rules.py       # Chấm theo luật hiện tại
│   ├── db/
│   │   └── schema.sql             # SQL Server 2025, VECTOR(768)
│   ├── data/
│   │   └── README.md              # Hợp đồng dữ liệu kịch bản và đoạn trích
│   └── tests/
│       └── test_scans.py          # Kiểm tra API bằng các mẫu dùng chung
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
| Config và auth | `backend/app/config.py`; phụ thuộc xác thực thật của router đặt trong `backend/app/api/` khi API cần mở ngoài máy local. |
| Orchestrator, URL analyzer, OCR, QR và scorer | `backend/app/services/detection/`. Tách module theo chức năng khi có code. |
| Seed, RAG và kết nối SQL | `backend/db/seed.py` và `backend/app/services/knowledge/`. Tài liệu để nhập đặt trong `backend/data/`. |
| Gửi SMS, chống trùng và lưu trạng thái | `backend/app/services/alerts/`. Route xác nhận gửi đặt trong `backend/app/api/routes/`. |
| Background, Side Panel và content script | `extension/entrypoints/background.ts`, `extension/entrypoints/sidepanel/`, `extension/entrypoints/zalo.content.ts`. Logic theo dõi dùng chung đặt trong `extension/features/autowatch/`. |
| Dữ liệu OCR và mẫu demo | Dữ liệu ngôn ngữ Tesseract local đặt trong `backend/tessdata/` khi tích hợp; mẫu ảnh, URL và QR đã ẩn thông tin lưu trong `samples/`. |

SQL Vector RAG, Gemini, theo dõi Zalo, OCR/QR và SMS chưa được nối vào luồng chạy. Các mẫu văn bản kiểm tra hành vi của luật hiện tại; chúng chưa phải bộ đánh giá độ chính xác của sản phẩm.
