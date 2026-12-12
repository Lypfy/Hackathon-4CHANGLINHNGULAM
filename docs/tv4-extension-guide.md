# Hướng dẫn Thành viên 4 – Extension & UX

Tài liệu này hướng dẫn cách chạy, kiểm tra và ghép nối phần Chrome Extension (MV3) với Backend theo `implementation-plan.md`.

## 1. Cấu trúc file hiện tại

- `extension/manifest.json` – Cấu hình MV3 (`sidePanel`, `contextMenus`, `storage`, quyền `localhost:3000` và `chat.zalo.me`).
- `extension/background.js` – Service worker: mở Side Panel, tạo 3 menu chuột phải (link, ảnh, đoạn chữ), tải ảnh `http(s)` thành base64, nhận tin từ Zalo Auto-watch.
- `extension/sidepanel/panel.html|css|js` – Giao diện Side Panel cho người lớn tuổi (chữ `18px+`, nút `>= 48px`, đọc `vi-VN`, dán ảnh `Ctrl+V`, nút **Hỏi người thân**).
- `extension/content/zaloSelectors.js` – Nơi tập trung toàn bộ selector DOM của Zalo Web.
- `extension/content/zaloAutowatch.js` – `MutationObserver` theo dõi tin nhắn mới, lọc local, giới hạn 1 request/5 giây, gắn nhãn và hiện banner đỏ khi `RED`.
- `_legacy_wxt/` – Bản WXT/React cũ đã được chuyển ra ngoài để không ảnh hưởng lúc nạp extension.

## 2. Cách nạp Extension lên Chrome / Edge để test ngay

1. Mở **Microsoft Edge** (khuyên dùng khi demo vì có sẵn giọng đọc tiếng Việt `vi-VN`) hoặc **Google Chrome**.
2. Vào địa chỉ `edge://extensions` (hoặc `chrome://extensions`).
3. Bật **Developer mode** (Chế độ dành cho nhà phát triển).
4. Bấm **Load unpacked** (Tải tiện ích đã giải nén) và chọn thư mục:
   `d:\Src Code\Hackathon\Hackathon-4CHANGLINHNGULAM\extension`
5. Bấm vào icon **Lá chắn gia đình** trên thanh công cụ để mở Side Panel.

## 3. Các ca tự kiểm tra ở chế độ thử nghiệm (`USE_MOCK = true`)

Hiện tại `background.js` và `panel.js` đang bật `USE_MOCK = true` để TV4 test độc lập không cần chờ Backend cổng `3000`:

1. **Kiểm tra chữ & link:** Dán `https://vietcombank-xacminh.top` vào ô nhập → bấm **Kiểm tra ngay** → phải ra băng **ĐỎ**, tự đọc tiếng Việt, không có chữ `"An toàn"`.
2. **Kiểm tra dán ảnh (`Ctrl+V`) và chọn file:** Chụp một ảnh bất kỳ, bấm vào Side Panel rồi nhấn `Ctrl+V` → hiện ảnh xem trước → bấm **Kiểm tra ngay** → ra băng **VÀNG** (`RECEIPT_UNVERIFIABLE`).
3. **Kiểm tra tin bình thường:** Dán `"Chiều nay ăn cơm mấy giờ?"` → ra băng **XANH** với đúng dòng `"Chưa thấy dấu hiệu lừa đảo"` và `"Kết quả không đảm bảo 100%"`.
4. **Menu chuột phải:** Bôi đen đoạn chữ trên một trang web bất kỳ → chuột phải → **Kiểm tra đoạn chữ này** → Side Panel tự mở và chạy kiểm tra.
5. **Nút Hỏi người thân:** Bấm **HỎI NGƯỜI THÂN** ở kết quả bất kỳ → trạng thái báo tin cập nhật.

## 4. Chỉnh selector trên Zalo Web thật (Task 10)

1. Mở `https://chat.zalo.me` và đăng nhập.
2. Mở DevTools (`F12`) → tab **Elements**, kiểm tra thẻ chứa danh sách tin nhắn nhận được.
3. Cập nhật lại 3 selector trong `extension/content/zaloSelectors.js`:
   - `chatContainer`: vùng chứa khung chat
   - `messageItem`: từng block tin nhắn
   - `messageText`: phần tử chứa nội dung text của tin nhắn
4. Quay lại `edge://extensions` → bấm **Reload** trên thẻ **Lá chắn gia đình**, rồi F5 lại tab Zalo Web.
5. Gửi thử tin nhắn bình thường (tab **Network** không được có request gửi đi) và tin chứa link/từ khóa rủi ro (`vietcombank-xacminh.top`, `otp`, `công an`) để xác nhận hiện nhãn + banner đỏ.

## 5. Khi ghép với Backend thật của TV1 (Giờ 6)

Khi TV1 hoàn thành Backend ở `http://localhost:3000`:

1. Mở `extension/background.js` và `extension/sidepanel/panel.js`:
   - Đổi `const USE_MOCK = true;` thành `const USE_MOCK = false;`
   - Sửa `const API_KEY = "dev-local-key";` khớp với `API_KEY` trong file `.env` của Backend.
2. Trong `extension/sidepanel/panel.js`, sửa `FALLBACK_RELATIVE` thành tên và số điện thoại người thân thật dùng khi demo.
3. Vào `edge://extensions` bấm **Reload** extension và kiểm tra pill **Máy chủ: Sẵn sàng** ở đầu Side Panel.
