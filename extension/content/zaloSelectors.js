// Tập trung toàn bộ selector DOM của Zalo Web tại đây để dễ cập nhật khi Zalo đổi giao diện.
// Ưu tiên thuộc tính ổn định / cấu trúc thay vì class hash.
window.ZALO_SELECTORS = {
  chatContainer: "#messageViewContainer, [data-id='div_ReceivedMsg_Text'], main",
  messageItem: "[data-id^='div_ReceivedMsg'], .chat-message, [data-testid='message-item']",
  messageText: "[data-id='div_ReceivedMsg_Text'], .text, [data-testid='message-text']",
};
