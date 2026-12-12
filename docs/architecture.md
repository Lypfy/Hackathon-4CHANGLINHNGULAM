# Kiến trúc Anti-Scam

```text
Chrome Extension MV3
  → Quét nhanh / Theo dõi trang khi người dùng bật
  → Lọc cục bộ, bỏ trùng, giảm dữ liệu gửi đi
  → FastAPI: luật, URL, OCR/QR, tra cứu kịch bản, Gemini
  ← Mức rủi ro + dấu hiệu + việc nên làm
  → Người dùng xác nhận “Hỏi người thân”
  → FastAPI → Android SMS Gateway → SIM → người thân
```

## Công nghệ và phạm vi

| Thành phần | Lựa chọn cho bản thi |
| --- | --- |
| Chrome Extension | WXT tạo Manifest V3 và build extension. Popup dùng React + TypeScript + Tailwind CSS. Quét nhanh dùng `activeTab` và thực thi đoạn đọc phần văn bản được chọn khi người dùng bấm nút. Tự theo dõi sẽ xin quyền theo từng website, dùng content script TypeScript và `MutationObserver`. |
| API | FastAPI và Pydantic. Giữ xác thực, giảm dữ liệu và giới hạn yêu cầu ở server trước khi mở API công khai. |
| AI | Gemini 3.1 Flash-Lite qua FastAPI. Dùng kết quả có cấu trúc gồm mức rủi ro, lý do và hành động. Chỉ gọi cho ca cần phân tích sâu và giữ API key ở backend. |
| Kho tri thức | Bắt đầu bằng kịch bản có nguồn, ngày và nhãn. Chỉ thêm ChromaDB khi nhóm cần truy xuất theo ngữ nghĩa và đã có tập dữ liệu đủ để đánh giá. |
| Ảnh và QR | Chọn OCR tiếng Việt qua Tesseract và bộ đọc QR OpenCV. Trích dữ liệu khi người dùng chọn ảnh, phân biệt nhận diện mã với xác minh giao dịch. |
| SMS | Android với SMS Gateway và SIM. FastAPI gọi qua mạng nội bộ tin cậy khi demo. Nếu deploy backend ngoài mạng local, cần đường kết nối phù hợp, ví dụ chế độ Cloud/Private của gateway. |
| Hạ tầng | Demo địa phương với Chrome, FastAPI và Android gateway. Next.js, Azure SQL và Entra để dành cho trang quản lý hoặc dữ liệu bền vững khi phát sinh nhu cầu. |

Tài liệu kỹ thuật: [Chrome content scripts](https://developer.chrome.com/docs/extensions/develop/concepts/content-scripts), [Gemini structured outputs](https://aistudio.google.com/docs/structured-output), [SMS Gateway API](https://docs.sms-gate.app/integration/api/).

## Quyết định cho luồng MVP

- **Tự theo dõi:** Người dùng bật và tắt theo từng website. Kiểm tra lần đầu và phần mới hiển thị, bỏ ô nhập liệu và nội dung trùng. Chỉ gửi phần văn bản đáng ngờ đã chắt lọc, ảnh được quét khi người dùng chọn. Quét nhanh vẫn khả dụng khi không bật theo dõi.
- **Cảnh báo:** Đỏ là có dấu hiệu rủi ro cao, Vàng là cần kiểm tra thêm, Xanh chỉ nghĩa là chưa thấy dấu hiệu trong nội dung đã quét. Chạy bộ mẫu gồm cả tin lừa đảo lẫn tin hợp lệ.
- **Hỏi người thân:** Xem trước và xác nhận gửi tới số đã đăng ký. SMS chỉ mang tóm tắt đã được người dùng duyệt. Cần nhận biết trạng thái vào hàng đợi, đã gửi và thất bại. Giữ nút sao chép cảnh báo để người dùng tự gửi khi gateway lỗi.

## Thứ tự triển khai

1. Mở rộng luật và xây mẫu đánh giá có nhãn.
2. Bật chế độ tự theo dõi trên từng website, thử với một trang chat và một trang bài đăng.
3. Thêm Gemini và bộ đọc ảnh/QR. Đo thời gian phản hồi và số cảnh báo nhầm.
4. Thêm luồng xác nhận SMS, kiểm tra bằng hai điện thoại trước buổi demo.
